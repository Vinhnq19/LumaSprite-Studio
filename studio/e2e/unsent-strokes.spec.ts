import { readFileSync } from 'node:fs';
import { test, expect, type Locator, type Page } from '@playwright/test';
import { draftFor, replay } from '../../src/workbench/animation-edit.ts';
import { C1, C2, C3, C4, startWorkbenchFixture, type WorkbenchFixture } from './agent-workbench-fixture.ts';

let fixture: WorkbenchFixture;

test.beforeAll(async () => {
  fixture = await startWorkbenchFixture();
});

test.afterAll(async () => {
  await fixture?.close();
});

async function clickBoardPixel(page: Page, locator: Locator, gridX: number, gridY: number, w = 8, h = 8): Promise<void> {
  const box = (await locator.boundingBox())!;
  const px = box.x + ((gridX + 0.5) / w) * box.width;
  const py = box.y + ((gridY + 0.5) / h) * box.height;
  await page.mouse.click(px, py);
}

async function dragBoardPixels(
  page: Page,
  locator: Locator,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  w = 8,
  h = 8,
): Promise<void> {
  const box = (await locator.boundingBox())!;
  const p0x = box.x + ((x0 + 0.5) / w) * box.width;
  const p0y = box.y + ((y0 + 0.5) / h) * box.height;
  const p1x = box.x + ((x1 + 0.5) / w) * box.width;
  const p1y = box.y + ((y1 + 0.5) / h) * box.height;
  await page.mouse.move(p0x, p0y);
  await page.mouse.down();
  await page.mouse.move(p1x, p1y, { steps: 3 });
  await page.mouse.up();
}

/** Waits until the workbench page has finished connecting to the bridge. */
async function waitBridgeReady(page: Page): Promise<void> {
  await expect(page.locator('#state')).toContainText('Cầu nối · r');
  await expect(page.locator('#agent-panel')).toContainText('Sẵn sàng');
}

/** Holds the next POST /clips/save on `page` until the returned release() is called. */
async function holdNextSave(page: Page): Promise<{ sent: Promise<void>; release: () => Promise<void> }> {
  let markSent!: () => void;
  const sent = new Promise<void>(r => { markSent = r; });
  let releaseGate!: () => void;
  const gate = new Promise<void>(r => { releaseGate = r; });
  let markDone!: () => void;
  const done = new Promise<void>(r => { markDone = r; });
  let intercepted = false;
  const handler = async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
    if (!intercepted) {
      intercepted = true;
      markSent();
      await gate;
      await route.continue();
      markDone();
      return;
    }
    await route.continue();
  };
  await page.route('**/clips/save', handler);
  return {
    sent,
    release: async () => {
      releaseGate();
      await done;
      await page.unroute('**/clips/save', handler);
    },
  };
}

