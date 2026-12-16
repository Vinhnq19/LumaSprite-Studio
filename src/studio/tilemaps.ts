import type { PixelDocument } from './pixel/model.ts';
import { validateResourceId } from './resources.ts';
import type { StudioResource } from './resources.ts';
import { ATLAS_COLUMNS, ATLAS_ROWS, CANONICAL_MASKS } from './terrain.ts';
import type { TileSize } from './terrain.ts';

export const MAP_CHUNK_SIZE = 32;
export const MAX_MAPS = 32;
export const MAX_TILESETS = 32;
export const MAX_MAP_LAYERS = 16;
export const MAX_MAP_STAMPS = 64;
export const MAX_TILE_ATTRIBUTES = 32;
export type TileAttributeValue = string | number | boolean;
export type TileAttributes = Record<string, TileAttributeValue>;
export type TileDrawClass = 'floor' | 'sorted' | 'overhead';
export type MapLayerMode = 'autotile' | 'regular';
export interface TileVariantRef { tileId: number; weight: number }
export interface TileStamp { id: string; name: string; tilesetId: string; w: number; h: number; tiles: number[]; attributes?: TileAttributes }
export type TileCollision = 'empty' | 'solid' | 'one-way';
export interface TerrainTile {
  id: number; mask: number | null; x: number; y: number; collision: TileCollision;
  attributes?: TileAttributes; drawClass?: TileDrawClass; drawOffset?: { x: number; y: number }; variants?: TileVariantRef[]; frameIds?: string[];
  /** Side view: standing height in pixels at the left and right edge. Absent means a full block. */
  floor?: [number, number];
}
export interface TerrainTileset {
  version: 1; id: string; name: string; assetId: string; frameId: string; tileSize: TileSize; tiles: TerrainTile[];
  group?: string; frameDurationMs?: number; lapPx?: number;
}
export interface MapLayer {
  id: string; name: string; visible: boolean; locked: boolean; opacity: number; tilesetId: string; chunks: Record<string, string>;
  mode?: MapLayerMode; collision?: boolean; drawClass?: TileDrawClass; seed?: number;
}
export interface TileMap { version: 1; id: string; name: string; w: number; h: number; layers: MapLayer[]; stamps?: TileStamp[] }

/** Maximum number of cells that atlas art can overhang in each direction. */
export function tileDrawMargins(set: TerrainTileset) {
  let left = 0, right = 0, top = 0, bottom = 0;
  for (const { drawOffset } of set.tiles) {
    if (!drawOffset) continue;
    left = Math.max(left, -drawOffset.x); right = Math.max(right, drawOffset.x);
    top = Math.max(top, -drawOffset.y); bottom = Math.max(bottom, drawOffset.y);
  }
  return { left: Math.ceil(left / set.tileSize), right: Math.ceil(right / set.tileSize),
    top: Math.ceil(top / set.tileSize), bottom: Math.ceil(bottom / set.tileSize) };
}

function object(value: unknown, keys?: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw new Error('Dữ liệu tileset/bản đồ phải là object thuần.');
  const out = value as Record<string, unknown>;
  if (keys) for (const key of Object.keys(out)) if (!keys.includes(key)) throw new Error(`Trường bản đồ/tileset không hỗ trợ: ${key}.`);
  return out;
}
export function mapId(value: unknown): string { return validateResourceId(value); }
export function mapName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 100) throw new Error('Tên phải có 1–100 ký tự.');
  return value.trim();
}
function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new Error(`Giá trị phải là số nguyên ${min}–${max}.`);
  return value;
}
function flag(value: unknown): boolean { if (typeof value !== 'boolean') throw new Error('Cờ bản đồ phải là boolean.'); return value; }

