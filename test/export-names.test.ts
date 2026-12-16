import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { readExportLedger, recordExport } from '../src/node/studio/export-ledger.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { productionRequest } from '../src/node/studio/production-worker.ts';
import type { ExportResult } from '../src/node/studio/render-result.ts';
import { serveStudio } from '../src/node/studio/server.ts';
import { exportUnityPackage, type UnityPackageManifest } from '../src/node/studio/unity-export.ts';
import { applyLibraryVersion } from '../src/studio/asset-library.ts';
import { celFor, deleteFrames, duplicateFrame, newAsset, newDocument, wireParse, type PixelDocument } from '../src/studio/pixel/model.ts';
import * as production from '../src/studio/production.ts';
import { decodeTestPng, unzipTestStored } from './fixtures/image-assertions.ts';

const sha = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
const zip = (r: ExportResult) => unzipTestStored(Buffer.from(r.data));
const manifest = (r: ExportResult): UnityPackageManifest => JSON.parse(zip(r)['unity-package.json'].toString());
const clip = (r: ExportResult) => manifest(r).characters[0].clips[0];
const record = (dir: string, r: ExportResult) => recordExport(dir, r, sha(r.data), new Date());

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'pxl-export-names-')), store = new PixelStore(root);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const base = newDocument('Gói mẫu'), hero = newAsset('Hero', 4, 4, 0x123456ff), prop = newAsset('Prop', 4, 4, 0xaabbccff);
  hero.id = 'hero'; prop.id = 'prop';
  for (const asset of [hero, prop]) {
    duplicateFrame(asset, asset.frames[0].id, 'copy');
    asset.frames[1].duration = 180;
    celFor(asset, asset.layers[0].id, asset.frames[1].id)!.data![0] = 0xffffffff;
    const [a, b] = asset.frames;
    asset.tags.push({ id: 'idle', name: 'idle', from: a.id, to: b.id, direction: 'forward', loop: true });
  }
  hero.metadata.events = [{ frame: 1, name: 'foot' }];
  base.assets = [hero, prop];
  const data = production.emptyProduction();
  data.assets = [{ assetId: hero.id, kind: 'character', profileId: null, approved: null }];
  data.collections = [{ id: 'pack', name: 'Gói mẫu', assets: [hero.id, prop.id], profileId: null }];
  base.studio = { version: 1, production: data };
  let doc = store.load(store.create(base.name, 4, 4, 0, base).id);
  const save = (next = doc, label?: string) => (doc = store.save(doc.id, doc.revision, next, label));
  const run = (operation: 'unity-package' | 'package' = 'unity-package', project = doc) => productionRequest({
    mode: 'production', root, projectId: project.id, revision: project.revision, operation, collectionId: 'pack', draft: true,
  });
  const dir = store.dir(doc.id);
  const emit = (operation?: 'unity-package' | 'package') => { const r = run(operation); record(dir, r); return r; };
  return { root, store, dir, get doc() { return doc; }, save, run, emit };
}

