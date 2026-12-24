import { test, expect, type Page } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises'; // rmSync ignores maxRetries on Windows with Node 22 and 24
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { draftOf, handOver, propose, studioWithBridge, snapshotOf, type LayerRun, type StudioRun } from '../../scripts/agent-layer-run.ts';
import { readProjectSources } from '../../src/node/bridge/project-sources.ts';
import { mistfenProject } from '../../scripts/mistfen-terrain.ts';
import { celFor, duplicateFrame, newDocument } from '../../src/studio/pixel/model.ts';
import { buildRpgPropAsset } from '../../src/studio/rpg-props.ts';

let root: string, s: StudioRun;
test.beforeEach(async () => { root = mkdtempSync(join(tmpdir(), 'agent-layer-')); s = await studioWithBridge(root); });
test.afterEach(async () => { await s.app.close(); await rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });

function chest() {
  const doc = newDocument('Rương', 32, 32); doc.assets = [buildRpgPropAsset('treasure-chest', { name: 'Rương báu' })];
  return s.store.load(s.store.create(doc.name, 32, 32, 0, doc).id, true);
}
const asset = (id: string) => s.store.load(id, true).assets[0];
async function open(page: Page, project: string, layer: string) {
  await page.goto(s.app.url); await page.locator('#projects').selectOption(project);
  await expect(page.locator('#asset-info')).toContainText('32 × 32');
  await page.getByRole('button', { name: layer, exact: true }).first().click();
  await expect(page.locator('#layer-name')).toHaveValue(layer);
}

test('a layer goes to the work page, comes back edited, and one undo restores it', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  const doc = chest(), before = snapshotOf(doc.assets[0]);
  await open(page, doc.id, 'trim');
  await page.locator('#layer-agent').click();
  await expect(page.locator('#label')).toContainText('32×32'); await expect(page.locator('body')).toHaveClass(/still/);
  await expect(page.locator('[data-tool=joint]')).toBeHidden(); await expect(page.locator('#ap-structure')).toHaveCount(0); await expect(page.locator('#tile-view')).toBeHidden();
  await expect(page.locator('#state')).toContainText('Cầu nối');
  await page.locator('#return').click(); await expect(page.locator('#notice')).toContainText('chưa có thay đổi');

  // The owner's own stroke on the work page counts as part of the draft.
  await page.locator('#next').click(); await page.locator('[data-tool=pen]').click();
  const box = (await page.locator('#board').boundingBox())!;
  await page.locator('#board').click({ position: { x: box.width * 1.5 / 32, y: box.height * 1.5 / 32 } });
  await expect(page.locator('#state')).toContainText('r1');
  await page.locator('#return').click();
  await expect(page.locator('#agent-return-dialog')).toBeVisible(); await expect(page.locator('#agent-return-info')).toContainText('1 pixel sẽ đổi'); await expect(page.locator('#agent-return-conflict-row')).toBeHidden();
  await page.locator('#agent-return-apply').click(); await expect(page.locator('#agent-return-dialog')).toBeHidden();
  await expect.poll(() => snapshotOf(asset(doc.id)) !== before).toBeTruthy();
  const now = asset(doc.id), trim = now.layers.find(l => l.name === 'trim')!;
  expect(celFor(now, trim.id, now.frames[1].id)!.data![33]).not.toBe(0); expect(celFor(now, trim.id, now.frames[0].id)!.data![33]).toBe(0);
  await page.keyboard.press('Control+z'); await expect.poll(() => snapshotOf(asset(doc.id))).toBe(before);
  expect(errors).toEqual([]);
});

