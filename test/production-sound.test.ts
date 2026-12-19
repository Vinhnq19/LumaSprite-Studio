// T16G2: sounds and the cue table, in the project, in Unity packages and for agents.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { emptyExportLedger } from '../src/node/studio/export-ledger.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import * as worker from '../src/node/studio/production-worker.ts';
import { serveStudio } from '../src/node/studio/server.ts';
import { agentPath } from '../src/studio/agent-contract.ts';
import { removeAssetLibraryAndReferences } from '../src/studio/asset-library.ts';
import { celFor, newAsset, wireParse, type PixelDocument } from '../src/studio/pixel/model.ts';
import { assetDependencies, validateProduction, type Production, type ProductionSound } from '../src/studio/production.ts';
import { eventsBetween, findCue, nextTake, readWav, soundRate, writeWav, type Cue } from '../src/studio/sound.ts';
import { unzipTestStored } from './fixtures/image-assertions.ts';
import { productionRpgFixture, rpgAgentToken, rpgIds, setupRpgProduction } from './fixtures/production-rpg.ts';

const sha = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
/** Different samples for every seed. */
const tone = (seed: number, length = 400) => writeWav(Int16Array.from({ length }, (_, i) => Math.round(Math.sin(i * seed / 9) * 4000)));
const edited = (wav: Uint8Array, edit: (view: DataView) => void) => { const copy = wav.slice(); edit(new DataView(copy.buffer)); return copy; };

test('T16G2: a WAV keeps its samples, loses other chunks, and anything but mono 16-bit 44.1 kHz is refused', () => {
  const samples = Int16Array.from([0, 1, -1, 32767, -32768, 12]), wav = writeWav(samples);
  assert.deepEqual(readWav(wav), samples);
  assert.equal(wav.length, 44 + 12);
  // An odd-sized tag chunk, with its pad byte, before the samples.
  const tagged = new Uint8Array(wav.length + 12);
  tagged.set(wav.subarray(0, 36)); tagged.set([...'LIST'].map(c => c.charCodeAt(0)), 36); tagged[40] = 3; tagged.set([1, 2, 3, 0], 44); tagged.set(wav.subarray(36), 48);
  assert.deepEqual(writeWav(readWav(tagged)), wav);
  assert.deepEqual(readWav(new Uint8Array([9, 9, ...wav]).subarray(2)), samples, 'đọc đúng khi tệp là một phần của vùng nhớ lớn hơn');
  const refused: [string, Uint8Array][] = [['stereo', edited(wav, v => v.setUint16(22, 2, true))], ['rate', edited(wav, v => v.setUint32(24, 48000, true))], ['bits', edited(wav, v => v.setUint16(34, 8, true))],
    ['float', edited(wav, v => v.setUint16(20, 3, true))], ['cut', wav.slice(0, -1)], ['not a wav', new Uint8Array(60)], ['empty', new Uint8Array()], ['no samples', writeWav(new Int16Array())],
    ['half a sample', edited(wav, v => v.setUint32(40, 11, true))], ['too long', writeWav(new Int16Array(soundRate * 30 + 1))]];
  for (const [label, bytes] of refused) assert.throws(() => readWav(bytes), Error, label);
  assert.equal(readWav(writeWav(new Int16Array(soundRate * 30))).length, soundRate * 30);
});