test('A3: two windows on same pixel (paint and erase) show clash and do not overwrite until chosen', async ({ browser }) => {
  const ctx1 = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const ctx2 = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  try {
    const p1 = await ctx1.newPage();
    const p2 = await ctx2.newPage();
    await p1.goto(fixture.bridgeUrlWithToken);
    await p2.goto(fixture.bridgeUrlWithToken);
    await waitBridgeReady(p1);
    await waitBridgeReady(p2);

    await p1.locator('#clip').selectOption('Idle');
    await p2.locator('#clip').selectOption('Idle');

    const projectId = await p1.evaluate(() => sessionStorage.getItem('lumasprite.bridge.project') ?? 'default');

    // Part 1: Both windows paint the same pixel (1,1) with different colors (p1=C2, p2=C3)
    const hold1 = await holdNextSave(p1);
    await p1.locator('#palette button').nth(1).click(); // C2, selects pen
    await clickBoardPixel(p1, p1.locator('#board'), 1, 1);
    await hold1.sent;

    await p2.locator('#palette button').nth(2).click(); // C3, selects pen
    await clickBoardPixel(p2, p2.locator('#board'), 1, 1);
    await expect(p2.locator('#state')).toContainText('Cầu nối · r1');

    await hold1.release();
    await expect(p1.locator('#unsent-text')).toContainText('1 thao tác');
    await expect(p1.locator('#state')).toContainText('Cầu nối · r1');

    // Click apply -> must show clash warning (1 pixel, khung 1) and NOT overwrite C3 yet
    await p1.locator('#unsent-apply').click();
    await expect(p1.locator('#unsent-clash')).toBeVisible();
    await expect(p1.locator('#unsent-clash-text')).toContainText('1 pixel');
    await expect(p1.locator('#unsent-clash-text')).toContainText('khung 1');

    const beforeChoice = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Idle');
    expect(beforeChoice.revision).toBe(1);
    expect(replay(fixture.sources['Synth/Idle'], draftFor(fixture.sources['Synth/Idle'], beforeChoice.edits)).pixels[0][1 * 8 + 1]).toBe(C3);

    // Keep holding leaves stroke held and pixel unchanged
    await p1.locator('#unsent-keep').click();
    await expect(p1.locator('#unsent-clash')).toBeHidden();
    await expect(p1.locator('#unsent-text')).toContainText('1 thao tác');
    expect(fixture.bridge.bridge.store.getClip(projectId, 'Synth/Idle').revision).toBe(1);

    // Apply anyway overwrites with C2
    await p1.locator('#unsent-apply').click();
    await expect(p1.locator('#unsent-clash')).toBeVisible();
    await p1.locator('#unsent-force').click();
    await expect(p1.locator('#state')).toContainText('Cầu nối · r2');
    await expect(p1.locator('#unsent-apply')).toBeHidden();
    const afterForce = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Idle');
    expect(replay(fixture.sources['Synth/Idle'], draftFor(fixture.sources['Synth/Idle'], afterForce.edits)).pixels[0][1 * 8 + 1]).toBe(C2);

    // Part 2: Other window ERASES an existing pixel (4,2 which starts as C1) while p1 paints (4,2) with C4
    await expect(p2.locator('#state')).toContainText('Cầu nối · r2');
    const hold2 = await holdNextSave(p1);
    await p1.locator('#palette button').nth(3).click(); // C4
    await clickBoardPixel(p1, p1.locator('#board'), 4, 2);
    await hold2.sent;

    await p2.locator('[data-tool="erase"]').click();
    await clickBoardPixel(p2, p2.locator('#board'), 4, 2);
    await expect(p2.locator('#state')).toContainText('Cầu nối · r3');

    await hold2.release();
    await expect(p1.locator('#unsent-text')).toContainText('1 thao tác');

    await p1.locator('#unsent-apply').click();
    await expect(p1.locator('#unsent-clash')).toBeVisible();
    await expect(p1.locator('#unsent-clash-text')).toContainText('1 pixel');
    await expect(p1.locator('#unsent-clash-text')).toContainText('khung 1');

    // Erased pixel (0) must NOT be overwritten before the owner decides
    const duringEraseClash = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Idle');
    expect(duringEraseClash.revision).toBe(3);
    expect(replay(fixture.sources['Synth/Idle'], draftFor(fixture.sources['Synth/Idle'], duringEraseClash.edits)).pixels[0][2 * 8 + 4]).toBe(0);

    // Drop held stroke cleanly
    await p1.locator('#unsent-drop').click();
    await expect(p1.locator('#unsent-clash')).toBeHidden();
  } finally {
    await ctx1.close();
    await ctx2.close();
  }
});

