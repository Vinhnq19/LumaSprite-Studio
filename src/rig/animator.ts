import {
  celFor,
  newLayer,
  uid,
  type AnimationTag,
  type PixelAsset,
  type PixelFrame,
  type PixelLayer,
} from '../studio/pixel/model.ts';
import { evaluateProceduralOverlay } from './ik.ts';
import {
  MANNEQUIN_DIRECTIONS,
  MANNEQUIN_LAYERS,
  renderMannequinLayers,
  rigGroundYForHeight,
  type HandGripPose,
  type RigDirection,
} from './mannequin.ts';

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

function slashPoseForFrame(dir: RigDirection, idx: number): Partial<RigPoseOptions> {
  const dirSign = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
  // 3-beat Warrior-V1.3 cadence: Anticipation crouch (f0-f1) -> Explosive lunge+smear (f2-f3) -> Recover (f4-f5)
  const poses: Array<{
    bobY: number;
    offsetX: number;
    spread: number;
    armDeg: number;
    wpnDeg: number;
    lagX: number;
    lagY: number;
    dust: boolean;
    smear: 'none' | 'peak' | 'follow';
  }> = [
    { bobY: 1, offsetX: -1 * dirSign, spread: 1, armDeg: -42, wpnDeg: -65, lagX: dirSign, lagY: 0, dust: false, smear: 'none' },
    { bobY: 2, offsetX: -2 * dirSign, spread: 2, armDeg: -68, wpnDeg: -95, lagX: dirSign, lagY: -1, dust: true, smear: 'none' },
    { bobY: 1, offsetX: 3 * dirSign, spread: 4, armDeg: 45, wpnDeg: 85, lagX: -dirSign, lagY: 1, dust: true, smear: 'peak' },
    { bobY: 1, offsetX: 4 * dirSign, spread: 4, armDeg: 62, wpnDeg: 112, lagX: -dirSign * 2, lagY: 1, dust: false, smear: 'follow' },
    { bobY: 0, offsetX: 2 * dirSign, spread: 2, armDeg: 34, wpnDeg: 75, lagX: -dirSign, lagY: 0, dust: false, smear: 'none' },
    { bobY: 0, offsetX: 0, spread: 0, armDeg: -10, wpnDeg: -38, lagX: 0, lagY: 0, dust: false, smear: 'none' },
  ];
  const p = poses[idx] ?? poses[0];
  return {
    bobY: p.bobY,
    bodyOffsetX: p.offsetX,
    stanceSpreadPx: p.spread,
    armSwingDeg: p.armDeg,
    weaponAngleDeg: p.wpnDeg,
    secondaryLagX: p.lagX,
    secondaryLagY: p.lagY,
    dustPuff: p.dust,
    smearPhase: p.smear,
  };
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
