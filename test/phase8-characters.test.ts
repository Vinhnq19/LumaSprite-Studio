import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import {
  CRYPT_HALBERDIER_PALETTE_SPEC, CRYPT_HALBERDIER_STAMPS,
  DEFAULT_HALBERDIER_GLB_PATH, DEFAULT_SIDEVIEW_KNIGHT_GLB_PATH, evaluateSideviewClip,
  loadKnightGlbScene, MANNEQUIN_LAYERS, measureSideviewFrame,
  renderScultaClipFrames, SALLET_KNIGHT_PALETTE_SPEC,
  SALLET_KNIGHT_STAMPS, WorkbenchEngine,
} from '../src/index.ts';
import type { ScultaClipFrame, ScultaClipOptions } from '../src/index.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { composite, validateDocument } from '../src/studio/pixel/model.ts';
import { Img } from '../src/studio/raster.ts';
import {
  compareClipPoseTracks, cropNormalizedSideview, measureRecenteredHeadVariants, measureSmearTipGapPx,
} from '../src/workbench/sideview-quality.ts';
import { consolidateStampRows } from '../src/workbench/sideview-stamps.ts';

function tinyClusters(rows: readonly string[]): string[] {
  const seen = new Set<string>(), found: string[] = [];
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      const ch = rows[y][x];
      if (ch === '.' || seen.has(`${x},${y}`)) continue;
      const cluster = [[x, y]];
      seen.add(`${x},${y}`);
      for (let k = 0; k < cluster.length; k++) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cluster[k][0] + dx, ny = cluster[k][1] + dy;
          if (rows[ny]?.[nx] !== ch || seen.has(`${nx},${ny}`)) continue;
          seen.add(`${nx},${ny}`);
          cluster.push([nx, ny]);
        }
      }
      if (cluster.length <= 2) found.push(`${ch}@${x},${y}`);
    }
  }
  return found;
}

test('consolidateStampRows merges specks into the dominant neighbor but keeps accents and silhouette tips', () => {
  assert.deepEqual(consolidateStampRows(['aaa', 'aba', 'aaa']), ['aaa', 'aaa', 'aaa']);
  assert.deepEqual(consolidateStampRows(['aaa', 'aea', 'aaa'], 'e'), ['aaa', 'aea', 'aaa']);
  assert.deepEqual(consolidateStampRows(['b..', '.aa', '.aa']), ['b..', '.aa', '.aa']);
  // The lone `c` joins its majority neighbor; the 3px `b` column is a real cluster and survives.
  assert.deepEqual(consolidateStampRows(['aaab', 'aacb', 'aaab']), ['aaab', 'aaab', 'aaab']);
});

test('flagship body and cape stamps carry no 1-2px color clusters', () => {
  for (const set of [SALLET_KNIGHT_STAMPS, CRYPT_HALBERDIER_STAMPS]) {
    for (const group of [set.bodyClusters, set.capeClusters]) {
      for (const [state, stamps] of Object.entries(group ?? {})) {
        for (const stamp of stamps ?? []) assert.deepEqual(tinyClusters(stamp.rows), [], `${set.id} ${state}`);
      }
    }
  }
});

const GATE_V4_VALUE = /dark value mass|dark anchor|too many highlights/;
const GATE_V5_MOTION = /^v5 motion /;

function flatten({ layers }: ScultaClipFrame): Img {
  const data = Uint32Array.from(layers.head, (_, i) => MANNEQUIN_LAYERS.reduce((c, name) => layers[name][i] || c, 0));
  return new Img(64, 64, data);
}

