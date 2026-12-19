import { celFor, newLayer, uid, withoutFrameData } from '../studio/pixel/model.ts';
import type { AnimationTag, PixelAsset, PixelFrame, PixelLayer } from '../studio/pixel/model.ts';
import { squashStretchBuffer } from './rotsprite.ts';
import { evaluateProceduralOverlay } from './ik.ts';
import {
  DEFAULT_MANNEQUIN_PALETTE,
  MANNEQUIN_DIRECTIONS,
  MANNEQUIN_LAYERS,
  renderMannequinLayers,
  rigGroundYForHeight,
} from './mannequin.ts';
import type { HandGripPose, RigDirection } from './mannequin.ts';

export interface RigPoseOptions {
  dir: RigDirection;
  handGrip?: HandGripPose;
  bobY?: number;
  bodyOffsetX?: number;
  stridePhase?: number;
  stanceSpreadPx?: number;
  armSwingDeg?: number;
  weaponAngleDeg?: number;
  secondaryLagX?: number;
  secondaryLagY?: number;
  binaryShadow?: boolean;
  dustPuff?: boolean;
  smearPhase?: 'none' | 'peak' | 'follow';
  clearPolish?: boolean;
}

export interface GenerateRigCycleOptions {
  cycle: 'idle' | 'walk' | 'slash' | 'all';
  squashStretch?: boolean;
  afterimage?: boolean;
  directions?: RigDirection[];
  handGrip?: HandGripPose;
  replaceFrames?: boolean;
  binaryShadow?: boolean;
  clearPolish?: boolean;
}

export interface GenerateRigCycleResult {
  cycle: 'idle' | 'walk' | 'slash' | 'all';
  directions: RigDirection[];
  frameCount: number;
  tagsCreated: string[];
}

const WALK_TIMINGS = [115, 95, 85, 105, 115, 95, 85, 105] as const;
const SLASH_TIMINGS = [110, 95, 75, 80, 95, 120] as const;

export function ensureMannequinLayers(asset: PixelAsset): Record<string, PixelLayer> {
  const byName: Record<string, PixelLayer> = {};
  for (const layer of asset.layers) {
    if (layer.type !== 'image') continue;
    if (!byName[layer.name] || layer.parent === undefined) byName[layer.name] = layer;
  }
  for (const name of MANNEQUIN_LAYERS) {
    if (!byName[name]) {
      const layer = newLayer(name, 'image');
      asset.layers.push(layer);
      byName[name] = layer;
    }
    delete byName[name].parent;
  }
  // Keep mannequin layers sorted in depth order with 'polish' strictly on top (never buried under custom layers).
  const polishOrder = MANNEQUIN_LAYERS.length + 100;
  const orderIndex = new Map<string, number>(
    MANNEQUIN_LAYERS.map((n, i) => [n, n === 'polish' ? polishOrder : i]),
  );
  const layerOrder = (layer: PixelLayer) =>
    layer.type === 'image' && layer.parent === undefined
      ? orderIndex.get(layer.name) ?? MANNEQUIN_LAYERS.length
      : MANNEQUIN_LAYERS.length;
  asset.layers.sort((a, b) => layerOrder(a) - layerOrder(b));
  return byName;
}

function findPolishImageLayer(asset: PixelAsset): PixelLayer | undefined {
  let found: PixelLayer | undefined;
  for (const layer of asset.layers) {
    if (layer.type !== 'image' || layer.name !== 'polish') continue;
    if (!found || layer.parent === undefined) found = layer;
  }
  return found;
}

