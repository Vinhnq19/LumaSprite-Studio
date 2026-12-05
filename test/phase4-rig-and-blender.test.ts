import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import {
  HAND_GRIP_POSES,
  MANNEQUIN_DIRECTIONS,
  MANNEQUIN_LAYERS,
  renderMannequinLayers,
} from '../src/rig/mannequin.ts';
import { blitPartRotated, rotSprite } from '../src/rig/rotsprite.ts';
import { computeWalkFootTarget, evaluateProceduralOverlay, solveTwoBoneIK } from '../src/rig/ik.ts';
import { celFor, composite, validateDocument, wireParse } from '../src/studio/pixel/model.ts';
import { buildStarterDocument } from '../src/studio/pixel/starter-kits.ts';
import { Img, luma8 } from '../src/studio/raster.ts';
import { findBlenderBinary } from '../src/workbench/blender-bridge.ts';
import { WorkbenchEngine } from '../src/workbench/session.ts';

const roots: string[] = [];
const temporary = () => {
  const p = mkdtempSync(join(tmpdir(), 'pxl-phase4-test-'));
  roots.push(p);
  return p;
};
afterEach(() => {
  for (const root of roots.splice(0)) {
    assert.equal(resolve(dirname(root)), resolve(tmpdir()));
    rmSync(root, { recursive: true, force: true });
  }
});

test('Base Kit Artifacts: mannequin-64-topdown-4dir.pxl and mannequin-rig.json are valid and modular', () => {
  const pxlPath = resolve('assets/base-kit/mannequin-64-topdown-4dir.pxl');
  const rigJsonPath = resolve('assets/base-kit/mannequin-rig.json');
  assert.ok(existsSync(pxlPath), 'Missing assets/base-kit/mannequin-64-topdown-4dir.pxl');
  assert.ok(existsSync(rigJsonPath), 'Missing assets/base-kit/mannequin-rig.json');

  const doc = wireParse(readFileSync(pxlPath, 'utf8'));
  validateDocument(doc);
  assert.equal(doc.assets.length, 2);

  const hero = doc.assets[0];
  assert.equal(hero.w, 64);
  assert.equal(hero.h, 64);
  assert.equal(hero.frames.length, 4);
  assert.deepEqual(
    hero.layers.map((l: { name: string }) => l.name),
    [...MANNEQUIN_LAYERS],
  );
  assert.equal(hero.metadata.pivot?.x, 0.5);
  assert.ok(Math.abs((hero.metadata.pivot?.y ?? 0) - 51 / 64) < 1e-4);

  const grips = doc.assets[1];
  assert.equal(grips.frames.length, 6);
  assert.deepEqual(
    grips.tags.map((t: { name: string }) => t.name),
    HAND_GRIP_POSES.map(p => `grip-${p}`),
  );

  // All 6 hand grip poses render distinct outputs on weapon-socket + near-arm.
  const gripHashes = new Set<string>();
  for (let i = 0; i < grips.frames.length; i++) {
    const comp = composite(grips, grips.frames[i].id);
    const sig = Buffer.from(comp.data.buffer, comp.data.byteOffset, comp.data.byteLength).toString('base64');
    gripHashes.add(sig);
  }
  assert.equal(gripHashes.size, 6);

  // Starter kit keeps metadata compliant and non-empty
  const starterDoc = buildStarterDocument('mannequin-64-4dir');
  validateDocument(starterDoc);
  const rigSpec = JSON.parse(readFileSync(rigJsonPath, 'utf8'));
  assert.equal(rigSpec.targetSize, 64);
  assert.equal(Object.keys(rigSpec.grips).length, 6);
});

