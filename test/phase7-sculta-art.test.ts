import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import {
  bakeScultaActionSync,
  bakeScultaActionToAsset,
  DEFAULT_SCULTA_GLB_PATH,
  DEFAULT_SCULTA_SCRIPT_PATH,
  evaluateKnightPose,
  findScultaBinary,
  loadKnightGlbScene,
  MANNEQUIN_DIRECTIONS,
  MANNEQUIN_LAYERS,
  parseGlbScene,
  rasterizeSceneGBuffer,
  WARRIOR_RAMPS,
  WorkbenchEngine,
} from '../src/index.ts';
import { MAX_SCULTA_GLB_BYTES, MAX_SCULTA_GLB_VERTICES } from '../src/workbench/sculta-rasterizer.ts';
import { WORKBENCH_TOOL_DEFINITIONS } from '../src/workbench/session.ts';
import { celFor, composite, newLayer, validateDocument } from '../src/studio/pixel/model.ts';
import { buildStarterAsset } from '../src/studio/pixel/starter-kits.ts';

const roots: string[] = [];
const temporary = () => {
  const p = mkdtempSync(join(tmpdir(), 'pxl-phase7-test-'));
  roots.push(p);
  return p;
};
afterEach(() => {
  for (const root of roots.splice(0)) {
    assert.equal(resolve(dirname(root)), resolve(tmpdir()));
    rmSync(root, { recursive: true, force: true });
  }
});

function compositeWithoutShadow(asset: ReturnType<typeof buildStarterAsset>, frameId: string): Uint32Array {
  const out = new Uint32Array(asset.w * asset.h);
  for (const layer of asset.layers) {
    if (layer.type !== 'image' || layer.name === 'shadow') continue;
    const data = celFor(asset, layer.id, frameId)?.data;
    if (!data) continue;
    for (let i = 0; i < data.length; i++) {
      if ((data[i] & 255) >= 128) out[i] = data[i];
    }
  }
  return out;
}

function measureBBox(buf: Uint32Array, w: number, h: number) {
  let minX = w, minY = h, maxX = -1, maxY = -1, count = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if ((buf[y * w + x] & 255) === 0) continue;
      count++;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  return { minX, minY, maxX, maxY, w: maxX - minX + 1, h: maxY - minY + 1, count };
}

function measureCraftMetrics(buf: Uint32Array, w: number, h: number) {
  let totalOpaque = 0;
  let orphanCount = 0;
  let exteriorCount = 0;
  let exteriorInkCount = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const c = buf[i];
      if ((c & 255) === 0) continue;
      totalOpaque++;
      let same4 = 0;
      let hasTransparentNeighbor = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        const nPx = nx >= 0 && ny >= 0 && nx < w && ny < h ? buf[ny * w + nx] : 0;
        if (nPx === c) same4++;
        if ((nPx & 255) === 0) hasTransparentNeighbor = true;
      }
      if (same4 === 0) orphanCount++;
      if (hasTransparentNeighbor) {
        exteriorCount++;
        if (c === 0x120022ff) exteriorInkCount++;
      }
    }
  }
  return {
    totalOpaque,
    orphanRatio: totalOpaque ? orphanCount / totalOpaque : 0,
    exteriorInkRatio: exteriorCount ? exteriorInkCount / exteriorCount : 0,
  };
}