test('inserting, reordering, deleting and duplicating frames keeps stable sprite names and actual playback order', t => {
  const f = fixture(t), first = f.emit();
  assert.deepEqual(f.run().data, first.data);
  const [hero, prop] = f.doc.assets, [a, b] = hero.frames;
  const inserted = duplicateFrame(hero, a.id, 'blank');
  duplicateFrame(prop, prop.frames[0].id, 'linked');
  f.save();
  const insertedZip = f.emit();
  assert.deepEqual(clip(insertedZip).frames.map(x => [x.name, x.durationMs, x.events]), [
    ['hero_0', 100, undefined], ['hero_2', 100, undefined], ['hero_1', 180, ['foot']],
  ]);
  const image = decodeTestPng(zip(insertedZip)['characters/hero/sheet.png']);
  const pixel = (frame: ReturnType<typeof clip>['frames'][number]) => image.data[frame.y * image.w + frame.x];
  assert.deepEqual(clip(insertedZip).frames.map(pixel), [0x123456ff, 0, 0xffffffff]);
  assert.deepEqual(manifest(insertedZip).props[0].states[0].frames.map(x => x.name), ['prop_0', 'prop_2', 'prop_1']);
  const atlas = zip(f.run('package'))['assets/atlas.zip'];
  const atlasJson = JSON.parse(unzipTestStored(atlas)['image.json'].toString());
  assert.deepEqual(Object.keys(atlasJson.frames).filter(name => name.startsWith('hero_')).sort(), ['hero_0', 'hero_1', 'hero_2']);
  assert.deepEqual(atlasJson.meta.frameTags[0], { name: 'idle', from: 0, to: 2, direction: 'forward', loop: true });

  const changed = f.doc.assets[0];
  const middle = changed.frames.find(frame => frame.id === inserted)!;
  changed.frames = [b, middle, a];
  changed.metadata.events![0].frame = 0;
  f.save();
  assert.deepEqual(clip(f.emit()).frames.map(x => x.name), ['hero_1', 'hero_2', 'hero_0']);
  deleteFrames(f.doc.assets[0], [inserted]);
  f.save();
  assert.deepEqual(clip(f.emit()).frames.map(x => x.name), ['hero_1', 'hero_0']);
  duplicateFrame(f.doc.assets[0], b.id, 'linked');
  f.save();
  const duplicated = f.emit();
  assert.deepEqual(clip(duplicated).frames.map(x => [x.name, x.events]), [
    ['hero_1', ['foot']], ['hero_3', ['foot']], ['hero_0', undefined],
  ]);
  assert.equal(readExportLedger(f.dir).assetIds.find(c => c.exportId === 'hero')?.frames?.[inserted], 2);
});

test('renamed tags keep the exported name and live collisions take a suffix, while deleted tags free their names', t => {
  const f = fixture(t);
  f.emit();
  const hero = f.doc.assets[0], old = hero.tags[0];
  hero.tags = [{ ...old, id: 'new-tag' }, { ...old, name: 'moved' }];
  f.save();
  const names = (r: ExportResult) => manifest(r).characters[0].clips.map(c => [c.name, c.tag]);
  assert.deepEqual(names(f.emit()), [['idle-2', 'idle'], ['idle', 'moved']]);
  f.doc.assets[0].tags = [{ ...old, id: 'redrawn-tag' }];
  f.save();
  assert.deepEqual(names(f.emit()), [['idle', undefined]]);
  const ledger = readExportLedger(f.dir).assetIds.find(c => c.exportId === 'hero')!;
  assert.deepEqual(ledger.clips, { idle: 'idle', 'new-tag': 'idle-2', 'redrawn-tag': 'idle' });
  const direct = f.store.load(f.doc.id, true).assets[0];
  direct.tags[0].name = 'today';
  const legacy = exportUnityPackage({ characters: [{ id: 'hero', asset: direct }] }).manifest.characters[0].clips[0];
  assert.equal(legacy.name, 'today');
  assert.equal(Object.hasOwn(legacy, 'tag'), false);
});

test('cloned versions share known names, while redrawn versions start at frame zero and reuse the clip name', t => {
  const f = fixture(t);
  f.emit();
  const original = f.doc.assets[0];
  const cloned = { ...structuredClone(original), id: 'hero-v2' };
  duplicateFrame(cloned, cloned.frames[0].id, 'linked');
  const v2 = applyLibraryVersion(f.doc, cloned, { versionOf: original.id });
  v2.studio!.production!.collections[0].assets[0] = cloned.id;
  f.save(v2);
  assert.deepEqual(clip(f.emit()).frames.map(x => x.name), ['hero_0', 'hero_2', 'hero_1']);
  const redrawn = newAsset('Hero redrawn', 4, 4, 0x998877ff);
  redrawn.id = 'hero-v3';
  duplicateFrame(redrawn, redrawn.frames[0].id, 'linked');
  redrawn.tags = [{ ...original.tags[0], id: 'redrawn', from: redrawn.frames[0].id, to: redrawn.frames[1].id }];
  const v3 = applyLibraryVersion(f.doc, redrawn, { versionOf: cloned.id });
  v3.studio!.production!.collections[0].assets[0] = redrawn.id;
  f.save(v3);
  assert.deepEqual(clip(f.emit()).frames.map(x => x.name), ['hero_0', 'hero_1']);
  assert.equal(clip(f.run()).name, 'idle');
  const names = readExportLedger(f.dir).assetIds.find(c => c.exportId === 'hero')!;
  assert.equal(names.frames?.[original.frames[1].id], 1);
  assert.equal(names.frames?.[redrawn.frames[1].id], 1);
});