test('A3: "Only non-clashing" keeps other window pixel, applies the rest, and one undo restores exact earlier draft', async ({ browser }) => {
  const ctx1 = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const ctx2 = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  try {
    const p1 = await ctx1.newPage();
    const p2 = await ctx2.newPage();
    await p1.goto(fixture.bridgeUrlWithToken);
    await p2.goto(fixture.bridgeUrlWithToken);
    await waitBridgeReady(p1);
    await waitBridgeReady(p2);

    await p1.locator('#clip').selectOption('Run');
    await p2.locator('#clip').selectOption('Run');
    const projectId = await p1.evaluate(() => sessionStorage.getItem('lumasprite.bridge.project') ?? 'default');
    const startRev = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Run').revision;

    // p1 draws a 2-pixel stroke across (0,0) and (1,0) in C2; hold its save
    const hold = await holdNextSave(p1);
    await p1.locator('#palette button').nth(1).click(); // C2
    await dragBoardPixels(p1, p1.locator('#board'), 0, 0, 1, 0);
    await hold.sent;

    // p2 paints ONLY (0,0) in C3
    await p2.locator('#palette button').nth(2).click(); // C3
    await clickBoardPixel(p2, p2.locator('#board'), 0, 0);
    await expect(p2.locator('#state')).toContainText(`Cầu nối · r${startRev + 1}`);

    await hold.release();
    await expect(p1.locator('#unsent-text')).toContainText('1 thao tác');
    await expect(p1.locator('#state')).toContainText(`Cầu nối · r${startRev + 1}`);

    const draftBefore = structuredClone(fixture.bridge.bridge.store.getClip(projectId, 'Synth/Run').edits);

    // Apply -> clash on (0,0) only -> choose "Chỉ áp phần không trùng"
    await p1.locator('#unsent-apply').click();
    await expect(p1.locator('#unsent-clash')).toBeVisible();
    await expect(p1.locator('#unsent-clash-text')).toContainText('1 pixel');
    await expect(p1.locator('#unsent-nonclash')).toBeEnabled();
    await p1.locator('#unsent-nonclash').click();

    await expect(p1.locator('#state')).toContainText(`Cầu nối · r${startRev + 2}`);
    await expect(p1.locator('#unsent-clash')).toBeHidden();

    const afterApply = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Run');
    const stateAfter = replay(fixture.sources['Synth/Run'], draftFor(fixture.sources['Synth/Run'], afterApply.edits));
    expect(stateAfter.pixels[0][0]).toBe(C3); // other window kept
    expect(stateAfter.pixels[0][1]).toBe(C2); // non-clashing applied

    // One undo returns exact earlier draft
    await p1.locator('#undo').click();
    await expect(p1.locator('#state')).toContainText(`Cầu nối · r${startRev + 3}`);
    const afterUndo = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Run');
    expect(afterUndo.edits).toEqual(draftBefore);
    const stateUndo = replay(fixture.sources['Synth/Run'], draftFor(fixture.sources['Synth/Run'], afterUndo.edits));
    expect(stateUndo.pixels[0][0]).toBe(C3);
    expect(stateUndo.pixels[0][1]).toBe(0);
  } finally {
    await ctx1.close();
    await ctx2.close();
  }
});

