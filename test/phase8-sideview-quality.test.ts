import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import {
  cropNormalizedSideview, evaluateSideviewClip, measureSideviewFrame, measureSideviewMotion, measureSilhouetteShape, renderBlindABSheet,
  SALLET_KNIGHT_PALETTE_SPEC,
} from '../src/index.ts';
import { decodePng } from '../src/node/studio/png.ts';
import { Img } from '../src/studio/raster.ts';
import { WorkbenchEngine } from '../src/workbench/session.ts';
import {
  compareClipPoseTracks, measureRecenteredHeadVariants, measureSmearTipGapPx, renderFilmstripComparisonSheet,
  WARRIOR_CALIBRATED_TARGETS,
} from '../src/workbench/sideview-quality.ts';

function stance(shift = 0, steel = 0x7e8e93ff): Img {
  const frame = new Img(64, 64);
  for (let y = 21; y <= 53; y++) {
    for (let x = 20; x < 36; x++) {
      frame.set(x + shift, y, y < 32 ? 0xb05f28ff : y < 40 ? steel : 0x320632ff);
    }
  }
  for (let x = 27; x < 31; x++) frame.set(x + shift, 27, 0xfcdca0ff);
  for (let x = 28; x < 30; x++) frame.set(x + shift, 26, 0x1b1428ff);
  return frame;
}

test('measures opaque area, bounding-box fill and exposed edges at the image border', () => {
  const img = new Img(2, 2, Uint32Array.of(0xffffffff, 0xffffffff, 0xffffffff, 0xffffff80));
  assert.deepEqual(measureSilhouetteShape(img), { compactness: 8 ** 2 / (4 * Math.PI * 3), fill: 3 / 4 });
  assert.deepEqual(measureSilhouetteShape(new Img(2, 2)), { compactness: 0, fill: 0 });
});

test('measures consecutive silhouette motion and includes the last-to-first step only in loops', () => {
  const frames = [0, 1, 2].map(x => {
    const img = new Img(4, 1);
    img.set(x, 0, 0xffffffff);
    img.set(x + 1, 0, 0xffffffff);
    return img;
  });
  assert.deepEqual(measureSideviewMotion(frames), { centroidTravelPx: 1, silhouetteIoU: 1 / 3, flickerRatio: 0 });
  assert.deepEqual(measureSideviewMotion(frames, { loop: true }), { centroidTravelPx: 4 / 3, silhouetteIoU: 2 / 9, flickerRatio: 0 });
});

test('counts color flips only when all three local masks match, including across a loop seam', () => {
  const frames = [0x000000ff, 0xffffffff, 0xffffffff].map(color => {
    const img = new Img(3, 3);
    img.data.fill(0xffffffff);
    img.set(1, 1, color);
    return img;
  });
  assert.equal(measureSideviewMotion(frames).flickerRatio, 0);
  assert.equal(measureSideviewMotion(frames, { loop: true }).flickerRatio, 1 / 9);
  assert.equal(measureSideviewMotion([frames[1], frames[0], frames[2]]).flickerRatio, 1 / 9);
  frames[1].set(0, 0, 0);
  assert.equal(measureSideviewMotion(frames, { loop: true }).flickerRatio, 0);
});

test('normalizes the foot row and crops or pads without shifting x', () => {
  const large = new Img(66, 64);
  large.set(0, 10, 0xffffffff);
  large.set(63, 53, 0xfcdca0ff);
  large.set(64, 53, 0xffffffff);
  const normalized = cropNormalizedSideview(large);
  assert.deepEqual([normalized.w, normalized.h], [64, 44]);
  assert.equal(normalized.get(63, 42), 0xfcdca0ff);
  assert.equal(normalized.data.filter(Boolean).length, 1);
  assert.deepEqual(cropNormalizedSideview(normalized, 42).data, normalized.data);

  const small = new Img(4, 4);
  small.set(1, 3, 0xfcdca0ff);
  assert.equal(cropNormalizedSideview(small, 3).get(1, 42), 0xfcdca0ff);
});

