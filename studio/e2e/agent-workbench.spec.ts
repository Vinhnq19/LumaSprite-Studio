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

async function dragBoardBox(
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

test('Studio main page header has "Chỉnh animation" link to /animation', async ({ page }) => {
  await page.goto('/');
  const link = page.locator('#open-animation-workbench');
  await expect(link).toBeVisible();
  await expect(link).toHaveText('Chỉnh animation');
  await expect(link).toHaveAttribute('href', '/animation');
});

test('offline file:// page edits, undoes, exports PNG/JSON, and reports bridge off', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(fixture.fileUrl);
  await expect(page.locator('#agent-panel')).toContainText('Cầu nối agent đang tắt');
  await expect(page.locator('#read')).toContainText('Khung 1 /');

  // Select Run clip (6 frames), paint pixel, undo, redo, timing, export sheet PNG and JSON
  await page.locator('#clip').selectOption('Run');
  await page.locator('[data-tool="pen"]').click();
  await clickBoardPixel(page, page.locator('#board'), 0, 0);
  await expect(page.locator('#delta')).toContainText('1 px đổi');
  await expect(page.locator('#state')).toContainText('Chưa lưu');

  await page.locator('#undo').click();
  await expect(page.locator('#delta')).toContainText('0 px đổi');
  await page.locator('#redo').click();
  await expect(page.locator('#delta')).toContainText('1 px đổi');

  await page.locator('#ms').fill('150');
  await page.locator('#timing').click();
  await expect(page.locator('#read')).toContainText('150 ms');

  const pngDl = page.waitForEvent('download');
  await page.locator('#png').click();
  expect((await pngDl).suggestedFilename()).toBe('Synth-Run.sheet.png');

  const jsonDl = page.waitForEvent('download');
  await page.locator('#save').click();
  expect((await jsonDl).suggestedFilename()).toBe('Synth-Run.draft.json');
  expect(errors).toEqual([]);
});

test('T14 controls work with bridge ON, remembered regions survive seek, and locks work on erased pixels', async ({ page }) => {
  await page.goto(fixture.bridgeUrlWithToken);
  await expect(page.locator('#agent-panel')).toContainText('Agent khả dụng');
  expect(page.url()).not.toContain('#token=');
  const storedToken = await page.evaluate(() => sessionStorage.getItem('lumasprite.bridge.token'));
  expect(storedToken).toBe(fixture.bridge.token);

  await page.locator('#clip').selectOption('Idle');

  // T14 controls with bridge ON: joint nudge, region shift, eyedropper, timing, undo, redo, export
  await page.locator('#nudge button[data-d="1,0"]').click();
  await expect(page.locator('#coord')).toContainText('5 , 3');
  await expect(page.locator('#state')).toContainText('Cầu nối · r1');

  await page.locator('#undo').click();
  await expect(page.locator('#coord')).toContainText('4 , 3');
  await page.locator('#redo').click();
  await expect(page.locator('#coord')).toContainText('5 , 3');
  await page.locator('#undo').click();

  await page.locator('#ms').fill('140');
  await page.locator('#timing').click();
  await expect(page.locator('#read')).toContainText('140 ms');
  await page.locator('#undo').click();

  // Remember region on frame 3 & frame 4
  await page.locator('#strip button').nth(2).click();
  await expect(page.locator('#read')).toContainText('Khung 3 / 4');
  await page.locator('[data-tool="box"]').click();
  await dragBoardBox(page, page.locator('#board'), 2, 2, 5, 5);
  await page.locator('#remember-region').click();
  await expect(page.locator('#remember-count')).toContainText('Đã nhớ 1 vùng');

  await page.locator('#strip button').nth(3).click();
  await dragBoardBox(page, page.locator('#board'), 2, 2, 5, 5);
  await page.locator('#remember-region').click();
  await expect(page.locator('#remember-count')).toContainText('Đã nhớ 2 vùng');

  // Lock an empty/erased pixel on frame 1 using Khóa pixel
  await page.locator('#strip button').nth(0).click();
  await page.locator('[data-tool="lock"]').click();
  await clickBoardPixel(page, page.locator('#board'), 6, 6);

  await expect(page.locator('#area')).toHaveText('');
  await expect(page.locator('#ap-handover-preview')).toContainText('Khung 3: [2,2,5,5]');
  await expect(page.locator('#ap-handover-preview')).toContainText('Khung 4: [2,2,5,5]');
  await expect(page.locator('#ap-handover-preview')).toContainText('Pixel đã khóa: 1');

  // Typing Space inside panel instruction does NOT start playback
  await page.locator('#ap-instruction').fill('Sửa áo choàng');
  await page.locator('#ap-instruction').press('Space');
  await expect(page.locator('#play')).toContainText('▶ Phát');

  const pngDl = page.waitForEvent('download');
  await page.locator('#png').click();
  expect((await pngDl).suggestedFilename()).toBe('Synth-Idle.sheet.png');
});