test('Chibi Sallet Knight passes all 8 side-view gameplay clips without off-palette or noise', () => {
  const scene = loadKnightGlbScene(DEFAULT_SIDEVIEW_KNIGHT_GLB_PATH);
  const spec = SALLET_KNIGHT_PALETTE_SPEC;
  const opts: ScultaClipOptions = {
    viewProfile: 'sideview-platformer', character: 'knight', headStyle: 'open-sallet', stampSet: SALLET_KNIGHT_STAMPS,
  };
  for (const dir of ['right', 'left'] as const) {
    let idleMaxW = 0;
    for (const action of ['idle', 'run', 'attack', 'jump', 'fall', 'dash', 'hurt', 'death'] as const) {
      const frames = renderScultaClipFrames(scene, action, dir, opts);
      const imgs = frames.map(flatten);
      if (action === 'idle' || action === 'run' || action === 'attack') {
        const norm = imgs.map(img => cropNormalizedSideview(img, 53));
        const res = evaluateSideviewClip(norm, action, spec.colors, {
          footY: 42, idleWidth: idleMaxW || undefined, roles: spec.roles, motionGate: true,
        });
        assert.equal(res.passed, true, `${dir} ${action}: ${res.failures.join('\n')}`);
        if (action === 'idle') idleMaxW = res.summary.maxWidth;
        assert.ok(measureRecenteredHeadVariants(imgs, frames.map(f => f.sockets.headCenter), 11) >= 2, `knight ${dir} ${action} head variants`);
        if (action === 'attack') {
          const smearColors = Object.values(spec.smear);
          for (const fIdx of [5, 6, 9, 10]) {
            const gap = measureSmearTipGapPx(imgs[fIdx], frames[fIdx].sockets.weaponTrack.tip, smearColors);
            assert.ok(gap !== null && gap <= 2, `knight ${dir} attack#${fIdx} smearTipGap=${gap}`);
          }
        }
      } else {
        for (const [idx, img] of imgs.entries()) {
          const m = measureSideviewFrame(img, spec.colors, { footY: 53, roles: spec.roles });
          assert.equal(m.offPalettePixels, 0, `${dir} ${action}#${idx} offPalette`);
          assert.equal(m.semiTransparentPixels, 0, `${dir} ${action}#${idx} semiTransparent`);
          assert.equal(m.singlePixelHighlightNoise, 0, `${dir} ${action}#${idx} highlightNoise`);
          assert.ok(m.orphan4ConnRatio <= 0.13, `${dir} ${action}#${idx} orphan=${m.orphan4ConnRatio}`);
        }
      }
    }
  }
});

