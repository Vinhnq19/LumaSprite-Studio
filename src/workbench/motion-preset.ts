// Motion presets: idle / run / attack timing and part offsets as data, applied to any character by layer-shift.
// A preset names generic parts (body, head, arm, tail, cape, legs from part-segment.ts), so the same file animates
// every character; offsets are in motion units that scale with figure height and mirror with facing.
import { Img } from '../studio/raster.ts';
import { clipChecks, shiftFrame, type LayerShiftSpec, type ShiftOffset } from './layer-shift.ts';
import { PART_LEGEND, PART_ORDER, type Facing, type PartName } from './part-segment.ts';

export interface PresetFrame { key: number; ms: number; offsets: Partial<Record<PartName, ShiftOffset>> }
export interface MotionPreset { name: string; note?: string; keys: number; frames: PresetFrame[] }

const PARTS = new Set<string>(PART_ORDER);

export function validatePreset(preset: MotionPreset): MotionPreset {
  if (!preset.name || !Number.isInteger(preset.keys) || preset.keys < 1) throw new Error('Preset needs a name and keys >= 1.');
  if (!Array.isArray(preset.frames) || !preset.frames.length) throw new Error(`Preset ${preset.name}: no frames.`);
  preset.frames.forEach((f, i) => {
    if (!Number.isInteger(f.key) || f.key < 0 || f.key >= preset.keys) throw new Error(`Preset ${preset.name} frame ${i}: key must be 0..${preset.keys - 1}.`);
    if (!(f.ms > 0)) throw new Error(`Preset ${preset.name} frame ${i}: ms must be positive.`);
    for (const [part, o] of Object.entries(f.offsets ?? {})) {
      if (!PARTS.has(part)) throw new Error(`Preset ${preset.name} frame ${i}: unknown part "${part}" (use ${PART_ORDER.join(', ')}).`);
      const ok = typeof o === 'number' ? Number.isInteger(o) : Array.isArray(o) && o.length === 2 && o.every(Number.isInteger);
      if (!ok) throw new Error(`Preset ${preset.name} frame ${i}: offset of ${part} must be an integer dy or [dx, dy].`);
    }
  });
  return preset;
}

/** Offsets in px: units times `unit`, dx mirrored when the character faces left (dx > 0 always means forward). */
export function scaleOffset(o: ShiftOffset, unit: number, facing: Facing): [number, number] {
  const [dx, dy] = typeof o === 'number' ? [0, o] : o;
  return [dx * unit * (facing === 'left' ? -1 : 1) || 0, dy * unit || 0];
}

export interface AnimateResult {
  frames: Img[];
  durations: number[];
  /** Parts the preset moves that no key has (skipped), e.g. "tail" for a bald character. */
  missingParts: PartName[];
  newColours: number;
  repeats: number[];
}

/**
 * Apply a preset. `keys` are finished frames on one canvas that already share one palette (render-clip), `labels`
 * the part grid of each key. Every output pixel is a copy of a key pixel: nothing is redrawn or resampled.
 */
export function animate(keys: readonly Img[], labels: readonly string[][], preset: MotionPreset,
  options: { unit: number; facing: Facing }): AnimateResult {
  validatePreset(preset);
  if (keys.length !== preset.keys) {
    throw new Error(`Preset ${preset.name} needs ${preset.keys} key${preset.keys > 1 ? 's' : ''} (got ${keys.length}). ` +
      (preset.keys > 1 ? 'Make the poses with pixel_look ask-pose/pose and render them together with render-clip.' : ''));
  }
  if (labels.length !== keys.length) throw new Error('One label grid per key.');
  if (keys.some(k => k.w !== keys[0].w || k.h !== keys[0].h)) throw new Error('All keys must share one canvas (render them together).');
  const present = labels.map(rows => new Set(rows.join('')));
  const missing = new Set<PartName>();
  const frames = preset.frames.map(f => {
    const offsets: Record<string, ShiftOffset> = {};
    for (const [part, o] of Object.entries(f.offsets ?? {}) as [PartName, ShiftOffset][]) {
      const char = Object.entries(PART_LEGEND).find(([, n]) => n === part)![0];
      if (!present[f.key].has(char)) { missing.add(part); continue; }
      offsets[part] = scaleOffset(o, options.unit, options.facing);
    }
    const spec: LayerShiftSpec = {
      regions: PART_ORDER.map(name => ({ name })), labels: labels[f.key], legend: { ...PART_LEGEND }, frames: [offsets],
    };
    return shiftFrame(keys[f.key], spec, offsets, { diagonal: true });
  });
  // Palette check against all keys together (keys were rendered with one shared palette).
  const all = new Img(keys[0].w, keys[0].h * keys.length);
  keys.forEach((k, i) => all.data.set(k.data, i * k.w * k.h));
  const { newColours, repeats } = clipChecks(all, { regions: [], frames: [] }, frames);
  return { frames, durations: preset.frames.map(f => f.ms), missingParts: [...missing], newColours, repeats };
}

/**
 * Silhouette checks: enclosed transparent holes and separate opaque pieces (8-connected). A frame with more of
 * either than its key has torn somewhere (a part moved away from a neighbour that should have stretched).
 */
export function shapeCounts(img: Img): { holes: number; pieces: number } {
  const { w, h } = img;
  const on = (x: number, y: number) => (img.get(x, y) & 255) !== 0;
  const seen = new Uint8Array(w * h);
  const fill = (sx: number, sy: number, want: boolean, n8: boolean) => {
    let edge = false;
    const stack = [sx, sy];
    seen[sy * w + sx] = 1;
    while (stack.length) {
      const y = stack.pop()!, x = stack.pop()!;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!(dx || dy) || (!n8 && dx && dy)) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[ny * w + nx] || on(nx, ny) !== want) continue;
        seen[ny * w + nx] = 1;
        stack.push(nx, ny);
      }
    }
    return edge;
  };
  let holes = 0, pieces = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (seen[y * w + x]) continue;
    if (on(x, y)) { fill(x, y, true, true); pieces++; } else if (!fill(x, y, false, false)) holes++;
  }
  return { holes, pieces };
}
