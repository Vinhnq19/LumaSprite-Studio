import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { productionCatalog } from '../src/node/studio/production-worker.ts';
import { applyLibraryVersion, getAssetLibraryInfo, removeAssetLibraryAndReferences } from '../src/studio/asset-library.ts';
import { createMap, registerTileset } from '../src/studio/map-commands.ts';
import { defaultStudioState, type NativeSceneRecord } from '../src/studio/native-scene.ts';
import { newAsset, newDocument } from '../src/studio/pixel/model.ts';
import * as production from '../src/studio/production.ts';
import { productionRpgFixture, rpgIds, setupRpgProduction } from './fixtures/production-rpg.ts';

const approval = { version: 1, sha256: 'a'.repeat(64) };
const origin: production.ProductionOrigin = { source: '', author: 'Tác giả', license: 'cc0', note: 'dòng 1\ndòng 2' };
const sprite = (id: string, name = id) => ({ ...newAsset(name, 4, 4), id });
const row = (assetId: string): production.ProductionAsset => ({ assetId, approved: approval, kind: 'item', profileId: null });
const pack = (id: string, name = id): production.AssetCollection => ({ id, name, assets: ['one'], profileId: null });
function fixture() {
  const doc = newDocument('Dữ liệu xuất');
  doc.assets = [sprite('one', 'Đèn đá'), sprite('two', 'Đèn đá')];
  const data = production.emptyProduction();
  data.assets = [row('one'), row('two')];
  data.collections = [pack('pack', 'Đèn đá')];
  doc.studio = { version: 1, production: data };
  return { doc, data };
}

