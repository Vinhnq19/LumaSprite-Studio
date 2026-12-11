import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import {
  createScultaGBuffer, DEFAULT_SIDEVIEW_KNIGHT_GLB_PATH, evaluateSideviewClip, evaluateSideviewPose,
  GLB_MATERIALS, isScultaLoop, loadKnightGlbScene, MANNEQUIN_LAYERS, measureSideviewFrame,
  renderScultaClipFrames, SALLET_KNIGHT_PALETTE_SPEC, SALLET_KNIGHT_STAMPS,
  suppressIsolatedHighlightNoise, WARRIOR_RAMPS, WorkbenchEngine,
} from '../src/index.ts';
import type { ScultaClipFrame, ScultaClipOptions } from '../src/index.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { composite, validateDocument } from '../src/studio/pixel/model.ts';
import { Img } from '../src/studio/raster.ts';
import { WORKBENCH_TOOL_DEFINITIONS } from '../src/workbench/session.ts';

const scene = loadKnightGlbScene();
const sideviewScene = loadKnightGlbScene(DEFAULT_SIDEVIEW_KNIGHT_GLB_PATH);
const options = { viewProfile: 'sideview-platformer', character: 'knight', stampSet: SALLET_KNIGHT_STAMPS } satisfies ScultaClipOptions;
const counts = { idle: 6, run: 8, attack: 11, slash: 6, jump: 4, fall: 3, dash: 6, hurt: 4, death: 8 } as const;
const idleDurations = [240, 170, 195, 215, 180, 155];
const attackDurations = [95, 90, 95, 240, 60, 55, 160, 230, 65, 55, 170];

function flatten({ layers }: ScultaClipFrame): Img {
  const data = Uint32Array.from(layers.head, (_, i) => MANNEQUIN_LAYERS.reduce((color, name) => layers[name][i] || color, 0));
  return new Img(64, 64, data);
}

test('the explicit topdown profile matches the default for every original preset', () => {
  for (const action of ['idle', 'walk', 'slash', 'thrust', 'spin', 'cast', 'hurt'] as const) {
    const original = renderScultaClipFrames(scene, action, 'down');
    const explicit = renderScultaClipFrames(scene, action, 'down', { viewProfile: 'topdown-4dir' });
    assert.deepEqual(explicit, original, action);
    assert.ok(explicit[0].layers.shadow.some(Boolean), action);
    assert.equal(explicit[0].sideviewMeta, undefined);
    assert.equal(explicit[0].sockets.headCenter, undefined);
  }
});

test('side-view clips meet the palette, silhouette, stance and motion requirements in both directions', () => {
  const spec = SALLET_KNIGHT_PALETTE_SPEC;
  for (const dir of ['right', 'left'] as const) {
    let idleWidth = 0;
    for (const action of Object.keys(counts) as (keyof typeof counts)[]) {
      const frames = renderScultaClipFrames(sideviewScene, action, dir, options);
      assert.equal(frames.length, counts[action], action);
      const images = frames.map(flatten);
      const quality = evaluateSideviewClip(images, action, spec.colors, { idleWidth, roles: spec.roles });
      assert.equal(quality.passed, true, quality.failures.join('\n'));
      if (action === 'idle') idleWidth = quality.summary.maxWidth;
      if (action === 'attack') assert.ok(quality.summary.attackPeakWidthRatio! >= 1.65);
      for (const [i, frame] of frames.entries()) {
        const metrics = measureSideviewFrame(images[i], spec.colors, { footY: 53, roles: spec.roles });
        const label = `${dir} ${action} frame ${i}`;
        assert.equal(metrics.offPalettePixels, 0, label);
        assert.equal(metrics.semiTransparentPixels, 0, label);
        assert.equal(metrics.singlePixelHighlightNoise, 0, label);
        if (action !== 'run' && frame.sideviewMeta?.hipY === 0) {
          assert.ok(action === 'death' ? (metrics.footY! >= 53 && metrics.footY! <= 54) : metrics.footY === 53, label);
        }
        const { head, shadow, 'weapon-socket': weapon } = frame.layers;
        assert.ok(head.every((color, index) => !color || !weapon[index]), label);
        if (action === 'idle' || action === 'run') {
          assert.ok(metrics.faceSkinPixels >= 10 && metrics.eyeDarkPixels >= 2, label);
          // The blade keeps a bright edge running along its lighter body (colors come from the stamp set).
          const { edge, light, body } = SALLET_KNIGHT_STAMPS.swordColors;
          assert.ok(weapon.some((color, index) => color === edge &&
            [weapon[index - 64], weapon[index + 64], weapon[index - 1], weapon[index + 1]].some(
              adjacent => adjacent === light || adjacent === body,
            )), label);
        }
        if (action === 'idle') {
          assert.ok(metrics.bbox!.h >= 33 && metrics.bbox!.h <= 36, label);
          assert.ok(metrics.headToBodyRatio >= 0.28 && metrics.headToBodyRatio <= 0.38, label);
          assert.equal(shadow.some(Boolean), false, label);
          assert.equal(frame.sideviewMeta?.durationMs, idleDurations[i], label);
        }
        if (action === 'run') {
          const airborne = [1, 2, 5, 6].includes(i);
          assert.equal(metrics.footY, airborne ? ([2, 6].includes(i) ? 50 : 51) : 53, label);
          const lift = i % 4 === 2 ? 1 : 0;
          assert.equal(Math.round(frames[0].sockets.chestCenter[1]) - Math.round(frame.sockets.chestCenter[1]), lift, label);
          assert.equal(Math.round(frames[0].sockets.headCenter![1]) - Math.round(frame.sockets.headCenter![1]), lift, label);
          assert.equal(frame.sideviewMeta?.durationMs, 85, label);
          assert.equal(shadow.some(Boolean), !airborne, label);
        }
      }
    }
  }
  assert.ok(isScultaLoop('run'));
  assert.equal(isScultaLoop('attack'), false);
  assert.equal(renderScultaClipFrames(sideviewScene, 'slash', 'right', { ...options, frameCount: 12 }).length, 12);
});