test('Crypt Halberdier reuses side-view pipeline across 5 clips and WorkbenchEngine sculta_bake', async () => {
  const knightScene = loadKnightGlbScene(DEFAULT_SIDEVIEW_KNIGHT_GLB_PATH);
  const scene = loadKnightGlbScene(DEFAULT_HALBERDIER_GLB_PATH);
  const spec = CRYPT_HALBERDIER_PALETTE_SPEC;
  const kOpts: ScultaClipOptions = {
    viewProfile: 'sideview-platformer', character: 'knight', headStyle: 'open-sallet', stampSet: SALLET_KNIGHT_STAMPS,
  };
  const opts: ScultaClipOptions = {
    viewProfile: 'sideview-platformer', character: 'halberdier', headStyle: 'open-sallet', stampSet: CRYPT_HALBERDIER_STAMPS,
  };
  let idleMaxW = 0;
  for (const action of ['idle', 'run', 'attack', 'hurt', 'death'] as const) {
    const frames = renderScultaClipFrames(scene, action, 'right', opts);
    const imgs = frames.map(flatten);
    if (action === 'idle' || action === 'run' || action === 'attack') {
      const norm = imgs.map(img => cropNormalizedSideview(img, 53));
      const res = evaluateSideviewClip(norm, action, spec.colors, {
        footY: 42, idleWidth: idleMaxW || undefined, roles: spec.roles, motionGate: true,
      });
      // The Halberdier's v4 and v5 gates are tracked by the todo tests below.
      const blocking = res.failures.filter(failure => !GATE_V4_VALUE.test(failure) && !GATE_V5_MOTION.test(failure));
      assert.deepEqual(blocking, [], `halberdier ${action}: ${blocking.join('\n')}`);
      if (action === 'idle') idleMaxW = res.summary.maxWidth;
      assert.ok(measureRecenteredHeadVariants(imgs, frames.map(f => f.sockets.headCenter), 11) >= 2, `halberdier ${action} head variants`);
      if (action === 'attack') {
        const smearColors = Object.values(spec.smear);
        for (const fIdx of [5, 6, 9, 10]) {
          const gap = measureSmearTipGapPx(imgs[fIdx], frames[fIdx].sockets.weaponTrack.tip, smearColors);
          assert.ok(gap !== null && gap <= 2, `halberdier attack#${fIdx} smearTipGap=${gap}`);
        }
      }
      const kFrames = renderScultaClipFrames(knightScene, action, 'right', kOpts);
      const sep = compareClipPoseTracks(kFrames.map(f => f.sockets), frames.map(f => f.sockets));
      assert.ok(
        sep.meanWeaponAngleDeltaDeg >= (action === 'run' ? 5 : 30) && sep.meanTipDeltaPx >= 8,
        `pose separation ${action}: angle=${sep.meanWeaponAngleDeltaDeg.toFixed(2)}, tip=${sep.meanTipDeltaPx.toFixed(2)}`,
      );
    } else {
      for (const [idx, img] of imgs.entries()) {
        const m = measureSideviewFrame(img, spec.colors, { footY: 53, roles: spec.roles });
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
    const idleW = Math.max(...idleImgs.map(img => measureSideviewFrame(img, spec.colors, { roles: spec.roles }).bbox!.w));
    const atkImgs = asset.frames.map(f => cropNormalizedSideview(composite(asset, f.id), 53));
    const evalAtk = evaluateSideviewClip(atkImgs, 'attack', spec.colors, { footY: 42, idleWidth: idleW, roles: spec.roles });
    const blockingAtk = evalAtk.failures.filter(failure => !GATE_V4_VALUE.test(failure));
    assert.deepEqual(blockingAtk, [], blockingAtk.join('\n'));
  } finally {
    assert.equal(resolve(dirname(root)), resolve(tmpdir()));
    rmSync(root, { recursive: true, force: true });
  }
});

test('Crypt Halberdier meets the gate v4 value structure', { todo: 'Phase 5: Halberdier value pass must keep diorama contrast >= 0.22' }, () => {
  const scene = loadKnightGlbScene(DEFAULT_HALBERDIER_GLB_PATH);
  const spec = CRYPT_HALBERDIER_PALETTE_SPEC;
  const opts: ScultaClipOptions = {
    viewProfile: 'sideview-platformer', character: 'halberdier', headStyle: 'open-sallet', stampSet: CRYPT_HALBERDIER_STAMPS,
  };
  for (const action of ['idle', 'run', 'attack'] as const) {
    const norm = renderScultaClipFrames(scene, action, 'right', opts).map(flatten).map(img => cropNormalizedSideview(img, 53));
    const valueFailures = evaluateSideviewClip(norm, action, spec.colors, { footY: 42, roles: spec.roles }).failures
      .filter(failure => GATE_V4_VALUE.test(failure));
    assert.deepEqual(valueFailures, [], action);
  }
});

test('Crypt Halberdier meets the gate v5 motion targets', { todo: 'Halberdier motion pass is deferred' }, () => {
  const scene = loadKnightGlbScene(DEFAULT_HALBERDIER_GLB_PATH);
  const spec = CRYPT_HALBERDIER_PALETTE_SPEC;
  const opts: ScultaClipOptions = { viewProfile: 'sideview-platformer', character: 'halberdier' };
  const failures = (['idle', 'run'] as const).flatMap(action => {
    const imgs = renderScultaClipFrames(scene, action, 'right', opts).map(flatten);
    return evaluateSideviewClip(imgs, action, spec.colors, { roles: spec.roles, motionGate: true }).failures
      .filter(failure => GATE_V5_MOTION.test(failure));
  });
  assert.deepEqual(failures, []);
});