export function snapshotPolishLayer(
  asset: PixelAsset,
  polishLayer?: PixelLayer,
  options?: { rejectDuplicateTagsWithPolish?: boolean },
): Map<string, Uint32Array> {
  const out = new Map<string, Uint32Array>();
  const targetPolish = polishLayer ?? findPolishImageLayer(asset);
  if (!targetPolish) return out;
  const frameIndexById = new Map(asset.frames.map((f, idx) => [f.id, idx]));

  const tagCountByName = new Map<string, number>();
  for (const tag of asset.tags) {
    if (frameIndexById.has(tag.from) && frameIndexById.has(tag.to)) {
      tagCountByName.set(tag.name, (tagCountByName.get(tag.name) ?? 0) + 1);
    }
  }

  const duplicateNamesWithPolish = new Set<string>();
  const taggedIndices = new Set<number>();
  for (const tag of asset.tags) {
    const from = frameIndexById.get(tag.from);
    const to = frameIndexById.get(tag.to);
    if (from === undefined || to === undefined) continue;
    const lo = Math.min(from, to);
    const hi = Math.max(from, to);
    const isDuplicate = (tagCountByName.get(tag.name) ?? 0) > 1;
    for (let i = lo; i <= hi; i++) {
      taggedIndices.add(i);
      const d = celFor(asset, targetPolish.id, asset.frames[i].id)?.data;
      if (d?.some(px => (px & 255) > 0)) {
        if (isDuplicate) duplicateNamesWithPolish.add(tag.name);
        out.set(`${tag.name}#${i - lo}`, d.slice());
      }
    }
  }

  if (options?.rejectDuplicateTagsWithPolish && duplicateNamesWithPolish.size > 0) {
    const names = [...duplicateNamesWithPolish].sort().join(', ');
    throw new Error(
      `Không thể chạy replaceFrames khi có nhiều tag trùng tên (${names}) đang chứa nét vẽ trên layer "polish". Hãy đổi tên hoặc xóa tag trùng trước, hoặc truyền clearPolish: true.`,
    );
  }

  asset.frames.forEach((f, idx) => {
    if (taggedIndices.has(idx)) return;
    const d = celFor(asset, targetPolish.id, f.id)?.data;
    if (d?.some(px => (px & 255) > 0)) {
      out.set(`@${idx}`, d.slice());
    }
  });
  return out;
}

export function restorePolishCel(
  asset: PixelAsset,
  polishLayer: PixelLayer | undefined,
  frameId: string,
  tagName: string,
  offsetInTag: number,
  flatIdx: number,
  snapshot: Map<string, Uint32Array>,
): boolean {
  if (!polishLayer) return false;
  const cel = celFor(asset, polishLayer.id, frameId, true);
  if (!cel) return false;
  const match = snapshot.get(`${tagName}#${offsetInTag}`) ?? snapshot.get(`@${flatIdx}`);
  if (!match) return false;
  cel.data = match.slice();
  delete cel.blob;
  return true;
}

/**
 * Renders a posed 2D Modular Knight directly into the canonical layers of `frameId`.
 * Preserves existing `'polish'` layer hand-edits unless `pose.clearPolish` is explicitly true.
 */
export function renderRigPoseIntoAssetFrame(
  asset: PixelAsset,
  layersByName: Record<string, PixelLayer>,
  frameId: string,
  pose: RigPoseOptions,
): void {
  const rendered = renderMannequinLayers(asset.w, asset.h, {
    dir: pose.dir,
    handGrip: pose.handGrip,
    bobY: pose.bobY,
    bodyOffsetX: pose.bodyOffsetX,
    stridePhase: pose.stridePhase,
    stanceSpreadPx: pose.stanceSpreadPx,
    armSwingDeg: pose.armSwingDeg,
    weaponAngleDeg: pose.weaponAngleDeg,
    secondaryLagX: pose.secondaryLagX,
    secondaryLagY: pose.secondaryLagY,
    binaryShadow: pose.binaryShadow ?? true,
    dustPuff: pose.dustPuff,
    smearPhase: pose.smearPhase,
  });

  for (const layerName of MANNEQUIN_LAYERS) {
    const layer = layersByName[layerName];
    if (!layer) continue;
    if (layerName === 'polish' && !pose.clearPolish) {
      // Preserve hand-polished 1x overlay unless explicitly cleared.
      celFor(asset, layer.id, frameId, true);
      continue;
    }
    const cel = celFor(asset, layer.id, frameId, true);
    if (!cel) continue;
    cel.data = rendered[layerName];
    delete cel.blob;
  }
}