test('live batch before end, live accept guard, Dừng nhận keeps job running, multi-line safe, 409 re-review, accept & single undo', async ({ page }) => {
  await page.goto(fixture.bridgeUrlWithToken);
  await page.locator('#clip').selectOption('Run');
  await expect(page.locator('#ap-send')).toBeVisible();

  fixture.holdNextLiveJob();
  await page.locator('#ap-instruction').fill('Vẽ thêm chi tiết khung 1');
  await page.locator('#ap-send').click();

  // Multi-line HTML-like progress rendered as text, never HTML
  await expect(page.locator('#agent-panel')).toContainText('1 lô, 2 px');
  await expect(page.locator('#agent-panel')).toContainText('<img src=x onerror=window.__xss=1><b>Dòng 2</b>');
  expect(await page.evaluate(() => (window as unknown as { __xss?: unknown }).__xss)).toBeUndefined();
  expect(await page.locator('#agent-panel img, #agent-panel b').count()).toBe(0);
  await expect(page.locator('#proposal-preview-wrap')).toBeVisible();

  // Live candidate cannot be accepted until done or cancelled
  await page.locator('[data-ap-tab="xem-de-xuat"]').click();
  await expect(page.locator('#ap-accept')).toBeDisabled();
  await expect(page.locator('#ap-accept')).toHaveText('Chấp nhận (chờ xong hoặc Hủy)');

  // "Dừng nhận" stops previewing live batches without stopping the job
  await page.locator('[data-ap-tab="theo-doi"]').click();
  await page.getByRole('button', { name: 'Dừng nhận' }).first().click();
  await expect(page.locator('#proposal-preview-wrap')).toBeHidden();
  await expect(page.locator('#agent-panel')).toContainText('đang chạy');
  await page.getByRole('button', { name: 'Tiếp tục nhận' }).first().click();

  const projectId = await page.evaluate(() => sessionStorage.getItem('lumasprite.bridge.project') ?? 'default');
  expect(fixture.bridge.bridge.store.getClip(projectId, 'Synth/Run').edits).toEqual([]);

  // Owner paints [7,7] and erases [4,2] during running job
  await page.locator('#palette button').nth(3).click();
  await clickBoardPixel(page, page.locator('#board'), 7, 7);
  await page.locator('[data-tool="erase"]').click();
  await clickBoardPixel(page, page.locator('#board'), 4, 2);
  await expect(page.locator('#state')).toContainText('Cầu nối · r2');

  // Changing clip keeps tracking job, reload reconnects
  await page.locator('#clip').selectOption('Idle');
  await expect(page.locator('#agent-panel')).toContainText('Synth/Run');
  await page.reload();
  await page.locator('[data-ap-tab="theo-doi"]').click();
  await expect(page.locator('#agent-panel')).toContainText('1 lô, 2 px');

  // Release live job -> 2 lô, 3 px -> open Xem đề xuất
  fixture.releaseLiveJob();
  await expect(page.locator('#agent-panel')).toContainText('2 lô, 3 px');
  await page.locator('#clip').selectOption('Run');
  await page.locator('[data-ap-tab="theo-doi"]').click();
  await page.locator('.ap-body').getByRole('button', { name: 'Xem đề xuất' }).first().click();
  await expect(page.locator('#ap-accept')).toBeEnabled();

  // Trigger real bridge 409 STALE_REVISION on Chấp nhận -> shows fresh plan and asks owner to look again
  let bumped = false;
  await page.route('**/merge/accept', async route => {
    if (!bumped) {
      bumped = true;
      const latest = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Run');
      fixture.bridge.bridge.saveClip(projectId, 'Synth/Run', latest.revision, [
        ...latest.edits,
        { frame: 2, op: 'paint', color: C2, points: [[6, 6]] },
      ]);
    }
    await route.continue();
  });
  await page.locator('#ap-accept').click();
  await page.unroute('**/merge/accept');
  await expect(page.locator('#ap-reconfirm-card')).toBeVisible();
  await expect(page.locator('#ap-review-error')).toContainText('đã thay đổi');
  await expect(page.locator('#ap-accept')).toBeDisabled();

  // Owner reviews & acknowledges fresh plan, then accepts
  await page.locator('#ap-ack-recompute').click();
  await expect(page.locator('#ap-accept')).toBeEnabled();
  await page.locator('#ap-accept').click();

  await expect.poll(() => fixture.bridge.bridge.store.getClip(projectId, 'Synth/Run').edits.length).toBeGreaterThan(3);
  const afterAccept = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Run');
  const stateAfter = replay(fixture.sources['Synth/Run'], draftFor(fixture.sources['Synth/Run'], afterAccept.edits));
  expect(stateAfter.pixels[0][7 * 8 + 7]).toBe(C4);
  expect(stateAfter.pixels[0][2 * 8 + 4]).toBe(0);
  expect(stateAfter.pixels[0][0]).toBe(C3);
  expect(stateAfter.pixels[0][8]).toBe(C3);
  expect(stateAfter.pixels[0][16]).toBe(C3);

  // One undo returns exact previous edits
  await page.locator('#undo').click();
  await expect.poll(() => fixture.bridge.bridge.store.getClip(projectId, 'Synth/Run').edits.length).toBe(3);
  const afterUndo = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Run');
  const stateUndo = replay(fixture.sources['Synth/Run'], draftFor(fixture.sources['Synth/Run'], afterUndo.edits));
  expect(stateUndo.pixels[0][7 * 8 + 7]).toBe(C4);
  expect(stateUndo.pixels[0][2 * 8 + 4]).toBe(0);
  expect(stateUndo.pixels[0][0]).toBe(0);
});

