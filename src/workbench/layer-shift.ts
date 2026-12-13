// Layer-shift in-betweens: move whole parts of one finished frame by whole pixels, never redraw or resample.
// Used for idle breathing (torso up 1 px, head one frame later, plume one more frame later); every output
// pixel is a copy of an input pixel, so the palette cannot grow.
import { Img } from '../studio/raster.ts';

/** Inclusive pixel rectangle: [x0, y0, x1, y1]. */
export type Rect = [number, number, number, number];
/** A movable part. Membership is the first region (in spec order) whose rects contain the pixel. */
export type Region = { name: string; rects: Rect[]; z?: number };
export type ShiftOffset = number | [number, number]; // dy, or [dx, dy]
export type LayerShiftSpec = { regions: Region[]; frames: Record<string, ShiftOffset>[] };

const inRect = (x: number, y: number, [x0, y0, x1, y1]: Rect) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
const offsetOf = (o: ShiftOffset | undefined): [number, number] => o === undefined ? [0, 0] : typeof o === 'number' ? [0, o] : o;

export function regionOf(spec: LayerShiftSpec, x: number, y: number): number {
  return spec.regions.findIndex(r => r.rects.some(rect => inRect(x, y, rect)));
}

/**
 * One frame. Unlisted pixels stay put. Regions are painted in z order (default: spec order), later on top.
 * Stretch at joints: when a part moves away from a still neighbour it was touching (the neighbour lies in the
 * direction opposite to the move), the part's edge pixel is also kept in place, so no hole opens between them.
 */
export function shiftFrame(src: Img, spec: LayerShiftSpec, frame: Record<string, ShiftOffset>): Img {
  for (const name of Object.keys(frame)) {
    if (!spec.regions.some(r => r.name === name)) throw new Error(`Unknown region "${name}" in frame offsets.`);
  }
  const member = new Int32Array(src.w * src.h);
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) member[y * src.w + x] = regionOf(spec, x, y);
  const offs = spec.regions.map(r => offsetOf(frame[r.name]));
  const moved = (idx: number) => idx >= 0 && (offs[idx][0] !== 0 || offs[idx][1] !== 0);
  const out = new Img(src.w, src.h);
  const paint = (idx: number) => {
    const [dx, dy] = idx < 0 ? [0, 0] : offs[idx];
    const sx = -Math.sign(dx), sy = -Math.sign(dy);
    for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
      if (member[y * src.w + x] !== idx) continue;
      const p = src.get(x, y);
      if ((p & 255) === 0) continue;
      out.set(x + dx, y + dy, p);
      if (dx === 0 && dy === 0) continue;
      const nx = x + sx, ny = y + sy;
      if (nx < 0 || ny < 0 || nx >= src.w || ny >= src.h) continue;
      const n = member[ny * src.w + nx];
      if (n !== idx && !moved(n) && (src.get(nx, ny) & 255) !== 0) out.set(x, y, p);
    }
  };
  paint(-1);
  spec.regions.map((r, i) => ({ i, z: r.z ?? i })).sort((a, b) => a.z - b.z).forEach(({ i }) => paint(i));
  return out;
}

export function layerShiftClip(src: Img, spec: LayerShiftSpec): Img[] {
  return spec.frames.map(frame => shiftFrame(src, spec, frame));
}

/** Technical checks only (no taste): palette growth, frames equal to the previous one, still pixels that changed. */
export function clipChecks(src: Img, spec: LayerShiftSpec, frames: Img[]) {
  const palette = new Set<number>();
  for (const p of src.data) if ((p & 255) !== 0) palette.add(p);
  const newColours = new Set<number>();
  for (const f of frames) for (const p of f.data) if ((p & 255) !== 0 && !palette.has(p)) newColours.add(p);
  const repeats = frames.flatMap((f, i) => {
    const prev = frames[(i + frames.length - 1) % frames.length];
    return frames.length > 1 && f.data.every((p, k) => p === prev.data[k]) ? [i] : [];
  });
  return { newColours: newColours.size, repeats };
}
