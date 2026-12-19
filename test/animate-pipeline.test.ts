import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { decodePng } from '../src/node/studio/png.ts';
import { Img } from '../src/studio/raster.ts';
import { gridToImg } from '../src/workbench/pixel-grid.ts';
import { shiftFrame, type LayerShiftSpec } from '../src/workbench/layer-shift.ts';
import { autoParts, checkLabels, formatLabels, parseLabels } from '../src/workbench/part-segment.ts';
import { animate, scaleOffset, shapeCounts, validatePreset, type MotionPreset } from '../src/workbench/motion-preset.ts';
import { harmonize, type HarmonySpec } from '../src/workbench/pixel-harmony.ts';

const legend = [
  { char: 'k', color: 0x111111ff }, { char: 'r', color: 0xcc2222ff }, { char: 's', color: 0xeeccaaff },
  { char: 'm', color: 0x8899bbff }, { char: 'g', color: 0x22aa66ff }, { char: 'w', color: 0xddddddff },
];
// Side view facing right: plume (r) behind the head, cape (g) hanging on the back, sword (w) thin on the front.
const figure = gridToImg([
  '....................',
  '..rrr...............',
  '.rrrr.kkkk..........',
  '.rr..kmmssk.........',
  '.r...kmmssk.........',
  '.....kmmmmk.........',
  '......kkkk..........',
  '....kmmmmmmk........',
  '...gkmmmmmmmk.......',
  '..ggkmmmmmmmkw......',
  '..ggkmmmmmmmk.w.....',
  '..ggkmmmmmmmk..w....',
  '..ggkmmmmmmk....w...',
  '..g.kmmmmmmk.....w..',
  '.....kmmmmk.........',
  '.....kmmmmk.........',
  '.....kmmmmk.........',
  '.....km..mk.........',
  '.....km..mk.........',
  '.....km..mk.........',
  '.....km..mk.........',
  '.....kk..kk.........',
].join('\n'), legend);

const at = (labels: string[], x: number, y: number) => labels[y][x];

test('autoParts labels a side-view figure from its silhouette only', () => {
  const r = autoParts(figure);
  assert.equal(r.facing, 'right');
  assert.deepEqual(r.trunk, [5, 10]);
  assert.equal(at(r.labels, 7, 3), 'h'); // face
  assert.equal(at(r.labels, 1, 2), 't'); // plume behind the head
  assert.equal(at(r.labels, 7, 9), 'b'); // chest
  assert.equal(at(r.labels, 6, 19), 'l'); // leg
  assert.equal(at(r.labels, 16, 12), 'a'); // thin sword on the front: arm
  assert.equal(at(r.labels, 2, 10), 'c'); // dense piece on the back: cape
  assert.deepEqual(checkLabels(figure, r.labels), []);
  assert.deepEqual(parseLabels(formatLabels(r)), r.labels);
  assert.equal(autoParts(figure, { facing: 'left' }).labels[2][1], 'h');
});

test('checkLabels reports unlabelled opaque pixels and labelled empty ones', () => {
  const r = autoParts(figure);
  const bad = r.labels.map((row, y) => y === 9 ? '.' + row.slice(1, 7) + '.' + row.slice(8) : row);
  bad[0] = 'b' + bad[0].slice(1);
  const problems = checkLabels(figure, bad);
  assert.equal(problems.length, 2);
  assert.match(problems.join(';'), /row 1, col 1: empty pixel/);
  assert.match(problems.join(';'), /row 10, col 8: opaque pixel/);
});

test('layer-shift accepts a label grid instead of rects', () => {
  const rows = ['.c.', '.b.', '.a.'];
  const img = gridToImg(rows.join('\n'), [{ char: 'a', color: 0x111111ff }, { char: 'b', color: 0x2244ccff }, { char: 'c', color: 0xeeccaaff }]);
  const withRects: LayerShiftSpec = { regions: [{ name: 'head', rects: [[0, 0, 2, 0]] }], frames: [] };
  const withLabels: LayerShiftSpec = { regions: [{ name: 'head' }], labels: ['.h.', '.l.', '.l.'], legend: { h: 'head' }, frames: [] };
  assert.deepEqual([...shiftFrame(img, withLabels, { head: [1, 0] }).data], [...shiftFrame(img, withRects, { head: [1, 0] }).data]);
  assert.throws(() => shiftFrame(img, { ...withLabels, labels: ['..'] }, {}), /Label grid must be 3x3/);
});