test('parallel compose takes frames 3-4 from B and 5 from C, steps seams, and accepts', async ({ page }) => {
  await page.goto(fixture.bridgeUrlWithToken);
  await page.locator('#clip').selectOption('Run');
  for (const fIdx of [2, 3, 4]) {
    await page.locator('#strip button').nth(fIdx).click();
    await page.locator('[data-tool="box"]').click();
    await dragBoardBox(page, page.locator('#board'), 3, 3, 5, 5);
    await page.locator('#remember-region').click();
  }

  await expect(page.locator('#ap-scope-preset')).toHaveValue('regions');
  await page.locator('#ap-scope-preset').selectOption('all');
  await expect(page.locator('[data-whole-frame-warning]')).toContainText('1, 2, 6');

  await page.locator('#ap-mode').selectOption('parallel');
  await page.getByRole('button', { name: '+ Thêm bước' }).click();
  await page.locator('#ap-instruction').fill('Thử 3 phương án song song');
  await page.locator('#ap-send').click();

  await expect(page.locator('.ap-body').getByRole('button', { name: 'Ghép phương án' }).first()).toBeVisible();
  await page.locator('.ap-body').getByRole('button', { name: 'Ghép phương án' }).first().click();

  await expect(page.locator('[data-seam-frame="2"]')).toBeVisible();
  await expect(page.locator('[data-seam-frame="6"]')).toBeVisible();
  await page.locator('[data-seam-frame="2"]').click();
  await expect(page.locator('#read')).toContainText('Khung 2 / 6');

  await page.locator('#ap-compose-review').click();
  await expect(page.locator('#ap-accept')).toBeEnabled();
  await page.locator('#ap-accept').click();

  const projectId = await page.evaluate(() => sessionStorage.getItem('lumasprite.bridge.project') ?? 'default');
  await expect.poll(() => {
    const c = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Run');
    return replay(fixture.sources['Synth/Run'], draftFor(fixture.sources['Synth/Run'], c.edits)).pixels[2][3 * 8 + 3];
  }).toBe(C3);

  const clipRec = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Run');
  const composed = replay(fixture.sources['Synth/Run'], draftFor(fixture.sources['Synth/Run'], clipRec.edits));
  expect(composed.pixels[0][0]).toBe(C2);
  expect(composed.pixels[1][0]).toBe(C2);
  expect(composed.pixels[2][3 * 8 + 3]).toBe(C3);
  expect(composed.pixels[2][3 * 8 + 4]).toBe(C1);
  expect(composed.pixels[3][3 * 8 + 3]).toBe(C3);
  expect(composed.pixels[4][4 * 8 + 4]).toBe(C4);
  expect(composed.pixels[4][4 * 8 + 3]).toBe(0);
});