test('T16G2: the most exact cue wins, and a take never plays twice running', () => {
  const cue = (event: string, extra: Partial<Cue> = {}): Cue => ({ event, sounds: ['a'], gain: 1, pitch: 0, ...extra });
  const any = cue('step'), wood = cue('step', { surface: 'wood' }), toad = cue('step', { assetId: 'toad' }), both = cue('step', { assetId: 'toad', surface: 'wood' }), cues = [both, any, toad, wood];
  assert.equal(findCue(cues, 'step'), any); assert.equal(findCue(cues, 'step', 'grass'), any); assert.equal(findCue(cues, 'step', 'wood'), wood);
  assert.equal(findCue(cues, 'step', 'grass', 'toad'), toad); assert.equal(findCue(cues, 'step', 'wood', 'toad'), both); assert.equal(findCue(cues, 'step', 'wood', 'man'), wood);
  assert.equal(findCue(cues, 'hit'), undefined); assert.equal(findCue([wood], 'step'), undefined);
  for (const count of [2, 4]) for (let last = 0; last < count; last++) {
    const seen = new Set(Array.from({ length: 100 }, (_, i) => nextTake(count, last, i / 100)));
    assert.deepEqual([...seen].sort(), Array.from({ length: count }, (_, i) => i).filter(i => i !== last));
  }
  assert.equal(nextTake(1, 0, .9), 0); assert.equal(nextTake(4, -1, .99), 3); assert.equal(nextTake(4, 2, 1), 3);
});

test('T16G2: every event is raised once per pass, whatever the frame rate', () => {
  const steps = [{ ms: 80, events: ['step'] }, { ms: 100, events: [] }, { ms: 60, events: ['a', 'b'] }];
  assert.deepEqual(eventsBetween(steps, 0, 240, true), ['step', 'a', 'b']);
  assert.deepEqual(eventsBetween(steps, 0, 2400, false), ['step', 'a', 'b']);
  assert.deepEqual(eventsBetween(steps, 180, 181, true), ['a', 'b']); assert.deepEqual(eventsBetween(steps, 181, 240, true), []);
  assert.deepEqual(eventsBetween([], 0, 100, true), []); assert.deepEqual(eventsBetween([{ ms: 0, events: ['x'] }], 0, 100, true), []);
  const whole = eventsBetween(steps, 0, 7200, true);
  assert.equal(whole.length, 90);
  for (const step of [1000 / 144, 1000 / 30, 7, 333, 1999]) {
    const out: string[] = [];
    for (let t = 0; t < 7200; t += step) out.push(...eventsBetween(steps, t, Math.min(7200, t + step), true));
    assert.deepEqual(out, whole, `bước ${step} ms`);
  }
});

// ---- production

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'pxl-sound-')), store = new PixelStore(root);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const raw = productionRpgFixture(), effect = newAsset('Bụi', 6, 4), other = newAsset('Tia', 6, 4);
  for (const [a, ink] of [[effect, 0x486956ff], [other, 0xdc7263ff]] as const) celFor(a, a.layers[0].id, a.frames[0].id, true)!.data!.fill(ink);
  raw.assets.push(effect, other);
  let doc = store.load(store.create(raw.name, 32, 32, 0, raw).id);
  setupRpgProduction(doc);
  const data = () => doc.studio!.production!;
  for (const a of [effect, other]) Object.assign(data().assets.find(row => row.assetId === a.id)!, { kind: 'vfx', exportId: a === effect ? 'dust' : 'flash' });
  const save = () => (doc = store.load(store.save(doc.id, doc.revision, doc).id, true));
  save();
  const sound = (id: string, seed: number, extra: Partial<ProductionSound> = {}): ProductionSound => {
    const stored = store.putSound(doc.id, tone(seed));
    return { id, name: `Tiếng ${id}`, ...stored, loop: false, approved: stored.sha256, origin: { source: 'mã', author: '', license: 'unknown', note: '' }, ...extra };
  };
  const unity = (draft = false) => {
    const zip = Buffer.from(worker.productionRequest({ mode: 'production', operation: 'unity-package', root, projectId: doc.id, revision: doc.revision, collectionId: 'release-pack', draft }).data), files = unzipTestStored(zip);
    return { zip, files, manifest: JSON.parse(files['unity-package.json'].toString('utf8')) };
  };
  const wire = () => {
    data().sounds = [sound('step-1', 3), sound('step-2', 4), sound('rain', 5, { loop: true })];
    data().cues = [{ event: 'step', surface: 'grass', effectId: effect.id, sounds: ['step-1', 'step-2'], gain: .8, pitch: .05 }, { event: 'step', assetId: rpgIds.sword, sounds: ['step-2'], gain: 1, pitch: 0 },
      { event: 'hit', assetId: rpgIds.hero, effectId: other.id, sounds: [], gain: 1, pitch: 0 }];
    data().collections[0].cues = true;
    save();
  };
  return { root, store, save, sound, unity, wire, effect: effect.id, other: other.id, get doc() { return doc; }, set doc(next) { doc = next; }, get data() { return data(); } };
}