test('diagnoses palette, alpha, face, eyes and isolated one-pixel armor highlights', () => {
  const frame = stance();
  const good = measureSideviewFrame(frame);
  assert.deepEqual(good.bbox, { x: 20, y: 21, w: 16, h: 33 });
  assert.equal(good.footY, 53);
  assert.equal(good.uniqueOpaqueColors, 5);
  assert.equal(good.faceSkinPixels, 4);
  assert.equal(good.eyeDarkPixels, 2);
  assert.equal(good.headToBodyRatio, 11 / 33);
  assert.equal(good.orphan4ConnRatio, 0);
  assert.equal(good.border120022Ratio, 0);
  assert.equal(good.singlePixelHighlightNoise, 0);
  assert.ok(good.valueHierarchyDelta >= 0.15);

  frame.set(24, 35, 0xfcfcfcff);
  frame.set(25, 37, 0x123456ff);
  frame.set(26, 37, 0x7e8e9380);
  for (let x = 27; x < 31; x++) frame.set(x, 27, 0xb05f28ff);
  for (let x = 28; x < 30; x++) frame.set(x, 26, 0xb05f28ff);
  const bad = measureSideviewFrame(frame);
  assert.equal(bad.singlePixelHighlightNoise, 1);
  assert.equal(bad.offPalettePixels, 1);
  assert.equal(bad.semiTransparentPixels, 1);
  assert.equal(bad.faceSkinPixels, 0);
  assert.equal(bad.eyeDarkPixels, 0);
  const result = evaluateSideviewClip([stance(), frame], 'idle');
  assert.equal(result.passed, false);
  assert.match(result.failures.join('\n'), /off-palette[\s\S]*semi-transparent[\s\S]*white torso[\s\S]*face skin[\s\S]*dark eye/);
  assert.equal(measureSideviewFrame(frame, undefined, { footY: 60 }).singlePixelHighlightNoise, 0);
  frame.set(23, 34, 0xc3cbdbff);
  assert.equal(measureSideviewFrame(frame).singlePixelHighlightNoise, 0);
});

test('accepts stable idle motion, grounded runs, and attacks with a clear width peak', () => {
  const idle = stance(), breath = stance(0, 0x3f4b4eff), step = stance(5);
  assert.equal(evaluateSideviewClip([idle, breath], 'idle').passed, true);
  assert.equal(evaluateSideviewClip([idle, breath].map(frame => cropNormalizedSideview(frame)), 'idle').passed, true);
  assert.match(evaluateSideviewClip([idle, idle], 'idle').failures.join('\n'), /pixel delta/);
  assert.equal(evaluateSideviewClip([idle, step], 'Run').passed, true);
  assert.match(evaluateSideviewClip([idle, step], 'run', undefined, { footY: 50 }).failures.join('\n'), /two grounded frames/);

  const weak = evaluateSideviewClip([idle, breath, step], 'attack');
  assert.equal(weak.passed, false);
  assert.match(weak.failures.join('\n'), /peak width/);
  const peak = stance(5);
  for (let y = 30; y < 38; y++) {
    for (let x = 41; x < 56; x++) peak.set(x, y, 0xc3cbdbff);
  }
  const strong = evaluateSideviewClip([idle, breath, peak], 'attack');
  assert.equal(strong.passed, true, strong.failures.join('\n'));
  assert.equal(strong.summary.attackPeakWidthRatio, 31 / 16);
});

test('Gate v3 flags noisy color clusters and jaggy L-shaped outline doubles', () => {
  const clean = stance();
  assert.ok(measureSideviewFrame(clean).smallClusterRatio < 0.01); // only the 2px eye cluster
  assert.equal(measureSideviewFrame(clean).outlineDoublesRatio, 0);

  const noisy = stance(), breath = stance(0, 0x3f4b4eff);
  for (let y = 32; y < 48; y++) {
    for (let x = 20; x < 36; x++) if ((x + y) % 2 === 0) noisy.set(x, y, 0x3f4b4eff);
  }
  assert.ok(measureSideviewFrame(noisy).smallClusterRatio > 0.19);
  assert.match(evaluateSideviewClip([breath, noisy], 'idle').failures.join('\n'), /noisy color clusters/);

  const ink = 0x120022ff;
  const stairs = stance();
  // Diagonal stair outline drawn as L-shaped doubles instead of a clean 1px diagonal.
  for (let i = 0; i < 8; i++) {
    stairs.set(36 + i, 21 + i, ink);
    stairs.set(37 + i, 21 + i, ink);
  }
  const doubles = measureSideviewFrame(stairs).outlineDoublesRatio;
  assert.ok(doubles > 0.045, `doubles=${doubles}`);
  assert.match(evaluateSideviewClip([breath, stairs], 'idle').failures.join('\n'), /jaggy outline doubles/);
});

