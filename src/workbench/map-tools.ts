import { addMapLayer, createMap, getMap, MapStroke } from '../studio/map-commands.ts';
import type { PixelDocument } from '../studio/pixel/model.ts';
import { Img } from '../studio/raster.ts';
import { terrainSlot } from '../studio/terrain.ts';
import { atlasImage, renderMapCells } from '../studio/tilemap-render.ts';
import type { MapLayer, MapLayerMode, TerrainTileset, TileMap } from '../studio/tilemaps.ts';

/** Maps as an agent reads and writes them: rows of characters. '.' is empty, '#' is ground that picks its own edges,
 * a space leaves the cell alone, every other character is a tile ID given by the legend. */
const KEYS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
/** Most cells in one read or one paint call. */
export const MAX_AGENT_CELLS = 8192;
type Rect = { x: number; y: number; w: number; h: number };

const whole = (value: unknown, label: string, min = 0): number => {
  if (!Number.isInteger(value) || (value as number) < min) throw new Error(`${label} cần là số nguyên từ ${min}.`);
  return value as number;
};
const text = (value: unknown, label: string): string => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Thiếu ${label}.`);
  return value.trim();
};
/** By ID, or by name when only one carries it. */
function pick<T extends { id: string; name: string }>(items: readonly T[], ref: unknown, label: string): T {
  const key = text(ref, label), named = items.filter(i => i.name === key), found = items.find(i => i.id === key) ?? (named.length === 1 ? named[0] : undefined);
  if (found) return found;
  throw new Error(named.length ? `Có ${named.length} ${label} tên "${key}", hãy dùng ID.` : `Không tìm thấy ${label} "${key}". Đang có: ${items.map(i => `${i.name} (${i.id})`).join(', ') || 'chưa có cái nào'}.`);
}
const tilesets = (doc: PixelDocument) => Object.values(doc.studio?.tilesets ?? {});
export const findMap = (doc: PixelDocument, ref: unknown) => pick(Object.values(doc.studio?.mapIndex ?? {}), ref, 'bản đồ');
const selfJoining = (layer: MapLayer, set: TerrainTileset) => layer.mode !== 'regular' && set.tiles.some(t => t.mask !== null);

function region(map: TileMap, args: Record<string, unknown>): Rect {
  const x = whole(args.x ?? 0, 'x'), y = whole(args.y ?? 0, 'y');
  const w = whole(args.w ?? map.w - x, 'w', 1), h = whole(args.h ?? map.h - y, 'h', 1);
  if (x + w > map.w || y + h > map.h) throw new Error(`Vùng ${x},${y} ${w}×${h} vượt ra ngoài bản đồ ${map.w}×${map.h} ô.`);
  if (w * h > MAX_AGENT_CELLS) throw new Error(`Vùng ${w * h} ô quá lớn, mỗi lần tối đa ${MAX_AGENT_CELLS} ô. Chọn x, y, w, h nhỏ hơn.`);
  return { x, y, w, h };
}

const scaleFor = (img: Img) => Math.max(1, Math.min(4, Math.floor(1024 / Math.max(img.w, img.h))));
function enlarge(img: Img, scale: number): Img {
  if (scale === 1) return img;
  const out = new Img(img.w * scale, img.h * scale);
  for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) out.data[y * out.w + x] = img.data[Math.floor(y / scale) * img.w + Math.floor(x / scale)];
  return out;
}

export function listMaps(doc: PixelDocument) {
  return {
    maps: Object.values(doc.studio?.mapIndex ?? {}).map(m => ({ id: m.id, name: m.name, w: m.w, h: m.h, layers: m.layers.map(l => ({ id: l.id, name: l.name })) })),
    tilesets: tilesets(doc).map(set => ({ id: set.id, name: set.name, tileSize: set.tileSize, tiles: set.tiles.length })),
  };
}

/** Every tile of one set with its place in the atlas picture, for layers where tiles are placed by ID. */
export function readTileset(doc: PixelDocument, ref: unknown) {
  const set = pick(tilesets(doc), ref, 'tileset'), img = atlasImage(doc, set), scale = scaleFor(img);
  return {
    img: enlarge(img, scale),
    data: {
      tileset: { id: set.id, name: set.name, assetId: set.assetId, tileSize: set.tileSize }, imageScale: scale,
      tiles: set.tiles.map(t => ({ id: t.id, x: t.x * scale, y: t.y * scale, collision: t.collision, ...(t.floor && { floor: t.floor }), ...(t.attributes && { attributes: t.attributes }) })),
    },
  };
}

function layerText(doc: PixelDocument, map: TileMap, layer: MapLayer, area: Rect) {
  const set = doc.studio!.tilesets![layer.tilesetId], stroke = new MapStroke(doc, map.id, layer.id, true);
  const ground = new Set(selfJoining(layer, set) ? set.tiles.filter(t => t.mask !== null).map(t => t.id) : []), keys = new Map<number, string>();
  const rows = Array.from({ length: area.h }, (_, dy) => Array.from({ length: area.w }, (_, dx) => {
    const id = stroke.get(area.x + dx, area.y + dy);
    if (!id) return '.';
    if (ground.has(id)) return '#';
    if (!keys.has(id)) {
      if (keys.size === KEYS.length) throw new Error(`Layer "${layer.name}" có hơn ${KEYS.length} loại ô trong vùng này. Đọc vùng nhỏ hơn.`);
      keys.set(id, KEYS[keys.size]);
    }
    return keys.get(id)!;
  }).join(''));
  return {
    id: layer.id, name: layer.name, tileset: set.id, tilesetName: set.name, mode: layer.mode ?? 'autotile', visible: layer.visible, locked: layer.locked,
    legend: Object.fromEntries([...keys].map(([id, key]) => [key, id])), rows,
  };
}

export function readMap(doc: PixelDocument, args: Record<string, unknown>) {
  const map = findMap(doc, args.map), area = region(map, args);
  const layers = args.layer === undefined ? map.layers : [pick(map.layers, args.layer, 'layer bản đồ')];
  return { map, area, data: { map: { id: map.id, name: map.name, w: map.w, h: map.h }, region: area, layers: layers.map(l => layerText(doc, map, l, area)) } };
}

/** The region as the Studio draws it, enlarged by whole pixels so single tiles can be told apart. */
export function drawMap(doc: PixelDocument, mapId: string, area: Rect): Img {
  const img = renderMapCells(doc, mapId, area);
  return enlarge(img, scaleFor(img));
}

/** Changes `doc`; the caller saves it once. Either the whole call lands or nothing does. */
export function editMap(doc: PixelDocument, args: Record<string, unknown>): { map: TileMap; area: Rect; changed: number; layerId: string } {
  const action = text(args.action, 'action');
  const size = (id: string) => { const map = getMap(doc, id); return { map, area: { x: 0, y: 0, w: map.w, h: map.h }, changed: 0 }; };
  if (action === 'create') {
    const id = createMap(doc, pick(tilesets(doc), args.tileset, 'tileset').id, text(args.name, 'name'), whole(args.w, 'w', 1), whole(args.h, 'h', 1));
    return { ...size(id), layerId: getMap(doc, id).layers[0].id };
  }
  const map = findMap(doc, args.map);
  if (action === 'add_layer') {
    const mode = args.mode === undefined ? undefined : text(args.mode, 'mode');
    if (mode !== undefined && mode !== 'autotile' && mode !== 'regular') throw new Error('mode cần là autotile hoặc regular.');
    const layerId = addMapLayer(doc, map.id, pick(tilesets(doc), args.tileset, 'tileset').id, text(args.name, 'name'), { mode: mode as MapLayerMode | undefined });
    return { ...size(map.id), layerId };
  }
  if (action !== 'paint') throw new Error(`edit_map action không hợp lệ: ${action}`);

  const layer = pick(map.layers, args.layer, 'layer bản đồ'), set = doc.studio!.tilesets![layer.tilesetId], joins = selfJoining(layer, set), known = new Set(set.tiles.map(t => t.id));
  const tileId = (tile: unknown): number => {
    if (tile === 'empty' || tile === 0) return 0;
    if (tile === 'terrain') {
      if (!joins) throw new Error(`Layer "${layer.name}" không tự ghép ô. Dùng ID ô của tileset "${set.name}".`);
      return set.tiles[terrainSlot(255)].id;
    }
    if (!known.has(tile as number)) throw new Error(`Ô ${JSON.stringify(tile)} không có trong tileset "${set.name}". Xem ID bằng get_map.`);
    return tile as number;
  };
  // Everything is read and checked before the first cell is painted.
  const cells = new Map<number, number>();
  const put = (x: number, y: number, id: number) => {
    if (x < 0 || y < 0 || x >= map.w || y >= map.h) throw new Error(`Ô ${x},${y} nằm ngoài bản đồ ${map.w}×${map.h}.`);
    cells.set(y * map.w + x, id);
    if (cells.size > MAX_AGENT_CELLS) throw new Error(`Mỗi lần vẽ tối đa ${MAX_AGENT_CELLS} ô.`);
  };
  if (args.rows !== undefined) {
    if (!Array.isArray(args.rows) || args.rows.some(r => typeof r !== 'string')) throw new Error('rows cần là mảng chuỗi.');
    const legend = (args.legend ?? {}) as Record<string, unknown>, x0 = whole(args.x ?? 0, 'x'), y0 = whole(args.y ?? 0, 'y');
    const ids = new Map<string, number | undefined>([[' ', undefined], ['.', 0]]);
    (args.rows as string[]).forEach((row, dy) => [...row].forEach((key, dx) => {
      if (!ids.has(key)) {
        if (key !== '#' && !Object.hasOwn(legend, key)) throw new Error(`Ký tự "${key}" ở hàng ${dy}, cột ${dx} không có trong legend.`);
        ids.set(key, tileId(Object.hasOwn(legend, key) ? legend[key] : 'terrain'));
      }
      const id = ids.get(key);
      if (id !== undefined) put(x0 + dx, y0 + dy, id);
    }));
  }
  if (args.cells !== undefined) {
    if (!Array.isArray(args.cells)) throw new Error('cells cần là mảng.');
    for (const cell of args.cells as Record<string, unknown>[]) {
      const x = whole(cell?.x, 'cells.x'), y = whole(cell?.y, 'cells.y'), w = whole(cell.w ?? 1, 'cells.w', 1), h = whole(cell.h ?? 1, 'cells.h', 1), id = tileId(cell.tile);
      if (x + w > map.w || y + h > map.h) throw new Error(`Khối ${x},${y} ${w}×${h} nằm ngoài bản đồ ${map.w}×${map.h}.`);
      for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) put(x + dx, y + dy, id);
    }
  }
  if (!cells.size) throw new Error('Không có ô nào để vẽ. Gửi rows hoặc cells.');

  const stroke = new MapStroke(doc, map.id, layer.id), ground = new Set(joins ? set.tiles.filter(t => t.mask !== null).map(t => t.id) : []);
  let changed = 0, x1 = map.w, y1 = map.h, x2 = 0, y2 = 0;
  for (const [at, id] of cells) {
    const x = at % map.w, y = Math.floor(at / map.w), old = stroke.get(x, y);
    x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y);
    // Ground on ground would only redraw the same edges.
    if (old === id || (ground.has(old) && ground.has(id))) continue;
    stroke.set(x, y, id); changed++;
  }
  if (changed) stroke.commit(); else stroke.cancel();
  x1 = Math.max(0, x1 - 1); y1 = Math.max(0, y1 - 1);
  return { map: getMap(doc, map.id), area: { x: x1, y: y1, w: Math.min(map.w, x2 + 2) - x1, h: Math.min(map.h, y2 + 2) - y1 }, changed, layerId: layer.id };
}
