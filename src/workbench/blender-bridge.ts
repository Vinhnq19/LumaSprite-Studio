import { existsSync } from 'node:fs';
import {
  DEFAULT_MANNEQUIN_PALETTE,
  MANNEQUIN_DIRECTIONS,
  MANNEQUIN_LAYERS,
} from '../rig/mannequin.ts';
import type { MannequinLayerName, RampColors, RigDirection } from '../rig/mannequin.ts';
import type { PixelAsset } from '../studio/pixel/model.ts';
import { channels, luma8, pack } from '../studio/raster.ts';
import { bakeScultaActionSync, ensureScultaKnightGlb } from './sculta-bridge.ts';

export type BlenderActionPreset = 'slash' | 'thrust' | 'spin' | 'cast' | 'idle';

export interface BlenderBakeOptions {
  action: BlenderActionPreset;
  directions?: RigDirection[];
  frameCount?: number;
  durationMs?: number;
  replaceFrames?: boolean;
  rebuildRig?: boolean;
  clearPolish?: boolean;
  rigPath?: string;
  blenderBin?: string;
  convexHighlights?: boolean;
  highlightAngleDeg?: number;
  supersample?: 1 | 2;
  cleanCorners?: boolean;
  dropFlicker?: boolean;
  customKeyframes?: Record<string, [number, number, number]>[];
}

export interface BlenderBakeResult {
  action: string;
  directions: RigDirection[];
  frameCount: number;
  totalFramesAdded: number;
  tagsCreated: string[];
  layersPopulated: string[];
  semiTransparentPixels: number;
  blenderVersion: string;
  elapsedMs: number;
}

const BLENDER_ACTIONS = new Set<string>(['slash', 'thrust', 'spin', 'cast', 'idle']);
const DEFAULT_BLENDER_CANDIDATES = [
  'C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe',
  'C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe',
  '/Applications/Blender.app/Contents/MacOS/Blender',
  '/usr/bin/blender',
];

export function findBlenderBinary(explicitBin?: string): string | null {
  const candidates = [explicitBin, process.env.BLENDER_BIN, ...DEFAULT_BLENDER_CANDIDATES].filter(
    (item): item is string => Boolean(item && item.trim()),
  );
  for (const path of candidates) {
    if (existsSync(path)) return path;
  }
  return null;
}

/** Legacy Blender rig was retired in Milestone 6; returns the active Sculta GLB path. */
export async function ensureBaseRig(options: {
  rigPath?: string;
  rebuild?: boolean;
  blenderBin?: string;
} = {}): Promise<string> {
  return ensureScultaKnightGlb({ glbPath: options.rigPath, rebuild: options.rebuild });
}

function classifyPart(
  rgbPx: number,
  partEntries: readonly [string, [number, number, number]][],
): string {
  const [r, g, b] = channels(rgbPx);
  let bestKey = 'torso';
  let bestDist = Infinity;
  for (const [key, [pr, pg, pb]] of partEntries) {
    const dr = r - pr;
    const dg = g - pg;
    const db = b - pb;
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      bestKey = key;
    }
  }
  return bestKey;
}

function pickRampForPartPixel(partKey: string, beautyPx: number): RampColors {
  const [r, g, b] = channels(beautyPx);
  const pal = DEFAULT_MANNEQUIN_PALETTE;
  if (partKey === 'head') {
    if (r > b * 1.15 && r > 120) return pal.skin;
    return pal.armor;
  }
  if (partKey === 'cape') return pal.cape;
  if (partKey === 'torso') {
    if (r > g * 1.15 && r > 90) return pal.cape;
    return pal.armor;
  }
  if (partKey === 'leg_l' || partKey === 'leg_r') {
    if (r > g * 1.15 && b < r * 0.72) return pal.boots;
    return pal.armor;
  }
  if (partKey === 'arm_l') {
    if (b > r * 1.18 && b > 95) return pal.sapphire;
    return pal.armor;
  }
  if (partKey === 'arm_r') return pal.armor;
  if (partKey === 'weapon') {
    if (r > b * 1.2 && g > b * 1.05) return pal.gold;
    return pal.armor;
  }
  return pal.armor;
}

function rampIdForPartPixel(partKey: string, beautyPx: number): string {
  const pal = DEFAULT_MANNEQUIN_PALETTE;
  const ramp = pickRampForPartPixel(partKey, beautyPx);
  if (ramp === pal.skin) return 'skin';
  if (ramp === pal.cape) return 'cape';
  if (ramp === pal.boots) return 'boots';
  if (ramp === pal.sapphire) return 'sapphire';
  if (ramp === pal.gold) return 'gold';
  return 'armor';
}

