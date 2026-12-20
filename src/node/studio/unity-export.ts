import { createHash } from 'node:crypto';
import { Img } from '../../studio/raster.ts';
import { celFor, composite, newAsset, newDocument, playback, validateDocument } from '../../studio/pixel/model.ts';
import type { PixelAsset, PixelDocument } from '../../studio/pixel/model.ts';
import { isUnityName, type ActorRole, type ProductionCatalog, type ProductionKind, type ProductionOrigin, type ProductionStamp,
  type ResolvedExportNames, nightPixels } from '../../studio/production.ts';
import type { ActorAction, AssetMetadata, SliceBorders } from '../../studio/types.ts';
import { actionTravel, pivotPixel } from '../../studio/actor.ts';
import {
  buildPlatformerParallaxLayers,
  buildPlatformerTileset,
  PLATFORMER_TILE_KINDS,
} from '../../studio/platformer-environment.ts';
import { generateRigCycle } from '../../rig/animator.ts';
import { buildStarterAsset } from '../../studio/pixel/starter-kits.ts';
import {
  buildBiomeAsset,
  buildStructureAsset,
  resolveBuiltInStampByStructure,
  type BuiltInStampTemplate,
} from '../../studio/terrain-biomes.ts';
import {
  buildRpgPropAsset,
  RPG_PROP_SPECS,
  splitTreeColliderAndCanopy,
  type RpgPropId,
  type RpgPropSpec,
} from '../../studio/rpg-props.ts';
import type { TileSize } from '../../studio/terrain.ts';
import {
  addMapLayer,
  createMap,
  MapStroke,
  registerTileset,
  saveMapStamp,
  setTileAttributes,
  setTileCollision,
} from '../../studio/map-commands.ts';
import type { TileAttributes, TileDrawClass } from '../../studio/tilemaps.ts';
import { readWav, soundRate } from '../../studio/sound.ts';
import { generateNormalMap, generateNormalMapFromLayers } from '../../workbench/normal-map.ts';
import { normalizeTintBaseFrames } from '../../workbench/palette-snapper.ts';
import { bakeScultaActionSync } from '../../workbench/sculta-bridge.ts';
import { atlasImage, mapPixelSize } from '../../studio/tilemap-render.ts';
import { spriteSheet } from './atlas.ts';
import { encodePng } from './png.ts';
import { mapTilesetIds, portableMap, tilesetExtraFrames, tilesetJson } from './terrain-worker.ts';
import { zipFiles } from './zip.ts';

export interface UnityFrameExport {
  index: number;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  durationMs: number;
  hitbox?: { x: number; y: number; w: number; h: number };
  events?: string[];
}

export interface UnityClipExport {
  interaction?: AssetMetadata['hitbox'];
  collision?: AssetMetadata['hitbox'] | null;
  trigger?: 'press'|'end';
  next?: string;
  name: string;
  tag?: string;
  loop: boolean;
  direction: 'forward' | 'reverse' | 'ping-pong';
  frames: UnityFrameExport[];
}

export interface UnityCharacterManifest {
  id: string;
  name: string;
  w: number;
  h: number;
  pivotPx: { x: number; y: number };
  sheet: string;
  normalMap: string;
  tintSheet?: string;
  /** Every frame of the sheet, so a frame outside all clips still becomes a sprite. Clips repeat the ones they play. */
  frames?: UnityFrameExport[];
  clips: UnityClipExport[];
  /** The sheet has a `_night.png` beside it. Only characters placed as actors do. */
  night?: true;
  /** Per-frame data, keyed by the frame's export name (`frames[].name`), never by its place in the sheet or a clip. */
  points?: { frame: string; name: string; x: number; y: number; front?: boolean; contact?: boolean }[];
  boxes?: { frame: string; kind: 'hurt' | 'hit'; x: number; y: number; w: number; h: number }[];
  /** `travelPx` is the distance of one pass of the clip; `stepPx[i]` the part covered during clip frame i when it is uneven. */
  actions?: { action: ActorAction; clip: string; travelPx: number; stepPx?: number[] }[];
}

export interface UnityPropYSortSplit {
  splitY: number;
  trunkSheet: string;
  trunkNormalMap: string;
  canopySheet: string;
  canopyNormalMap: string;
  shadowSheet: string;
}

export interface UnityPropManifest {
  id: string;
  name: string;
  w: number;
  h: number;
  pivotPx: { x: number; y: number };
  collisionRect: { x: number; y: number; w: number; h: number };
  drawClass: TileDrawClass;
  hasGlow: boolean;
  destructible: boolean;
  sheet: string;
  normalMap: string;
  ySortSplit?: UnityPropYSortSplit;
  frames?: UnityFrameExport[];
  states: UnityClipExport[];
  attributes: TileAttributes;
  /** Nine-slice borders in px: corners stay, edges and centre repeat from the left and the top. */
  slice?: SliceBorders;
  /** One frame per character, keyed by the frame's export name. */
  font?: { lineHeight: number; baseline: number; glyphs: { frame: string; char: string; advance: number }[] };
  /** Items: `id` of the prop that is its icon. */
  icon?: string;
  /** Interface in a night package: the sheet has no `_night.png` and keeps its colours. */
  unlit?: true;
}

export interface UnityStructureManifest {
  id: BuiltInStampTemplate['id'];
  name: string;
  w: number;
  h: number;
  tileSize: TileSize;
  image: string;
  normalMap: string;
  attributes: TileAttributes;
}

export interface UnitySceneInstance {
  state?: string;
  front?: boolean;
  id: string;
  kind: 'prop' | 'structure' | 'actor';
  /** Actors only. */
  role?: ActorRole;
  action?: ActorAction;
  range?: number;
  accessories?: { refId: string; point: string; state?: string }[];
  refId: string;
  x: number;
  y: number;
  /** Doors: the map behind it, the instance the player comes out at, and the item (a prop of this package) that opens it. */
  link?: { map: string; to: string; item?: string };
  destructible?: boolean;
  lightColor?: string;
  lightRadius?: number;
  lightIntensity?: number;
}

export interface PackageSourceAsset extends ProductionStamp {
  exportId: string;
  assetId: string;
  name: string;
  groupId: string;
  kind: ProductionKind;
  status: ProductionCatalog['assets'][string]['status'];
  ppu: number;
  origin: ProductionOrigin;
  /** The asset shown for this item in the bag. */
  iconId?: string;
  dependencies: (ProductionStamp & { assetId: string })[];
  publishable: boolean;
  reasons: string[];
}

