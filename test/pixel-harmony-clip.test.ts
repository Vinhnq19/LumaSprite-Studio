import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { decodePng } from '../src/node/studio/png.ts';
import { Img } from '../src/studio/raster.ts';
import { harmonize, harmonizeClip, type HarmonySpec } from '../src/workbench/pixel-harmony.ts';

const FIX = new URL('./fixtures/pixel-harmony/', import.meta.url);
const { w, h, data } = decodePng(readFileSync(new URL('amber-master.png', FIX)));
const master = new Img(w, h, data);
const spec: HarmonySpec = JSON.parse(readFileSync(new URL('amber.materials.json', FIX), 'utf8'));

function onCanvas(img: Img, cw: number, ch: number, dx: number): Img {
  const out = new Img(cw, ch);
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) out.set(x + dx, y, img.get(x, y));
  return out;
}
const palette = (img: Img) => new Set([...img.data].filter(p => p & 255));

test('identical frames give identical outputs', () => {
  const [a, b] = harmonizeClip([master, master], spec, 64);
  assert.deepEqual([...a.image.data], [...b.image.data]);
});

test('a single tight frame matches harmonize()', () => {
  const [a] = harmonizeClip([master], spec, 48);
  assert.deepEqual([...a.image.data], [...harmonize(master, spec, 48).image.data]);
});

test('a 3 px move stays a 3 px move: same palette, same feet row, nothing else changes', () => {
  const f0 = onCanvas(master, w + 3, h, 0), f1 = onCanvas(master, w + 3, h, 3);
  const [a, b] = harmonizeClip([f0, f1], spec, 72, { margin: 1 }); // scale 1: the shift is exact
  let differ = 0;
  for (let y = 0; y < 72; y++) for (let x = 0; x < 72; x++) {
    if (a.image.get(x, y) !== b.image.get(x + 3, y)) differ++;
  }
  assert.equal(differ, 0);
  assert.deepEqual([...palette(a.image)].sort(), [...palette(b.image)].sort());
});

test('frames of different content share one palette (unchanged parts keep their exact shades)', () => {
  const f1 = onCanvas(master, w, h, 0);
  // recolour the lower half of frame 2 with a hair shade: the hair ramp counts change a lot
  const line = (parseInt(spec.materials.hair[1].slice(1), 16) * 256 + 255) >>> 0;
  for (let y = h >> 1; y < h; y++) for (let x = 0; x < w; x++) if (f1.get(x, y) & 255) f1.set(x, y, line);
  const top = (img: Img) => [...img.data.slice(0, 64 * 20)];
  const [a, b] = harmonizeClip([master, f1], spec, 64);
  assert.deepEqual(top(b.image), top(a.image));
  // frame by frame, the same head would get different shades: this is what the clip mode prevents
  assert.notDeepEqual(top(harmonize(f1, spec, 64).image), top(harmonize(master, spec, 64).image));
});

test('frames must share one canvas size', () => {
  assert.throws(() => harmonizeClip([master, onCanvas(master, w + 1, h, 0)], spec, 64), /same size/);
});
