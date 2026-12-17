// Builds the Mistfen marsh project (T16B). `review` writes the preview images and a Studio backup.
// `unity` exports two packages through Studio, the second with a redrawn tile and a longer dock, plus what Unity must show.
// `assets` rewrites assets/tilesets/mistfen.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { serveStudio } from '../src/node/studio/server.ts';
import { productionCatalog } from '../src/node/studio/production-worker.ts';
import { emptyProduction } from '../src/studio/production.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { encodePng } from '../src/node/studio/png.ts';
import { Img } from '../src/studio/raster.ts';
import { newAsset, newDocument, type PixelDocument } from '../src/studio/pixel/model.ts';
import { addMapLayer, createMap, getMap, MapStroke, registerTileset, saveMapStamp, setTileAttributes, setTileCollision, setTileDisplay, setTileFloor, readMapCell, updateMapLayer } from '../src/studio/map-commands.ts';
import { terrainSlot } from '../src/studio/terrain.ts';
import { renderMapCells } from '../src/studio/tilemap-render.ts';
import { buildPlatformerParallaxLayers } from '../src/studio/platformer-environment.ts';
import { groundAtlas, MISTFEN_PALETTE, mistfenPieces, paste, pieceAtlas } from './mistfen-art.ts';

export const MAP = 'mistfen-marsh', WIDTH = 60, HEIGHT = 13;
const pieces = mistfenPieces(), idOf = new Map(pieces.map((p, i) => [p.name, i + 1]));
const id = (name: string) => { const v = idOf.get(name); if (!v) throw Error(`Không có mảnh ${name}`); return v; };

export function mistfenProject(): PixelDocument {
  const doc = newDocument('Đầm Mistfen', 128, 96);
  doc.assets.length = 0;
  for (const [name, set, image] of [['Đất phủ cỏ', 'mistfen-grass', groundAtlas('grass')], ['Đất bùn', 'mistfen-mud', groundAtlas('mud')], ['Mảnh đầm lầy', 'mistfen-pieces', pieceAtlas()]] as const) {
    const asset = newAsset(name, 128, 96);
    asset.palette = Object.values(MISTFEN_PALETTE);
    Object.values(asset.cels)[0]?.data?.set(image.data) ?? addCel(asset, image);
    doc.assets.push(asset);
    registerTileset(doc, asset.id, asset.frames[0].id, 16, name, set, { group: 'mistfen' });
  }
  pieces.forEach((p, i) => {
    setTileCollision(doc, 'mistfen-pieces', i + 1, p.collision);
    if (p.floor) setTileFloor(doc, 'mistfen-pieces', i + 1, p.floor);
    if (p.attributes) setTileAttributes(doc, 'mistfen-pieces', i + 1, p.attributes);
  });
  for (const set of ['mistfen-grass', 'mistfen-mud']) {
    setTileCollision(doc, set, 48, 'solid');
    setTileDisplay(doc, set, 47, { variants: [{ tileId: 47, weight: 7 }, { tileId: 48, weight: 1 }] });
  }
  return doc;
}
function addCel(asset: ReturnType<typeof newAsset>, image: Img) {
  const cel = { id: crypto.randomUUID(), data: image.data };
  asset.cels[cel.id] = cel; asset.layers[0].cels[asset.frames[0].id] = cel.id;
}

type Cell = [x: number, y: number, name: string];
const run = (x: number, to: number, y: number, name: string | ((x: number) => string)): Cell[] =>
  Array.from({ length: to - x + 1 }, (_, i) => [x + i, y, typeof name === 'string' ? name : name(x + i)]);
