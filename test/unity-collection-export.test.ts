import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { exportPixel } from '../src/node/studio/pixel-render.ts';
import * as worker from '../src/node/studio/production-worker.ts';
import { RenderPool } from '../src/node/studio/runner.ts';
import { serveStudio } from '../src/node/studio/server.ts';
import { buildKnightCourtyardSlicePackage, buildPlatformerVerticalSlicePackage, exportUnityPackage, type UnityPackageManifest } from '../src/node/studio/unity-export.ts';
import { agentPath } from '../src/studio/agent-contract.ts';
import { applyLibraryVersion } from '../src/studio/asset-library.ts';
import { getMap, registerTileset, saveMapStamp, setTileCollision } from '../src/studio/map-commands.ts';
import { celFor, composite, newAsset, wireParse } from '../src/studio/pixel/model.ts';
import { decodePng } from '../src/node/studio/png.ts';
import { productionRpgFixture, rpgIds, setupRpgProduction } from './fixtures/production-rpg.ts';
import { unzipTestStored } from './fixtures/image-assertions.ts';

const collectionId = 'release-pack', sceneId = 'village';
const origin = { source: '', author: '', license: 'cc0', note: '' } as const;
const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const filesOf = (r: ReturnType<typeof worker.productionRequest>) => unzipTestStored(Buffer.from(r.data));
const json = (files: Record<string, Buffer>, path: string) => JSON.parse(files[path].toString());

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'pxl-unity-collection-')), store = new PixelStore(root);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const base = productionRpgFixture(undefined, 1);
  base.assets[4].id = 'unrelated';
  const stampAtlas = { ...structuredClone(base.assets[3]), id: 'stamp-atlas', name: 'Atlas dấu' };
  base.assets.push(stampAtlas);
  registerTileset(base, stampAtlas.id, stampAtlas.frames[0].id, 16, 'Dấu', 'stamp-set');
  saveMapStamp(base, rpgIds.map, { id: 'mark', name: 'Dấu', tilesetId: 'stamp-set', w: 1, h: 1, tiles: [1] });
  let doc = store.load(store.create(base.name, 32, 32, 0, base).id);
  setupRpgProduction(doc);
  const save = (next = doc) => (doc = store.save(doc.id, doc.revision, next));
  const request = (operation: 'unity-package' | 'package', scene = false, draft = false) => ({
    mode: 'production' as const, root, projectId: doc.id, revision: doc.revision, operation, collectionId,
    ...(scene && { sceneId }), ...(draft && { draft }),
  });
  const run = (operation: 'unity-package' | 'package', scene = false, draft = false) =>
    worker.productionRequest(request(operation, scene, draft));
  const row = (id: string) => doc.studio!.production!.assets.find(a => a.assetId === id)!;
  const collection = () => doc.studio!.production!.collections[0];
  const scene = () => doc.studio!.production!.scenes[0];
  const ledgerPath = () => join(store.dir(doc.id), 'exports.json');
  save();
  return { root, store, get doc() { return doc; }, save, request, run, row, collection, scene, ledgerPath };
}

