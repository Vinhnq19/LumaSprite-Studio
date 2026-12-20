// T17: the two areas of the Mistfen stage. Reads scripts/mistfen-areas/*.txt (rules in mistfen-layout.ts) and builds them into a copy of the newest
// T16G draft, together with the boat, sounds and music the owner chose in T17A1. Nothing is approved here.
//   node scripts/mistfen-areas.ts [--from .cache/t16g/draft-6dae7C] [--art .cache/t17]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { recordExport } from '../src/node/studio/export-ledger.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { encodePng } from '../src/node/studio/png.ts';
import { productionCatalog, productionRequest } from '../src/node/studio/production-worker.ts';
import { zipFiles } from '../src/node/studio/zip.ts';
import { addMapLayer, createMap, getMap, MapStroke, readMapCell, updateMapLayer } from '../src/studio/map-commands.ts';
import { housePalette } from '../src/studio/mistfen-props.ts';
import { celFor, composite, duplicateFrame, newAsset, validateAsset, wireParse, type PixelAsset, type PixelDocument } from '../src/studio/pixel/model.ts';
import type { ProductionSound, ScenePlacement } from '../src/studio/production.ts';
import { nightScenePreview, renderSceneFrame, sceneFrameIndices, type ScenePreview } from '../src/studio/scene-preview.ts';
import type { Cue } from '../src/studio/sound.ts';
import { terrainSlot } from '../src/studio/terrain.ts';
import { checkArea, checkStage, GROUND, HouseWidth, parseArea, ROWS, SLOPE, WATER, type Area } from './mistfen-layout.ts';
import { nightColour } from './mistfen-night.ts';

type Named = [x: number, y: number, name: string];
type Cell = [x: number, y: number, tile: number];

