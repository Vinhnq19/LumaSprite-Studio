import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { decodePng, encodePng } from '../../src/node/studio/png.ts';
import { Img } from '../../src/studio/raster.ts';
import { composite, wireParse, type PixelAsset } from '../../src/studio/pixel/model.ts';
import { buildStarterAsset } from '../../src/studio/pixel/starter-kits.ts';
import { tidyColours } from '../../src/studio/pixel/colour-tidy.ts';

const file = 'test/fixtures/pixel-harmony/amber-master.png', { w, h, data: raw } = decodePng(readFileSync(file)), master = raw.map(c => (c & 255 ? c : 0)); // an export drops the colour under transparent pixels
const tidy = (data: Uint32Array, strength: 'light' | 'medium' | 'strong' = 'medium', mask?: Uint8Array) => tidyColours([data], w, h, strength, [mask]).frames[0];
const same = (a: Uint32Array, b: Uint32Array) => a.length === b.length && a.every((c, i) => c === b[i]);

/** Imports without cleaning. With `frames`, the picture is repeated side by side and cut. */
async function open(page: Page, frames = 1): Promise<void> {
  const sheet = new Img(w * frames, h); for (let k = 0; k < frames; k++) for (let y = 0; y < h; y++) sheet.data.set(master.subarray(y * w, (y + 1) * w), y * w * frames + k * w);
  await page.goto('/');
  await page.locator('#png-input').setInputFiles({ name: 'amber.png', mimeType: 'image/png', buffer: encodePng(sheet) });
  for (const id of ['#import-clean', '#import-tidy']) await page.locator(id).uncheck();
  if (frames > 1) { await page.locator('#import-sheet').check(); await page.locator('#import-width').fill(String(w)); await page.locator('#import-height').fill(String(h)); }
  await page.locator('#import-form').getByRole('button', { name: 'Nhập ảnh', exact: true }).click();
  await expect(page.locator('#asset-info')).toContainText(`1 layer · ${frames} frame`);
}
async function saved(page: Page, pick?: number[]): Promise<Uint32Array[]> {
  await page.locator('header [data-command="file.save"]').click();
  await expect(page.locator('#save-status')).toContainText('Đã lưu');
  const id = await page.locator('#projects').inputValue(), doc = wireParse(await (await page.request.get(`/api/pixel/projects/${id}`)).text()), asset = doc.assets[0] as PixelAsset;
  const out: Uint32Array[] = [];
  for (const f of pick ? pick.map(k => asset.frames[k]) : asset.frames) {
    const png = await page.request.post(`/api/pixel/projects/${id}/export`, { headers: { origin: new URL(page.url()).origin }, data: { revision: doc.revision, format: 'png', assetId: asset.id, frameId: f.id } });
    expect(png.ok()).toBe(true); out.push(decodePng(await png.body()).data);
  }
  return out;
}
const apply = (page: Page) => page.locator('#tidy-apply').click();

test('the whole layer is tidied after a preview, and one undo brings it back', async ({ page }) => {
  await open(page);
  await page.locator('#tidy-open').click();
  await expect(page.locator('#tidy-strength')).toHaveValue('medium');
  await expect(page.locator('#tidy-info')).toContainText('mảnh vụn');
  await expect(page.locator('#tidy-target')).toContainText('cả layer');
  const shown = (id: string) => page.locator(id).evaluate((c: HTMLCanvasElement) => c.toDataURL()), before = await shown('#tidy-before');
  expect(await shown('#tidy-after')).not.toBe(before);
  await page.locator('#tidy-marks').check(); expect(await shown('#tidy-before')).not.toBe(before);
  await apply(page); await expect(page.locator('#tidy-dialog')).toBeHidden();
  expect(same((await saved(page))[0], tidy(master))).toBe(true);
  await page.keyboard.press('Control+z');
  expect(same((await saved(page))[0], master)).toBe(true);
});

test('only the selection changes, and cancelling changes nothing', async ({ page }) => {
  await open(page);
  await page.locator('[data-tool="select"]').click();
  const box = (await page.locator('#canvas').boundingBox())!, at = (x: number, y: number) => [box.x + (x + .5) * box.width / w, box.y + (y + .5) * box.height / h] as const;
  await page.mouse.move(...at(0, 20)); await page.mouse.down(); await page.mouse.move(...at(w - 1, 44), { steps: 4 }); await page.mouse.up();
  await page.locator('#tidy-open').click(); await expect(page.locator('#tidy-target')).toContainText('chỉ trong vùng chọn');
  await expect(page.locator('#tidy-apply')).toBeEnabled(); await page.locator('#tidy-dialog [data-close]').click();
  expect(same((await saved(page))[0], master)).toBe(true);
  await page.locator('#tidy-open').click(); await page.locator('#tidy-strength').selectOption('strong');
  await expect(page.locator('#tidy-apply')).toBeEnabled(); await apply(page);
  const mask = Uint8Array.from(master, (_, i) => (Math.floor(i / w) >= 20 && Math.floor(i / w) <= 44 ? 1 : 0));
  expect(same((await saved(page))[0], tidy(master, 'strong', mask))).toBe(true);
});