test('Unity collection paths, clips and frames survive rename and v2 through ledger claims', t => {
  const f = fixture(t);
  const first = f.run('unity-package', true), firstFiles = filesOf(first);
  assert.equal(first.filename, 'unity-goi-rpg.zip');
  const before: UnityPackageManifest = json(firstFiles, 'unity-package.json');
  assert.equal(before.props.find(p => p.id === 'khien-lang')?.sheet, 'props/khien-lang/sheet.png');
  assert.deepEqual(before.characters[0].clips[0].frames.map(frame => frame.name), ['lu-khach_0', 'lu-khach_1']);
  assert.equal(before.characters[0].tintSheet, undefined);
  assert.equal(before.source?.assets.length, 5);
  assert.equal(existsSync(f.ledgerPath()), false);
  writeFileSync(f.ledgerPath(), JSON.stringify({ version: 1, ...first.claims, records: [{
    ...first.record, id: 'first-export', time: '2026-12-16T00:00:00Z', filename: first.filename, sha256: sha(Buffer.from(first.data)),
  }] }));
  f.doc.assets[0].name = 'Tên mới';
  f.collection().name = 'Gói mới';
  f.save();
  const renamed = f.run('unity-package', true);
  assert.equal(renamed.filename, first.filename);
  assert.deepEqual(Object.keys(filesOf(renamed)), Object.keys(firstFiles));
  assert.deepEqual(json(filesOf(renamed), 'unity-package.json').characters[0].clips, before.characters[0].clips);
  const v2 = applyLibraryVersion(f.doc, { ...structuredClone(f.doc.assets[0]), id: 'hero-v2' }, { versionOf: rpgIds.hero });
  const v2Stamp = worker.productionCatalog(v2).assets['hero-v2'].stamp;
  v2.studio!.production!.assets.find(a => a.assetId === 'hero-v2')!.approved = v2Stamp;
  v2.studio!.production!.collections[0].assets[0] = 'hero-v2';
  const placement = v2.studio!.production!.scenes[0].placements.find(p => p.assetId === rpgIds.hero)!;
  Object.assign(placement, { assetId: 'hero-v2', stamp: v2Stamp });
  f.save(v2);
  const newer = filesOf(f.run('unity-package', true));
  assert.deepEqual(Object.keys(newer), Object.keys(firstFiles));
  assert.deepEqual(json(newer, 'unity-package.json').characters[0].clips, before.characters[0].clips);
});

test('Unity ZIP is deterministic across re-export and unrelated edits, with complete verified hashes', t => {
  const f = fixture(t), first = f.run('unity-package', true), files = filesOf(first);
  assert.deepEqual(f.run('unity-package', true).data, first.data);
  const edited = f.store.load(f.doc.id, true), other = edited.assets.find(a => a.id === 'unrelated')!;
  celFor(other, other.layers[0].id, other.frames[0].id, true)!.data![0] = 0xffffffff;
  f.save(edited);
  assert.deepEqual(f.run('unity-package', true).data, first.data);
  const manifest: UnityPackageManifest = json(files, 'unity-package.json');
  assert.deepEqual(Object.keys(manifest.fileHashes).sort(), Object.keys(files).filter(path => path !== 'unity-package.json').sort());
  for (const [path, expected] of Object.entries(manifest.fileHashes)) assert.equal(sha(files[path]), expected, path);
  const map = json(files, 'map.json');
  assert.equal(map.revision, undefined);
  assert.ok(map.tilesets.every((set: { revision?: number }) => set.revision === undefined));
  assert.equal(json(files, 'tilesets/stamp-set/tileset.json').revision, undefined);
  assert.deepEqual(f.run('unity-package', true).record?.inputs, first.record?.inputs);
});

test('both project packages report all drafts and scene changes, and draft ZIPs use current data', t => {
  const f = fixture(t);
  for (const id of [rpgIds.hero, rpgIds.potion, rpgIds.atlas, 'stamp-atlas']) f.row(id).approved = null;
  setTileCollision(f.doc, rpgIds.set, 1, 'one-way');
  f.save();
  const blocked = /(?=.*Lữ khách)(?=.*Bình thuốc)(?=.*Cỏ làng)(?=.*Atlas dấu)(?=.*Quảng trường)/s;
  assert.throws(() => worker.productionPackagePlan(f.doc, collectionId, sceneId), blocked);
  for (const operation of ['package', 'unity-package'] as const) {
    assert.throws(() => f.run(operation, true), blocked);
    const result = f.run(operation, true, true), files = filesOf(result);
    assert.equal(result.filename, operation === 'package' ? 'production-draft.zip' : 'unity-goi-rpg-draft.zip');
    const manifest = json(files, operation === 'package' ? 'production.json' : 'unity-package.json');
    assert.equal(manifest.draft, true);
    if (operation === 'unity-package') assert.equal(manifest.packageId, 'goi-rpg-draft');
    assert.equal(manifest.source.assets.find((a: { assetId: string }) => a.assetId === 'stamp-atlas').status, 'draft');
    assert.equal(result.record?.draft, true);
  }
});