test('Phase 7A: knight-heroic.sculta lints cleanly and GLB loader validates all 27 named parts', () => {
  assert.ok(existsSync(DEFAULT_SCULTA_SCRIPT_PATH), 'Missing knight-heroic.sculta');
  assert.ok(existsSync(DEFAULT_SCULTA_GLB_PATH), 'Missing knight-heroic.glb');

  const scultaBin = findScultaBinary();
  if (scultaBin) {
    const isScript = /\.(?:[cm]?js)$/i.test(scultaBin);
    const args = ['lint', '--strict', DEFAULT_SCULTA_SCRIPT_PATH];
    execFileSync(isScript ? process.execPath : scultaBin, isScript ? [scultaBin, ...args] : args, {
      timeout: 15_000,
      windowsHide: true,
    });
  }

  const glbBytes = readFileSync(DEFAULT_SCULTA_GLB_PATH);
  const scene = parseGlbScene(glbBytes);
  assert.equal(scene.parts.length, 27);
  for (const name of ['part_torso_cuirass', 'part_tasset_l', 'part_tasset_r', 'part_boot_l', 'part_boot_r', 'part_weapon_blade']) {
    assert.ok(scene.parts.some(p => p.name === name), `Missing GLB part ${name}`);
  }
  assert.throws(() => parseGlbScene(glbBytes.subarray(0, 12)), /GLB|invalid|short/i);
});

