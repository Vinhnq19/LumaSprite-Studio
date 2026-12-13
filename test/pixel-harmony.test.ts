import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { decodePng } from '../src/node/studio/png.ts';
import { Img } from '../src/studio/raster.ts';
import { autoMaterials, harmonize, type HarmonySpec } from '../src/workbench/pixel-harmony.ts';

const FIX = new URL('./fixtures/pixel-harmony/', import.meta.url);
const png = (name: string) => {
  const { w, h, data } = decodePng(readFileSync(new URL(name, FIX)));
  return new Img(w, h, data);
};
const master = png('amber-master.png');
const spec: HarmonySpec = JSON.parse(readFileSync(new URL('amber.materials.json', FIX), 'utf8'));

for (const size of [32, 48, 64]) {
  test(`amber ${size}px matches the approved reference output`, () => {
    const r = harmonize(master, spec, size);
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