test('Agent plan and start both reject an approved asset whose scene pin is stale', async t => {
  const f = fixture(t);
  f.scene().placements[0].stamp = { version: 1, sha256: '0'.repeat(64) };
  f.save();
  const app = await serveStudio(f.root, { port: 0 });
  t.after(() => app.close());
  const origin = new URL(app.url).origin;
  const errors = [];
  for (const operation of ['package.plan', 'package.start']) {
    const response = await fetch(new URL(agentPath, app.url), {
      method: 'POST', headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ version: 1, operation, projectId: f.doc.id,
        ...(operation === 'package.start' && { expectedRevision: f.doc.revision }), input: { collectionId, sceneId } }),
    });
    assert.equal(response.status, 409, await response.clone().text());
    errors.push((await response.json()).error);
  }
  assert.deepEqual(errors[0], errors[1]);
  assert.match(errors[0].message, /Khiên làng/);
  assert.equal(f.run('unity-package', true, true).filename, 'unity-goi-rpg-draft.zip');
});

test('Unity exports standalone tilesets, deduplicates map entries, and lists mixed PPU or unregistered tilesets', t => {
  const f = fixture(t);
  f.collection().assets.push(rpgIds.atlas, 'stamp-atlas');
  f.save();
  const withoutMap = filesOf(f.run('unity-package'));
  const withMap = filesOf(f.run('unity-package', true));
  assert.equal(withoutMap['map.json'], undefined);
  for (const id of [rpgIds.set, 'stamp-set']) {
    assert.deepEqual(withoutMap[`tilesets/${id}/image.png`], withMap[`tilesets/${id}/image.png`]);
    assert.deepEqual(withoutMap[`tilesets/${id}/tileset.json`], withMap[`tilesets/${id}/tileset.json`]);
  }
  f.row('stamp-atlas').ppu = 64;
  f.save();
  assert.throws(() => f.run('unity-package', true), /(?=.*Lữ khách.*32)(?=.*Atlas dấu.*64)/s);
  delete f.row('stamp-atlas').ppu;
  f.row(rpgIds.potion).kind = 'tileset';
  f.save();
  assert.throws(() => f.run('unity-package'), /Bình thuốc.*tileset/);
});

test('Unity prop defaults and placements match Studio pixels, with first spawn and remaining placements recorded', t => {
  const f = fixture(t);
  f.row(rpgIds.potion).exportId = 'brazier'; // Its 16px canvas does not match the built-in spec.
  f.scene().placements.push({ ...f.scene().placements[2], id: 'hero-two' });
  f.scene().placements.push({ ...f.scene().placements[0], id: 'atlas-pos', assetId: rpgIds.atlas, stamp: f.row(rpgIds.atlas).approved! });
  f.save();
  const output = json(filesOf(f.run('unity-package', true)), 'unity-package.json') as UnityPackageManifest;
  const prop = output.props.find(p => p.id === 'brazier')!;
  assert.deepEqual([prop.drawClass, prop.hasGlow, prop.destructible, prop.ySortSplit, prop.attributes], ['sorted', false, false, undefined, {}]);
  assert.deepEqual(prop.pivotPx, { x: 8, y: 16 });
  assert.deepEqual(prop.collisionRect, { x: 0, y: 0, w: 0, h: 0 });
  const previewRequest = { ...f.request('package'), operation: 'scene' as const, sceneId };
  const preview = wireParse(Buffer.from(worker.productionRequest(previewRequest).data).toString());
  const sprite = preview.sprites.find((s: { assetId: string }) => s.assetId === rpgIds.potion);
  const instance = output.instances.find(p => p.refId === 'brazier')!;
  assert.deepEqual([instance.x - prop.pivotPx.x, instance.y - prop.pivotPx.y], [sprite.x - sprite.pivot.x, sprite.y - sprite.pivot.y]);
  assert.deepEqual(output.spawnPx, { x: 92, y: 95 });
  assert.deepEqual(output.skippedPlacements?.map(p => p.placementId), ['hero-two', 'atlas-pos']);
  assert.ok(output.skippedPlacements?.every(p => p.reason.length));
});

