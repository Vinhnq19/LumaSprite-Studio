import { Img } from './raster.ts';
import { composite, over } from './pixel/model.ts';
import type { PixelDocument } from './pixel/model.ts';
import { MapStroke, getMap } from './map-commands.ts';
import { tileDrawMargins } from './tilemaps.ts';
import type { TerrainTile, TerrainTileset, TileDrawClass, TileMap } from './tilemaps.ts';
import { pickWeightedVariant } from './terrain.ts';

export function mapReadBounds(map: Pick<TileMap, 'w' | 'h'>, set: TerrainTileset, view: { x: number; y: number; w: number; h: number }, minHalo = 0) {
  const margins = tileDrawMargins(set);
  return {
    x0: Math.max(0, view.x - Math.max(minHalo, margins.right)),
    y0: Math.max(0, view.y - Math.max(minHalo, margins.bottom)),
    x1: Math.min(map.w, view.x + view.w + Math.max(minHalo, margins.left)),
    y1: Math.min(map.h, view.y + view.h + Math.max(minHalo, margins.top)),
  };
}

function blitTile(out: Img, atlas: Img, tile: TerrainTile, size: number, dx: number, dy: number, opacity: number): void {
  for (let py = Math.max(0, -dy); py < Math.min(size, out.h - dy); py++) for (let px = Math.max(0, -dx); px < Math.min(size, out.w - dx); px++) {
    const source = atlas.data[(tile.y + py) * atlas.w + tile.x + px];
    if (!(source & 255)) continue;
    const offset = (dy + py) * out.w + dx + px;
    out.data[offset] = opacity === 255 && (source & 255) === 255 ? source : over(out.data[offset], source, opacity);
  }
}

export function atlasImage(doc: PixelDocument, tileset: TerrainTileset, frameId = tileset.frameId): Img {
  const asset = doc.assets.find(a => a.id === tileset.assetId);
  if (!asset || !asset.frames.some(f => f.id === frameId) || asset.w !== tileset.tileSize * 8 || asset.h !== tileset.tileSize * 6) throw new Error('Liên kết atlas không còn hợp lệ.');
  for (const layer of asset.layers) {
    const ref = layer.cels[frameId];
    if (ref && !asset.cels[ref]?.data) throw new Error('Cần tải cel atlas trước khi dựng bản đồ.');
  }
  return composite(asset, frameId);
}

export function mapPixelSize(doc: PixelDocument, mapId: string): { w: number; h: number; tileSize: number } {
  const map = getMap(doc, mapId), set = doc.studio?.tilesets?.[map.layers[0].tilesetId];
  if (!set) throw new Error('Không tìm thấy tileset của bản đồ.');
  return { w: map.w * set.tileSize, h: map.h * set.tileSize, tileSize: set.tileSize };
}

export function preflightMapImage(w: number, h: number): void {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w > 4096 || h > 4096 || w * h > 16_777_216) throw new Error('PNG bản đồ giới hạn mỗi cạnh 4096 px và 16.777.216 pixel. Xuất JSON/ZIP để giữ bản đồ lớn.');
}

interface DrawItem { atlas: Img; tile: TerrainTile; dx: number; dy: number; opacity: number; sortY: number; order: number }