/** Standing row of plain ground per column range. Slopes sit on top of it. */
const GROUND: [from: number, to: number, row: number, surface: 'grass' | 'mud'][] = [
  [0, 7, 9, 'grass'], [8, 14, 8, 'grass'], [15, 19, 9, 'grass'], [20, 22, 9, 'mud'], [23, 29, 10, 'mud'], [30, 41, 12, 'mud'],
  [42, 46, 9, 'mud'], [47, 51, 9, 'grass'], [52, 56, 8, 'grass'], [57, 59, 7, 'grass'],
];
const SLOPES: Cell[] = [
  [6, 8, 'grass-up-low'], [7, 8, 'grass-up-high'], [15, 8, 'grass-down-high'], [16, 8, 'grass-down-low'],
  [23, 9, 'mud-down-high'], [24, 9, 'mud-down-low'], [50, 8, 'grass-up-low'], [51, 8, 'grass-up-high'], [55, 7, 'grass-up-low'], [56, 7, 'grass-up-high'],
  [10, 7, 'grass-half-left'], [11, 7, 'grass-half'], [12, 7, 'grass-half-right'],
  [26, 9, 'mud-half-left'], [27, 9, 'mud-half'], [28, 9, 'mud-half-right'], [44, 8, 'mud-half-left'], [45, 8, 'mud-half-right'],
  [19, 9, 'grass-to-mud'], [47, 9, 'mud-to-grass'],
];
const UNDER: Cell[] = SLOPES.flatMap(([x, y, n]): Cell[] => {
  const [surface, way, part] = n.split('-');
  if (part === 'low') return [[x, y + 1, `${surface}-under-${way}`]];
  if (part === 'high') return [[x, y + 1, `under-${way}-high`]];
  return way === 'half' ? [[x, y + 1, 'under-half']] : [];
});
const DOCK: Cell[] = [
  ...run(29, 34, 9, x => x === 29 ? 'dock-left' : x === 32 ? 'dock-post' : x === 34 ? 'dock-right' : 'dock'),
  ...run(37, 41, 9, x => x === 37 ? 'dock-left' : x === 39 ? 'dock-post' : x === 41 ? 'dock-right' : 'dock'),
  [32, 8, 'post-head'], [39, 8, 'post-head'],
];
const BEHIND: Cell[] = [[2, 8, 'tuft'], [13, 7, 'tuft'], [18, 8, 'tuft'], [49, 8, 'tuft'], [53, 7, 'tuft'], [58, 6, 'tuft'],
  [3, 9, 'roots'], [9, 8, 'roots'], [48, 9, 'roots'], [54, 8, 'roots'], [1, 11, 'stones'], [21, 10, 'stones'], [43, 10, 'stones'], [58, 9, 'stones'], [12, 10, 'stones']];
const WATER: Cell[] = [
  [24, 9, 'water-shore-left'], ...run(25, 40, 9, x => x % 3 ? 'water-top' : 'water-top-b'), [41, 9, 'water-bank-right'],
  ...run(30, 41, 10, 'water-fade'), ...run(30, 41, 11, 'water-deep'),
];
const FRONT: Cell[] = [
  [32, 9, 'post-water'], [32, 10, 'post-under'], [32, 11, 'post-foot'], [39, 9, 'post-water'], [39, 10, 'post-under'], [39, 11, 'post-foot'], [29, 9, 'reed'], [29, 8, 'reed-top'], [35, 9, 'lily'],
];