function drawClass(value: unknown): TileDrawClass {
  if (value !== 'floor' && value !== 'sorted' && value !== 'overhead') throw new Error('Lớp vẽ không hợp lệ.');
  return value;
}
export function validateTileDrawOffset(value: unknown): { x: number; y: number } {
  const offset = object(value, ['x', 'y']);
  return { x: integer(offset.x, -64, 64), y: integer(offset.y, -64, 64) };
}
export function validateTileFloor(value: unknown, size: number, collision: unknown): [number, number] {
  if (!Array.isArray(value) || value.length !== 2) throw new Error('Độ cao mặt sàn cần hai số, mép trái và mép phải.');
  if (collision === 'empty') throw new Error('Ô không có va chạm thì không có độ cao mặt sàn.');
  const floor: [number, number] = [integer(value[0], 0, size), integer(value[1], 0, size)];
  if (!floor[0] && !floor[1]) throw new Error('Mặt sàn phải cao hơn đáy ô.');
  return floor;
}
export function validateTileVariants(value: unknown): TileVariantRef[] {
  if (!Array.isArray(value) || !value.length || value.length > 16) throw new Error('Cần 1–16 biến thể ô.');
  return Array.from(value, item => {
    const { tileId, weight } = object(item, ['tileId', 'weight']);
    if (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0 || weight > 10000) throw new Error('Trọng số biến thể không hợp lệ.');
    return { tileId: integer(tileId, 1, 0xffffffff), weight };
  });
}
export function validateTileAttributes(value: unknown): TileAttributes {
  const entries = Object.entries(object(value));
  if (entries.length > MAX_TILE_ATTRIBUTES) throw new Error(`Tối đa ${MAX_TILE_ATTRIBUTES} thuộc tính ô.`);
  const attributes: TileAttributes = {};
  for (const [key, v] of entries) {
    if (!key.trim() || key.length > 48 || key === '__proto__' || key === 'prototype' || Object.hasOwn(Object.prototype, key)) throw new Error('Tên thuộc tính ô không hợp lệ.');
    // A lone string $rgba is reserved by the document wire format for pixel buffers.
    if (entries.length === 1 && key === '$rgba' && typeof v === 'string') throw new Error('Tên $rgba dành riêng cho dữ liệu pixel.');
    if (!(typeof v === 'string' && v.length <= 200 || typeof v === 'number' && Number.isFinite(v) || typeof v === 'boolean')) throw new Error('Giá trị thuộc tính ô không hợp lệ.');
    attributes[key] = typeof v === 'number' && v === 0 ? 0 : v;
  }
  return attributes;
}

export function validateTilesets(value: unknown, doc?: PixelDocument): Record<string, TerrainTileset> {
  const entries = object(value), out: Record<string, TerrainTileset> = {};
  if (Object.keys(entries).length > MAX_TILESETS) throw new Error(`Tối đa ${MAX_TILESETS} tileset.`);
  for (const [key, input] of Object.entries(entries)) {
    mapId(key);
    const v = object(input, ['version', 'id', 'name', 'assetId', 'frameId', 'tileSize', 'tiles', 'group', 'frameDurationMs', 'lapPx']);
    if (v.version !== 1 || mapId(v.id) !== key) throw new Error('Phiên bản hoặc ID tileset không khớp.');
    const size = v.tileSize;
    if (size !== 16 && size !== 32) throw new Error('Tileset chỉ hỗ trợ ô 16 hoặc 32 px.');
    const assetId = mapId(v.assetId), frameId = mapId(v.frameId);
    const asset = doc?.assets.find(a => a.id === assetId);
    if (doc && (!asset || asset.w !== size * ATLAS_COLUMNS || asset.h !== size * ATLAS_ROWS || !asset.frames.some(f => f.id === frameId))) throw new Error('Atlas đang được tileset sử dụng phải giữ kích thước 8×6 ô và frame nguồn. Hãy gỡ hoặc chuyển liên kết trước.');
    if (!Array.isArray(v.tiles) || v.tiles.length !== 48) throw new Error('Atlas phải có 47 ô chuẩn và một ô dự phòng.');
    const ids = new Set<number>();
    const tiles = Array.from(v.tiles, (input, slot) => {
      const t = object(input, ['id', 'mask', 'x', 'y', 'collision', 'attributes', 'drawClass', 'drawOffset', 'variants', 'frameIds', 'floor']);
      const id = integer(t.id, 1, 0xffffffff);
      if (ids.has(id)) throw new Error('ID ô bị trùng trong tileset.');
      ids.add(id);
      const expected = CANONICAL_MASKS[slot] ?? null;
      if (t.mask !== expected) throw new Error('Thứ tự mask tileset không đúng chuẩn pxl 47 ô.');
      if (t.x !== slot % ATLAS_COLUMNS * size || t.y !== Math.floor(slot / ATLAS_COLUMNS) * size) throw new Error('Vị trí ô không khớp lưới atlas.');
      if (!['empty', 'solid', 'one-way'].includes(t.collision as string)) throw new Error('Va chạm ô không hợp lệ.');
      const tile: TerrainTile = { id, mask: expected, x: t.x as number, y: t.y as number, collision: t.collision as TileCollision };
      if (t.attributes !== undefined) tile.attributes = validateTileAttributes(t.attributes);
      if (t.drawClass !== undefined) tile.drawClass = drawClass(t.drawClass);
      if (t.drawOffset !== undefined) tile.drawOffset = validateTileDrawOffset(t.drawOffset);
      if (t.variants !== undefined) tile.variants = validateTileVariants(t.variants);
      if (t.floor !== undefined) tile.floor = validateTileFloor(t.floor, size, t.collision);
      if (t.frameIds !== undefined) {
        if (!Array.isArray(t.frameIds) || !t.frameIds.length || t.frameIds.length > 32) throw new Error('Cần 1–32 frame cho ô.');
        tile.frameIds = Array.from(t.frameIds, mapId);
        if (new Set(tile.frameIds).size !== tile.frameIds.length || tile.frameIds.some(id => asset && !asset.frames.some(f => f.id === id))) throw new Error('Frame của ô bị trùng hoặc không tồn tại.');
      }
      return tile;
    });
    if (tiles.some(t => t.variants?.some(ref => !ids.has(ref.tileId)))) throw new Error('Biến thể trỏ đến ô không tồn tại.');
    const set: TerrainTileset = { version: 1, id: key, name: mapName(v.name), assetId, frameId, tileSize: size, tiles };
    if (v.group !== undefined) {
      if (typeof v.group !== 'string' || !/^[a-zA-Z0-9_-]{1,48}$/.test(v.group)) throw new Error('Tên nhóm tileset không hợp lệ.');
      set.group = v.group;
    }
    if (v.frameDurationMs !== undefined) set.frameDurationMs = integer(v.frameDurationMs, 16, 10000);
    if (v.lapPx !== undefined) set.lapPx = integer(v.lapPx, 0, 16);
    out[key] = set;
  }
  return out;
}

