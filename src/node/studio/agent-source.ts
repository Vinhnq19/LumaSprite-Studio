import { createHash } from 'node:crypto';
import { celFor, composite, isLocked, playback, type PixelDocument } from '../../studio/pixel/model.ts';
import type { Source } from '../../workbench/animation-edit.ts';
import { StudioError } from './store.ts';

export interface Crop { x: number; y: number; w: number; h: number }
export const MAX_SOURCE_SIDE = 128;
/** All frames together: 128×128 in 32 frames. */
export const MAX_SOURCE_PIXELS = 524_288;

/** The agent bridge keeps its own projects, so a Studio project gets one of its own there. */
export const bridgeProjectOf = (projectId: string): string => 'studio-' + createHash('sha256').update(projectId).digest('hex').slice(0, 24);

const label = (text: string) => text.replaceAll('/', '∕').trim().slice(0, 60) || 'Không tên';

/** Freezes one layer of an asset, or the part of it in `crop`, as something agents can edit. With `tagId` only the frames of that tag, in the order they play. Pixel data must be loaded. */
export function layerSource(doc: PixelDocument, assetId: string, layerId: string, studio: string, crop?: Crop, selected?: readonly number[], tagId?: string): Source {
  const asset = doc.assets.find(a => a.id === assetId), layer = asset?.layers.find(l => l.id === layerId);
  if (!asset || !layer) throw new StudioError('Không tìm thấy asset hoặc layer.', 404);
  if (layer.type !== 'image') throw new StudioError('Chọn một layer ảnh, không phải nhóm.');
  if (isLocked(asset, layer)) throw new StudioError(`Layer “${layer.name}” đang khóa.`);
  const tag = tagId === undefined ? undefined : asset.tags.find(t => t.id === tagId);
  if (tagId !== undefined && !tag) throw new StudioError('Không tìm thấy tag này trong asset.', 404);
  // Ping-pong plays its frames twice. Each is handed over once, and the page plays them back and forth.
  const frames = tag ? [...new Set(playback(asset, tag.id).map(p => p.frame))] : asset.frames;
  const tile = Object.values(doc.studio?.tilesets ?? {}).find(s => s.assetId === assetId)?.tileSize;
  let { x, y, w, h } = crop ?? { x: 0, y: 0, w: asset.w, h: asset.h };
  if (![x, y, w, h].every(Number.isInteger) || x < 0 || y < 0 || w < 1 || h < 1 || x + w > asset.w || y + h > asset.h) throw new StudioError('Vùng giao nằm ngoài asset.');
  if (tile) {
    // Whole tiles only, so the agent sees complete edges.
    const right = Math.ceil((x + w) / tile) * tile, bottom = Math.ceil((y + h) / tile) * tile;
    x = Math.floor(x / tile) * tile; y = Math.floor(y / tile) * tile; w = right - x; h = bottom - y;
  }
  if (w > MAX_SOURCE_SIDE || h > MAX_SOURCE_SIDE) throw new StudioError(`Vùng giao là ${w}×${h} px. Chọn vùng tối đa ${MAX_SOURCE_SIDE}×${MAX_SOURCE_SIDE} px.`);
  if (frames.length > 64) throw new StudioError(tag ? 'Chỉ giao được tag tối đa 64 khung.' : asset.tags.length ? 'Chỉ giao được tối đa 64 khung một lần. Chọn một động tác ở ô Tag phát rồi giao lại.' : 'Chỉ giao được asset tối đa 64 khung.');
  if (w * h * frames.length > MAX_SOURCE_PIXELS) throw new StudioError('Vùng giao nhân số khung quá lớn. Chọn vùng nhỏ hơn rồi giao lại.');
  const cut = (data: Uint32Array | undefined) => Array.from({ length: w * h }, (_, i) => data?.[(y + Math.floor(i / w)) * asset.w + x + i % w] ?? 0);
  const pixels = frames.map(f => {
    const cel = celFor(asset, layerId, f.id);
    if (cel && !cel.data) throw new StudioError('Cel chưa tải.', 500);
    return cut(cel?.data);
  });
  // A selection need not be a rectangle. On a tileset it counts whole tiles.
  const cell = (i: number) => tile ? `${Math.floor(i % asset.w / tile)},${Math.floor(Math.floor(i / asset.w) / tile)}` : String(i);
  const picked = selected && new Set(selected.map(cell));
  const outside = picked ? Array.from({ length: w * h }, (_, i) => i).filter(i => !picked.has(cell((y + Math.floor(i / w)) * asset.w + x + i % w))) : [];
  if (outside.length === w * h) throw new StudioError('Vùng chọn đang trống.');
  const context = frames.map(f => cut(composite(asset, f.id).data));
  const palette = [...new Set([...asset.palette, ...pixels.flat()])].filter(v => v !== 0);
  if (!palette.length) throw new StudioError('Asset chưa có bảng màu để giao cho agent.');
  const hash = createHash('sha256').update(JSON.stringify([assetId, layerId, asset.w, asset.h, x, y, w, h, outside, frames.map(f => [f.id, f.duration]), palette, pixels, context])).digest('hex');
  const pivot = asset.metadata.pivot ?? { x: .5, y: .5 };
  return {
    id: `${label(asset.name)}/${tag ? `${label(tag.name)} · ` : ''}${label(layer.name)}${crop || tile ? ` ${x},${y}` : ''} · ${hash.slice(0, 8)}`, hash, palette, pixels, context,
    motion: {
      version: 1, name: label(asset.name), source: 'studio', canvas: [w, h], count: frames.length, lockFeet: false, end: tag && !tag.loop ? 'once' : 'loop',
      pivot: [Math.round(pivot.x * asset.w) - x, Math.round(pivot.y * asset.h) - y], duration: frames.reduce((n, f) => n + f.duration, 0),
frames: frames.map((f, index) => ({ index, ms: f.duration, dy: 0, contacts: [], joints: {} })),
    },
    origin: {
      projectId: doc.id, projectName: doc.name, assetId, assetName: asset.name, layerId, layerName: layer.name, frames: frames.map(f => f.id), ...(tag && { tag: tag.name }), ...(tag?.direction === 'ping-pong' && { pingPong: true as const }),
      size: [asset.w, asset.h], crop: { x, y, w, h }, ...(tile && { tile }), ...(outside.length && { outside }), studio,
    },
  };
}