test('every shipped preset is valid; bad presets are refused', () => {
  const dir = new URL('../assets/motion-presets/', import.meta.url);
  const names = readdirSync(dir).filter(n => n.endsWith('.json')).sort();
  assert.deepEqual(names, ['attack.json', 'creature-move.json', 'defeat.json', 'idle.json', 'react.json', 'run.json', 'talk.json', 'walk.json']);
  for (const n of names) validatePreset(JSON.parse(readFileSync(new URL(n, dir), 'utf8')));
  const base: MotionPreset = { name: 'x', keys: 1, frames: [{ key: 0, ms: 100, offsets: {} }] };
  assert.throws(() => validatePreset({ ...base, frames: [{ key: 0, ms: 100, offsets: { wing: -1 } as never }] }), /unknown part "wing"/);
  assert.throws(() => validatePreset({ ...base, frames: [{ key: 1, ms: 100, offsets: {} }] }), /key must be 0..0/);
  assert.throws(() => validatePreset({ ...base, frames: [{ key: 0, ms: 100, offsets: { head: 0.5 } }] }), /integer/);
  assert.deepEqual(scaleOffset([1, -1], 2, 'left'), [-2, -2]);
  assert.deepEqual(scaleOffset(-1, 3, 'right'), [0, -3]);
});

test('idle preset animates any figure: frame 0 is the key, legs never move, no new colours, no tears', () => {
  const idle = JSON.parse(readFileSync(new URL('../assets/motion-presets/idle.json', import.meta.url), 'utf8')) as MotionPreset;
  const parts = autoParts(figure);
  const result = animate([figure], [parts.labels], idle, { unit: 1, facing: parts.facing });
  assert.equal(result.frames.length, 6);
  assert.deepEqual([...result.frames[0].data], [...figure.data]);
  assert.equal(result.newColours, 0);
  assert.deepEqual(result.repeats, []);
  assert.deepEqual(result.missingParts, []);
  assert.deepEqual(result.durations, [180, 120, 120, 180, 120, 120]);
  const base = shapeCounts(figure);
  for (const f of result.frames) {
    for (let y = parts.waistY + 1; y < figure.h; y++) for (let x = 5; x <= 10; x++) assert.equal(f.get(x, y), figure.get(x, y));
    assert.deepEqual(shapeCounts(f), base);
  }
  assert.throws(() => animate([figure], [parts.labels], { ...idle, keys: 4, frames: [{ key: 0, ms: 100, offsets: {} }] }, { unit: 1, facing: 'right' }),
    /needs 4 keys \(got 1\)/);
});

test('Amber fixture: auto parts and the idle preset at 42 px', () => {
  const read = (p: string) => { const { w, h, data } = decodePng(readFileSync(new URL(p, import.meta.url))); return new Img(w, h, data); };
  const spec = JSON.parse(readFileSync(new URL('fixtures/pixel-harmony/amber.materials.json', import.meta.url), 'utf8')) as HarmonySpec;
  const key = harmonize(read('fixtures/pixel-harmony/amber-master.png'), spec, 42, { margin: 1 }).image;
  const parts = autoParts(key);
  for (const p of ['head', 'body', 'arm', 'cape', 'legs'] as const) assert.ok((parts.counts[p] ?? 0) > 20, `${p} found`);
  const idle = JSON.parse(readFileSync(new URL('../assets/motion-presets/idle.json', import.meta.url), 'utf8')) as MotionPreset;
  const result = animate([key], [parts.labels], idle, { unit: parts.unit, facing: parts.facing });
  assert.equal(result.newColours, 0);
  assert.deepEqual(result.repeats, []);
  const base = shapeCounts(key);
  for (const f of result.frames) assert.deepEqual(shapeCounts(f), base);
});

test('run and attack presets take pose keys; dx means forward for either facing', () => {
  const load = (n: string) => JSON.parse(readFileSync(new URL(`../assets/motion-presets/${n}.json`, import.meta.url), 'utf8')) as MotionPreset;
  const parts = autoParts(figure);
  const run = animate([figure, figure, figure, figure], Array(4).fill(parts.labels), load('run'), { unit: 1, facing: 'right' });
  assert.equal(run.frames.length, 4);
  assert.equal(run.newColours, 0);
  // cape trails backwards: [-1, 0] forward units = 1 px to the left when facing right
  assert.equal(run.frames[0].get(1, 10), figure.get(2, 10));
  const attack = animate([figure, figure, figure], Array(3).fill(parts.labels), load('attack'), { unit: 1, facing: 'right' });
  assert.equal(attack.frames.length, 6);
  assert.equal(attack.newColours, 0);
  assert.throws(() => animate([figure], [parts.labels], load('attack'), { unit: 1, facing: 'right' }), /needs 3 keys/);
});