export function chunkCoordinates(key: string, map: Pick<TileMap, 'w' | 'h'>): [number, number] {
  if (!/^(0|[1-9]\d*),(0|[1-9]\d*)$/.test(key)) throw new Error('Tọa độ khối phải có dạng x,y chuẩn, không có số âm hoặc số 0 dư.');
  const [x, y] = key.split(',').map(Number);
  if (x >= Math.ceil(map.w / MAP_CHUNK_SIZE) || y >= Math.ceil(map.h / MAP_CHUNK_SIZE)) throw new Error('Khối nằm ngoài bản đồ.');
  return [x, y];
}

/** Validate lazily loaded bytes as well as metadata. Missing bytes are only
 * acceptable while opening a document, never while reading/editing/exporting. */
export function validateMapChunk(map: Pick<TileMap, 'w' | 'h'>, key: string, resource: StudioResource, tileset: TerrainTileset, requireData = false): void {
  const [cx, cy] = chunkCoordinates(key, map);
  if (resource.kind !== 'tile-index' || resource.w !== 32 || resource.h !== 32) throw new Error('Khối bản đồ phải là tài nguyên tile-index 32×32.');
  if (!resource.data) { if (requireData) throw new Error('Cần tải khối bản đồ trước khi chỉnh sửa hoặc xuất.'); return; }
  if (!(resource.data instanceof Uint32Array) || resource.data.length !== 1024) throw new Error('Dữ liệu khối bản đồ phải có 1024 số Uint32.');
  const ids = new Set(tileset.tiles.map(t => t.id));
  for (let i = 0; i < 1024; i++) {
    const id = resource.data[i];
    if (id && (!ids.has(id) || cx * 32 + i % 32 >= map.w || cy * 32 + Math.floor(i / 32) >= map.h)) throw new Error('Khối chứa ID ô lạ hoặc dữ liệu ngoài mép bản đồ.');
  }
}