test('A3: same final colour is not a clash; old stored entry without base asks when pixel changed', async ({ browser }) => {
  const ctx1 = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const ctx2 = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  try {
    const p1 = await ctx1.newPage();
    const p2 = await ctx2.newPage();
    await p1.goto(fixture.bridgeUrlWithToken);
    await p2.goto(fixture.bridgeUrlWithToken);
    await waitBridgeReady(p1);
    await waitBridgeReady(p2);

    await p1.locator('#clip').selectOption('Wide');
    await p2.locator('#clip').selectOption('Wide');
    const projectId = await p1.evaluate(() => sessionStorage.getItem('lumasprite.bridge.project') ?? 'default');
    const startRev = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Wide').revision;

    // Same final colour: both paint (0,0) with C2 -> no clash, applies directly
    const hold = await holdNextSave(p1);
    await p1.locator('#palette button').nth(1).click(); // C2
    await clickBoardPixel(p1, p1.locator('#board'), 0, 0, 12, 8);
    await hold.sent;

    await p2.locator('#palette button').nth(1).click(); // C2
    await clickBoardPixel(p2, p2.locator('#board'), 0, 0, 12, 8);
    await expect(p2.locator('#state')).toContainText(`Cầu nối · r${startRev + 1}`);

    await hold.release();
    await expect(p1.locator('#unsent-text')).toContainText('1 thao tác');

    await p1.locator('#unsent-apply').click();
    await expect(p1.locator('#unsent-clash')).toBeHidden();
    await expect(p1.locator('#unsent-apply')).toBeHidden();

    // Old stored entry without base touching (0,0) (changed by earlier edit to C2) with C4 -> asks
    const hashPrefix = fixture.sources['Synth/Wide'].hash.slice(0, 16);
    await p1.evaluate(({ proj, hp, col }) => {
      const key = ['lumasprite-unsent', proj, 'Synth/Wide', hp, 'dead-window-1'].join('|');
      localStorage.setItem(key, JSON.stringify([{ op: 'paint', frame: 1, color: col, points: [[0, 0]], uid: 'legacy-1' }]));
    }, { proj: projectId, hp: hashPrefix, col: C4 });

    await p1.reload();
    await waitBridgeReady(p1);
    await p1.locator('#clip').selectOption('Wide');
    await expect(p1.locator('#unsent-text')).toContainText('1 thao tác');
    await p1.locator('#unsent-apply').click();
    await expect(p1.locator('#unsent-clash')).toBeVisible();
    await expect(p1.locator('#unsent-clash-text')).toContainText('1 pixel');
    await p1.locator('#unsent-drop').click();

    // Joint + time clashes are all-or-nothing
    const revBeforeJoint = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Wide').revision;
    await expect(p2.locator('#state')).toContainText(`Cầu nối · r${revBeforeJoint}`);
    const holdJoint = await holdNextSave(p1);
    await p1.locator('#nudge button[data-d="1,0"]').click(); // move handN (4,3)->(5,3)
    await holdJoint.sent;

    await p2.locator('#nudge button[data-d="0,1"]').click(); // move handN (4,3)->(4,4)
    await expect(p2.locator('#state')).toContainText(`Cầu nối · r${revBeforeJoint + 1}`);

    await holdJoint.release();
    await expect(p1.locator('#unsent-text')).toContainText('1 thao tác');
    await p1.locator('#unsent-apply').click();
    await expect(p1.locator('#unsent-clash')).toBeVisible();
    await expect(p1.locator('#unsent-clash-text')).toContainText('1 khớp');
    await expect(p1.locator('#unsent-nonclash')).toBeDisabled();
    await p1.locator('#unsent-drop').click();

    const holdTime = await holdNextSave(p1);
    await p1.locator('#ms').fill('150');
    await p1.locator('#timing').click();
    await holdTime.sent;

    await p2.locator('#ms').fill('200');
    await p2.locator('#timing').click();
    await expect(p2.locator('#state')).toContainText(`Cầu nối · r${revBeforeJoint + 2}`);

    await holdTime.release();
    await expect(p1.locator('#unsent-text')).toContainText('1 thao tác');
    await p1.locator('#unsent-apply').click();
    await expect(p1.locator('#unsent-clash')).toBeVisible();
    await expect(p1.locator('#unsent-clash-text')).toContainText('1 nhịp');
    await expect(p1.locator('#unsent-nonclash')).toBeDisabled();
    await p1.locator('#unsent-drop').click();
  } finally {
    await ctx1.close();
    await ctx2.close();
  }
});

