// Regressions from the last cross-review of the T14.5 page: nothing the owner drew, locked or chose may be lost or carried over.
import { test, expect, type Page } from '@playwright/test';
import { C2, startWorkbenchFixture, type WorkbenchFixture } from './agent-workbench-fixture.ts';

let fixture: WorkbenchFixture;
test.beforeEach(async ({ page }) => { fixture = await startWorkbenchFixture(); await page.goto(fixture.bridgeUrlWithToken); await page.locator('#clip').selectOption('Run'); });
test.afterEach(async () => { await fixture.close(); });

const project = (page: Page) => page.evaluate(() => sessionStorage.getItem('lumasprite.bridge.project') ?? 'default');
const clip = async (page: Page) => fixture.bridge.bridge.store.getClip(await project(page), 'Synth/Run');
async function paint(page: Page, x: number, y: number) {
  const box = (await page.locator('#board').boundingBox())!;
  await page.locator('[data-tool="pen"]').click();
  await page.mouse.click(box.x + (x + .5) / 8 * box.width, box.y + (y + .5) / 8 * box.height);
}
/** The fake agent paints column 0 of frame 1 in C3. */
async function proposal(page: Page) {
  await page.locator('#ap-instruction').fill('Vẽ');
  await page.locator('#ap-send').click();
  await expect(page.locator('#agent-panel')).toContainText('2 lô, 3 px');
}
const review = async (page: Page) => { await page.locator('[data-ap-tab="theo-doi"]').click(); await page.locator('.ap-body').getByRole('button', { name: 'Xem đề xuất' }).first().click(); };

test('"only the selected region" without a region accepts nothing', async ({ page }) => {
  await proposal(page); await review(page);
  await page.locator('#ap-only-selected').check();
  await expect(page.locator('#ap-missing-region')).toBeVisible();
  await expect(page.locator('#ap-accept')).toBeDisabled();
  await page.locator('#ap-only-selected').uncheck();
  await expect(page.locator('#ap-accept')).toBeEnabled();
});

test('leaving a clip drops its preview, also for another frame size', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await proposal(page); await review(page);
  await expect(page.locator('#proposal-preview-wrap')).toBeVisible();
  for (const name of ['Wide', 'Idle', 'Wide', 'Run']) {
    await page.locator('#clip').selectOption(name);
    await expect(page.locator('#proposal-preview-wrap')).toBeHidden();
  }
  expect(errors).toEqual([]);
});

test('a conflict choice does not outlive the proposal it was made for', async ({ page }) => {
  fixture.holdNextLiveJob();
  await page.locator('#ap-instruction').fill('Vẽ'); await page.locator('#ap-send').click();
  await expect(page.locator('#agent-panel')).toContainText('1 lô');
  await paint(page, 0, 0);
  await expect(page.locator('#state')).toContainText('r1');
  fixture.releaseLiveJob();
  await expect(page.locator('#agent-panel')).toContainText('2 lô, 3 px');
  await review(page);
  const choice = page.locator('[data-conflict-key="1:0"]');
  await choice.selectOption('proposal');
  const now = await clip(page);
  fixture.bridge.bridge.saveClip(await project(page), 'Synth/Run', now.revision, [...now.edits, { frame: 2, op: 'paint', color: C2, points: [[6, 6]] }]);
  await expect(page.locator('#state')).toContainText('r2');
  await expect(choice).toHaveValue('owner');
});

test('a stroke that could not be saved is kept, offered after reload, and applied only when asked', async ({ page }) => {
  page.on('dialog', d => void d.accept());
  await page.route('**/clips/save', route => route.abort());
  await paint(page, 7, 7);
  await expect(page.locator('#unsent')).toContainText('1 thao tác của bạn chưa lưu');
  expect((await clip(page)).edits).toEqual([]);
  await page.unroute('**/clips/save');
  await page.reload(); await page.locator('#clip').selectOption('Run');
  await expect(page.locator('#unsent')).toBeVisible();
  expect((await clip(page)).edits).toEqual([]);
  await page.locator('#unsent-apply').click();
  await expect.poll(async () => (await clip(page)).edits.length).toBe(1);
  await expect(page.locator('#unsent')).toBeHidden();
});