export function validateMapIndex(value: unknown, tilesets: Record<string, TerrainTileset> = {}, resources: Record<string, StudioResource> = {}): Record<string, TileMap> {
  const entries = object(value), out: Record<string, TileMap> = {};
  if (Object.keys(entries).length > MAX_MAPS) throw new Error(`Tối đa ${MAX_MAPS} bản đồ.`);
  for (const [id, input] of Object.entries(entries)) {
    mapId(id);
    const v = object(input, ['version', 'id', 'name', 'w', 'h', 'layers', 'stamps']);
    if (v.version !== 1 || mapId(v.id) !== id) throw new Error('Phiên bản hoặc ID bản đồ không khớp.');
    const w = integer(v.w, 1, 256), h = integer(v.h, 1, 256);
    if (!Array.isArray(v.layers) || !v.layers.length || v.layers.length > MAX_MAP_LAYERS) throw new Error(`Bản đồ cần 1–${MAX_MAP_LAYERS} layer.`);
    const seen = new Set<string>();
    const layers = Array.from(v.layers, input => {
      const l = object(input, ['id', 'name', 'visible', 'locked', 'opacity', 'tilesetId', 'chunks', 'mode', 'collision', 'drawClass', 'seed']);
      const layerId = mapId(l.id), tilesetId = mapId(l.tilesetId);
      if (seen.has(layerId)) throw new Error('ID layer bản đồ bị trùng.'); seen.add(layerId);
      if (!Object.hasOwn(tilesets, tilesetId)) throw new Error('Tileset của layer bản đồ không tồn tại.');
      const chunks: Record<string, string> = {};
      for (const [key, ref] of Object.entries(object(l.chunks))) {
        const resourceId = mapId(ref);
        if (!Object.hasOwn(resources, resourceId)) throw new Error('Tài nguyên khối bản đồ không tồn tại.');
        validateMapChunk({ w, h }, key, resources[resourceId], tilesets[tilesetId]);
        chunks[key] = resourceId;
      }
      const layer: MapLayer = { id: layerId, name: mapName(l.name), visible: flag(l.visible), locked: flag(l.locked), opacity: integer(l.opacity, 0, 255), tilesetId, chunks };
      if (l.mode !== undefined) {
        if (l.mode !== 'autotile' && l.mode !== 'regular') throw new Error('Chế độ layer không hợp lệ.');
        layer.mode = l.mode;
      }
      if (l.collision !== undefined) layer.collision = flag(l.collision);
      if (l.drawClass !== undefined) layer.drawClass = drawClass(l.drawClass);
      if (l.seed !== undefined) layer.seed = integer(l.seed, -2147483648, 2147483647);
      return layer;
    });
    // Maps may use several materials, but their cell size must remain uniform.
    if (new Set(layers.map(l => tilesets[l.tilesetId].tileSize)).size > 1) throw new Error('Các layer trong một bản đồ phải dùng cùng kích thước ô.');
    const map: TileMap = { version: 1, id, name: mapName(v.name), w, h, layers };
    if (v.stamps !== undefined) {
      if (!Array.isArray(v.stamps) || v.stamps.length > MAX_MAP_STAMPS) throw new Error(`Tối đa ${MAX_MAP_STAMPS} stamp.`);
      const stampIds = new Set<string>();
      map.stamps = Array.from(v.stamps, input => {
        const s = object(input, ['id', 'name', 'tilesetId', 'w', 'h', 'tiles', 'attributes']);
        const id = mapId(s.id), tilesetId = mapId(s.tilesetId), w = integer(s.w, 1, 32), h = integer(s.h, 1, 32);
        if (stampIds.has(id)) throw new Error('ID stamp bị trùng.');
        stampIds.add(id);
        if (!Object.hasOwn(tilesets, tilesetId)) throw new Error('Tileset của stamp không tồn tại.');
        if (!Array.isArray(s.tiles) || s.tiles.length !== w * h) throw new Error('Số ô stamp không khớp kích thước.');
        const ids = new Set([0, ...tilesets[tilesetId].tiles.map(t => t.id)]);
        const tiles = Array.from(s.tiles, tile => {
          if (typeof tile !== 'number' || !ids.has(tile)) throw new Error('Stamp chứa ID ô lạ.');
          return tile;
        });
        const stamp: TileStamp = { id, name: mapName(s.name), tilesetId, w, h, tiles };
        if (s.attributes !== undefined) stamp.attributes = validateTileAttributes(s.attributes);
        return stamp;
      });
    }
    out[id] = map;
  }
  return out;
}

export function assertAtlasMutationAllowed(doc: PixelDocument, assetId: string, change: { w?: number; h?: number; removedFrameIds?: string[]; remove?: boolean }): void {
  for (const tileset of Object.values(doc.studio?.tilesets ?? {})) {
    if (tileset.assetId !== assetId) continue;
    const removesFrame = change.removedFrameIds?.some(id => id === tileset.frameId || tileset.tiles.some(tile => tile.frameIds?.includes(id)));
    if (change.remove || removesFrame || (change.w !== undefined && change.w !== tileset.tileSize * 8) || (change.h !== undefined && change.h !== tileset.tileSize * 6)) {
      throw new Error(`Atlas đang được tileset “${tileset.name}” sử dụng. Gỡ hoặc chuyển liên kết trước khi xóa frame hay đổi kích thước.`);
    }
  }
}