test('pixels changed after the handover are kept unless the owner says otherwise, and receiving twice does nothing', async ({ page }) => {
  let doc = chest(); const a = doc.assets[0], layer = a.layers.find(l => l.name === 'trim')!, gold = a.palette[8];
  const run: LayerRun = { projectId: doc.id, assetId: a.id, layerId: layer.id, frame: 2, instruction: 'x' }, h = await handOver(s, run);
  await propose(h, run, 'claude', [{ color: gold, points: [[1, 1], [2, 1], [3, 1]] }]);
  const cel = celFor(a, layer.id, a.frames[1].id, true)!; cel.data = cel.data!.slice(); cel.data[33] = 0xff00ffff; delete cel.blob;
  doc = s.store.save(doc.id, doc.revision, doc, 'Owner');
  const link = `${s.app.url}#${new URLSearchParams({ 'agent-draft': h.clipId, project: doc.id })}`;
  await page.goto(link); await expect(page.locator('#agent-return-conflicts')).toContainText('1 pixel bạn đã sửa');
  await expect(page.locator('#agent-return-info')).toContainText('2 pixel sẽ đổi. Giữ 1 pixel của bạn');
  await page.locator('#agent-return-take').check(); await expect(page.locator('#agent-return-info')).toContainText('3 pixel sẽ đổi');
  await page.locator('#agent-return-take').uncheck(); await page.locator('#agent-return-apply').click();
  await expect.poll(() => celFor(asset(doc.id), layer.id, a.frames[1].id)!.data!.slice(33, 36).join()).toBe([0xff00ffff, gold, gold].join());
  const revision = s.store.load(doc.id).revision;
  await page.goto('about:blank'); await page.goto(link);
  await expect(page.locator('#agent-return-info')).toContainText('0 pixel sẽ đổi'); await expect(page.locator('#agent-return-apply')).toBeDisabled();
  expect(s.store.load(doc.id).revision).toBe(revision);
  // The owner may still decide for the draft. After that there is nothing left to receive.
  await page.locator('#agent-return-take').check(); await page.locator('#agent-return-apply').click();
  await expect.poll(() => celFor(asset(doc.id), layer.id, a.frames[1].id)!.data![33]).toBe(gold);
  const last = s.store.load(doc.id).revision;
  await page.goto('about:blank'); await page.goto(link);
  await expect(page.locator('#notice')).toContainText('đã nằm trong layer'); await expect(page.locator('#agent-return-dialog')).toBeHidden(); expect(s.store.load(doc.id).revision).toBe(last);
});

