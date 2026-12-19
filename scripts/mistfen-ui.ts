// T16F2: the T16E Mistfen draft with its interface: frames, slot, health bar, portrait, font, and three items with icons.
// Works on a copy of the newest T16E draft store, which keeps every asset ID. Pixels are the set the owner approved in
// T16F1. Nothing is approved here: the owner approves in Production.
//   node scripts/mistfen-ui.ts [--from .cache/t16e/draft-mlVO4c] [--art .cache/t16f/final]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { recordExport } from '../src/node/studio/export-ledger.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { decodePng } from '../src/node/studio/png.ts';
import { productionCatalog, productionRequest } from '../src/node/studio/production-worker.ts';
import { zipFiles } from '../src/node/studio/zip.ts';
import { celFor, composite, duplicateFrame, newAsset, validateAsset, type PixelAsset } from '../src/studio/pixel/model.ts';
import type { ProductionAsset, ProductionKind } from '../src/studio/production.ts';
import { Img } from '../src/studio/raster.ts';
import type { AssetMetadata } from '../src/studio/types.ts';
import { nightColour } from './mistfen-night.ts';

const { values } = parseArgs({ options: { from: { type: 'string', default: '.cache/t16e/draft-mlVO4c' }, art: { type: 'string', default: '.cache/t16f/final' } } });
const OUT = 'out/review/t16f/f2/', UNITY = '.cache/t16f/unity-in/';
for (const dir of [OUT, UNITY]) mkdirSync(dir, { recursive: true });
const load = (name: string) => { const p = decodePng(readFileSync(`${values.art}/${name}.png`)); return new Img(p.w, p.h, p.data); };

/** One frame per picture; `tags` gives each frame a tag of its own. */
function drawn(name: string, frames: Img[], metadata: AssetMetadata = {}, tags: string[] = []): PixelAsset {
  const asset = newAsset(name, frames[0].w, frames[0].h);
  while (asset.frames.length < frames.length) duplicateFrame(asset, asset.frames.at(-1)!.id, 'blank');
  frames.forEach((img, i) => {
    assert.deepEqual([img.w, img.h], [asset.w, asset.h], `${name}: khung ${i + 1} khác cỡ`);
    celFor(asset, asset.layers[0].id, asset.frames[i].id, true)!.data!.set(img.data);
  });
  asset.tags = tags.map((tag, i) => ({ id: crypto.randomUUID(), name: tag, from: asset.frames[i].id, to: asset.frames[i].id, direction: 'forward', loop: true }));
  asset.metadata = metadata;
  asset.palette = [0, ...new Set(frames.flatMap(img => [...img.data]).filter(p => p & 255))];
  return asset;
}
const border = (n: number) => ({ slice: { left: n, right: n, top: n, bottom: n } });

// 1. Assets.
const font = JSON.parse(readFileSync(`${values.art}/font.json`, 'utf8')) as { w: number; h: number; lineHeight: number; baseline: number; glyphs: { char: string; advance: number }[] };
const strip = load('font'), cells = font.glyphs.map((_, i) => {
  const cell = new Img(font.w, font.h);
  for (let y = 0; y < font.h; y++) cell.data.set(strip.data.subarray(y * strip.w + i * font.w, y * strip.w + (i + 1) * font.w), y * font.w);
  return cell;
});
const letters = drawn('Phông Mistfen', cells);
letters.metadata = { font: { lineHeight: font.lineHeight, baseline: font.baseline, glyphs: font.glyphs.map((g, i) => ({ frameId: letters.frames[i].id, ...g })) } };
const items = (['key', 'potion', 'coin'] as const).map(id => ({ id, name: { key: 'Chìa khóa bến', potion: 'Thuốc đỏ', coin: 'Đồng xu lau sậy' }[id] }));
const made: [PixelAsset, ProductionKind, string][] = [
  [drawn('Khung lớn', [load('frame-panel')], border(16)), 'ui', 'mistfen-ui-panel'],
  [drawn('Khung nhỏ', [load('frame-chip')], border(8)), 'ui', 'mistfen-ui-chip'],
  [drawn('Khung thanh máu', [load('bar')], border(1)), 'ui', 'mistfen-ui-bar'],
  [drawn('Ruột thanh máu', [load('bar-fill')], border(1)), 'ui', 'mistfen-ui-bar-fill'],
  [drawn('Ô đồ', [load('slot'), load('slot-picked')], {}, ['Normal', 'Picked']), 'ui', 'mistfen-ui-slot'],
  [drawn('Trái tim', [load('heart')]), 'ui', 'mistfen-ui-heart'],
  [drawn('Phím bấm', [load('keycap')]), 'ui', 'mistfen-ui-keycap'],
  [drawn('Con trỏ', [load('cursor')]), 'ui', 'mistfen-ui-cursor'],
  [drawn('Chân dung ông lái đò', [load('face-normal'), load('face-talk')], {}, ['Normal', 'Talk']), 'ui', 'mistfen-face-ferryman'],
  [letters, 'ui', 'mistfen-font'],
  ...items.map(({ id, name }): [PixelAsset, ProductionKind, string] => [drawn(`Icon ${name[0].toLowerCase()}${name.slice(1)}`, [load(`icon-${id}`)]), 'ui', `mistfen-icon-${id}`]),
  ...items.map(({ id, name }): [PixelAsset, ProductionKind, string] => [drawn(name, [load(`world-${id}`)], { pivot: { x: .5, y: 1 } }), 'item', `mistfen-${id}`]),
];
made.forEach(([asset]) => validateAsset(asset));

