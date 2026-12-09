import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import {
  CRYPT_HALBERDIER_STAMPS, DEFAULT_HALBERDIER_GLB_PATH, DEFAULT_SIDEVIEW_KNIGHT_GLB_PATH,
  evaluateSideviewClip, loadKnightGlbScene, MANNEQUIN_LAYERS, measureSideviewFrame,
  renderScultaClipFrames, SALLET_KNIGHT_STAMPS, WARRIOR_KNIGHT_PALETTE, WorkbenchEngine,
} from '../src/index.ts';
import type { ScultaClipFrame, ScultaClipOptions } from '../src/index.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { composite, validateDocument } from '../src/studio/pixel/model.ts';
import { Img } from '../src/studio/raster.ts';
import { cropNormalizedSideview } from '../src/workbench/sideview-quality.ts';

function flatten({ layers }: ScultaClipFrame): Img {
  const data = Uint32Array.from(layers.head, (_, i) => MANNEQUIN_LAYERS.reduce((c, name) => layers[name][i] || c, 0));
  return new Img(64, 64, data);
}

test('Chibi Sallet Knight passes all 8 side-view gameplay clips without off-palette or noise', () => {
  const scene = loadKnightGlbScene(DEFAULT_SIDEVIEW_KNIGHT_GLB_PATH);
  const opts: ScultaClipOptions = { viewProfile: 'sideview-platformer', headStyle: 'open-sallet', stampSet: SALLET_KNIGHT_STAMPS };
  let idleMaxW = 0;
  for (const action of ['idle', 'run', 'attack', 'jump', 'fall', 'dash', 'hurt', 'death'] as const) {
    const frames = renderScultaClipFrames(scene, action, 'right', opts);
    const imgs = frames.map(flatten);
    if (action === 'idle' || action === 'run' || action === 'attack') {
      const norm = imgs.map(img => cropNormalizedSideview(img, 53));
      const res = evaluateSideviewClip(norm, action, WARRIOR_KNIGHT_PALETTE, { footY: 42, idleWidth: idleMaxW || undefined });
      assert.equal(res.passed, true, `${action}: ${res.failures.join('\n')}`);
      if (action === 'idle') idleMaxW = res.summary.maxWidth;
    } else {
      for (const [idx, img] of imgs.entries()) {
        const m = measureSideviewFrame(img, WARRIOR_KNIGHT_PALETTE, { footY: 53 });
        assert.equal(m.offPalettePixels, 0, `${action}#${idx} offPalette`);
        assert.equal(m.semiTransparentPixels, 0, `${action}#${idx} semiTransparent`);
        assert.equal(m.singlePixelHighlightNoise, 0, `${action}#${idx} highlightNoise`);
        assert.ok(m.orphan4ConnRatio <= 0.13, `${action}#${idx} orphan=${m.orphan4ConnRatio}`);
      }
    }
  }
});

test('Crypt Halberdier reuses side-view pipeline across 5 clips and WorkbenchEngine sculta_bake', async () => {
  const scene = loadKnightGlbScene(DEFAULT_HALBERDIER_GLB_PATH);
  const opts: ScultaClipOptions = { viewProfile: 'sideview-platformer', headStyle: 'open-sallet', stampSet: CRYPT_HALBERDIER_STAMPS };
  let idleMaxW = 0;
  for (const action of ['idle', 'run', 'attack', 'hurt', 'death'] as const) {
    const imgs = renderScultaClipFrames(scene, action, 'right', opts).map(flatten);
    if (action === 'idle' || action === 'run' || action === 'attack') {
      const norm = imgs.map(img => cropNormalizedSideview(img, 53));
      const res = evaluateSideviewClip(norm, action, WARRIOR_KNIGHT_PALETTE, { footY: 42, idleWidth: idleMaxW || undefined });
      assert.equal(res.passed, true, `halberdier ${action}: ${res.failures.join('\n')}`);
      if (action === 'idle') idleMaxW = res.summary.maxWidth;
    } else {
      for (const [idx, img] of imgs.entries()) {
        const m = measureSideviewFrame(img, WARRIOR_KNIGHT_PALETTE, { footY: 53 });
        assert.equal(m.offPalettePixels, 0, `halberdier ${action}#${idx}`);
        assert.equal(m.semiTransparentPixels, 0, `halberdier ${action}#${idx}`);
        assert.equal(m.singlePixelHighlightNoise, 0, `halberdier ${action}#${idx}`);
      }
    }
  }

  const root = mkdtempSync(join(tmpdir(), 'lumasprite-halberdier-'));
  try {
    const engine = new WorkbenchEngine(root);
    const { data } = await engine.execute('create_project', { name: 'Crypt Halberdier', w: 64, h: 64 });
    const projectId = String(data.projectId);
    const res = await engine.execute('sculta_bake', {
      projectId, viewProfile: 'sideview-platformer', character: 'halberdier',
      action: 'attack', directions: ['right'], replaceFrames: true,
    });
    assert.equal(res.data.totalFramesAdded, 12);
    assert.equal(res.data.semiTransparentPixels, 0);

    const doc = new PixelStore(root).load(projectId, true);
    validateDocument(doc);
    const asset = doc.assets[0];
    const idleImgs = renderScultaClipFrames(scene, 'idle', 'right', opts).map(flatten);
    const idleW = Math.max(...idleImgs.map(img => measureSideviewFrame(img).bbox!.w));
    const atkImgs = asset.frames.map(f => cropNormalizedSideview(composite(asset, f.id), 53));
    const evalAtk = evaluateSideviewClip(atkImgs, 'attack', WARRIOR_KNIGHT_PALETTE, { footY: 42, idleWidth: idleW });
    assert.equal(evalAtk.passed, true, evalAtk.failures.join('\n'));
  } finally {
    assert.equal(resolve(dirname(root)), resolve(tmpdir()));
    rmSync(root, { recursive: true, force: true });
  }
});