const BACK_C1 = 1.70158;
const BACK_C3 = BACK_C1 + 1;

export function easeBackIn(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return BACK_C3 * t ** 3 - BACK_C1 * t ** 2;
}

export function easeBackOut(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 1 + BACK_C3 * (t - 1) ** 3 + BACK_C1 * (t - 1) ** 2;
}

// Negative travel winds the sword back. Travel above one carries it past the cleave.
const SLASH_TRAVEL = [0, easeBackIn(0.42), easeBackOut(0.32), easeBackOut(0.58), 1 - easeBackOut(0.11), 0];
const BODY_LAYERS = MANNEQUIN_LAYERS.filter(name => name !== 'shadow' && name !== 'polish');

function slashPoseForFrame(dir: RigDirection, idx: number): Partial<RigPoseOptions> {
  const dirSign = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
  const travel = SLASH_TRAVEL[idx];
  return {
    bobY: [1, 3, 1, 0, 1, 0][idx],
    bodyOffsetX: dirSign * [-1, -2, 2, 4, 1, 0][idx],
    stanceSpreadPx: [1, 2, 4, 4, 2, 0][idx],
    stridePhase: 0,
    armSwingDeg: idx === 5 ? -10 : -52 + 104 * travel,
    weaponAngleDeg: idx === 5 ? -38 : -75 + 167 * travel,
    secondaryLagX: dirSign * [1, 1, -1, -2, -1, 0][idx],
    secondaryLagY: [0, -1, 1, 1, 0, 0][idx],
    dustPuff: idx === 1 || idx === 2,
    smearPhase: idx === 2 ? 'peak' : idx === 3 ? 'follow' : 'none',
  };
}

function finishSlashFrames(
  asset: PixelAsset, layers: Record<string, PixelLayer>, frames: PixelFrame[], options: GenerateRigCycleOptions,
): void {
  const { w, h } = asset;
  const ground = rigGroundYForHeight(h);
  const clip = { minX: 2, minY: 2, maxX: w - 3, maxY: h - 3 };
  const scales = [[1.06, 0.93], [1.05, 0.96], [0.97, 1.03]];
  const silhouettes: Uint8Array[] = [];
  for (const [f, frame] of frames.entries()) {
    const scale = options.squashStretch !== false && scales[f - 1];
    // Only f1..f3 are sampled by the two ghosts.
    const mask = options.afterimage !== false && f >= 1 && f <= 3 ? new Uint8Array(w * h) : undefined;
    for (const name of BODY_LAYERS) {
      const cel = celFor(asset, layers[name].id, frame.id)!;
      let data = cel.data!;
      // The mannequin outlines the boots on all sides, including below the planted sole.
      if (name === 'near-leg' || name === 'far-leg') data.fill(0, (ground + 1) * w);
      if (scale) {
        data = squashStretchBuffer(data, w, h, Math.floor(w / 2), ground, scale[0], scale[1], clip);
        cel.data = data;
      }
      if (mask) {
        for (let i = 0; i < data.length; i++) if (data[i] & 255) mask[i] = 1;
      }
    }
    if (mask) silhouettes[f] = mask;
  }
  if (options.afterimage === false) return;
  for (const f of [2, 3]) {
    const cape = celFor(asset, layers['cape-back'].id, frames[f].id)!.data!;
    for (let y = 2; y <= h - 3; y++) {
      for (let x = 2 + (y & 1); x <= w - 3; x += 2) {
        const i = y * w + x;
        if (silhouettes[f][i]) continue;
        if (silhouettes[f - 1][i]) cape[i] = DEFAULT_MANNEQUIN_PALETTE.smearInner;
        else if (f === 3 && (x & 1) === 0 && silhouettes[f - 2][i]) cape[i] = DEFAULT_MANNEQUIN_PALETTE.outlineLit;
      }
    }
  }
}

/**
 * Generates weighted Idle (4f), Walk (8f), and/or Slash (6f) cycles across 4 directions into a PixelAsset.
 */