test('Gate v3/v4 thresholds sit on the passing side of the committed Warrior-V1.3 calibration metrics', () => {
  const warrior = JSON.parse(readFileSync(resolve(import.meta.dirname, 'fixtures/warrior-metrics.json'), 'utf8'));
  const t = WARRIOR_CALIBRATED_TARGETS;
  for (const clip of Object.values(warrior) as Array<Record<string, number>>) {
    assert.ok(clip.maxSmallClusterRatio <= t.maxSmallClusterRatio);
    assert.ok(clip.meanOutlineDoublesRatio <= t.maxMeanOutlineDoublesRatio);
    assert.ok(clip.meanDarkShare >= t.minMeanDarkShare);
    assert.ok(clip.meanLightShare <= t.maxMeanLightShare);
    assert.ok(clip.meanLowerDarkShare >= t.minMeanLowerDarkShare);
  }
});

test('Gate v4 fails a figure without a dark value anchor or with too many highlights', () => {
  const flat = (shift: number) => {
    const frame = stance(shift);
    // Repaint the dark lower body as light steel: no dark anchor, highlights everywhere.
    for (let y = 40; y <= 53; y++) for (let x = 20; x < 36; x++) frame.set(x + shift, y, 0xc3cbdbff);
    return frame;
  };
  const metrics = measureSideviewFrame(flat(0));
  assert.ok(metrics.lowerDarkShare < 0.38 && metrics.lightShare > 0.30, JSON.stringify(metrics));
  const failures = evaluateSideviewClip([flat(0), stance(0, 0x3f4b4eff)], 'idle').failures.join('\n');
  assert.match(failures, /dark anchor/);
  assert.equal(measureSideviewFrame(stance()).darkShare > 0.30, true);
});

test('renders seeded blind columns at 1x, 4x and 4x silhouette in a lossless PNG', () => {
  const a = new Img(64, 64), b = new Img(64, 44);
  a.set(1, 53, 0xfcdca0ff);
  b.set(2, 42, 0x2e5887ff);
  const bg = 0x112233ff;
  const sheet = renderBlindABSheet([a], [b], { seed: 7, bg });
  assert.deepEqual(sheet.mapping, { A: 'right', B: 'left' });
  const { w, h, data } = decodePng(sheet.png);
  const img = new Img(w, h, data);
  assert.equal(img.get(0, 0), bg);
  assert.equal(img.get(8 + 96 + 2, 21 + 42), 0x2e5887ff);
  assert.equal(img.get(272 + 96 + 1, 21 + 42), 0xfcdca0ff);
  assert.equal(img.get(8 + 4 * 2 + 3, 73 + 4 * 42 + 3), 0x2e5887ff);
  assert.equal(img.get(8 + 4 * 2 + 3, 257 + 4 * 42 + 3), 0xffffffff);
  assert.deepEqual(renderBlindABSheet([a], [b], { seed: 7, bg }).png, sheet.png);
  assert.deepEqual(renderBlindABSheet([a], [b]).mapping, { A: 'left', B: 'right' });
});