/** Adds one area to the document as a map. Water, docks and house posts are drawn over the things, so a boat can float behind a dock. */
function buildMap(doc: PixelDocument, { id, name, grid, houses }: Area): void {
  const W = grid[0].length, at = (x: number, y: number) => grid[y]?.[x] ?? ' ', sets = doc.studio!.tilesets!;
  const namesOf = (set: string) => new Map(sets[set].tiles.flatMap(t => t.attributes?.piece ? [[String(t.attributes.piece), t.id] as const] : []));
  const pieces = namesOf('mistfen-pieces'), waters = namesOf('mistfen-water');

  createMap(doc, 'mistfen-mud', name, W, ROWS, id);
  const mud = getMap(doc, id).layers[0].id;
  updateMapLayer(doc, id, mud, { name: 'Đất bùn' });
  const add = (title: string, set: string, options = {}) => addMapLayer(doc, id, set, title, { mode: 'regular', ...options });
  const over = { drawClass: 'overhead', collision: false };
  const grass = addMapLayer(doc, id, 'mistfen-grass', 'Đất phủ cỏ');
  const layers = { shapes: add('Dốc và bậc', 'mistfen-pieces'), under: add('Dưới dốc, trang trí', 'mistfen-pieces', { collision: false }), frame: add('Nhà', 'mistfen-house'),
    water: add('Nước', 'mistfen-water', over), feet: add('Chân nhà', 'mistfen-house', over), dock: add('Bến gỗ', 'mistfen-pieces', { drawClass: 'overhead' }),
    porch: add('Hiên', 'mistfen-house', over), posts: add('Cọc bến', 'mistfen-pieces', over) };

  const shapes: Named[] = [], under: Named[] = [], water: Named[] = [], dock: Named[] = [], posts: Named[] = [], soil: Record<string, Cell[]> = { g: [], m: [] };
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < W; x++) {
    const c = at(x, y), left = at(x - 1, y), right = at(x + 1, y), up = at(x, y - 1), kind = (GROUND.includes(c) ? c : at(x, y + 1)) === 'm' ? 'mud' : 'grass';
    if (GROUND.includes(c)) {
      const open = !(GROUND + SLOPE + '-').includes(up);
      // The joint of two soils is drawn on the grass side.
      if (open && c === 'g' && right === 'm') shapes.push([x, y, 'grass-to-mud']);
      else if (open && c === 'g' && left === 'm') shapes.push([x, y, 'mud-to-grass']);
      else soil[c].push([x, y, 1]);
    } else if (SLOPE.includes(c)) {
      const way = c === '1' || c === '2' ? 'up' : 'down', part = c === '1' || c === '4' ? 'low' : 'high';
      shapes.push([x, y, `${kind}-${way}-${part}`]);
      under.push([x, y + 1, part === 'low' ? `${kind}-under-${way}` : `under-${way}-high`]);
      if (c === '4' && WATER.includes(right)) water.push([x, y, 'water-shore-left']);
      if (c === '1' && WATER.includes(left)) water.push([x, y, 'water-shore-right']);
    } else if (c === '-') {
      shapes.push([x, y, `${kind}-half${left !== '-' ? '-left' : right !== '-' ? '-right' : ''}`]);
      under.push([x, y + 1, 'under-half']);
    } else if (c === 't') under.push([x, y, 'tuft']);
    else if (c === 'w') water.push([x, y, !WATER.includes(up) ? 'water-deep' : at(x, y + 1) === 'w' ? 'water-fade' : 'water-body']);
    else if (WATER.includes(c)) {
      water.push([x, y, GROUND.includes(left) ? 'water-bank-left' : GROUND.includes(right) ? 'water-bank-right' : x % 3 ? 'water-top' : 'water-top-b']);
      if (c === '~') continue;
      dock.push([x, y, !'=+'.includes(left) ? 'dock-left' : !'=+'.includes(right) ? 'dock-right' : c === '+' ? 'dock-post' : 'dock']);
      if (c !== '+') continue;
      dock.push([x, y - 1, 'post-head']); posts.push([x, y, 'post-water']);
      for (let v = y + 1; at(x, v) === 'w'; v++) posts.push([x, v, GROUND.includes(at(x, v + 1)) ? 'post-foot' : 'post-under']);
    }
  }
  const fill = (layer: string, cells: Cell[], shape?: boolean) => {
    const stroke = new MapStroke(doc, id, layer);
    for (const [x, y, tile] of cells) stroke.set(x, y, tile, shape);
    stroke.commit();
  };
  const named = (names: Map<string, number>, cells: Named[]) => cells.map(([x, y, key]): Cell => { const tile = names.get(key); assert.ok(tile, `không có mảnh ${key}`); return [x, y, tile]; });
  fill(layers.shapes, named(pieces, shapes)); fill(mud, soil.m); fill(grass, soil.g);
  fill(layers.under, named(pieces, under)); fill(layers.water, named(waters, water), false); fill(layers.dock, named(pieces, dock)); fill(layers.posts, named(pieces, posts));

  for (const h of houses) {
    const source = getMap(doc, `house-${h.kind}`), from = 9 - h.kind, wide = HouseWidth[h.kind];
    const copy = (title: string) => {
      const layer = source.layers.find(l => l.name === title)!;
      return Array.from({ length: ROWS * wide }, (_, i): Cell => [h.x + i % wide, Math.floor(i / wide), readMapCell(doc, source, layer, from + i % wide, Math.floor(i / wide))]).filter(c => c[2]);
    };
    const body = copy('Kết cấu');
    fill(layers.frame, body.filter(c => c[1] < 11), false); fill(layers.feet, body.filter(c => c[1] >= 11), false); fill(layers.porch, copy('Hiên'), false);
  }
  // Last, every soil cell gets its own shape: placing house steps reshapes the ground under them, and past the edge of the map the ground
  // carries on, so the border shows no wall or underside (as in mistfen-terrain.ts).
  const solid = (x: number, y: number) => (GROUND + SLOPE + '-').includes(at(Math.max(0, Math.min(W - 1, x)), Math.max(0, Math.min(ROWS - 1, y))));
  const around = [[0, -1, 1], [1, 0, 2], [0, 1, 4], [-1, 0, 8], [1, -1, 16], [1, 1, 32], [-1, 1, 64], [-1, -1, 128]];
  for (const [layer, cells] of [[mud, soil.m], [grass, soil.g]] as const) fill(layer, cells
    .map(([x, y]) => [x, y, terrainSlot(around.reduce((mask, [dx, dy, bit]) => solid(x + dx, y + dy) ? mask | bit : mask, 0)) + 1]), false);
  getMap(doc, id).layers.forEach((layer, i) => { layer.id = `${id}-layer-${i}`; });
}

/** Text grids, one letter per Mistfen colour, under a line of JSON. */
function boatAsset(path: string): PixelAsset {
  const [head, ...rest] = readFileSync(path, 'utf8').trimEnd().split('\n'), { w, h, px, py, ms } = JSON.parse(head) as { w: number; h: number; px: number; py: number; ms: number[] };
  const frames = rest.join('\n').split('\n\n').map(grid => Uint32Array.from([...grid.replaceAll('\n', '')], ink => {
    if (ink !== '.' && housePalette[ink] === undefined) throw Error(`con đò: không có màu ${ink}`);
    return ink === '.' ? 0 : housePalette[ink];
  }));
  assert.ok(frames.length === ms.length && frames.every(f => f.length === w * h), 'con đò: sai cỡ khung');
  const asset = newAsset('Con đò', w, h);
  while (asset.frames.length < frames.length) duplicateFrame(asset, asset.frames.at(-1)!.id, 'blank');
  frames.forEach((data, i) => { asset.frames[i].duration = ms[i]; celFor(asset, asset.layers[0].id, asset.frames[i].id, true)!.data!.set(data); });
  asset.tags = [{ id: crypto.randomUUID(), name: 'idle', from: asset.frames[0].id, to: asset.frames.at(-1)!.id, direction: 'forward', loop: true }];
  asset.metadata = { pivot: { x: px / w, y: py / h } };
  asset.palette = [0, ...new Set(frames.flatMap(f => [...f]).filter(p => p & 255))];
  validateAsset(asset);
  return asset;
}

