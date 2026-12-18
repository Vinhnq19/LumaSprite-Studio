// T16D1b: the T16C Mistfen draft project with its approved T16D atmosphere: backdrop layers, fog, rain, an
// animated water tileset and the night palette. Works on a copy of the T16C draft store; the copy keeps the
// T16C asset IDs. Nothing is approved here: the owner approves in Production. A second, approved copy only
// renders the review images of the scene preview.
//   node scripts/mistfen-atmosphere.ts [--from .cache/t16c/draft-7lnWBf]
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { decodePng, encodePng } from '../src/node/studio/png.ts';
import { productionCatalog, productionRequest } from '../src/node/studio/production-worker.ts';
import { zipFiles } from '../src/node/studio/zip.ts';
import { addMapLayer, getMap, MapStroke, readMapCell, registerTileset, removeMapLayer, setTileAttributes, setTileCollision, updateMapLayer } from '../src/studio/map-commands.ts';
import { celFor, composite, duplicateFrame, newAsset, wireParse, type PixelAsset } from '../src/studio/pixel/model.ts';
import type { BackdropLayer, ProductionAsset, StyleProfile } from '../src/studio/production.ts';
import { Img } from '../src/studio/raster.ts';
import { backdropShift, nightScenePreview, renderSceneFrame, sceneFrameIndices, type ScenePreview } from '../src/studio/scene-preview.ts';
import { renderMapCells } from '../src/studio/tilemap-render.ts';
import { ATLAS_COLUMNS } from '../src/studio/terrain.ts';
import { mistfenPieces } from './mistfen-art.ts';
import { nightColour } from './mistfen-night.ts';

const from = process.argv.includes('--from') ? process.argv[process.argv.indexOf('--from') + 1] : '.cache/t16c/draft-7lnWBf';
const STEP2 = 'out/review/t16d/step2/', OUT = 'out/review/t16d/step3/', N = 16, WATER_MS = 250;
mkdirSync(OUT, { recursive: true });
mkdirSync('.cache/t16d', { recursive: true });
const load = (path: string) => { const p = decodePng(readFileSync(path)); return new Img(p.w, p.h, p.data); };

function open(root: string) {
  const store = new PixelStore(root), id = readdirSync(root, { withFileTypes: true }).find(e => e.isDirectory())!.name;
  const doc = store.load(id, true);
  for (const res of Object.values(doc.studio!.resources!)) if (res.blob) res.data = store.resourceStore(doc.id).read({ ...res, blob: res.blob });
  return { store, doc };
}

/** A one-layer asset whose frames are the given images. */
function imageAsset(name: string, frames: Img[], loop = false): PixelAsset {
  const asset = newAsset(name, frames[0].w, frames[0].h);
  for (let i = 1; i < frames.length; i++) duplicateFrame(asset, asset.frames[0].id, 'blank');
  asset.frames.forEach((frame, i) => {
    celFor(asset, asset.layers[0].id, frame.id, true)!.data!.set(frames[i].data);
    frame.duration = WATER_MS;
  });
  if (frames.length > 1) asset.tags.push({ id: crypto.randomUUID(), name: 'loop', from: asset.frames[0].id, to: asset.frames.at(-1)!.id, direction: 'forward', loop });
  return asset;
}
/** Rain tiles 64 × 64; the layer needs the full camera height. */
const tall = (tile: Img) => {
  const out = new Img(tile.w, 208);
  for (let y = 0; y < 208; y++) out.data.set(tile.data.subarray((y % tile.h) * tile.w, (y % tile.h + 1) * tile.w), y * tile.w);
  return out;
};

const root = mkdtempSync('.cache/t16d/draft-');
cpSync(from, root, { recursive: true });
const { store, doc } = open(root);
const mapIds = ['house-5', 'house-6'];
const before = new Map(mapIds.map(id => [id, renderMapCells(doc, id).data.slice()]));

// 1. Backdrop assets, from the review the owner approved.
const layers = [
  { key: 'sky', name: 'Trời Mistfen', factor: 0 },
  { key: 'far', name: 'Rừng xa Mistfen', factor: 0.2 },
  { key: 'fog_far', name: 'Sương xa', factor: 0.3, drift: 3 },
  { key: 'mid', name: 'Cây bách giữa', factor: 0.45 },
  { key: 'fog_mid', name: 'Sương giữa', factor: 0.6, drift: 6 },
  { key: 'near', name: 'Sậy gần', factor: 0.7 },
] as const;
const created: { asset: PixelAsset; exportId: string; layer: Omit<BackdropLayer, 'assetId' | 'stamp' | 'tagId'> & { tagged?: boolean } }[] = [];
for (const l of layers) {
  const asset = imageAsset(l.name, [load(STEP2 + l.key + '_day.png')]);
  created.push({ asset, exportId: 'mistfen-' + l.key.replace('_', '-'), layer: { factor: l.factor, y: 0, ...('drift' in l && { drift: l.drift }) } });
}
const rain = imageAsset('Mưa Mistfen', [0, 1, 2, 3].map(f => tall(load(STEP2 + `rain${f}_day.png`))), true);
rain.frames.forEach(frame => { frame.duration = 80; });
created.push({ asset: rain, exportId: 'mistfen-rain', layer: { factor: 1, y: 0, drift: -20, front: true, weather: 'rain', tagged: true } });
for (const { asset } of created) doc.assets.push(asset);

