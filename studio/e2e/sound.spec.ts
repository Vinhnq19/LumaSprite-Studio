import { expect, test, type Page } from '@playwright/test';
import { celFor, duplicateFrame, newAsset, wireParse, wireStringify, type PixelDocument } from '../../src/studio/pixel/model.ts';
import { writeWav } from '../../src/studio/sound.ts';
import { productionRpgFixture, rpgIds } from '../../test/fixtures/production-rpg.ts';

const wav = (seed: number, length = 2205) => Buffer.from(writeWav(Int16Array.from({ length }, (_, i) => Math.round(Math.sin(i * seed / 20) * 5000))));
const file = (name: string, buffer: Buffer) => ({ name, mimeType: 'audio/wav', buffer });

async function click(page: Page, selector: string) {
  await expect(page.locator('#production-workspace')).toHaveAttribute('aria-busy', 'false');
  await page.locator(selector).click();
  await expect(page.locator('#production-workspace')).toHaveAttribute('aria-busy', 'false');
}

test('T16G2: import sounds, wire an event, hear and see it in the clip, undo and reopen', async ({ page }) => {
  test.setTimeout(90000);
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const heard: { seconds: number; loop: boolean; gain: number }[] = []; Object.assign(window, { heard });
    const start = AudioBufferSourceNode.prototype.start, connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) { if (this instanceof AudioBufferSourceNode) Object.assign(this, { level: args[0] }); return (connect as (...a: unknown[]) => AudioNode).apply(this, args); } as typeof connect;
    Object.assign(window, { ended: 0 });
    const stop = AudioBufferSourceNode.prototype.stop; AudioBufferSourceNode.prototype.stop = function (...args) { if (this.loop) (window as unknown as { ended: number }).ended++; return stop.apply(this, args); };
    AudioBufferSourceNode.prototype.start = function (...args) { heard.push({ seconds: this.buffer!.duration, loop: this.loop, gain: (this as unknown as { level: GainNode }).level.gain.value }); return start.apply(this, args); };
  });
  const heard = () => page.evaluate(() => (window as unknown as { heard: { seconds: number; loop: boolean; gain: number }[] }).heard);
  await page.goto('/');
  const fixture = productionRpgFixture(), dust = newAsset('Bụi đỏ', 8, 4);
  celFor(dust, dust.layers[0].id, dust.frames[0].id, true)!.data!.fill(0xff0000ff);
  duplicateFrame(dust, dust.frames[0].id, 'copy'); dust.frames.forEach(f => { f.duration = 120; }); dust.metadata = { pivot: { x: .5, y: 1 } };
  fixture.assets.push(dust);
  fixture.studio!.production = { version: 1, profiles: [], scenes: [], collections: [{ id: 'pack', name: 'Gói thử', assets: [rpgIds.hero], profileId: null }],
    assets: [{ assetId: dust.id, kind: 'vfx', profileId: null, approved: null }] };
  const response = await page.request.post('/api/pixel/projects', { headers: { origin: new URL(page.url()).origin, 'Content-Type': 'application/json' }, data: wireStringify({ name: fixture.name, document: fixture }) });
  expect(response.ok(), await response.text()).toBeTruthy();
  const { id }: PixelDocument = wireParse(await response.text());
  const saved = async () => (wireParse(await (await page.request.get(`/api/pixel/projects/${id}`)).text()) as PixelDocument);
  const reopen = async () => {
    await page.reload(); await page.locator('#projects').selectOption(id);
    await expect(page.locator('#asset-info')).toContainText('Lữ khách');
    await page.locator('#production-open').click(); await expect(page.locator('#prod-status')).toHaveText('Sẵn sàng');
    await click(page, '#prod-tab-sound');
  };
  await reopen();

  // A refused file leaves the project as it was and says which file it is.
  await page.locator('#snd-files').setInputFiles([file('Bước 1.wav', wav(3)), file('hỏng.wav', Buffer.from('RIFF nope'))]);
  await expect(page.locator('#prod-error')).toContainText('hỏng.wav'); expect((await saved()).studio!.production!.sounds).toBeUndefined();
  await page.locator('#snd-files').setInputFiles([file('Bước 1.wav', wav(3)), file('Bước 2.wav', wav(4, 4410)), file('Bước 1.wav', wav(5, 6615))]);
  await expect(page.locator('#snd-sound option')).toHaveText(['Bước 1 · chưa duyệt', 'Bước 2 · chưa duyệt', 'Bước 1 · chưa duyệt']);
  expect((await saved()).studio!.production!.sounds!.map(s => [s.id, s.samples])).toEqual([['buoc-1', 2205], ['buoc-2', 4410], ['buoc-1-2', 6615]]);

  await click(page, '#snd-approve'); await expect(page.locator('#snd-info')).toContainText('buoc-1.wav · 0.05 giây · Đã duyệt');
  await page.locator('#snd-name').fill('Gỗ 1'); await click(page, '#snd-save'); await expect(page.locator('#snd-sound option').first()).toHaveText('Gỗ 1');
  await page.locator('#snd-replace').setInputFiles(file('mới.wav', wav(9, 8820))); await expect(page.locator('#snd-info')).toContainText('0.20 giây · Tệp đã thay sau khi duyệt');
  await click(page, '#prod-undo'); await expect(page.locator('#snd-info')).toContainText('0.05 giây · Đã duyệt');
  await click(page, '#snd-play'); await expect.poll(heard).toEqual([{ seconds: 0.05, loop: false, gain: 1 }]);

  // The event of a frame, then the row that answers it.
  await page.locator('#snd-asset').selectOption(rpgIds.hero); await expect(page.locator('#snd-frame option')).toHaveText(['1', '2']);
  await page.locator('#snd-frame').selectOption({ index: 1 }); await page.locator('#snd-frame-events').fill('step\n step\n'); await click(page, '#snd-save-events');
  await expect(page.locator('#snd-frame option')).toHaveText(['1', '2 · step']); expect((await saved()).assets[0].metadata.events).toEqual([{ frame: 1, name: 'step' }]);
  await page.locator('#snd-event').fill('step'); await click(page, '#snd-save-cue'); await expect(page.locator('#prod-error')).toContainText('ít nhất một tiếng');
  await page.locator('#snd-effect').selectOption(dust.id); await page.locator('#snd-takes').selectOption(['buoc-1', 'buoc-2']); await page.locator('#snd-gain').fill('50'); await page.locator('#snd-surface').fill('wood');
  await click(page, '#snd-save-cue'); await expect(page.locator('#snd-cue option')).toHaveText(['Dòng mới', 'step trên wood → Bụi đỏ · v1, 2 tiếng']);
  expect((await saved()).studio!.production!.cues).toEqual([{ event: 'step', surface: 'wood', effectId: dust.id, sounds: ['buoc-1', 'buoc-2'], gain: .5, pitch: 0 }]);
  await page.locator('#snd-cue').selectOption(''); await page.locator('#snd-event').fill('step'); await page.locator('#snd-surface').fill('wood'); await page.locator('#snd-takes').selectOption('buoc-2');
  await click(page, '#snd-save-cue'); await expect(page.locator('#prod-error')).toContainText('Đã có dòng nối');

  // Fractions an agent wrote stay when the owner changes something else; a name may hold a comma.
  await page.locator('#snd-cue').selectOption({ index: 1 }); await page.locator('#snd-gain').fill('12.5'); await page.locator('#snd-pitch').fill('2.5'); await click(page, '#snd-save-cue');
  await page.locator('#snd-cue').selectOption(''); await page.locator('#snd-cue').selectOption({ index: 1 }); await expect(page.locator('#snd-gain')).toHaveValue('12.5'); await click(page, '#snd-save-cue');
  expect((await saved()).studio!.production!.cues!.map(cue => [cue.gain, cue.pitch])).toEqual([[.125, .025]]);
  await page.locator('#snd-gain').fill('50'); await page.locator('#snd-pitch').fill('0'); await click(page, '#snd-save-cue');

  // On unknown ground nothing answers; on wood each pass plays another take and draws the dust.
  const red = () => page.locator('#snd-canvas').evaluate((canvas: HTMLCanvasElement) => { const d = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data; for (let i = 0; i < d.length; i += 4) if (d[i] === 255 && !d[i + 1] && !d[i + 2] && d[i + 3] === 255) return true; return false; });
  await click(page, '#snd-run'); await expect(page.locator('#snd-log')).toHaveText('Sự kiện: step (chưa nối)'); expect(await heard()).toHaveLength(1); expect(await red()).toBe(false);
  await page.locator('#snd-ground').selectOption('wood'); await expect.poll(async () => (await heard()).length).toBeGreaterThan(4); await expect.poll(red).toBe(true);
  await click(page, '#snd-run'); await expect(page.locator('#snd-run')).toHaveText('Phát clip');
  const steps = (await heard()).slice(1); expect(steps.every((s, i) => s.gain === .5 && (!i || s.seconds !== steps[i - 1].seconds))).toBe(true);
  await page.waitForTimeout(500); expect(await heard()).toHaveLength(steps.length + 1);

  // A looping sound starts once however often its event comes, and stops with the clip.
  await page.locator('#snd-sound').selectOption('buoc-1-2'); await page.locator('#snd-loop').check(); await click(page, '#snd-save');
  await page.locator('#snd-frame').selectOption({ index: 0 }); await page.locator('#snd-frame-events').fill('gió, mưa'); await click(page, '#snd-save-events');
  await page.locator('#snd-cue').selectOption(''); await page.locator('#snd-event').fill('gió, mưa'); await page.locator('#snd-takes').selectOption('buoc-1-2'); await click(page, '#snd-save-cue');
  const loops = async () => (await heard()).filter(s => s.loop).length;
  await page.locator('#snd-ground').selectOption(''); await click(page, '#snd-run'); await page.waitForTimeout(1200); expect(await loops()).toBe(1); await click(page, '#snd-run');
  // The same without a tag plays once: the loop ends with the clip, and a sound that comes late in it is still heard.
  await page.locator('#snd-clip').selectOption(''); const ended = () => page.evaluate(() => (window as unknown as { ended: number }).ended), rang = await loops(), stopped = await ended();
  await click(page, '#snd-run'); await expect(page.locator('#snd-run')).toHaveText('Phát clip'); expect(await loops()).toBe(rang + 1); await expect.poll(ended).toBe(stopped + 1);
  await page.locator('#snd-ground').selectOption('wood'); const before = (await heard()).length; await page.locator('#snd-run').evaluate((button: HTMLElement) => { button.click(); const wait = performance.now() + 1500; const stall = () => { if (document.querySelector('#snd-run')!.textContent === 'Dừng clip') { const end = performance.now() + 900; while (performance.now() < end) { /* a busy page */ } } else if (performance.now() < wait) setTimeout(stall, 1); }; stall(); });
  await expect.poll(async () => (await heard()).length).toBe(before + 2);
  await click(page, '#snd-remove-cue'); await page.locator('#snd-sound').selectOption('buoc-1');

  // In use, so it stays; the package flag needs a collection.
  await click(page, '#snd-remove'); await expect(page.locator('#prod-error')).toContainText('còn được bảng nối dùng');
  await expect(page.locator('#snd-carry')).toBeDisabled(); await page.locator('#prod-collection').selectOption('pack'); await expect(page.locator('#snd-carry')).toBeEnabled();
  await click(page, '#snd-carry'); await expect(page.locator('#snd-carry')).toBeChecked(); expect((await saved()).studio!.production!.collections[0].cues).toBe(true);

  await reopen(); await expect(page.locator('#snd-cue option')).toHaveCount(2);
  await page.locator('#snd-cue').selectOption({ index: 1 }); await expect(page.locator('#snd-takes option:checked')).toHaveText(['Gỗ 1', 'Bước 2']);
  await click(page, '#snd-remove-cue'); await expect(page.locator('#snd-cue option')).toHaveCount(1); await click(page, '#snd-remove'); await expect(page.locator('#snd-sound option')).toHaveText(['Bước 2 · chưa duyệt', 'Bước 1 · chưa duyệt']);
  await page.setViewportSize({ width: 800, height: 900 });
  expect(await page.locator('#prod-panel-sound').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(errors).toEqual([]);
});