test('Unity names invalid character and prop clips, and style references are informational only', t => {
  const f = fixture(t);
  f.row(rpgIds.hero).origin = origin;
  f.row(rpgIds.sword).approved = null;
  f.save();
  const files = filesOf(f.run('unity-package')), manifest = json(files, 'unity-package.json') as UnityPackageManifest;
  const source = manifest.source!.assets;
  assert.ok(!Object.keys(files).some(path => path.includes('khien-lang')));
  assert.ok(!source.some(a => a.assetId === rpgIds.sword));
  assert.equal(source.find(a => a.assetId === rpgIds.potion)?.origin.license, 'unknown');
  assert.equal(source.find(a => a.assetId === rpgIds.potion)?.publishable, false);
  assert.ok(source.find(a => a.assetId === rpgIds.potion)?.reasons.some(r => r.includes('chưa rõ')));
  const hero = source.find(a => a.assetId === rpgIds.hero)!;
  assert.equal(hero.publishable, false);
  assert.deepEqual(hero.dependencies, [{ assetId: rpgIds.sword, ...worker.productionCatalog(f.doc).assets[rpgIds.sword].stamp }]);
  assert.ok(hero.reasons.some(reason => reason.includes('Khiên làng')));
  f.doc.assets[0].tags[0].name = '../bad';
  f.save();
  assert.throws(() => f.run('unity-package', false, true), /(?=.*Lữ khách)(?=.*bad)/s);
  const prop = newAsset('Tên đạo cụ lỗi', 16, 16);
  prop.tags.push({ id: 'bad', name: '../bad', from: prop.frames[0].id, to: prop.frames[0].id, direction: 'forward', loop: false });
  assert.throws(() => exportUnityPackage({ props: [{ id: 'arbitrary', asset: prop }] }), /(?=.*Tên đạo cụ lỗi)(?=.*bad)/s);
});

test('Production atlas alone uses export IDs and both package records travel through the runner', async t => {
  const f = fixture(t);
  const direct = f.run('package', true), pack = filesOf(direct), manifest = json(pack, 'production.json');
  const atlas = json(unzipTestStored(pack[manifest.atlas]), 'image.json');
  assert.ok(atlas.frames['lu-khach_0']);
  assert.equal(manifest.assets.find((a: { id: string }) => a.id === rpgIds.hero).exportId, 'lu-khach');
  assert.equal(manifest.source.assets.find((a: { assetId: string }) => a.assetId === 'stamp-atlas').kind, 'tileset');
  const plain = filesOf(exportPixel({ document: f.store.load(f.doc.id, true), format: 'atlas', selected: [rpgIds.hero] }));
  assert.ok(json(plain, 'image.json').frames['Lữ khách_hero-mai_0']);
  const pool = new RenderPool();
  t.after(() => pool.close());
  for (const operation of ['package', 'unity-package'] as const) {
    const expected = f.run(operation, true), actual = await pool.start(f.request(operation, true)).promise;
    assert.ok(actual.record);
    assert.ok(actual.claims);
    assert.deepEqual(actual.record, expected.record);
    assert.deepEqual(actual.claims, expected.claims);
    assert.deepEqual(Buffer.from(actual.data), Buffer.from(expected.data));
    assert.deepEqual(actual.record.inputs, worker.buildExportInputs(f.doc, collectionId, sceneId, actual.record.kind, actual.claims));
  }
});

