import assert from 'node:assert/strict';
import { applyLibraryVersion } from '../src/studio/asset-library.ts';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { StudioAgentApi } from '../src/node/studio/agent-api.ts';
import * as ledger from '../src/node/studio/export-ledger.ts';
import { pixelApi } from '../src/node/studio/pixel-api.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { productionRequest } from '../src/node/studio/production-worker.ts';
import type { ExportResult } from '../src/node/studio/render-result.ts';
import { RenderPool, type WorkerRequest } from '../src/node/studio/runner.ts';
import { StudioError } from '../src/node/studio/store.ts';
import { agentPath } from '../src/studio/agent-contract.ts';
import { getMap } from '../src/studio/map-commands.ts';
import { withExportIds, type ExportRecord } from '../src/studio/production.ts';
import { unzipTestStored } from './fixtures/image-assertions.ts';
import { productionRpgFixture, rpgIds, setupRpgProduction } from './fixtures/production-rpg.ts';

const sha = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
const now = new Date('2026-12-16T05:00:00Z');
const collectionId = 'release-pack';

function folder(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'pxl-ledger-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function result(exportId = 'lamp', owners = ['one']): ExportResult {
  const data = Buffer.from('zip'), sha256 = sha(data);
  return { data, mime: 'application/zip', filename: 'production.zip',
    record: { kind: 'production', draft: false, collectionId, collectionName: 'RPG', collectionExportId: 'rpg', sceneId: null,
      assets: [{ assetId: owners[0], name: 'Đèn', exportId, version: 1, sha256 }],
      inputs: [{ key: 'asset:one', label: 'Asset đèn', sha256 }] },
    claims: { assetIds: [{ exportId, owners }], collectionIds: [{ exportId: 'rpg', owners: [collectionId] }] } };
}

test('recordExport merges overlapping owners transitively, retains disjoint historical claims and keeps 50 records', t => {
  const dir = folder(t);
  const save = (id: string, owners: string[], offset: number) => {
    const value = result(id, owners);
    value.observedClaims = ledger.readExportLedger(dir);
    ledger.recordExport(dir, value, sha(value.data), new Date(now.getTime() + offset));
  };
  save('lamp', ['legacy'], 0);
  save('lamp', ['a', 'b'], 1);
  save('lamp', ['c', 'd'], 2);
  save('other', ['z'], 3);
  save('lamp', ['b', 'c'], 4);
  const merged = ledger.readExportLedger(dir);
  assert.deepEqual(merged.assetIds.map(a => a.exportId), ['lamp', 'other', 'lamp']);
  assert.deepEqual([...merged.assetIds[0].owners].sort(), ['a', 'b', 'c', 'd']);
  assert.deepEqual(merged.assetIds[2].owners, ['legacy']);
  assert.equal(merged.collectionIds.length, 1);
  for (let i = 0; i < 51; i++) save(`lamp-${i}`, ['a'], i + 5);
  const latest = ledger.readExportLedger(dir);
  assert.equal(latest.records.length, 50);
  assert.equal(latest.records[0].assets[0].exportId, 'lamp-50');
  assert.equal(latest.records.at(-1)!.assets[0].exportId, 'lamp-1');
  assert.equal(latest.assetIds.length, 54);
  assert.ok(latest.assetIds.some(a => a.exportId === 'lamp' && a.owners.includes('legacy')));
});

test('recordExport refuses a damaged ledger without altering it', t => {
  const dir = folder(t), path = join(dir, 'exports.json'), out = result();
  const damaged = '{ "version": 1, broken';
  writeFileSync(path, damaged);
  assert.throws(() => ledger.recordExport(dir, out, sha(out.data), now), /exports\.json/);
  assert.equal(readFileSync(path, 'utf8'), damaged);
});

class DirectRender extends RenderPool {
  beforeReturn?: (out: ExportResult) => void | Promise<void>;
  override start(request: WorkerRequest) {
    assert.equal(request.mode, 'production');
    const promise = Promise.resolve().then(async () => {
      const out = productionRequest(request as Extract<WorkerRequest, { mode: 'production' }>);
      await this.beforeReturn?.(out);
      return out;
    });
    return { promise, cancel() {} };
  }
}