export function mistfenMap(doc: PixelDocument, longer = false): void {
  createMap(doc, 'mistfen-mud', 'Đầm Mistfen · ba màn hình', WIDTH, HEIGHT, MAP);
  const first = getMap(doc, MAP).layers[0].id;
  updateMapLayer(doc, MAP, first, { name: 'Đất bùn' });
  const layer = (name: string, set = 'mistfen-pieces', options = {}) => addMapLayer(doc, MAP, set, name, { mode: 'regular', ...options });
  const grass = addMapLayer(doc, MAP, 'mistfen-grass', 'Đất phủ cỏ');
  const shapes = layer('Dốc và bậc'), under = layer('Dưới dốc, trang trí', undefined, { collision: false }), dock = layer('Bến gỗ');
  const water = layer('Nước', undefined, { drawClass: 'overhead', collision: false }), front = layer('Trước nước', undefined, { drawClass: 'overhead', collision: false });
  const put = (layerId: string, cells: [number, number, number][]) => {
    const stroke = new MapStroke(doc, MAP, layerId);
    for (const [x, y, tile] of cells) stroke.set(x, y, tile);
    stroke.commit();
  };
  const named = (cells: Cell[]) => cells.map(([x, y, n]): [number, number, number] => [x, y, id(n)]);
  put(shapes, named(SLOPES));
  for (const surface of ['mud', 'grass'] as const) {
    const cells: [number, number, number][] = [];
    for (const [from, to, row, s] of GROUND) if (s === surface) for (let x = from; x <= to; x++) for (let y = row; y < HEIGHT; y++) {
      if (!SLOPES.some(([sx, sy]) => sx === x && sy === y)) cells.push([x, y, 1]);
    }
    put(surface === 'mud' ? first : grass, cells);
  }
  // Past the map edge the ground carries on, so the border shows no wall or underside.
  const map = () => getMap(doc, MAP), terrain = (x: number, y: number) => {
    const cx = Math.max(0, Math.min(WIDTH - 1, x)), cy = Math.max(0, Math.min(HEIGHT - 1, y));
    return [first, grass, shapes].some(l => readMapCell(doc, map(), map().layers.find(o => o.id === l)!, cx, cy));
  };
  for (const layerId of [first, grass]) {
    const cells: [number, number, number][] = [];
    for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) {
      if (x && y && x < WIDTH - 1 && y < HEIGHT - 1) continue;
      if (!readMapCell(doc, map(), map().layers.find(l => l.id === layerId)!, x, y)) continue;
      let mask = 0;
      for (const [dx, dy, bit] of [[0, -1, 1], [1, 0, 2], [0, 1, 4], [-1, 0, 8], [1, -1, 16], [1, 1, 32], [-1, 1, 64], [-1, -1, 128]]) if (terrain(x + dx, y + dy)) mask |= bit;
      cells.push([x, y, terrainSlot(mask) + 1]);
    }
    const stroke = new MapStroke(doc, MAP, layerId);
    for (const [x, y, tile] of cells) stroke.set(x, y, tile, false);
    stroke.commit();
  }
  put(under, named([...UNDER, ...BEHIND])); put(dock, named(longer ? [...DOCK.filter(c => c[0] !== 34), ...run(34, 35, 9, x => x === 35 ? 'dock-right' : 'dock')] : DOCK)); put(water, named(WATER)); put(front, named(FRONT));
  // Fixed IDs, so building the project again gives the same map and the same choice of tile variants.
  getMap(doc, MAP).layers.forEach((l, i) => { l.id = `mistfen-layer-${i}`; });
  const stamp = (name: string, rows: string[][]) => saveMapStamp(doc, MAP, { name, tilesetId: 'mistfen-pieces', w: rows[0].length, h: rows.length, tiles: rows.flat().map(n => n ? id(n) : 0) });
  for (const [s, vn] of [['grass', 'cỏ'], ['mud', 'bùn']]) {
    stamp(`Dốc ${vn} lên phải`, [[`${s}-up-low`, `${s}-up-high`]]); stamp(`Dốc ${vn} xuống phải`, [[`${s}-down-high`, `${s}-down-low`]]);
    stamp(`Nửa bậc ${vn}`, [[`${s}-half-left`, `${s}-half`, `${s}-half-right`]]);
  }
}