const newest = (dir: string) => {
  const drafts = readdirSync(dir).filter(n => n.startsWith('draft-')).map(n => `${dir}/${n}`).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return drafts[0] ?? assert.fail(`${dir} chưa có bản nháp`);
};
const { values } = parseArgs({ options: { from: { type: 'string' }, art: { type: 'string', default: '.cache/t17' } } });
const art = values.art, OUT = 'out/review/t17/', UNITY = `${art}/unity-in/`, LAYOUTS = 'scripts/mistfen-areas/';
for (const dir of [OUT, UNITY]) mkdirSync(dir, { recursive: true });
const areas = readdirSync(LAYOUTS).filter(f => f.endsWith('.txt')).sort().map(f => parseArea(readFileSync(LAYOUTS + f, 'utf8')));
for (const area of areas) assert.deepEqual(checkArea(area), [], area.id);
assert.deepEqual(checkStage(areas), []);

const root = mkdtempSync(`${art}/draft-`);
cpSync(values.from ?? newest('.cache/t16g'), root, { recursive: true });
const store = new PixelStore(root), id = readdirSync(root, { withFileTypes: true }).find(e => e.isDirectory())!.name;
const before = productionCatalog(store.load(id)), doc = store.load(id, true), oldIds = doc.assets.map(a => a.id);
for (const res of Object.values(doc.studio!.resources!)) if (res.blob) res.data = store.resourceStore(doc.id).read({ ...res, blob: res.blob });
const production = doc.studio!.production!, village = production.collections.find(c => c.id === 'village')!, profile = production.profiles.find(p => p.id === 'mistfen')!;

// 1. The boat and its night colours.
const picks = JSON.parse(readFileSync(`${art}/picks.json`, 'utf8')) as Record<string, string>, boat = boatAsset(`${art}/boat/${picks.boat}.txt`);
doc.assets.push(boat);
village.assets.push(boat.id);
production.assets.push({ assetId: boat.id, kind: 'prop', profileId: null, approved: null, exportId: 'mistfen-ferry-boat', ppu: 32,
  origin: { source: 'Claude vẽ trên lưới', author: '', license: 'unknown', note: `Mistfen T17, bản ${picks.boat}` } });
const known = new Map(profile.nightPalette), fresh = [...new Set(boat.frames.flatMap(f => [...composite(boat, f.id).data]))].filter(c => c & 255 && !known.has(c)).sort((a, b) => a - b);
profile.nightPalette = [...profile.nightPalette!, ...fresh.map(c => [c, nightColour(c)] as [number, number])];

// 2. Sounds, music and their rows in the table.
const list = ['short', 'music-day', 'music-night'].flatMap(part => JSON.parse(readFileSync(`${art}/wav/${part}.json`, 'utf8')) as
  { id: string; label: string; group: string; loop: boolean; variants: Record<string, { desc: string; files: string[] }> }[]);
const takes = new Map(list.map(({ id: key, label, group, loop, variants }) => {
  const pick = picks[key.startsWith('music') ? 'music' : key], { desc, files } = variants[pick];
  return [key, files.map((file, i) => {
    const row: ProductionSound = { id: files.length > 1 ? `${key}-${i + 1}` : key, name: `${group} · ${label}${files.length > 1 ? ` ${i + 1}` : ''}`,
      ...store.putSound(doc.id, readFileSync(`${art}/wav/${file}`)), loop, approved: null,
      origin: { source: 'Claude tổng hợp bằng mã', author: '', license: 'unknown', note: `Mistfen T17, bản ${pick}: ${desc}` } };
    production.sounds!.push(row);
    return row.id;
  })] as const;
}));
/** Mud keeps the dust of wet grass, which it has shown since T16G. */
const dust = (event: string) => production.cues!.find(c => c.event === event && c.surface === 'grass' && c.assetId === undefined)!.effectId;
const cue = (event: string, sound: string, extra: Partial<Cue> = {}): Cue => ({ event, sounds: takes.get(sound)!, gain: 1, pitch: 0, ...extra });
production.cues!.push(cue('step', 'step-mud', { surface: 'mud', effectId: dust('step'), pitch: .04 }), cue('land', 'land-mud', { surface: 'mud', effectId: dust('land'), pitch: .04 }),
  ...['door-locked', 'door-unlock', 'music-day', 'music-night'].map(event => cue(event, event)));

