// The truth is known here: clean, approved frames get noise added, and the cleaner has to bring the right shades back.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { decodePng } from '../src/node/studio/png.ts';
import { cleanColours, looksNoisy } from '../src/studio/pixel/colour-clean.ts';
import { composite } from '../src/studio/pixel/model.ts';
import { buildStarterDocument } from '../src/studio/pixel/starter-kits.ts';

const asset = buildStarterDocument('ranger-96-side').assets[0], { w, h } = asset;
const clip = (from: number, count: number) => asset.frames.slice(from, from + count).map(f => composite(asset, f.id).data.slice());
const run = clip(16, 8);
let seed = 7;
const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
const gauss = () => Math.sqrt(-2 * Math.log(random() + 1e-9)) * Math.cos(2 * Math.PI * random());
const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const shift = (c: number, d: () => number) => ((byte((c >>> 24) + d()) << 24) | (byte(((c >>> 16) & 255) + d()) << 16) | (byte(((c >>> 8) & 255) + d()) << 8) | (c & 255)) >>> 0;
const noisy = (frames: Uint32Array[], d: (c: number) => number) => { seed = 7; return frames.map(f => f.map(c => (c & 255 ? d(c) : c))); };
const gap = (a: number, b: number) => Math.hypot((a >>> 24) - (b >>> 24), ((a >>> 16) & 255) - ((b >>> 16) & 255), ((a >>> 8) & 255) - ((b >>> 8) & 255));
/** Share of opaque pixels whose nearest true colour is the true one, and the mean RGB error. */
function score(truth: Uint32Array[], got: Uint32Array[]) {
  const palette = [...new Set(truth.flatMap(f => [...f]))].filter(c => c & 255); let n = 0, right = 0, error = 0;
  truth.forEach((f, k) => f.forEach((c, i) => {
    if (!(c & 255)) return;
    n++; error += gap(got[k][i], c); if (palette.reduce((a, b) => (gap(got[k][i], b) < gap(got[k][i], a) ? b : a)) === c) right++;
  }));
  return { right: right / n, error: error / n };
}

test('clean art is left alone: every approved Ranger clip keeps its colours and almost every pixel', () => {
  for (const tag of asset.tags) {
    const at = (id: string) => asset.frames.findIndex(f => f.id === id), frames = clip(at(tag.from), at(tag.to) - at(tag.from) + 1);
    assert.equal(looksNoisy(frames, w, h), false, tag.name);
    const { stats } = cleanColours(frames, w, h, 'medium');
    assert.equal(stats.coloursAfter, stats.coloursBefore, tag.name); assert.ok(stats.changed < stats.opaque * 0.012, `${tag.name} ${stats.changed}/${stats.opaque}`);
    assert.ok(cleanColours(frames, w, h, 'light').stats.changed <= stats.opaque * 0.001);
  }
});

test('grain over the whole sprite: thousands of colours go back to the few that were drawn', () => {
  for (const [sigma, least, most] of [[3, 0.95, 3], [6, 0.9, 5], [10, 0.92, 9]]) {
    const dirty = noisy(run, c => shift(c, () => gauss() * sigma)), before = score(run, dirty), { frames, stats } = cleanColours(dirty, w, h), after = score(run, frames);
    assert.ok(looksNoisy(dirty, w, h)); assert.ok(stats.coloursBefore > 3000 && stats.coloursAfter <= 24, `${stats.coloursAfter} colours`);
    assert.ok(after.right > least, `sigma ${sigma}: ${after.right}`); assert.ok(after.error < before.error * 0.5 && after.error < most, `sigma ${sigma}: ${before.error} → ${after.error}`);
  }
});

test('stray pixels: the drawn pixels stay exact and the strays take a shade from around them', () => {
  const dirty = noisy(run, c => { if (random() > 0.08) return c; const d = (random() < 0.5 ? -1 : 1) * (8 + random() * 14); return shift(c, () => d); });
  const { frames } = cleanColours(dirty, w, h); let touched = 0, drawn = 0;
  run.forEach((f, k) => f.forEach((c, i) => { if (c & 255 && dirty[k][i] === c) { drawn++; if (frames[k][i] !== c) touched++; } }));
  assert.ok(touched < drawn * 0.01, `${touched}/${drawn}`); assert.ok(score(run, frames).right > score(run, dirty).right);
});

test('silhouette and alpha never change, and one clip has one palette', () => {
  const soft = run.map(f => f.map((c, i) => (c & 255 && i % 11 === 0 ? ((c & ~255) | 90) >>> 0 : c))), { frames } = cleanColours(noisy(soft, c => shift(c, () => gauss() * 5)), w, h, 'strong');
  frames.forEach((f, k) => f.forEach((c, i) => assert.equal(c & 255, soft[k][i] & 255)));
  assert.ok(new Set(frames.flatMap(f => [...f].filter(c => c & 255).map(c => c >>> 8))).size <= 20);
});

test('an eye, a diagonal line and a dither are drawing, not noise', () => {
  const W = 16, base = 0x3f7d5cff, dark = 0x356d50ff, eye = 0xf1f5f9ff, art = new Uint32Array(W * W).fill(base);
  art[3 * W + 3] = eye; for (let i = 6; i < 12; i++) art[i * W + i - 4] = dark;
  for (let y = 10; y < 16; y++) for (let x = 10; x < 16; x++) if ((x + y) % 2) art[y * W + x] = dark;
  assert.deepEqual(cleanColours([art], W, W, 'strong').frames[0], art);
});

test('a real noisy sprite: fewer colours and fewer lone pixels, more so with each strength', () => {
  const { w: mw, h: mh, data } = decodePng(readFileSync(new URL('./fixtures/pixel-harmony/amber-master.png', import.meta.url)));
  assert.ok(looksNoisy([data], mw, mh));
  const lone = (['light', 'medium', 'strong'] as const).map(s => cleanColours([data], mw, mh, s).stats);
  assert.ok(lone[0].loneBefore > lone[0].loneAfter && lone[0].loneAfter > lone[1].loneAfter && lone[1].loneAfter > lone[2].loneAfter);
  assert.ok(lone[2].loneAfter < lone[2].loneBefore * 0.6 && lone[2].coloursAfter < lone[2].coloursBefore);
});

test('empty frames and a single pixel are fine', () => {
  assert.equal(cleanColours([new Uint32Array(9)], 3, 3).stats.opaque, 0);
  const one = new Uint32Array(9); one[4] = 0x112233ff; assert.deepEqual(cleanColours([one], 3, 3).frames[0], one);
});