test('T16G2: the table refuses lost sounds and effects, double rows and loops among takes', t => {
  const f = fixture(t); f.wire();
  const check = (edit: (data: Production) => void) => { const copy = structuredClone(f.data); edit(copy); return validateProduction(copy, f.doc); };
  assert.deepEqual(check(() => {}), f.data);
  const bad: [string, (data: Production) => void][] = [['sound gone', d => { d.sounds!.pop(); d.sounds!.pop(); }], ['effect gone', d => { d.cues![0].effectId = 'gone'; }], ['effect is not vfx', d => { d.cues![0].effectId = rpgIds.sword; }],
    ['effect stops being vfx', d => { d.assets.find(a => a.assetId === f.effect)!.kind = 'prop'; }], ['same row twice', d => { d.cues!.push({ ...d.cues![0], gain: .1 }); }], ['loop among takes', d => { d.cues![0].sounds.push('rain'); }],
    ['empty row', d => { d.cues![1].sounds = []; }], ['gain', d => { d.cues![0].gain = 1.1; }], ['pitch', d => { d.cues![0].pitch = .6; }], ['event', d => { d.cues![0].event = ' step'; }], ['no event', d => { d.cues![0].event = ''; }],
    ['unknown field', d => { Object.assign(d.cues![0], { extra: 1 }); }], ['sound ID', d => { d.sounds![0].id = 'Bước'; }], ['same sound ID', d => { d.sounds![1].id = 'step-1'; }], ['collection flag', d => { Object.assign(d.collections[0], { cues: false }); }]];
  for (const [label, edit] of bad) assert.throws(() => check(edit), Error, label);
  assert.equal(Object.hasOwn(validateProduction({ version: 1, assets: [], profiles: [], collections: [], scenes: [] }), 'sounds'), false, 'dự án cũ không thêm trường');
});

test('T16G2: deleting an asset keeps effects in use and takes the rows that belonged to it', t => {
  const f = fixture(t); f.wire();
  assert.throws(() => removeAssetLibraryAndReferences(f.doc, [f.effect]), /bảng nối/);
  assert.deepEqual(assetDependencies(f.doc, f.effect).usedBy.map(d => [d.kind, d.name]), [['cue', 'step']]);
  f.data.scenes = []; f.data.profiles[0].direction.references = [];
  assert.deepEqual(removeAssetLibraryAndReferences(f.doc, [rpgIds.sword]).studio!.production!.cues!.map(cue => cue.assetId), [undefined, rpgIds.hero]);
});