// 2. The draft: new rows, the village collection, and night colours of what lies in the world. The interface has no night.
const root = mkdtempSync('.cache/t16f/draft-');
cpSync(values.from, root, { recursive: true });
const store = new PixelStore(root), id = readdirSync(root, { withFileTypes: true }).find(e => e.isDirectory())!.name;
const doc = store.load(id, true), oldIds = doc.assets.map(a => a.id);
for (const res of Object.values(doc.studio!.resources!)) if (res.blob) res.data = store.resourceStore(doc.id).read({ ...res, blob: res.blob });
const production = doc.studio!.production!, profile = production.profiles.find(p => p.id === 'mistfen')!, known = new Map(profile.nightPalette);
const world = made.filter(([, kind]) => kind === 'item').map(([asset]) => asset);
const fresh = [...new Set(world.flatMap(a => [...composite(a, a.frames[0].id).data]).filter(p => p & 255))].filter(c => !known.has(c)).sort((a, b) => a - b);
profile.nightPalette = [...profile.nightPalette!, ...fresh.map(c => [c, nightColour(c)] as [number, number])];
const iconOf = (exportId: string) => made.find(([, , other]) => other === exportId.replace('mistfen-', 'mistfen-icon-'))![0].id;
const rows = made.map(([asset, kind, exportId]): ProductionAsset => ({ assetId: asset.id, kind, profileId: null, approved: null, exportId, ppu: 32,
  origin: { source: /face|icon|mistfen-(key|potion|coin)$/.test(exportId) ? 'Codex image_gen (concept), Claude vẽ trên lưới' : 'Claude vẽ trên lưới', author: '', license: 'unknown', note: 'Mistfen T16F' },
  ...(kind === 'item' && { iconId: iconOf(exportId) }) }));
doc.assets.push(...made.map(([asset]) => asset));
production.assets.push(...rows);
production.collections.find(c => c.id === 'village')!.assets.push(...rows.map(r => r.assetId));
// The potion of the third line lies on the deck (floor row 160), a lost coin on the grass (176). The key comes out of the chest.
const lying = [['potion', 214, 160], ['coin', 246, 176]] as const, house = production.scenes.find(s => s.id === 'house-5')!;
house.placements.push(...lying.map(([item, x, y]) => ({ id: item, assetId: rows.find(r => r.exportId === `mistfen-${item}`)!.assetId, stamp: { version: 1, sha256: '0'.repeat(64) }, tagId: null, x, y })));
const before = productionCatalog(store.load(id)), first = store.save(doc.id, doc.revision, doc, 'T16F2: giao diện, phông chữ và ba vật phẩm');
// Stamps read the stored pixels, which exist only after a save.
const stamps = productionCatalog(first).assets;
for (const p of first.studio!.production!.scenes.find(s => s.id === 'house-5')!.placements) if (lying.some(([item]) => item === p.id)) p.stamp = stamps[p.assetId].stamp;
const saved = store.save(first.id, first.revision, first, 'T16F3: lọ thuốc và đồng xu nằm trong cảnh');

// 3. Nothing that was there moved: same IDs, same content, same maps.
const after = productionCatalog(saved);
assert.deepEqual(saved.assets.slice(0, oldIds.length).map(a => a.id), oldIds, 'ID tài sản cũ phải giữ nguyên');
for (const old of oldIds) assert.equal(after.assets[old].stamp.sha256, before.assets[old].stamp.sha256, `${old}: nội dung đổi`);
assert.deepEqual(after.maps, before.maps);
for (const scene of saved.studio!.production!.scenes) {
  const result = productionRequest({ mode: 'production', operation: 'unity-package', root, projectId: saved.id, revision: saved.revision, collectionId: 'village', sceneId: scene.id, draft: true });
  writeFileSync(`${UNITY}${scene.id}.zip`, result.data);
  recordExport(store.dir(saved.id), result, createHash('sha256').update(result.data).digest('hex'), new Date());
}
writeFileSync(OUT + 'studio.zip', zipFiles(store.backupFiles(saved.id)));
console.log(`dự án: ${root}\ntài sản mới: ${made.length}, tổng ${saved.assets.length}, trong collection ${production.collections.find(c => c.id === 'village')!.assets.length}\nmàu đêm mới: ${fresh.length}, tổng ${profile.nightPalette.length}\nphông: ${font.glyphs.length} chữ`);