export function generateRigCycle(
  asset: PixelAsset,
  options: GenerateRigCycleOptions,
): GenerateRigCycleResult {
  const directions = options.directions?.length ? options.directions : [...MANNEQUIN_DIRECTIONS];
  const cycles: Array<'idle' | 'walk' | 'slash'> =
    options.cycle === 'all' ? ['idle', 'walk', 'slash'] : [options.cycle];
  const handGrip = options.handGrip ?? 'grip-angled';
  const binaryShadow = options.binaryShadow ?? true;
  const shouldRestorePolish = Boolean(options.replaceFrames && !options.clearPolish);
  // Snapshot & validate duplicate same-name tags BEFORE mutating asset layers or frames.
  const preservedPolish = shouldRestorePolish
    ? snapshotPolishLayer(asset, undefined, { rejectDuplicateTagsWithPolish: true })
    : new Map<string, Uint32Array>();

  const layersByName = ensureMannequinLayers(asset);

  if (options.replaceFrames) {
    asset.metadata = withoutFrameData(asset.metadata);
    asset.frames = [];
    asset.tags = [];
    asset.cels = {};
    for (const layer of asset.layers) {
      layer.cels = {};
    }
  }

  const tagsCreated: string[] = [];
  let framesAdded = 0;

  for (const cycleName of cycles) {
    const count = cycleName === 'idle' ? 4 : cycleName === 'walk' ? 8 : 6;

    for (const dir of directions) {
      const tagName = `${cycleName}-${dir}`;
      const cycleFrames: PixelFrame[] = [];
      for (let i = 0; i < count; i++) {
        const duration =
          cycleName === 'idle'
            ? 180
            : cycleName === 'walk'
              ? WALK_TIMINGS[i]
              : SLASH_TIMINGS[i];
        const frame: PixelFrame = { id: uid(), duration };
        const flatIdx = asset.frames.length;
        asset.frames.push(frame);
        cycleFrames.push(frame);
        framesAdded++;

        if (cycleName === 'slash') {
          const sp = slashPoseForFrame(dir, i);
          renderRigPoseIntoAssetFrame(asset, layersByName, frame.id, {
            dir,
            handGrip: 'grip-angled',
            binaryShadow,
            clearPolish: options.clearPolish,
            ...sp,
          });
        } else {
          const overlay = evaluateProceduralOverlay({ cycle: cycleName, frameIndex: i, frameCount: count });
          const phase = i / count;
          const armSwingDeg =
            cycleName === 'walk'
              ? Math.round(Math.sin(overlay.counterSwingPhase * Math.PI * 2) * 24)
              : Math.round(Math.sin(phase * Math.PI * 2) * 4);
          const dirLeanX = cycleName === 'walk' ? (dir === 'right' ? 1 : dir === 'left' ? -1 : 0) : 0;

          renderRigPoseIntoAssetFrame(asset, layersByName, frame.id, {
            dir,
            handGrip,
            bobY: overlay.bobY,
            bodyOffsetX: dirLeanX,
            stridePhase: cycleName === 'walk' ? phase : undefined,
            armSwingDeg,
            secondaryLagX: overlay.secondaryLagX,
            secondaryLagY: overlay.secondaryLagY,
            binaryShadow,
            dustPuff: cycleName === 'walk' && (i === 1 || i === 5),
            clearPolish: options.clearPolish,
          });
        }
        if (shouldRestorePolish) {
          restorePolishCel(asset, layersByName.polish, frame.id, tagName, i, flatIdx, preservedPolish);
        }
      }

      if (cycleName === 'slash') finishSlashFrames(asset, layersByName, cycleFrames, options);

      const tag: AnimationTag = {
        id: uid(),
        name: tagName,
        from: cycleFrames[0].id,
        to: cycleFrames[cycleFrames.length - 1].id,
        direction: 'forward',
        loop: cycleName !== 'slash',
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
    cycle: options.cycle,
    directions,
    frameCount: framesAdded,
    tagsCreated,
  };
}