// 3. Maps and scenes. Stamps and map hashes read stored pixels, so they are pinned after the first save.
for (const area of areas) buildMap(doc, area);
const staged = doc.studio!.production!; // map commands replace doc.studio, so `production` above is now an old copy
const assetOf = (exportId: string) => { const row = staged.assets.find(a => a.exportId === exportId); assert.ok(row, `không có asset ${exportId}`); return doc.assets.find(a => a.id === row.assetId)!; };
const unset = { version: 1, sha256: '0'.repeat(64) }, backdrop = staged.scenes.find(s => s.id === 'house-5')!.backdrop!;
for (const area of areas) staged.scenes.push({ id: area.id, name: area.name, mapId: area.id, mapSha256: unset.sha256, time: 'day', backdrop: structuredClone(backdrop),
  placements: area.things.map((t): ScenePlacement => {
    const asset = assetOf(t.asset), tag = t.state ? asset.tags.find(g => g.name === t.state) : t.role ? undefined : asset.tags[0];
    assert.ok(!t.state || tag, `${t.id}: không có trạng thái ${t.state}`);
    return { id: t.id, assetId: asset.id, stamp: unset, tagId: tag?.id ?? null, x: t.x, y: t.y, ...(t.front && { front: true }), ...(t.role && { role: t.role, range: t.range ?? 0 }),
      ...(t.holds && { accessories: [{ assetId: assetOf(t.holds.asset).id, stamp: unset, tagId: null, point: t.holds.point }] }),
      ...(t.to && { link: { sceneId: t.to.area, placementId: t.to.thing, ...(t.key && { itemId: assetOf(t.key).id }) } }) };
  }) });
const first = store.save(doc.id, doc.revision, doc, 'T17A2: con đò, tiếng, nhạc, hai khu và cửa nối'), now = productionCatalog(first);
for (const scene of first.studio!.production!.scenes.filter(s => areas.some(a => a.id === s.id))) {
  scene.mapSha256 = now.maps[scene.mapId];
  for (const p of scene.placements) for (const ref of [p, ...p.accessories ?? []]) ref.stamp = now.assets[ref.assetId].stamp;
}
const saved = store.save(first.id, first.revision, first, 'T17A2: ghim bản đồ và asset của hai khu');

// 4. Nothing that was there moved.
const after = productionCatalog(saved);
assert.deepEqual(saved.assets.slice(0, oldIds.length).map(a => a.id), oldIds, 'ID tài sản cũ phải giữ nguyên');
for (const old of oldIds) assert.equal(after.assets[old].stamp.sha256, before.assets[old].stamp.sha256, `${old}: nội dung đổi`);
for (const [map, sha] of Object.entries(before.maps)) assert.equal(after.maps[map], sha, `${map}: bản đồ đổi`);

// 5. Draft packages, then pictures from an approved copy. The player is in neither.
for (const area of areas) {
  const result = productionRequest({ mode: 'production', operation: 'unity-package', root, projectId: id, revision: saved.revision, collectionId: 'village', sceneId: area.id, draft: true });
  writeFileSync(`${UNITY}${area.id}.zip`, result.data);
  recordExport(store.dir(id), result, createHash('sha256').update(result.data).digest('hex'), new Date());
}
writeFileSync(OUT + 'studio.zip', zipFiles(store.backupFiles(id)));
const reviewRoot = mkdtempSync(`${art}/review-`);
cpSync(root, reviewRoot, { recursive: true });
const review = new PixelStore(reviewRoot), open = review.load(id), facts = productionCatalog(open);
for (const row of open.studio!.production!.assets) row.approved = facts.assets[row.assetId].stamp;
const { revision } = review.save(id, open.revision, open);
for (const area of areas) {
  const day = wireParse(Buffer.from(productionRequest({ mode: 'production', operation: 'scene', root: reviewRoot, projectId: id, revision, sceneId: area.id }).data).toString()) as ScenePreview;
  const night = nightScenePreview(day), still = sceneFrameIndices(day, 0);
  for (const [label, scene, view] of [['ngay', day, {}], ['dem', night, { night: true }], ['mua', day, { rain: true }]] as const) writeFileSync(`${OUT}${area.id}-${label}.png`, encodePng(renderSceneFrame(scene, still, view)));
  console.log(`${area.id}: ${area.grid[0].length} cột, ${area.things.length} vật`);
}
console.log(`dự án: ${root}\ntiếng: ${staged.sounds!.length}, dòng nối: ${staged.cues!.length}, màu đêm mới: ${fresh.length}, tài sản trong collection: ${village.assets.length}`);