test('T16G2: sounds survive saving, copying, history and backup, and damage is reported', t => {
  const f = fixture(t), id = f.doc.id, empty = f.doc.revision; f.wire();
  const first = { ...f.data.sounds![0] }, file = (digest: string, project = id) => join(f.store.dir(project), '.pxl/resources', `${digest}.wav`);
  assert.deepEqual(f.store.sound(id, first.sha256), Buffer.from(tone(3)));
  assert.equal(f.store.putSound(id, tone(3)).sha256, first.sha256);

  const copy = f.store.copy('Bản sao', f.doc, id);
  assert.deepEqual(readFileSync(file(first.sha256, copy.id)), readFileSync(file(first.sha256)));

  const files = new Map(f.store.backupFiles(id).map(entry => [entry.path, entry.data]));
  const blobs: Record<string, string> = {}, resources: Record<string, string> = {};
  for (const [path, data] of files) {
    const cel = /^\.pxl\/cels\/([a-f0-9]{64})/.exec(path), resource = /^\.pxl\/resources\/([a-f0-9]{64})\.(rgba|mask|tile-index|wav)/.exec(path);
    if (cel) blobs[cel[1]] = data.toString('base64');
    if (resource) resources[`${resource[2]}:${resource[1]}`] = data.toString('base64');
  }
  const document = JSON.parse(files.get('pxl.project.json')!.toString()).document as PixelDocument, back = (edit = {}) => f.store.importBackup('Khôi phục', structuredClone(document), blobs, [], { ...resources, ...edit });
  assert.deepEqual(back().studio!.production!.sounds, f.data.sounds);
  assert.throws(() => back({ [`wav:${first.sha256}`]: undefined }), /thiếu tiếng|wav:/i);
  assert.throws(() => back({ [`wav:${first.sha256}`]: Buffer.from(tone(8)).toString('base64') }), /checksum/);

  // A wrong length or a file that is not there stops the save, not only the next load.
  f.data.sounds![0].samples++; assert.throws(() => f.save(), /Độ dài/); f.data.sounds![0].samples--;
  f.data.sounds![0].sha256 = 'a'.repeat(64); assert.throws(() => f.save(), /bị thiếu/); f.data.sounds![0].sha256 = first.sha256;

  // Old files go a day after nothing names them; history counts as a name.
  const lone = f.store.putSound(id, tone(11)), young = f.store.putSound(id, tone(12)), past = new Date(Date.now() - 2 * 86400000);
  utimesSync(file(lone.sha256), past, past); utimesSync(file(first.sha256), past, past);
  f.data.cues = []; f.data.sounds = f.data.sounds!.slice(1); f.save();
  assert.equal(existsSync(file(lone.sha256)), false); assert.ok(existsSync(file(young.sha256))); assert.ok(existsSync(file(first.sha256)));
  // The backup of now brings the sound only history names, and that revision can be restored from it.
  {
    const read = (path: RegExp) => Object.fromEntries(f.store.backupFiles(id).flatMap(({ path: name, data }) => { const m = path.exec(name); return m ? [[m.slice(1).reverse().join(':'), data.toString('base64')]] : []; }));
    const now = JSON.parse(f.store.backupFiles(id).find(e => e.path === 'pxl.project.json')!.data.toString()).document as PixelDocument;
    const history = f.store.backupFiles(id).filter(e => e.path.startsWith('.pxl/pixel-history/')).map(e => JSON.parse(e.data.toString()) as { document: PixelDocument; label: string; time: string });
    const cels = read(/^\.pxl\/cels\/([a-f0-9]{64})/), pool = { ...read(/^\.pxl\/resources\/([a-f0-9]{64})\.(rgba|mask|tile-index)/), ...read(/^\.pxl\/resources\/([a-f0-9]{64})\.(wav)/) };
    const twin = f.store.importBackup('Cả lịch sử', structuredClone(now), cels, structuredClone(history), pool), old = f.store.history(twin.id).find(entry => entry.revision === empty + 1)!;
    assert.equal(twin.studio!.production!.sounds!.some(s => s.sha256 === first.sha256), false);
    assert.equal(f.store.restore(twin.id, twin.revision, old.id).studio!.production!.sounds![0].sha256, first.sha256);
    assert.deepEqual(f.store.sound(twin.id, first.sha256), Buffer.from(tone(3)));
    const wrong = structuredClone(history); wrong.find(h => h.document.revision === empty + 1)!.document.studio!.production!.sounds![0].samples++;
    assert.throws(() => f.store.importBackup('Sai độ dài', structuredClone(now), cels, wrong, pool), /Độ dài/);
    assert.throws(() => f.store.importBackup('Thiếu tiếng cũ', structuredClone(now), cels, history, Object.fromEntries(Object.entries(pool).filter(([key]) => key !== `wav:${first.sha256}`))), /thiếu tiếng/);
  }
  const wired = f.store.history(id).find(entry => entry.revision === empty + 1)!, restored = f.store.restore(id, f.doc.revision, wired.id);
  assert.equal(restored.studio!.production!.sounds![0].sha256, first.sha256);

  const path = file(first.sha256), bytes = readFileSync(path); bytes[60] ^= 1; writeFileSync(path, bytes);
  assert.throws(() => f.store.load(id), /bị hỏng/);
  assert.throws(() => new PixelStore(f.root).sound(id, '../' + 'a'.repeat(61)), /Hash/);
});