test('RotSprite: lossless 0 deg, binary alpha at 30/45/-35 deg, mass stability and anchored pivot', () => {
  const src = new Img(12, 16);
  for (let y = 2; y < 14; y++) {
    for (let x = 4; x < 8; x++) {
      src.set(x, y, y < 5 ? 0x94a3b8ff : 0x3f7d5cff);
    }
  }
  const exact = rotSprite(src, 0, 6, 3);
  assert.deepEqual(exact.img.data, src.data);
  assert.equal(exact.pivotX, 6);
  assert.equal(exact.pivotY, 3);

  const srcOpaqueCount = src.data.filter(px => (px & 255) > 0).length;
  for (const angle of [30, 45, -35]) {
    const rot = rotSprite(src, angle, 6, 3);
    let opaqueCount = 0;
    for (const px of rot.img.data) {
      const a = px & 255;
      assert.ok(a === 0 || a === 255, `Expected binary alpha 0/255, got ${a}`);
      if (a === 255) opaqueCount++;
    }
    const massRatio = opaqueCount / srcOpaqueCount;
    assert.ok(massRatio >= 0.75 && massRatio <= 1.25, `Mass ratio ${massRatio} out of bounds at ${angle}deg`);
  }

  // Pivot anchoring: pivot pixel lands at dstPivot
  const dst = new Uint32Array(32 * 32);
  blitPartRotated(dst, 32, 32, src, 6, 8, 16, 16, 35);
  assert.ok((dst[16 * 32 + 16] & 255) === 255, 'Rotated part pivot must stay anchored at dstPivot (16,16)');
});

test('2-Bone IK, Stance Lock (zero foot-slip) & procedural secondary motion', () => {
  const root = { x: 32, y: 45 };
  const target = { x: 36, y: 56 };
  const ik = solveTwoBoneIK(root, target, 7.5, 7.5, -1);
  assert.equal(ik.clamped, false);
  assert.ok(Math.hypot(ik.end.x - target.x, ik.end.y - target.y) <= 0.05);
  assert.ok(Math.abs(Math.hypot(ik.joint.x - root.x, ik.joint.y - root.y) - 7.5) <= 0.05);
  assert.ok(Math.abs(Math.hypot(ik.end.x - ik.joint.x, ik.end.y - ik.joint.y) - 7.5) <= 0.05);

  const groundY = 58;
  for (let i = 0; i < 8; i++) {
    const f = computeWalkFootTarget({
      phase: i / 8,
      hipX: 32,
      groundY,
      stridePx: 11,
      liftPx: 4,
      dirSign: 1,
    });
    if (i < 4) {
      assert.equal(f.inStance, true);
      assert.equal(f.y, groundY, `Foot slipped vertically during stance phase frame ${i}`);
    } else {
      assert.equal(f.inStance, false);
      assert.ok(f.y <= groundY);
    }
  }

  const ov0 = evaluateProceduralOverlay({ cycle: 'walk', frameIndex: 0, frameCount: 8 });
  const ov2 = evaluateProceduralOverlay({ cycle: 'walk', frameIndex: 2, frameCount: 8 });
  assert.notEqual(ov0.secondaryLagX, ov2.secondaryLagX);
});

test('4-Dir Synthesis: Left is NOT a horizontal mirror of Right and preserves upper-left lighting', () => {
  const rightLayers = renderMannequinLayers(64, 64, { dir: 'right', handGrip: 'grip-angled', binaryShadow: true });
  const leftLayers = renderMannequinLayers(64, 64, { dir: 'left', handGrip: 'grip-angled', binaryShadow: true });

  const comp = (layers: Record<string, Uint32Array>): Uint32Array => {
    const out = new Uint32Array(64 * 64);
    for (const name of MANNEQUIN_LAYERS) {
      const buf = layers[name];
      for (let i = 0; i < buf.length; i++) {
        if ((buf[i] & 255) > 0) out[i] = buf[i];
      }
    }
    return out;
  };

  const rightComp = comp(rightLayers);
  const leftComp = comp(leftLayers);

  // Compare leftComp against horizontal flip of rightComp -> must diverge due to hand swap + upper-left lighting
  let mismatch = 0;
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      if (leftComp[y * 64 + x] !== rightComp[y * 64 + (63 - x)]) {
        mismatch++;
      }
    }
  }
  assert.ok(mismatch > 40, `Expected genuine non-mirror left/right difference, got mismatch=${mismatch}`);

  // Upper-left lighting check on BOTH directions' torso + head using actual bounding-box center
  const checkUpperLeftLight = (buf: Uint32Array, label: string) => {
    let minX = 64;
    let maxX = -1;
    let minY = 64;
    let maxY = -1;
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        if ((buf[y * 64 + x] & 255) === 0) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    let ulSum = 0;
    let ulCount = 0;
    let lrSum = 0;
    let lrCount = 0;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = buf[y * 64 + x];
        if ((px & 255) === 0) continue;
        if (x < midX && y < midY) {
          ulSum += luma8(px);
          ulCount++;
        } else if (x >= midX && y >= midY) {
          lrSum += luma8(px);
          lrCount++;
        }
      }
    }
    assert.ok(ulCount > 0 && lrCount > 0, `Missing lit pixels on ${label}`);
    assert.ok(ulSum / ulCount > lrSum / lrCount, `${label} failed upper-left light bias`);
  };
  checkUpperLeftLight(rightLayers.head, 'right.head');
  checkUpperLeftLight(leftLayers.head, 'left.head');
  checkUpperLeftLight(rightLayers.torso, 'right.torso');
  checkUpperLeftLight(leftLayers.torso, 'left.torso');
});

