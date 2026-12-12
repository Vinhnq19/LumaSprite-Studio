import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MANNEQUIN_LAYERS } from '../src/rig/mannequin.ts';
import { Img } from '../src/studio/raster.ts';
import { composeParts, parsePartGrid } from '../src/workbench/part-compose.ts';
import { renderScultaClipFrames } from '../src/workbench/pixel-polish.ts';
import { gridToImg, imgToGrid, paletteLegend } from '../src/workbench/pixel-grid.ts';
import { renderPoseSkeleton } from '../src/workbench/pose-skeleton.ts';
import { DEFAULT_SIDEVIEW_KNIGHT_GLB_PATH, loadKnightGlbScene } from '../src/workbench/sculta-bridge.ts';
import { SALLET_KNIGHT_PALETTE_SPEC } from '../src/workbench/sideview-palettes.ts';
import { SALLET_KNIGHT_STAMPS } from '../src/workbench/sideview-stamps.ts';

test('legend follows palette order, skips duplicates and reserves the dot', () => {
  const colors = Array.from({ length: 62 }, (_, i) => i * 256 + 255);
  const legend = paletteLegend([colors[0], ...colors]);
  assert.equal(legend.map(entry => entry.char).join(''), 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
  assert.deepEqual(legend.map(entry => entry.color), colors);
  assert.throws(() => paletteLegend([...colors, 0xffffffff]), /up to 62 colors/);
});

test('round trips a rendered 64x64 Knight frame', () => {
  const scene = loadKnightGlbScene(DEFAULT_SIDEVIEW_KNIGHT_GLB_PATH);
  const [{ layers }] = renderScultaClipFrames(scene, 'idle', 'right', {
    viewProfile: 'sideview-platformer', character: 'knight', headStyle: 'open-sallet', stampSet: SALLET_KNIGHT_STAMPS,
  });
  const data = Uint32Array.from(layers.head, (_, i) => MANNEQUIN_LAYERS.reduce((color, name) => layers[name][i] || color, 0));
  const frame = new Img(64, 64, data);
  const legend = paletteLegend(SALLET_KNIGHT_PALETTE_SPEC.colors);
  const grid = imgToGrid(frame, legend);
  assert.match(grid, /^# 64x64\n# a #[\da-f]{6} L=[01]\.\d{2}\n/);
  assert.deepEqual(gridToImg(grid, legend), frame);
});

test('reports the first bad character or ragged row using one-based grid coordinates', () => {
  const legend = paletteLegend([0xffffffff]);
  assert.throws(() => gridToImg('# header\naa\n\na?\n', legend), /Row 2, column 2: unknown character "\?"/);
  assert.throws(() => gridToImg('aa\na\n', legend), /Row 2, column 2: expected 2 columns, got 1/);
  assert.throws(() => gridToImg('aa\naaa\n', legend), /Row 2, column 3: expected 2 columns, got 3/);
  assert.throws(() => imgToGrid(new Img(2, 1, Uint32Array.of(0, 0x123456ff)), legend), /Row 1, column 2: color #123456/);
});

test('ignores comment lines and blank lines, including CRLF', () => {
  const legend = paletteLegend([0xffffffff]);
  const img = gridToImg('# header\r\na.\r\n# comment\r\n \r\n.a\r\n', legend);
  assert.deepEqual(img, new Img(2, 2, Uint32Array.of(0xffffffff, 0, 0, 0xffffffff)));
});

test('skeleton draws a horizontal bone and reports travel through the loop', () => {
  const dark = 0x000000ff, mid = 0x777777ff, light = 0xffffffff, accent = 0xffb424ff;
  const palette = [accent, light, dark, mid];
  const { frames, table } = renderPoseSkeleton({
    w: 8, h: 3,
    frames: [{ head: [1, 1], neck: [4, 1], hip: [4, 2] }, { head: [4, 1], neck: [7, 1] }],
  }, palette);
  assert.deepEqual(frames.map(frame => [...frame.data.slice(8, 16)]), [
    [0, accent, mid, mid, accent, 0, 0, 0],
    [0, 0, 0, 0, accent, mid, mid, accent],
  ]);
  assert.match(table, /^head\t3\.0\t3\.0\tx=1\.\.4 y=1\.\.1$/m);
  assert.match(table, /^hip\t-\t-\tx=4\.\.4 y=2\.\.2$/m);
  assert.throws(() => renderPoseSkeleton({ w: 8, h: 3, frames: [] }, palette), /non-empty/);
  assert.throws(() => renderPoseSkeleton({ w: 8, h: 3, frames: [{ head: [8, 1] }] }, palette), /head.*inside the canvas/);
});

test('compose anchors 2x2 parts, layers opaque pixels and flips about the pivot', () => {
  const a = 0x000000ff, b = 0xffffffff;
  const legend = paletteLegend([a, b]);
  const parts = new Map([
    ['back', parsePartGrid('# pivot 1 1\r\naa\r\naa\r\n', legend)],
    ['front', parsePartGrid('# pivot 0 1\nb.\n.b\n', legend)],
  ]);
  const back = { part: 'back', x: 2, y: 1 };
  const front = { part: 'front', x: 2, y: 1 };
  const { frames, clipped } = composeParts({
    w: 4, h: 2,
    frames: [[back, front], [back, { ...front, flipX: true }], [{ ...front, x: 3 }]],
  }, parts);
  assert.deepEqual(frames.map(frame => [...frame.data]), [
    [0, a, b, 0, 0, a, a, b],
    [0, a, b, 0, 0, b, a, 0],
    [0, 0, 0, b, 0, 0, 0, 0],
  ]);
  assert.equal(clipped, 1);
  assert.throws(() => composeParts({ w: 4, h: 2, frames: [[{ ...back, part: 'missing' }]] }, parts), /unknown part "missing"/);
  assert.throws(() => parsePartGrid('# pivot 0 0\n?\n', legend), /unknown character/);
});

test('compose validates canvas dimensions with an empty track', () => {
  const parts = new Map();
  assert.deepEqual(composeParts({ w: 4, h: 2, frames: [] }, parts), { frames: [], clipped: 0 });
  assert.throws(() => composeParts({ w: 0, h: 2, frames: [] }, parts), /Invalid raster dimensions/);
  assert.throws(() => composeParts({ w: 4, h: 1.5, frames: [] }, parts), /Invalid raster dimensions/);
});