// 2. Animated water: its own tileset so the other pieces do not run with it. Frame 0 is the T16B water.
const pieces = mistfenPieces(), water = pieces.filter(p => p.name.startsWith('water'));
const strip = (f: number) => load(STEP2 + `water${f}.png`);
const atlas = (f: number) => {
  const out = new Img(N * ATLAS_COLUMNS, N * 6), src = strip(f);
  water.forEach((_, i) => {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) out.set(i % ATLAS_COLUMNS * N + x, Math.floor(i / ATLAS_COLUMNS) * N + y, src.get(i * N + x, y));
  });
  return out;
};
const waterAsset = imageAsset('Nước động Mistfen', [0, 1, 2, 3].map(atlas), true);
doc.assets.push(waterAsset);
const piecesSet = doc.studio!.tilesets!['mistfen-pieces'];
registerTileset(doc, waterAsset.id, waterAsset.frames[0].id, 16, 'Nước động', 'mistfen-water',
  { ...(piecesSet.group && { group: piecesSet.group }), frameDurationMs: WATER_MS });
water.forEach((piece, i) => {
  setTileCollision(doc, 'mistfen-water', i + 1, piece.collision);
  if (piece.attributes) setTileAttributes(doc, 'mistfen-water', i + 1, piece.attributes);
});
const toWater = new Map(water.map((piece, i) => [pieces.indexOf(piece) + 1, i + 1]));
for (const mapId of mapIds) {
  const map = getMap(doc, mapId), index = map.layers.findIndex(l => l.tilesetId === 'mistfen-pieces' && l.name === 'Nước');
  assert.ok(index >= 0, `${mapId}: không thấy lớp Nước`);
  const old = map.layers[index], cells: [number, number, number][] = [];
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    const tile = readMapCell(doc, map, old, x, y);
    if (!tile) continue;
    assert.ok(toWater.has(tile), `${mapId} (${x},${y}): lớp Nước có ô không phải nước`);
    cells.push([x, y, toWater.get(tile)!]);
  }
  const order = map.layers.map(l => [l.id, l.name].join('|'));
  const layer = addMapLayer(doc, mapId, 'mistfen-water', 'Nước', { mode: old.mode, collision: old.collision, ...(old.drawClass && { drawClass: old.drawClass }) });
  const stroke = new MapStroke(doc, mapId, layer);
  for (const [x, y, tile] of cells) stroke.set(x, y, tile, false);
  stroke.commit();
  // A locked layer refuses strokes, so the old state is restored only after the cells are in.
  updateMapLayer(doc, mapId, layer, { visible: old.visible, locked: old.locked, opacity: old.opacity });
  removeMapLayer(doc, mapId, old.id);
  const list = getMap(doc, mapId).layers, moved = list.splice(list.findIndex(l => l.id === layer), 1)[0];
  moved.id = old.id; // the water layer keeps its ID; only its tileset changes
  list.splice(index, 0, moved);
  assert.deepEqual(list.map(l => [l.id, l.name].join('|')), order, `${mapId}: thứ tự và ID lớp phải giữ nguyên`);
  assert.equal(list[index].tilesetId, 'mistfen-water');
  assert.deepEqual(renderMapCells(doc, mapId).data, before.get(mapId), `${mapId}: khung đầu của nước phải giống T16C`);
}

// 3. Night palette over every colour the collection shows, and the profile that carries it.
const colours = new Set<number>();
for (const asset of doc.assets) for (const frame of asset.frames) for (const p of composite(asset, frame.id).data) if (p & 255) colours.add(p);
const nightPalette = [...colours].sort((a, b) => a - b).map(c => [c, nightColour(c)] as [number, number]);
const profile: StyleProfile = { id: 'mistfen', name: 'Mistfen', view: 'side', pixelScale: 1, lockPalette: false,
  direction: { light: 'upper-left', outline: 'dark' }, nightPalette };

// 4. Production rows, collection and scene backdrops. Rows stay unapproved.
const facts = productionCatalog(doc), production = doc.studio!.production!;
const origin = { source: 'Codex image_gen từ ảnh mẫu A, gom lưới bằng Agent Sprite Forge', author: '', license: 'unknown' as const, note: 'Mistfen T16D' };
const rows: ProductionAsset[] = [...created.map(c => ({ asset: c.asset, exportId: c.exportId })), { asset: waterAsset, exportId: 'mistfen-water' }]
  .map(({ asset, exportId }) => ({ assetId: asset.id, kind: asset === waterAsset ? 'tileset' : 'prop', profileId: null, approved: null, exportId, ppu: 32,
    origin: asset === waterAsset ? { ...origin, source: 'Ô nước T16B, dời hàng sóng bằng script' } : origin }));
