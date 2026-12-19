import { execFileSync } from 'node:child_process';
import { accessSync, constants, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { delimiter, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureMannequinLayers, restorePolishCel, snapshotPolishLayer } from '../rig/animator.ts';
import { MANNEQUIN_DIRECTIONS, MANNEQUIN_LAYERS, rigGroundYForHeight } from '../rig/mannequin.ts';
import type { RigDirection } from '../rig/mannequin.ts';
import { celFor, dimensions, newLayer, uid, validateAsset } from '../studio/pixel/model.ts';
import type { PixelAsset, PixelLayer } from '../studio/pixel/model.ts';
import { renderScultaClipFrames } from './pixel-polish.ts';
import type { ScultaClipOptions, ScultaEdgeStyle } from './pixel-polish.ts';
import { isScultaLoop, MAX_SCULTA_GLB_BYTES, parseGlbScene, SCULTA_FRAME_COUNTS } from './sculta-rasterizer.ts';
import type { GlbScene, ScultaActionPreset, ScultaHeadStyle } from './sculta-rasterizer.ts';
import { CRYPT_HALBERDIER_STAMPS } from './sideview-stamps.ts';

export { MAX_SCULTA_GLB_BYTES } from './sculta-rasterizer.ts';

export type { ScultaEdgeStyle } from './pixel-polish.ts';
export type { ScultaActionPreset, ScultaHeadStyle } from './sculta-rasterizer.ts';
export type ScultaCharacterPreset = 'knight' | 'halberdier';

const toolDir = fileURLToPath(new URL('../../tools/sculta-rig/', import.meta.url));
export const DEFAULT_SCULTA_GLB_PATH = join(toolDir, 'knight-heroic.glb');
export const DEFAULT_SCULTA_SCRIPT_PATH = join(toolDir, 'knight-heroic.sculta');
export const DEFAULT_SIDEVIEW_KNIGHT_GLB_PATH = join(toolDir, 'knight-sideview.glb');
export const DEFAULT_SIDEVIEW_KNIGHT_SCRIPT_PATH = join(toolDir, 'knight-sideview.sculta');
export const DEFAULT_HALBERDIER_GLB_PATH = join(toolDir, 'crypt-halberdier.glb');
export const DEFAULT_HALBERDIER_SCRIPT_PATH = join(toolDir, 'crypt-halberdier.sculta');

interface ScultaRigOptions {
  glbPath?: string;
  scriptPath?: string;
  scultaBin?: string;
  rebuild?: boolean;
}

export interface ScultaBakeOptions extends ScultaRigOptions, Omit<ScultaClipOptions, 'width' | 'height'> {
  action: ScultaActionPreset;
  character?: ScultaCharacterPreset;
  directions?: readonly RigDirection[];
  durationMs?: number;
  replaceFrames?: boolean;
  rebuildRig?: boolean;
  clearPolish?: boolean;
}

export interface ScultaBakeResult {
  action: ScultaActionPreset;
  directions: RigDirection[];
  frameCount: number;
  totalFramesAdded: number;
  tagsCreated: string[];
  layersPopulated: string[];
  semiTransparentPixels: number;
  edgeStyle: ScultaEdgeStyle;
  headStyle: ScultaHeadStyle;
  elapsedMs: number;
}

function readableFile(path: string, mode = constants.R_OK): boolean {
  try {
    accessSync(path, mode);
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function runnableCandidate(path: string): string | undefined {
  const ext = extname(path).toLowerCase();
  if (['.cmd', '.ps1', '.bat'].includes(ext)) {
    if (!readableFile(path)) return undefined;
    // npm on Windows installs shims under prefix/node_modules or .bin/../sculta-3d.
    for (const entry of [
      join(dirname(path), 'node_modules', 'sculta-3d', 'bin', 'sculta.mjs'),
      join(dirname(path), '..', 'sculta-3d', 'bin', 'sculta.mjs'),
    ]) {
      if (readableFile(entry)) return entry;
    }
    return undefined;
  }
  const isNodeScript = ['.js', '.cjs', '.mjs'].includes(ext);
  if (process.platform === 'win32' && !isNodeScript && ext !== '.exe' && ext !== '.com') return;
  if (readableFile(path, isNodeScript ? constants.R_OK : constants.X_OK)) return path;
}

export function findScultaBinary(explicitBin?: string): string | null {
  for (const candidate of [explicitBin, process.env.SCULTA_BIN]) {
    if (!candidate?.trim()) continue;
    const found = runnableCandidate(resolve(candidate));
    if (found) return found;
  }
  const names = process.platform === 'win32' ? ['sculta.exe', 'sculta.cmd'] : ['sculta'];
  for (const dir of [resolve('node_modules', '.bin'), ...(process.env.PATH ?? '').split(delimiter).filter(Boolean)]) {
    for (const name of names) {
      const found = runnableCandidate(resolve(dir, name));
      if (found) return found;
    }
  }
  return null;
}

export function ensureScultaKnightGlb(options: ScultaRigOptions = {}): string {
  const glbPath = resolve(options.glbPath ?? DEFAULT_SCULTA_GLB_PATH);
  if (!options.rebuild && readableFile(glbPath)) return glbPath;

  const scriptPath = resolve(options.scriptPath ?? DEFAULT_SCULTA_SCRIPT_PATH);
  if (!readableFile(scriptPath)) throw new Error('Sculta rig script is missing or unreadable: ' + scriptPath);
  const sculta = findScultaBinary(options.scultaBin);
  if (!sculta) throw new Error('Sculta CLI is required to build the knight GLB. Set SCULTA_BIN or add Sculta to PATH.');

  mkdirSync(dirname(glbPath), { recursive: true });
  const workDir = mkdtempSync(join(dirname(glbPath), '.sculta-bake-'));
  try {
    const pendingGlb = join(workDir, 'knight.glb');
    const args = ['eval', '--scene', '--out', pendingGlb, scriptPath];
    const isNodeScript = /\.(?:[cm]?js)$/i.test(sculta);
    execFileSync(isNodeScript ? process.execPath : sculta, isNodeScript ? [sculta, ...args] : args,
      { timeout: 60_000, windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'] });
    loadKnightGlbScene(pendingGlb);
    renameSync(pendingGlb, glbPath);
    return glbPath;
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

export function loadKnightGlbScene(glbPath = DEFAULT_SCULTA_GLB_PATH): GlbScene {
  const info = statSync(glbPath);
  if (!info.isFile()) throw new Error('Sculta GLB path is not a file: ' + glbPath);
  if (info.size > MAX_SCULTA_GLB_BYTES) {
    throw new Error(`Sculta GLB exceeds ${MAX_SCULTA_GLB_BYTES} byte limit: ${info.size} bytes.`);
  }
  return parseGlbScene(readFileSync(glbPath));
}

const durations: Readonly<Record<ScultaActionPreset, readonly number[]>> = {
  idle: [180], walk: [95], slash: [110, 95, 75, 80, 95, 120], thrust: [110, 90, 75, 85, 95, 120],
  spin: [85], cast: [120, 110, 90, 90, 110, 120], hurt: [85, 110, 120, 145],
  attack: [95, 90, 95, 100, 90, 65, 70, 85, 95, 65, 75, 105],
  run: [85], jump: [90, 90, 110, 100], fall: [95, 90, 110], dash: [65, 65, 65, 65, 85, 100],
  death: [90, 90, 85, 85, 90, 110, 140, 180],
};

function stageAsset(asset: PixelAsset, replace: boolean): PixelAsset {
  // Per-frame data and actions belong to the frames and tags a replace throws away.
  const { points, boxes, actions, ...metadata } = asset.metadata;
  return {
    ...asset,
    layers: asset.layers.map(layer => ({ ...layer, cels: replace ? {} : { ...layer.cels } })),
    frames: replace ? [] : [...asset.frames],
    tags: replace ? [] : [...asset.tags],
    cels: replace ? {} : { ...asset.cels },
    metadata: { ...(replace ? metadata : asset.metadata), pivot: { x: 0.5, y: rigGroundYForHeight(asset.h) / asset.h } },
  };
}

function layerHasUnhydratedBlob(asset: PixelAsset, layerId: string): boolean {
  return asset.frames.some(frame => {
    const cel = celFor(asset, layerId, frame.id);
    return cel?.blob !== undefined && !cel.data;
  });
}

function resolveMannequinLayersForAppend(asset: PixelAsset): Record<string, PixelLayer> {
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
  }
  return byName;
}

function layerHasPaintedPixels(asset: PixelAsset, layerId: string): boolean {
  return asset.frames.some(frame => {
    const cel = celFor(asset, layerId, frame.id);
    return cel?.data?.some(px => (px & 255) > 0) || cel?.blob !== undefined;
  });
}

function collectPolishFrameMap(
  asset: PixelAsset,
  polishLayer: PixelLayer,
): { paintedFrameIds: Set<string>; keyToFrameId: Map<string, string> } {
  const paintedFrameIds = new Set<string>();
  const keyToFrameId = new Map<string, string>();
  const frameIndexById = new Map(asset.frames.map((frame, idx) => [frame.id, idx]));
  const taggedIndices = new Set<number>();

  for (const tag of asset.tags) {
    const from = frameIndexById.get(tag.from);
    const to = frameIndexById.get(tag.to);
    if (from === undefined || to === undefined) continue;
    const lo = Math.min(from, to);
    const hi = Math.max(from, to);
    for (let i = lo; i <= hi; i++) {
      taggedIndices.add(i);
      const frame = asset.frames[i];
      if (celFor(asset, polishLayer.id, frame.id)?.data?.some(px => (px & 255) > 0)) {
        paintedFrameIds.add(frame.id);
        keyToFrameId.set(`${tag.name}#${i - lo}`, frame.id);
      }
    }
  }

  asset.frames.forEach((frame, idx) => {
    if (taggedIndices.has(idx)) return;
    if (celFor(asset, polishLayer.id, frame.id)?.data?.some(px => (px & 255) > 0)) {
      paintedFrameIds.add(frame.id);
      keyToFrameId.set(`@${idx}`, frame.id);
    }
  });
  return { paintedFrameIds, keyToFrameId };
}

export function bakeScultaActionSync(asset: PixelAsset, options: ScultaBakeOptions): ScultaBakeResult {
  const startedAt = Date.now();
  const { action, edgeStyle = 'warrior-selout', headStyle = 'open-sallet', replaceFrames = false } = options;
  const frameCount = options.frameCount ?? SCULTA_FRAME_COUNTS[action];
  const directions = [...new Set(options.directions?.length ? options.directions : MANNEQUIN_DIRECTIONS)];
  dimensions(asset.w, asset.h);
  if (!Object.hasOwn(SCULTA_FRAME_COUNTS, action)) throw new Error('Unknown Sculta action: ' + action);
  if (!Number.isSafeInteger(frameCount) || frameCount < 1) throw new Error('Sculta frame count must be a positive integer.');
  if (directions.some(dir => !MANNEQUIN_DIRECTIONS.includes(dir))) throw new Error('Unknown Sculta bake direction.');
  if (options.durationMs !== undefined && (!Number.isInteger(options.durationMs) || options.durationMs < 1 || options.durationMs > 60_000)) {
    throw new Error('Sculta frame duration must be an integer between 1 and 60000 ms.');
  }
  const totalFramesAdded = frameCount * directions.length;
  const celCount = (replaceFrames ? 0 : Object.keys(asset.cels).length) + totalFramesAdded * MANNEQUIN_LAYERS.length;
  if (celCount * asset.w * asset.h > 32_000_000) throw new Error('Sculta bake exceeds the asset cel pixel budget.');

  let preservedPolish = new Map<string, Uint32Array>();
  let polishFrameMap = { paintedFrameIds: new Set<string>(), keyToFrameId: new Map<string, string>() };
  if (replaceFrames && !options.clearPolish) {
    const polishLayers = asset.layers.filter(l => l.type === 'image' && l.name === 'polish');
    if (polishLayers.some(l => layerHasUnhydratedBlob(asset, l.id))) {
      throw new Error(
        'Cannot run replaceFrames while "polish" cels are blob-backed and unhydrated. Hydrate cels first or pass clearPolish: true.',
      );
    }
    if (polishLayers.length > 1 && polishLayers.some(l => layerHasPaintedPixels(asset, l.id))) {
      throw new Error(
        'Cannot run replaceFrames: multiple "polish" image layers exist and contain painted pixels. Remove duplicate "polish" layers or pass clearPolish: true.',
      );
    }
    const primaryPolish = polishLayers.find(l => l.parent === undefined) ?? polishLayers[0];
    if (primaryPolish) {
      preservedPolish = snapshotPolishLayer(asset, primaryPolish, { rejectDuplicateTagsWithPolish: true });
      polishFrameMap = collectPolishFrameMap(asset, primaryPolish);
    }
  }
  const isHalberdier = options.character === 'halberdier';
  const defaultGlb = isHalberdier
    ? DEFAULT_HALBERDIER_GLB_PATH
    : options.viewProfile === 'sideview-platformer'
      ? DEFAULT_SIDEVIEW_KNIGHT_GLB_PATH
      : DEFAULT_SCULTA_GLB_PATH;
  const defaultScript = isHalberdier
    ? DEFAULT_HALBERDIER_SCRIPT_PATH
    : options.viewProfile === 'sideview-platformer'
      ? DEFAULT_SIDEVIEW_KNIGHT_SCRIPT_PATH
      : DEFAULT_SCULTA_SCRIPT_PATH;
  const stampSet = options.stampSet ?? (isHalberdier ? CRYPT_HALBERDIER_STAMPS : undefined);
  const glbPath = ensureScultaKnightGlb({
    ...options,
    glbPath: options.glbPath ?? defaultGlb,
    scriptPath: options.scriptPath ?? defaultScript,
    rebuild: options.rebuildRig ?? options.rebuild,
  });
  const scene = loadKnightGlbScene(glbPath);
  const baked = stageAsset(asset, replaceFrames);
  if (options.viewProfile === 'sideview-platformer') baked.metadata.pivot = { x: 0.5, y: 54 / asset.h };
  const existingLayerIds = new Set(baked.layers.map(l => l.id));
  const layers = replaceFrames ? ensureMannequinLayers(baked) : resolveMannequinLayersForAppend(baked);
  for (const name of MANNEQUIN_LAYERS) {
    if (name === 'polish') continue;
    if (replaceFrames || !existingLayerIds.has(layers[name].id)) {
      layers[name].visible = true;
      layers[name].opacity = 255;
    }
  }
  const tagsCreated: string[] = [];
  const layersPopulated = new Set<string>();
  const restoredFrameIds = new Set<string>();
  let semiTransparentPixels = 0;

  for (const dir of directions) {
    const tagName = action + '-' + dir;
    const firstFrame = baked.frames.length;
    const clip = renderScultaClipFrames(scene, action, dir,
      { ...options, character: isHalberdier ? 'halberdier' : 'knight', stampSet, width: asset.w, height: asset.h, frameCount, edgeStyle, headStyle });
    for (const [i, rendered] of clip.entries()) {
      const defaultDurations = durations[action];
      const duration = options.durationMs ?? rendered.sideviewMeta?.durationMs
        ?? defaultDurations[Math.round(i * (defaultDurations.length - 1) / Math.max(1, frameCount - 1))];
      const id = uid();
      baked.frames.push({ id, duration });
      if (preservedPolish.size) {
        const tagKey = `${tagName}#${i}`;
        const flatKey = `@${firstFrame + i}`;
        if (restorePolishCel(baked, layers.polish, id, tagName, i, firstFrame + i, preservedPolish)) {
          const srcFrameId = polishFrameMap.keyToFrameId.get(preservedPolish.has(tagKey) ? tagKey : flatKey);
          if (srcFrameId) restoredFrameIds.add(srcFrameId);
        }
      }
      for (const name of MANNEQUIN_LAYERS) {
        const cel = celFor(baked, layers[name].id, id, true);
        if (!cel) throw new Error('Could not create Sculta cel for ' + name);
        if (name !== 'polish') cel.data = rendered.layers[name];
        for (const color of cel.data ?? []) {
          const alpha = color & 255;
          if (name === 'polish') {
            if (alpha > 0) layersPopulated.add(name);
          } else if (alpha === 255) {
            layersPopulated.add(name);
          } else if (alpha !== 0) {
            semiTransparentPixels++;
          }
        }
      }
    }
    baked.tags.push({
      id: uid(), name: tagName, from: baked.frames[firstFrame].id, to: baked.frames.at(-1)!.id,
      direction: 'forward', loop: isScultaLoop(action),
    });
    tagsCreated.push(tagName);
  }

  if (polishFrameMap.paintedFrameIds.size > restoredFrameIds.size) {
    const unmatchedFrames = [...polishFrameMap.paintedFrameIds].filter(fid => !restoredFrameIds.has(fid));
    throw new Error(
      `Sculta replaceFrames cannot preserve all "polish" cels; unmatched frames: ${unmatchedFrames.join(', ')}. Pass clearPolish: true to discard them.`,
    );
  }
  if (semiTransparentPixels) throw new Error('Sculta bake contains ' + semiTransparentPixels + ' semi-transparent pixels.');
  validateAsset(baked);
  Object.assign(asset, baked);
  return {
    action, directions, frameCount, totalFramesAdded, tagsCreated, layersPopulated: [...layersPopulated],
    semiTransparentPixels, edgeStyle, headStyle, elapsedMs: Date.now() - startedAt,
  };
}

export async function bakeScultaActionToAsset(asset: PixelAsset, options: ScultaBakeOptions): Promise<ScultaBakeResult> {
  return bakeScultaActionSync(asset, options);
}
