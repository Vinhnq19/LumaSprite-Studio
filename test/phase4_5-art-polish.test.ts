import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { computeBlenderSmearCenterDeg } from '../src/index.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { decodePng } from '../src/node/studio/png.ts';
import {
  DEFAULT_MANNEQUIN_PALETTE,
  MANNEQUIN_DIRECTIONS,
  MANNEQUIN_LAYERS,
  rigGroundYForHeight,
} from '../src/rig/mannequin.ts';
import { celFor, composite, newLayer, validateDocument } from '../src/studio/pixel/model.ts';
import type { PixelAsset } from '../src/studio/pixel/model.ts';
import { channels, luma8 } from '../src/studio/raster.ts';
import { findBlenderBinary } from '../src/workbench/blender-bridge.ts';
import { generateNormalMap, generateNormalMapFromLayers } from '../src/workbench/normal-map.ts';
import {
  cleanMixels,
  KNIGHT_20_PALETTE,
  parsePaletteText,
  snapPalette,
} from '../src/workbench/palette-snapper.ts';
import { snapPixelGrid } from '../src/workbench/pixel-snapper.ts';
import { WorkbenchEngine } from '../src/workbench/session.ts';

const roots: string[] = [];
const temporary = () => {
  const p = mkdtempSync(join(tmpdir(), 'pxl-phase45-test-'));
  roots.push(p);
  return p;
};
afterEach(() => {
  for (const root of roots.splice(0)) {
    assert.equal(resolve(dirname(root)), resolve(tmpdir()));
    rmSync(root, { recursive: true, force: true });
  }
});

