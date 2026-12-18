import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { canonicalJson } from '../src/studio/native-scene.ts';
import { test } from 'node:test';
import * as production from '../src/studio/production.ts';
import { removeAssetLibraryAndReferences } from '../src/studio/asset-library.ts';
import { buildExportInputs, productionCatalog, productionExportIds, productionPackagePlan } from '../src/node/studio/production-worker.ts';
import { productionRpgFixture, rpgIds, setupRpgProduction } from './fixtures/production-rpg.ts';

function fixture() {
  const doc = productionRpgFixture();
  setupRpgProduction(doc);
  const data = doc.studio!.production!, scene = data.scenes[0], catalog = productionCatalog(doc);
  const layer = (assetId: string): production.BackdropLayer =>
    ({ assetId, stamp: catalog.assets[assetId].stamp, tagId: null, factor: 0.45, y: 100 });
  return { doc, data, scene, catalog, layer };
}
const roundTrip = (doc: ReturnType<typeof fixture>['doc']) => production.validateProduction(structuredClone(doc.studio!.production), doc);

test('T16D: scenes and profiles without backdrop, time or night palette keep their exact shape', () => {
  const { doc } = fixture();
  const read = roundTrip(doc);
  assert.deepEqual(read, doc.studio!.production);
  assert.equal(Object.hasOwn(read.scenes[0], 'backdrop'), false);
  assert.equal(Object.hasOwn(read.scenes[0], 'time'), false);
  assert.equal(Object.hasOwn(read.profiles[0], 'nightPalette'), false);
});

test('T16D: backdrop layers, start time and night palette are validated and kept', () => {
  const { doc, scene, data, layer } = fixture();
  scene.backdrop = [
    { ...layer(rpgIds.sword), factor: 0 },
    { ...layer(rpgIds.potion), drift: -6, front: true, weather: 'rain', only: 'night' },
  ];
  scene.time = 'night';
  data.profiles[0].nightPalette = [[0x112233ff, 0x010203ff], [0x445566ff, 0x040506ff]];
  assert.deepEqual(roundTrip(doc), doc.studio!.production);

  const bad: [string, (d: production.Production) => void][] = [
    ['factor', d => { d.scenes[0].backdrop![0].factor = 1.5; }],
    ['only', d => { (d.scenes[0].backdrop![0] as { only: string }).only = 'dusk'; }],
    ['weather', d => { (d.scenes[0].backdrop![0] as { weather: string }).weather = 'snow'; }],
    ['extra key', d => { (d.scenes[0].backdrop![0] as unknown as Record<string, unknown>).speed = 2; }],
    ['time', d => { (d.scenes[0] as { time: string }).time = 'dawn'; }],
    ['missing asset', d => { d.scenes[0].backdrop![0].assetId = 'nope'; }],
    ['night pair', d => { d.profiles[0].nightPalette = [[0x112233ff, 0x1, 3]] as unknown as [number, number][]; }],
    ['duplicate night colour', d => { d.profiles[0].nightPalette = [[0x112233ff, 1], [0x112233ff, 2]]; }],
    ['too many layers', d => { d.scenes[0].backdrop = Array(production.productionLimits.backdropLayers + 1).fill(d.scenes[0].backdrop![0]); }],
  ];
  for (const [label, edit] of bad) {
    const copy = structuredClone(doc.studio!.production!);
    edit(copy);
    assert.throws(() => production.validateProduction(copy, doc), Error, label);
  }
});

test('T16D: a backdrop layer is a scene dependency for source checks and usage', () => {
  const { doc, scene, catalog, layer } = fixture();
  scene.placements = scene.placements.filter(p => p.assetId !== rpgIds.potion);
  assert.ok(!production.assetDependencies(doc, rpgIds.potion).usedBy.some(u => u.kind === 'scene'));
  scene.backdrop = [layer(rpgIds.potion)];
  assert.ok(production.assetDependencies(doc, rpgIds.potion).usedBy.some(u => u.kind === 'scene' && u.id === scene.id));
  assert.deepEqual(production.sceneSourceIssues(scene, catalog), []);
  scene.backdrop[0].stamp = { version: 99, sha256: 'b'.repeat(64) };
  const issues = production.sceneSourceIssues(scene, catalog);
  assert.equal(issues.length, 1);
  assert.deepEqual([issues[0].kind, (issues[0] as { placementId: string }).placementId], ['asset', 'backdrop:0']);
});

test('T16D: export selection and input hashes see backdrop, time and night palette; old inputs are unchanged', () => {
  const { doc, scene, data, layer } = fixture();
  const inputs = () => new Map(buildExportInputs(doc, 'release-pack', scene.id, 'production').map(i => [i.key, i.sha256]));
  const before = inputs();
  scene.placements = scene.placements.filter(p => p.assetId !== rpgIds.sword);
  const noSword = inputs();
  assert.notEqual(noSword.get('scene:village'), before.get('scene:village'));

  scene.backdrop = [layer(rpgIds.sword)];
  assert.ok(productionExportIds(doc, 'release-pack', scene.id, 'unity', { assetIds: [], collectionIds: [] }).assetIds[rpgIds.sword]);
  const withBackdrop = inputs();
  assert.notEqual(withBackdrop.get('scene:village'), noSword.get('scene:village'));
  scene.time = 'night';
  const withTime = inputs();
  assert.notEqual(withTime.get('scene:village'), withBackdrop.get('scene:village'));
  data.profiles[0].nightPalette = [[0x112233ff, 0x010203ff]];
  assert.notEqual(inputs().get('profile:rpg-style'), withTime.get('profile:rpg-style'));

  delete scene.backdrop; delete scene.time; delete data.profiles[0].nightPalette;
  assert.deepEqual(inputs(), noSword);
});

