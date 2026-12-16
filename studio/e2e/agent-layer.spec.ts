import { test, expect, type Page } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { draftOf, handOver, propose, studioWithBridge, snapshotOf, type LayerRun, type StudioRun } from '../../scripts/agent-layer-run.ts';
import { mistfenProject } from '../../scripts/mistfen-terrain.ts';
import { celFor, newDocument } from '../../src/studio/pixel/model.ts';
import { buildRpgPropAsset } from '../../src/studio/rpg-props.ts';

let root: string, s: StudioRun;
test.beforeEach(async () => { root = mkdtempSync(join(tmpdir(), 'agent-layer-')); s = await studioWithBridge(root); });
test.afterEach(async () => { await s.app.close(); rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });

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