export interface PackageSource { collectionId: string; collectionName: string; assets: PackageSourceAsset[] }
export interface SkippedUnityPlacement { placementId: string; assetId: string; reason: string }

/** One parallax layer of the scene; frames are full images bottom-aligned at map row `y`. */
export interface UnityBackdropManifest {
  id: string; frames: string[]; frameMs: number[]; w: number; h: number;
  factor: number; y: number; drift?: number; front?: boolean; only?: 'day' | 'night'; weather?: 'rain';
}
export interface UnityBackdropInput extends Omit<UnityBackdropManifest, 'frames' | 'frameMs' | 'w' | 'h'> {
  asset: PixelAsset; frameIds: string[];
  /** Stable export names of the frames (ledger), so inserted or reordered frames keep their files. */
  frameNames?: ReadonlyMap<string, number>;
}

export interface UnityPackageManifest {
  version: 1;
  packageFormat: 'lumasprite-unity-v1';
  ppu: number;
  tileSize: TileSize;
  spawnPx?: { x: number; y: number };
  map?: string;
  fileHashes: Record<string, string>;
  characters: UnityCharacterManifest[];
  props: UnityPropManifest[];
  structures: UnityStructureManifest[];
  instances: UnitySceneInstance[];
  packageId?: string;
  draft?: boolean;
  skippedPlacements?: SkippedUnityPlacement[];
  source?: PackageSource;
  backdrop?: UnityBackdropManifest[];
  /** Every prop sheet not marked `unlit`, tileset image and backdrop frame has a `<name>_night.png` beside it. */
  night?: true;
  time?: 'day' | 'night';
  /** Both or neither: the collection carries the project's cue table. */
  sounds?: UnitySoundManifest[];
  cues?: UnityCueManifest[];
}

export interface UnitySoundManifest { id: string; name: string; file: string; seconds: number; loop: boolean; origin: ProductionOrigin }
/** What one event shows and plays. `asset` and `effect` are IDs of this package (an effect is a prop), `sounds` are takes. See findCue() for which row wins. */
export interface UnityCueManifest { event: string; surface?: string; asset?: string; effect?: string; sounds: string[]; gain: number; pitch: number }

export interface UnityCharacterInput {
  id: string;
  asset: PixelAsset;
  exportNames?: ResolvedExportNames;
  includeTintBase?: boolean;
  /** Write a night copy of the sheet when the package has night colours. */
  night?: boolean;
  clipFrameMeta?: Record<string, Record<number, { hitbox?: AssetMetadata['hitbox']; events?: string[] }>>;
}

export interface UnityPropInput {
  id: string;
  asset: PixelAsset;
  exportNames?: ResolvedExportNames;
  spec?: UnityPropSpec;
  icon?: string;
  unlit?: boolean;
}

type UnityPropSpec = Pick<RpgPropSpec, 'pivotPx' | 'collisionRect' | 'drawClass' | 'hasGlow' | 'destructible' | 'attributes' | 'ySortSplit'>;

export interface ExportUnityPackageOptions {
  document?: PixelDocument;
  mapId?: string;
  tilesetIds?: readonly string[];
  ppu?: number;
  tileSize?: TileSize;
  spawnPx?: { x: number; y: number };
  characters?: readonly UnityCharacterInput[];
  props?: readonly UnityPropInput[];
  structures?: readonly BuiltInStampTemplate['id'][];
  instances?: readonly UnitySceneInstance[];
  extraFiles?: readonly { path: string; data: Buffer }[];
  packageId?: string;
  draft?: boolean;
  skippedPlacements?: SkippedUnityPlacement[];
  source?: PackageSource;
  backdrop?: readonly UnityBackdropInput[];
  /** Day to night colours. When set, night copies are written; a colour it lacks stops the export. */
  night?: readonly [number, number][];
  time?: 'day' | 'night';
  sounds?: readonly (Omit<UnitySoundManifest, 'file' | 'seconds'> & { wav: Buffer })[];
  cues?: readonly UnityCueManifest[];
}

export interface ExportUnityPackageResult {
  zip: Buffer;
  manifest: UnityPackageManifest;
  files: { path: string; data: Buffer }[];
}