test('tiles are handed over whole, with a repeat view; locked and oversized layers are refused with a reason', async ({ page }) => {
  let doc = mistfenProject(); doc = s.store.load(s.store.create(doc.name, 16, 16, 0, doc).id, true);
  const tiles = doc.assets[2], run: LayerRun = { projectId: doc.id, assetId: tiles.id, layerId: tiles.layers[0].id, crop: { x: 20, y: 83, w: 5, h: 4 }, frame: 1, instruction: 'x' };
  const h = await handOver(s, run); expect((await draftOf(s, run, h.clipId)).origin.crop).toEqual({ x: 16, y: 80, w: 16, h: 16 });
  await page.goto(h.url); await expect(page.locator('#label')).toContainText('16×16'); await expect(page.locator('#tile-view')).toBeVisible(); await expect(page.locator('#edges')).toContainText('trên 0');
  await page.goto(h.url.replace(/key=[^#]+/, 'key=sai')); await page.reload(); await expect(page.locator('body')).toContainText('đã hết hạn');
  tiles.layers[0].locked = true; doc = s.store.save(doc.id, doc.revision, doc, 'khóa');
  await expect(handOver(s, run)).rejects.toThrow(/đang khóa/);
  const big = newDocument('Lớn', 200, 40, 0x336699ff), saved = s.store.create(big.name, 200, 40, 0, big);
  await expect(handOver(s, { ...run, projectId: saved.id, assetId: saved.assets[0].id, layerId: saved.assets[0].layers[0].id, crop: undefined })).rejects.toThrow(/tối đa 128/);
});

test('a save from elsewhere while the dialog is open is compared again before anything is written', async ({ page }) => {
  let doc = chest(); const a = doc.assets[0], layer = a.layers.find(l => l.name === 'trim')!, gold = a.palette[8];
  const run: LayerRun = { projectId: doc.id, assetId: a.id, layerId: layer.id, frame: 2, instruction: 'x' }, h = await handOver(s, run);
  await propose(h, run, 'claude', [{ color: gold, points: [[1, 1], [2, 1]] }]);
  await page.goto(`${s.app.url}#${new URLSearchParams({ 'agent-draft': h.clipId, project: doc.id })}`);
  await expect(page.locator('#agent-return-info')).toContainText('2 pixel sẽ đổi');
  const cel = celFor(a, layer.id, a.frames[1].id, true)!; cel.data = cel.data!.slice(); cel.data[33] = 0xff00ffff; delete cel.blob;
  doc = s.store.save(doc.id, doc.revision, doc, 'Tab khác');
  await page.request.post(`${s.app.url}api/studio/workbench-event`, { headers: { origin: new URL(s.app.url).origin, 'content-type': 'application/json' }, data: { type: 'pixel-saved', projectId: doc.id, revision: doc.revision } });
  await expect(page.locator('#agent-return-info')).toContainText('đã so lại'); await expect(page.locator('#agent-return-info')).toContainText('1 pixel sẽ đổi. Giữ 1 pixel của bạn');
  await page.locator('#agent-return-apply').click();
  await expect.poll(() => celFor(asset(doc.id), layer.id, a.frames[1].id)!.data!.slice(33, 35).join()).toBe([0xff00ffff, gold].join());
});

test('the work page opens the layer it was asked for, with odd names, and refuses to leave when it is cut off', async ({ page }) => {
  let doc = chest(); doc.assets[0].name = 'Rương  báu / cũ'; doc.assets[0].layers[0].name = 'bóng   đổ'; doc = s.store.load(s.store.save(doc.id, doc.revision, doc, 'tên').id, true);
  const a = doc.assets[0], of = (i: number): LayerRun => ({ projectId: doc.id, assetId: a.id, layerId: a.layers[i].id, frame: 1, instruction: 'x' });
  await handOver(s, of(1)); const h = await handOver(s, of(0)), errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.route('**/api/projects', route => route.abort());
  await page.goto(h.url); await expect(page.locator('#delta')).toContainText('bóng   đổ'); await expect(page.locator('#clip option')).toHaveCount(1);
  await page.locator('#board').click({ position: { x: 5, y: 5 } }); await page.locator('#return').click();
  await expect(page.locator('#notice')).toContainText('mất kết nối'); await expect(page).toHaveURL(new RegExp('project=studio-')); expect(errors).toEqual([]);
});

test('two saves in a row keep the dialog, and closing it while it loads leaves nothing behind', async ({ page }) => {
  let doc = chest(); const a = doc.assets[0], layer = a.layers.find(l => l.name === 'trim')!, gold = a.palette[8];
  const run: LayerRun = { projectId: doc.id, assetId: a.id, layerId: layer.id, frame: 2, instruction: 'x' }, h = await handOver(s, run);
  await propose(h, run, 'claude', [{ color: gold, points: [[1, 1], [2, 1]] }]);
  await page.goto(`${s.app.url}#${new URLSearchParams({ 'agent-draft': h.clipId, project: doc.id })}`);
  await expect(page.locator('#agent-return-info')).toContainText('2 pixel sẽ đổi');
  const tell = () => page.request.post(`${s.app.url}api/studio/workbench-event`, { headers: { origin: new URL(s.app.url).origin, 'content-type': 'application/json' }, data: { type: 'pixel-saved', projectId: doc.id, revision: doc.revision } });
  const elsewhere = () => { doc = s.store.load(doc.id, true); doc = s.store.save(doc.id, doc.revision, doc, 'Tab khác'); return tell(); };
  await page.route('**/api/pixel/projects/**', async route => { await new Promise(r => setTimeout(r, 150)); await route.continue(); });
  await elsewhere(); await elsewhere();
  await expect(page.locator('#agent-return-info')).toContainText('đã so lại'); await expect(page.locator('#agent-return-dialog')).toBeVisible(); await expect(page.locator('#agent-return-apply')).toBeEnabled();
  await elsewhere(); await page.locator('#agent-return-close').click(); await page.waitForTimeout(900);
  await expect(page.locator('#agent-return-dialog')).toBeHidden(); await expect(page.locator('#notice')).toBeHidden();
  expect(celFor(asset(doc.id), layer.id, a.frames[1].id)?.data?.[33] ?? 0).toBe(0);
});

test('in a project too large for memory the draft is received and undone across frames', async ({ page }) => {
  test.setTimeout(120_000);
  const big = newDocument('Lớn', 512, 512), a = big.assets[0], layer = a.layers[0]; a.palette = [0x336699ff, 0xffcc00ff];
  a.frames = Array.from({ length: 64 }, (_, i) => ({ id: `f${i}`, duration: 100 })); a.cels = {}; layer.cels = {};
  const add = (l: typeof layer, i: number, id: string) => { const data = new Uint32Array(512 * 512).fill(0x336699ff); data[300_000 % data.length + i] = 0xffcc00ff; a.cels[id] = { id, data }; l.cels[`f${i}`] = id; };
  for (let i = 0; i < 64; i++) add(layer, i, `c${i}`);
  const top = { ...structuredClone(layer), id: 'top', name: 'Trên', opacity: 128, cels: {} }; a.layers.push(top); for (let i = 0; i < 6; i++) add(top, i, `t${i}`);
  const doc = s.store.load(s.store.create('Lớn', 16, 16, 0, big).id, true), before = [0, 1].map(i => Array.from(celFor(doc.assets[0], layer.id, `f${i}`)!.data!.slice(0, 600)).join());
  const run = (frame: number): LayerRun => ({ projectId: doc.id, assetId: doc.assets[0].id, layerId: layer.id, crop: { x: 0, y: 0, w: 16, h: 16 }, frame, instruction: 'x' });
  const h = await handOver(s, run(1)); for (const f of [1, 2]) await propose(h, run(f), 'claude', [{ color: 0xffcc00ff, points: [[1, 1], [2, 1]] }]);
  await page.goto(`${s.app.url}#${new URLSearchParams({ 'agent-draft': h.clipId, project: doc.id })}`);
  await expect(page.locator('#agent-return-info')).toContainText('4 pixel sẽ đổi', { timeout: 60_000 });
  await page.locator('#agent-return-frame').selectOption('f1'); await expect(page.locator('#agent-return-apply')).toBeEnabled();
  await page.locator('#agent-return-apply').click();
  const now = (i: number) => Array.from(celFor(s.store.load(doc.id, true).assets[0], layer.id, `f${i}`)!.data!.slice(0, 600)).join();
  await expect.poll(() => now(0) !== before[0] && now(1) !== before[1], { timeout: 30_000 }).toBeTruthy();
  await page.keyboard.press('Control+z');
  await expect.poll(() => now(0) === before[0] && now(1) === before[1], { timeout: 30_000 }).toBeTruthy();
});

test('an older, slower load never replaces the newer project under the dialog', async ({ page }) => {
  let doc = chest(); const a = doc.assets[0], layer = a.layers.find(l => l.name === 'trim')!, gold = a.palette[8];
  const run: LayerRun = { projectId: doc.id, assetId: a.id, layerId: layer.id, frame: 2, instruction: 'x' }, h = await handOver(s, run);
  await propose(h, run, 'claude', [{ color: gold, points: [[1, 1], [2, 1]] }]);
  await page.goto(`${s.app.url}#${new URLSearchParams({ 'agent-draft': h.clipId, project: doc.id })}`);
  await expect(page.locator('#agent-return-info')).toContainText('2 pixel sẽ đổi');
  let loads = 0;
  await page.route(`**/api/pixel/projects/${doc.id}`, async route => { const slow = route.request().method() === 'GET' && loads++ === 0, res = await route.fetch(); if (slow) await new Promise(r => setTimeout(r, 1500)); await route.fulfill({ response: res }); });
  const tell = () => page.request.post(`${s.app.url}api/studio/workbench-event`, { headers: { origin: new URL(s.app.url).origin, 'content-type': 'application/json' }, data: { type: 'pixel-saved', projectId: doc.id, revision: doc.revision } });
  doc = s.store.save(doc.id, doc.revision, s.store.load(doc.id, true), 'một'); await tell(); await expect.poll(() => loads).toBeGreaterThan(0); // the file watcher may announce the same save again
  doc = s.store.load(doc.id, true); const b = doc.assets[0], cel = celFor(b, layer.id, b.frames[1].id, true)!; cel.data = cel.data!.slice(); cel.data[33] = 0xff00ffff; delete cel.blob;
  doc = s.store.save(doc.id, doc.revision, doc, 'hai'); await tell();
  await page.waitForTimeout(2200); await expect(page.locator('#agent-return-info')).toContainText('1 pixel sẽ đổi. Giữ 1 pixel của bạn');
  await page.locator('#agent-return-apply').click();
  await expect.poll(() => celFor(asset(doc.id), layer.id, a.frames[1].id)!.data!.slice(33, 35).join()).toBe([0xff00ffff, gold].join());
});

test('leaving waits for a slow undo, and a page shows only the work on its own layer', async ({ page }) => {
  const doc = chest(), a = doc.assets[0], gold = a.palette[8], of = (name: string): LayerRun => ({ projectId: doc.id, assetId: a.id, layerId: a.layers.find(l => l.name === name)!.id, frame: 1, instruction: `việc ${name}` });
  await propose(await handOver(s, of('body')), of('body'), 'claude', [{ color: gold, points: [[1, 1]] }]);
  await propose(await handOver(s, of('trim')), of('trim'), 'claude', [{ color: gold, points: [[1, 1]] }]);
  const h = await handOver(s, of('trim')); await page.goto(h.url); await expect(page.locator('#state')).toContainText('r1');
  const jobs = await page.evaluate(async () => { const tabs = [...document.querySelectorAll<HTMLElement>('#agent-panel button')]; tabs.find(b => /Tiến độ|Lượt|Theo dõi/.test(b.textContent ?? ''))?.click(); await new Promise(r => setTimeout(r, 300)); return document.querySelector('#agent-panel')!.textContent ?? ''; });
  expect(jobs).toContain('việc trim'); expect(jobs).not.toContain('việc body');
  const box = (await page.locator('#board').boundingBox())!, dot = (x: number) => page.locator('#board').click({ position: { x: box.width * (x + .5) / 32, y: box.height * 3.5 / 32 } });
  await dot(1); await expect(page.locator('#state')).toContainText('r2'); await dot(2); await expect(page.locator('#state')).toContainText('r3');
  await page.route('**/clips/undo', async route => { await new Promise(r => setTimeout(r, 900)); await route.continue(); });
  await page.locator('#undo').click(); await page.locator('#return').click();
  await expect(page.locator('#agent-return-info')).toContainText('2 pixel sẽ đổi', { timeout: 10_000 });
});

test('waiting to go back blocks new strokes, and a bridge that never answers gives the button back', async ({ page }) => {
  test.setTimeout(60_000);
  const doc = chest(), a = doc.assets[0], h = await handOver(s, { projectId: doc.id, assetId: a.id, layerId: a.layers.find(l => l.name === 'trim')!.id, frame: 1, instruction: 'x' });
  await page.goto(h.url); await expect(page.locator('#state')).toContainText('r0');
  const box = (await page.locator('#board').boundingBox())!, dot = (x: number) => page.locator('#board').click({ position: { x: box.width * (x + .5) / 32, y: box.height * 3.5 / 32 } });
  await page.locator('[data-tool=pen]').click(); await dot(1); await expect(page.locator('#state')).toContainText('r1');
  await page.route('**/clips/undo', () => new Promise(() => {})); await page.locator('#undo').click();
  await page.locator('#return').click(); await expect(page.locator('#return')).toBeDisabled();
  let saves = 0; page.on('request', req => { if (req.url().endsWith('/clips/save')) saves++; }); await dot(5);
  await expect(page.locator('#notice')).toContainText('chưa trả lời', { timeout: 15_000 }); await expect(page.locator('#return')).toBeEnabled();
  await expect(page).toHaveURL(/project=studio-/); expect(saves).toBe(0);
});

test('kept strokes that cannot be saved together do not stop later saves or the way back', async ({ page }) => {
  const doc = newDocument('Nhiều nét', 16, 16), a = doc.assets[0], layer = a.layers[0];
  a.palette = Array.from({ length: 32 }, (_, i) => (((i + 1) * 7 << 24) | 0x3366ff) >>> 0);
  a.frames = Array.from({ length: 64 }, (_, i) => ({ id: `f${i}`, duration: 100 })); layer.cels = { f0: 'c0' }; a.cels = { c0: { id: 'c0', data: new Uint32Array(256).fill(a.palette[0]) } };
  const saved = s.store.create(doc.name, 16, 16, 0, doc), h = await handOver(s, { projectId: saved.id, assetId: a.id, layerId: layer.id, frame: 1, instruction: 'x' });
  await page.goto(h.url); await expect(page.locator('#state')).toContainText('r0');
  const at = new URLSearchParams(new URL(h.url).search), hash = readProjectSources(join(root, 'bridge'), at.get('project')!)![h.clipId].hash;
  for (const half of [0, 1]) {
    const strokes = Array.from({ length: 1024 }, (_, i) => ({ frame: (i >> 4) + 1, op: 'paint', color: a.palette[half * 16 + (i & 15)], points: [[i & 15, half + 2]], uid: `n${half}-${i}` }));
    await page.locator('#unsent-import').setInputFiles({ name: `${half}.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, project: at.get('project'), clip: h.clipId, hash, baseEdits: [], strokes })) });
    await expect(page.locator('#unsent-text')).toContainText(String((half + 1) * 1024));
  }
  await page.locator('#unsent-apply').click(); await expect(page.locator('#notice')).toHaveClass(/bad/);
  await page.locator('#return').click(); await expect(page.locator('#notice')).toContainText('Còn nét chưa lưu'); await expect(page.locator('#return')).toBeEnabled();
  await page.locator('[data-tool=pen]').click(); await page.locator('#palette button').nth(3).click();
  const box = (await page.locator('#board').boundingBox())!; await page.locator('#board').click({ position: { x: box.width * 8.5 / 16, y: box.height * 8.5 / 16 } });
  await expect(page.locator('#state')).toContainText('r1'); await expect(page.locator('#unsent-text')).toContainText('2048');
});

/** A top-down character: 96 frames of 96×96 in 12 tags of 8, too many to hand over at once. */
function walker() {
  const doc = newDocument('Kiếm sĩ', 96, 96, 0x336699ff), a = doc.assets[0], layer = a.layers[0];
  while (a.frames.length < 96) duplicateFrame(a, a.frames.at(-1)!.id, 'copy');
  a.frames.forEach((f, i) => { f.duration = 80 + i % 8 * 10; const cel = celFor(a, layer.id, f.id, true)!; cel.data = new Uint32Array(96 * 96); cel.data.fill(0x336699ff, 960 + i * 7, 4000); });
  a.tags = ['idle', 'walk', 'run'].flatMap((n, i) => ['S', 'E', 'N', 'W'].map((d, j) => ({ id: `${n}-${d}`, name: `${n}-${d}`, from: a.frames[(i * 4 + j) * 8].id, to: a.frames[(i * 4 + j) * 8 + 7].id, direction: 'forward' as const, loop: true })));
  return s.store.load(s.store.create(doc.name, 96, 96, 0, doc).id, true);
}
const pictures = (id: string) => { const a = asset(id); return a.frames.map(f => Array.from(celFor(a, a.layers[0].id, f.id)!.data!).join()); };

test('Chỉnh animation opens the chosen tag of the open character, and its draft changes only that tag', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  const doc = walker(), before = pictures(doc.id);
  await page.goto(s.app.url); await page.locator('#projects').selectOption(doc.id); await expect(page.locator('#asset-info')).toContainText('96 × 96');
  await page.locator('#layer-agent').click(); await expect(page.locator('#notice')).toContainText('Chọn một động tác ở ô Tag phát');
  // Without a tag the page asks, starting with the tag of the open frame.
  await page.locator('#open-animation-workbench').click(); await expect(page.locator('#animation-tag')).toHaveValue('idle-S'); await expect(page.locator('#animation-tag option')).toHaveCount(12);
  await page.locator('#animation-tag-close').click(); await expect(page.locator('#animation-tag-dialog')).toBeHidden();
  await page.locator('#play-tag').selectOption('walk-E'); await page.locator('#open-animation-workbench').click();
  await expect(page.locator('#label')).toContainText('96×96'); await expect(page.locator('#strip button')).toHaveCount(8); await expect(page.locator('#clip option:checked')).toContainText('walk-E');
  await expect(page.locator('#read')).toContainText('Khung 1 / 8'); await expect(page.locator('#read')).toContainText('80 ms');
  await page.locator('#strip button').nth(7).click(); await expect(page.locator('#read')).toContainText('150 ms');
  await expect(page.locator('#state')).toContainText('Cầu nối');
  await page.locator('[data-tool=pen]').click(); const box = (await page.locator('#board').boundingBox())!;
  await page.locator('#board').click({ position: { x: box.width * 1.5 / 96, y: box.height * 1.5 / 96 } }); await expect(page.locator('#state')).toContainText('r1');
  await page.locator('#return').click(); await expect(page.locator('#agent-return-info')).toContainText('1 pixel sẽ đổi'); await page.locator('#agent-return-apply').click();
  await expect.poll(() => pictures(doc.id).flatMap((p, i) => p === before[i] ? [] : [i])).toEqual([5 * 8 + 7]);
  expect(celFor(asset(doc.id), doc.assets[0].layers[0].id, doc.assets[0].frames[47].id)!.data![97]).not.toBe(0);
  await page.keyboard.press('Control+z'); await expect.poll(() => pictures(doc.id).every((p, i) => p === before[i])).toBe(true);
  expect(errors).toEqual([]);
});

test('Chỉnh animation asks for a tag and opens the answer; an asset without tags goes whole', async ({ page }) => {
  const doc = walker(); await page.goto(s.app.url); await page.locator('#projects').selectOption(doc.id); await expect(page.locator('#asset-info')).toContainText('96 × 96');
  await page.locator('#open-animation-workbench').click(); await page.locator('#animation-tag').selectOption('run-N'); await page.locator('#animation-tag-form button[type=submit]').click();
  await expect(page.locator('#clip option:checked')).toContainText('run-N'); await expect(page.locator('#strip button')).toHaveCount(8);
  const plain = newDocument('Trơn', 32, 32, 0x336699ff); duplicateFrame(plain.assets[0], plain.assets[0].frames[0].id, 'copy'); const saved = s.store.create(plain.name, 32, 32, 0, plain);
  await page.goto(s.app.url); await page.locator('#projects').selectOption(saved.id); await expect(page.locator('#asset-info')).toContainText('32 × 32');
  await page.locator('#open-animation-workbench').click(); await expect(page.locator('#label')).toContainText('32×32'); await expect(page.locator('#strip button')).toHaveCount(2);
});

test('frame durations changed on the work page come back with one undo, and a later change in Studio is kept', async ({ page }) => {
  let doc = walker(); const ms = () => asset(doc.id).frames.map(f => f.duration), was = ms();
  await page.goto(s.app.url); await page.locator('#projects').selectOption(doc.id); await expect(page.locator('#asset-info')).toContainText('96 × 96');
  await page.locator('#play-tag').selectOption('walk-E'); await page.locator('#open-animation-workbench').click();
  await expect(page.locator('#state')).toContainText('Cầu nối'); await expect(page.locator('#timing-row')).toBeVisible();
  let go = () => {}; const held = new Promise<void>(r => { go = r; }); await page.route('**/api/projects/**', async route => { if (route.request().method() !== 'GET') await held; await route.continue(); });
  await page.locator('#ms').fill('200'); await page.locator('#timing').click(); await expect(page.locator('#read')).toContainText('200 ms');
  // The first save is answered while the next number is being typed. It must not wipe it.
  await page.locator('#strip button').nth(2).click(); await page.locator('#ms').fill('300'); await expect(page.locator('#state')).toContainText('r0'); go(); await expect(page.locator('#state')).toContainText('r1'); await expect(page.locator('#ms')).toHaveValue('300'); await page.locator('#timing').click(); await expect(page.locator('#state')).toContainText('r2');
  const work = page.url(); doc = s.store.load(doc.id, true); doc.assets[0].frames[42].duration = 90; doc = s.store.save(doc.id, doc.revision, doc, 'Tab khác'); expect(page.url()).toBe(work);
  await page.locator('#return').click(); await expect(page.locator('#agent-return-dialog')).toBeVisible();
  await expect(page.locator('#agent-return-times')).toContainText('1 khung sẽ đổi thời lượng. Khung này: 80 → 200 ms'); await expect(page.locator('#agent-return-time-conflicts')).toContainText('1 khung'); await expect(page.locator('#agent-return-conflicts')).toBeHidden();
  await page.locator('#agent-return-take').check(); await expect(page.locator('#agent-return-times')).toContainText('2 khung');
  expect(await page.locator('#duration').inputValue()).toBe('80');
  await page.locator('#agent-return-take').uncheck(); await page.locator('#agent-return-apply').click();
  await expect.poll(ms).toEqual(was.map((v, i) => i === 40 ? 200 : i === 42 ? 90 : v));
  await page.keyboard.press('Control+z'); await expect.poll(ms).toEqual(was.map((v, i) => i === 42 ? 90 : v));
});

test('a ping-pong tag plays there and back on the work page', async ({ page }) => {
  const doc = newDocument('Lắc', 32, 32, 0x336699ff), a = doc.assets[0]; while (a.frames.length < 4) duplicateFrame(a, a.frames[0].id, 'copy');
  a.frames.forEach(f => { f.duration = 150; }); a.tags = [{ id: 't', name: 'lắc', from: a.frames[0].id, to: a.frames[3].id, direction: 'ping-pong', loop: true }];
  const saved = s.store.create(doc.name, 32, 32, 0, doc);
  await page.goto(s.app.url); await page.locator('#projects').selectOption(saved.id); await page.locator('#play-tag').selectOption('t'); await page.locator('#open-animation-workbench').click();
  await expect(page.locator('#strip button')).toHaveCount(4); await expect(page.locator('#state')).toContainText('Cầu nối');
  await page.evaluate(() => { const read = document.querySelector('#read')!, seen: string[] = (window as any).seen = []; new MutationObserver(() => { const n = read.textContent!.match(/Khung (\d+)/)![1]; if (seen.at(-1) !== n) seen.push(n); }).observe(read, { childList: true, characterData: true, subtree: true }); });
  const seen = () => page.evaluate(() => ((window as any).seen as string[]).join(''));
  await page.locator('#play').click(); await expect.poll(async () => (await seen()).length).toBeGreaterThan(9);
  expect((await seen()).replace(/^1/, '')).toMatch(/^2343212343/);
  // Played once, it stops one frame before the first, like the Pixel Editor.
  await page.locator('#play').click(); await page.locator('#loop').uncheck(); await page.locator('#play').click();
  await expect(page.locator('#play')).toContainText('Phát'); await expect(page.locator('#read')).toContainText('Khung 2 / 4');
});

test('with no project open Chỉnh animation still goes to the sample page', async ({ page }) => {
  await page.goto(s.app.url); await page.locator('#open-animation-workbench').click();
  await expect(page).toHaveURL(new RegExp(`^http://127\\.0\\.0\\.1:(?!${new URL(s.app.url).port}/)\\d+/`)); expect(page.url()).not.toContain('project=');
});