test('stamp overrides, helmet variants and highlight protection work in side view', () => {
  const palette = WARRIOR_RAMPS;
  const stamp = { rows: ['xx'], colors: { x: palette.skin[3] }, anchor: [1, 0] } as const;
  const stampSet = {
    ...SALLET_KNIGHT_STAMPS,
    id: 'test',
    skipBodyHeadRaster: false,
    heads: { ...SALLET_KNIGHT_STAMPS.heads, 'open-sallet': stamp },
    swordColors: { ...SALLET_KNIGHT_STAMPS.swordColors, edge: palette.gold[4] },
  };
  for (const dir of ['right', 'left'] as const) {
    const [frame] = renderScultaClipFrames(scene, 'idle', dir, { ...options, frameCount: 1, stampSet });
    const [x, y] = frame.sockets.headCenter!.map(Math.round);
    const [dx, dy] = frame.sideviewMeta?.headOffset ?? [0, 0];
    const sign = dir === 'left' ? -1 : 1;
    assert.equal(frame.layers.head.filter(Boolean).length, 2);
    assert.equal(frame.layers.head[(y + dy) * 64 + x + (dx + 1) * sign], palette.skin[3]);
    assert.equal(frame.layers.head[(y + dy) * 64 + x + (dx + 2) * sign], palette.skin[3]);
    assert.ok(frame.layers['weapon-socket'].includes(palette.gold[4]));
    const [visor] = renderScultaClipFrames(scene, 'idle', dir, { ...options, headStyle: 'closed-visor', frameCount: 1 });
    assert.equal(visor.sockets.faceVisible, false);
    assert.equal(visor.layers.head.includes(SALLET_KNIGHT_PALETTE_SPEC.ramps.skin[3]), false);
    const unhelmed = evaluateSideviewPose('idle', 0, 1, dir, { headStyle: 'unhelmed' });
    assert.ok(Math.abs(Math.hypot(...unhelmed.transforms.part_head_face.slice(0, 3)) - 1.25) < 1e-8);
  }

  const { sockets } = renderScultaClipFrames(scene, 'idle', 'right', { ...options, frameCount: 1 })[0];
  const gbuf = createScultaGBuffer(5, 5, [], sockets);
  const colors = new Uint32Array(25), protect = new Uint8Array(25);
  for (const i of [0, 4, 12, 20]) colors[i] = palette.steel[4];
  colors[18] = palette.steel[3];
  protect[4] = 1;
  gbuf.materialId[20] = GLB_MATERIALS.indexOf('blade_edge');
  suppressIsolatedHighlightNoise(colors, gbuf, protect);
  assert.deepEqual([0, 4, 12, 20].map(i => colors[i]), [palette.steel[2], palette.steel[4], palette.steel[4], palette.steel[4]]);
});

test('sculta_bake persists a valid side-view attack with authored timing and pivot', async () => {
  const root = mkdtempSync(join(tmpdir(), 'lumasprite-sideview-bake-'));
  try {
    assert.equal(WORKBENCH_TOOL_DEFINITIONS.length, 25);
    const engine = new WorkbenchEngine(root);
    const { data } = await engine.execute('create_project', { name: 'Sideview', w: 64, h: 64 });
    const projectId = String(data.projectId);
    const baked = await engine.execute('sculta_bake', {
      projectId, viewProfile: 'sideview-platformer', action: 'attack', directions: ['right'], replaceFrames: true,
    });
    assert.equal(baked.data.totalFramesAdded, 11);
    assert.equal(baked.data.semiTransparentPixels, 0);
    assert.deepEqual(baked.data.tagsCreated, ['attack-right']);

    const doc = new PixelStore(root).load(projectId, true);
    validateDocument(doc);
    const asset = doc.assets[0];
    assert.deepEqual(asset.metadata.pivot, { x: 0.5, y: 54 / 64 });
    assert.deepEqual(asset.frames.map(frame => frame.duration), attackDurations);
    assert.equal(asset.tags[0].loop, false);
    const spec = SALLET_KNIGHT_PALETTE_SPEC;
    const images = asset.frames.map(frame => composite(asset, frame.id));
    const idleWidth = Math.max(...renderScultaClipFrames(sideviewScene, 'idle', 'right', options).map(frame => measureSideviewFrame(flatten(frame), spec.colors, { roles: spec.roles }).bbox!.w));
    const quality = evaluateSideviewClip(images, 'attack', spec.colors, { idleWidth, roles: spec.roles });
    assert.equal(quality.passed, true, quality.failures.join('\n'));
  } finally {
    assert.equal(resolve(dirname(root)), resolve(tmpdir()));
    rmSync(root, { recursive: true, force: true });
  }
});