function sha256Hex(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

function renderNormalForFrame(asset: PixelAsset, frameId: string): Img {
  const layers = asset.layers
    .filter(l => l.visible && l.type === 'image' && l.name !== 'shadow' && l.name !== 'glow')
    .map(l => celFor(asset, l.id, frameId)?.data)
    .filter((d): d is Uint32Array => Boolean(d));
  return new Img(asset.w, asset.h, generateNormalMapFromLayers(layers, asset.w, asset.h));
}

function blitSheetFromRects(
  width: number,
  height: number,
  rects: readonly { x: number; y: number; w: number; h: number }[],
  imgs: readonly Img[],
  extrudeMargin = 1,
): Img {
  const sheet = new Img(width, height);
  for (let idx = 0; idx < rects.length; idx++) {
    const { x, y, w, h } = rects[idx];
    const img = imgs[idx];
    for (let row = -extrudeMargin; row < h + extrudeMargin; row++) {
      const sy = Math.min(h - 1, Math.max(0, row));
      for (let col = -extrudeMargin; col < w + extrudeMargin; col++) {
        const sx = Math.min(w - 1, Math.max(0, col));
        sheet.data[(y + row) * width + x + col] = img.get(sx, sy);
      }
    }
  }
  return sheet;
}

function packAssetAllFrames(
  prefix: string,
  asset: PixelAsset,
  frameNumbers?: ReadonlyMap<string, number>,
): {
  sheetImg: Img;
  normalImg: Img;
  colorImgs: Img[];
  rects: { name: string; x: number; y: number; w: number; h: number; durationMs: number }[];
} {
  const colorImgs = asset.frames.map(f => composite(asset, f.id));
  const normalImgs = asset.frames.map(f => renderNormalForFrame(asset, f.id));
  const items = asset.frames.map((f, idx) => ({
    name: `${prefix}_${frameNumbers?.get(f.id) ?? idx}`,
    img: colorImgs[idx],
    ms: f.duration,
  }));
  const packed = spriteSheet(items, false);
  const rects = items.map(item => {
    const f = packed.frames[item.name].frame;
    return { name: item.name, x: f.x, y: f.y, w: f.w, h: f.h, durationMs: item.ms };
  });
  const normalImg = blitSheetFromRects(packed.sheet.w, packed.sheet.h, rects, normalImgs, 1);
  return { sheetImg: packed.sheet, normalImg, colorImgs, rects };
}

/** Unity reads these as whole pixels and turns a fraction, left by scaling an asset, into 0. Grows the box to the pixels it touches, so it never leaves the canvas. */
function wholeRect(r: { x: number; y: number; w: number; h: number }) {
  const e = 1e-6, x = Math.floor(r.x + e), y = Math.floor(r.y + e);
  return { x, y, w: Math.max(0, Math.ceil(r.x + r.w - e) - x), h: Math.max(0, Math.ceil(r.y + r.h - e) - y) };
}

function allFrames(rects: readonly { name: string; x: number; y: number; w: number; h: number; durationMs: number }[]): UnityFrameExport[] {
  return rects.map(({ name, x, y, w, h, durationMs }, index) => ({ index, name, x, y, w, h, durationMs }));
}

function buildClipsFromTags(
  asset: PixelAsset,
  rects: readonly { name: string; x: number; y: number; w: number; h: number; durationMs: number }[],
  clipFrameMeta?: Record<string, Record<number, { hitbox?: AssetMetadata['hitbox']; events?: string[] }>>,
  clipNames?: ReadonlyMap<string, string>,
): UnityClipExport[] {
  const frameIndexById = new Map(asset.frames.map((f, idx) => [f.id, idx]));
  const hasTags = asset.tags.length > 0;
  const tags = hasTags
    ? asset.tags
    : [{ id: 'default', name: 'default', from: asset.frames[0].id, to: asset.frames[asset.frames.length - 1].id, direction: 'forward' as const, loop: true }];

  return tags.map(tag => {
    const useTag = clipNames ? hasTags : tag.id !== 'default';
    const seq = playback(asset, useTag ? tag.id : undefined);
    const name = clipNames?.get(tag.id) ?? tag.name;
    const metaForClip = clipFrameMeta?.[tag.name];
    const frames: UnityFrameExport[] = seq.map((step, localIdx) => {
      const globalIdx = frameIndexById.get(step.frame.id) ?? 0;
      const r = rects[globalIdx];
      const overrideMeta = metaForClip?.[localIdx];
      const hitbox = overrideMeta?.hitbox ?? asset.metadata.hitbox;
      const assetEvents = (asset.metadata.events ?? [])
        .filter(e => e.frame === globalIdx)
        .map(e => e.name);
      const mergedEvents = [...new Set([...assetEvents, ...(overrideMeta?.events ?? [])])];
      return {
        index: localIdx,
        name: r.name,
        x: r.x,
        y: r.y,
        w: r.w,
        h: r.h,
        durationMs: step.frame.duration,
        ...(hitbox && { hitbox: wholeRect(hitbox) }),
        ...(mergedEvents.length && { events: mergedEvents }),
      };
    });
    return {
      name,
      ...(name !== tag.name && { tag: tag.name }),
      loop: tag.loop,
      direction: tag.direction,
      frames,
    };
  });
}

function assertUnityId(id: string, label: string, seen: Set<string>): void {
  if (!isUnityName(id)) {
    throw new Error(`${label} ID không hợp lệ cho gói Unity: ${id}`);
  }
  assertUniqueUnityId(id, label, seen);
}

function assertUniqueUnityId(id: string, label: string, seen: Set<string>): void {
  const normalized = id.toLowerCase();
  if (seen.has(normalized)) throw new Error(`Trùng ${label} ID trong gói Unity: ${id}`);
  seen.add(normalized);
}

function builtInPropSpec(id: string): RpgPropSpec | undefined {
  return Object.hasOwn(RPG_PROP_SPECS, id) ? RPG_PROP_SPECS[id as RpgPropId] : undefined;
}

function defaultPropSpec(asset: PixelAsset): UnityPropSpec {
  return { pivotPx: { x: Math.round(asset.w / 2), y: asset.h }, collisionRect: { x: 0, y: 0, w: 0, h: 0 },
    drawClass: 'sorted', hasGlow: false, destructible: false, attributes: {} };
}

export function collectionPropSpec(id: string, asset: PixelAsset): UnityPropSpec {
  const spec = builtInPropSpec(id);
  if (spec?.w !== asset.w || spec.h !== asset.h) return defaultPropSpec(asset);
  if (spec.ySortSplit && !spec.layers.every(name => asset.layers.some(layer => layer.name === name))) {
    return { ...spec, ySortSplit: undefined };
  }
  return spec;
}

export function unityPropPivot(asset: PixelAsset, spec: UnityPropSpec): { x: number; y: number } {
  const pivot = asset.metadata.pivot;
  return pivot ? { x: Math.round(pivot.x * asset.w), y: Math.round(pivot.y * asset.h) } : { ...spec.pivotPx };
}

function validateClipNames(asset: PixelAsset, clips: UnityClipExport[], character?: { id: string; keys: Set<string>; stableNames: boolean }): void {
  const names = new Set<string>();
  const label = `Clip của “${asset.name}”`;
  for (const clip of clips) {
    assertUnityId(clip.name, label, names);
    if (character) {
      const key = `${character.id}_${clip.name}`;
      if (character.stableNames) assertUniqueUnityId(key, label, character.keys);
      else assertUnityId(key, label, character.keys);
    }
  }
}

export function exportUnityPackage(options: ExportUnityPackageOptions): ExportUnityPackageResult {
  const includeRevision = options.packageId === undefined;
  const ppu = options.ppu ?? 32;
  const payloadFiles: { path: string; data: Buffer }[] = [];
  const seenPaths = new Set<string>(['unity-package.json']);
  const addPayload = (path: string, data: Buffer) => {
    const normalizedPath = path.toLowerCase();
    if (seenPaths.has(normalizedPath)) throw new Error(`Trùng đường dẫn trong gói Unity ZIP: ${path}`);
    seenPaths.add(normalizedPath);
    payloadFiles.push({ path, data });
  };
  const night = options.night;
  const addImage = (path: string, img: Img) => {
    addPayload(path, encodePng(img));
    if (night) addPayload(path.replace(/\.png$/, '_night.png'), encodePng(new Img(img.w, img.h, nightPixels(img.data, night, path))));
  };
  /** Frame by frame before the sheet, so a missing colour names the asset and the frame. */
  const checkNight = (asset: PixelAsset, frames: Img[]) => {
    if (night) frames.forEach((img, i) => nightPixels(img.data, night, `“${asset.name}” khung ${i + 1}`));
  };

  let tileSize: TileSize = options.tileSize ?? 16;
  const targetMap = options.document && options.mapId ? options.document.studio?.mapIndex?.[options.mapId] : undefined;
  if (options.document && options.mapId) {
    if (!targetMap) throw new Error(`Map không tồn tại khi đóng gói Unity: ${options.mapId}`);
    const mapSize = mapPixelSize(options.document, targetMap.id).tileSize;
    const mapTileSize: TileSize = mapSize === 32 ? 32 : 16;
    if (options.tileSize !== undefined && options.tileSize !== mapTileSize) {
      throw new Error(`tileSize (${options.tileSize}) không khớp tileSize của map (${mapTileSize}).`);
    }
    tileSize = mapTileSize;
  }

  const characters: UnityCharacterManifest[] = [];
  const props: UnityPropManifest[] = [];
  const structures: UnityStructureManifest[] = [];
  const seenCharIds = new Set<string>();
  const seenPropIds = new Set<string>();
  const seenClipKeys = new Set<string>();

  for (const ch of options.characters ?? []) {
    assertUnityId(ch.id, 'character', seenCharIds);
    const { sheetImg, normalImg, colorImgs, rects } = packAssetAllFrames(ch.id, ch.asset, ch.exportNames?.frames);
    const sheetPath = `characters/${ch.id}/sheet.png`;
    const normalPath = `characters/${ch.id}/sheet_n.png`;
    const nightSheet = ch.night && night;
    if (nightSheet) {
      checkNight(ch.asset, colorImgs);
      addImage(sheetPath, sheetImg);
    } else addPayload(sheetPath, encodePng(sheetImg));
    addPayload(normalPath, encodePng(normalImg));

    let tintPath: string | undefined;
    if (ch.includeTintBase !== false) {
      const tintedFrames = normalizeTintBaseFrames(colorImgs.map(i => i.data)).map(
        d => new Img(ch.asset.w, ch.asset.h, d),
      );
      const tintSheet = blitSheetFromRects(sheetImg.w, sheetImg.h, rects, tintedFrames, 1);
      tintPath = `characters/${ch.id}/sheet_tint.png`;
      addPayload(tintPath, encodePng(tintSheet));
    }

    const clips = buildClipsFromTags(ch.asset, rects, ch.clipFrameMeta, ch.exportNames?.clips);
    validateClipNames(ch.asset, clips, { id: ch.id, keys: seenClipKeys, stableNames: ch.exportNames !== undefined });

    const { points, boxes, actions } = ch.asset.metadata;
    const frameNames = new Map(ch.asset.frames.map((f, i) => [f.id, rects[i].name]));
    const named = <T extends { frameId: string }>({ frameId, ...row }: T) => ({ frame: frameNames.get(frameId)!, ...row });
    characters.push({
      id: ch.id,
      name: ch.asset.name,
      w: ch.asset.w,
      h: ch.asset.h,
      pivotPx: pivotPixel(ch.asset),
      sheet: sheetPath,
      normalMap: normalPath,
      ...(tintPath && { tintSheet: tintPath }),
      ...(ch.exportNames && { frames: allFrames(rects) }),
      clips,
      ...(nightSheet && { night: true as const }),
      ...(points && { points: points.map(named) }),
      ...(boxes && { boxes: boxes.map(named) }),
      ...(actions && { actions: actions.map(row => ({ action: row.action, clip: clips[ch.asset.tags.findIndex(t => t.id === row.tagId)].name, ...actionTravel(ch.asset, row) })) }),
    });
  }

  for (const propInput of options.props ?? []) {
    assertUnityId(propInput.id, 'prop', seenPropIds);
    const spec = propInput.spec ?? (includeRevision
      ? builtInPropSpec(propInput.id) ?? defaultPropSpec(propInput.asset)
      : collectionPropSpec(propInput.id, propInput.asset));
    // The asset may have been edited since it was built, so it decides everything it stores. The spec only fills gaps.
    const { name, w, h, metadata: { hitbox, slice, font } } = propInput.asset, unlit = night && propInput.unlit;
    if (spec.ySortSplit && (spec.ySortSplit.splitY <= 0 || spec.ySortSplit.splitY >= h)) {
      throw new Error(`Prop "${propInput.id}" has ySortSplit.splitY ${spec.ySortSplit.splitY}, outside the interior of its ${h}px canvas.`);
    }
    const { sheetImg, normalImg, colorImgs, rects } = packAssetAllFrames(propInput.id, propInput.asset, propInput.exportNames?.frames);
    const sheetPath = `props/${propInput.id}/sheet.png`;
    const normalPath = `props/${propInput.id}/sheet_n.png`;
    if (unlit) addPayload(sheetPath, encodePng(sheetImg));
    else {
      checkNight(propInput.asset, colorImgs);
      addImage(sheetPath, sheetImg);
    }
    addPayload(normalPath, encodePng(normalImg));

    let ySortSplit: UnityPropYSortSplit | undefined;
    if (spec.ySortSplit) {
      const splits = propInput.asset.frames.map((_, fi) => splitTreeColliderAndCanopy(propInput.asset, fi));
      const trunkImgs = splits.map(s => new Img(s.w, s.h, s.trunkCollider));
      const trunkNormals = splits.map(s => new Img(s.w, s.h, generateNormalMap(s.trunkCollider, s.w, s.h)));
      const canopyImgs = splits.map(s => new Img(s.w, s.h, s.canopyYSort));
      const canopyNormals = splits.map(s => new Img(s.w, s.h, generateNormalMap(s.canopyYSort, s.w, s.h)));
      const shadowImgs = splits.map(s => new Img(s.w, s.h, s.shadow));

      const base = `props/${propInput.id}`;
      ySortSplit = {
        splitY: spec.ySortSplit.splitY,
        trunkSheet: `${base}/trunk.png`,
        trunkNormalMap: `${base}/trunk_n.png`,
        canopySheet: `${base}/canopy.png`,
        canopyNormalMap: `${base}/canopy_n.png`,
        shadowSheet: `${base}/shadow.png`,
      };
      addPayload(ySortSplit.trunkSheet, encodePng(blitSheetFromRects(sheetImg.w, sheetImg.h, rects, trunkImgs, 1)));
      addPayload(ySortSplit.trunkNormalMap, encodePng(blitSheetFromRects(sheetImg.w, sheetImg.h, rects, trunkNormals, 1)));
      addPayload(ySortSplit.canopySheet, encodePng(blitSheetFromRects(sheetImg.w, sheetImg.h, rects, canopyImgs, 1)));
      addPayload(ySortSplit.canopyNormalMap, encodePng(blitSheetFromRects(sheetImg.w, sheetImg.h, rects, canopyNormals, 1)));
      addPayload(ySortSplit.shadowSheet, encodePng(blitSheetFromRects(sheetImg.w, sheetImg.h, rects, shadowImgs, 1)));
    }

    const states = buildClipsFromTags(propInput.asset, rects, undefined, propInput.exportNames?.clips);
    for(const rule of propInput.asset.metadata.states ?? []){
      const index = propInput.asset.tags.findIndex(t=>t.id===rule.tagId);
      const next = rule.next && states[propInput.asset.tags.findIndex(t=>t.id===rule.next)]?.name;
      if(index < 0 || (rule.next && !next)) throw Error('Tag trạng thái đạo cụ không còn tồn tại.');
      const {interaction,collision,trigger}=rule;
      Object.assign(states[index],{interaction,collision,trigger,next});
    }
    validateClipNames(propInput.asset, states);
    props.push({
      id: propInput.id,
      name,
      w,
      h,
      pivotPx: unityPropPivot(propInput.asset, spec),
      collisionRect: wholeRect(hitbox ?? spec.collisionRect),
      drawClass: spec.drawClass,
      hasGlow: spec.hasGlow,
      destructible: spec.destructible,
      sheet: sheetPath,
      normalMap: normalPath,
      ...(ySortSplit && { ySortSplit }),
      ...(propInput.exportNames && { frames: allFrames(rects) }),
      states,
      attributes: { ...spec.attributes },
      ...(slice && { slice: { ...slice } }),
      ...(font && { font: { lineHeight: font.lineHeight, baseline: font.baseline, glyphs: font.glyphs.map(({ frameId, char, advance }) =>
        ({ frame: rects[propInput.asset.frames.findIndex(f => f.id === frameId)].name, char, advance })) } }),
      ...(propInput.icon && { icon: propInput.icon }),
      ...(unlit && { unlit: true as const }),
    });
  }

  const structureIds = new Set<BuiltInStampTemplate['id']>(options.structures ?? []);
  for (const stamp of targetMap?.stamps ?? []) {
    const key = stamp.attributes?.structure;
    const tpl = typeof key === 'string' ? resolveBuiltInStampByStructure(key) : undefined;
    if (tpl) structureIds.add(tpl.id);
  }
  for (const structId of structureIds) {
    const { asset, template } = buildStructureAsset(structId, tileSize);
    const img = composite(asset, asset.frames[0].id);
    const normalImg = renderNormalForFrame(asset, asset.frames[0].id);
    const imagePath = `structures/${template.id}.png`;
    const normalPath = `structures/${template.id}_n.png`;
    addPayload(imagePath, encodePng(img));
    addPayload(normalPath, encodePng(normalImg));
    structures.push({
      id: template.id,
      name: template.name,
      w: template.w,
      h: template.h,
      tileSize,
      image: imagePath,
      normalMap: normalPath,
      attributes: { ...template.attributes },
    });
  }

  let mapPath: string | undefined;
  const doc = options.document;
  if (doc && targetMap) {
    mapPath = 'map.json';
    addPayload(mapPath, Buffer.from(JSON.stringify(portableMap(doc, targetMap.id, includeRevision), null, 2)));
  }
  const tsIds = targetMap ? mapTilesetIds(targetMap) : new Set<string>();
  for (const id of options.tilesetIds ?? []) tsIds.add(id);
  if (tsIds.size && !doc) throw Error('Cần tài liệu để xuất tileset Unity.');
  if (doc) {
    for (const tsId of tsIds) {
      const set = doc.studio?.tilesets?.[tsId];
      if (!set) throw Error(`Tileset “${tsId}” không tồn tại.`);
      addImage(`tilesets/${tsId}/image.png`, atlasImage(doc, set));
      addPayload(`tilesets/${tsId}/tileset.json`, Buffer.from(JSON.stringify(tilesetJson(doc, set, 'image.png', 'frames', includeRevision), null, 2)));
      let frames: string[] = [];
      if (!includeRevision || options.tilesetIds?.includes(tsId)) frames = tilesetExtraFrames(doc, set);
      else if (set.frameDurationMs !== undefined) {
        frames = doc.assets.find(a => a.id === set.assetId)?.frames.map(f => f.id).filter(id => id !== set.frameId) ?? [];
      }
      for (const id of frames) {
        addImage(`tilesets/${tsId}/frames/${id}.png`, atlasImage(doc, set, id));
      }
    }
  }
  const backdropFiles = new Set<string>();
  const backdrop = (options.backdrop ?? []).map(({ asset, frameIds, frameNames, ...layer }): UnityBackdropManifest => {
    const frames = frameIds.map(frameId => {
      const name = String(frameNames?.get(frameId) ?? asset.frames.findIndex(f => f.id === frameId));
      const path = `backdrop/${layer.id}/${name}.png`;
      // Two layers of one asset (or a tag that repeats a frame) share the file.
      if (!backdropFiles.has(path)) { backdropFiles.add(path); addImage(path, composite(asset, frameId)); }
      return path;
    });
    return { ...layer, frames, frameMs: frameIds.map(id => Math.max(1, asset.frames.find(f => f.id === id)!.duration)), w: asset.w, h: asset.h };
  });

  for (const extra of options.extraFiles ?? []) {
    addPayload(extra.path, extra.data);
  }

  const soundIds = new Set<string>();
  const sounds = options.sounds?.map(({ wav, ...row }): UnitySoundManifest => {
    assertUnityId(row.id, 'sound', soundIds);
    const file = `sounds/${row.id}.wav`;
    addPayload(file, wav);
    return { ...row, file, seconds: readWav(wav).length / soundRate };
  });
  for (const cue of options.cues ?? []) {
    const lost = cue.sounds.find(id => !soundIds.has(id.toLowerCase()));
    if (lost !== undefined) throw Error(`Bảng nối gọi tiếng “${lost}” không có trong gói Unity.`);
    if (cue.effect !== undefined && !seenPropIds.has(cue.effect.toLowerCase())) throw Error(`Bảng nối gọi hiệu ứng “${cue.effect}” không có trong gói Unity.`);
  }

  const fileHashes: Record<string, string> = {};
  for (const file of payloadFiles) {
    fileHashes[file.path] = sha256Hex(file.data);
  }

  const manifest: UnityPackageManifest = {
    version: 1,
    packageFormat: 'lumasprite-unity-v1',
    ppu,
    tileSize,
    ...(options.spawnPx && { spawnPx: options.spawnPx }),
    ...(mapPath && { map: mapPath }),
    fileHashes,
    characters,
    props,
    structures,
    instances: [...(options.instances ?? [])],
    ...(options.packageId !== undefined && { packageId: options.packageId }),
    ...(options.draft !== undefined && { draft: options.draft }),
    ...(options.skippedPlacements !== undefined && { skippedPlacements: options.skippedPlacements }),
    ...(options.source !== undefined && { source: options.source }),
    ...(backdrop.length ? { backdrop } : {}),
    ...(night && { night: true as const }),
    ...(options.time && { time: options.time }),
    ...(sounds && { sounds }),
    ...(options.cues && { cues: [...options.cues] }),
  };

  const allFiles = [...payloadFiles, { path: 'unity-package.json', data: Buffer.from(JSON.stringify(manifest, null, 2)) }];
  return { zip: zipFiles(allFiles), manifest, files: allFiles };
}

export function buildKnightCourtyardSlicePackage(options: {
  tileSize?: TileSize;
  includeTintBase?: boolean;
  knightEngine?: 'sculta' | '2d';
} = {}): ExportUnityPackageResult {
  const tileSize: TileSize = options.tileSize ?? 16;
  const doc = newDocument('Knight Courtyard Slice', tileSize * 8, tileSize * 6);

  // 1. Character: Knight 64x64 across 4 directions (Idle, Walk 8f, Slash 6f with directional cleave hitboxes)
  const knight = buildStarterAsset('mannequin-64-4dir');
  knight.name = 'Knight';
  if (options.knightEngine === '2d') {
    generateRigCycle(knight, { cycle: 'all', directions: ['down', 'up', 'right', 'left'], replaceFrames: true });
  } else {
    const dirs = ['down', 'up', 'right', 'left'] as const;
    bakeScultaActionSync(knight, { action: 'idle', directions: dirs, replaceFrames: true });
    bakeScultaActionSync(knight, { action: 'walk', directions: dirs, replaceFrames: false });
    bakeScultaActionSync(knight, { action: 'slash', directions: dirs, replaceFrames: false });
  }
  doc.assets.push(knight);

  const slashMetaByDir: Record<string, AssetMetadata['hitbox']> = {
    'slash-down': { x: 14, y: 34, w: 36, h: 28 },
    'slash-up': { x: 14, y: 8, w: 36, h: 30 },
    'slash-right': { x: 28, y: 24, w: 34, h: 30 },
    'slash-left': { x: 2, y: 24, w: 34, h: 30 },
  };
  const clipFrameMeta: UnityCharacterInput['clipFrameMeta'] = {};
  for (const [clipName, hitbox] of Object.entries(slashMetaByDir)) {
    clipFrameMeta[clipName] = {
      0: { events: ['windup'] },
      2: { hitbox, events: ['hit_start'] },
      3: { hitbox },
      4: { events: ['hit_end'] },
      5: { events: ['recover'] },
    };
  }

  // 2. Props: tree (split collider + canopy), barrel, crate, brazier, wall-torch, banner
  const propIds: RpgPropId[] = ['round-tree', 'wooden-barrel', 'wooden-crate', 'brazier', 'wall-torch', 'knight-banner'];
  const props: UnityPropInput[] = propIds.map(id => {
    const asset = buildRpgPropAsset(id);
    doc.assets.push(asset);
    return { id, asset, spec: RPG_PROP_SPECS[id] };
  });

  // 3. Biomes & Tilesets (20x14 courtyard map)
  const mapW = 20, mapH = 14;
  const grassGen = buildBiomeAsset('grass-overhang', { tileSize, seed: 11 });
  const stoneGen = buildBiomeAsset('dungeon-stone', { tileSize, seed: 22 });
  const waterGen = buildBiomeAsset('water-foam', { tileSize, seed: 33 });
  const wallGen = buildBiomeAsset('cliff-plateau', { tileSize, seed: 44 });
  doc.assets.push(grassGen.asset, stoneGen.asset, waterGen.asset, wallGen.asset);

  const tsGrass = registerTileset(doc, grassGen.asset.id, grassGen.asset.frames[0].id, tileSize, 'Grass', 'grass', {
    group: grassGen.generated.group,
    lapPx: grassGen.generated.lapPx,
  });
  const tsStone = registerTileset(doc, stoneGen.asset.id, stoneGen.asset.frames[0].id, tileSize, 'Stone', 'stone', {
    group: stoneGen.generated.group,
    lapPx: stoneGen.generated.lapPx,
  });
  const tsWater = registerTileset(doc, waterGen.asset.id, waterGen.asset.frames[0].id, tileSize, 'Water', 'water', {
    group: waterGen.generated.group,
    frameDurationMs: waterGen.generated.frameDurationMs,
  });
  const tsWalls = registerTileset(doc, wallGen.asset.id, wallGen.asset.frames[0].id, tileSize, 'Cliff Walls', 'walls', {
    group: wallGen.generated.group,
  });

  // Tile Attributes across all 47 canonical Blob47 slots for interior & edge tiles
  for (let tileId = 1; tileId <= 47; tileId++) {
    setTileAttributes(doc, tsGrass, tileId, { surface: 'grass', footstep: 'soft' });
    setTileAttributes(doc, tsStone, tileId, { surface: 'stone', footstep: 'crisp' });
    setTileAttributes(doc, tsWalls, tileId, { surface: 'cliff', climbable: false });
    setTileAttributes(doc, tsWater, tileId, { surface: 'water', hazard: true });
  }

  const mapId = createMap(doc, tsGrass, 'Knight Courtyard', mapW, mapH, 'courtyard');
  const grassLayerId = doc.studio!.mapIndex![mapId].layers[0].id;
  // Ensure base grass layer is walkable floor
  doc.studio!.mapIndex![mapId].layers[0].collision = false;
  doc.studio!.mapIndex![mapId].layers[0].drawClass = 'floor';

  const waterLayerId = addMapLayer(doc, mapId, tsWater, 'Moat', { mode: 'autotile', collision: true, drawClass: 'floor' });
  const floorLayerId = addMapLayer(doc, mapId, tsStone, 'Courtyard Stone', { mode: 'autotile', collision: false, drawClass: 'floor' });
  const wallLayerId = addMapLayer(doc, mapId, tsWalls, 'Cliff Perimeter', { mode: 'autotile', collision: true, drawClass: 'sorted' });

  const paintRect = (layerId: string, x0: number, y0: number, x1: number, y1: number) => {
    const stroke = new MapStroke(doc, mapId, layerId);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) stroke.set(x, y, 1, true);
    }
    stroke.commit();
  };

  paintRect(grassLayerId, 1, 1, mapW - 2, mapH - 2);
  // Animated water moat across rows 3..4, bridged cleanly at cols 9..11
  paintRect(waterLayerId, 1, 3, 8, 4);
  paintRect(waterLayerId, 12, 3, mapW - 2, 4);
  paintRect(floorLayerId, 3, 6, mapW - 4, mapH - 3);
  paintRect(floorLayerId, 9, 2, 11, 5);

  const wallStroke = new MapStroke(doc, mapId, wallLayerId);
  for (let x = 0; x < mapW; x++) {
    if (x < 9 || x > 11) wallStroke.set(x, 0, 1, true);
    wallStroke.set(x, mapH - 1, 1, true);
  }
  for (let y = 0; y < mapH; y++) {
    wallStroke.set(0, y, 1, true);
    wallStroke.set(mapW - 1, y, 1, true);
  }
  wallStroke.commit();

  // Save & record structure stamps so map.zip / unity package includes real structure sprites
  const { template: bridgeTpl } = buildStructureAsset('stone-bridge', tileSize);
  const { template: gateTpl } = buildStructureAsset('courtyard-gate', tileSize);
  saveMapStamp(doc, mapId, {
    id: 'courtyard_bridge',
    name: bridgeTpl.name,
    tilesetId: tsStone,
    w: bridgeTpl.w,
    h: bridgeTpl.h,
    tiles: bridgeTpl.tiles,
    attributes: bridgeTpl.attributes,
  });
  saveMapStamp(doc, mapId, {
    id: 'courtyard_north_gate',
    name: gateTpl.name,
    tilesetId: tsStone,
    w: gateTpl.w,
    h: gateTpl.h,
    tiles: gateTpl.tiles,
    attributes: gateTpl.attributes,
  });

  validateDocument(doc);

  const scale = tileSize / 16;
  const px = (v: number) => Math.round(v * scale);
  const instances: UnitySceneInstance[] = [
    { id: 'bridge_main', kind: 'structure', refId: 'stone-bridge', x: px(168), y: px(80) },
    { id: 'gate_north', kind: 'structure', refId: 'courtyard-gate', x: px(168), y: px(32) },
    { id: 'tree_west', kind: 'prop', refId: 'round-tree', x: px(96), y: px(160) },
    { id: 'barrel_east', kind: 'prop', refId: 'wooden-barrel', x: px(192), y: px(136), destructible: true },
    { id: 'crate_west', kind: 'prop', refId: 'wooden-crate', x: px(128), y: px(136), destructible: true },
    {
      id: 'brazier_left',
      kind: 'prop',
      refId: 'brazier',
      x: px(128),
      y: px(96),
      lightColor: '#ffaa44',
      lightRadius: 3.5,
      lightIntensity: 1.4,
    },
    {
      id: 'brazier_right',
      kind: 'prop',
      refId: 'brazier',
      x: px(192),
      y: px(96),
      lightColor: '#ffaa44',
      lightRadius: 3.5,
      lightIntensity: 1.4,
    },
    {
      id: 'torch_west',
      kind: 'prop',
      refId: 'wall-torch',
      x: px(136),
      y: px(24),
      lightColor: '#ffbb55',
      lightRadius: 2.8,
      lightIntensity: 1.2,
    },
    {
      id: 'torch_east',
      kind: 'prop',
      refId: 'wall-torch',
      x: px(184),
      y: px(24),
      lightColor: '#ffbb55',
      lightRadius: 2.8,
      lightIntensity: 1.2,
    },
    { id: 'banner_west', kind: 'prop', refId: 'knight-banner', x: px(108), y: px(24) },
    { id: 'banner_east', kind: 'prop', refId: 'knight-banner', x: px(212), y: px(24) },
  ];

  return exportUnityPackage({
    document: doc,
    mapId,
    ppu: 32,
    tileSize,
    spawnPx: { x: px(160), y: px(136) },
    characters: [{ id: 'knight', asset: knight, includeTintBase: options.includeTintBase ?? true, clipFrameMeta }],
    props,
    structures: ['stone-bridge', 'courtyard-gate'],
    instances,
  });
}