test('T16D: night colours come from one palette; transparency passes, a missing colour names itself', () => {
  const night = production.nightPixels(new Uint32Array([0x112233ff, 0, 0x11223300, 0x112233ff]), [[0x112233ff, 0x010203ff]], 'Đèn');
  assert.deepEqual([...night], [0x010203ff, 0, 0x11223300, 0x010203ff]);
  assert.throws(() => production.nightPixels(new Uint32Array([0x445566ff]), [[0x112233ff, 1]], 'Đèn / khung 1'),
    /Đèn \/ khung 1.*#445566ff/);
});

test('T16D: an asset used only as a backdrop is marked used and cannot be deleted', () => {
  const { doc, scene, layer } = fixture();
  scene.placements = scene.placements.filter(p => p.assetId !== rpgIds.potion);
  assert.equal(productionCatalog(doc).assets[rpgIds.potion].used, false);
  scene.backdrop = [layer(rpgIds.potion)];
  assert.equal(productionCatalog(doc).assets[rpgIds.potion].used, true);
  assert.throws(() => removeAssetLibraryAndReferences(doc, [rpgIds.potion]), /cảnh/);
});

test('T16D: without the new keys, scene and profile inputs use the exact pre-T16D formula (HEAD 1547069)', () => {
  // The fixture draws random IDs, so the old formula is recomputed on the same document instead of freezing a hash.
  // Profiles: absent keys never reach the stored object (first test), so their hashed value is unchanged.
  const { doc, scene } = fixture();
  const sha = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex');
  for (const kind of ['production', 'unity'] as const) {
    const inputs = new Map(buildExportInputs(doc, 'release-pack', 'village', kind).map(i => [i.key, i.sha256]));
    assert.equal(inputs.get('scene:village'), sha([scene.mapId, scene.placements]), kind);
    assert.equal([...inputs.keys()].some(key => key.startsWith('night:')), false, kind);
  }
});

test('T16D: a night palette is an input of Unity packages too', () => {
  const { doc, data } = fixture();
  data.profiles[0].nightPalette = [[0x112233ff, 0x010203ff]];
  const night = () => buildExportInputs(doc, 'release-pack', 'village', 'unity').find(i => i.key === 'night:rpg-style')?.sha256;
  const first = night();
  assert.ok(first);
  data.profiles[0].nightPalette = [[0x112233ff, 0x010204ff]];
  assert.notEqual(night(), first);
});

test('T16D: an unapproved or retagged backdrop blocks a release package; a draft package accepts it', () => {
  for (const kind of ['production', 'unity'] as const) {
    const { doc, scene, layer } = fixture();
    scene.backdrop = [{ ...layer(rpgIds.potion), stamp: { version: 99, sha256: 'c'.repeat(64) } }];
    assert.throws(() => productionPackagePlan(doc, 'release-pack', scene.id, { kind }), /chưa duyệt|đã đổi/, kind);
    assert.doesNotThrow(() => productionPackagePlan(doc, 'release-pack', scene.id, { kind, draft: true }), kind);
    scene.backdrop = [{ ...layer(rpgIds.hero), tagId: 'gone-tag' }];
    assert.throws(() => productionPackagePlan(doc, 'release-pack', scene.id, { kind }), /Thẻ animation/, kind);
  }
});

test('T16D: a backdrop-only asset that was never approved blocks release; drafts accept it and a missing tag', () => {
  for (const kind of ['production', 'unity'] as const) {
    const { doc, data, scene, layer } = fixture();
    scene.placements = scene.placements.filter(p => p.assetId !== rpgIds.sword);
    data.assets.find(a => a.assetId === rpgIds.sword)!.approved = null;
    data.profiles[0].direction.references = [];
    // Nothing else pulls the sword in, so only the backdrop can make the release fail.
    assert.doesNotThrow(() => productionPackagePlan(doc, 'release-pack', scene.id, { kind }), kind);
    scene.backdrop = [layer(rpgIds.sword)];
    assert.throws(() => productionPackagePlan(doc, 'release-pack', scene.id, { kind }), /chưa duyệt|đã đổi/, kind);
    assert.doesNotThrow(() => productionPackagePlan(doc, 'release-pack', scene.id, { kind, draft: true }), kind);
    scene.backdrop = [{ ...layer(rpgIds.hero), tagId: 'gone-tag' }];
    assert.doesNotThrow(() => productionPackagePlan(doc, 'release-pack', scene.id, { kind, draft: true }), kind);
  }
});

test('T16D: moving an asset between profiles changes the Unity night input', () => {
  const { doc, data } = fixture();
  data.profiles[0].nightPalette = [[0x112233ff, 0x010203ff]];
  const night = () => buildExportInputs(doc, 'release-pack', 'village', 'unity').find(i => i.key === 'night:rpg-style')?.sha256;
  const before = night();
  data.collections[0].assets = data.collections[0].assets.filter(id => id !== rpgIds.potion);
  data.scenes[0].placements = data.scenes[0].placements.filter(p => p.assetId !== rpgIds.potion);
  assert.notEqual(night(), before);
});