/** The owner approved these tiles on 2026-12-16, so the project is ready to export. The stamps need the stored pixels, so the project is created first. */
function create(store: PixelStore, doc: PixelDocument): PixelDocument {
  const id = store.create(doc.name, 16, 16, 0, doc).id, saved = store.load(id, true);
  approve(saved);
  return store.save(id, saved.revision, saved);
}
function approve(doc: PixelDocument): void {
  const facts = productionCatalog(doc), ids = ['mistfen-grass', 'mistfen-mud', 'mistfen-pieces'];
  doc.studio!.production = { ...emptyProduction(),
    assets: doc.assets.map((a, i) => ({ assetId: a.id, kind: 'tileset', profileId: null, approved: facts.assets[a.id].stamp, exportId: ids[i], ppu: 32,
      origin: { source: 'Vẽ trong dự án LumaSprite', author: '', license: 'unknown', note: 'Ảnh mẫu tham khảo do Antigravity tạo' } })),
    collections: [{ id: MAP, name: 'Đầm Mistfen', profileId: null, assets: doc.assets.map(a => a.id), exportId: MAP }],
    scenes: [{ id: MAP, name: 'Đầm Mistfen', mapId: MAP, mapSha256: facts.maps[MAP], placements: [] }] };
}
/** Standing heights per pixel column, measured up from the bottom of the map. */
function surfaces(doc: PixelDocument) {
  const map = getMap(doc, MAP), solid: number[][] = [], oneWay: number[][] = [];
  for (let x = 0; x < WIDTH * 16; x++) {
    const cells = new Map<number, number>(); solid.push([]); oneWay.push([]);
    for (const l of map.layers) if (l.collision !== false) for (let y = 0; y < HEIGHT; y++) {
      const t = doc.studio!.tilesets![l.tilesetId].tiles.find(o => o.id === readMapCell(doc, map, l, x >> 4, y));
      if (!t || t.collision === 'empty') continue;
      const [a, b] = t.floor ?? [16, 16], top = (HEIGHT - 1 - y) * 16 + a + (b - a) * ((x & 15) + .5) / 16;
      if (t.collision === 'solid') cells.set(y, top); else oneWay[x].push(top);
    }
    // Only tops with air above them can be stood on.
    for (const [y, top] of cells) if (!cells.has(y - 1)) solid[x].push(top);
  }
  return { solid, oneWay };
}
async function unity() {
  const dir = process.argv[3] === 'house' ? '.cache/t16c/unity-in' : '.cache/t16b/unity-in';
  if (process.argv[3] !== 'house') rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const root = mkdtempSync(join(tmpdir(), 'mistfen-')), app = await serveStudio(root, { port: 0 });
  try {
    for (const step of [1, 2]) {
      const doc = mistfenProject(); doc.id = 'mistfen';
      mistfenMap(doc, step === 2);
      if (step === 2) for (const cel of Object.values(doc.assets[0].cels)) for (let i = 0; i < 16; i++) cel.data![(5 * 16 + 4) * 128 + 6 * 16 + i] = MISTFEN_PALETTE.z;
      const api = new URL('/api/pixel/projects', app.url).href, saved = create(new PixelStore(root), doc);
      const res = await fetch(`${api}/${saved.id}/production?${new URLSearchParams({ operation: 'unity-package', revision: String(saved.revision), collectionId: MAP, sceneId: MAP })}`);
      if (!res.ok) throw Error(await res.text());
      writeFileSync(`${dir}/marsh-${step}.zip`, Buffer.from(await res.arrayBuffer()));
      writeFileSync(`${dir}/marsh-${step}.png`, encodePng(renderMapCells(doc, MAP)));
      writeFileSync(`${dir}/marsh-${step}.json`, JSON.stringify(surfaces(doc)));
    }
    console.log(dir);
  } finally { await app.close(); rmSync(root, { recursive: true, force: true }); }
}

const hero = (clip: string, frame: number) => {
  const s = JSON.parse(readFileSync('out/review/t14/sources.json', 'utf8'))[clip], [w, h] = s.motion.canvas;
  return { img: new Img(w, h, Uint32Array.from(s.pixels[frame])), pivot: s.motion.pivot as [number, number] };
};
const zoom = (img: Img, k: number) => { const out = new Img(img.w * k, img.h * k); for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) out.set(x, y, img.get(Math.floor(x / k), Math.floor(y / k))); return out; };
const crop = (img: Img, x: number, y: number, w: number, h: number) => { const out = new Img(w, h); for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) out.set(u, v, img.get(x + u, y + v)); return out; };

