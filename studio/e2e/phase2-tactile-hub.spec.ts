import { test, expect } from '@playwright/test';
import { wireParse } from '../../src/studio/pixel/model.ts';

test('Phase 2: Project Hub boot, Base Kit creation, view switching, 3 themes & Craft Linter overlay', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));

  await page.goto('/');

  // 1. Fresh boot lands on Project Hub with readiness pills & 4 Base Kit cards
  await expect(page.locator('#project-hub')).toBeVisible();
  await expect(page.locator('#hub-status-sse')).toBeVisible();
  await expect(page.locator('#hub-status-mcp')).toBeVisible();
  await expect(page.locator('#hub-status-blender')).toBeVisible();
  await expect(page.locator('.hub-kit-card')).toHaveCount(4);
  await expect(page.locator('.kit-preview-canvas').first()).toHaveCSS('image-rendering', 'pixelated');

  // 2. Create a 4-direction Base Kit project from Hub
  await page.locator('[data-kit-create="hero-48-4dir"]').click();
  await expect(page.locator('#canvas')).toBeVisible();
  await expect(page.locator('#project-hub')).toBeHidden();
  await expect(page.locator('#asset-info')).toContainText('48 × 48 · 10 layer · 4 frame');
  const createdId = await page.locator('#projects').inputValue();

  // 3. Switch back to Hub -> see newly created project card -> reopen it
  await page.locator('#view-hub').click();
  await expect(page.locator('#project-hub')).toBeVisible();
  await expect(page.locator(`[data-hub-open="${createdId}"]`)).toBeVisible();
  await page.locator(`[data-hub-open="${createdId}"]`).click();
  await expect(page.locator('#canvas')).toBeVisible();
  await expect(page.locator('#view-editor')).toHaveAttribute('aria-pressed', 'true');

  // 4. Hot-swap 3 themes (obsidian -> dusk -> daylight), check persistence & 0 horizontal overflow
  for (const [theme, expectedScheme] of [
    ['obsidian', 'dark'],
    ['dusk', 'dark'],
    ['daylight', 'light'],
  ] as const) {
    await page.locator(`[data-theme-choice="${theme}"]`).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', expectedScheme);
    const overflow = await page.evaluate(() => document.body.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  }
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'daylight');
  await expect(page.locator('#canvas')).toBeVisible();

  // Also check Art Review Workbench renders cleanly in Daylight theme
  await page.locator('#art-review-open').click();
  await expect(page.locator('#art-review-workbench')).toBeVisible();
  await page.locator('#arw-close').click();
  await expect(page.locator('#art-review-workbench')).toBeHidden();

  // Reset theme back to obsidian
  await page.locator('[data-theme-choice="obsidian"]').click();

  // 5. Toggle Craft Linter overlay without mutating exported PNG bytes or project revision
  const beforeDoc = wireParse(await (await page.request.get(`/api/pixel/projects/${createdId}`)).text());
  const pngBeforeRes = await page.request.post(`/api/pixel/projects/${createdId}/export`, {
    headers: { origin: new URL(page.url()).origin },
    data: {
      revision: beforeDoc.revision,
      format: 'png',
      assetId: beforeDoc.assets[0].id,
      frameId: beforeDoc.assets[0].frames[0].id,
    },
  });
  expect(pngBeforeRes.ok()).toBeTruthy();
  const pngBefore = await pngBeforeRes.body();

  await page.locator('#linter-toggle').click();
  await expect(page.locator('#linter-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#linter-badge')).toBeVisible();

  const afterDoc = wireParse(await (await page.request.get(`/api/pixel/projects/${createdId}`)).text());
  expect(afterDoc.revision).toBe(beforeDoc.revision);
  const pngAfterRes = await page.request.post(`/api/pixel/projects/${createdId}/export`, {
    headers: { origin: new URL(page.url()).origin },
    data: {
      revision: afterDoc.revision,
      format: 'png',
      assetId: afterDoc.assets[0].id,
      frameId: afterDoc.assets[0].frames[0].id,
    },
  });
  expect(await pngAfterRes.body()).toEqual(pngBefore);

  await page.locator('#linter-toggle').click();
  await expect(page.locator('#linter-toggle')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#linter-badge')).toBeHidden();

  expect(errors).toEqual([]);
});

test('Forest Ranger is the first sample on the shelf and opens with its nine clips', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.hub-kit-card').first()).toHaveAttribute('data-kit-id', 'ranger-96-side');
  await expect(page.locator('[data-kit-id="mannequin-64-4dir"]')).toHaveCount(0);
  await page.locator('[data-kit-create="ranger-96-side"]').click();
  await expect(page.locator('#asset-info')).toContainText('96 × 64 · 1 layer · 86 frame');
  const doc = wireParse(await (await page.request.get(`/api/pixel/projects/${await page.locator('#projects').inputValue()}`)).text());
  expect(doc.assets[0].tags.map((tag: { name: string }) => tag.name)).toEqual(['idle', 'run', 'jump', 'attack', 'hurt', 'death', 'crouch', 'dash', 'slide']);
  expect(doc.studio.library[doc.assets[0].id].kind).toBe('character');

  // Adding it to an open project files it the same way.
  await page.locator('#view-hub').click();
  await page.locator('[data-kit-add-asset="ranger-96-side"]').click();
  await expect(page.locator('#canvas')).toBeVisible();
  const heads = await page.locator('#asset-list').innerText();
  expect(heads.toLowerCase()).toMatch(/nhân vật\s*2/);
});