test('A4: download held strokes when bridge unreachable, load into fresh localStorage once, reject invalid files', async ({ browser }) => {
  const ctx1 = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const ctx2 = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  try {
    const p1 = await ctx1.newPage();
    await p1.goto(fixture.bridgeUrlWithToken);
    await waitBridgeReady(p1);
    await p1.locator('#clip').selectOption('Combo');

    // Simulate bridge unreachable on save -> bar tells owner to download
    await p1.route('**/clips/save', route => route.abort('connectionrefused'));
    await p1.locator('#palette button').nth(1).click(); // C2
    await clickBoardPixel(p1, p1.locator('#board'), 2, 2);
    await expect(p1.locator('#unsent-text')).toContainText('Tải nét về');
    await expect(p1.locator('#unsent-download')).toBeVisible();

    const dlPromise = p1.waitForEvent('download');
    await p1.locator('#unsent-download').click();
    const dl = await dlPromise;
    expect(dl.suggestedFilename()).toBe('Synth-Combo.unsent.json');
    const dlPath = await dl.path();
    expect(dlPath).toBeTruthy();
    const exportedRaw = readFileSync(dlPath!, 'utf8');
    const exportedJson = JSON.parse(exportedRaw) as { version: number; project: string; clip: string; hash: string; strokes: unknown[] };
    expect(exportedJson.version).toBe(1);
    expect(exportedJson.clip).toBe('Synth/Combo');
    expect(exportedJson.hash).toBe(fixture.sources['Synth/Combo'].hash);
    expect(exportedJson.strokes.length).toBe(1);

    // Open fresh context (empty localStorage, nothing held) -> "Nạp nét" is reachable
    const p2 = await ctx2.newPage();
    await p2.goto(fixture.bridgeUrlWithToken);
    await waitBridgeReady(p2);
    await p2.locator('#clip').selectOption('Combo');
    await expect(p2.locator('#unsent-import-label')).toBeVisible();
    await expect(p2.locator('#unsent-apply')).toBeHidden();

    // Refuse broken JSON
    await p2.locator('#unsent-import').setInputFiles({
      name: 'broken.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{not valid json'),
    });
    await expect(p2.locator('#notice')).toHaveClass(/bad/);
    await expect(p2.locator('#unsent-apply')).toBeHidden();

    // Refuse wrong clip
    await p2.locator('#unsent-import').setInputFiles({
      name: 'wrong-clip.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ ...exportedJson, clip: 'Synth/Idle' })),
    });
    await expect(p2.locator('#notice')).toHaveClass(/bad/);
    await expect(p2.locator('#notice')).toContainText('clip');
    await expect(p2.locator('#unsent-apply')).toBeHidden();

    // Refuse wrong hash
    await p2.locator('#unsent-import').setInputFiles({
      name: 'wrong-hash.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ ...exportedJson, hash: 'hash-wrong' })),
    });
    await expect(p2.locator('#notice')).toHaveClass(/bad/);
    await expect(p2.locator('#notice')).toContainText('hash');
    await expect(p2.locator('#unsent-apply')).toBeHidden();

    // Refuse wrong project
    await p2.locator('#unsent-import').setInputFiles({
      name: 'wrong-project.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ ...exportedJson, project: 'other-project' })),
    });
    await expect(p2.locator('#notice')).toHaveClass(/bad/);
    await expect(p2.locator('#notice')).toContainText('dự án khác');
    await expect(p2.locator('#unsent-apply')).toBeHidden();

    // Refuse file over 20 MB
    await p2.locator('#unsent-import').setInputFiles({
      name: 'too-big.json',
      mimeType: 'application/json',
      buffer: Buffer.alloc(20 * 1024 * 1024 + 10, ' '),
    });
    await expect(p2.locator('#notice')).toHaveClass(/bad/);
    await expect(p2.locator('#notice')).toContainText('20 MB');
    await expect(p2.locator('#unsent-apply')).toBeHidden();

    // Refuse file whose stroke has no uid (defect 7)
    await p2.locator('#unsent-import').setInputFiles({
      name: 'no-uid.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({
        ...exportedJson,
        strokes: [{ frame: 1, op: 'paint', color: C2, points: [[2, 2]] }],
      })),
    });
    await expect(p2.locator('#notice')).toHaveClass(/bad/);
    await expect(p2.locator('#notice')).toContainText(/uid/i);
    await expect(p2.locator('#unsent-apply')).toBeHidden();

    // Load valid exported file -> 1 stroke held
    await p2.locator('#unsent-import').setInputFiles({
      name: 'Synth-Combo.unsent.json',
      mimeType: 'application/json',
      buffer: Buffer.from(exportedRaw),
    });
    await expect(p2.locator('#notice')).toContainText('Đã nạp 1 thao tác');
    await expect(p2.locator('#unsent-text')).toContainText('1 thao tác');
    await expect(p2.locator('#unsent-apply')).toBeVisible();

    // Loading the same file again waits for import completion and does NOT duplicate held stroke
    await p2.locator('#unsent-import').setInputFiles({
      name: 'Synth-Combo.unsent.json',
      mimeType: 'application/json',
      buffer: Buffer.from(exportedRaw),
    });
    await expect(p2.locator('#notice')).toContainText('đã được lưu hoặc đang giữ');
    await expect(p2.locator('#unsent-text')).toContainText('1 thao tác');

    // Apply via A3 flow -> saved to bridge
    await p2.locator('#unsent-apply').click();
    await expect(p2.locator('#unsent-apply')).toBeHidden();
    const projectId = await p2.evaluate(() => sessionStorage.getItem('lumasprite.bridge.project') ?? 'default');
    await expect.poll(() => {
      const c = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Combo');
      return replay(fixture.sources['Synth/Combo'], draftFor(fixture.sources['Synth/Combo'], c.edits)).pixels[0][2 * 8 + 2];
    }).toBe(C2);

    // Loading the same file AFTER it was saved waits for import completion and does NOT add it again
    await p2.locator('#unsent-import').setInputFiles({
      name: 'Synth-Combo.unsent.json',
      mimeType: 'application/json',
      buffer: Buffer.from(exportedRaw),
    });
    await expect(p2.locator('#notice')).toContainText('đã được lưu hoặc đang giữ');
    await expect(p2.locator('#unsent-apply')).toBeHidden();
  } finally {
    await ctx1.close();
    await ctx2.close();
  }
});

