import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { decodePng, encodePng } from '../../src/node/studio/png.ts';
import { Img } from '../../src/studio/raster.ts';
import { wireParse, type PixelAsset } from '../../src/studio/pixel/model.ts';

const noisy = 'test/fixtures/pixel-harmony/amber-master.png', master = decodePng(readFileSync(noisy));
const colours = (data: Uint32Array) => new Set([...data].filter(c => c & 255)).size;

test('a noisy PNG is cleaned on import, with a preview, and the original stays in a hidden layer', async ({ page }) => {
  await page.goto('/');
  await page.locator('#png-input').setInputFiles(noisy);
  await expect(page.locator('#import-clean')).toBeChecked();
  const info = page.locator('#import-clean-info');
  await expect(info).toContainText('24 → 22 màu');
  const shown = (id: string) => page.locator(id).evaluate((c: HTMLCanvasElement) => [c.width, c.height, c.toDataURL()]);
  const before = await shown('#import-before'), medium = await shown('#import-after');
  expect(before.slice(0, 2)).toEqual([master.w, master.h]); expect(medium[2]).not.toBe(before[2]);
  await page.locator('#import-clean-strength').selectOption('strong');
  await expect(info).toContainText('24 → 20 màu');
  await page.locator('#import-form').getByRole('button', { name: 'Nhập ảnh', exact: true }).click();
  await expect(page.locator('#asset-info')).toContainText('50 × 70 · 2 layer · 1 frame');

  const doc = wireParse(await (await page.request.get(`/api/pixel/projects/${await page.locator('#projects').inputValue()}`)).text()), asset = doc.assets[0] as PixelAsset;
  expect(asset.layers.map(l => [l.visible, l.locked])).toEqual([[true, false], [false, true]]);
  const png = await page.request.post(`/api/pixel/projects/${doc.id}/export`, { headers: { origin: new URL(page.url()).origin },
    data: { revision: doc.revision, format: 'png', assetId: asset.id, frameId: asset.frames[0].id } });
  expect(png.ok()).toBe(true);
  expect(colours(decodePng(await png.body()).data)).toBe(20); // the hidden original is not exported
});

test('clean art is not touched unless asked, and a sheet is previewed frame by frame', async ({ page }) => {
  const sheet = new Img(32, 16); sheet.data.fill(0x3f7d5cff); for (let y = 4; y < 12; y++) for (let x = 20; x < 28; x++) sheet.data[y * 32 + x] = 0x141820ff;
  sheet.data[8 * 32 + 24] = 0x191d26ff;
  await page.goto('/');
  await page.locator('#png-input').setInputFiles({ name: 'sheet.png', mimeType: 'image/png', buffer: encodePng(sheet) });
  await expect(page.locator('#import-clean')).not.toBeChecked(); await expect(page.locator('#import-clean-box')).toBeHidden();
  await page.locator('#import-sheet').check(); await page.locator('#import-width').fill('16'); await page.locator('#import-height').fill('16');
  await page.locator('#import-clean').check();
  await expect(page.locator('#import-clean-info')).toContainText('3 → 2 màu');
  const after = () => page.locator('#import-after').evaluate((c: HTMLCanvasElement) => c.toDataURL()), first = await after();
  await page.locator('#import-frame').fill('2'); await expect.poll(after).not.toBe(first);
  await page.locator('#import-clean').uncheck();
  await page.locator('#import-form').getByRole('button', { name: 'Nhập ảnh', exact: true }).click();
  await expect(page.locator('#asset-info')).toContainText('16 × 16 · 1 layer · 2 frame');
});