export const LAYER_OUTLINE_PRIORITY: readonly MannequinLayerName[] = [...MANNEQUIN_LAYERS]
  .filter(name => name !== 'shadow' && name !== 'polish')
  .reverse();

export function dropFlickerLines(
  creaseMasks: readonly Uint8Array[], w: number, h: number, loop = true,
): Uint8Array[] {
  const result = creaseMasks.map(mask => mask.slice());
  if (result.length < 2) return result;
  for (const [f, mask] of result.entries()) {
    const prev = creaseMasks[f - 1] ?? (loop ? creaseMasks.at(-1) : undefined);
    const next = creaseMasks[f + 1] ?? (loop ? creaseMasks[0] : undefined);
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] !== 1) continue;
      const x = i % w;
      const y = Math.floor(i / w);
      mask[i] = 0;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1) && !mask[i]; ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx++) {
          const n = ny * w + nx;
          if (prev?.[n] === 1 || next?.[n] === 1) {
            mask[i] = 1;
            break;
          }
        }
      }
    }
  }
  return result;
}

export function downsampleDominantMaterial(
  beauty: Uint32Array, partId: Uint32Array, srcW: number, srcH: number, factor: number,
  partEntries: readonly [string, [number, number, number]][], normal?: Uint32Array,
): { beauty: Uint32Array; partId: Uint32Array; normal?: Uint32Array; w: number; h: number } {
  if (factor <= 1) {
    const outBeauty = new Uint32Array(beauty.length);
    const outPartId = new Uint32Array(partId.length);
    const outNormal = normal ? new Uint32Array(normal.length) : undefined;
    for (let i = 0; i < beauty.length; i++) {
      if (Math.max(partId[i] & 255, beauty[i] & 255) < 128) continue;
      outBeauty[i] = (beauty[i] | 255) >>> 0;
      outPartId[i] = (partId[i] | 255) >>> 0;
      if (normal && outNormal && (normal[i] & 255) >= 128) {
        outNormal[i] = (normal[i] | 255) >>> 0;
      }
    }
    return { beauty: outBeauty, partId: outPartId, normal: outNormal, w: srcW, h: srcH };
  }
  const w = Math.floor(srcW / factor);
  const h = Math.floor(srcH / factor);
  const out = {
    beauty: new Uint32Array(w * h), partId: new Uint32Array(w * h),
    normal: normal && new Uint32Array(w * h), w, h,
  };
  function average(data: Uint32Array, samples: number[]): number {
    let red = 0, green = 0, blue = 0;
    for (const i of samples) {
      const [r, g, b] = channels(data[i]);
      red += r;
      green += g;
      blue += b;
    }
    return pack(Math.round(red / samples.length), Math.round(green / samples.length), Math.round(blue / samples.length));
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const bins = new Map<string, number[]>();
      let opaque = 0;
      for (let dy = 0; dy < factor; dy++) {
        for (let dx = 0; dx < factor; dx++) {
          const i = (y * factor + dy) * srcW + x * factor + dx;
          if (Math.max(partId[i] & 255, beauty[i] & 255) < 128) continue;
          opaque++;
          const partKey = classifyPart(partId[i], partEntries);
          const key = `${partKey}:${rampIdForPartPixel(partKey, beauty[i])}`;
          const samples = bins.get(key);
          if (samples) samples.push(i);
          else bins.set(key, [i]);
        }
      }
      if (opaque * 2 < factor * factor) continue;
      let winner: number[] = [];
      for (const samples of bins.values()) if (samples.length > winner.length) winner = samples;
      const i = y * w + x;
      out.beauty[i] = average(beauty, winner);
      out.partId[i] = (partId[winner[0]] | 255) >>> 0;
      if (normal && out.normal) {
        const normalSamples = winner.filter(idx => (normal[idx] & 255) >= 128);
        if (normalSamples.length > 0) out.normal[i] = average(normal, normalSamples);
      }
    }
  }
  return out;
}

const pal = DEFAULT_MANNEQUIN_PALETTE;
const highlightRamps = [pal.armor, pal.skin, pal.helmCrest, pal.cape, pal.boots, pal.gold, pal.sapphire];
const accentRamps: Record<string, RampColors | undefined> = {
  head: pal.skin, torso: pal.cape, cape: pal.cape, leg_l: pal.boots, leg_r: pal.boots,
  arm_l: pal.sapphire, weapon: pal.gold,
};