test('feedback on a job brings its locks back', async ({ page }) => {
  await page.locator('[data-tool="lock"]').click();
  const box = (await page.locator('#board').boundingBox())!;
  await page.mouse.click(box.x + 6.5 / 8 * box.width, box.y + 6.5 / 8 * box.height);
  await expect(page.locator('#ap-handover-preview')).toContainText('Pixel đã khóa: 1');
  await proposal(page);
  await page.reload();
  await page.locator('[data-ap-tab="theo-doi"]').click();
  await page.getByRole('button', { name: 'Góp ý' }).first().click();
  await expect(page.locator('#ap-handover-preview')).toContainText('Pixel đã khóa: 1');
});

test('a skipped frame stays skipped', async ({ page }) => {
  await page.locator('#clip').selectOption('Combo');
  await page.locator('#ap-receive').selectOption('review'); await page.locator('#ap-structure').selectOption('free');
  await page.locator('#ap-instruction').fill('Tự do'); await page.locator('#ap-send').click();
  await expect(page.locator('#agent-panel')).toContainText('10 khung tự do');
  await page.locator('.ap-body').getByRole('button', { name: 'Xem đề xuất' }).first().click();
  const pair = page.locator('[data-free-pair="1"]');
  await expect(pair).not.toHaveValue('');
  await pair.selectOption('');
  await expect(pair).toHaveValue('');
});

test('when one save fails, later strokes wait with it and come back in drawing order', async ({ page }) => {
  let calls = 0;
  await page.route('**/clips/save', async route => { calls++; if (calls === 1) { await new Promise(r => setTimeout(r, 400)); await route.abort(); } else await route.continue(); });
  await paint(page, 7, 7);
  await page.locator('[data-tool="erase"]').click();
  const box = (await page.locator('#board').boundingBox())!;
  await page.mouse.click(box.x + 7.5 / 8 * box.width, box.y + 7.5 / 8 * box.height);
  await paint(page, 7, 7);
  await page.keyboard.press('Control+z'); // belongs to strokes that never arrived
  await expect(page.locator('#unsent')).toContainText('3 thao tác');
  expect(calls).toBe(1); expect((await clip(page)).edits).toEqual([]);
  await page.locator('#unsent-apply').click();
  await expect.poll(async () => (await clip(page)).edits.map(e => e.op === 'paint' && e.color !== 0)).toEqual([true, false, true]);
});

test('a save whose answer was lost is not offered or written again', async ({ page }) => {
  await page.route('**/clips/save', async route => { await route.fetch(); await route.abort(); });
  const lost = page.waitForEvent('requestfailed', r => r.url().includes('/clips/save'));
  await paint(page, 7, 7);
  await lost;
  await expect.poll(async () => (await clip(page)).edits.length).toBe(1);
  await page.unroute('**/clips/save');
  await page.reload(); await page.locator('#clip').selectOption('Run');
  await expect(page.locator('#state')).toContainText('r1');
  await expect(page.locator('#unsent')).toBeHidden();
  expect((await clip(page)).edits.length).toBe(1);
});

test('undo queued behind a change from another window is skipped, not applied to that change', async ({ page }) => {
  await paint(page, 7, 7);
  await expect(page.locator('#state')).toContainText('r1');
  const id = await project(page);
  let first = true;
  await page.route('**/clips/save', async route => {
    if (first) { first = false; const now = fixture.bridge.bridge.store.getClip(id, 'Synth/Run'); fixture.bridge.bridge.saveClip(id, 'Synth/Run', now.revision, [...now.edits, { frame: 2, op: 'paint', color: C2, points: [[6, 6]] }]); }
    await route.continue();
  });
  await paint(page, 6, 7);
  await page.keyboard.press('Control+z');
  await expect(page.locator('#unsent')).toContainText('1 thao tác');
  const edits = (await clip(page)).edits;
  expect(edits.length).toBe(2); expect(edits[1].frame).toBe(2);
});

test('a stroke queued before another window changed the draft waits for the owner', async ({ page }) => {
  const id = await project(page); let calls = 0;
  await page.route('**/clips/save', async route => {
    if (++calls > 1) return route.continue();
    const answer = await route.fetch(); // saved as r1; another window then erases the pixel the queued stroke wants
    const now = fixture.bridge.bridge.store.getClip(id, 'Synth/Run');
    fixture.bridge.bridge.saveClip(id, 'Synth/Run', now.revision, [...now.edits, { frame: 1, op: 'paint', color: 0, points: [[6, 7]] }]);
    await new Promise(r => setTimeout(r, 500));
    await route.fulfill({ response: answer });
  });
  await paint(page, 7, 7); await paint(page, 6, 7);
  await expect(page.locator('#unsent')).toContainText('1 thao tác');
  const edits = (await clip(page)).edits;
  expect(edits.length).toBe(2); expect(edits[1]).toMatchObject({ color: 0 }); expect(calls).toBe(1);
});