test('input hashes cover package assets, reference stamps, tilesets, map, scene, membership, IDs and Production profiles', t => {
  const f = fixture(t);
  f.row(rpgIds.hero).exportId = 'lu-khach';
  f.collection().exportId = 'goi-rpg';
  const inputs = (doc = f.doc, kind: 'unity' | 'production' = 'production', includeScene = true) =>
    worker.buildExportInputs(doc, collectionId, includeScene ? sceneId : undefined, kind);
  const compare = (edit: (doc: typeof f.doc) => void, expected: string[], kind: 'unity' | 'production' = 'production', includeScene = true) => {
    const doc = structuredClone(f.doc), before = inputs(doc, kind, includeScene);
    edit(doc);
    const old = new Map(before.map(i => [i.key, i.sha256])), now = new Map(inputs(doc, kind, includeScene).map(i => [i.key, i.sha256]));
    const changes = [...new Set([...old.keys(), ...now.keys()])].filter(key => old.get(key) !== now.get(key));
    for (const key of expected) assert.ok(changes.includes(key), `${key}: ${changes.join(', ')}`);
    if (!expected.length) assert.deepEqual(inputs(doc, kind, includeScene), before);
  };
  const production = (doc: typeof f.doc) => doc.studio!.production!;
  const assetRow = (doc: typeof f.doc) => production(doc).assets[0];
  const assetKey = `asset:${rpgIds.hero}`;
  compare(doc => { doc.assets[0].frames[0].duration++; }, [assetKey]);
  compare(doc => { doc.assets[0].layers[0].name += ' glow'; }, [assetKey]);
  compare(doc => { doc.assets[0].layers[0].visible = false; }, [assetKey]);
  compare(doc => { assetRow(doc).kind = 'animation'; }, [assetKey]);
  compare(doc => { assetRow(doc).ppu = 64; }, [assetKey]);
  compare(doc => { assetRow(doc).exportId = 'new-id'; }, [assetKey]);
  compare(doc => { doc.assets[1].frames[0].duration++; }, [`dependency:${rpgIds.sword}`], 'unity', false);
  compare(doc => { doc.studio!.tilesets!['stamp-set'].name += ' changed'; }, ['tileset:stamp-set']);
  compare(doc => { doc.studio!.tilesets![rpgIds.set].name += ' changed'; }, [`tileset:${rpgIds.set}`]);
  f.collection().assets.push(rpgIds.atlas);
  compare(doc => { doc.studio!.tilesets![rpgIds.set].name += ' standalone'; }, [`tileset:${rpgIds.set}`], 'unity', false);
  f.collection().assets.pop();
  compare(doc => { getMap(doc, rpgIds.map).name += ' changed'; }, [`map:${rpgIds.map}`]);
  compare(doc => {
    const ref = Object.values(getMap(doc, rpgIds.map).layers[0].chunks)[0];
    doc.studio!.resources![ref].blob = 'f'.repeat(64);
  }, [`map:${rpgIds.map}`]);
  compare(doc => { production(doc).scenes[0].placements[0].x++; }, [`scene:${sceneId}`]);
  compare(doc => { production(doc).collections[0].assets.pop(); }, [`collection:${collectionId}`]);
  compare(doc => { production(doc).collections[0].exportId = 'new-pack'; }, [`collection:${collectionId}`]);
  compare(doc => { production(doc).profiles[0].view = 'side'; }, ['profile:rpg-style']);
  compare(doc => { production(doc).assets[2].profileId = 'other-profile';
    production(doc).profiles.push({ ...production(doc).profiles[0], id: 'other-profile' }); }, ['profile:rpg-style', 'profile:other-profile']);
  compare(doc => { production(doc).profiles[0].view = 'side'; }, [], 'unity');
  for (const kind of ['production', 'unity'] as const) compare(doc => {
    production(doc).collections[0].name = 'Tên gói mới';
    doc.assets[0].name = 'Tên mới';
    assetRow(doc).approved = null;
    assetRow(doc).origin = origin;
    doc.assets.find(a => a.id === 'unrelated')!.frames[0].duration++;
  }, [], kind);
});