test('one frame by default, every frame when asked, in one undo', async ({ page }) => {
  await open(page, 3);
  await page.locator('#tidy-open').click(); await expect(page.locator('#tidy-apply')).toBeEnabled();
  await expect(page.locator('#tidy-frame-row')).toBeHidden(); await expect(page.locator('#tidy-scope option[value="tag"]')).toHaveAttribute('disabled');
  await apply(page);
  let frames = await saved(page); expect(frames.map(f => same(f, master))).toEqual([false, true, true]);
  await page.keyboard.press('Control+z');
  await page.locator('#tidy-open').click(); await page.locator('#tidy-scope').selectOption('all');
  await expect(page.locator('#tidy-frame-row')).toBeVisible(); await expect(page.locator('#tidy-apply')).toBeEnabled(); await apply(page);
  frames = await saved(page); expect(frames.map(f => same(f, tidy(master)))).toEqual([true, true, true]);
  await page.keyboard.press('Control+z');
  expect((await saved(page)).map(f => same(f, master))).toEqual([true, true, true]);
});

test('a chosen tag limits the work to its frames', async ({ page }) => {
  await page.goto('/'); await page.locator('[data-kit-create="ranger-96-side"]').click();
  await expect(page.locator('#asset-info')).toContainText('86 frame');
  const kit = buildStarterAsset('ranger-96-side'), run = kit.tags.find(t => t.name === 'run')!, at = (id: string) => kit.frames.findIndex(f => f.id === id), first = at(run.from), last = at(run.to);
  const look = [first - 1, first, last, last + 1], original = look.map(k => composite(kit, kit.frames[k].id).data);
  const tag = page.locator('#play-tag'); await tag.selectOption((await tag.locator('option', { hasText: 'run' }).getAttribute('value'))!);
  await page.locator('#tidy-open').click(); await page.locator('#tidy-scope').selectOption('tag');
  await expect(page.locator('#tidy-frame')).toHaveAttribute('max', String(last - first + 1)); await expect(page.locator('#tidy-apply')).toBeEnabled(); await apply(page);
  const clip = tidyColours(kit.frames.slice(first, last + 1).map(f => composite(kit, f.id).data), kit.w, kit.h).frames, after = await saved(page, look);
  expect(same(after[0], original[0]) && same(after[3], original[3])).toBe(true);
  expect(same(after[1], clip[0]) && same(after[2], clip.at(-1)!)).toBe(true); expect(same(after[1], original[1])).toBe(false);
});

test('the brush tidies only what it passes over, as one stroke', async ({ page }) => {
  await open(page);
  await page.locator('[data-tool="tidy"]').click();
  await page.locator('#brush-size').fill('9'); await page.locator('#brush-size').press('Tab');
  const box = (await page.locator('#canvas').boundingBox())!, at = (x: number, y: number) => [box.x + (x + .5) * box.width / w, box.y + (y + .5) * box.height / h] as const;
  await page.mouse.move(...at(8, 35)); await page.mouse.down(); await page.mouse.move(...at(40, 35), { steps: 6 }); await page.mouse.up();
  const all = tidy(master), [out] = await saved(page); let touched = 0;
  out.forEach((c, i) => { const y = Math.floor(i / w), x = i % w, inside = y >= 31 && y <= 39 && x >= 4 && x <= 44; expect(c).toBe(inside ? all[i] : master[i]); if (c !== master[i]) touched++; });
  expect(touched).toBeGreaterThan(5);
  await page.keyboard.press('Control+z');
  expect(same((await saved(page))[0], master)).toBe(true);
});

test('a locked layer is refused, and importing offers the same step', async ({ page }) => {
  await page.goto('/'); await page.locator('#png-input').setInputFiles(file);
  await expect(page.locator('#import-tidy')).toBeChecked(); await expect(page.locator('#import-clean-info')).toContainText('mảnh vụn');
  await page.locator('#import-clean').uncheck();
  await expect(page.locator('#import-clean-info')).not.toContainText('pixel lẻ');
  await page.locator('#import-form').getByRole('button', { name: 'Nhập ảnh', exact: true }).click();
  await expect(page.locator('#asset-info')).toContainText('2 layer · 1 frame');
  expect(same((await saved(page))[0], tidy(master))).toBe(true);
  await page.getByText('Gốc (chưa gom mảnh)').first().click();
  await page.locator('#tidy-open').click(); await expect(page.locator('#tidy-dialog')).toBeHidden();
  await expect(page.getByText(/đang khóa/).first()).toBeVisible();
});