test('T16G2: a Unity package carries the table only when its collection asks for it', t => {
  const f = fixture(t), plain = f.unity();
  assert.equal(Object.hasOwn(plain.manifest, 'sounds') || Object.hasOwn(plain.manifest, 'cues'), false);
  const inputs = () => worker.buildExportInputs(f.doc, 'release-pack', undefined, 'unity', emptyExportLedger()).map(i => `${i.key} ${i.sha256}`), before = inputs();
  f.wire();
  delete f.data.collections[0].cues; f.save();
  // Nothing in the ZIP tells the revision, so the whole file must be the same bytes.
  assert.ok(f.unity().zip.equals(plain.zip)); assert.deepEqual(inputs(), before);

  f.data.collections[0].cues = true; f.save();
  const { files, manifest } = f.unity();
  assert.deepEqual(Object.keys(files).filter(path => path.endsWith('.wav')).sort(), ['sounds/step-1.wav', 'sounds/step-2.wav'], 'chỉ tiếng được gọi');
  assert.deepEqual(manifest.sounds[0], { id: 'step-1', name: 'Tiếng step-1', loop: false, origin: { source: 'mã', author: '', license: 'unknown', note: '' }, file: 'sounds/step-1.wav', seconds: 400 / soundRate });
  for (const row of manifest.sounds) assert.equal(manifest.fileHashes[row.file], sha(files[row.file]));
  const ids = new Map<string, string>(manifest.source.assets.map((a: { assetId: string; exportId: string }) => [a.assetId, a.exportId]));
  // The sword is not in the package, so its row stays home; effects come along without being members.
  assert.deepEqual(manifest.cues, [{ event: 'step', surface: 'grass', effect: 'dust', sounds: ['step-1', 'step-2'], gain: .8, pitch: .05 }, { event: 'hit', asset: ids.get(rpgIds.hero), effect: 'flash', sounds: [], gain: 1, pitch: 0 }]);
  assert.ok(manifest.props.some((p: { id: string }) => p.id === 'dust'));
  assert.equal(JSON.parse(unzipTestStored(Buffer.from(worker.productionRequest({ mode: 'production', operation: 'package', root: f.root, projectId: f.doc.id, revision: f.doc.revision, collectionId: 'release-pack' }).data))['production.json'].toString()).assets.some((a: { id: string }) => a.id === f.effect), false);

  const start = inputs(), changed = (edit: () => void, back: () => void) => { edit(); const now = inputs().filter(line => !start.includes(line)).map(line => line.split(' ')[0]); back(); assert.deepEqual(inputs(), start); return now; };
  const [sound] = f.data.sounds!, [cue] = f.data.cues!;
  assert.deepEqual(changed(() => { cue.gain = .5; }, () => { cue.gain = .8; }), ['cues']);
  assert.deepEqual(changed(() => { sound.loop = true; }, () => { sound.loop = false; }), ['sound:step-1']);
  assert.deepEqual(changed(() => { f.data.sounds![2].name = 'Mưa to'; }, () => { f.data.sounds![2].name = 'Tiếng rain'; }), [], 'tiếng không được gọi không làm gói cũ');
});

test('T16G2: an unapproved or replaced sound, or an unapproved effect, only leaves in a draft', t => {
  const f = fixture(t); f.wire(); f.unity();
  const replaced = f.store.putSound(f.doc.id, tone(21)); Object.assign(f.data.sounds![0], replaced); f.save();
  assert.throws(() => f.unity(), /Tiếng chưa duyệt hoặc đã thay: “Tiếng step-1”/); assert.equal(f.unity(true).manifest.draft, true);
  f.data.sounds![0].approved = replaced.sha256; f.save(); f.unity();
  f.data.assets.find(a => a.assetId === f.effect)!.approved = null; f.save();
  assert.throws(() => f.unity(), /“Bụi”/);
});

