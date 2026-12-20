import { test, expect } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { studioWithBridge, type StudioRun } from '../../scripts/agent-layer-run.ts';
import { newDocument } from '../../src/studio/pixel/model.ts';
import { VIETNAMESE } from '../../scripts/studio-words.ts';

let root: string, s: StudioRun;
test.beforeEach(async () => { root = mkdtempSync(join(tmpdir(), 'language-')); s = await studioWithBridge(root); });
test.afterEach(async () => { await s.app.close(); await rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });

test('the Studio and the agent workbench show English on request, keep the names the user gave, and go back', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  const made = newDocument('Bến sương', 32, 32); made.assets[0].name = 'Đèn lồng';
  const doc = s.store.create(made.name, 32, 32, 0, made), shown = () => page.locator('body').innerText();
  const left = async () => (await shown()).split('\n').filter(line => VIETNAMESE.test(line) && !/Đèn lồng|Bến sương/.test(line));

  await page.goto(s.app.url); await page.locator('#projects').selectOption(doc.id);
  await expect(page.locator('#canvas')).toBeVisible(); await expect(page.locator('#asset-info')).toContainText('32 × 32');
  const before = await shown();
  await page.locator('[data-language=en]').click();
  await expect(page.locator('[data-command="file.save"]')).toContainText('Save');
  await expect(page.locator('#asset-info')).toContainText('Đèn lồng');
  expect(await left()).toEqual([]);
  await page.locator('[data-language=vi]').click();
  expect(await shown()).toBe(before);
  await page.locator('[data-language=en]').click();
  // What the page writes later is English too, and the choice is kept.
  await page.locator('#layer-agent').hover(); await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en'); await page.locator('#projects').selectOption(doc.id);
  await expect(page.locator('#asset-info')).toContainText('32 × 32');

  // The workbench is another address; the choice goes along.
  await page.locator('#layer-agent').click();
  await expect(page.locator('#return')).toHaveText('Send back to Pixel Editor');
  expect(await left()).toEqual([]);
  if (process.env.LUMA_SHOT) await page.screenshot({ path: process.env.LUMA_SHOT });
  expect(errors).toEqual([]);
});