test('free structure 10-frame candidate on 8-frame clip: unmatched flags, manual pair + region take, and whole variant accept', async ({ page }) => {
  await page.goto(fixture.bridgeUrlWithToken);
  await page.locator('#clip').selectOption('Combo');
  await expect(page.locator('#read')).toContainText('Khung 1 / 8');

  // Job 1: Free structure region take with explicit pair (base 7 -> free 10)
  await page.locator('#ap-receive').selectOption('review');
  await page.locator('#ap-structure').selectOption('free');
  await page.locator('#ap-instruction').fill('Tạo 10 khung tự do');
  await page.locator('#ap-send').click();

  await expect(page.locator('#agent-panel')).toContainText('10 khung tự do');
  await page.locator('.ap-body').getByRole('button', { name: 'Xem đề xuất' }).first().click();

  // Base frames 7 & 8 (follow) and free frame 10 (flourish) are flagged as unmatched
  await expect(page.locator('[data-unmatched-base="7"]')).toContainText('Chưa khớp pha');
  await expect(page.locator('[data-unmatched-base="8"]')).toContainText('Chưa khớp pha');
  await expect(page.locator('[data-unmatched-free="10"]')).toContainText('Chưa khớp pha');

  // Pair base frame 7 -> free frame 10 by hand, take custom region [1,1,2,2] via real API
  await page.locator('[data-free-pair="7"]').selectOption('10');
  await page.locator('#ap-free-region-sel').selectOption('custom');
  await page.locator('#ap-free-custom-rect').fill('1,1,2,2');
  await page.locator('#ap-free-take-region').click();

  await expect(page.locator('#ap-accept')).toBeEnabled();
  await page.locator('#ap-accept').click();

  const projectId = await page.evaluate(() => sessionStorage.getItem('lumasprite.bridge.project') ?? 'default');
  await expect.poll(() => fixture.bridge.bridge.store.getClip(projectId, 'Synth/Combo').edits.length).toBeGreaterThan(0);
  const comboClip = fixture.bridge.bridge.store.getClip(projectId, 'Synth/Combo');
  const comboAfter = replay(fixture.sources['Synth/Combo'], draftFor(fixture.sources['Synth/Combo'], comboClip.edits));
  expect(comboAfter.pixels[0][1 * 8 + 1]).toBe(C4);
  expect(comboAfter.pixels[6][2 * 8 + 2]).toBe(C3);

  // Job 2: Whole 10-frame free variant accept (stored as variant, downloadable)
  await page.locator('[data-ap-tab="giao-viec"]').click();
  await page.locator('#ap-receive').selectOption('review');
  await page.locator('#ap-structure').selectOption('free');
  await page.locator('#ap-instruction').fill('Lưu nguyên biến thể 10 khung');
  await page.locator('#ap-send').click();

  await expect(page.locator('.ap-body').getByRole('button', { name: 'Xem đề xuất' }).first()).toBeVisible();
  await page.locator('.ap-body').getByRole('button', { name: 'Xem đề xuất' }).first().click();
  await expect(page.locator('#ap-accept')).toHaveText('Chấp nhận cả biến thể');
  await page.locator('#ap-accept').click();

  await expect(page.locator('#ap-stored-variants')).toContainText('10 khung');
  const variants = fixture.bridge.bridge.listVariants(projectId);
  expect(variants.length).toBe(1);
  expect(variants[0].frames.length).toBe(10);

  const varDl = page.waitForEvent('download');
  await page.locator(`[data-variant-png="${variants[0].id}"]`).click();
  expect((await varDl).suggestedFilename()).toContain('.sheet.png');
});