export function buildPlatformerVerticalSlicePackage(options: {
  includeTintBase?: boolean;
} = {}): ExportUnityPackageResult {
  const tileSize: TileSize = 16;
  const ppu = 16;
  const mapW = 24;
  const mapH = 12;
  const doc = newDocument('Platformer Vertical Slice', tileSize * 8, tileSize * 6);

  // 1. Hero: Chibi Sallet Knight (8 gameplay side-view clips facing right; flipped via flipX at runtime)
  const hero = buildStarterAsset('mannequin-64-4dir');
  hero.name = 'Sallet Knight';
  const heroActions = ['idle', 'run', 'attack', 'jump', 'fall', 'dash', 'hurt', 'death'] as const;
  for (const [idx, action] of heroActions.entries()) {
    bakeScultaActionSync(hero, {
      action,
      directions: ['right'],
      viewProfile: 'sideview-platformer',
      character: 'knight',
      headStyle: 'open-sallet',
      replaceFrames: idx === 0,
    });
  }
  doc.assets.push(hero);

  // 2. Enemy: Crypt Halberdier (5 gameplay side-view clips facing right; flipped via flipX at runtime)
  const enemy = buildStarterAsset('mannequin-64-4dir');
  enemy.name = 'Crypt Halberdier';
  const enemyActions = ['idle', 'run', 'attack', 'hurt', 'death'] as const;
  for (const [idx, action] of enemyActions.entries()) {
    bakeScultaActionSync(enemy, {
      action,
      directions: ['right'],
      viewProfile: 'sideview-platformer',
      character: 'halberdier',
      headStyle: 'open-sallet',
      replaceFrames: idx === 0,
    });
  }
  doc.assets.push(enemy);

  const heroClipMeta: UnityCharacterInput['clipFrameMeta'] = {
    'attack-right': {
      0: { events: ['windup'] },
      5: { hitbox: { x: 30, y: 20, w: 30, h: 32 }, events: ['attack_hit'] },
      6: { hitbox: { x: 30, y: 20, w: 30, h: 32 } },
      9: { hitbox: { x: 32, y: 20, w: 30, h: 32 }, events: ['attack_hit'] },
      10: { hitbox: { x: 32, y: 20, w: 30, h: 32 } },
      11: { events: ['recover'] },
    },
  };
  const enemyClipMeta: UnityCharacterInput['clipFrameMeta'] = {
    'attack-right': {
      0: { events: ['windup'] },
      5: { hitbox: { x: 28, y: 18, w: 34, h: 34 }, events: ['attack_hit'] },
      6: { hitbox: { x: 28, y: 18, w: 34, h: 34 } },
      9: { hitbox: { x: 30, y: 18, w: 34, h: 34 }, events: ['attack_hit'] },
      10: { hitbox: { x: 30, y: 18, w: 34, h: 34 } },
      11: { events: ['recover'] },
    },
  };

  // 3. Tileset & 24x12 Side-view Arena (Ground row 9..11, One-Way Oak Ledge row 6, Flanking Ruins Pillars)
  const { tiles } = buildPlatformerTileset();
  const atlasAsset = newAsset('Platformer Tiles', tileSize * 8, tileSize * 6);
  doc.assets.push(atlasAsset);
  const atlasCel = celFor(atlasAsset, atlasAsset.layers[0].id, atlasAsset.frames[0].id, true)!;
  const atlasImg = new Img(tileSize * 8, tileSize * 6);
  const tileIdByKind: Record<typeof PLATFORMER_TILE_KINDS[number], number> = {} as Record<typeof PLATFORMER_TILE_KINDS[number], number>;
  for (const [slot, kind] of PLATFORMER_TILE_KINDS.entries()) {
    const id = slot + 1;
    tileIdByKind[kind] = id;
    const dx = slot % 8 * tileSize;
    const dy = Math.floor(slot / 8) * tileSize;
    const tile = tiles[kind];
    for (let y = 0; y < tileSize; y++) {
      for (let x = 0; x < tileSize; x++) atlasImg.set(dx + x, dy + y, tile.get(x, y));
    }
  }
  atlasCel.data = atlasImg.data;

  const tsPlatformer = registerTileset(doc, atlasAsset.id, atlasAsset.frames[0].id, tileSize, 'Platformer Stone', 'platformer_tiles');
  for (const kind of PLATFORMER_TILE_KINDS) {
    const tid = tileIdByKind[kind];
    if (kind.startsWith('platform_')) {
      setTileCollision(doc, tsPlatformer, tid, 'one-way');
      setTileAttributes(doc, tsPlatformer, tid, { surface: 'wood', oneway: true });
    } else if (kind.startsWith('pillar_')) {
      setTileCollision(doc, tsPlatformer, tid, 'empty');
      setTileAttributes(doc, tsPlatformer, tid, { surface: 'stone', prop: true });
    } else {
      setTileCollision(doc, tsPlatformer, tid, 'solid');
      setTileAttributes(doc, tsPlatformer, tid, { surface: 'stone', footstep: 'crisp' });
    }
  }

  const mapId = createMap(doc, tsPlatformer, 'Platformer Crypt Bridge', mapW, mapH, 'platformer');
  const groundLayer = doc.studio!.mapIndex![mapId].layers[0];
  groundLayer.name = 'Ground';
  groundLayer.mode = 'regular';
  groundLayer.collision = true;
  groundLayer.drawClass = 'floor';

  const pillarsLayerId = addMapLayer(doc, mapId, tsPlatformer, 'Pillars', { mode: 'regular', collision: false, drawClass: 'floor' });
  const ledgesLayerId = addMapLayer(doc, mapId, tsPlatformer, 'OneWay Ledges', { mode: 'regular', collision: true, drawClass: 'sorted' });

  const gStroke = new MapStroke(doc, mapId, groundLayer.id);
  const topVariants = [tileIdByKind.ground_top_m0, tileIdByKind.ground_top_m1, tileIdByKind.ground_top_m2];
  const fillVariants = [tileIdByKind.stone_fill_0, tileIdByKind.stone_fill_1, tileIdByKind.stone_fill_2];
  for (let x = 0; x < mapW; x++) {
    const topId = x === 0 ? tileIdByKind.ground_top_l : x === mapW - 1 ? tileIdByKind.ground_top_r : topVariants[x % 3];
    gStroke.set(x, 9, topId, false);
    gStroke.set(x, 10, fillVariants[x % 3], false);
    gStroke.set(x, 11, fillVariants[(x + 1) % 3], false);
  }
  gStroke.commit();

  const pStroke = new MapStroke(doc, mapId, pillarsLayerId);
  for (const px of [2, mapW - 3]) {
    pStroke.set(px, 6, tileIdByKind.pillar_top, false);
    pStroke.set(px, 7, tileIdByKind.pillar_mid, false);
    pStroke.set(px, 8, tileIdByKind.pillar_base, false);
  }
  pStroke.commit();

  const lStroke = new MapStroke(doc, mapId, ledgesLayerId);
  lStroke.set(9, 6, tileIdByKind.platform_l, false);
  lStroke.set(10, 6, tileIdByKind.platform_m, false);
  lStroke.set(11, 6, tileIdByKind.platform_m, false);
  lStroke.set(12, 6, tileIdByKind.platform_m, false);
  lStroke.set(13, 6, tileIdByKind.platform_r, false);
  lStroke.commit();

  validateDocument(doc);

  // 4. 3-Layer Seamless Parallax + Sky Backdrop (320x180 RGBA PNGs)
  const parallax = buildPlatformerParallaxLayers(320, 180);
  const extraFiles = [
    { path: 'tilesets/platformer_parallax/sky.png', data: encodePng(parallax.sky) },
    { path: 'tilesets/platformer_parallax/far.png', data: encodePng(parallax.far) },
    { path: 'tilesets/platformer_parallax/mid.png', data: encodePng(parallax.mid) },
    { path: 'tilesets/platformer_parallax/near.png', data: encodePng(parallax.near) },
  ];

  return exportUnityPackage({
    document: doc,
    mapId,
    ppu,
    tileSize,
    spawnPx: { x: 88, y: 144 },
    characters: [
      { id: 'sallet_knight', asset: hero, includeTintBase: options.includeTintBase ?? false, clipFrameMeta: heroClipMeta },
      { id: 'crypt_halberdier', asset: enemy, includeTintBase: options.includeTintBase ?? false, clipFrameMeta: enemyClipMeta },
    ],
    extraFiles,
  });
}