function pixelBounds(asset: PixelAsset, frameId: string, layers = asset.layers.filter(l => l.name !== 'shadow')) {
  let minX = asset.w;
  let maxX = -1;
  let minY = asset.h;
  let maxY = -1;
  for (const layer of layers) {
    const d = celFor(asset, layer.id, frameId)?.data;
    if (!d) continue;
    for (let y = 0; y < asset.h; y++) {
      for (let x = 0; x < asset.w; x++) {
        if ((d[y * asset.w + x] & 255) > 0) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  }
  return { minX, maxX, minY, maxY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function slashFrames(asset: PixelAsset, direction: string) {
  const tag = asset.tags.find(t => t.name === `slash-${direction}`);
  assert.ok(tag, `Missing slash-${direction}`);
  const start = asset.frames.findIndex(f => f.id === tag.from);
  assert.ok(start >= 0);
  assert.equal(asset.frames[start + 5]?.id, tag.to, `Expected six frames in ${tag.name}`);
  return asset.frames.slice(start, start + 6);
}

async function createKnightProject() {
  const root = temporary();
  const engine = new WorkbenchEngine(root, { studioPort: 65533 });
  const created = await engine.execute('create_project', { name: 'Knight', w: 64, h: 64, kitId: 'mannequin-64-4dir' });
  return { engine, store: new PixelStore(root), projectId: String(created.data.projectId) };
}

test('Knight 64x64 Proportions, Z-order depth & Polish layer preservation across rigs & Blender', async () => {
  assert.ok(MANNEQUIN_LAYERS.indexOf('far-arm') < MANNEQUIN_LAYERS.indexOf('torso'));
  assert.ok(MANNEQUIN_LAYERS.indexOf('cape-back') < MANNEQUIN_LAYERS.indexOf('torso'));
  assert.equal(MANNEQUIN_LAYERS[MANNEQUIN_LAYERS.length - 1], 'polish');
  assert.equal(rigGroundYForHeight(64), 51);
  assert.equal(rigGroundYForHeight(48), 39);

  const root = temporary();
  const engine = new WorkbenchEngine(root, { studioPort: 65533 });
  const created = await engine.execute('create_project', { name: 'Knight Polish Guard', w: 64, h: 64, kitId: 'mannequin-64-4dir' });
  const projectId = String(created.data.projectId);

  const proj0 = (engine as any).store.load(projectId, true);
  const asset0 = proj0.assets[0];
  assert.equal(asset0.layers.length, 10);

  // Standing 4-dir body sits in 38..44px envelope with boot sole near y=51 and 0 edge clipping
  for (const frame of asset0.frames) {
    const b = pixelBounds(asset0, frame.id);
    assert.ok(b.h >= 38 && b.h <= 44, `Expected 38..44px Knight height, got ${b.h}`);
    assert.ok(Math.abs(b.maxY - 52) <= 1, `Expected boot bottom near y=51..52, got ${b.maxY}`);
    assert.ok(b.minX >= 2 && b.maxX <= 61 && b.minY >= 2 && b.maxY <= 61, 'Knight clipped canvas border');
  }

  // Generate 2D Walk (8f) + Slash (6f) for right/left -> weighted durations + 2-tone smear + no clipping
  await engine.execute('rig_generate_cycle', {
    projectId,
    cycle: 'all',
    directions: ['down', 'right', 'left'],
    handGrip: 'grip-angled',
    replaceFrames: true,
  });

  // Paint a signature hand-polish pixel on slash-right frame +2
  const sTagInit = (engine as any).store.load(projectId, true).assets[0].tags.find((t: any) => t.name === 'slash-right');
  const sIdxInit = (engine as any).store.load(projectId, true).assets[0].frames.findIndex((f: any) => f.id === sTagInit.from);
  await engine.execute('draw_batch', {
    projectId,
    layer: 'polish',
    frame: sIdxInit + 2,
    ops: [{ op: 'draw_pixels', pixels: [{ x: 32, y: 20, color: '#fbffe2' }] }],
  });

  // Regenerating ALL cycles with replaceFrames=true MUST preserve 'polish' on slash-right#2!
  await engine.execute('rig_generate_cycle', {
    projectId,
    cycle: 'all',
    directions: ['left', 'down', 'right'],
    handGrip: 'grip-angled',
    replaceFrames: true,
  });
  const afterCycle = (engine as any).store.load(projectId, true).assets[0];
  const polishLayer = afterCycle.layers.find((l: any) => l.name === 'polish');
  const sTagAfter = afterCycle.tags.find((t: any) => t.name === 'slash-right');
  const sIdxAfter = afterCycle.frames.findIndex((f: any) => f.id === sTagAfter.from);
  assert.equal(celFor(afterCycle, polishLayer.id, afterCycle.frames[sIdxAfter + 2].id)?.data?.[20 * 64 + 32], 0xfbffe2ff);

  // Explicit weaponAngleDeg MUST override grip-angled pose weapon orientation
  for (const dir of MANNEQUIN_DIRECTIONS) {
    const pose = { projectId, frame: 0, dir, handGrip: 'grip-angled' };
    await engine.execute('rig_pose', { ...pose, weaponAngleDeg: -75 });
    const angA = composite((engine as any).store.load(projectId, true).assets[0], afterCycle.frames[0].id).data;
    await engine.execute('rig_pose', { ...pose, weaponAngleDeg: 85 });
    const angB = composite((engine as any).store.load(projectId, true).assets[0], afterCycle.frames[0].id).data;
    assert.ok(angA.some((px, idx) => px !== angB[idx]), `weaponAngleDeg override must rotate the grip-angled sword facing ${dir}`);
  }

  const afterPose = (engine as any).store.load(projectId, true).assets[0];
  const slashRightTag = afterPose.tags.find((t: any) => t.name === 'slash-right');
  assert.ok(slashRightTag);
  const sFrom = afterPose.frames.findIndex((f: any) => f.id === slashRightTag.from);
  assert.equal(afterPose.frames[sFrom].duration, 110);
  assert.equal(afterPose.frames[sFrom + 2].duration, 75);
  const peakComp = composite(afterPose, afterPose.frames[sFrom + 2].id);
  assert.ok(peakComp.data.some(px => px === DEFAULT_MANNEQUIN_PALETTE.smearInner));
  const peakBounds = pixelBounds(afterPose, afterPose.frames[sFrom + 2].id);
  assert.ok(peakBounds.minX >= 2 && peakBounds.maxX <= 61 && peakBounds.minY >= 2 && peakBounds.maxY <= 61);
});

for (const operation of ['rig_generate_cycle', 'blender_bake']) {
  test(`${operation} preserves tagged polish without bleeding into a swapped direction`, async () => {
    const { engine, store, projectId } = await createKnightProject();
    const options = operation === 'rig_generate_cycle' ? { cycle: 'slash' } : { action: 'slash', frameCount: 6 };
    const regenerate = (directions: string[]) =>
      engine.execute(operation, { projectId, ...options, directions, replaceFrames: true });
    await regenerate(['right', 'left']);

    const pixel = 4 * 64 + 4;
    const before = store.load(projectId, true).assets[0];
    const polish = before.layers.find(l => l.name === 'polish')!;
    const right = slashFrames(before, 'right')[2];
    assert.equal(before.frames[2].id, right.id);
    assert.equal(celFor(before, polish.id, slashFrames(before, 'left')[2].id)?.data?.[pixel], 0);
    await engine.execute('draw_batch', {
      projectId, layer: polish.id, frame: right.id,
      ops: [{ op: 'draw_pixels', pixels: [{ x: 4, y: 4, color: '#ed49a3' }] }],
    });

    await regenerate(['left', 'right']);
    const after = store.load(projectId, true).assets[0];
    const left = slashFrames(after, 'left')[2];
    assert.equal(after.frames[2].id, left.id);
    assert.equal(celFor(after, polish.id, slashFrames(after, 'right')[2].id)?.data?.[pixel], 0xed49a3ff);
    assert.equal(celFor(after, polish.id, left.id)?.data?.[pixel], 0);
  });

  test(`${operation} append keeps new polish blank and replaceFrames blocks ambiguous duplicate polish tags`, async () => {
    const { engine, store, projectId } = await createKnightProject();
    const options = operation === 'rig_generate_cycle' ? { cycle: 'slash' } : { action: 'slash', frameCount: 6 };
    await engine.execute(operation, { projectId, ...options, directions: ['right'], replaceFrames: true });

    const pixel = 5 * 64 + 5;
    const firstAsset = store.load(projectId, true).assets[0];
    const polish = firstAsset.layers.find(l => l.name === 'polish')!;
    const firstTarget = firstAsset.frames[2];
    await engine.execute('draw_batch', {
      projectId, layer: polish.id, frame: firstTarget.id,
      ops: [{ op: 'draw_pixels', pixels: [{ x: 5, y: 5, color: '#ed49a3' }] }],
    });

    // Appending a second 'slash-right' cycle (replaceFrames=false) MUST NOT clone polish onto the new frames.
    await engine.execute(operation, { projectId, ...options, directions: ['right'], replaceFrames: false });
    const appended = store.load(projectId, true).assets[0];
    assert.equal(appended.frames.length, 12);
    assert.equal(appended.tags.filter(t => t.name === 'slash-right').length, 2);
    assert.equal(celFor(appended, polish.id, appended.frames[2].id)?.data?.[pixel], 0xed49a3ff);
    assert.equal(celFor(appended, polish.id, appended.frames[8].id)?.data?.[pixel], 0);

    // Paint a second distinct polish color on the appended duplicate tag's frame 2.
    await engine.execute('draw_batch', {
      projectId, layer: polish.id, frame: appended.frames[8].id,
      ops: [{ op: 'draw_pixels', pixels: [{ x: 5, y: 5, color: '#22cc88' }] }],
    });

    // Destructive replaceFrames=true without clearPolish MUST refuse before wiping frames so neither color is lost.
    await assert.rejects(
      () => engine.execute(operation, { projectId, ...options, directions: ['right'], replaceFrames: true }),
      /slash-right/,
    );
    const intact = store.load(projectId, true).assets[0];
    assert.equal(intact.frames.length, 12);
    assert.equal(celFor(intact, polish.id, intact.frames[2].id)?.data?.[pixel], 0xed49a3ff);
    assert.equal(celFor(intact, polish.id, intact.frames[8].id)?.data?.[pixel], 0x22cc88ff);

    // Explicit clearPolish=true overrides the duplicate-tag guard cleanly.
    await engine.execute(operation, { projectId, ...options, directions: ['right'], replaceFrames: true, clearPolish: true });
    const cleared = store.load(projectId, true).assets[0];
    assert.equal(cleared.frames.length, 6);
    assert.equal(celFor(cleared, polish.id, cleared.frames[2].id)?.data?.[pixel], 0);
  });
}

test('rig_generate_cycle promotes trapped polish above a painted custom group', async () => {
  const { engine, store, projectId } = await createKnightProject();
  const doc = store.load(projectId, true);
  const asset = doc.assets[0];
  const frameId = asset.frames[0].id;
  const pixel = 4 * asset.w + 4;
  const polish = asset.layers.find(l => l.name === 'polish')!;
  // The group shares a canonical name, and the earlier root torso takes precedence over the child image.
  const group = newLayer('polish', 'group');
  const child = newLayer('torso', 'image', group.id);
  asset.layers.push(group, child);
  polish.parent = group.id;
  celFor(asset, polish.id, frameId, true)!.data![pixel] = 0xed49a3ff;
  celFor(asset, child.id, frameId, true)!.data![pixel] = 0x3377ccff;
  assert.equal(composite(asset, frameId).data[pixel], 0x3377ccff);
  validateDocument(doc);
  store.save(projectId, doc.revision, doc);

  await engine.execute('rig_generate_cycle', { projectId, cycle: 'slash', directions: ['right'], replaceFrames: false });
  const after = store.load(projectId, true).assets[0];
  assert.equal(after.layers.find(l => l.id === polish.id)!.parent, undefined);
  assert.equal(after.layers.find(l => l.id === child.id)!.parent, group.id);
  assert.equal(celFor(after, child.id, frameId)?.data?.[pixel], 0x3377ccff);
  assert.equal(composite(after, frameId).data[pixel], 0xed49a3ff);
});

test('generate_normal_map excludes a painted image beneath a hidden ancestor', async () => {
  const { engine, store, projectId } = await createKnightProject();
  const doc = store.load(projectId, true);
  const asset = doc.assets[0];
  const hidden = newLayer('Hidden', 'group');
  hidden.visible = false;
  const group = newLayer('Visible group', 'group', hidden.id);
  const child = newLayer('Visible paint', 'image', group.id);
  asset.layers.push(hidden, group, child);
  const pixel = 4 * asset.w + 4;
  celFor(asset, child.id, asset.frames[0].id, true)!.data![pixel] = 0xed49a3ff;
  validateDocument(doc);
  store.save(projectId, doc.revision, doc);

  const normalPixel = async () => {
    const normal = await engine.execute('generate_normal_map', { projectId, mode: 'frame', frame: 0 });
    return decodePng(Buffer.from(normal.images![0].dataBase64, 'base64')).data[pixel];
  };
  assert.equal(await normalPixel(), 0);
  await engine.execute('manage_layer', { projectId, action: 'set_visible', layer: hidden.id, visible: true });
  assert.equal((await normalPixel()) & 255, 255);
});

test('Blender smear steering stays continuous and bounded in every direction', () => {
  const defaults = { down: 85, up: -85, right: -30, left: -150 };
  for (const dir of MANNEQUIN_DIRECTIONS) {
    const base = defaults[dir];
    const center = (tip?: number) => computeBlenderSmearCenterDeg(dir, tip);
    assert.equal(center(), base);
    assert.equal(center(NaN), base);
    assert.ok(Math.abs(center(179) - center(-179)) < 1, `${dir} representation seam`);
    assert.ok(Math.abs(center(base + 179) - center(base - 179)) < 1, `${dir} antipode`);
    for (let tip = -180; tip <= 180; tip++) assert.ok(Math.abs(center(tip) - base) <= 18);
    assert.equal(center(base + 90), base + 18);
    assert.equal(center(base - 90), base - 18);
  }
});

test('Palette Snapper (OKLab + .hex parser), Clean Mixels & Pixel Grid Snapper work deterministically', () => {
  const parsedHex = parsePaletteText(`
; Lospec sample
#120022
320632
#fcfcfc
  `);
  assert.deepEqual(parsedHex, [0x120022ff, 0x320632ff, 0xfcfcfcff]);

  // 2x upscaled block image with subtle edge noise -> snaps cleanly to 1/2 dimensions and cleans low-contrast speckle
  const w = 16;
  const h = 16;
  const upscaled = new Uint32Array(w * h);
  for (let y = 2; y < 14; y++) {
    for (let x = 2; x < 14; x++) {
      upscaled[y * w + x] = x < 8 ? 0x455163ff : 0x7e8e93ff;
    }
  }
  const snapped = snapPixelGrid(upscaled, w, h, { palette: KNIGHT_20_PALETTE, cleanMixels: true });
  assert.equal(snapped.detectedCellSize, 2);
  assert.equal(snapped.w, 8);
  assert.equal(snapped.h, 8);

  // Isolated 1px low-contrast speckle inside uniform patch is cleaned while dark outlines & specular glints remain untouched
  const noisy = new Uint32Array(8 * 8);
  for (let y = 1; y <= 6; y++) {
    for (let x = 1; x <= 6; x++) {
      noisy[y * 8 + x] = (x === 1 || x === 6 || y === 1 || y === 6) ? 0x120022ff : 0x455163ff;
    }
  }
  noisy[3 * 8 + 3] = 0x4b5769ff; // low-contrast stray mixel
  noisy[2 * 8 + 2] = 0xfcfcfcff; // high-luma specular glint (protected)
  const cleaned = cleanMixels(noisy, 8, 8);
  assert.equal(cleaned.cleanedPixels, 1);
  assert.equal(cleaned.data[3 * 8 + 3], 0x455163ff);
  assert.equal(cleaned.data[2 * 8 + 2], 0xfcfcfcff);

  // If external Knight pack imageonline/00.png exists on disk, verify real 882 -> <=20 color cleanup & determinism
  const knight00Path = resolve('D:/Download/Knight pack/imageonline/00.png');
  if (existsSync(knight00Path)) {
    const png00 = decodePng(readFileSync(knight00Path));
    const snap1 = snapPalette(png00.data, png00.w, png00.h, KNIGHT_20_PALETTE, { mode: 'ramp-lightness' });
    const snap2 = snapPalette(png00.data, png00.w, png00.h, KNIGHT_20_PALETTE, { mode: 'ramp-lightness' });
    assert.ok(snap1.uniqueColorsBefore > 100);
    assert.ok(snap1.uniqueColorsAfter <= 20);
    assert.deepEqual(snap1.data, snap2.data);
    for (const px of snap1.data) {
      const a = px & 255;
      assert.ok(a === 0 || a === 255);
    }
  }
});

test('Normal Map Generator: OpenGL surface normals match directional bevels and preserve layered separation', () => {
  const w = 16;
  const h = 16;
  const base = new Uint32Array(w * h);
  const plate = new Uint32Array(w * h);
  for (let y = 2; y <= 13; y++) {
    for (let x = 2; x <= 13; x++) base[y * w + x] = 0x455163ff;
  }
  for (let y = 5; y <= 10; y++) {
    for (let x = 5; x <= 10; x++) plate[y * w + x] = 0xc3cbdbff;
  }
  const nMap = generateNormalMapFromLayers([base, plate], w, h, { strength: 1.5, convention: 'opengl' });
  assert.equal(nMap[0], 0); // transparent pixel remains 0
  // Left edge of base faces left (R < 128), top edge faces up in OpenGL (G > 128)
  const [lr, , , la] = channels(nMap[8 * w + 2]);
  assert.equal(la, 255);
  assert.ok(lr < 128, `Expected left normal R < 128, got ${lr}`);
  const [, tg, tb] = channels(nMap[2 * w + 8]);
  assert.ok(tg > 128, `Expected OpenGL top normal G > 128, got ${tg}`);
  assert.ok(tb > 128, `Expected positive Z normal B > 128, got ${tb}`);

  // Left edge of top-layer overlapping plate still bevels left independently!
  const [pr] = channels(nMap[8 * w + 5]);
  assert.ok(pr < 128, `Expected overlapping plate left edge R < 128, got ${pr}`);
  // Flat single-layer sanity
  assert.equal(generateNormalMap(base, w, h)[8 * w + 8] & 255, 255);
});

test('Blender 5.3 Armored Knight Slash Bake: matches y=51 ground, populates cape-back, adds smears & preserves polish', async () => {
  const blender = findBlenderBinary();
  assert.ok(blender);

  const root = temporary();
  const engine = new WorkbenchEngine(root, { studioPort: 65533 });
  const created = await engine.execute('create_project', { name: 'Knight Blender Bake', w: 64, h: 64, kitId: 'mannequin-64-4dir' });
  const projectId = String(created.data.projectId);

  const baked = await engine.execute('blender_bake', {
    projectId,
    action: 'slash',
    directions: [...MANNEQUIN_DIRECTIONS],
    frameCount: 6,
    replaceFrames: true,
  });

  assert.equal(baked.data.semiTransparentPixels, 0);
  assert.ok((baked.data.layersPopulated as string[]).includes('cape-back'));

  const proj = (engine as any).store.load(projectId, true);
  const asset: PixelAsset = proj.assets[0];
  assert.ok(Math.abs((asset.metadata.pivot?.y ?? 0) - 51 / 64) < 1e-4);

  const legs = asset.layers.filter(l => l.name === 'far-leg' || l.name === 'near-leg');
  assert.equal(legs.length, 2);
  for (const dir of MANNEQUIN_DIRECTIONS) {
    const soles = slashFrames(asset, dir).map((frame, index) => {
      const legMaxY = pixelBounds(asset, frame.id, legs).maxY;
      assert.ok(Math.abs(legMaxY - 51) <= 1, `slash-${dir}#${index} boot bottom at y=${legMaxY}`);
      return legMaxY;
    });
    assert.ok(Math.max(...soles) - Math.min(...soles) <= 1, `slash-${dir} boot drift: ${soles}`);
  }

  // Standing guard frame (f5 of slash-down) keeps Knight height compact and foot sole near y=51
  const guardBounds = pixelBounds(asset, asset.frames[5].id);
  assert.ok(guardBounds.h >= 36 && guardBounds.h <= 46, `Expected compact Knight height in Blender guard, got ${guardBounds.h}`);
  assert.ok(Math.abs(guardBounds.maxY - 51) <= 2, `Expected Blender foot sole near y=51, got ${guardBounds.maxY}`);

  // Cleave frame (f2 of slash-right) contains smearInner pixels + passes Normal Map tool
  const norm = await engine.execute('generate_normal_map', { projectId, mode: 'frame', frame: 2 });
  assert.equal(norm.data.w, 64);
  assert.ok(norm.images?.[0].dataBase64);
  const compF2Right = composite(asset, asset.frames[2 * 6 + 2].id);
  assert.ok(compF2Right.data.some(px => px === DEFAULT_MANNEQUIN_PALETTE.smearInner || luma8(px) >= 245));

  // Opacity=0 layer must be excluded from generate_normal_map output
  await engine.execute('manage_layer', { projectId, action: 'add', name: 'hidden-alpha-zero' });
  await engine.execute('draw_batch', {
    projectId,
    layer: 'hidden-alpha-zero',
    frame: 0,
    ops: [{ op: 'draw_pixels', pixels: [{ x: 2, y: 2, color: '#fcfcfc' }] }],
  });
  await engine.execute('manage_layer', { projectId, action: 'set_opacity', layer: 'hidden-alpha-zero', opacity: 0 });
  const normZero = await engine.execute('generate_normal_map', { projectId, mode: 'frame', frame: 0 });
  const normPng = decodePng(Buffer.from(normZero.images![0].dataBase64, 'base64'));
  assert.equal(normPng.data[2 * 64 + 2], 0);
});