test('Phase 7A Quantitative Gate vs Warrior-V1.3: idle/walk/slash alpha, sel-out, orphan<=10.4%, leg gap & polish persistence', async () => {
  const knight = buildStarterAsset('mannequin-64-4dir');
  const idleRes = await bakeScultaActionToAsset(knight, { action: 'idle', directions: [...MANNEQUIN_DIRECTIONS], replaceFrames: true });
  assert.equal(idleRes.semiTransparentPixels, 0);
  assert.equal(idleRes.totalFramesAdded, 24);
  assert.ok(idleRes.elapsedMs < 2000, `Idle bake too slow: ${idleRes.elapsedMs}ms`);
  assert.deepEqual(knight.metadata.pivot, { x: 0.5, y: 51 / 64 });
  assert.deepEqual(knight.layers.map(l => l.name), [...MANNEQUIN_LAYERS]);

  // Check Idle Down proportions, grounding at y=51, inter-leg gap, lineless sel-out & orphan ratio.
  const idleDownTag = knight.tags.find(t => t.name === 'idle-down')!;
  assert.ok(idleDownTag);
  const idleDownIdx = knight.frames.findIndex(f => f.id === idleDownTag.from);
  const idleBody = compositeWithoutShadow(knight, knight.frames[idleDownIdx].id);
  const idleBox = measureBBox(idleBody, 64, 64);
  assert.ok(idleBox.maxY >= 50 && idleBox.maxY <= 52, `Boot sole must sit at y=51±1, got ${idleBox.maxY}`);
  assert.ok(idleBox.h >= 36 && idleBox.h <= 46, `Heroic 64x64 height should be ~38-44px, got ${idleBox.h}`);

  // Confirm visible negative-space gap between left and right legs above boot soles.
  let gapRows = 0;
  for (let y = idleBox.maxY - 9; y <= idleBox.maxY - 2; y++) {
    let firstOn = -1, lastOn = -1, rowCount = 0;
    for (let x = 0; x < 64; x++) {
      if ((idleBody[y * 64 + x] & 255) >= 128) {
        if (firstOn < 0) firstOn = x;
        lastOn = x;
        rowCount++;
      }
    }
    if (firstOn >= 0 && lastOn - firstOn + 1 > rowCount + 1) gapRows++;
  }
  assert.ok(gapRows >= 2, `Expected >= 2 rows with inter-leg negative-space gap, got ${gapRows}`);

  const idleMetrics = measureCraftMetrics(idleBody, 64, 64);
  assert.ok(idleMetrics.exteriorInkRatio <= 0.25, `warrior-selout exterior #120022 must be <= 25%, got ${(idleMetrics.exteriorInkRatio * 100).toFixed(1)}%`);
  assert.ok(idleMetrics.orphanRatio <= 0.104, `Idle orphan ratio must be <= 10.4%, got ${(idleMetrics.orphanRatio * 100).toFixed(1)}%`);

  // Verify idle breathing isn't completely static across frames.
  const idleNext = compositeWithoutShadow(knight, knight.frames[idleDownIdx + 1].id);
  let idleDelta = 0;
  for (let i = 0; i < idleBody.length; i++) if (idleBody[i] !== idleNext[i]) idleDelta++;
  assert.ok(idleDelta >= 4, `Expected subtle sub-pixel breathing delta in idle, got ${idleDelta}`);

  // Verify strict binary alpha & polish preservation on replaceFrames: true.
  const polishLayer = knight.layers.find(l => l.name === 'polish')!;
  const polishCel = celFor(knight, polishLayer.id, knight.frames[idleDownIdx].id, true)!;
  polishCel.data![10 * 64 + 10] = 0xf2bf57ff;
  bakeScultaActionSync(knight, { action: 'idle', directions: [...MANNEQUIN_DIRECTIONS], replaceFrames: true });
  const reloadedIdleDown = knight.tags.find(t => t.name === 'idle-down')!;
  assert.equal(celFor(knight, polishLayer.id, reloadedIdleDown.from)?.data?.[10 * 64 + 10], 0xf2bf57ff);

  // Append Walk (8f) and Slash (6f) across 4 directions and inspect exaggeration + smear/dust + craft metrics.
  const walkRes = bakeScultaActionSync(knight, { action: 'walk', directions: [...MANNEQUIN_DIRECTIONS], replaceFrames: false });
  const slashRes = bakeScultaActionSync(knight, { action: 'slash', directions: [...MANNEQUIN_DIRECTIONS], replaceFrames: false });
  assert.equal(walkRes.semiTransparentPixels, 0);
  assert.equal(slashRes.semiTransparentPixels, 0);
  assert.ok(walkRes.elapsedMs < 2000 && slashRes.elapsedMs < 2000);

  const idleRightTag = knight.tags.find(t => t.name === 'idle-right')!;
  const idleRightW = measureBBox(compositeWithoutShadow(knight, idleRightTag.from), 64, 64).w;

  const walkRightTag = knight.tags.find(t => t.name === 'walk-right')!;
  const walkStart = knight.frames.findIndex(f => f.id === walkRightTag.from);
  let maxWalkW = 0;
  for (let i = 0; i < walkRes.frameCount; i++) {
    const fBuf = compositeWithoutShadow(knight, knight.frames[walkStart + i].id);
    maxWalkW = Math.max(maxWalkW, measureBBox(fBuf, 64, 64).w);
    const m = measureCraftMetrics(fBuf, 64, 64);
    assert.ok(m.orphanRatio <= 0.104, `Walk frame ${i} orphan ratio ${(m.orphanRatio * 100).toFixed(1)}% > 10.4%`);
  }
  assert.ok(maxWalkW >= Math.ceil(idleRightW * 1.25), `Walk stride width ${maxWalkW}px should expand >=1.25x idle (${idleRightW}px)`);

  const slashRightTag = knight.tags.find(t => t.name === 'slash-right')!;
  const slashStart = knight.frames.findIndex(f => f.id === slashRightTag.from);
  const slashPeakBuf = compositeWithoutShadow(knight, knight.frames[slashStart + 2].id);
  const slashPeakW = measureBBox(slashPeakBuf, 64, 64).w;
  assert.ok(slashPeakW >= 40 && slashPeakW >= Math.ceil(idleBox.w * 1.8), `Slash peak width ${slashPeakW}px should expand >=1.8x idle body (${idleBox.w}px)`);
  assert.ok(slashPeakBuf.includes(WARRIOR_RAMPS.smear.outer), 'Slash peak must use crisp #fcfcfc smear outer highlight');
  assert.ok(slashPeakBuf.includes(WARRIOR_RAMPS.smear.inner), 'Slash peak must use #8173a8 smear inner tone');

  for (const frame of knight.frames) {
    const comp = composite(knight, frame.id);
    for (const px of comp.data) {
      const a = px & 255;
      assert.ok(a === 0 || a === 255, `Non-binary composite alpha ${a}`);
    }
  }

  // Head variants render distinct faces while staying binary clean.
  const visorAsset = buildStarterAsset('mannequin-64-4dir');
  bakeScultaActionSync(visorAsset, { action: 'idle', directions: ['down'], headStyle: 'closed-visor', replaceFrames: true });
  const visorBuf = compositeWithoutShadow(visorAsset, visorAsset.frames[0].id);
  let headDiff = 0;
  for (let i = 0; i < visorBuf.length; i++) if (visorBuf[i] !== idleBody[i]) headDiff++;
  assert.ok(headDiff > 15, 'closed-visor headStyle must visibly alter knight face pixels');
});