function review() {
  const dir = 'out/review/t16b'; mkdirSync(dir, { recursive: true });
  const doc = mistfenProject(); mistfenMap(doc);
  const png = (name: string, img: Img) => writeFileSync(`${dir}/${name}.png`, encodePng(img));
  for (const [name, img] of [['grass', groundAtlas('grass')], ['mud', groundAtlas('mud')], ['pieces', pieceAtlas()]] as const) { png(`atlas-${name}`, img); png(`atlas-${name}-x5`, zoom(img, 5)); }
  const layers = getMap(doc, MAP).layers, show = (over: boolean) => {
    layers.forEach(l => { l.visible = (l.drawClass === 'overhead') === over; });
    const img = renderMapCells(doc, MAP); layers.forEach(l => { l.visible = true; }); return img;
  };
  const back = show(false), over = show(true), sky = buildPlatformerParallaxLayers(320, 208);
  const scene = new Img(WIDTH * 16, HEIGHT * 16);
  for (let x = 0; x < scene.w; x += 320) for (const part of [sky.sky, sky.far, sky.mid, sky.near]) paste(scene, part, x, 0);
  paste(scene, back, 0, 0);
  // Feet sit one row above the standing line: pivot + 1 is the floor edge.
  const stand = (clip: string, frame: number, x: number, floor: number, flip = false) => { const { img, pivot } = hero(clip, frame); paste(scene, img, x - pivot[0], floor - pivot[1] - 1, flip); };
  stand('Ranger/Idle', 0, 60, 144); stand('Knight/Run', 2, 112, 136); stand('Ranger/Run', 3, 256, 136, true);
  stand('Ranger/Idle', 0, 400, 160); stand('Knight/Idle', 0, 490, 144); stand('Ranger/Run', 1, 700, 144); stand('Knight/Idle', 0, 860, 128);
  paste(scene, over, 0, 0);
  png('scene', scene);
  const shown = new Img(scene.w, scene.h, scene.data.slice()), map = getMap(doc, MAP);
  for (const l of map.layers) if (l.collision !== false) for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) {
    const t = doc.studio!.tilesets![l.tilesetId].tiles.find(o => o.id === readMapCell(doc, map, l, x, y));
    if (!t || t.collision === 'empty') continue;
    for (let u = 0; u < 16; u++) {
      const [a, b] = t.floor ?? [16, 16], top = 16 - Math.ceil(a + (b - a) * (u + .5) / 16);
      for (let v = top; v < (t.collision === 'solid' ? 16 : 3); v++) {
        const edge = v === top, old = scene.get(x * 16 + u, y * 16 + v);
        shown.set(x * 16 + u, y * 16 + v, edge ? (t.collision === 'solid' ? 0xff5577ff : 0xffd166ff) : (((old >>> 1) & 0x7f7f7f00) + 0x66203000 | 255) >>> 0);
      }
    }
  }
  png('collision-x2', zoom(shown, 2));
  for (let i = 0; i < 3; i++) png(`screen-${i + 1}-x4`, zoom(crop(scene, i * 320, 0, 320, 208), 4));
  console.log(dir);
}
/** Studio opens a backup as a folder. */
function backup(dir: string) {
  const root = mkdtempSync(join(tmpdir(), 'mistfen-'));
  try {
    const store = new PixelStore(root), doc = mistfenProject(); mistfenMap(doc);
    const saved = create(store, doc);
    rmSync(dir, { recursive: true, force: true });
    for (const file of store.backupFiles(saved.id)) { const to = join(dir, file.path); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, file.data); }
    console.log(dir);
  } finally { rmSync(root, { recursive: true, force: true }); }
}
/** Approved tiles as plain files, for use outside Studio. */
function assets() {
  const dir = 'assets/tilesets/mistfen'; mkdirSync(dir, { recursive: true });
  for (const [name, img] of [['grass', groundAtlas('grass')], ['mud', groundAtlas('mud')], ['pieces', pieceAtlas()]] as const) writeFileSync(`${dir}/${name}.png`, encodePng(img));
  writeFileSync(`${dir}/pieces.json`, JSON.stringify(pieces.map(({ name, title, collision, floor, attributes }, i) => ({ id: i + 1, name, title, collision, ...(floor && { floor }), attributes })), null, 2) + '\n');
  console.log(dir);
}
if (process.argv[2] === 'assets') assets();
if (process.argv[2] === 'review') { review(); backup('out/review/t16b/studio-backup'); }
if (process.argv[2] === 'unity') await unity();
