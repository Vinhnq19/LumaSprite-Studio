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
  type HandGripPose,
  type RigDirection,
} from './mannequin.ts';

export interface RigPoseOptions {
  dir: RigDirection;
  handGrip?: HandGripPose;
  bobY?: number;
  stridePhase?: number;
  armSwingDeg?: number;
  weaponAngleDeg?: number;
  secondaryLagX?: number;
  secondaryLagY?: number;
  binaryShadow?: boolean;
}

export interface GenerateRigCycleOptions {
  cycle: 'idle' | 'walk' | 'all';
  directions?: RigDirection[];
  handGrip?: HandGripPose;
  replaceFrames?: boolean;
  binaryShadow?: boolean;
}

export interface GenerateRigCycleResult {
  cycle: 'idle' | 'walk' | 'all';
  directions: RigDirection[];
  frameCount: number;
  tagsCreated: string[];
}

export function ensureMannequinLayers(asset: PixelAsset): Record<string, PixelLayer> {
  const byName: Record<string, PixelLayer> = {};
  for (const layer of asset.layers) {
    if (layer.type === 'image') byName[layer.name] = layer;
  }
  for (const name of MANNEQUIN_LAYERS) {
    if (!byName[name]) {
      const layer = newLayer(name, 'image');
      asset.layers.push(layer);
      byName[name] = layer;
    }
  }
  return byName;
}

/**
 * Renders a posed 2D Modular Mannequin directly into the 8 canonical layers of `frameId`.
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
    stridePhase: pose.stridePhase,
    armSwingDeg: pose.armSwingDeg,
    weaponAngleDeg: pose.weaponAngleDeg,
    secondaryLagX: pose.secondaryLagX,
    secondaryLagY: pose.secondaryLagY,
    binaryShadow: pose.binaryShadow ?? true,
  });

  for (const layerName of MANNEQUIN_LAYERS) {
    const layer = layersByName[layerName];
    if (!layer) continue;
    const cel = celFor(asset, layer.id, frameId, true);
    if (!cel) continue;
    cel.data = rendered[layerName];
  }
}

/**
 * Generates procedural Idle (4f) and/or Walk (8f) cycles across 4 directions into a PixelAsset.
 */
export function generateRigCycle(
  asset: PixelAsset,
  options: GenerateRigCycleOptions,
): GenerateRigCycleResult {
  const directions = options.directions?.length ? options.directions : [...MANNEQUIN_DIRECTIONS];
  const cycles: Array<'idle' | 'walk'> = options.cycle === 'all' ? ['idle', 'walk'] : [options.cycle];
  const handGrip = options.handGrip ?? 'idle';
  const binaryShadow = options.binaryShadow ?? true;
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
    const count = cycleName === 'idle' ? 4 : 8;
    const duration = cycleName === 'idle' ? 180 : 105;

    for (const dir of directions) {
      const cycleFrames: PixelFrame[] = [];
      for (let i = 0; i < count; i++) {
        const frame: PixelFrame = { id: uid(), duration };
        asset.frames.push(frame);
        cycleFrames.push(frame);
        framesAdded++;

        const overlay = evaluateProceduralOverlay({ cycle: cycleName, frameIndex: i, frameCount: count });
        const phase = i / count;
        const armSwingDeg =
          cycleName === 'walk'
            ? Math.round(Math.sin(overlay.counterSwingPhase * Math.PI * 2) * 24)
            : Math.round(Math.sin(phase * Math.PI * 2) * 4);

        renderRigPoseIntoAssetFrame(asset, layersByName, frame.id, {
          dir,
          handGrip,
          bobY: overlay.bobY,
          stridePhase: cycleName === 'walk' ? phase : undefined,
          armSwingDeg,
          secondaryLagX: overlay.secondaryLagX,
          secondaryLagY: overlay.secondaryLagY,
          binaryShadow,
        });
      }

      const tagName = `${cycleName}-${dir}`;
      const tag: AnimationTag = {
        id: uid(),
        name: tagName,
        from: cycleFrames[0].id,
        to: cycleFrames[cycleFrames.length - 1].id,
        direction: 'forward',
        loop: true,
      };
      asset.tags.push(tag);
      tagsCreated.push(tagName);
    }
  }

  const pivotY = asset.h === 48 ? 44 : Math.round((58 / 64) * asset.h);
  asset.metadata = {
    ...asset.metadata,
    pivot: { x: 0.5, y: pivotY / asset.h },
  };

  return {
    cycle: options.cycle,
    directions,
    frameCount: framesAdded,
    tagsCreated,
  };
}