test('nothing can be drawn before the saved draft is known', async ({ page }) => {
  await page.route('**/api/projects', async route => { await new Promise(r => setTimeout(r, 1200)); await route.continue(); });
  await page.reload(); await page.locator('#clip').selectOption('Run');
  await paint(page, 7, 7);
  await expect(page.locator('#notice')).toContainText('Đang nối');
  await expect(page.locator('#delta')).toContainText('0 px đổi');
  await expect(page.locator('#agent-panel')).toContainText(/sẵn sàng/i);
  await paint(page, 7, 7);
  await expect.poll(async () => (await clip(page)).edits.length).toBe(1);
});

test('closing warns when an unsaved stroke could not be stored either', async ({ page }) => {
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw Error('full'); }; });
  await page.route('**/clips/save', route => route.abort());
  await paint(page, 7, 7);
  await expect(page.locator('#unsent')).toBeVisible();
  const asked = page.waitForEvent('dialog');
  void page.close({ runBeforeUnload: true });
  const dialog = await asked; expect(dialog.type()).toBe('beforeunload'); await dialog.accept();
});

test('a second window leaves the strokes of an open window alone', async ({ page, context }) => {
  await page.route('**/clips/save', route => route.abort());
  await paint(page, 7, 7);
  await expect(page.locator('#unsent')).toBeVisible();
  const other = await context.newPage();
  await other.goto(fixture.bridgeUrlWithToken); await other.locator('#clip').selectOption('Run');
  await expect(other.locator('#agent-panel')).toContainText('Agent khả dụng');
  await expect(other.locator('#unsent')).toBeHidden();
  await page.close();
  await other.reload(); await other.locator('#clip').selectOption('Run');
  await expect(other.locator('#unsent')).toContainText('1 thao tác');
});

test('sending twice, or again after a lost answer, starts one job', async ({ page }) => {
  let lose = true;
  await page.route('**/jobs', async route => { const answer = await route.fetch(); if (lose) { lose = false; await route.abort(); } else await route.fulfill({ response: answer }); });
  await page.locator('#ap-instruction').fill('Vẽ');
  await page.locator('#ap-send').dblclick();
  await expect(page.locator('.ap-err')).toBeVisible();
  await page.locator('#ap-send').click();
  await expect(page.locator('#agent-panel')).toContainText('2 lô, 3 px');
  expect(fixture.bridge.bridge.getProjectState(await project(page)).jobs.length).toBe(1);
  expect(Object.values(fixture.runCounts()).reduce((a, b) => a + b)).toBe(1);
});

test('retrying after a lost answer finds the job even when Auto Merge has already changed the draft', async ({ page }) => {
  let lose = true;
  await page.route('**/jobs', async route => { const answer = await route.fetch(); if (lose) { lose = false; await new Promise(r => setTimeout(r, 800)); await route.abort(); } else await route.fulfill({ response: answer }); });
  await page.locator('#ap-receive').selectOption('auto');
  await page.locator('#ap-instruction').fill('Vẽ'); await page.locator('#ap-send').click();
  await expect(page.locator('.ap-err')).toBeVisible();
  await expect.poll(async () => (await clip(page)).revision).toBe(1);
  await page.locator('#ap-send').click();
  await expect(page.locator('#notice')).toContainText('không gửi lại');
  expect(fixture.bridge.bridge.getProjectState(await project(page)).jobs.length).toBe(1);
});

test('a draft exported while a stroke is being saved contains that stroke', async ({ page }) => {
  await page.route('**/clips/save', async route => { await new Promise(r => setTimeout(r, 1500)); await route.continue(); });
  await paint(page, 7, 7);
  const download = page.waitForEvent('download');
  await page.locator('#save').click();
  const stream = await (await download).createReadStream(); let text = ''; for await (const chunk of stream) text += chunk;
  expect(JSON.parse(text).edits.length).toBe(1);
});