test('closing window in middle of 3-step roles job finishes in background and reopen shows result without duplicate runs', async ({ browser }) => {
  fixture.resetRunCounts();
  fixture.holdRolesStep2();

  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page1 = await ctx.newPage();
  await page1.goto(fixture.bridgeUrlWithToken);
  await page1.locator('#clip').selectOption('Idle');

  await page1.locator('#ap-mode').selectOption('roles');
  await page1.getByRole('button', { name: '+ Thêm bước' }).click();
  await page1.locator('#ap-instruction').fill('Chạy 3 bước phân vai qua đóng cửa sổ');
  await page1.locator('#ap-send').click();

  // Wait until step 1 is done and step 2 is running
  await expect(page1.locator('#agent-panel')).toContainText('Bước 2 đang chạy nền');
  await page1.close();

  // Release step 2 while no window is open so step 2 and step 3 complete in background
  fixture.releaseRolesStep2();
  await expect.poll(() => fixture.runCounts().antigravity).toBe(1);

  // Reopen in a fresh window and verify finished job & single run per step
  const page2 = await ctx.newPage();
  await page2.goto(fixture.bridgeUrlWithToken);
  await page2.locator('[data-ap-tab="theo-doi"]').click();
  await expect(page2.locator('#agent-panel')).toContainText('3 lô, 3 px · đầy đủ');
  expect(fixture.runCounts()).toEqual({ claude: 1, codex: 1, antigravity: 1 });
  await ctx.close();
});