test('GET exposes Unity and both draft filenames, and damaged ledger data is preserved', async t => {
  const f = fixture(t);
  const app = await serveStudio(f.root, { port: 0 });
  t.after(() => app.close());
  const get = (operation: string, draft = false) => fetch(app.url + `api/pixel/projects/${f.doc.id}/production?` +
    new URLSearchParams({ operation, collectionId, revision: String(f.doc.revision), ...(draft && { draft: '1' }) }));
  for (const [operation, draft, filename] of [['unity-package', false, 'unity-goi-rpg.zip'],
    ['unity-package', true, 'unity-goi-rpg-draft.zip'], ['package', true, 'production-draft.zip']] as const) {
    const response = await get(operation, draft);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-disposition'), `attachment; filename="${filename}"`);
    await response.arrayBuffer();
  }
  for (const damaged of ['{broken', JSON.stringify({ version: 1, assetIds: [{ exportId: 'bad-draft', owners: ['one'] }], collectionIds: [], records: [] })]) {
    writeFileSync(f.ledgerPath(), damaged);
    assert.throws(() => f.run('unity-package'), /exports\.json/);
    assert.equal(readFileSync(f.ledgerPath(), 'utf8'), damaged);
  }
});

test('old sample packages retain their manifest keys', () => {
  const keys = ['characters', 'fileHashes', 'instances', 'map', 'packageFormat', 'ppu', 'props', 'spawnPx', 'structures', 'tileSize', 'version'];
  for (const sample of [buildKnightCourtyardSlicePackage({ knightEngine: '2d' }), buildPlatformerVerticalSlicePackage()]) {
    assert.deepEqual(Object.keys(sample.manifest).sort(), keys);
  }
});

test('T16D2: scene backdrop layers and night copies travel in the Unity package; old packages are unchanged', t => {
  const f = fixture(t);
  const plain = filesOf(f.run('unity-package', true));
  assert.equal(Object.keys(plain).some(path => path.includes('_night') || path.startsWith('backdrop/')), false);
  assert.equal(json(plain, 'unity-package.json').night, undefined);

  const scene = f.scene(), catalog = worker.productionCatalog(f.doc);
  scene.placements = scene.placements.filter(p => p.assetId !== rpgIds.potion);
  scene.backdrop = [{ assetId: rpgIds.potion, stamp: catalog.assets[rpgIds.potion].stamp, tagId: null, factor: 0.3, y: 10, drift: 2, only: 'night' }];
  scene.time = 'night';
  // Same pixels as the stored project (only IDs are random), so its colours make a complete palette.
  const colours = new Set<number>();
  for (const asset of productionRpgFixture(undefined, 1).assets) for (const frame of asset.frames) for (const p of composite(asset, frame.id).data) if (p & 255) colours.add(p);
  const dark = (c: number) => ((((c >>> 8) >>> 1) & 0x7f7f7f) * 256 + (c & 255)) >>> 0;
  f.doc.studio!.production!.profiles[0].nightPalette = [...colours].map(c => [c, dark(c)] as [number, number]);
  f.save();
  const files = filesOf(f.run('unity-package', true)), manifest = json(files, 'unity-package.json');
  assert.equal(manifest.night, true);
  assert.equal(manifest.time, 'night');
  assert.equal(manifest.props.some((p: { id: string }) => p.id === manifest.backdrop[0].id), false, 'a backdrop-only asset is no prop');
  const layer = manifest.backdrop[0];
  const potion = f.doc.assets.find(a => a.id === rpgIds.potion)!;
  assert.deepEqual({ ...layer, id: undefined }, { id: undefined, frames: [`backdrop/${layer.id}/0.png`], frameMs: [potion.frames[0].duration], w: potion.w, h: potion.h,
    factor: 0.3, y: 10, drift: 2, only: 'night' });
  const day = decodePng(files[layer.frames[0]]), night = decodePng(files[layer.frames[0].replace('.png', '_night.png')]);
  assert.deepEqual([...night.data], [...day.data].map(p => (p & 255) ? dark(p) : p));
  for (const prop of manifest.props) assert.ok(files[prop.sheet.replace('.png', '_night.png')], prop.sheet);
  for (const path of Object.keys(files).filter(p => /^tilesets\/.+\/(image|frames\/[^/]+)\.png$/.test(p))) assert.ok(files[path.replace('.png', '_night.png')], path);

  f.doc.studio!.production!.profiles[0].nightPalette!.pop();
  f.save();
  assert.throws(() => f.run('unity-package', true), /bảng màu đêm/);
});