test('A2 button: manual code step with untried fallback confirms once, calls /fallback, and shows server errors', async ({ page }) => {
  await page.goto(fixture.bridgeUrlWithToken);
  await waitBridgeReady(page);
  await page.locator('#clip').selectOption('Run');

  // Create a manual-code step on Claude with Codex as fallback
  await page.locator('[aria-label="Kênh bước 1"]').selectOption('code');
  await page.locator('[data-step-fb="0:codex"]').click();
  await page.locator('#ap-instruction').fill('Thử chuyển mã sang dự phòng');
  await page.locator('#ap-send').click();

  // Button "Chuyển sang Codex" is shown
  const fbBtn = page.getByRole('button', { name: 'Chuyển sang Codex' });
  await expect(fbBtn).toBeVisible();

  // First click asks for confirmation because old code stops working
  await fbBtn.click();
  await expect(page.locator('#agent-panel')).toContainText('Mã yêu cầu cũ');
  const confirmBtn = page.getByRole('button', { name: 'Xác nhận chuyển' });
  await expect(confirmBtn).toBeVisible();

  // Simulate server error first -> error message shown
  let failOnce = true;
  await page.route('**/steps/*/fallback', async route => {
    if (failOnce) {
      failOnce = false;
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Không thể chuyển thử nghiệm', code: 'NO_FALLBACK' }),
      });
      return;
    }
    await route.continue();
  });

  await confirmBtn.click();
  await expect(page.locator('#agent-panel')).toContainText('Không thể chuyển thử nghiệm');

  // Confirm again -> real POST /fallback runs Codex and completes
  await confirmBtn.click();
  await page.unroute('**/steps/*/fallback');
  await expect(page.locator('#agent-panel')).toContainText('2 lô, 3 px');
  await expect(page.getByRole('button', { name: 'Chuyển sang Codex' })).toHaveCount(0);
});