test('a legacy claim and reused historical numbers are handled without giving two live frames one number', t => {
  const f = fixture(t), hero = f.doc.assets[0], [a, b] = hero.frames;
  const legacy = { exportId: 'hero', owners: ['hero'] };
  writeFileSync(join(f.dir, 'exports.json'), JSON.stringify({ version: 1, assetIds: [legacy], collectionIds: [], records: [] }));
  assert.deepEqual(clip(f.emit()).frames.map(x => x.name), ['hero_0', 'hero_1']);
  const longName = 'a'.repeat(64);
  hero.tags = [{ ...hero.tags[0], id: 'other', name: longName }, hero.tags[0]];
  const resolved = production.resolveExportNames(hero, { ...legacy, frames: { [a.id]: 2, [b.id]: 2, gone: 7 }, clips: { idle: longName } });
  assert.deepEqual([...resolved.frames.values()], [2, 8]);
  assert.equal(resolved.clips.get('idle'), longName);
  assert.equal(resolved.clips.get('other'), 'a'.repeat(62) + '-2');
});

test('backup, restore and copy preserve frame assignments outside undo', async t => {
  const f = fixture(t);
  f.emit();
  const first = f.doc.assets[0].frames[0].id;
  duplicateFrame(f.doc.assets[0], first, 'blank');
  f.save(f.doc, 'Thêm frame');
  const beforeUndo = f.store.history(f.doc.id).find(row => row.label === 'Thêm frame')!;
  f.emit();
  const ledgerPath = join(f.dir, 'exports.json'), ledgerText = readFileSync(ledgerPath, 'utf8');
  const app = await serveStudio(f.root, { port: 0 });
  t.after(() => app.close());
  const backupUrl = new URL(`api/pixel/projects/${f.doc.id}/backup`, app.url);
  // Exports below keep this process busy for seconds. The server then drops a kept connection just as fetch reuses it.
  const close = { connection: 'close' };
  const backup = await fetch(backupUrl, { headers: close });
  assert.equal(backup.status, 200);
  const backups = new Map(Object.entries(unzipTestStored(Buffer.from(await backup.arrayBuffer()))));
  assert.equal(backups.get('exports.json')?.toString(), ledgerText);
  const document = JSON.parse(backups.get('pxl.project.json')!.toString()).document;
  const blobs = Object.fromEntries([...backups].flatMap(([path, bytes]) => {
    const cel = /^\.pxl\/cels\/([a-f0-9]{64})\.rgba\.z$/.exec(path);
    return cel ? [[cel[1], bytes.toString('base64')]] : [];
  }));
  const restore = await fetch(new URL('api/pixel/projects', app.url), { method: 'POST',
    headers: { ...close, origin: backupUrl.origin, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Khôi phục', backup: { document, blobs, exportLedger: ledgerText } }) });
  assert.equal(restore.status, 201, await restore.clone().text());
  const restored: PixelDocument = wireParse(await restore.text());
  const copied = f.store.copy('Bản sao', f.doc, f.doc.id);
  for (const d of [restored, copied]) {
    const dir = f.store.dir(d.id);
    assert.equal(readFileSync(join(dir, 'exports.json'), 'utf8'), ledgerText);
    duplicateFrame(d.assets[0], first, 'blank');
    const next = f.store.save(d.id, d.revision, d);
    assert.deepEqual(clip(f.run('unity-package', next)).frames.map(x => x.name), ['hero_0', 'hero_3', 'hero_2', 'hero_1']);
  }
  const oldBackup = f.store.importBackup('Bản lưu cũ', document, blobs);
  assert.equal(existsSync(join(f.store.dir(oldBackup.id), 'exports.json')), false);
  const undone = f.store.restore(f.doc.id, f.doc.revision, beforeUndo.id);
  assert.equal(readFileSync(ledgerPath, 'utf8'), ledgerText);
  assert.deepEqual(clip(f.run('unity-package', undone)).frames.map(x => x.name), ['hero_0', 'hero_1']);
  const unharmed = f.store.importBackup('Vẫn khôi phục', document, blobs, [], {}, '{broken');
  assert.equal(unharmed.assets.length, document.assets.length);
  assert.throws(() => f.run('unity-package', unharmed), /exports\.json/);
  writeFileSync(ledgerPath, '{broken');
  // Saving the project must still work; only a later export or restore complains.
  const rescued = f.store.copy('Cứu dữ liệu', f.store.load(f.doc.id), f.doc.id);
  assert.equal(readFileSync(join(f.store.dir(rescued.id), 'exports.json'), 'utf8'), '{broken');
  const damaged = await fetch(backupUrl, { headers: close });
  assert.equal(damaged.status, 200);
  assert.equal(unzipTestStored(Buffer.from(await damaged.arrayBuffer()))['exports.json'].toString(), '{broken');
});

test('replacing every frame of an exported asset never hands an old number to a new picture', () => {
  const asset = newAsset('Rương', 8, 8), old = asset.frames[0].id;
  const claim = { exportId: 'ruong', owners: [asset.id], frames: { [old]: 0, deleted: 4 } };
  asset.frames = [{ id: 'fresh', duration: 100 }];
  assert.deepEqual([...production.resolveExportNames(asset, claim).frames], [['fresh', 5]]);
  // A version that was never exported and shares no frame is a redraw: it takes over by position.
  assert.deepEqual([...production.resolveExportNames({ ...asset, id: 'version-2' }, claim).frames], [['fresh', 0]]);
});

test('a Unity package lists every frame, also those outside all tags', t => {
  const f = fixture(t), asset = f.doc.assets[0];
  const outside = duplicateFrame(asset, asset.frames.at(-1)!.id, 'blank');
  assert.ok(outside);
  f.save();
  const item = manifest(f.run()).characters[0], { clips } = item;
  assert.deepEqual(item.frames!.map(x => x.name), asset.frames.map((_, i) => `${item.id}_${i}`));
  assert.ok(clips.flatMap(c => c.frames).every(x => item.frames!.some(y => y.name === x.name && y.x === x.x && y.y === x.y)));
});

test('a new frame or tag claim from a stale worker gets 409 on an existing export ID', t => {
  const f = fixture(t);
  f.emit();
  for (const key of ['frames', 'clips'] as const) {
    const [a, b] = [f.run(), f.run()];
    const claim = (r: ExportResult) => r.claims!.assetIds.find(c => c.exportId === 'hero')!;
    if (key === 'frames') {
      claim(a).frames = { ...claim(a).frames, 'frame-worker-a': 8 };
      claim(b).frames = { ...claim(b).frames, 'frame-worker-b': 8 };
    } else {
      claim(a).clips = { ...claim(a).clips, 'clip-worker-a': 'blink' };
      claim(b).clips = { ...claim(b).clips, 'clip-worker-b': 'blink' };
    }
    record(f.dir, a);
    assert.throws(() => record(f.dir, b), { status: 409, message: /xuất lại/i });
  }
});

test('ledger validates frame numbers and clip names and only accepts maps on asset claims', t => {
  const { dir } = fixture(t), path = join(dir, 'exports.json');
  const claim = { exportId: 'hero', owners: ['hero'] };
  for (const bad of [{ assetIds: [{ ...claim, frames: { a: -1 } }] }, { assetIds: [{ ...claim, frames: { a: 1000001 } }] },
    { assetIds: [{ ...claim, frames: { a: 1.5 } }] }, { assetIds: [{ ...claim, clips: { a: 'LPT1' } }] },
    { assetIds: [{ ...claim, clips: { a: '../escape' } }] }, { collectionIds: [{ ...claim, frames: {} }] }]) {
    writeFileSync(path, JSON.stringify({ ...{ version: 1, assetIds: [], collectionIds: [], records: [] }, ...bad }));
    assert.throws(() => readExportLedger(dir), /exports\.json/);
  }
  writeFileSync(path, JSON.stringify({ version: 1, assetIds: [{ ...claim, frames: { a: 1000000 }, clips: { a: 'a'.repeat(64) } }],
    collectionIds: [], records: [] }));
  assert.equal(readExportLedger(dir).assetIds[0].frames?.a, 1_000_000);
});
