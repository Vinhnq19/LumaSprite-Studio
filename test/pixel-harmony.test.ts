import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { decodePng } from '../src/node/studio/png.ts';
import { Img, pack } from '../src/studio/raster.ts';
import { autoMaterials, harmonize, type HarmonySpec } from '../src/workbench/pixel-harmony.ts';

const FIX = new URL('./fixtures/pixel-harmony/', import.meta.url);
const png = (name: string) => {
  const { w, h, data } = decodePng(readFileSync(new URL(name, FIX)));
  return new Img(w, h, data);
};
const master = png('amber-master.png');
const spec: HarmonySpec = JSON.parse(readFileSync(new URL('amber.materials.json', FIX), 'utf8'));

const shadow = pack(69, 81, 104), base = pack(170, 189, 210), white = pack(248, 252, 255);
const plate: HarmonySpec = {
  materials: { line: ['#101020'], steel: ['#f8fcff', '#455168', '#aabdd2'] }, line: 'line',
};

test('small metal uses the second lightest colour for the plate, even with a dominant white', () => {
  const source = new Img(60, 60);
  source.data.fill(shadow, 0, 20 * 60);
  source.data.fill(base, 20 * 60, 36 * 60);
  source.data.fill(white, 36 * 60);
  source.data.fill(pack(16, 16, 32), 0, 60);
  const render = (size: number, overrides: Partial<HarmonySpec> = {}) =>
    harmonize(source, { ...plate, ...overrides }, size, { hueShift: false }).image;
  const small = render(32);
  assert.equal(small.get(16, 6), shadow);
  assert.equal(small.get(16, 14), base);
  assert.equal(small.get(16, 23), base);
  assert.ok(!small.data.includes(white));
  assert.equal(render(32, { max_tones: { steel: 1 } }).get(16, 23), base);
  assert.equal(render(32, { metal: [] }).get(16, 23), white);
  assert.equal(render(64).get(32, 48), white);
  const pinned = { steel: { '2': ['#455168', '#f8fcff'] } };
  assert.equal(render(32, { ramps: pinned }).get(16, 23), white);
});

test('a small metal glint can keep its own tone, a broad white patch cannot', () => {
  const source = new Img(30, 30);
  source.data.fill(base);
  source.data.fill(pack(16, 16, 32), 0, 30);
  const helmet = { materials: { line: ['#101020'], helm: ['#aabdd2', '#f8fcff'] },
    line: 'line', metal: ['helm'] };
  const render = () => harmonize(source, helmet, 32, { hueShift: false }).image;
  for (let y = 8; y < 11; y++) source.data.fill(white, y * 30 + 8, y * 30 + 12);
  assert.equal(render().get(10, 10), white);
  source.data.fill(white, 6 * 30, 12 * 30);
  assert.equal(render().get(10, 10), base);
});

for (const size of [32, 48, 64]) {
  const original = size === 32 ? { ...spec, ramps: { steel: { '2': ['#495061', '#edebe6'] } } } : spec;
  test(`amber ${size}px matches the approved reference${size === 32 ? ' with original steel pinned' : ''}`, () => {
    const r = harmonize(master, original, size);
    const expected = png(`expected-${size}.png`);
    assert.equal(r.image.w, size);
    let diff = 0;
    for (let i = 0; i < expected.data.length; i++) {
      const a = r.image.data[i], b = expected.data[i];
      if (a !== b && ((a & 255) || (b & 255))) diff++;
    }
    assert.equal(diff, 0);
  });
}

test('default amber 32px changes only the near-white steel to the next lightest shade', () => {
  const expected = png('expected-32.png');
  const original = pack(237, 235, 230), replacement = pack(208, 209, 207);
  assert.ok(expected.data.includes(original));
  const actual = harmonize(master, spec, 32).image;
  for (let i = 0; i < expected.data.length; i++) {
    const p = expected.data[i];
    assert.equal(actual.data[i], p === original ? replacement : (p & 255) ? p : 0);
  }
});

test('small sizes use fewer colours and stay clean', () => {
  const r32 = harmonize(master, spec, 32), r64 = harmonize(master, spec, 64);
  assert.ok(r32.colours < r64.colours);
  assert.ok(r32.loneRate < 0.08 && r64.loneRate < 0.08);
});

test('refuses to upscale past the master', () => {
  assert.throws(() => harmonize(master, spec, 96), RangeError);
});

test('every master colour must belong to a material', () => {
  const partial: HarmonySpec = { ...spec, materials: { ...spec.materials } };
  delete partial.materials.eye;
  assert.throws(() => harmonize(master, partial, 64), /not in any material/);
});

test('auto materials cover every colour and protect the eye accent', () => {
  const auto = autoMaterials(master);
  const all = Object.values(auto.materials).flat();
  assert.equal(new Set(all).size, all.length);
  assert.ok(auto.protect?.length);
  assert.doesNotThrow(() => harmonize(master, auto, 64));
});