test('Workbench rig_generate_cycle produces 4-dir Idle (4f) & Walk (8f) cycles cleanly', async () => {
  const root = temporary();
  const engine = new WorkbenchEngine(root, { studioPort: 65531 });
  const created = await engine.execute('create_project', { name: 'Rig Hero', w: 64, h: 64 });
  const projectId = String(created.data.projectId);

  const res = await engine.execute('rig_generate_cycle', {
    projectId,
    cycle: 'all',
    directions: [...MANNEQUIN_DIRECTIONS],
    handGrip: 'grip-angled',
    replaceFrames: true,
  });
  assert.equal(res.data.frameCount, (4 + 8 + 6) * 4);
  assert.equal((res.data.tagsCreated as string[]).length, 12);

  const loaded = await engine.execute('get_project', { projectId });
  const primary = (loaded.data.assets as any[])[0];
  assert.equal(primary.frames.length, 72);
  assert.ok(primary.tags.some((t: any) => t.name === 'walk-right'));
  assert.ok(primary.tags.some((t: any) => t.name === 'slash-down'));
  assert.ok(primary.tags.some((t: any) => t.name === 'idle-left'));
});

test('Blender 5.3 Bridge: real headless Slash (6f x 4 directions) bake with strict binary alpha 0/255', async () => {
  const blender = findBlenderBinary();
  assert.ok(blender, 'Blender 5.3 executable must exist on host for Phase 4 verification');
  assert.ok(existsSync(resolve('tools/blender-rig/base-humanoid-rig.blend')), 'Base .blend rig must exist');

  const root = temporary();
  const engine = new WorkbenchEngine(root, { studioPort: 65531 });
  const created = await engine.execute('create_project', { name: 'Blender Slash Hero', w: 64, h: 64 });
  const projectId = String(created.data.projectId);

  const baked = await engine.execute('blender_bake', {
    projectId,
    action: 'slash',
    directions: ['down', 'up', 'right', 'left'],
    frameCount: 6,
    replaceFrames: true,
  });

  assert.equal(baked.data.action, 'slash');
  assert.equal(baked.data.frameCount, 6);
  assert.equal(baked.data.totalFramesAdded, 24);
  assert.equal(baked.data.semiTransparentPixels, 0);
  assert.deepEqual(baked.data.tagsCreated, ['slash-down', 'slash-up', 'slash-right', 'slash-left']);
  assert.ok((baked.data.layersPopulated as string[]).includes('head'));
  assert.ok((baked.data.layersPopulated as string[]).includes('weapon-socket'));

  // Independently verify every pixel in the saved project has strict binary alpha (0 or 255) and real animation motion.
  const proj = (engine as any).store.load(projectId, true);
  validateDocument(proj);
  const asset = proj.assets[0];
  assert.equal(asset.frames.length, 24);

  const frameComps: Uint32Array[] = [];
  for (const frame of asset.frames) {
    for (const layer of asset.layers) {
      const buf = celFor(asset, layer.id, frame.id)?.data;
      if (!buf) continue;
      for (const px of buf) {
        const a = px & 255;
        assert.ok(a === 0 || a === 255, `Non-binary alpha ${a} on layer ${layer.name}`);
      }
    }
    const comp = composite(asset, frame.id);
    for (const px of comp.data) {
      const a = px & 255;
      assert.ok(a === 0 || a === 255, `Non-binary composite alpha ${a}`);
    }
    frameComps.push(comp.data);
  }

  // Confirm visible animation delta between peak windup (f1) and forward cleave (f2)
  let deltaCount = 0;
  for (let i = 0; i < frameComps[1].length; i++) {
    if (frameComps[1][i] !== frameComps[2][i]) deltaCount++;
  }
  assert.ok(deltaCount > 80, `Expected bold slash animation delta across frames 1->2, got ${deltaCount}`);
});
