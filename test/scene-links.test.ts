// T17A2: a door of one scene leads to a placement of another, and may need an item.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { emptyExportLedger } from '../src/node/studio/export-ledger.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import * as worker from '../src/node/studio/production-worker.ts';
import { serveStudio } from '../src/node/studio/server.ts';
import { agentPath } from '../src/studio/agent-contract.ts';
import { removeAssetLibraryAndReferences } from '../src/studio/asset-library.ts';
import * as production from '../src/studio/production.ts';
import { unzipTestStored } from './fixtures/image-assertions.ts';
import { productionRpgFixture, rpgAgentToken, rpgIds, setupRpgProduction } from './fixtures/production-rpg.ts';

/** Two scenes on one map: the shield stands in for a door in each. The potion opens the first. */
function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'pxl-links-')), store = new PixelStore(root);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const raw = productionRpgFixture();
  let doc = store.load(store.create(raw.name, 32, 32, 0, raw).id);
  setupRpgProduction(doc);
  const data = doc.studio!.production!, [village] = data.scenes, stamp = worker.productionCatalog(doc).assets[rpgIds.sword].stamp;
  const door = (id: string, x: number): production.ScenePlacement => ({ id, assetId: rpgIds.sword, stamp, tagId: null, x, y: 80 });
  village.placements = [...village.placements.filter(p => p.assetId === rpgIds.hero), door('gate', 150)];
  data.scenes.push({ ...structuredClone(village), id: 'shore', name: 'Bờ kia', placements: [door('way-in', 20)] });
  data.assets.find(a => a.assetId === rpgIds.potion)!.kind = 'item';
  // The key is in no scene and no longer in the collection: only the door brings it.
  data.collections.forEach(c => { c.assets = c.assets.filter(id => id !== rpgIds.potion); });
  const save = () => (doc = store.load(store.save(doc.id, doc.revision, doc).id, true));
  save();
  const request = (operation: 'unity-package' | 'package') => unzipTestStored(Buffer.from(worker.productionRequest({ mode: 'production', operation, root, projectId: doc.id, revision: doc.revision, collectionId: 'release-pack', sceneId: 'village', draft: true }).data));
  return { root, store, save, request, unity: () => JSON.parse(request('unity-package')['unity-package.json'].toString('utf8')), get doc() { return doc; }, get data() { return doc.studio!.production!; },
    get gate() { return doc.studio!.production!.scenes[0].placements.find(p => p.id === 'gate')!; } };
}
const link = { sceneId: 'shore', placementId: 'way-in', itemId: rpgIds.potion };

test('T17A2: a link is kept exactly, leaves no key when absent, and is refused when it leads nowhere', t => {
  const f = fixture(t);
  assert.equal(Object.hasOwn(production.validateProduction(structuredClone(f.data), f.doc).scenes[0].placements.at(-1)!, 'link'), false);
  f.gate.link = link; f.save();
  assert.deepEqual(production.validateProduction(structuredClone(f.data), f.doc), f.data);
  assert.deepEqual(f.gate.link, link);
  const bad: [string, (d: production.Production) => void][] = [
    ['scene', d => { d.scenes[0].placements.at(-1)!.link!.sceneId = 'gone'; }], ['placement', d => { d.scenes[0].placements.at(-1)!.link!.placementId = 'gone'; }],
    ['the same scene', d => { const [scene] = d.scenes, gate = scene.placements.at(-1)!; scene.placements.push({ ...structuredClone(gate), id: 'other' }); gate.link = { sceneId: 'village', placementId: 'other' }; }],
    ['a character as the way out', d => { d.scenes[1].placements.push({ ...structuredClone(d.scenes[0].placements[0]), id: 'hero' }); d.scenes[0].placements.at(-1)!.link = { sceneId: 'shore', placementId: 'hero' }; }],
    ['a character as the door', d => { d.scenes[0].placements[0].link = { sceneId: 'shore', placementId: 'way-in' }; }], ['a door turned into a character', d => { d.assets.find(a => a.assetId === rpgIds.sword)!.kind = 'character'; }], ['extra key', d => { Object.assign(d.scenes[0].placements.at(-1)!.link!, { x: 1 }); }],
    ['key that is no item', d => { d.scenes[0].placements.at(-1)!.link!.itemId = rpgIds.sword; }], ['missing key', d => { d.scenes[0].placements.at(-1)!.link!.itemId = 'gone'; }],
    ['key turned into a prop', d => { d.assets.find(a => a.assetId === rpgIds.potion)!.kind = 'prop'; }],
    ['target removed', d => { d.scenes[1].placements = []; }], ['target scene removed', d => { d.scenes.pop(); }],
    ['an actor', d => { Object.assign(d.scenes[0].placements.at(-1)!, { role: 'npc' }); }],
  ];
  for (const [label, edit] of bad) { const copy = structuredClone(f.data); edit(copy); assert.throws(() => production.validateProduction(copy, f.doc), Error, label); }
});