/** Reads cells whose art can intersect the requested rectangle. */
export function renderMapCells(doc: PixelDocument, mapId: string, rect?: { x: number; y: number; w: number; h: number }, images = new Map<string, Img>(), options?: { frameTimeMs?: number; sortByDrawClass?: boolean }): Img {
  const map = getMap(doc, mapId), size = mapPixelSize(doc, mapId).tileSize;
  const view = rect ?? { x: 0, y: 0, w: map.w, h: map.h };
  if (!Number.isSafeInteger(view.x) || !Number.isSafeInteger(view.y) || !Number.isInteger(view.w) || !Number.isInteger(view.h) || view.w < 1 || view.h < 1 || view.w > 256 || view.h > 256) throw new Error('Vùng dựng phải có vị trí nguyên ô và kích thước 1–256 ô.');
  preflightMapImage(view.w * size, view.h * size);
  if (options?.frameTimeMs !== undefined && !Number.isFinite(options.frameTimeMs)) throw new Error('Thời điểm frame phải là số hữu hạn.');
  const out = new Img(view.w * size, view.h * size);
  const sort = !!options?.sortByDrawClass;
  const buckets: Record<TileDrawClass, DrawItem[]> | undefined = sort ? { floor: [], sorted: [], overhead: [] } : undefined;
  let order = 0;
  for (const layer of map.layers) {
    if (!layer.visible || !layer.opacity) continue;
    const set = doc.studio!.tilesets![layer.tilesetId];
    const frameTime = options?.frameTimeMs;
    const tick = frameTime === undefined ? undefined : Math.floor(Math.max(0, frameTime) / (set.frameDurationMs ?? 200));
    const assetFrames = tick !== undefined && set.frameDurationMs !== undefined
      ? doc.assets.find(a => a.id === set.assetId)?.frames.map(f => f.id) : undefined;
    function imageFor(frameId: string): Img {
      const key = frameId === set.frameId ? set.id : `${set.id}:${frameId}`;
      let image = images.get(key);
      if (!image) { image = atlasImage(doc, set, frameId); images.set(key, image); }
      return image;
    }
    const defaultAtlas = tick === undefined ? imageFor(set.frameId) : undefined;
    const byId = new Map(set.tiles.map(t => [t.id, t]));
    const reader = new MapStroke(doc, mapId, layer.id, true);
    const { x0, y0, x1, y1 } = mapReadBounds(map, set, view);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const id = reader.get(x, y); if (!id) continue;
      let tile = byId.get(id); if (!tile) throw new Error('Bản đồ chứa ID ô không thuộc atlas.');
      if (tile.variants?.length) {
        const picked = pickWeightedVariant(tile.variants, layer.seed ?? 0, x, y, layer.id);
        tile = byId.get(picked.tileId) ?? tile;
      }
      const ox = tile.drawOffset?.x ?? 0, oy = tile.drawOffset?.y ?? 0;
      const dx = (x - view.x) * size + ox, dy = (y - view.y) * size + oy;
      // Cull margin-only tiles before hydrating alternate animation frames.
      if (dx + size <= 0 || dx >= out.w || dy + size <= 0 || dy >= out.h) continue;
      const frames = tile.frameIds ?? assetFrames;
      const atlas = defaultAtlas ?? imageFor(tick !== undefined && frames?.length ? frames[tick % frames.length] : set.frameId);
      if (!buckets) blitTile(out, atlas, tile, size, dx, dy, layer.opacity);
      else {
        const dc: TileDrawClass = tile.drawClass ?? layer.drawClass ?? 'floor';
        buckets[dc].push({ atlas, tile, dx, dy, opacity: layer.opacity, sortY: y * size + oy + size, order: order++ });
      }
    }
    reader.cancel();
  }
  if (buckets) {
    buckets.sorted.sort((a, b) => a.sortY - b.sortY || a.order - b.order);
    for (const list of [buckets.floor, buckets.sorted, buckets.overhead]) {
      for (const item of list) blitTile(out, item.atlas, item.tile, size, item.dx, item.dy, item.opacity);
    }
  }
  return out;
}

/** How a map's visible animated tilesets play: one shared frame duration and the frames of one full cycle.
 * Undefined when nothing animates. Mixed durations or a cycle over 32 frames are not supported and throw. */
export function mapTileAnimation(doc: PixelDocument, mapId: string): { durationMs: number; frames: number } | undefined {
  const lcm = (a: number, b: number): number => { let x = a, y = b; while (y) [x, y] = [y, x % y]; return a / x * b; };
  let durationMs: number | undefined, frames = 1, sampled = false;
  for (const layer of getMap(doc, mapId).layers) {
    if (!layer.visible || !layer.opacity) continue;
    const set = doc.studio!.tilesets![layer.tilesetId];
    // As renderMapCells plays them: tiles with their own frameIds animate at 200 ms unless the set says otherwise;
    // with frameDurationMs every other tile runs through the asset's frames.
    if (set.frameDurationMs === undefined && !set.tiles.some(t => t.frameIds?.length)) continue;
    // Single-frame overrides never change over time: they only need the map sampled, not a shared duration.
    if (set.frameDurationMs === undefined && set.tiles.every(t => (t.frameIds?.length ?? 0) <= 1)) { sampled = true; continue; }
    const setDuration = set.frameDurationMs ?? 200;
    if (durationMs !== undefined && durationMs !== setDuration) throw new Error('Các tileset động trong một bản đồ cần cùng thời lượng khung.');
    durationMs = setDuration;
    const assetFrames = set.frameDurationMs === undefined ? 1 : doc.assets.find(a => a.id === set.assetId)?.frames.length ?? 1;
    for (const length of [assetFrames, ...set.tiles.map(t => t.frameIds?.length ?? 1)]) frames = lcm(frames, length);
    if (frames > 32) throw new Error('Chu kỳ ô động vượt 32 khung.');
  }
  return durationMs !== undefined ? { durationMs, frames } : sampled ? { durationMs: 200, frames: 1 } : undefined;
}