test('defects 3, 4 & 9: stale choice behind Undo is rechecked; 409 on non-clashing restores original; one undo reverts 3 mixed edits', async ({ browser }) => {
  const ctx1 = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const ctx2 = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  try {
    const p1 = await ctx1.newPage();
    const p2 = await ctx2.newPage();
    await p1.goto(fixture.bridgeUrlWithToken);
    await p2.goto(fixture.bridgeUrlWithToken);
    await waitBridgeReady(p1);
    await waitBridgeReady(p2);

    await p1.locator('#clip').selectOption('Idle');
    await p2.locator('#clip').selectOption('Idle');
    const projectId = await p1.evaluate(() => sessionStorage.getItem('lumasprite.bridge.project') ?? 'default');

    // Start from a clean paint on (0,0) in C3 by p2, then hold a 2-pixel stroke (0,0)+(1,0) in C2 by p1
    const baseRev = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Idle').revision;
    const hold = await holdNextSave(p1);
    await p1.locator('#palette button').nth(1).click(); // C2
    await dragBoardPixels(p1, p1.locator('#board'), 0, 0, 1, 0);
    await hold.sent;

    await p2.locator('#palette button').nth(2).click(); // C3
    await clickBoardPixel(p2, p2.locator('#board'), 0, 0);
    await expect(p2.locator('#state')).toContainText(`Cầu nối · r${baseRev + 1}`);
    await hold.release();
    await expect(p1.locator('#unsent-text')).toContainText('1 thao tác');
    await expect(p1.locator('#state')).toContainText(`Cầu nối · r${baseRev + 1}`);

    // Defect 3: open clash choice on r(baseRev+1), then start a delayed Undo and click "Chỉ áp phần không trùng" BEFORE Undo returns.
    await p1.locator('#unsent-apply').click();
    await expect(p1.locator('#unsent-clash')).toBeVisible();

    let undoSent!: () => void;
    const undoSentP = new Promise<void>(r => { undoSent = r; });
    let releaseUndo!: () => void;
    const undoGate = new Promise<void>(r => { releaseUndo = r; });
    let undoDone!: () => void;
    const undoDoneP = new Promise<void>(r => { undoDone = r; });
    const undoHandler = async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
      undoSent();
      await undoGate;
      await route.continue();
      undoDone();
    };
    await p1.route('**/clips/undo', undoHandler);
    await p1.locator('#undo').click();
    await undoSentP;
    // Click non-clashing while Undo is still inflight
    await p1.locator('#unsent-nonclash').click();
    releaseUndo();
    await undoDoneP;
    await p1.unroute('**/clips/undo', undoHandler);

    // Undo moved revision to baseRev+2; the stale choice MUST NOT have saved onto baseRev+2 (stroke stays held!)
    await expect(p1.locator('#state')).toContainText(`Cầu nối · r${baseRev + 2}`);
    await expect(p1.locator('#unsent-text')).toContainText('1 thao tác');
    expect(fixture.bridge.bridge.store.getClip(projectId, 'Synth/Idle').revision).toBe(baseRev + 2);

    // Defect 4: re-create clash on (0,0) via p2, choose "Chỉ áp phần không trùng", and inject a 409 from p2 racing.
    await p2.locator('#palette button').nth(2).click(); // C3
    await clickBoardPixel(p2, p2.locator('#board'), 0, 0);
    await expect(p1.locator('#state')).toContainText(`Cầu nối · r${baseRev + 3}`);

    await p1.locator('#unsent-apply').click();
    await expect(p1.locator('#unsent-clash')).toBeVisible();

    let raceOnce = true;
    const raceHandler = async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
      if (raceOnce) {
        raceOnce = false;
        const latest = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Idle');
        // Another window undoes (0,0) and paints (5,5), causing 409 on p1's non-clashing save
        fixture.bridge.bridge.saveClip(projectId, 'Synth/Idle', latest.revision, [
          ...latest.edits.slice(0, -1),
          { frame: 1, op: 'paint', color: C4, points: [[5, 5]] },
        ]);
      }
      await route.continue();
    };
    await p1.route('**/clips/save', raceHandler);
    await p1.locator('#unsent-nonclash').click();
    await expect(p1.locator('#state')).toContainText(`Cầu nối · r${baseRev + 4}`);
    await p1.unroute('**/clips/save', raceHandler);

    // Because 409 happened, the ORIGINAL 2-pixel stroke (both (0,0) and (1,0)) must still be held!
    // Now (0,0) is back to 0 (no clash!), so applying applies BOTH (0,0) and (1,0) in C2!
    await expect(p1.locator('#unsent-text')).toContainText('1 thao tác');
    await p1.locator('#unsent-apply').click();
    await expect(p1.locator('#unsent-apply')).toBeHidden();
    await expect(p1.locator('#state')).toContainText(`Cầu nối · r${baseRev + 5}`);
    const afterRecover = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Idle');
    const recState = replay(fixture.sources['Synth/Idle'], draftFor(fixture.sources['Synth/Idle'], afterRecover.edits));
    expect(recState.pixels[0][0]).toBe(C2); // original (0,0) was NOT lost!
    expect(recState.pixels[0][1]).toBe(C2);

    // Defect 9: batch of 3 mixed edits (paint + joint + time) held together, reapplied, and ONE undo restores exact draft
    const preMixedClip = structuredClone(fixture.bridge.bridge.store.getClip(projectId, 'Synth/Idle'));
    const preMixedJoints = replay(fixture.sources['Synth/Idle'], draftFor(fixture.sources['Synth/Idle'], preMixedClip.edits)).motion.frames[0].joints;
    await p1.route('**/clips/save', route => route.abort('connectionrefused'));
    await p1.locator('#palette button').nth(3).click(); // C4
    await clickBoardPixel(p1, p1.locator('#board'), 6, 1);
    await p1.locator('#nudge button[data-d="1,0"]').click();
    await p1.locator('#ms').fill('160');
    await p1.locator('#timing').click();
    await expect(p1.locator('#unsent-text')).toContainText('3 thao tác');
    await p1.unroute('**/clips/save');

    await p1.locator('#unsent-apply').click();
    await expect(p1.locator('#unsent-apply')).toBeHidden();
    await expect(p1.locator('#state')).toContainText(`Cầu nối · r${preMixedClip.revision + 1}`);
    const afterMixed = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Idle');
    const mixedState = replay(fixture.sources['Synth/Idle'], draftFor(fixture.sources['Synth/Idle'], afterMixed.edits));
    expect(mixedState.pixels[0][1 * 8 + 6]).toBe(C4);
    expect(mixedState.motion.frames[0].ms).toBe(160);
    expect(mixedState.motion.frames[0].joints).not.toEqual(preMixedJoints);

    await p1.locator('#undo').click();
    await expect(p1.locator('#state')).toContainText(`Cầu nối · r${preMixedClip.revision + 2}`);
    const afterOneUndo = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Idle');
    expect(afterOneUndo.edits).toEqual(preMixedClip.edits);
  } finally {
    await ctx1.close();
    await ctx2.close();
  }
});

test('a window that loses the race to create the project still connects', async ({ page }) => {
  await page.goto(fixture.bridgeUrlWithToken);
  await waitBridgeReady(page);
  // The next load sees no project yet, as when two windows open at the same moment. Its create then meets the real one.
  await page.route('**/api/projects', route => route.request().method() === 'GET'
    ? route.fulfill({ status: 200, contentType: 'application/json', body: '{"projects":[]}' }) : route.continue());
  const refused = page.waitForResponse(r => r.url().endsWith('/api/projects') && r.status() === 409);
  await page.reload();
  await refused;
  await expect(page.locator('#state')).toContainText('Cầu nối');
});