test('T16G2: the browser stores and reads sounds; an agent sees and wires them but cannot approve', async t => {
  const f = fixture(t); f.wire(); f.data.sounds![0].approved = null; f.save();
  const app = await serveStudio(f.root, { port: 0, agentWriteToken: rpgAgentToken }); t.after(() => app.close());
  const base = new URL(app.url), api = `${base.origin}/api/pixel/projects/${f.doc.id}/sound`, headers = { origin: base.origin, 'content-type': 'application/json' };
  const post = (data: unknown) => fetch(api, { method: 'POST', headers, body: JSON.stringify({ data }) });
  const made = await post(Buffer.from(tone(30)).toString('base64')); assert.equal(made.status, 201);
  const stored = await made.json() as { sha256: string; samples: number }; assert.deepEqual(stored, { sha256: sha(tone(30)), samples: 400 });
  const got = await fetch(`${api}?sha256=${stored.sha256}`); assert.equal(got.headers.get('content-type'), 'audio/wav'); assert.deepEqual(Buffer.from(await got.arrayBuffer()), Buffer.from(tone(30)));
  for (const data of [Buffer.from('not a sound').toString('base64'), '', 7, 'a b']) assert.equal((await post(data)).status, 400, String(data));
  assert.equal((await fetch(`${api}?sha256=${'b'.repeat(64)}`)).status, 409); assert.equal((await fetch(`${api}?sha256=..%2F..`)).status, 400);

  let revision = f.doc.revision;
  const call = async (operation: string, input: object, write = true) => {
    const response = await fetch(base.origin + agentPath, { method: 'POST', headers: { ...headers, ...(write && { authorization: `Bearer ${rpgAgentToken}` }) },
      body: JSON.stringify({ version: 1, operation, projectId: f.doc.id, input, ...(operation.startsWith('cue.') && { expectedRevision: revision }) }) });
    const body = await response.json() as { data: any; revision: number }; if (response.ok) revision = body.revision;
    return { status: response.status, data: body.data };
  };
  const listed = await call('sounds.list', {}, false);
  assert.deepEqual(listed.data.sounds.map((s: { status: string }) => s.status), ['draft', 'approved', 'approved']); assert.equal(listed.data.cues.length, 3); assert.deepEqual(listed.data.collections, ['release-pack']);
  const row = { event: 'rain', sounds: ['rain'], gain: .5, pitch: 0 };
  assert.equal((await call('cue.set', row, false)).status, 403);
  assert.equal((await call('cue.set', row)).status, 200);
  assert.equal((await call('cue.set', { event: 'step', surface: 'grass', sounds: ['step-1'], gain: 1, pitch: 0 })).status, 200);
  for (const [input, status] of [[{ ...row, sounds: ['gone'] }, 400], [{ ...row, effectId: rpgIds.sword }, 400], [{ ...row, approved: true }, 400], [{ ...row, gain: 2 }, 400]] as const) assert.equal((await call('cue.set', input)).status, status, JSON.stringify(input));
  assert.equal((await call('cue.remove', { event: 'step', assetId: rpgIds.sword })).status, 200); assert.equal((await call('cue.remove', { event: 'step' })).status, 404);
  assert.equal((await call('cue.remove', { event: 'rain', surface: null })).status, 400, 'null không xóa dòng chung');
  const saved: PixelDocument = wireParse(await (await fetch(`${base.origin}/api/pixel/projects/${f.doc.id}`)).text()), data = saved.studio!.production!;
  assert.deepEqual(data.cues!.map(cue => [cue.event, cue.surface, cue.sounds]), [['step', 'grass', ['step-1']], ['hit', undefined, []], ['rain', undefined, ['rain']]]);
  assert.equal(data.sounds![0].approved, null); assert.equal(readdirSync(join(f.store.dir(f.doc.id), '.pxl/resources')).filter(n => n.endsWith('.wav')).length, 4);
});