for (const collision of ['asset', 'collection'] as const) {
  test(`concurrent exports cannot claim the same ${collision} ID, and retry uses a free ID`, async t => {
    const f = await fixture(t), prod = f.doc.studio!.production!;
    prod.collections[0].assets = [rpgIds.hero];
    prod.collections[0].name = 'Gói';
    prod.collections.push({ id: 'second-pack', name: collision === 'collection' ? 'Gói' : 'Gói khác',
      assets: [rpgIds.potion], profileId: null });
    if (collision === 'asset') f.doc.assets[0].name = f.doc.assets[2].name = 'Đèn';
    f.save();
    let arrivals = 0, release!: () => void;
    const bothRendered = new Promise<void>(resolve => { release = resolve; });
    f.pool.beforeReturn = () => { if (++arrivals === 2) release(); return bothRendered; };
    const ids = [collectionId, 'second-pack'];
    const responses = await Promise.all(ids.map(id => f.get('unity-package', { collectionId: id })));
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
    const loser = responses.findIndex(r => r.status === 409);
    assert.equal(responses[loser].headers.get('content-disposition'), null);
    assert.match((await responses[loser].json()).error, /xuất lại/i);
    assert.equal((await f.history()).records.length, 1);
    f.pool.beforeReturn = undefined;
    assert.equal((await f.get('unity-package', { collectionId: ids[loser] })).status, 200);
    const { records } = await f.history();
    assert.deepEqual(records.map(r => collision === 'asset' ? r.assets[0].exportId : r.collectionExportId),
      collision === 'asset' ? ['den-2', 'den'] : ['goi-2', 'goi']);
  });
}

test('concurrent first exports of two versions end up with one ID for the group', async t => {
  const f = await fixture(t), hero = f.doc.assets.find(a => a.id === rpgIds.hero)!;
  const next = applyLibraryVersion(f.doc, { ...structuredClone(hero), id: 'hero-v2', name: 'Tên khác hẳn' }, { versionOf: hero.id });
  Object.assign(f.doc, next);
  const prod = f.doc.studio!.production!;
  prod.collections[0].assets = [hero.id];
  prod.collections.push({ id: 'second-pack', name: 'Gói khác', assets: ['hero-v2'], profileId: null });
  f.save();
  let arrivals = 0, release!: () => void;
  const bothRendered = new Promise<void>(resolve => { release = resolve; });
  f.pool.beforeReturn = () => { if (++arrivals === 2) release(); return bothRendered; };
  const ids = [collectionId, 'second-pack'], run = (id: string) => f.get('unity-package', { collectionId: id, draft: '1' });
  const responses = await Promise.all(ids.map(run));
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
  f.pool.beforeReturn = undefined;
  assert.equal((await run(ids[responses.findIndex(r => r.status === 409)])).status, 200);
  const { records } = await f.history();
  assert.equal(records[0].assets[0].exportId, records[1].assets[0].exportId);
  assert.notEqual(records[0].assets[0].assetId, records[1].assets[0].assetId);
});

test('a hand-typed ID can reuse a claim whose owners were already gone at render time', async t => {
  const f = await fixture(t), stable = result('lamp', ['deleted-asset']);
  ledger.recordExport(f.store.dir(f.doc.id), stable, sha(stable.data), now);
  f.doc.studio!.production!.assets[0].exportId = 'lamp';
  f.save();
  assert.equal((await f.get('unity-package', { collectionId })).status, 200);
  const claims = ledger.readExportLedger(f.store.dir(f.doc.id)).assetIds.filter(claim => claim.exportId === 'lamp');
  assert.deepEqual(claims.map(claim => claim.owners), [[rpgIds.hero], ['deleted-asset']]);
});

test('Agent package.plan includes the scene map atlas among the reported assets', async t => {
  const f = await fixture(t);
  const plan = await f.post('package.plan', { collectionId, sceneId: 'village' });
  assert.deepEqual([...plan.assetIds].sort(), [rpgIds.hero, rpgIds.potion, rpgIds.sword, rpgIds.atlas].sort());
});

test('swapping asset profiles makes Unity history stale even with the same references overall', async t => {
  const f = await fixture(t), prod = f.doc.studio!.production!;
  const other = f.doc.assets[4];
  prod.profiles.push({ ...prod.profiles[0], id: 'other-style', name: 'Phong cách khác',
    direction: { ...prod.profiles[0].direction, references: [{ assetId: other.id, frameId: other.frames[0].id }] } });
  prod.assets[0].profileId = prod.profiles[0].id;
  prod.assets[2].profileId = prod.profiles[1].id;
  f.save();
  const first = await f.get('unity-package', { collectionId });
  assert.equal(first.status, 200);
  await first.arrayBuffer();
  assert.equal((await f.history()).records[0].stale, false);
  const [hero, , potion] = f.doc.studio!.production!.assets;
  [hero.profileId, potion.profileId] = [potion.profileId, hero.profileId];
  f.save();
  const [record] = (await f.history()).records;
  assert.equal(record.stale, true);
  assert.deepEqual(record.reasons.sort(), ['Asset binh-thuoc đã đổi.', 'Asset lu-khach đã đổi.']);
});