production.assets.push(...rows);
production.profiles = [...production.profiles.filter(p => p.id !== profile.id), profile];
const collection = production.collections.find(c => c.id === 'village')!;
collection.profileId = profile.id;
collection.assets.push(...rows.map(r => r.assetId));
for (const scene of production.scenes) {
  scene.backdrop = created.map(({ asset, layer: { tagged, ...layer } }) =>
    ({ assetId: asset.id, stamp: facts.assets[asset.id].stamp, tagId: tagged ? asset.tags[0].id : null, ...layer }));
  scene.time = 'day';
}
// Map hashes and asset stamps read the stored blobs, which exist only after a save: pin the scenes to the saved data.
const first = store.save(doc.id, doc.revision, doc, 'T16D: nền, sương, mưa, nước động và bảng màu đêm');
const after = productionCatalog(first);
for (const scene of first.studio!.production!.scenes) {
  scene.mapSha256 = after.maps[scene.mapId];
  for (const layer of scene.backdrop ?? []) layer.stamp = after.assets[layer.assetId].stamp;
}
const saved = store.save(first.id, first.revision, first, 'T16D: ghim bản đồ của cảnh');
writeFileSync(OUT + 'studio.zip', zipFiles(store.backupFiles(saved.id)));
// Draft Unity packages for run-marsh.ps1 -Atmosphere: drafts may hold unapproved assets.
mkdirSync('.cache/t16d/unity-in', { recursive: true });
for (const scene of saved.studio!.production!.scenes) {
  const pkg = productionRequest({ mode: 'production', operation: 'unity-package', root, projectId: saved.id, revision: saved.revision,
    collectionId: 'village', sceneId: scene.id, draft: true });
  writeFileSync(`.cache/t16d/unity-in/${scene.id}.zip`, pkg.data);
}
// Studio's own placement for the Unity test: shift per layer, camera and time, negative cameras included.
const cameras = Array.from({ length: 64 + 961 }, (_, i) => i - 64), times = [0, 333, 12345];
// Flat shifts[t * cameras.length + c] per layer, a shape Unity's JsonUtility reads.
writeFileSync('.cache/t16d/unity-in/backdrop-expected.json', JSON.stringify({ cameras, times,
  layers: created.map(c => ({ id: c.exportId, shifts: times.flatMap(t => cameras.map(x => backdropShift(x, c.layer.factor, c.layer.drift ?? 0, t))) })) }));

// 5. Review only: an approved copy renders the real scene preview by day, by night and in rain.
const reviewRoot = mkdtempSync('.cache/t16d/review-');
cpSync(root, reviewRoot, { recursive: true });
const review = open(reviewRoot), approvals = productionCatalog(review.doc);
for (const row of review.doc.studio!.production!.assets) row.approved = approvals.assets[row.assetId].stamp;
const approved = review.store.save(review.doc.id, review.doc.revision, review.doc);
const zoom = (img: Img, k: number) => {
  const out = new Img(img.w * k, img.h * k);
  for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) out.set(x, y, img.get(Math.floor(x / k), Math.floor(y / k)));
  return out;
};
const report: string[] = [`dự án: ${root}`, `asset mới: ${rows.length}, màu đêm: ${nightPalette.length}`];
for (const scene of approved.studio!.production!.scenes) {
  const preview = wireParse(Buffer.from(productionRequest({ mode: 'production', root: reviewRoot, projectId: approved.id,
    revision: approved.revision, operation: 'scene', sceneId: scene.id }).data).toString()) as ScenePreview;
  const night = nightScenePreview(preview);
  for (const [label, source, view] of [
    ['day', preview, {}], ['night', night, { night: true }], ['rain', preview, { rain: true, elapsedMs: 500 }], ['night-rain', night, { night: true, rain: true, elapsedMs: 500 }],
  ] as const) {
    const elapsed = 'elapsedMs' in view ? view.elapsedMs : 0;
    const frame = renderSceneFrame(source, sceneFrameIndices(source, elapsed), view);
    writeFileSync(OUT + `${scene.id}-${label}.png`, encodePng(zoom(frame, 3)));
  }
  report.push(`${scene.id}: ${preview.backdrop?.length} lớp nền, ${preview.terrainFrames?.frames.length ?? 1} khung địa hình, ${preview.night?.length ?? 0} màu đêm`);
}
writeFileSync(OUT + 'report.txt', report.join('\n') + '\n');
console.log(report.join('\n'));

