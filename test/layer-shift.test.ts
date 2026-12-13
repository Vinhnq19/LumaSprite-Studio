import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Img } from '../src/studio/raster.ts';
import { gridToImg } from '../src/workbench/pixel-grid.ts';
import { clipChecks, layerShiftClip, shiftFrame, type LayerShiftSpec } from '../src/workbench/layer-shift.ts';

const legend = [{ char: 'a', color: 0x111111ff }, { char: 'b', color: 0x2244ccff }, { char: 'c', color: 0xeeccaaff }];
// head (c) on body (b) on legs (a)
const figure = gridToImg(['.....', '..c..', '..c..', '.bbb.', '.bbb.', '.aaa.', '.a.a.'].join('\n'), legend);
const rows = (img: Img) => Array.from({ length: img.h }, (_, y) =>
  Array.from({ length: img.w }, (_, x) => legend.find(l => l.color === img.get(x, y))?.char ?? '.').join(''));
const spec: LayerShiftSpec = {
  regions: [{ name: 'body', rects: [[0, 3, 4, 4]] }, { name: 'head', rects: [[0, 0, 4, 2]] }],
  frames: [{}, { body: -1 }, { body: -1, head: -1 }, { head: -1 }],
};

test('still parts never move and an unshifted frame is the source', () => {
  const frames = layerShiftClip(figure, spec);
  assert.deepEqual([...frames[0].data], [...figure.data]);
  for (const f of frames) assert.deepEqual(rows(f).slice(5), ['.aaa.', '.a.a.']);
});

test('a part moving away from a still part stretches at the joint, and later regions paint on top', () => {
  // body up while legs stay: bottom body row is kept, head (painted later) covers the body's top row
  assert.deepEqual(rows(shiftFrame(figure, spec, { body: -1 })), ['.....', '..c..', '.bcb.', '.bbb.', '.bbb.', '.aaa.', '.a.a.']);
  // both up: whole upper body moves, body bottom row stretches over the legs
  assert.deepEqual(rows(shiftFrame(figure, spec, { body: -1, head: -1 })), ['..c..', '..c..', '.bbb.', '.bbb.', '.bbb.', '.aaa.', '.a.a.']);
  // head up alone: neck row stretches, no hole between head and body
  assert.deepEqual(rows(shiftFrame(figure, spec, { head: -1 })), ['..c..', '..c..', '..c..', '.bbb.', '.bbb.', '.aaa.', '.a.a.']);
});

test('checks report no new colours and flag a repeated frame', () => {
  const frames = layerShiftClip(figure, spec);
  assert.deepEqual(clipChecks(figure, spec, frames), { newColours: 0, repeats: [] });
  const twice = layerShiftClip(figure, { ...spec, frames: [{}, {}] });
  assert.deepEqual(clipChecks(figure, spec, twice).repeats, [0, 1]);
  assert.throws(() => shiftFrame(figure, spec, { arm: 1 }), /Unknown region/);
});