export function paintConvexHighlights(
  layerBufs: Record<MannequinLayerName, Uint32Array>, ownerMap: Int8Array, partMap: string[],
  normalData: Uint32Array, w: number, h: number, fxMask: Uint8Array, angleDeg = 35,
): number {
  const cosLimit = Math.cos((angleDeg * Math.PI) / 180);
  const marked = new Uint8Array(w * h);
  function normalAt(i: number): [number, number, number] | undefined {
    const px = normalData[i];
    if ((px & 255) < 128) return;
    const [r, g, b] = channels(px);
    const nx = r / 255 * 2 - 1, ny = g / 255 * 2 - 1, nz = b / 255 * 2 - 1;
    const length = Math.hypot(nx, ny, nz);
    if (length < 1e-3) return;
    return [nx / length, ny / length, nz / length];
  }
  let count = 0;
  function check(i: number, j: number, sx: number, sy: number): void {
    if (ownerMap[j] < 0 || fxMask[j] || partMap[i] !== partMap[j]) return;
    const a = normalAt(i), b = normalAt(j);
    if (!a || !b || a[0] * b[0] + a[1] * b[1] + a[2] * b[2] >= cosLimit) return;
    if ((b[0] - a[0]) * sx - (b[1] - a[1]) * sy <= 0) return;
    const k = a[2] >= b[2] ? i : j;
    if (marked[k]) return;
    marked[k] = 1;
    const buf = layerBufs[LAYER_OUTLINE_PRIORITY[ownerMap[k]]];
    const color = buf[k];
    const accent = accentRamps[partMap[k]];
    const ramp = accent?.includes(color) ? accent : highlightRamps.find(r => r.includes(color));
    if (!ramp) return;
    const step = ramp.indexOf(color);
    const brighter = ramp[step + 1] ?? (ramp === pal.armor ? pal.armorSpec : color);
    if (brighter !== color) {
      buf[k] = brighter;
      count++;
    }
  }
  for (let i = 0; i < marked.length; i++) {
    if (ownerMap[i] < 0 || fxMask[i] || !partMap[i] || partMap[i] === 'shadow') continue;
    if (i % w + 1 < w) check(i, i + 1, 1, 0);
    if (i + w < marked.length) check(i, i + w, 0, 1);
  }
  return count;
}

export function markCreases(ownerMap: Int8Array, partMap: string[], fxMask: Uint8Array, w: number, h: number) {
  const filledMask = Uint8Array.from(ownerMap, (owner, i) => Number(owner >= 0 && !fxMask[i]));
  const creaseMask = new Uint8Array(w * h);
  function check(i: number, j: number): void {
    if (filledMask[j] && ownerMap[i] !== ownerMap[j] && partMap[i] !== partMap[j]) {
      creaseMask[ownerMap[i] > ownerMap[j] ? i : j] = 1;
    }
  }
  for (let i = 0; i < filledMask.length; i++) {
    if (!filledMask[i]) continue;
    if (i % w + 1 < w) check(i, i + 1);
    if (i + w < filledMask.length) check(i, i + w);
  }
  return { filledMask, creaseMask };
}

export function computeBlenderSmearCenterDeg(
  dir: RigDirection,
  tipAngleDeg?: number,
): number {
  const dirDefaultCenter =
    dir === 'right' ? -30 : dir === 'left' ? -150 : dir === 'down' ? 85 : -85;
  if (tipAngleDeg === undefined || !Number.isFinite(tipAngleDeg)) return dirDefaultCenter;
  const deltaRad = ((tipAngleDeg - dirDefaultCenter) * Math.PI) / 180;
  // C-infinity smooth periodic steering across the full circle (zero discontinuity at ±180° antipode).
  return dirDefaultCenter + Math.sin(deltaRad) * 18;
}

/**
 * Legacy Blender CLI was retired in Milestone 6.
 * Routes `blender_bake` compatibility calls through the pure-TS Sculta engine cleanly.
 */
export async function bakeBlenderActionToAsset(
  asset: PixelAsset,
  options: BlenderBakeOptions,
): Promise<BlenderBakeResult> {
  if (!BLENDER_ACTIONS.has(options.action)) {
    throw new Error(`engine=blender does not support action '${options.action}'`);
  }
  const res = bakeScultaActionSync(asset, {
    action: options.action,
    directions: options.directions?.length ? options.directions : [...MANNEQUIN_DIRECTIONS],
    frameCount: options.frameCount,
    durationMs: options.durationMs,
    replaceFrames: options.replaceFrames,
    clearPolish: options.clearPolish,
    rebuild: options.rebuildRig,
  });
  return {
    action: res.action,
    directions: res.directions,
    frameCount: res.frameCount,
    totalFramesAdded: res.totalFramesAdded,
    tagsCreated: res.tagsCreated,
    layersPopulated: res.layersPopulated,
    semiTransparentPixels: res.semiTransparentPixels,
    blenderVersion: 'sculta-compat',
    elapsedMs: res.elapsedMs,
  };
}