async function fixture(t: TestContext) {
  const root = folder(t), store = new PixelStore(root), raw = productionRpgFixture(undefined, 1);
  let doc = store.load(store.create(raw.name, 32, 32, 0, raw).id);
  const save = (label?: string) => (doc = store.save(doc.id, doc.revision, doc, label));
  setupRpgProduction(doc);
  save();
  const pool = new DirectRender(), events: unknown[] = [];
  const api = pixelApi(root, pool, event => events.push(event));
  const agent = new StudioAgentApi(store, pool, api.agentSaved);
  let origin = '';
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url!, origin);
      if (url.pathname === agentPath) { await agent.handle(req, res, origin); return; }
      await api.route(req, res, url, async () => { throw Error('Unexpected request body'); });
    } catch (error) {
      res.writeHead(error instanceof StudioError ? error.status : 500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: (error as Error).message }));
    }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  origin = `http://127.0.0.1:${address.port}`;
  t.after(async () => { await api.close(); await new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve())); });
  const get = (operation: string, fields: Record<string, string> = {}) => fetch(`${origin}/api/pixel/projects/${doc.id}/production?` +
    new URLSearchParams({ operation, revision: String(doc.revision), ...fields }), { headers: { connection: 'close' } }); // see export-names.test.ts
  const post = async (operation: string, input: unknown) => {
    const response = await fetch(origin + agentPath, { method: 'POST', headers: { connection: 'close', origin, 'content-type': 'application/json' },
      body: JSON.stringify({ version: 1, operation, projectId: doc.id, input,
        ...(operation === 'package.start' && { expectedRevision: doc.revision }) }) });
    assert.equal(response.status, 200, await response.clone().text());
    return (await response.json()).data;
  };
  const packageJob = async () => {
    let { job } = await post('package.start', { collectionId, sceneId: null });
    for (let i = 0; job.state === 'running' && i < 50; i++) {
      await new Promise(resolve => setTimeout(resolve, 10));
      job = (await post('jobs.status', { jobId: job.id })).job;
    }
    return job;
  };
  type Entry = ExportRecord & { stale: boolean; reasons: string[] };
  const history = async (): Promise<{ records: Entry[] }> => {
    const response = await get('exports');
    assert.equal(response.status, 200, await response.clone().text());
    return response.json();
  };
  return { store, pool, events, get doc() { return doc; }, set doc(value) { doc = value; }, save, get, post, packageJob, history };
}

test('HTTP and Agent jobs record before delivering bytes, keep claims in backup and copy, and leave undo and revision alone', async t => {
  const f = await fixture(t), revision = f.doc.revision, snapshots = f.store.history(f.doc.id);
  const get = await f.get('unity-package', { collectionId });
  assert.equal(get.status, 200);
  const data = new Uint8Array(await get.arrayBuffer());
  assert.equal((await f.history()).records[0].sha256, sha(data));
  const job = await f.packageJob();
  assert.equal(job.state, 'ready', JSON.stringify(job));
  const output = await f.post('jobs.result', { jobId: job.id });
  const records = (await f.history()).records;
  assert.equal(records.length, 2);
  assert.equal(records[0].sha256, sha(Buffer.from(output.result.content, 'base64')));
  assert.deepEqual(records.map(r => r.kind), ['production', 'unity']);
  assert.ok(records.every(r => !r.stale));
  assert.equal(f.store.load(f.doc.id).revision, revision);
  assert.deepEqual(f.store.history(f.doc.id), snapshots);
  const ledgerFile = f.store.backupFiles(f.doc.id).find(file => file.path === 'exports.json');
  assert.ok(ledgerFile);
  const copy = f.store.copy('Bản sao', f.doc, f.doc.id);
  assert.deepEqual(readFileSync(join(f.store.dir(copy.id), 'exports.json')), ledgerFile.data);
  assert.deepEqual(f.events, []);
});

test('a failed ledger write or changed revision prevents the HTTP download', async t => {
  const f = await fixture(t), path = join(f.store.dir(f.doc.id), 'exports.json');
  f.pool.beforeReturn = () => { f.store.save(f.doc.id, f.doc.revision, f.doc); };
  assert.equal((await f.get('unity-package', { collectionId })).status, 409);
  assert.equal(existsSync(path), false);
  f.doc = f.store.load(f.doc.id);
  f.pool.beforeReturn = () => { writeFileSync(path, 'corrupt'); };
  const response = await f.get('unity-package', { collectionId });
  assert.equal(response.status, 409);
  assert.equal(response.headers.get('content-disposition'), null);
  assert.match((await response.json()).error, /exports\.json/);
  assert.equal(readFileSync(path, 'utf8'), 'corrupt');
});