test('manual code step displays commands, wrong code shows error, and layout holds at 1360 and 920', async ({ page }) => {
  await page.goto(fixture.bridgeUrlWithToken);

  await page.setViewportSize({ width: 1360, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);

  await page.setViewportSize({ width: 920, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await expect(page.locator('#agent-panel')).toBeVisible();

  await page.setViewportSize({ width: 1360, height: 900 });
  await page.locator('[aria-label="Kênh bước 1"]').selectOption('code');
  await page.locator('#ap-instruction').fill('Chạy thủ công');
  await page.locator('#ap-send').click();

  await expect(page.locator('#agent-panel')).toContainText('Chuyển giao thủ công');
  await expect(page.locator('#agent-panel')).toContainText('node scripts/studio-bridge.ts fetch ');
  await expect(page.locator('#agent-panel')).toContainText('node scripts/studio-bridge.ts submit ');

  await page.locator('#ap-manual-code').fill('BAD-CODE-999');
  await page.locator('#ap-code-fetch').click();
  await expect(page.locator('#ap-manual-error')).toContainText('Mã yêu cầu không hợp lệ');
});

test('Real-runs Items 5-8: defaults, unusable channel rules, CLI model select, region scope warning, Vietnamese telemetry', async ({ page }) => {
  try {
    fixture.setUsable({ claude: false, codex: true, antigravity: true });
    await page.goto(fixture.bridgeUrlWithToken);
    await page.locator('#clip').selectOption('Run');

    // Item 5: first usable agent (codex) selected by default; fallback empty; unusable (claude) disabled in Trực tiếp, enabled in Mã yêu cầu.
    const agentSel = page.locator('[data-step-agent="0"]');
    await expect(agentSel).toHaveValue('codex');
    await expect(page.locator('[data-step-fb^="0:"].active')).toHaveCount(0);
    const claudeOpt = agentSel.locator('option[value="claude"]');
    await expect(claudeOpt).toContainText('không dùng được');
    await expect(claudeOpt).toBeDisabled();

    await page.locator('[aria-label="Kênh bước 1"]').selectOption('code');
    await expect(claudeOpt).toBeEnabled();
    await agentSel.selectOption('claude');
    await expect(agentSel).toHaveValue('claude');
    await page.locator('[aria-label="Kênh bước 1"]').selectOption('direct');
    await expect(agentSel).toHaveValue('codex');

    // Item 6: model select from Detection.models with "Mặc định của CLI" first, passes selected model.
    const modelSel = page.locator('[data-step-model="0"]');
    await expect(modelSel.locator('option').first()).toHaveText('Mặc định của CLI');
    await expect(modelSel.locator('option').first()).toHaveAttribute('value', '');
    await expect(modelSel.locator('option[value="gpt-5.4"]')).toBeAttached();
    await modelSel.selectOption('gpt-5.4');

    // Item 7: default scope without regions is 'all', whole-frame warning names 1..6; remembering a region switches to 'regions'.
    await expect(page.locator('#ap-scope-preset')).toHaveValue('all');
    await expect(page.locator('[data-whole-frame-warning]')).toContainText('1, 2, 3, 4, 5, 6');
    await page.locator('#strip button').nth(0).click();
    await page.locator('[data-tool="box"]').click();
    await dragBoardBox(page, page.locator('#board'), 1, 1, 2, 2);
    await page.locator('#remember-region').click();
    await expect(page.locator('#ap-scope-preset')).toHaveValue('regions');
    await expect(page.locator('[data-whole-frame-warning]')).toHaveCount(0);

    // Item 8a: Running shows Vietnamese state, live thinking timer, unreadable line count; model forwarded to CLI.
    fixture.setBehavior('unreadable-and-activity');
    fixture.holdNextLiveJob();
    await page.locator('#ap-instruction').fill('Kiểm tra tín hiệu và dòng lỗi');
    await page.locator('#ap-send').click();

    await expect(page.locator('#agent-panel')).toContainText('đang chạy');
    await expect(page.locator('[data-activity-attempt]').first()).toContainText('đang suy nghĩ, tín hiệu gần nhất');
    await expect(page.locator('[data-activity-attempt]').first()).toContainText('giây trước');
    await expect(page.locator('[data-unreadable-count="2"]').first()).toContainText('Dòng không đọc được: 2');
    expect(fixture.lastModelFor('codex')).toBe('gpt-5.4');

    fixture.releaseLiveJob();
    await expect(page.locator('#agent-panel')).toContainText('chờ bạn');

    // Item 8b: Fallback reason in Vietnamese when hitting quota.
    await page.locator('[data-ap-tab="giao-viec"]').click();
    await page.locator('[data-step-fb="0:antigravity"]').click();
    fixture.setBehavior('quota-fallback');
    await page.locator('#ap-instruction').fill('Kiểm tra dự phòng hết hạn mức');
    await page.locator('#ap-send').click();
    await expect(page.locator('#agent-panel')).toContainText('đã chuyển sang agent dự phòng vì hết hạn mức');
    await expect(page.locator('#agent-panel')).toContainText('chờ bạn');

    // Item 8c: No valid output error in Vietnamese.
    await page.locator('[data-ap-tab="giao-viec"]').click();
    await page.locator('[data-step-fb="0:antigravity"]').click(); // unselect fallback
    fixture.setBehavior('no-valid-output');
    await page.locator('#ap-instruction').fill('Kiểm tra không trả lệnh đọc được');
    await page.locator('#ap-send').click();
    await expect(page.locator('#agent-panel')).toContainText('agent không trả lệnh đọc được');
  } finally {
    fixture.setUsable({ claude: true, codex: true, antigravity: true });
    fixture.setBehavior('default');
  }
});
