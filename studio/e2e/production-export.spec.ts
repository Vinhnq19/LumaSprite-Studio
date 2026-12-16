import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { wireParse, wireStringify, type PixelDocument } from '../../src/studio/pixel/model.ts';
import { unzipTestStored } from '../../test/fixtures/image-assertions.ts';
import { productionRpgFixture, rpgIds, setupRpgProduction } from '../../test/fixtures/production-rpg.ts';

test.use({ viewport: { width: 1280, height: 720 } });
const collectionId = 'release-pack';
const field = (page: Page, name: string) => page.locator(`#prod-${name}`);
async function click(page: Page, id: string) {
  await expect(page.locator('#production-workspace')).toHaveAttribute('aria-busy', 'false');
  await field(page, id).click();
  await expect(page.locator('#production-workspace')).toHaveAttribute('aria-busy', 'false');
}
async function open(page: Page) {
  await page.locator('#production-open').click();
  await expect(field(page, 'status')).toHaveText('Sẵn sàng');
  await expect(page.locator('#production-workspace')).toHaveAttribute('aria-busy', 'false');
  await field(page, 'collection').selectOption(collectionId);
}
async function downloadUnity(page: Page, filename: string) {
  const waiting = page.waitForEvent('download');
  await click(page, 'export-unity');
  const download = await waiting;
  expect(download.suggestedFilename()).toBe(filename);
  const path = await download.path();
  expect(path).toBeTruthy();
  return unzipTestStored(await readFile(path!));
}

test('T16A Production Workspace preserves metadata and export IDs and reports stale packages', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  const fixture = productionRpgFixture(undefined, 1), origin = new URL(page.url()).origin;
  const headers = { origin, 'content-type': 'application/json' };
  const created = await page.request.post('/api/pixel/projects', {
    headers, data: wireStringify({ name: fixture.name, document: fixture }),
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  const doc: PixelDocument = wireParse(await created.text());
  setupRpgProduction(doc);
  doc.studio!.production!.collections.push({ id: 'second-pack', name: 'Gói khác', assets: [rpgIds.hero], profileId: null, exportId: 'other-pack' });
  const path = `/api/pixel/projects/${doc.id}`;
  const saved = async (): Promise<PixelDocument> => wireParse(await (await page.request.get(path)).text());
  const put = await page.request.put(path, { headers, data: wireStringify({ revision: doc.revision, document: doc }) });
  expect(put.ok(), await put.text()).toBeTruthy();
  const selectProject = async () => {
    await page.reload();
    await page.locator('#projects').selectOption(doc.id);
    await expect(page.locator('#asset-info')).toContainText('Lữ khách');
  };
  await selectProject();
  await open(page);
  for (const [id, value] of Object.entries({ 'asset-export-id': 'traveler', ppu: '32', source: 'Tự vẽ', author: 'Chủ dự án', note: 'Từ bản phác' })) {
    await field(page, id).fill(value);
  }
  await field(page, 'license').selectOption('cc0');
  await click(page, 'save-export');
  await field(page, 'collection-export-id').fill('village-rpg');
  await click(page, 'save-collection');
  await selectProject();
  await open(page);
  for (const [id, value] of Object.entries({ 'asset-export-id': 'traveler', ppu: '32', source: 'Tự vẽ', author: 'Chủ dự án',
    note: 'Từ bản phác', license: 'cc0', 'collection-export-id': 'village-rpg' })) await expect(field(page, id)).toHaveValue(value);
  await expect(field(page, 'asset-info')).toContainText('Đã duyệt');
  await expect(field(page, 'asset-dependencies')).toContainText('Khiên làng');

  const first = await downloadUnity(page, 'unity-village-rpg.zip');
  expect(first['characters/traveler/sheet.png']).toBeTruthy();
  expect(JSON.parse(first['unity-package.json'].toString()).source.assets.find((a: { assetId: string }) => a.assetId === rpgIds.hero).origin.license).toBe('cc0');
  expect((await saved()).studio!.production!.assets.find(a => a.assetId === rpgIds.potion)?.exportId).toBe('binh-thuoc');
  await click(page, 'undo');
  expect((await saved()).studio!.production!.assets.find(a => a.assetId === rpgIds.potion)?.exportId).toBeUndefined();
  await click(page, 'redo');
  const revision = (await saved()).revision;
  let release!: () => void;
  const pause = new Promise<void>(resolve => { release = resolve; });
  await page.route(/\/production\?operation=unity-package&/, async route => { await pause; await route.continue(); }, { times: 1 });
  const downloading = downloadUnity(page, 'unity-village-rpg.zip');
  try {
    await expect(field(page, 'collection')).toHaveAttribute('inert', '');
    await expect(field(page, 'kind-filter')).toHaveAttribute('inert', '');
  } finally {
    release();
    await downloading;
  }
  await expect(field(page, 'collection')).not.toHaveAttribute('inert', '');
  await field(page, 'collection').selectOption('second-pack');
  await expect(field(page, 'collection-export-id')).toHaveValue('other-pack');
  await field(page, 'collection').selectOption(collectionId);
  await expect(field(page, 'collection-export-id')).toHaveValue('village-rpg');
  expect((await saved()).revision).toBe(revision);
  const openHistory = async () => {
    const history = field(page, 'history');
    if (await history.getAttribute('open') === null) await history.locator('summary').click();
    return field(page, 'export-records').locator(':scope > li').first();
  };
  await expect(await openHistory()).toContainText('Còn khớp');

  const paint = async (assetId: string, color: string) => {
    await field(page, 'asset-list').locator(`[data-asset-id="${assetId}"]`).click();
    await click(page, 'open-asset');
    await page.locator('#actual').click();
    await page.locator('#hex').fill(color);
    await page.locator('#hex').press('Tab');
    await page.locator('[data-tool="pen"]').click();
    const before = (await saved()).revision;
    await page.locator('#canvas').click({ position: { x: .5, y: .5 } });
    await expect.poll(async () => (await saved()).revision).toBeGreaterThan(before);
    await open(page);
  };
  await paint(fixture.assets[4].id, '#e3448aff');
  await expect(await openHistory()).toContainText('Còn khớp');
  await paint(rpgIds.hero, '#72e7a1ff');
  const old = await openHistory();
  await expect(old).toContainText('Đã cũ');
  await expect(old).toContainText('Asset traveler đã đổi');
  await click(page, 'export-unity');
  await expect(field(page, 'error')).toContainText('Lữ khách');
  await expect(field(page, 'status')).toHaveText('Chưa xuất được gói');
  await field(page, 'draft').check();
  const draft = await downloadUnity(page, 'unity-village-rpg-draft.zip');
  expect(JSON.parse(draft['unity-package.json'].toString()).draft).toBe(true);
  await expect(await openHistory()).toContainText('Bản nháp');
  await click(page, 'close');
  await open(page);
  await expect(field(page, 'draft')).not.toBeChecked();

  await field(page, 'asset-export-id').fill('traveler-new');
  const warning = page.waitForEvent('dialog').then(async dialog => {
    expect(dialog.message()).toContain('Liên kết Unity');
    await dialog.accept();
  });
  await click(page, 'save-asset');
  await warning;
  await expect(field(page, 'asset-export-id')).toHaveValue('traveler-new');
  await click(page, 'undo');
  await expect(field(page, 'asset-export-id')).toHaveValue('traveler');
});