test('Agent jobs report a ledger write failure and keep the ZIP unavailable', async t => {
  const f = await fixture(t);
  f.pool.beforeReturn = out => { out.record!.inputs = []; };
  const job = await f.packageJob();
  assert.equal(job.state, 'failed');
  assert.equal(job.result, null);
  assert.match(job.diagnostics[0].message, /Không ghi được exports\.json/);
  assert.deepEqual((await f.history()).records, []);
});

test('staleness details report changed, added and removed inputs and isolate missing scenes', async t => {
  const f = await fixture(t);
  for (const [operation, fields] of [['package', { collectionId, sceneId: 'village' }], ['unity-package', { collectionId }]] as const) {
    const response = await f.get(operation, fields);
    assert.equal(response.status, 200);
    await response.arrayBuffer();
  }
  const prod = f.doc.studio!.production!;
  f.doc.assets[0].layers[0].name += ' mới';
  f.doc.assets[1].frames[0].duration++;
  getMap(f.doc, rpgIds.map).name = 'Bản đồ mới';
  f.doc.studio!.tilesets![rpgIds.set].name = 'Tileset mới';
  prod.scenes[0].placements[0].x++;
  prod.scenes[0].placements = prod.scenes[0].placements.filter(p => p.assetId !== rpgIds.potion);
  prod.profiles[0].view = 'ngang';
  prod.collections[0].assets = [rpgIds.hero, f.doc.assets[4].id];
  f.save();
  const updated = (await f.history()).records;
  assert.ok(updated.every(r => r.stale));
  for (const part of [/lu-khach/, /Ảnh tham chiếu/, /Tileset/, /Bản đồ/, /Cảnh/, /Collection/, /Style Profile/, /thêm/i, /bỏ/i]) {
    assert.match(updated.find(r => r.kind === 'production')!.reasons.join('\n'), part);
  }
  f.doc.studio!.production!.scenes = [];
  f.save();
  const [unity, missing] = (await f.history()).records;
  assert.ok(unity.reasons.some(reason => reason.includes('lu-khach')));
  assert.deepEqual(missing.reasons, ['Cảnh không tồn tại.']);
  f.doc.studio!.production!.collections = [];
  f.save();
  assert.ok((await f.history()).records.every(row => row.reasons.some(reason => /collection/i.test(reason))));
});

test('undo Gán mã xuất and rename keep claimed Unity IDs, and unrelated metadata does not mark a record stale', async t => {
  const f = await fixture(t);
  const fields = { collectionId, kind: 'unity' };
  const idsResponse = await f.get('export-ids', fields);
  assert.equal(idsResponse.status, 200);
  const ids = await idsResponse.json();
  assert.equal(ids.assetIds[rpgIds.hero], 'lu-khach');
  assert.equal(ids.assetIds[rpgIds.sword], undefined);
  const productionIds = await (await f.get('export-ids', { collectionId })).json();
  assert.equal(productionIds.assetIds[rpgIds.sword], 'khien-lang');
  f.doc.studio!.production = withExportIds(f.doc, new Map(Object.entries<string>(ids.assetIds)), collectionId, ids.collectionExportId);
  f.save('Gán mã xuất');
  const before = await f.get('unity-package', { collectionId });
  assert.equal(before.status, 200);
  const files = unzipTestStored(Buffer.from(await before.arrayBuffer()));
  const undo = f.store.history(f.doc.id)[0];
  assert.equal(undo.label, 'Gán mã xuất');
  f.doc = f.store.restore(f.doc.id, f.doc.revision, undo.id);
  assert.equal(f.doc.studio!.production!.assets[0].exportId, undefined);
  f.doc.assets[0].name = 'Đổi tên';
  f.doc.assets[4].frames[0].duration++;
  f.doc.studio!.production!.collections[0].name = 'Gói đổi tên';
  f.doc.studio!.production!.assets[0].approved = null;
  f.doc.studio!.production!.assets[0].origin = { source: 'Nhà', author: '', license: 'cc0', note: '' };
  f.save();
  assert.deepEqual((await f.history()).records[0].reasons, []);
  const afterIds = await f.get('export-ids', fields);
  assert.deepEqual(await afterIds.json(), ids);
  const after = await f.get('unity-package', { collectionId, draft: '1' });
  assert.equal(after.status, 200);
  assert.equal(after.headers.get('content-disposition'), 'attachment; filename="unity-goi-rpg-draft.zip"');
  assert.deepEqual(Object.keys(unzipTestStored(Buffer.from(await after.arrayBuffer()))), Object.keys(files));
});
