import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { decodePng } from '../node/studio/png.ts';
import { ensureMannequinLayers, restorePolishCel, snapshotPolishLayer } from '../rig/animator.ts';
import { cleanOutlineCorners } from '../rig/rotsprite.ts';
import {
  DEFAULT_MANNEQUIN_PALETTE,
  drawCrescentSmear,
  MANNEQUIN_DIRECTIONS,
  MANNEQUIN_LAYERS,
  rigGroundYForHeight,
} from '../rig/mannequin.ts';
import type { MannequinLayerName, RampColors, RigDirection } from '../rig/mannequin.ts';
import { celFor, uid } from '../studio/pixel/model.ts';
import type { AnimationTag, PixelAsset, PixelFrame } from '../studio/pixel/model.ts';
import { channels, luma8, pack } from '../studio/raster.ts';

const execFileAsync = promisify(execFile);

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

interface BakeManifest {
  blenderVersion: string;
  action: string;
  directions: RigDirection[];
  frameCount: number;
  frameDurationMs: number;
  width: number;
  height: number;
  supersample: number;
  partIds: Record<string, [number, number, number]>;
  directionLayerMap: Record<string, Record<string, MannequinLayerName>>;
  frames: Array<{
    direction: RigDirection;
    frameIndex: number;
    durationMs?: number;
    beauty: string;
    partId: string;
    normal?: string;
    weaponTrack?: { hilt: [number, number]; tip: [number, number] };
    chestCenter?: [number, number];
  }>;
}

const DEFAULT_BLENDER_CANDIDATES = [
  'C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe',
  'C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe',
  '/Applications/Blender.app/Contents/MacOS/Blender',
  '/usr/bin/blender',
];

function repoToolDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidate = resolve(here, '..', '..', 'tools', 'blender-rig');
  if (existsSync(candidate)) return candidate;
  return resolve(process.cwd(), 'tools', 'blender-rig');
}

export function findBlenderBinary(explicitBin?: string): string | null {
  const candidates = [explicitBin, process.env.BLENDER_BIN, ...DEFAULT_BLENDER_CANDIDATES].filter(
    (item): item is string => Boolean(item && item.trim()),
  );
  for (const path of candidates) {
    if (existsSync(path)) return path;
  }
  return null;
}

export async function ensureBaseRig(options: {
  rigPath?: string;
  rebuild?: boolean;
  blenderBin?: string;
} = {}): Promise<string> {
  const toolDir = repoToolDir();
  const rigPath = resolve(options.rigPath ?? join(toolDir, 'base-humanoid-rig.blend'));
  if (!options.rebuild && existsSync(rigPath)) {
    return rigPath;
  }

  const blender = findBlenderBinary(options.blenderBin);
  if (!blender) {
    throw new Error('Không tìm thấy Blender 5.3 trên máy. Đặt BLENDER_BIN hoặc cài Blender 5.3.');
  }

  const buildScript = join(toolDir, 'build_base_rig.py');
  if (!existsSync(buildScript)) {
    throw new Error(`Không tìm thấy script dựng rig Blender: ${buildScript}`);
  }

  mkdirSync(dirname(rigPath), { recursive: true });
  await execFileAsync(
    blender,
    ['--background', '--factory-startup', '--python', buildScript, '--', '--out', rigPath],
    { timeout: 60_000, windowsHide: true },
  );
  if (!existsSync(rigPath)) {
    throw new Error(`Blender chạy xong nhưng không tạo được file rig: ${rigPath}`);
  }
  return rigPath;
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
    // Distinguish Knight warm skin face from steel Sallet helm
    if (r > b * 1.15 && r > 120) return pal.skin;
    return pal.armor;
  }
  if (partKey === 'cape') {
    return pal.cape;
  }
  if (partKey === 'torso') {
    if (r > g * 1.15 && r > 90) return pal.cape;
    return pal.armor;
  }
  if (partKey === 'leg_l' || partKey === 'leg_r') {
    if (r > g * 1.15 && b < r * 0.72) return pal.boots;
    return pal.armor;
  }
  if (partKey === 'arm_l') {
    // Sapphire blue heater shield field vs steel pauldron/rim
    if (b > r * 1.18 && b > 95) return pal.sapphire;
    return pal.armor;
  }
  if (partKey === 'arm_r') {
    return pal.armor;
  }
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

