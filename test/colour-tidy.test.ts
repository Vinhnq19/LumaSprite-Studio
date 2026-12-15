import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { decodePng } from '../src/node/studio/png.ts';
import { tidyColours } from '../src/studio/pixel/colour-tidy.ts';
import { composite } from '../src/studio/pixel/model.ts';
import { buildStarterAsset } from '../src/studio/pixel/starter-kits.ts';

const INK: Record<string, number> = { '.': 0, k: 0x160c0cff, j: 0x170d0dff, a: 0x48515eff, b: 0x7a8592ff, c: 0xced1d3ff, d: 0x386879ff, s: 0xfcc996ff, n: 0x192e3eff, r: 0xc02030ff, w: 0xffffffff };
const grid = (rows: string[]) => Uint32Array.from(rows.join(''), c => INK[c]);
const text = (f: Uint32Array, w: number) => {
  const names = new Map(Object.entries(INK).map(([k, v]) => [v, k])), s = [...f].map(c => names.get(c) ?? '?').join('');
  return s.match(new RegExp(`.{${w}}`, 'g'))!;
};
const run = (rows: string[], strength: 'light' | 'medium' | 'strong' = 'medium') => text(tidyColours([grid(rows)], rows[0].length, rows.length, strength).frames[0], rows[0].length);
const { w: mw, h: mh, data: master } = decodePng(readFileSync(new URL('./fixtures/pixel-harmony/amber-master.png', import.meta.url)));

test('two outline shades the eye cannot tell apart become the more used one', () => {
  assert.deepEqual(run(['kkjkkk', 'jbbbbk', 'kbbbbj', 'kkkjkk']), ['kkkkkk', 'kbbbbk', 'kbbbbk', 'kkkkkk']);
});

test('scraps among scraps join the patch around them, and a stray colour takes the shade of that material', () => {
  const out = run(['bbaabbaa', 'babdabab', 'aabaadba', 'bdabbaab', 'abbadbab', 'bbaabbaa']).join('');
  assert.ok(!out.includes('d'), 'the cape blue left the armour');
  assert.ok(out.includes('a') && out.includes('b'), 'both greys stay');
});

test('an eye on a calm face, a diagonal line and a dither stay', () => {
  const face = ['ssssssss', 'ssssssss', 'ssnssnss', 'ssssssss', 'ssssssss', 'ssssssss'];
  assert.deepEqual(run(face), face);
  const line = ['bbbbbbbb', 'bcbbbbbb', 'bbcbbbbb', 'bbbcbbbb', 'bbbbcbbb', 'bbbbbcbb', 'bbbbbbbb'];
  assert.deepEqual(run(line, 'strong'), line);
  const dither = ['aaaaaaaa', 'aaaaaaaa', 'abababab', 'babababa', 'abababab', 'bbbbbbbb', 'bbbbbbbb'];
  assert.deepEqual(run(dither, 'strong'), dither);
});

test('the Ranger keeps its eye, and clean clips barely change', () => {
  const a = buildStarterAsset('ranger-96-side'), clip = a.frames.slice(0, 4).map(f => composite(a, f.id).data), eye = 0xfff1ceff;
  for (const s of ['light', 'medium', 'strong'] as const) {
    const { frames, stats } = tidyColours(clip, a.w, a.h, s);
    frames.forEach((f, k) => f.forEach((c, i) => assert.equal(c === eye, clip[k][i] === eye, `${s} ${k}`)));
    assert.ok(stats.changed < stats.opaque * 0.03 && stats.coloursAfter === stats.coloursBefore);
  }
});

test('a one-pixel gap in a straight outline closes', () => {
  assert.equal(run(['........', 'kkkbkkkk', 'kbbbbbbk', 'kbbbbbbk', 'kbbbbbbk', 'kkkkkkkk'])[1], 'kkkkkkkk');
});

test('silhouette, alpha and the colour list hold at every strength, and the scraps shrink', () => {
  const colours = new Set(master);
  let last = Infinity;
  for (const s of ['light', 'medium', 'strong'] as const) {
    const { frames: [out], stats } = tidyColours([master], mw, mh, s);
    assert.ok(out.every((c, i) => (c & 255) === (master[i] & 255)), 'alpha');
    assert.ok(out.every(c => colours.has(c)), 'no new colour');
    assert.ok(stats.scrapsAfter < stats.scrapsBefore && stats.scrapsAfter <= last);
    assert.equal(stats.changed, out.filter((c, i) => c !== master[i]).length);
    last = stats.scrapsAfter;
  }
});

test('half-transparent pixels keep their alpha', () => {
  const f = grid(['bbbbb', 'babab', 'bbdbb', 'babab', 'bbbbb']).map((c, i) => (i === 12 ? (c & ~255) | 128 : c));
  assert.equal(tidyColours([f], 5, 5, 'strong').frames[0][12] & 255, 128);
});

test('only the selection is written, while the whole picture is read', () => {
  const mask = Uint8Array.from(master, (_, i) => (i % mw < mw / 2 ? 1 : 0)), all = tidyColours([master], mw, mh).frames[0];
  const { frames: [out], stats } = tidyColours([master], mw, mh, 'medium', [mask]);
  assert.ok(out.every((c, i) => c === (mask[i] ? all[i] : master[i])));
  assert.ok(stats.changed > 0);
});

test('tidying twice changes nothing more', () => {
  for (const s of ['light', 'medium', 'strong'] as const) {
    const once = tidyColours([master], mw, mh, s).frames[0];
    assert.equal(tidyColours([once], mw, mh, s).stats.changed, 0, s);
  }
});

test('frames of a clip merge near shades the same way', () => {
  const many = grid(['kkkkk', 'kbbbk', 'kkkkk']), few = grid(['jjjkk', 'jbbbk', 'jjjkk']);
  const { frames } = tidyColours([many, few, many], 5, 3);
  assert.deepEqual(frames[1], many);
});

test('the input is left alone and empty frames are fine', () => {
  const copy = master.slice(); tidyColours([master], mw, mh); assert.deepEqual(master, copy);
  assert.equal(tidyColours([new Uint32Array(9)], 3, 3).stats.changed, 0);
});
