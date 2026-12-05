import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { decodePng } from '../node/studio/png.ts';
import { ensureMannequinLayers, restorePolishCel, snapshotPolishLayer } from '../rig/animator.ts';
import {
  DEFAULT_MANNEQUIN_PALETTE,
  drawCrescentSmear,
  MANNEQUIN_DIRECTIONS,
  MANNEQUIN_LAYERS,
  rigGroundYForHeight,
  type MannequinLayerName,
  type RampColors,
  type RigDirection,
} from '../rig/mannequin.ts';
import {
  celFor,
  uid,
  type AnimationTag,
  type PixelAsset,
  type PixelFrame,
} from '../studio/pixel/model.ts';
import { channels, luma8 } from '../studio/raster.ts';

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
  partIds: Record<string, [number, number, number]>;
  directionLayerMap: Record<string, Record<string, MannequinLayerName>>;
  frames: Array<{
    direction: RigDirection;
    frameIndex: number;
    durationMs?: number;
    beauty: string;
    partId: string;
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
  partEntries: Array<[string, [number, number, number]]>,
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

const LAYER_OUTLINE_PRIORITY: readonly MannequinLayerName[] = [
  'head',
  'weapon-socket',
  'near-arm',
  'near-leg',
  'torso',
  'far-leg',
  'far-arm',
  'cape-back',
];

function applyPartAwareOutlinesAndCreases(
  layerBufs: Record<MannequinLayerName, Uint32Array>,
  partMap: string[],
  w: number,
  h: number,
  fxMask: Uint8Array,
): void {
  const pal = DEFAULT_MANNEQUIN_PALETTE;
  const filledMask = new Uint8Array(w * h);
  const ownerMap = new Int8Array(w * h).fill(-1);

  for (let li = LAYER_OUTLINE_PRIORITY.length - 1; li >= 0; li--) {
    const name = LAYER_OUTLINE_PRIORITY[li];
    const buf = layerBufs[name];
    for (let i = 0; i < buf.length; i++) {
      if ((buf[i] & 255) > 0 && !fxMask[i]) {
        filledMask[i] = 1;
        ownerMap[i] = li;
      }
    }
  }

  // Pass 1: 1px internal occlusion crease wherever a higher-priority part overlaps another body part
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const topLi = ownerMap[idx];
      if (topLi < 0) continue;
      const myPart = partMap[idx];
      if (!myPart || myPart === 'shadow') continue;

      const belowIdx = (y + 1) * w + x;
      const rightIdx = y * w + (x + 1);
      const belowDifferent = ownerMap[belowIdx] > topLi && partMap[belowIdx] !== myPart;
      const rightDifferent = ownerMap[rightIdx] > topLi && partMap[rightIdx] !== myPart;
      if (belowDifferent || rightDifferent) {
        const ownerName = LAYER_OUTLINE_PRIORITY[topLi];
        layerBufs[ownerName][idx] = pal.crease;
      }
    }
  }

  // Pass 2: Unified 1px selective exterior outline (#320632 top-left, #120022 bottom-right)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (filledMask[idx] || fxMask[idx]) continue;

      let bestLayerIndex = Infinity;
      const neighbors: Array<[number, number]> = [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ];
      for (const [nx, ny] of neighbors) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const nIdx = ny * w + nx;
        if (!filledMask[nIdx]) continue;
        const li = ownerMap[nIdx];
        if (li >= 0 && li < bestLayerIndex) bestLayerIndex = li;
      }
      if (!Number.isFinite(bestLayerIndex)) continue;

      const owner = LAYER_OUTLINE_PRIORITY[bestLayerIndex];
      const hasRightOrBottom =
        (x + 1 < w && filledMask[y * w + (x + 1)]) || (y + 1 < h && filledMask[(y + 1) * w + x]);
      layerBufs[owner][idx] = hasRightOrBottom ? pal.outlineLit : pal.outline;
    }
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
    const layersByName = ensureMannequinLayers(asset);

    if (options.replaceFrames) {
      asset.frames = [];
      asset.tags = [];
      asset.cels = {};
      for (const layer of asset.layers) layer.cels = {};
    }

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

      for (const entry of dirFrames) {
        const beautyPng = decodePng(readFileSync(join(outDir, entry.beauty)));
        const partPng = decodePng(readFileSync(join(outDir, entry.partId)));

        const layerBufs = {} as Record<MannequinLayerName, Uint32Array>;
        for (const name of MANNEQUIN_LAYERS) {
          layerBufs[name] = new Uint32Array(asset.w * asset.h);
        }
        const partMap = new Array<string>(asset.w * asset.h).fill('');
        const fxMask = new Uint8Array(asset.w * asset.h);

        const count = asset.w * asset.h;
        for (let idx = 0; idx < count; idx++) {
          const partPx = partPng.data[idx] >>> 0;
          const beautyPx = beautyPng.data[idx] >>> 0;
          const rawAlpha = Math.max(partPx & 255, beautyPx & 255);
          if (rawAlpha < 128) continue;

          const x = idx % asset.w;
          const y = Math.floor(idx / asset.w);
          const partKey = classifyPart(partPx, partEntries);
          partMap[idx] = partKey;
          const layerName = manifest.directionLayerMap[dir]?.[partKey] ?? 'torso';

          if (partKey === 'shadow') {
            if (((x + y) & 1) === 0 || (x > 1 && (partPng.data[idx - 1] & 255) >= 128 && x + 1 < asset.w && (partPng.data[idx + 1] & 255) >= 128)) {
              layerBufs.shadow[idx] = DEFAULT_MANNEQUIN_PALETTE.shadowSolid;
            }
          } else {
            layerBufs[layerName][idx] = quantizePartPixel(partKey, beautyPx, x, y, asset.w, asset.h);
          }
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

        applyPartAwareOutlinesAndCreases(layerBufs, partMap, asset.w, asset.h, fxMask);

        const frame: PixelFrame = {
          id: uid(),
          duration: entry.durationMs ?? manifest.frameDurationMs,
        };
        const globalFrameIdx = asset.frames.length;
        asset.frames.push(frame);
        createdFrames.push(frame);
        totalFramesAdded++;

        for (const layerName of MANNEQUIN_LAYERS) {
          if (layerName === 'polish') {
            if (shouldRestorePolish && restorePolishCel(asset, layersByName.polish, frame.id, tagName, entry.frameIndex, globalFrameIdx, preservedPolish)) {
              populatedLayerSet.add('polish');
            } else {
              celFor(asset, layersByName.polish.id, frame.id, true);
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
          const cel = celFor(asset, layersByName[layerName].id, frame.id, true);
          if (cel) {
            cel.data = buf;
            delete cel.blob;
          }
        }
      }

      if (createdFrames.length > 0) {
        const tagName = `${manifest.action}-${dir}`;
        const tag: AnimationTag = {
          id: uid(),
          name: tagName,
          from: createdFrames[0].id,
          to: createdFrames[createdFrames.length - 1].id,
          direction: 'forward',
          loop: manifest.action === 'idle' || manifest.action === 'spin',
        };
        asset.tags.push(tag);
        tagsCreated.push(tagName);
      }
    }

    const groundY = rigGroundYForHeight(asset.h);
    asset.metadata = {
      ...asset.metadata,
      pivot: { x: 0.5, y: groundY / asset.h },
    };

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