test('lint_craft exposes sideview metrics only for the sideview profile', async () => {
  const root = mkdtempSync(join(tmpdir(), 'lumasprite-sideview-'));
  try {
    const engine = new WorkbenchEngine(root);
    const created = await engine.execute('create_project', { name: 'Sideview', w: 64, h: 64 });
    const projectId = String(created.data.projectId);
    await engine.execute('draw_pixels', { projectId, pixels: [{ x: 28, y: 35, color: '#fcfcfc' }] });
    const plain = await engine.execute('lint_craft', { projectId, profile: 'default' });
    assert.equal('sideviewQuality' in plain.data, false);
    const profiled = await engine.execute('lint_craft', { projectId, profile: 'sideview-platformer', footY: 53 });
    assert.equal(profiled.data.lint !== undefined, true);
    assert.equal((profiled.data.sideviewQuality as ReturnType<typeof measureSideviewFrame>).singlePixelHighlightNoise, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('Warrior-V1.3 calibrates idle, run and attack without importing licensed assets into the repo', t => {
  const corpus = 'd:/Download/Knight pack/Warrior-V1.3/Warrior/Individual Sprite';
  if (!existsSync(corpus)) return t.skip('Warrior-V1.3 corpus not present locally');
  const summaries: Record<string, ReturnType<typeof evaluateSideviewClip>['summary']> = {};
  for (const action of ['idle', 'Run', 'Attack']) {
    const dir = join(corpus, action);
    const frames = readdirSync(dir)
      .filter(name => name.toLowerCase().endsWith('.png'))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      .map(name => {
        const { w, h, data } = decodePng(readFileSync(join(dir, name)));
        return new Img(w, h, data);
      });
    const result = evaluateSideviewClip(frames, action, undefined, { idleWidth: summaries.idle?.maxWidth });
    assert.equal(result.passed, true, result.failures.join('\n'));
    summaries[action.toLowerCase()] = result.summary;
  }
  const cache = resolve(import.meta.dirname, '../.cache/warrior-benchmark');
  mkdirSync(cache, { recursive: true });
  writeFileSync(join(cache, 'baseline-metrics.json'), JSON.stringify(summaries, null, 2) + '\n');
});

test('Gate v2 helpers measure head variants, smear tip gap, pose separation, filmstrips, and character roles', async () => {
  const f1 = new Img(32, 32), f2 = new Img(32, 32);
  f1.set(10, 10, 0xfde1b0ff);
  f2.set(11, 10, 0xfde1b0ff);
  f2.set(12, 10, 0xebb04bff);
  assert.equal(measureRecenteredHeadVariants([f1, f2], [[10, 10], [11, 10]], 3), 2);
  assert.equal(measureRecenteredHeadVariants([f1, f1], [[10, 10], [10, 10]], 3), 1);

  f1.set(20, 15, SALLET_KNIGHT_PALETTE_SPEC.smear.outer);
  assert.equal(measureSmearTipGapPx(f1, [20, 15], Object.values(SALLET_KNIGHT_PALETTE_SPEC.smear)), 0);
  assert.equal(measureSmearTipGapPx(f1, [22, 14], Object.values(SALLET_KNIGHT_PALETTE_SPEC.smear)), 2);
  assert.equal(measureSmearTipGapPx(f2, [20, 15], Object.values(SALLET_KNIGHT_PALETTE_SPEC.smear)), null);

  const pose = compareClipPoseTracks(
    [{ chestCenter: [16, 24], weaponTrack: { hilt: [18, 24], tip: [26, 24] } }],
    [{ chestCenter: [16, 24], weaponTrack: { hilt: [18, 24], tip: [18, 14] } }],
  );
  assert.ok(Math.abs(pose.meanWeaponAngleDeltaDeg - 90) < 1e-6);
  assert.ok(pose.meanTipDeltaPx > 12);

  const sheet = renderFilmstripComparisonSheet([f1, f2], [f1, f2], { bg: 0x112233ff, scale: 2, footBaseline: 16 });
  assert.equal(sheet.w, 2 * 32 * 2);
  assert.equal(sheet.h, 2 * 32 * 5 + 12);
  assert.equal(sheet.get(0, 0), 0x112233ff);

  const knightHex = '#' + (SALLET_KNIGHT_PALETTE_SPEC.ramps.gold[4] >>> 8).toString(16).padStart(6, '0');
  const root = mkdtempSync(join(tmpdir(), 'lumasprite-gate-v2-'));
  try {
    const engine = new WorkbenchEngine(root);
    const created = await engine.execute('create_project', { name: 'Roles', w: 64, h: 64 });
    const projectId = String(created.data.projectId);
    await engine.execute('draw_pixels', { projectId, pixels: [{ x: 30, y: 30, color: knightHex }] });
    const custom = await engine.execute('lint_craft', { projectId, profile: 'sideview-platformer', character: 'knight' });
    const q = custom.data.sideviewQuality as ReturnType<typeof measureSideviewFrame>;
    assert.equal(q.offPalettePixels, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
