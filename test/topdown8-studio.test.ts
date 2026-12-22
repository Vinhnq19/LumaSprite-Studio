import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { encodePng } from '../src/node/studio/png.ts';
import { groupDocumentAssets } from '../src/studio/asset-library.ts';
import { composite } from '../src/studio/pixel/model.ts';
import { Img } from '../src/studio/raster.ts';
import { exportTopdown, replaceTopdown, topdownAsset, topdownDocument } from '../scripts/topdown8-studio.ts';
import { unzipTestStored } from './fixtures/image-assertions.ts';

const rows = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'], W = 8, H = 10;

test('top-down sheets become one asset with a clip per direction, and a draft Unity package', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'topdown8-'));
  try {
    // Every cell has its own colour, so a wrong row or column shows.
    const colour = (clip: number, row: number, col: number) => ((40 + clip * 90) << 24 | (row * 30 + 10) << 16 | (col * 40 + 5) << 8 | 255) >>> 0;
    const clips = { idle: { ms: [200, 300] }, walk: { ms: [90, 80, 90, 80], worldPxPerFrame: 3 } } as Record<string, { ms: number[]; worldPxPerFrame?: number }>;
    Object.entries(clips).forEach(([id, { ms }], c) => {
      const sheet = new Img(W * ms.length, H * 8);
      for (let r = 0; r < 8; r++) for (let i = 0; i < ms.length; i++) for (let y = 2; y < 8; y++) for (let x = 2; x < 6; x++) sheet.data[(r * H + y) * sheet.w + i * W + x] = colour(c, r, i);
      writeFileSync(join(dir, `${id}.png`), encodePng(sheet));
      Object.assign(clips[id], { sheet: `${id}.png`, loop: true, rows });
    });
    writeFileSync(join(dir, 'topdown8.json'), JSON.stringify({ cell: [W, H], pivot: [4, 8], directions: rows, clips }));

    const asset = topdownAsset(dir, 'Người thử');
    assert.equal(asset.frames.length, 48);
    assert.deepEqual(asset.tags.map(t => t.name), [...rows.map(r => 'idle-' + r), ...rows.map(r => 'walk-' + r)]);
    const at = (tag: string) => asset.frames.findIndex(f => f.id === asset.tags.find(t => t.name === tag)!.from);
    assert.equal(composite(asset, asset.frames[at('walk-NW') + 3].id).data[2 * W + 2], colour(1, 5, 3));
    assert.equal(asset.frames[at('walk-NW') + 1].duration, 80);

    const store = new PixelStore(dir), saved = store.create('Người thử', 1, 1, 0, topdownDocument(asset, 'tester', 'test'));
    assert.equal(groupDocumentAssets(saved).characters.length, 1);
    assert.equal(saved.studio!.production!.assets[0].approved, null, 'only the owner approves');
    const files = unzipTestStored(exportTopdown(store, saved)), manifest = JSON.parse(Buffer.from(files['unity-package.json']).toString());
    const ch = manifest.characters[0];
    assert.equal(manifest.packageId, 'tester-topdown-draft');
    assert.deepEqual(ch.pivotPx, { x: 4, y: 8 });
    assert.deepEqual(ch.clips.map((c: { name: string }) => c.name), asset.tags.map(t => t.name));
    assert.deepEqual(ch.actions.find((a: { action: string }) => a.action === 'walk'), { action: 'walk', clip: 'walk-E', travelPx: 12 });

    // New sheets go into the same asset.
    const walk = new Img(W * 4, H * 8, new Uint32Array(W * 4 * H * 8).fill(0x204060ff));
    writeFileSync(join(dir, 'walk.png'), encodePng(walk));
    const next = replaceTopdown(store, saved.id, 'tester', dir);
    assert.equal(next.assets[0].id, asset.id);
    assert.equal(next.revision, saved.revision + 1);
    const stored = store.load(saved.id, true).assets[0]; // what a save returns has no pixels in it
    assert.equal(composite(stored, stored.frames[20].id).data[0], 0x204060ff);
  } finally { await rm(dir, { recursive: true, force: true, maxRetries: 5 }); }
});
