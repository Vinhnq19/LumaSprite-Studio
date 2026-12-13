// Layer-shift in-betweens: move whole parts of one finished frame by whole pixels, never redraw or resample.
// Used for idle breathing (torso up 1 px, head one frame later, plume one more frame later); every output
// pixel is a copy of an input pixel, so the palette cannot grow.
import { Img } from '../studio/raster.ts';

/** Inclusive pixel rectangle: [x0, y0, x1, y1]. */
export type Rect = [number, number, number, number];
/**
 * A movable part. Membership is the first region (in spec order) whose rects contain the pixel, or, when the spec
 * has a label grid, the region named by the pixel's label character.
 */
export type Region = { name: string; rects?: Rect[]; z?: number };
export type ShiftOffset = number | [number, number]; // dy, or [dx, dy]
export type LayerShiftSpec = {
  regions: Region[];
  frames: Record<string, ShiftOffset>[];
  /** Optional label grid (one string per row, same size as the frame); characters map to region names via legend. */
  labels?: string[];
  /** Label character -> region name. Characters not in the legend (e.g. '.' or 'l' for still parts) never move. */
  legend?: Record<string, string>;
};

const inRect = (x: number, y: number, [x0, y0, x1, y1]: Rect) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
const offsetOf = (o: ShiftOffset | undefined): [number, number] => o === undefined ? [0, 0] : typeof o === 'number' ? [0, o] : o;

export function regionOf(spec: LayerShiftSpec, x: number, y: number): number {
  if (spec.labels) {
    const name = spec.legend?.[spec.labels[y]?.[x] ?? '.'];
    return name === undefined ? -1 : spec.regions.findIndex(r => r.name === name);
  }
  return spec.regions.findIndex(r => (r.rects ?? []).some(rect => inRect(x, y, rect)));
}

/**
 * One frame. Unlisted pixels stay put. Regions are painted in z order (default: spec order), later on top.
 * Stretch at joints: when a part moves away from a still neighbour it was touching (the neighbour lies in the
 * direction opposite to the move), the part's edge pixel is also kept in place, so no hole opens between them.
 * options.diagonal also counts the two diagonal neighbours behind the move (used by the generic animate pipeline).
 */
export function shiftFrame(src: Img, spec: LayerShiftSpec, frame: Record<string, ShiftOffset>,
  options: { diagonal?: boolean } = {}): Img {
  for (const name of Object.keys(frame)) {
    if (!spec.regions.some(r => r.name === name)) throw new Error(`Unknown region "${name}" in frame offsets.`);
  }
  if (spec.labels && (spec.labels.length !== src.h || spec.labels.some(row => row.length !== src.w))) {
    throw new Error(`Label grid must be ${src.w}x${src.h}.`);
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
      // Neighbours behind the move: straight back, plus (with options.diagonal) the two diagonals beside it,
      // so a part joined only by a corner pixel also stretches instead of tearing off.
      const behind: [number, number][] = [[x + sx, y + sy]];
      if (options.diagonal) {
        if (sx === 0) behind.push([x - 1, y + sy], [x + 1, y + sy]);
        else if (sy === 0) behind.push([x + sx, y - 1], [x + sx, y + 1]);
        else behind.push([x + sx, y], [x, y + sy]);
      }
      const joined = behind.some(([nx, ny]) => {
        if (nx < 0 || ny < 0 || nx >= src.w || ny >= src.h) return false;
        const n = member[ny * src.w + nx];
        return n !== idx && !moved(n) && (src.get(nx, ny) & 255) !== 0;
      });
      if (!joined) continue;
      // fill the whole gap (offsets above 1 px): every position between the source and the moved pixel
      const n = Math.max(Math.abs(dx), Math.abs(dy));
      for (let t = 0; t < n; t++) out.set(x + Math.round((dx * t) / n), y + Math.round((dy * t) / n), p);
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