test('old production data opens, saves, backs up and restores with optional keys absent', () => {
  const { doc, data } = fixture(), root = mkdtempSync(join(tmpdir(), 'pxl-export-data-'));
  const oldData = structuredClone(data);
  try {
    const store = new PixelStore(root), created = store.create(doc.name, 4, 4, 0, doc);
    const opened = store.load(created.id);
    assert.deepEqual(opened.studio?.production, oldData);
    const saved = store.save(opened.id, opened.revision, opened, 'Lưu lại');
    assert.deepEqual(saved.studio?.production, oldData);
    const blobs: Record<string, string> = {};
    let backup: typeof doc | undefined;
    for (const file of store.backupFiles(saved.id)) {
      const cel = /^\.pxl\/cels\/([a-f0-9]{64})\.rgba\.z$/.exec(file.path);
      if (cel) blobs[cel[1]] = file.data.toString('base64');
      if (file.path === 'pxl.project.json') backup = JSON.parse(file.data.toString()).document;
    }
    assert.ok(backup);
    assert.deepEqual(backup.studio?.production, oldData);
    assert.deepEqual(store.importBackup('Phục hồi', backup, blobs).studio?.production, oldData);
    const snapshot = store.history(saved.id)[0];
    assert.deepEqual(store.restore(saved.id, saved.revision, snapshot.id).studio?.production, oldData);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('optional export metadata is validated strictly and round-trips', () => {
  const { doc, data } = fixture();
  Object.assign(data.assets[0], { exportId: 'den_da', ppu: 512, origin });
  data.collections[0].exportId = 'den_da';
  assert.deepEqual(production.validateProduction(data, doc), data);
  for (const exportId of ['UPPER', 'con', 'lpt9', 'nul', '-start', 'a-draft', 'a'.repeat(41), 'a\n', '', null, undefined]) {
    assert.throws(() => production.validateProduction({ ...data, assets: [{ ...row('one'), exportId }] }, doc), /Mã xuất/);
    assert.throws(() => production.validateProduction({ ...data, collections: [{ ...pack('pack'), exportId }] }, doc), /Mã xuất/);
  }
  for (const ppu of [0, 1.5, 513, '32', null, undefined]) {
    assert.throws(() => production.validateProduction({ ...data, assets: [{ ...row('one'), ppu }] }, doc), /PPU/);
  }
  for (const patch of [{ author: 'a'.repeat(201) }, { source: 'a\n' }, { license: 'mit' },
    { note: 'a'.repeat(1001) }, { note: '\t' }, { surprise: true }]) {
    assert.throws(() => production.validateProduction({ ...data, assets: [{ ...row('one'), origin: { ...origin, ...patch } }] }, doc));
  }
  for (const invalidOrigin of [null, undefined, { ...origin, author: undefined }]) {
    assert.throws(() => production.validateProduction({ ...data, assets: [{ ...row('one'), origin: invalidOrigin }] }, doc));
  }
  for (const bad of [{ ...row('one'), surprise: true }, { ...row('one'), [Symbol()]: true },
    Object.defineProperty(row('one'), 'exportId', { get() { assert.fail('getter called'); } })]) {
    assert.throws(() => production.validateProduction({ ...data, assets: [bad] }, doc), /thuộc tính/);
  }
  assert.throws(() => production.validateProduction({ ...data, collections: [{ ...pack('pack'), surprise: true }] }, doc), /thuộc tính/);
});

test('export ID validation rejects shared IDs across groups, split IDs within a group and duplicate collection IDs', () => {
  const { doc, data } = fixture();
  data.assets[0].exportId = data.assets[1].exportId = 'den';
  assert.throws(() => production.validateProduction(data, doc), /den/);
  doc.studio!.library = { one: { groupId: 'one', kind: 'object', version: 1 }, two: { groupId: 'one', kind: 'object', version: 2 } };
  assert.deepEqual(production.validateProduction(data, doc), data);
  data.assets[1].exportId = 'other-id';
  assert.throws(() => production.validateProduction(data, doc), /other-id/);
  delete data.assets[1].exportId;
  data.collections = ['a', 'b'].map(id => ({ ...pack(id), exportId: 'pack-id' }));
  assert.throws(() => production.validateProduction(data, doc), /pack-id/);
});

test('a saved ID survives renames, and writing it populates every version without changing approvals', () => {
  const { doc, data } = fixture();
  const first = applyLibraryVersion(doc, sprite('one-v2', 'Đèn mới'), { versionOf: 'one' });
  const ids = production.resolveExportIds(first, ['one']);
  assert.deepEqual([...ids], [['one', 'den-da']]);
  const collectionId = production.resolveCollectionExportId(first, 'pack');
  assert.equal(collectionId, 'den-da');
  const updated = production.withExportIds(first, ids, 'pack', collectionId);
  assert.equal(data.assets[0].exportId, undefined);
  assert.equal(first.studio!.production!.assets.find(a => a.assetId === 'one-v2')?.exportId, undefined);
  assert.deepEqual(updated.assets.find(a => a.assetId === 'one'), { ...row('one'), exportId: 'den-da' });
  assert.deepEqual(updated.assets.find(a => a.assetId === 'one-v2'), { ...row('one-v2'), approved: null, exportId: 'den-da' });
  const renamed = { ...first, studio: { ...first.studio!, production: updated } };
  renamed.assets = renamed.assets.map(asset => ({ ...asset, name: 'Đổi tên' }));
  updated.collections[0].name = 'Gói mới';
  assert.equal(production.resolveExportIds(renamed, ['one-v2']).get('one-v2'), 'den-da');
  assert.equal(production.resolveCollectionExportId(renamed, 'pack'), 'den-da');
  assert.throws(() => production.resolveExportIds(first, ['one', 'one-v2']), /Đèn đá.*Đèn mới/);
  const deleted = removeAssetLibraryAndReferences(renamed, ['one']);
  deleted.assets = deleted.assets.filter(a => a.id !== 'one');
  assert.equal(production.resolveExportIds(deleted, ['one-v2']).get('one-v2'), 'den-da');
});

test('version creation inherits metadata, resets approval, and carries ledger-only claims after deleting v1', () => {
  const { doc, data } = fixture();
  data.profiles.push({ id: 'style', name: 'Style', direction: {}, view: '3/4', lockPalette: false, pixelScale: 1 });
  Object.assign(data.assets[0], { exportId: 'old', ppu: 64, origin, profileId: 'style' });
  const v2 = applyLibraryVersion(doc, sprite('v2'), { versionOf: 'one' });
  assert.deepEqual(v2.studio!.production!.assets.at(-1), { ...data.assets[0], assetId: 'v2', approved: null });
  delete v2.studio!.production!.assets.at(-1)!.exportId;
  const partial = removeAssetLibraryAndReferences(v2, ['one']);
  partial.assets = partial.assets.filter(a => a.id !== 'one');
  assert.equal(production.resolveExportIds(partial, ['v2']).get('v2'), 'old');
  const bare = { ...doc, studio: { ...doc.studio!, production: production.emptyProduction() } };
  const later = applyLibraryVersion(bare, sprite('later'), { versionOf: 'one' });
  assert.deepEqual(later.studio!.production!.assets, []);
  assert.equal(getAssetLibraryInfo(later, 'later').groupId, 'one');
  assert.deepEqual(production.withExportIds(later, new Map([['later', 'latest']])).assets,
    ['one', 'later'].map(assetId => ({ assetId, exportId: 'latest', kind: 'prop', profileId: null, approved: null })));
  const claims = [{ exportId: 'latest', owners: ['one'] }, { exportId: 'earlier', owners: ['one'] }];
  const deleted = removeAssetLibraryAndReferences(later, ['one']);
  deleted.assets = deleted.assets.filter(a => a.id !== 'one');
  assert.equal(production.resolveExportIds(deleted, ['later'], claims).get('later'), 'latest');
  assert.deepEqual(production.withExportIds(deleted, new Map([['later', 'latest']])).assets,
    [{ assetId: 'later', exportId: 'latest', kind: 'prop', profileId: null, approved: null }]);
});

test('all historical claims reserve generated slugs, while manual IDs may reuse deleted owners', () => {
  const { doc, data } = fixture();
  const claims = [{ exportId: 'old-current', owners: ['deleted'] }, { exportId: 'den-da', owners: ['deleted'] }];
  data.assets[1].exportId = 'den-da-2';
  assert.deepEqual([...production.resolveExportIds(doc, ['one', 'two'], claims)], [['one', 'den-da-3'], ['two', 'den-da-2']]);
  data.assets[0].exportId = 'den-da';
  assert.equal(production.resolveExportIds(doc, ['one'], claims).get('one'), 'den-da');
  const v2 = applyLibraryVersion(doc, sprite('two-v2', 'Đèn của nhóm khác'), { versionOf: 'two' });
  const deleted = removeAssetLibraryAndReferences(v2, ['two']);
  deleted.assets = deleted.assets.filter(a => a.id !== 'two');
  assert.throws(() => production.resolveExportIds(deleted, ['one'], [{ exportId: 'den-da', owners: ['two'] }]),
    /(?=.*den-da)(?=.*Đèn đá)(?=.*Đèn của nhóm khác)/);
  data.collections.push(pack('other', 'Đèn khác'));
  assert.equal(production.resolveCollectionExportId(doc, 'pack', claims), 'den-da-2');
  assert.equal(production.resolveCollectionExportId(doc, 'pack', [{ exportId: 'remembered', owners: ['pack'] }]), 'remembered');
  data.collections[0].exportId = 'den-da';
  assert.equal(production.resolveCollectionExportId(doc, 'pack', claims), 'den-da');
  assert.throws(() => production.resolveCollectionExportId(doc, 'pack', [{ exportId: 'den-da', owners: ['other'] }]),
    /(?=.*den-da)(?=.*Đèn đá)(?=.*Đèn khác)/);
});

test('generated slugs handle Vietnamese, empty and reserved names, draft suffixes and length limits', () => {
  const { doc } = fixture(), long = 'a'.repeat(45);
  doc.assets = ['Đèn & ĐÁ', '🎨', 'CON', 'LPT1', 'Hero draft', long, long].map((name, i) => sprite(`a${i}`, name));
  doc.studio!.production!.assets = [];
  const actual = production.resolveExportIds(doc, doc.assets.map(a => a.id));
  assert.deepEqual([...actual.values()], ['den-da', 'asset', 'con-2', 'lpt1-2', 'hero-draft-2', 'a'.repeat(40), `${'a'.repeat(38)}-2`]);
});

test('metadata edits leave approval stamps and catalog status intact', () => {
  const { doc, data } = fixture();
  const initial = productionCatalog(doc).assets.one.stamp;
  data.assets[0].approved = initial;
  assert.equal(productionCatalog(doc).assets.one.status, 'approved');
  Object.assign(data.assets[0], { exportId: 'chosen', ppu: 1, origin });
  doc.studio!.production = production.validateProduction(data, doc);
  assert.deepEqual(productionCatalog(doc).assets.one.stamp, initial);
  assert.equal(productionCatalog(doc).assets.one.status, 'approved');
});

test('publishable includes every reason from dependencies and handles cycles', () => {
  const { doc, data } = fixture();
  const profiles = ['one', 'two'].map((id, i): production.StyleProfile => ({
    id: `profile-${id}`, name: id, pixelScale: 1, view: '3/4', lockPalette: false,
    direction: { references: [{ assetId: doc.assets[1 - i].id, frameId: doc.assets[1 - i].frames[0].id }] },
  }));
  doc.assets[1].name = 'Ảnh mẫu';
  data.profiles = profiles;
  data.assets[0].profileId = profiles[0].id;
  data.assets[1].profileId = profiles[1].id;
  data.assets[0].origin = origin;
  const denied = production.publishable(doc, 'one', { one: 'approved', two: 'stale' });
  assert.equal(denied.publishable, false);
  assert.equal(denied.reasons.length, 2);
  assert.ok(denied.reasons.every(reason => reason.includes('Ảnh mẫu')));
  assert.ok(denied.reasons.some(reason => /chưa rõ/.test(reason)));
  for (const [license, reason] of [['private', /riêng tư/], ['other', /xác nhận/]] as const) {
    data.assets[1].origin = { ...origin, license };
    assert.match(production.publishable(doc, 'one', { one: 'approved', two: 'approved' }).reasons.join(' '), reason);
  }
  data.assets[1].origin = origin;
  assert.deepEqual(production.publishable(doc, 'one', { one: 'approved', two: 'approved' }), { publishable: true, reasons: [] });
});

test('assetDependencies finds inherited references, tileset layers and stamps, scenes, collections, profiles and native overrides', () => {
  const doc = productionRpgFixture();
  const extraAtlas = { ...structuredClone(doc.assets[3]), id: 'other-atlas' };
  doc.assets.push(extraAtlas);
  registerTileset(doc, extraAtlas.id, extraAtlas.frames[0].id, 16, 'Nền khác', 'other-set');
  createMap(doc, 'other-set', 'Map stamp', 2, 2, 'stamp-map');
  const stampOnly = doc.studio!.mapIndex!['stamp-map'];
  stampOnly.stamps = [{ id: 'stamp', name: 'Stamp', tilesetId: rpgIds.set, w: 1, h: 1, tiles: [1] }];
  setupRpgProduction(doc);
  const data = doc.studio!.production!;
  data.scenes.push({ ...data.scenes[0], id: 'stamp-scene', mapId: stampOnly.id, placements: [] });
  const studioState = defaultStudioState([]);
  studioState.actorOverrides.actor = { x: 0, y: 0, assetId: rpgIds.hero };
  studioState.propOverrides.prop = { x: 1, y: 0, assetId: rpgIds.sword };
  studioState.propOverrides.other = { x: 2, y: 0, assetId: rpgIds.sword };
  data.nativeScenes = [{ id: 'native', name: 'Cảnh Engine', studioState } as NativeSceneRecord];
  assert.deepEqual(production.assetDependencies(doc, rpgIds.hero, 'release-pack'), {
    uses: [{ kind: 'asset', id: rpgIds.sword, name: doc.assets[1].name }, { kind: 'profile', id: 'rpg-style', name: data.profiles[0].name }],
    usedBy: [{ kind: 'collection', id: 'release-pack', name: data.collections[0].name },
      { kind: 'nativeScene', id: 'native', name: 'Cảnh Engine' },
      { kind: 'scene', id: 'village', name: data.scenes[0].name }],
  });
  assert.deepEqual(production.assetDependencies(doc, rpgIds.hero).uses, []);
  assert.deepEqual(production.assetDependencies(doc, rpgIds.sword).usedBy.map(item => item.kind), ['nativeScene', 'profile', 'scene']);
  assert.deepEqual(production.assetDependencies(doc, rpgIds.atlas).usedBy.map(item => [item.kind, item.id]), [
    ['map', stampOnly.id], ['map', rpgIds.map], ['scene', 'stamp-scene'], ['scene', 'village'], ['tileset', rpgIds.set],
  ]);
});