test('T17A2: the key of a door counts as used: it cannot be deleted and shows where it is used', t => {
  const f = fixture(t);
  assert.equal(worker.productionCatalog(f.doc).assets[rpgIds.potion].used, false);
  f.data.profiles.forEach(p => { p.direction.references = []; });
  assert.doesNotThrow(() => removeAssetLibraryAndReferences(structuredClone(f.doc), [rpgIds.potion]));
  f.gate.link = link;
  assert.equal(worker.productionCatalog(f.doc).assets[rpgIds.potion].used, true);
  assert.ok(production.assetDependencies(f.doc, rpgIds.potion).usedBy.some(u => u.kind === 'scene' && u.id === 'village'));
  assert.throws(() => removeAssetLibraryAndReferences(structuredClone(f.doc), [rpgIds.potion]), /đang được cảnh/);
});

test('T17A2: the Unity package names the map behind the door, the way out and the key, and brings the key', t => {
  const f = fixture(t), plain = f.unity();
  assert.equal(plain.props.some((p: { name: string }) => p.name === f.doc.assets.find(a => a.id === rpgIds.potion)!.name), false);
  assert.equal(plain.instances.some((i: object) => Object.hasOwn(i, 'link')), false);
  f.gate.link = link; f.save();
  const manifest = f.unity(), key = manifest.source.assets.find((a: { assetId: string }) => a.assetId === rpgIds.potion).exportId;
  assert.ok(manifest.props.some((p: { id: string }) => p.id === key));
  assert.deepEqual(manifest.instances.find((i: { id: string }) => i.id === 'gate').link, { map: rpgIds.map, to: 'way-in', item: key });
  f.gate.link = { sceneId: 'shore', placementId: 'way-in' }; f.save();
  assert.deepEqual(f.unity().instances.find((i: { id: string }) => i.id === 'gate').link, { map: rpgIds.map, to: 'way-in' });
  const scene = JSON.parse(f.request('package')['production.json'].toString('utf8')).scene;
  assert.deepEqual(scene.placements.find((p: { id: string }) => p.id === 'gate').link, { sceneId: 'shore', placementId: 'way-in' });
});

test('T17A2: changing a door, or the map behind it, makes an earlier package stale; a scene without doors keeps its inputs', t => {
  const f = fixture(t), inputs = () => new Map(worker.buildExportInputs(f.doc, 'release-pack', 'village', 'unity', emptyExportLedger()).map(i => [i.key, i.sha256]));
  const bare = inputs(); assert.equal(bare.has('links:village'), false);
  f.gate.link = { ...link }; const first = inputs();
  assert.notEqual(first.get('scene:village'), bare.get('scene:village'));
  f.data.scenes[1].mapId = 'other-map'; const moved = inputs(); f.data.scenes[1].mapId = rpgIds.map;
  assert.equal(moved.get('scene:village'), first.get('scene:village')); assert.notEqual(moved.get('links:village'), first.get('links:village'));
  delete f.gate.link.itemId; assert.notEqual(inputs().get('scene:village'), first.get('scene:village'));
  delete f.gate.link; assert.deepEqual(inputs(), bare);
  // The same through the export history the owner sees.
  f.gate.link = { ...link }; f.save();
  const { record } = worker.productionRequest({ mode: 'production', operation: 'unity-package', root: f.root, projectId: f.doc.id, revision: f.doc.revision, collectionId: 'release-pack', sceneId: 'village', draft: true });
  const history = () => worker.productionExportHistory(f.doc, { ...emptyExportLedger(), records: [{ ...record!, id: 'r', time: '', filename: '', sha256: '' }] }).records[0];
  assert.deepEqual([history().stale, history().reasons], [false, []]);
  delete f.gate.link.itemId; assert.equal(history().stale, true);
});

test('T17A2: an agent sets, keeps and removes a link, and cannot cut the way out of another door', async t => {
  const f = fixture(t), app = await serveStudio(f.root, { port: 0, agentWriteToken: rpgAgentToken }); t.after(() => app.close());
  let revision = f.doc.revision;
  const place = async (input: object) => {
    const origin = new URL(app.url).origin, r = await fetch(origin + agentPath, { method: 'POST', headers: { connection: 'close', origin, 'content-type': 'application/json', authorization: `Bearer ${rpgAgentToken}` },
      body: JSON.stringify({ version: 1, operation: 'scene.place', projectId: f.doc.id, input: { sceneId: 'village', placementId: 'gate', assetId: rpgIds.sword, tagId: null, x: 150, y: 80, ...input }, expectedRevision: revision }) });
    const body = await r.json(); if (!body.error) revision = body.revision; return body;
  };
  const gate = () => f.store.load(f.doc.id).studio!.production!.scenes[0].placements.find(p => p.id === 'gate')!;
  assert.equal((await place({ link })).error, undefined); assert.deepEqual(gate().link, link);
  assert.equal((await place({ x: 140 })).error, undefined); assert.deepEqual([gate().x, gate().link], [140, link]);
  assert.equal((await place({ link: { ...link, placementId: 'gone' } })).error.code, 'INVALID_REQUEST');
  assert.equal((await place({ sceneId: 'shore', placementId: 'way-in', link: { sceneId: 'village', placementId: 'gate' } })).error, undefined, 'and back again');
  assert.equal((await place({ sceneId: 'shore', placementId: null, x: 40 })).error, undefined, 'other scenes keep their doors while one gains a placement');
  assert.deepEqual(gate().link, link);
  assert.equal((await place({ link: null })).error, undefined); assert.equal(Object.hasOwn(gate(), 'link'), false);
});