test('Phase 7A: MCP sculta_bake & blender_bake(engine=sculta) produce valid documents in WorkbenchEngine', async () => {
  const root = temporary();
  const engine = new WorkbenchEngine(root, { studioPort: 65532 });
  const created = await engine.execute('create_project', { name: 'Sculta Knight Hero', w: 64, h: 64 });
  const projectId = String(created.data.projectId);

  const res = await engine.execute('sculta_bake', {
    projectId,
    action: 'slash',
    directions: ['down', 'right'],
    headStyle: 'open-sallet',
    edgeStyle: 'warrior-selout',
    replaceFrames: true,
  });
  assert.equal(res.data.action, 'slash');
  assert.equal(res.data.semiTransparentPixels, 0);
  assert.deepEqual(res.data.tagsCreated, ['slash-down', 'slash-right']);

  const compat = await engine.execute('blender_bake', {
    projectId,
    engine: 'sculta',
    action: 'hurt',
    directions: ['down'],
    replaceFrames: false,
  });
  assert.equal(compat.data.action, 'hurt');
  assert.equal(compat.data.semiTransparentPixels, 0);

  const doc = (engine as any).store.load(projectId, true);
  validateDocument(doc);

  await assert.rejects(
    engine.execute('blender_bake', { projectId, engine: 'blender', action: 'walk' }),
    /does not support action/i,
  );
});

