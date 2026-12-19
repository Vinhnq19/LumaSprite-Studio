import { Img } from './raster.ts';
import { over } from './pixel/model.ts';
import { sampleMotionPlayback } from './util/playback.ts';
import { nightPixels } from './production.ts';

export interface ScenePreview {
  width: number;
  height: number;
  tileSize: number;
  overhead?: Uint32Array;
  terrain: Uint32Array;
  sprites: {
    id: string;
    assetId: string;
    name: string;
    x: number;
    y: number;
    pivot: { x: number; y: number };
    front?: boolean;
    track: number;
    /** Held things: `at[i]` is where the point sits on the body's canvas in frame i of its track, null when that frame has no such point. */
    accessories?: { track: number; pivot: { x: number; y: number }; at: ({ x: number; y: number; front: boolean } | null)[] }[];
  }[];
  tracks: { w: number; h: number; loop: boolean; frames: { id: string; durationMs: number; rgba: Uint32Array }[] }[];
  /** Parallax layers back to front; `track` indexes `tracks`. Absent before T16D. */
  backdrop?: { track: number; factor: number; y: number; drift?: number; front?: boolean; only?: 'day' | 'night'; weather?: 'rain' }[];
  /** The map sampled every `durationMs` over one animation cycle when a tileset animates; `overhead` alike. */
  terrainFrames?: { durationMs: number; frames: Uint32Array[]; overhead?: Uint32Array[] };
  /** Day to night colours of the profiles the scene's assets use. */
  night?: [number, number][];
  /** Why the scene has no usable night palette, when its profiles disagree. */
  nightIssue?: string;
}

export interface SceneView { cameraX?: number; elapsedMs?: number; night?: boolean; rain?: boolean }

/** Map-pixel offset of a backdrop layer: on screen it trails the camera by round(cameraX × factor), as Unity's
 * MeasureView and LumaBackdrop round it; drift adds its own px. The layer pixel at map x is column (x - shift) mod w. */
export function backdropShift(cameraX: number, factor: number, drift: number, elapsedMs: number): number {
  return cameraX - Math.round(cameraX * factor) + Math.round(drift * elapsedMs / 1000);
}

/** The same preview with every source pixel in its night colour. Throws on a colour the palette lacks. */
export function nightScenePreview(preview: ScenePreview): ScenePreview {
  const palette = preview.night;
  if (!palette?.length) throw Error(preview.nightIssue ?? 'Cảnh chưa có bảng màu đêm trong Style Profile.');
  const map = (rgba: Uint32Array, label: string) => nightPixels(rgba, palette, label);
  return {
    ...preview,
    terrain: map(preview.terrain, 'Địa hình'),
    ...(preview.overhead && { overhead: map(preview.overhead, 'Lớp trên') }),
    ...(preview.terrainFrames && { terrainFrames: { ...preview.terrainFrames,
      frames: preview.terrainFrames.frames.map((frame, i) => map(frame, `Địa hình khung ${i + 1}`)),
      ...(preview.terrainFrames.overhead && { overhead: preview.terrainFrames.overhead.map((frame, i) => map(frame, `Lớp trên khung ${i + 1}`)) }) } }),
    tracks: preview.tracks.map((track, t) => ({ ...track,
      frames: track.frames.map(frame => ({ ...frame, rgba: map(frame.rgba, `Track ${t + 1} khung ${frame.id}`) })) })),
  };
}

export function sceneFrameIndices(preview: ScenePreview, elapsed: number): number[] {
  return preview.tracks.map((track) => sampleMotionPlayback(track.frames, elapsed, track.loop).index);
}

/** Native draw order: backdrop, terrain, regular placements, overhead tiles, foreground placements, front backdrop. */
export function renderSceneFrame(preview: ScenePreview, frames: readonly number[], view: SceneView = {}): Img {
  const { cameraX = 0, elapsedMs = 0, night = false, rain = false } = view;
  const animated = preview.terrainFrames, tick = animated?.frames.length ? Math.floor(Math.max(0, elapsedMs) / animated.durationMs) % animated.frames.length : 0;
  const terrain = animated?.frames.length ? animated.frames[tick] : preview.terrain;
  const overheadNow = animated?.overhead?.[tick] ?? preview.overhead;
  const layers = (preview.backdrop ?? []).filter(layer =>
    (!layer.only || (layer.only === 'night') === night) && (!layer.weather || rain));
  const drawLayer = (out: Img, layer: (typeof layers)[number]) => {
    const track = preview.tracks[layer.track], rgba = track.frames[frames[layer.track]].rgba;
    const shift = backdropShift(cameraX, layer.factor, layer.drift ?? 0, elapsedMs);
    for (let y = Math.max(0, layer.y); y < Math.min(preview.height, layer.y + track.h); y++) {
      for (let x = 0; x < preview.width; x++) {
        const ink = rgba[(y - layer.y) * track.w + (((x - shift) % track.w) + track.w) % track.w];
        if (ink & 255) out.data[y * preview.width + x] = over(out.data[y * preview.width + x], ink);
      }
    }
  };
  const drawTrack = (out: Img, index: number, left: number, top: number) => {
    const track = preview.tracks[index], rgba = track.frames[frames[index]].rgba;
    const fromX = Math.max(0, -left),
      toX = Math.min(track.w, preview.width - left);
    for (let y = Math.max(0, -top); y < Math.min(track.h, preview.height - top); y++) {
      for (let x = fromX; x < toX; x++) {
        const ink = rgba[y * track.w + x],
          alpha = ink & 255;
        if (!alpha) continue;
        const offset = (top + y) * preview.width + left + x;
        out.data[offset] = alpha === 255 ? ink : over(out.data[offset], ink);
      }
    }
  };
  let out: Img;
  if (!layers.some(layer => !layer.front)) out = new Img(preview.width, preview.height, terrain.slice());
  else {
    out = new Img(preview.width, preview.height);
    for (const layer of layers) if (!layer.front) drawLayer(out, layer);
    for (let i = 0; i < out.data.length; i++) if (terrain[i] & 255) out.data[i] = over(out.data[i], terrain[i]);
  }
  for (const front of [false, true]) {
    if (front && overheadNow) {
      for (let i = 0; i < out.data.length; i++)
        if (overheadNow[i] & 255) out.data[i] = over(out.data[i], overheadNow[i]);
    }
    for (const sprite of preview.sprites) {
      if (!!sprite.front !== front) continue;
      const left = Math.round(sprite.x - sprite.pivot.x),
        top = Math.round(sprite.y - sprite.pivot.y);
      const held = (inFront: boolean) => {
        for (const item of sprite.accessories ?? []) {
          const at = item.at[frames[sprite.track]];
          if (at && at.front === inFront) drawTrack(out, item.track, left + at.x - item.pivot.x, top + at.y - item.pivot.y);
        }
      };
      held(false);
      drawTrack(out, sprite.track, left, top);
      held(true);
    }
  }
  for (const layer of layers) if (layer.front) drawLayer(out, layer);
  return out;
}