function quantizePartPixel(
  partKey: string,
  beautyPx: number,
  x: number,
  y: number,
  w: number,
  h: number,
): number {
  const pal = DEFAULT_MANNEQUIN_PALETTE;
  const ramp = pickRampForPartPixel(partKey, beautyPx);
  const luma = luma8(beautyPx) / 255;
  const upperLeftBias = ((1 - x / Math.max(1, w)) * 0.5 + (1 - y / Math.max(1, h)) * 0.5) * 0.14;
  const score = Math.max(0, Math.min(1, luma * 0.92 + upperLeftBias));

  // Crisp 2-4px steel specular glints matching Warrior-V1.3 metallic planes
  if ((partKey === 'head' || partKey === 'torso' || partKey === 'weapon' || partKey === 'arm_r' || partKey === 'arm_l') && ramp === pal.armor && score >= 0.80) {
    return pal.armorSpec;
  }
  const idx = score >= 0.68 ? 3 : score >= 0.44 ? 2 : score >= 0.22 ? 1 : 0;
  return ramp[idx] | 0xff;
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

function paintExteriorOutline(
  layerBufs: Record<MannequinLayerName, Uint32Array>, ownerMap: Int8Array, filledMask: Uint8Array,
  fxMask: Uint8Array, w: number, h: number, cleanCorners: boolean,
): void {
  const outlineMask = new Uint8Array(w * h);
  const outlineOwner = new Int8Array(w * h);
  for (let i = 0; i < outlineMask.length; i++) {
    if (filledMask[i] || fxMask[i]) continue;
    const x = i % w;
    let owner = Infinity;
    if (x > 0 && filledMask[i - 1]) owner = ownerMap[i - 1];
    if (x + 1 < w && filledMask[i + 1]) owner = Math.min(owner, ownerMap[i + 1]);
    if (i >= w && filledMask[i - w]) owner = Math.min(owner, ownerMap[i - w]);
    if (i + w < filledMask.length && filledMask[i + w]) owner = Math.min(owner, ownerMap[i + w]);
    if (owner === Infinity) continue;
    outlineMask[i] = 1;
    outlineOwner[i] = owner;
  }
  if (cleanCorners) cleanOutlineCorners(outlineMask, filledMask, w, h);
  for (let i = 0; i < outlineMask.length; i++) {
    if (!outlineMask[i]) continue;
    const lit = (i % w + 1 < w && filledMask[i + 1]) || filledMask[i + w];
    layerBufs[LAYER_OUTLINE_PRIORITY[outlineOwner[i]]][i] = lit ? pal.outlineLit : pal.outline;
  }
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

function addBlenderSmearArc(
  wsBuf: Uint32Array,
  shadowBuf: Uint32Array,
  w: number,
  h: number,
  dir: RigDirection,
  frameIndex: number,
  frameCount: number,
  entry: BakeManifest['frames'][number],
  fxMask: Uint8Array,
): void {
  const pal = DEFAULT_MANNEQUIN_PALETTE;
  const peakIdx = Math.min(frameCount - 1, 2);
  const followIdx = Math.min(frameCount - 1, 3);
  if (frameIndex !== peakIdx && frameIndex !== followIdx) return;

  const isPeak = frameIndex === peakIdx;
  const scale = h / 64;
  const s = (n: number) => Math.round(n * scale);
  const cx = Math.round(entry.chestCenter?.[0] ?? w * 0.5);
  const cy = Math.round(entry.chestCenter?.[1] ?? h * 0.52);

  // Use weaponTrack tip angle to aim crescent center cleanly forward along the cleave sweep
  let tipAngle = 0;
  if (entry.weaponTrack) {
    tipAngle = Math.atan2(
      entry.weaponTrack.tip[1] - cy,
      entry.weaponTrack.tip[0] - cx,
    ) * (180 / Math.PI);
  }
  const baseSweepDeg = 165;
  const centerAngle = computeBlenderSmearCenterDeg(dir, entry.weaponTrack ? tipAngle : undefined);
  const startDeg = dir === 'left' ? centerAngle + baseSweepDeg * 0.5 : centerAngle - baseSweepDeg * 0.5;
  const endDeg = dir === 'left' ? centerAngle - baseSweepDeg * 0.5 : centerAngle + baseSweepDeg * 0.5;
  const rOuter = (isPeak ? 21 : 17) * scale;
  const thick = (isPeak ? 7 : 4) * scale;
  const anchorX = dir === 'right' ? cx + s(2) : dir === 'left' ? cx - s(2) : cx;
  const anchorY = dir === 'down' ? cy + s(3) : dir === 'up' ? cy - s(4) : cy;

  drawCrescentSmear(
    wsBuf,
    w,
    h,
    { center: { x: anchorX, y: anchorY }, startDeg, endDeg, outerRadius: rOuter, thickness: thick },
    pal.smearOuter,
    pal.smearInner,
    fxMask,
  );

  // Subtle heel dust puff on lunge frame
  if (isPeak) {
    const groundY = rigGroundYForHeight(h);
    const dustX = Math.max(3, Math.min(w - 5, dir === 'right' ? cx - s(5) : cx + s(5)));
    shadowBuf[groundY * w + dustX] = pal.dust;
    shadowBuf[Math.max(0, groundY - 1) * w + dustX] = pal.armor[2];
  }
}

/**
 * Invokes headless Blender 5.3 on base-humanoid-rig.blend, decodes Beauty + Part-ID passes,
 * quantizes to Knight-20 hue-shifted palette with 1px internal creases + 2-tone slash smears.
 */
export async function bakeBlenderActionToAsset(
  asset: PixelAsset,
  options: BlenderBakeOptions,
): Promise<BlenderBakeResult> {
  const startedAt = Date.now();
  const shouldRestorePolish = Boolean(options.replaceFrames && !options.clearPolish);
  // Snapshot & validate duplicate same-name tags BEFORE spawning Blender or mutating the asset.
  const preservedPolish = shouldRestorePolish
    ? snapshotPolishLayer(asset, undefined, { rejectDuplicateTagsWithPolish: true })
    : new Map<string, Uint32Array>();

  const blender = findBlenderBinary(options.blenderBin);
  if (!blender) {
    throw new Error('Không tìm thấy Blender 5.3 trên máy. Đặt BLENDER_BIN hoặc cài Blender 5.3.');
  }

  const rigPath = await ensureBaseRig({
    rigPath: options.rigPath,
    rebuild: options.rebuildRig,
    blenderBin: blender,
  });

  const toolDir = repoToolDir();
  const bakeScript = join(toolDir, 'bake_action.py');
  if (!existsSync(bakeScript)) {
    throw new Error(`Không tìm thấy script bake Blender: ${bakeScript}`);
  }

  const directions = options.directions?.length ? options.directions : [...MANNEQUIN_DIRECTIONS];
  const workDir = mkdtempSync(join(tmpdir(), 'lumasprite-blender-bake-'));

  try {
    const specPath = join(workDir, 'spec.json');
    const outDir = join(workDir, 'out');
    writeFileSync(
      specPath,
      JSON.stringify({
        action: options.action,
        directions,
        width: asset.w,
        height: asset.h,
        frameCount: options.frameCount,
        durationMs: options.durationMs,
        includeNormal: Boolean(options.convexHighlights),
        supersample: options.supersample === 2 ? 2 : 1,
        customKeyframes: options.customKeyframes,
      }),
    );

    await execFileAsync(
      blender,
      [
        '--background',
        '--factory-startup',
        '--python',
        bakeScript,
        '--',
        '--rig',
        rigPath,
        '--spec',
        specPath,
        '--out',
        outDir,
      ],
      { timeout: 120_000, windowsHide: true },
    );

    const manifestPath = join(outDir, 'manifest.json');
    if (!existsSync(manifestPath)) {
      throw new Error('Blender không xuất ra manifest.json.');
    }
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as BakeManifest;
    const partEntries = Object.entries(manifest.partIds);
    // Stage layer and cel indexes so a missing pass or a cel budget error cannot erase existing work.
    const baked: PixelAsset = {
      ...asset,
      layers: asset.layers.map(l => ({ ...l, cels: options.replaceFrames ? {} : { ...l.cels } })),
      frames: options.replaceFrames ? [] : [...asset.frames],
      tags: options.replaceFrames ? [] : [...asset.tags],
      cels: options.replaceFrames ? {} : { ...asset.cels },
    };
    const layersByName = ensureMannequinLayers(baked);

    const tagsCreated: string[] = [];
    const populatedLayerSet = new Set<string>();
    let semiTransparentPixels = 0;
    let totalFramesAdded = 0;

    for (const dir of manifest.directions) {
      const tagName = `${manifest.action}-${dir}`;
      const dirFrames = manifest.frames
        .filter(f => f.direction === dir)
        .sort((a, b) => a.frameIndex - b.frameIndex);
      const createdFrames: PixelFrame[] = [];

      const cleanCorners = options.cleanCorners !== false;
      const pendingFrames = dirFrames.map(entry => {
        const beautyPng = decodePng(readFileSync(join(outDir, entry.beauty)));
        const partPng = decodePng(readFileSync(join(outDir, entry.partId)));
        const normalPng = entry.normal ? decodePng(readFileSync(join(outDir, entry.normal))) : undefined;
        const factor = manifest.supersample ?? 1;
        for (const png of [beautyPng, partPng, normalPng]) {
          if (png && (png.w !== asset.w * factor || png.h !== asset.h * factor)) {
            throw new Error(`Unexpected Blender pass dimensions for ${dir} frame ${entry.frameIndex}`);
          }
        }
        const { beauty, partId, normal } = downsampleDominantMaterial(
          beautyPng.data, partPng.data, beautyPng.w, beautyPng.h, factor, partEntries, normalPng?.data,
        );

        const layerBufs = {} as Record<MannequinLayerName, Uint32Array>;
        for (const name of MANNEQUIN_LAYERS) {
          layerBufs[name] = new Uint32Array(asset.w * asset.h);
        }
        const partMap = new Array<string>(asset.w * asset.h).fill('');
        const fxMask = new Uint8Array(asset.w * asset.h);
        const ownerMap = new Int8Array(asset.w * asset.h).fill(-1);

        const count = asset.w * asset.h;
        for (let idx = 0; idx < count; idx++) {
          const partPx = partId[idx];
          const beautyPx = beauty[idx];
          const rawAlpha = Math.max(partPx & 255, beautyPx & 255);
          if (rawAlpha < 128) continue;

          const x = idx % asset.w;
          const y = Math.floor(idx / asset.w);
          const partKey = classifyPart(partPx, partEntries);
          partMap[idx] = partKey;
          const layerName = manifest.directionLayerMap[dir]?.[partKey] ?? 'torso';

          if (partKey === 'shadow') {
            if (((x + y) & 1) === 0 || (x > 1 && (partId[idx - 1] & 255) >= 128 && x + 1 < asset.w && (partId[idx + 1] & 255) >= 128)) {
              layerBufs.shadow[idx] = DEFAULT_MANNEQUIN_PALETTE.shadowSolid;
            }
          } else {
            layerBufs[layerName][idx] = quantizePartPixel(partKey, beautyPx, x, y, asset.w, asset.h);
            ownerMap[idx] = LAYER_OUTLINE_PRIORITY.indexOf(layerName);
          }
        }

        if (normal && options.convexHighlights) {
          paintConvexHighlights(layerBufs, ownerMap, partMap, normal, asset.w, asset.h, fxMask, options.highlightAngleDeg);
        }
        if (manifest.action === 'slash') {
          addBlenderSmearArc(
            layerBufs['weapon-socket'],
            layerBufs.shadow,
            asset.w,
            asset.h,
            dir,
            entry.frameIndex,
            dirFrames.length,
            entry,
            fxMask,
          );
        }

        const masks = markCreases(ownerMap, partMap, fxMask, asset.w, asset.h);
        if (cleanCorners) cleanOutlineCorners(masks.creaseMask, masks.filledMask, asset.w, asset.h);
        return { entry, layerBufs, fxMask, ownerMap, ...masks };
      });

      const isLoopAction = manifest.action === 'idle' || manifest.action === 'spin';
      const creaseMasks = pendingFrames.map(frame => frame.creaseMask);
      const surviving = options.dropFlicker === false ? creaseMasks : dropFlickerLines(creaseMasks, asset.w, asset.h, isLoopAction);
      for (const [f, { entry, layerBufs, filledMask, ownerMap, fxMask }] of pendingFrames.entries()) {
        const mask = surviving[f];
        for (let i = 0; i < mask.length; i++) {
          if (mask[i]) layerBufs[LAYER_OUTLINE_PRIORITY[ownerMap[i]]][i] = pal.crease;
        }
        paintExteriorOutline(layerBufs, ownerMap, filledMask, fxMask, asset.w, asset.h, cleanCorners);

        const frame: PixelFrame = {
          id: uid(),
          duration: entry.durationMs ?? manifest.frameDurationMs,
        };
        const globalFrameIdx = baked.frames.length;
        baked.frames.push(frame);
        createdFrames.push(frame);
        totalFramesAdded++;

        for (const layerName of MANNEQUIN_LAYERS) {
          if (layerName === 'polish') {
            if (shouldRestorePolish && restorePolishCel(baked, layersByName.polish, frame.id, tagName, entry.frameIndex, globalFrameIdx, preservedPolish)) {
              populatedLayerSet.add('polish');
            } else {
              celFor(baked, layersByName.polish.id, frame.id, true);
            }
            continue;
          }
          const buf = layerBufs[layerName];
          let hasOpaque = false;
          for (let i = 0; i < buf.length; i++) {
            const a = buf[i] & 255;
            if (a !== 0 && a !== 255) semiTransparentPixels++;
            if (a === 255) hasOpaque = true;
          }
          if (hasOpaque) populatedLayerSet.add(layerName);
          const cel = celFor(baked, layersByName[layerName].id, frame.id, true);
          if (cel) {
            cel.data = buf;
            delete cel.blob;
          }
        }
      }

      if (createdFrames.length > 0) {
        const tag: AnimationTag = {
          id: uid(),
          name: tagName,
          from: createdFrames[0].id,
          to: createdFrames[createdFrames.length - 1].id,
          direction: 'forward',
          loop: isLoopAction,
        };
        baked.tags.push(tag);
        tagsCreated.push(tagName);
      }
    }

    const groundY = rigGroundYForHeight(asset.h);
    if (semiTransparentPixels !== 0) throw new Error(`Blender bake produced ${semiTransparentPixels} semi-transparent pixels`);
    baked.metadata = {
      ...asset.metadata,
      pivot: { x: 0.5, y: groundY / asset.h },
    };
    Object.assign(asset, baked);

    return {
      action: manifest.action,
      directions: manifest.directions,
      frameCount: manifest.frameCount,
      totalFramesAdded,
      tagsCreated,
      layersPopulated: [...populatedLayerSet],
      semiTransparentPixels,
      blenderVersion: manifest.blenderVersion,
      elapsedMs: Date.now() - startedAt,
    };
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}