test('Phase 7A: hardening guards validate packaging, polish loss, layer state, durations, and GLB bounds', () => {
  const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8')) as { files?: string[] };
  assert.ok(pkg.files?.includes('tools/sculta-rig/knight-heroic.glb'), 'package.json files must include knight-heroic.glb');
  assert.ok(pkg.files?.includes('tools/sculta-rig/knight-heroic.sculta'), 'package.json files must include knight-heroic.sculta');

  const asset = buildStarterAsset('mannequin-64-4dir');
  bakeScultaActionSync(asset, { action: 'idle', directions: ['down'], replaceFrames: true });
  const polishLayer = asset.layers.find(l => l.name === 'polish')!;
  const torsoLayer = asset.layers.find(l => l.name === 'torso')!;
  torsoLayer.visible = false;
  torsoLayer.opacity = 128;

  // Partial-alpha polish must survive identical replaceFrames while generated layers reset visible=true & opacity=255.
  celFor(asset, polishLayer.id, asset.frames[0].id, true)!.data![5 * 64 + 5] = 0xabcdef80;
  celFor(asset, polishLayer.id, asset.frames[5].id, true)!.data![6 * 64 + 6] = 0x112233ff;
  bakeScultaActionSync(asset, { action: 'idle', directions: ['down'], replaceFrames: true });
  assert.equal(celFor(asset, polishLayer.id, asset.frames[0].id)?.data?.[5 * 64 + 5], 0xabcdef80);
  const reloadedTorso = asset.layers.find(l => l.name === 'torso')!;
  assert.equal(reloadedTorso.visible, true);
  assert.equal(reloadedTorso.opacity, 255);

  const beforeFrames = asset.frames.length;
  // Shortening clip or switching action while trailing polish exists must throw without mutating asset.
  assert.throws(
    () => bakeScultaActionSync(asset, { action: 'idle', directions: ['down'], frameCount: 4, replaceFrames: true }),
    /unmatched/i,
  );
  assert.equal(asset.frames.length, beforeFrames);
  assert.throws(
    () => bakeScultaActionSync(asset, { action: 'hurt', directions: ['down'], replaceFrames: true }),
    /unmatched/i,
  );
  assert.equal(asset.frames.length, beforeFrames);

  // Overlapping tag over painted idle-down must not break an identical replaceFrames rebake.
  asset.tags.push({ id: 'tag_overlap_preview', name: 'preview', from: asset.frames[0].id, to: asset.frames[5].id, direction: 'forward', loop: true });
  bakeScultaActionSync(asset, { action: 'idle', directions: ['down'], replaceFrames: true });
  assert.equal(celFor(asset, polishLayer.id, asset.frames[0].id)?.data?.[5 * 64 + 5], 0xabcdef80);

  // Appending a clip must preserve existing layer visibility and existing idle frame pixels.
  const idle0BeforeAppend = composite(asset, asset.frames[0].id).data;
  const shadowBeforeAppend = asset.layers.find(l => l.name === 'shadow')!;
  shadowBeforeAppend.visible = false;
  const idleNoShadowBefore = composite(asset, asset.frames[0].id).data;
  assert.ok(idle0BeforeAppend.some((px, i) => px !== idleNoShadowBefore[i]), 'hiding shadow must affect frame 0 composite');
  bakeScultaActionSync(asset, { action: 'walk', directions: ['down'], replaceFrames: false });
  assert.equal(asset.layers.find(l => l.name === 'shadow')!.visible, false);
  assert.deepEqual(composite(asset, asset.frames[0].id).data, idleNoShadowBefore);

  // Duplicate "polish" image layers with painted pixels must be rejected before replaceFrames mutates the asset.
  const duplicatePolish = newLayer('polish', 'image');
  asset.layers.push(duplicatePolish);
  celFor(asset, duplicatePolish.id, asset.frames[0].id, true)!.data![1] = 0xff0000ff;
  const framesWithDupPolish = asset.frames.length;
  assert.throws(
    () => bakeScultaActionSync(asset, { action: 'idle', directions: ['down'], replaceFrames: true }),
    /multiple "polish"/i,
  );
  assert.equal(asset.frames.length, framesWithDupPolish);

  // clearPolish: true explicitly opts into discarding unmatched / ambiguous polish cels.
  bakeScultaActionSync(asset, { action: 'hurt', directions: ['down'], replaceFrames: true, clearPolish: true });
  assert.equal(asset.frames.length, 4);

  // Blob-backed unhydrated "polish" cel must reject replaceFrames unless clearPolish: true.
  const blobAsset = buildStarterAsset('mannequin-64-4dir');
  bakeScultaActionSync(blobAsset, { action: 'idle', directions: ['down'], replaceFrames: true });
  const blobPolishLayer = blobAsset.layers.find(l => l.name === 'polish')!;
  const blobCel = celFor(blobAsset, blobPolishLayer.id, blobAsset.frames[0].id, true)!;
  delete blobCel.data;
  blobCel.blob = 'sha256-unhydrated-polish-cel';
  assert.throws(
    () => bakeScultaActionSync(blobAsset, { action: 'idle', directions: ['down'], replaceFrames: true }),
    /blob-backed/i,
  );
  assert.equal(celFor(blobAsset, blobPolishLayer.id, blobAsset.frames[0].id)?.blob, 'sha256-unhydrated-polish-cel');
  bakeScultaActionSync(blobAsset, { action: 'idle', directions: ['down'], replaceFrames: true, clearPolish: true });
  assert.equal(celFor(blobAsset, blobPolishLayer.id, blobAsset.frames[0].id)?.blob, undefined);

  // Grouped mannequin layer (e.g. shadow inside a hidden group) keeps hierarchy, order, and existing pixels during append.
  const groupedAsset = buildStarterAsset('mannequin-64-4dir');
  bakeScultaActionSync(groupedAsset, { action: 'idle', directions: ['down'], replaceFrames: true });
  const hiddenGroup = newLayer('shadow-group', 'group');
  hiddenGroup.visible = false;
  groupedAsset.layers.unshift(hiddenGroup);
  groupedAsset.layers.find(l => l.name === 'shadow')!.parent = hiddenGroup.id;
  const orderBeforeAppend = groupedAsset.layers.map(l => l.id);
  const frame0GroupedBefore = composite(groupedAsset, groupedAsset.frames[0].id).data;
  bakeScultaActionSync(groupedAsset, { action: 'walk', directions: ['down'], replaceFrames: false });
  assert.equal(groupedAsset.layers.find(l => l.name === 'shadow')!.parent, hiddenGroup.id);
  assert.deepEqual(groupedAsset.layers.map(l => l.id), orderBeforeAppend);
  assert.deepEqual(composite(groupedAsset, groupedAsset.frames[0].id).data, frame0GroupedBefore);

  // Non-integer durationMs throws cleanly without mutating asset.
  assert.throws(
    () => bakeScultaActionSync(asset, { action: 'idle', directions: ['down'], durationMs: 1.5, replaceFrames: false }),
    /duration/i,
  );
  assert.equal(asset.frames.length, 4);

  // Extreme orthoScale, oversized GLB payload, & multi-primitive decoded budget overflow reject safely.
  const scene = loadKnightGlbScene();
  const pose = evaluateKnightPose('idle', 0, 6, 'down');
  assert.throws(
    () => rasterizeSceneGBuffer(scene, pose, 'down', { orthoScale: 1e-12 }),
    /Invalid Sculta raster/i,
  );
  assert.throws(
    () => parseGlbScene(new Uint8Array(MAX_SCULTA_GLB_BYTES + 1)),
    /byte limit/i,
  );

  const jsonPayload = JSON.stringify({
    asset: { version: '2.0' },
    buffers: [{ byteLength: 36 }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    accessors: [
      { bufferView: 0, componentType: 5126, type: 'VEC3', count: 3 },
      { bufferView: 0, componentType: 5126, type: 'VEC3', count: MAX_SCULTA_GLB_VERTICES },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }, { attributes: { POSITION: 1 } }] }],
    nodes: [{ mesh: 0 }],
    scenes: [{ nodes: [0] }],
    scene: 0,
  });
  const jsonBytes = Buffer.from(jsonPayload + ' '.repeat((4 - (jsonPayload.length % 4)) % 4), 'utf8');
  const glbBytes = Buffer.alloc(12 + 8 + jsonBytes.length + 8 + 36);
  glbBytes.writeUInt32LE(0x46546c67, 0);
  glbBytes.writeUInt32LE(2, 4);
  glbBytes.writeUInt32LE(glbBytes.length, 8);
  glbBytes.writeUInt32LE(jsonBytes.length, 12);
  glbBytes.writeUInt32LE(0x4e4f534a, 16);
  jsonBytes.copy(glbBytes, 20);
  const binChunkOffset = 20 + jsonBytes.length;
  glbBytes.writeUInt32LE(36, binChunkOffset);
  glbBytes.writeUInt32LE(0x004e4942, binChunkOffset + 4);
  assert.throws(
    () => parseGlbScene(glbBytes),
    /vertex\/index limit/i,
  );

  // Compatibility schema advertises walk/hurt only when engine='sculta'.
  const blenderDef = WORKBENCH_TOOL_DEFINITIONS.find(t => t.name === 'blender_bake')!.inputSchema as {
    then?: { properties?: { action?: { enum?: string[] } } };
    else?: { properties?: { action?: { enum?: string[] } } };
  };
  assert.deepEqual(blenderDef.then?.properties?.action?.enum, ['slash', 'thrust', 'spin', 'cast', 'idle', 'walk', 'hurt']);
  assert.deepEqual(blenderDef.else?.properties?.action?.enum, ['slash', 'thrust', 'spin', 'cast', 'idle']);
});
