import { createHash } from 'node:crypto';
import { Img } from '../../studio/raster.ts';
import { encodePng } from './png.ts';
import { getAssetLibraryInfo } from '../../studio/asset-library.ts';
import { getMap } from '../../studio/map-commands.ts';
import { canonicalJson } from '../../studio/native-scene.ts';
import { composite, playback, wireStringify, type PixelAsset, type PixelDocument } from '../../studio/pixel/model.ts';
import { defaultPpu, productionKind, productionLimits, productionProfile, publishable, resolveCollectionExportId, resolveExportIds, resolveExportNames,
  sameStamp, sceneSourceIssues, type ExportInput, type ExportLedger, type ExportRecord, type ProductionCatalog,
  type ProductionScene, type ProductionStamp, type ResolvedExportNames, type StyleProfile, exportClipClaims, sceneAssetRefs, sceneKeyItems, withIcons, collectionCues } from '../../studio/production.ts';
import { soundLimits } from '../../studio/sound.ts';
import { renderSceneFrame, sceneFrameIndices, type ScenePreview } from '../../studio/scene-preview.ts';
import { pivotPixel, shownTag, startAction } from '../../studio/actor.ts';
import { mapPixelSize, mapTileAnimation, renderMapCells } from '../../studio/tilemap-render.ts';
import { PixelStore } from './pixel-store.ts';
import { exportPixel } from './pixel-render.ts';
import { mapTilesetIds, terrainRequest } from './terrain-worker.ts';
import { collectionPropSpec, exportUnityPackage, unityPropPivot, type PackageSource,
  type SkippedUnityPlacement, type UnityBackdropInput, type UnityCharacterInput, type UnityPropInput, type UnitySceneInstance } from './unity-export.ts';
import { emptyExportLedger, readExportLedger } from './export-ledger.ts';
import { zipFiles } from './zip.ts';
import { StudioError } from './store.ts';
import type { ExportResult } from './render-result.ts';

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const bytes = (value: unknown) => Buffer.from(JSON.stringify(value, null, 2));

type ProjectPackageRequest = ({ operation: 'package' } | { operation: 'unity-package' }) &
  { collectionId: string; sceneId?: string; draft?: boolean };

export type ProductionRequest = { mode: 'production'; root: string; projectId: string; revision: number; rejectExternalEdits?: boolean } & (
  { operation: 'thumbnail'; assetId: string; sha256: string }
  | { operation: 'inspect'; assetId: string; collectionId?: string }
  | { operation: 'scene'; sceneId: string }
  | ProjectPackageRequest
);

function findAsset(doc: PixelDocument, id: string): PixelAsset {
  const asset = doc.assets.find(a => a.id === id);
  if (!asset) throw new StudioError('Asset không tồn tại.', 404);
  return asset;
}

function assetSha(asset: PixelAsset): string {
  // Work from the saved manifest. Loading a cel into memory leaves its content ID intact.
  return hash([asset.w, asset.h, asset.frames, asset.tags, asset.metadata, asset.palette, asset.layers.map(layer => [
    layer.id, layer.parent, layer.type, layer.visible, layer.opacity,
    Object.entries(layer.cels).sort(([a], [b]) => a.localeCompare(b)).map(([frame, id]) => [frame, asset.cels[id].blob]),
  ])]);
}

function versionOf(doc: PixelDocument, asset: PixelAsset): ProductionStamp {
  return { version: getAssetLibraryInfo(doc, asset.id).version, sha256: assetSha(asset) };
}

function mapSha(doc: PixelDocument, id: string, stamps?: Map<string, ProductionStamp>): string {
  const map = getMap(doc, id);
  const sets = [...new Set(map.layers.map(layer => layer.tilesetId))].map(setId => doc.studio!.tilesets![setId]);
  return hash([map, sets.map(set => [set, stamps?.get(set.assetId)?.sha256 ?? assetSha(findAsset(doc, set.assetId))]),
    map.layers.flatMap(layer => Object.keys(layer.chunks).sort().map(key => doc.studio?.resources?.[layer.chunks[key]]?.blob))]);
}

export function productionCatalog(doc: PixelDocument): ProductionCatalog {
  const settings = doc.studio?.production;
  const approvals = new Map(settings?.assets.map(entry => [entry.assetId, entry.approved]));
  const stamps = new Map(doc.assets.map(asset => [asset.id, versionOf(doc, asset)]));
  const placements = new Set(settings?.scenes.flatMap(scene => [...sceneAssetRefs(scene).map(ref => ref.assetId), ...sceneKeyItems(scene)]));
  return {
    revision: doc.revision,
    assets: Object.fromEntries(doc.assets.map(asset => {
      const approval = approvals.get(asset.id), stamp = stamps.get(asset.id)!;
      return [asset.id, { stamp, status: sameStamp(approval, stamp) ? 'approved' : approval ? 'stale' : 'draft', used: placements.has(asset.id) }];
    })),
    maps: Object.fromEntries(Object.keys(doc.studio?.mapIndex ?? {}).map(id => [id, mapSha(doc, id, stamps)])),
  };
}

function requireApproved(doc: PixelDocument, asset: PixelAsset, expected?: ProductionStamp): ProductionStamp {
  const current = versionOf(doc, asset), approved = doc.studio?.production?.assets.find(e => e.assetId === asset.id)?.approved;
  if (!sameStamp(current, approved) || (expected && !sameStamp(current, expected))) {
    throw new StudioError(`Nội dung “${asset.name}” đã đổi hoặc chưa được duyệt. Duyệt và chọn lại phiên bản.`, 409);
  }
  return current;
}

function findScene(doc: PixelDocument, id: string): ProductionScene {
  const scene = doc.studio?.production?.scenes.find(s => s.id === id);
  if (!scene) throw new StudioError('Cảnh không tồn tại.', 404);
  return scene;
}

function hydrateMap(store: PixelStore, doc: PixelDocument, mapId: string): void {
  for (const layer of getMap(doc, mapId).layers) {
    for (const ref of Object.values(layer.chunks)) doc.studio!.resources![ref] = store.resource(doc.id, ref);
  }
}

function scenePreview(store: PixelStore, doc: PixelDocument, scene: ProductionScene, draft = false): ScenePreview {
  if (!draft && mapSha(doc, scene.mapId) !== scene.mapSha256) throw new StudioError('Bản đồ hoặc atlas đã đổi. Xác nhận cập nhật bản đồ của cảnh.', 409);
  const { w, h, tileSize } = mapPixelSize(doc, scene.mapId);
  if (w > productionLimits.sceneSide || h > productionLimits.sceneSide) throw Error('Scene Preview hỗ trợ bản đồ đến 1024×1024 pixel.');
  const map = getMap(doc, scene.mapId), wanted = new Map<string, Set<string>>();
  const include = (asset: string, frame: string) => {
    if (!wanted.has(asset)) wanted.set(asset, new Set());
    wanted.get(asset)!.add(frame);
  };
  let tileAnimation: ReturnType<typeof mapTileAnimation>;
  try { tileAnimation = mapTileAnimation(doc, map.id); } catch (error) { throw new StudioError((error as Error).message, 422); }
  for (const layer of map.layers) {
    const set = doc.studio!.tilesets![layer.tilesetId];
    include(set.assetId, set.frameId);
    if (tileAnimation && layer.visible) for (const frame of findAsset(doc, set.assetId).frames) include(set.assetId, frame.id);
  }
  hydrateMap(store, doc, map.id);
  const keys = new Map<string, number>(), sequences: { asset: PixelAsset; frames: PixelAsset['frames']; loop: boolean }[] = [];
  const trackOf = (placement: { assetId: string; stamp: ProductionStamp; tagId: string | null }, loop?: boolean) => {
    const asset = findAsset(doc, placement.assetId);
    if (!draft) requireApproved(doc, asset, placement.stamp);
    const tag = asset.tags.find(t => t.id === placement.tagId);
    if (!draft && placement.tagId && !tag) throw new StudioError('Tag animation đã thay đổi. Chọn lại tag trên sprite.', 409);
    const key = `${asset.id}:${placement.tagId ?? ''}${loop ? ':loop' : ''}`;
    if (!keys.has(key)) {
      const frames = tag ? playback(asset, tag.id).map(entry => entry.frame) : [asset.frames[0]];
      keys.set(key, sequences.length);
      sequences.push({ asset, frames, loop: loop ?? tag?.loop ?? false });
      frames.forEach(frame => include(asset.id, frame.id));
    }
    return { asset, track: keys.get(key)! };
  };
  const sprites = scene.placements.map(placement => {
    const { asset, track } = trackOf({ ...placement, tagId: shownTag(findAsset(doc, placement.assetId), placement) });
    const pivot = asset.metadata.pivot ?? { x: 0, y: 0 };
    const points = asset.metadata.points ?? [], frames = sequences[track].frames;
    const accessories = placement.accessories?.map(held => {
      const { asset: item, track: itemTrack } = trackOf(held);
      return { track: itemTrack, pivot: pivotPixel(item), at: frames.map(frame => {
        const point = points.find(p => p.frameId === frame.id && p.name === held.point);
        return point ? { x: point.x, y: point.y, front: !!point.front } : null;
      }) };
    });
    return { ...(placement.front ? {front:true} : {}), ...(accessories && { accessories }), id: placement.id, assetId: asset.id, name: asset.name, x: placement.x, y: placement.y,
      pivot: { x: pivot.x * asset.w, y: pivot.y * asset.h }, track };
  });
  // Backdrop layers always loop: they run for as long as the scene shows.
  const backdrop = scene.backdrop?.map(({ assetId, stamp, tagId, factor, y, drift, front, only, weather }) => ({
    track: trackOf({ assetId, stamp, tagId }, true).track, factor, y,
    ...(drift !== undefined && { drift }), ...(front && { front }), ...(only && { only }), ...(weather && { weather }) }));
  // Night colours of the profiles that the scene's own assets use (asset row first, else any collection holding it).
  const production = doc.studio?.production, night = new Map<number, number>();
  let nightIssue: string | undefined;
  const sceneAssets = new Set(sceneAssetRefs(scene).map(ref => ref.assetId));
  for (const layer of map.layers) sceneAssets.add(doc.studio!.tilesets![layer.tilesetId].assetId);
  const profileIds = new Set<string>();
  for (const id of sceneAssets) {
    const own = production?.assets.find(row => row.assetId === id)?.profileId;
    if (own) profileIds.add(own);
    else for (const c of production?.collections ?? []) if (c.profileId && c.assets.includes(id)) profileIds.add(c.profileId);
  }
  for (const profile of production?.profiles ?? []) if (profileIds.has(profile.id)) for (const [day, dark] of profile.nightPalette ?? []) {
    if (night.has(day) && night.get(day) !== dark) nightIssue ??= `Hai Style Profile của cảnh đổi màu #${day.toString(16).padStart(8, '0')} sang hai màu đêm khác nhau.`;
    else night.set(day, dark);
  }
  const terrainLayers = map.layers.some(l => l.visible && l.drawClass === 'overhead') ? 2 : 1;
  const trackPixels = sequences.reduce((sum, item) => sum + item.asset.w * item.asset.h * item.frames.length,
    w * h * terrainLayers * (tileAnimation ? tileAnimation.frames + 1 : 1));
  if (trackPixels > productionLimits.scenePixels) throw Error('Cảnh vượt ngân sách 3 triệu pixel preview.');
  store.hydrate(doc, (asset, frame) => wanted.get(asset.id)?.has(frame) ?? false);
  const tracks = sequences.map(({ asset, frames, loop }) => {
    const raster = new Map<string, Uint32Array>();
    return { w: asset.w, h: asset.h, loop, frames: frames.map(frame => {
      if (!raster.has(frame.id)) raster.set(frame.id, composite(asset, frame.id).data);
      return { id: frame.id, durationMs: frame.duration, rgba: raster.get(frame.id)! };
    }) };
  });
  const visible = map.layers.map(l => l.visible);
  const render = (front:boolean, frameTimeMs?: number) => {
    map.layers.forEach((l,i)=>{ l.visible = visible[i] && (l.drawClass==='overhead')===front; });
    try { return renderMapCells(doc,map.id,undefined,undefined,frameTimeMs === undefined ? undefined : { frameTimeMs }).data; }
    finally { map.layers.forEach((l,i)=>{l.visible=visible[i]}); }
  };
  const overhead = map.layers.some(l=>l.visible && l.drawClass==='overhead') ? render(true) : undefined;
  const terrain = render(false);
  // Frame k is the map sampled at k frame durations, frame 0 included: a tile's first animation frame may differ from its base frame.
  const times = tileAnimation ? Array.from({ length: tileAnimation.frames }, (_, k) => k * tileAnimation.durationMs) : [];
  const terrainFrames = tileAnimation && { durationMs: tileAnimation.durationMs, frames: times.map(t => render(false, t)),
    ...(overhead && { overhead: times.map(t => render(true, t)) }) };
  return { width:w, height:h, tileSize, terrain, ...(overhead ? {overhead} : {}), sprites, tracks,
    ...(backdrop && { backdrop }), ...(terrainFrames && { terrainFrames }), ...(night.size && !nightIssue ? { night: [...night] } : {}),
    ...(nightIssue && { nightIssue }) };
}

type PackageKind = ExportRecord['kind'];
type PackageClaims = Pick<ExportLedger, 'assetIds' | 'collectionIds'>;

function packageSelection(doc: PixelDocument, collectionId: string, sceneId: string | undefined, kind: PackageKind, existingCatalog?: ProductionCatalog) {
  const collection = doc.studio?.production?.collections.find(c => c.id === collectionId);
  if (!collection) throw new StudioError('Collection không tồn tại.', 404);
  const scene = sceneId ? findScene(doc, sceneId) : undefined;
  const selected = withIcons(doc.studio?.production, [...collection.assets, ...(scene ? [...sceneAssetRefs(scene).map(ref => ref.assetId), ...sceneKeyItems(scene)] : [])]);
  // Only Unity packages play events; their effects travel as props.
  const cues = kind === 'unity' ? collectionCues(doc.studio?.production, collection, selected) : [];
  for (const { effectId } of cues) if (effectId !== undefined) selected.add(effectId);
  const played = new Set(cues.flatMap(cue => cue.sounds)), sounds = (doc.studio?.production?.sounds ?? []).filter(row => played.has(row.id));
  const tilesets = doc.studio?.tilesets ?? {};
  const tilesetIds = scene ? mapTilesetIds(getMap(doc, scene.mapId)) : new Set<string>();
  const allIds = new Set([...selected, ...[...tilesetIds].map(id => tilesets[id].assetId)]);
  if (kind === 'production' && !selected.size) for (const id of allIds) selected.add(id);
  const profiles = new Map<string, StyleProfile>(), effectiveProfiles = new Map<string, StyleProfile>();
  const references = new Map<string, string[]>();
  const toVisit = new Set(allIds);
  for (const id of toVisit) {
    const profile = productionProfile(doc, id, collectionId);
    if (!profile) continue;
    profiles.set(profile.id, profile);
    effectiveProfiles.set(id, profile);
    const refs = [...new Set(profile.direction.references?.map(ref => ref.assetId))];
    references.set(id, refs);
    // A referenced item brings its icon into a Production package; Unity packages hold no references.
    for (const ref of kind === 'production' ? withIcons(doc.studio?.production, refs) : refs) {
      toVisit.add(ref);
      if (kind === 'production') {
        selected.add(ref);
        allIds.add(ref);
      }
    }
  }
  const allAssets = [...allIds].map(id => findAsset(doc, id));
  const assets = [...selected].map(id => findAsset(doc, id));
  const catalog = existingCatalog ?? productionCatalog(doc), kinds = new Map(allAssets.map(a => [a.id, productionKind(doc, a.id)]));
  if (kind === 'unity') {
    for (const set of Object.values(tilesets)) {
      if (selected.has(set.assetId) && kinds.get(set.assetId) === 'tileset') tilesetIds.add(set.id);
    }
  }
  return { collection, scene, selected, profiles, effectiveProfiles, references, assets, allAssets, catalog, tilesetIds, kinds, cues, sounds,
    pixelFrames: allAssets.reduce((sum, asset) => sum + asset.w * asset.h * asset.frames.length, 0) };
}

type PackageSelection = ReturnType<typeof packageSelection>;

/** The interface lies over the scene and has no night. Placed in the scene it is scenery and darkens as the preview does. */
function unlitAssets({ assets, kinds, scene }: PackageSelection): Set<string> {
  const inScene = new Set(scene && sceneAssetRefs(scene).map(ref => ref.assetId));
  return new Set(assets.filter(a => kinds.get(a.id) === 'ui' && !inScene.has(a.id)).map(a => a.id));
}

function packageIds(doc: PixelDocument, selection: PackageSelection, claims: PackageClaims) {
  return { assetIds: resolveExportIds(doc, selection.allAssets.map(a => a.id), claims.assetIds),
    collectionExportId: resolveCollectionExportId(doc, selection.collection.id, claims.collectionIds) };
}

function sourceBlock(doc: PixelDocument, plan: PackageSelection, ids: ReturnType<typeof packageIds>): PackageSource {
  const { collection, allAssets, catalog, references, kinds } = plan;
  const statuses = Object.fromEntries(Object.entries(catalog.assets).map(([id, row]) => [id, row.status]));
  const metadata = new Map(doc.studio?.production?.assets.map(row => [row.assetId, row]));
  return { collectionId: collection.id, collectionName: collection.name, assets: allAssets.map(asset => {
    const { id, name } = asset, { groupId } = getAssetLibraryInfo(doc, id), row = metadata.get(id);
    const visited = new Set([id]);
    for (const next of visited) for (const ref of references.get(next) ?? []) visited.add(ref);
    visited.delete(id);
    const dependencies = [...visited].sort().map(assetId => ({ assetId, ...catalog.assets[assetId].stamp }));
    return { exportId: ids.assetIds.get(id)!, assetId: id, name, groupId, ...catalog.assets[id].stamp, kind: kinds.get(id)!,
      status: statuses[id], ppu: row?.ppu ?? defaultPpu,
      origin: row?.origin ?? { source: '', author: '', license: 'unknown', note: '' },
      ...(row?.iconId && { iconId: row.iconId }),
      dependencies, ...publishable(doc, id, statuses, collection.id) };
  }) };
}

export function productionPackagePlan(
  doc: PixelDocument, collectionId: string, sceneId?: string,
  { kind = 'production', draft = false, ledger = emptyExportLedger() }: { kind?: PackageKind; draft?: boolean; ledger?: PackageClaims } = {},
) {
  const selection = packageSelection(doc, collectionId, sceneId, kind);
  const { catalog, scene, allAssets, tilesetIds, kinds, assets, pixelFrames, sounds } = selection;
  if (!draft) {
    const blocked = new Set(allAssets.filter(a => catalog.assets[a.id].status !== 'approved').map(a => `“${a.name}”`));
    const issues = scene ? sceneSourceIssues(scene, catalog) : [];
    const mapChanged = issues.some(issue => issue.kind === 'map');
    for (const issue of issues) if (issue.kind === 'asset') blocked.add(`“${findAsset(doc, issue.assetId).name}”`);
    const unheard = sounds.filter(row => row.approved !== row.sha256).map(row => `“${row.name}”`);
    if (blocked.size || mapChanged || unheard.length) {
      const details = [
        ...(blocked.size ? [`Asset chưa duyệt hoặc đã đổi: ${[...blocked].join(', ')}.`] : []),
        ...(mapChanged ? [`Bản đồ “${getMap(doc, scene!.mapId).name}” đã đổi.`] : []),
        ...(unheard.length ? [`Tiếng chưa duyệt hoặc đã thay: ${unheard.join(', ')}.`] : []),
      ];
      throw new StudioError(details.join(' '), 409);
    }
    for (const placement of scene ? sceneAssetRefs(scene) : []) {
      const asset = findAsset(doc, placement.assetId);
      if (placement.tagId && !asset.tags.some(tag => tag.id === placement.tagId)) {
        throw new StudioError(`Thẻ animation của “${asset.name}” đã đổi. Chọn lại thẻ trên sprite.`, 409);
      }
    }
  }
  if (!allAssets.length) throw new StudioError('Gói cần ít nhất một asset.');
  if (allAssets.length > productionLimits.packageAssets) throw new StudioError('Gói tối đa 64 asset.', 413);
  if (pixelFrames > productionLimits.packagePixels) throw new StudioError('Gói vượt ngân sách 8 triệu pixel frame.', 413);
  if (sounds.reduce((sum, row) => sum + 44 + row.samples * 2, 0) > soundLimits.packageBytes) throw new StudioError('Tiếng trong gói vượt 32 MB.', 413);
  if (kind === 'unity') {
    const atlasAssets = new Set([...tilesetIds].map(id => doc.studio!.tilesets![id].assetId));
    for (const a of assets) {
      if (kinds.get(a.id) === 'tileset' && !atlasAssets.has(a.id)) throw new StudioError(`Asset “${a.name}” chưa có tileset.`);
    }
  }
  const ids = packageIds(doc, selection, ledger);
  return { ...selection, ...ids, source: sourceBlock(doc, selection, ids) };
}

type PackagePlan = ReturnType<typeof productionPackagePlan>;

function packageInputs(doc: PixelDocument, plan: PackageSelection & ReturnType<typeof packageIds>, kind: PackageKind): ExportInput[] {
  const inputs: ExportInput[] = [];
  const add = (key: string, label: string, value: unknown) => {
    inputs.push({ key, label, sha256: createHash('sha256').update(canonicalJson(value)).digest('hex') });
  };
  const rows = new Map(doc.studio?.production?.assets.map(row => [row.assetId, row]));
  for (const asset of plan.allAssets) {
    const id = asset.id, exportId = plan.assetIds.get(id)!;
    add(`asset:${id}`, `Asset ${exportId}`, [plan.catalog.assets[id].stamp, exportId, plan.kinds.get(id),
      rows.get(id)?.ppu ?? defaultPpu, asset.layers.map(({ name, visible }) => [name, visible]), [...plan.references.get(id) ?? []].sort(),
      // Joins the hash only when set, so packages from before T16F keep their recorded inputs.
      ...(rows.get(id)?.iconId ? [{ icon: plan.assetIds.get(rows.get(id)!.iconId!) }] : [])]);
  }
  for (const id of new Set([...plan.references.values()].flat())) {
    add(`dependency:${id}`, `Ảnh tham chiếu ${id}`, plan.catalog.assets[id].stamp);
  }
  for (const id of plan.tilesetIds) {
    const set = doc.studio!.tilesets![id];
    add(`tileset:${id}`, `Tileset ${set.name}`, set);
  }
  if (plan.scene) {
    const { id, mapId, name, placements, backdrop, time } = plan.scene;
    add(`map:${mapId}`, `Bản đồ ${getMap(doc, mapId).name}`, plan.catalog.maps[mapId]);
    // Backdrop and time join the hash only when set, so scenes from before T16D keep their recorded inputs.
    add(`scene:${id}`, `Cảnh ${name}`, [mapId, placements, ...(backdrop ? [{ backdrop }] : []), ...(time ? [{ time }] : [])]);
    // A door names the map it leads to, which belongs to the other scene. Joins only when there is a door.
    const doors = placements.flatMap(p => p.link ? [[p.id, findScene(doc, p.link.sceneId).mapId]] : []);
    if (doors.length) add(`links:${id}`, `Nối cửa của cảnh ${name}`, doors);
  }
  const { id, assets } = plan.collection;
  add(`collection:${id}`, `Collection ${plan.collectionExportId}`, [assets, plan.collectionExportId]);
  // Joins only when the collection carries the table, so packages from before T16G keep their recorded inputs.
  if (kind === 'unity' && plan.collection.cues) {
    add('cues', 'Bảng nối sự kiện', plan.cues.map(({ assetId, effectId, ...cue }) => ({ ...cue, ...(assetId !== undefined && { asset: plan.assetIds.get(assetId) }), ...(effectId !== undefined && { effect: plan.assetIds.get(effectId) }) })));
    for (const row of plan.sounds) add(`sound:${row.id}`, `Tiếng ${row.name}`, [row.sha256, row.name, row.loop, row.origin]);
  }
  // Unity packages carry night copies, so their palette is an input even where profiles are not exported.
  const unlit = kind === 'unity' ? unlitAssets(plan) : new Set<string>();
  if (kind === 'unity') for (const profile of plan.profiles.values()) {
    if (!profile.nightPalette) continue;
    const users = [...plan.effectiveProfiles].filter(([id, p]) => p.id === profile.id && !unlit.has(id)).map(([id]) => id).sort();
    if (!users.length) continue;
    add(`night:${profile.id}`, `Bảng màu đêm ${profile.name}`, [profile.nightPalette, users]);
  }
  if (kind === 'production') {
    for (const profile of plan.profiles.values()) {
      const users = [...plan.effectiveProfiles].filter(([, p]) => p.id === profile.id).map(([id]) => id).sort();
      add(`profile:${profile.id}`, `Style Profile ${profile.name}`, [profile, users]);
    }
  }
  return inputs.sort((a, b) => a.key.localeCompare(b.key));
}

export function buildExportInputs(
  doc: PixelDocument, collectionId: string, sceneId: string | undefined, kind: PackageKind, ledger: PackageClaims = emptyExportLedger(),
  catalog?: ProductionCatalog,
): ExportInput[] {
  const selection = packageSelection(doc, collectionId, sceneId, kind, catalog);
  return packageInputs(doc, { ...selection, ...packageIds(doc, selection, ledger) }, kind);
}

export function productionExportIds(doc: PixelDocument, collectionId: string, sceneId: string | undefined, kind: PackageKind, ledger: PackageClaims) {
  const plan = packageSelection(doc, collectionId, sceneId, kind);
  const { assetIds, collectionExportId } = packageIds(doc, plan, ledger);
  return { assetIds: Object.fromEntries(assetIds), collectionExportId };
}

export function productionExportHistory(doc: PixelDocument, ledger: ExportLedger) {
  const cache = new Map<string, Map<string, ExportInput> | Error>();
  const catalog = ledger.records.length ? productionCatalog(doc) : undefined;
  const records = ledger.records.map(record => {
    const key = JSON.stringify([record.kind, record.collectionId, record.sceneId]);
    let current = cache.get(key);
    if (!current) {
      try {
        const inputs = buildExportInputs(doc, record.collectionId, record.sceneId ?? undefined, record.kind, ledger, catalog);
        current = new Map(inputs.map(input => [input.key, input]));
      } catch (error) {
        current = error instanceof Error ? error : Error('Không đọc được đầu vào gói xuất.');
      }
      cache.set(key, current);
    }
    const reasons: string[] = [];
    if (current instanceof Error) reasons.push(current.message);
    else {
      const previous = new Set<string>();
      for (const input of record.inputs) {
        previous.add(input.key);
        const next = current.get(input.key);
        if (!next) reasons.push(`Đã bỏ ${input.label}.`);
        else if (next.sha256 !== input.sha256) reasons.push(`${next.label} đã đổi.`);
      }
      for (const input of current.values()) {
        if (!previous.has(input.key)) reasons.push(`Đã thêm ${input.label}.`);
      }
    }
    return { ...record, stale: reasons.length > 0, reasons };
  });
  // Include historical IDs of live groups so the warning survives record eviction.
  const groupsByOwner = new Map<string, Set<string>>();
  for (const asset of doc.assets) {
    const { groupId } = getAssetLibraryInfo(doc, asset.id);
    for (const owner of [asset.id, groupId]) {
      const groups = groupsByOwner.get(owner) ?? new Set<string>();
      groups.add(groupId);
      groupsByOwner.set(owner, groups);
    }
  }
  const liveCollections = new Set(doc.studio?.production?.collections.map(c => c.id));
  const claimedIds = (claims: ExportLedger['assetIds'], findOwners: (owner: string) => Iterable<string>) => {
    const ids = new Map<string, Set<string>>();
    for (const claim of claims) {
      for (const owner of claim.owners) {
        for (const id of findOwners(owner)) {
          const list = ids.get(id) ?? new Set<string>();
          list.add(claim.exportId);
          ids.set(id, list);
        }
      }
    }
    return Object.fromEntries([...ids].map(([id, list]) => [id, [...list]]));
  };
  return { records,
    assetIds: claimedIds(ledger.assetIds, owner => groupsByOwner.get(owner) ?? []),
    collectionIds: claimedIds(ledger.collectionIds, owner => liveCollections.has(owner) ? [owner] : []),
  };
}

type NamedPackagePlan = PackagePlan & { exportNames: ReadonlyMap<string, ResolvedExportNames> };

function packageProduction(store: PixelStore, doc: PixelDocument, plan: NamedPackagePlan, draft: boolean, rejectExternalEdits?: boolean): ExportResult {
  const { collection, scene, selected, profiles, assets, source } = plan;
  const preview = scene && scenePreview(store, doc, scene, draft);
  store.hydrate(doc, asset => selected.has(asset.id));
  const request = { document: doc, selected: [...selected] };
  const atlasFrameNumbers = new Map([...plan.exportNames].map(([id, names]) => [id, names.frames]));
  const atlas = exportPixel({ ...request, format: 'atlas', atlasExportIds: plan.assetIds, atlasFrameNumbers });
  const files: { path: string; data: Buffer }[] = [{ path: 'assets/atlas.zip', data: Buffer.from(atlas.data) }];
  const facts = new Map(source.assets.map(a => [a.assetId, a]));
  const manifest = assets.map(asset => {
    const folder = `assets/${asset.id}`, png = `${folder}/sprite.png`, strip = `${folder}/strip.zip`;
    files.push({ path: png, data: Buffer.from(exportPixel({ ...request, assetId: asset.id, format: 'png' }).data) },
      { path: strip, data: Buffer.from(exportPixel({ ...request, assetId: asset.id, format: 'strip' }).data) });
    const row = facts.get(asset.id)!;
    return { id: asset.id, ...row, approved: row.status === 'approved', profileId: plan.effectiveProfiles.get(asset.id)?.id ?? null, png, strip };
  });
  if (scene && preview) {
    const map = terrainRequest({ mode: 'terrain', operation: 'map-export', root: store.root, projectId: doc.id, revision: doc.revision, mapId: scene.mapId, format: 'zip', rejectExternalEdits });
    files.push({ path: 'map/map.zip', data: Buffer.from(map.data) },
      { path: 'scene/preview.png', data: encodePng(renderSceneFrame(preview, sceneFrameIndices(preview, 0))) });
  }
  files.push({ path: 'production.json', data: bytes({ version: 1, revision: doc.revision, draft,
    collection: { ...collection, exportId: plan.collectionExportId }, profiles: [...profiles.values()], assets: manifest, source,
    atlas: 'assets/atlas.zip', scene: scene ? { ...scene, terrain: 'map/map.zip', image: 'scene/preview.png' } : null }) });
  return { data: zipFiles(files), mime: 'application/zip', filename: draft ? 'production-draft.zip' : 'production.zip' };
}

function packageUnity(store: PixelStore, doc: PixelDocument, plan: NamedPackagePlan, draft: boolean): ExportResult {
  const { scene, source, allAssets, tilesetIds, assets, kinds, assetIds } = plan;
  const ppu = source.assets[0].ppu;
  if (source.assets.some(a => a.ppu !== ppu)) {
    throw new StudioError(`Gói Unity cần cùng PPU: ${source.assets.map(a => `“${a.name}” (${a.ppu} PPU)`).join(', ')}.`);
  }
  const packageId = plan.collectionExportId + (draft ? '-draft' : '');
  const wanted = new Set(allAssets.map(a => a.id));
  store.hydrate(doc, asset => wanted.has(asset.id));
  if (scene) hydrateMap(store, doc, scene.mapId);

  const characters: UnityCharacterInput[] = [], props: UnityPropInput[] = [];
  const propsByAsset = new Map<string, ReturnType<typeof unityPropPivot>>();
  // An asset the scene shows only as backdrop travels as a backdrop layer, not as a prop prefab.
  const placed = new Set(scene?.placements.flatMap(p => [p.assetId, ...(p.accessories ?? []).map(a => a.assetId)]));
  const rows = new Map(doc.studio?.production?.assets.map(row => [row.assetId, row]));
  const actors = new Set(scene?.placements.filter(p => p.role).map(p => p.assetId));
  const icons = new Set([...assets.flatMap(a => rows.get(a.id)?.iconId ?? []), ...plan.cues.flatMap(cue => cue.effectId ?? [])]);
  const backdrops = new Set(scene?.backdrop?.map(b => b.assetId));
  const backdropOnly = new Set(assets.filter(a => backdrops.has(a.id) && !placed.has(a.id) && !icons.has(a.id) && !a.metadata.slice && !a.metadata.font).map(a => a.id));
  const unlit = unlitAssets(plan);
  for (const asset of assets) {
    const id = assetIds.get(asset.id)!, kind = kinds.get(asset.id)!;
    if (backdropOnly.has(asset.id) && kind !== 'character' && kind !== 'animation' && kind !== 'tileset') continue;
    const exportNames = plan.exportNames.get(asset.id);
    if (kind === 'character' || kind === 'animation') characters.push({ id, asset, includeTintBase: false, exportNames, ...(actors.has(asset.id) && { night: true }) });
    else if (kind !== 'tileset') {
      const spec = collectionPropSpec(id, asset);
      const iconId = rows.get(asset.id)?.iconId;
      props.push({ id, asset, spec, exportNames, ...(iconId && { icon: assetIds.get(iconId)! }), ...(unlit.has(asset.id) && { unlit: true }) });
      propsByAsset.set(asset.id, unityPropPivot(asset, spec));
    }
  }
  const instances: UnitySceneInstance[] = [], skippedPlacements: SkippedUnityPlacement[] = [];
  let spawnPx: { x: number; y: number } | undefined;
  for (const placement of scene?.placements ?? []) {
    const { id, assetId, x, y, link } = placement, kind = kinds.get(assetId), pivot = propsByAsset.get(assetId);
    if (link && !pivot) throw new StudioError(`“${findAsset(doc, assetId).name}” làm cửa nối nên cần là đạo cụ.`, 409);
    if (placement.role) {
      const asset = findAsset(doc, assetId), action = startAction(asset, placement.role, placement.tagId), own = pivotPixel(asset), previewPivot = asset.metadata.pivot ?? { x: 0, y: 0 };
      if (kind !== 'character' && kind !== 'animation') throw new StudioError(`“${asset.name}” có vai trò trong cảnh nên cần là nhân vật hoặc animation.`, 409);
      if (!action) throw new StudioError(`“${asset.name}” có vai trò trong cảnh nhưng chưa gắn hành động nào với tag.`, 409);
      const accessories = placement.accessories?.map(held => {
        const item = findAsset(doc, held.assetId), tag = item.tags.find(t => t.id === held.tagId);
        if (!item.metadata.pivot) throw new StudioError(`Phụ kiện “${item.name}” cần pivot là điểm cầm.`, 409);
        if (!['prop', 'item'].includes(kinds.get(held.assetId)!)) throw new StudioError(`Phụ kiện “${item.name}” cần là đạo cụ hoặc vật phẩm.`, 409);
        if (!asset.metadata.points?.some(p => p.name === held.point)) throw new StudioError(`“${asset.name}” không có điểm “${held.point}” để gắn “${item.name}”.`, 409);
        const state = tag && (plan.exportNames.get(held.assetId)?.clips.get(tag.id) ?? tag.name);
        return { refId: assetIds.get(held.assetId)!, point: held.point, ...(state && { state }) };
      });
      instances.push({ id, kind: 'actor', ...(placement.front ? {front:true} : {}), refId: assetIds.get(assetId)!, role: placement.role, action, range: placement.range ?? 0,
        x: Math.round(x - previewPivot.x * asset.w) + own.x, y: Math.round(y - previewPivot.y * asset.h) + own.y, ...(accessories && { accessories }) });
    } else if (pivot) {
      const asset = findAsset(doc, assetId), previewPivot = asset.metadata.pivot ?? { x: 0, y: 0 };
      const tag = asset.tags.find(t => t.id === placement.tagId);
      const state = tag && (plan.exportNames.get(assetId)?.clips.get(tag.id) ?? tag.name);
      instances.push({ id, kind: 'prop', ...(state ? {state} : {}), ...(placement.front ? {front:true} : {}), refId: assetIds.get(assetId)!,
        x: Math.round(x - previewPivot.x * asset.w) + pivot.x, y: Math.round(y - previewPivot.y * asset.h) + pivot.y,
        ...(link && { link: { map: findScene(doc, link.sceneId).mapId, to: link.placementId, ...(link.itemId !== undefined && { item: assetIds.get(link.itemId)! }) } }) });
    } else if (kind === 'character' && !spawnPx) spawnPx = { x, y };
    else skippedPlacements.push({ placementId: id, assetId,
      reason: kind === 'character' ? 'Gói Unity chỉ có một điểm xuất hiện.' : 'Loại asset này không có bố trí tương ứng trong Unity.' });
  }
  const tileSize = scene ? undefined : doc.studio?.tilesets?.[[...tilesetIds][0]]?.tileSize;
  const backdrop = (scene?.backdrop ?? []).map(({ assetId, tagId, stamp: _stamp, ...layer }) => {
    const asset = findAsset(doc, assetId), tag = asset.tags.find(t => t.id === tagId), names = plan.exportNames.get(assetId)?.frames;
    const input: UnityBackdropInput = { ...layer, id: assetIds.get(assetId)!, asset, frameIds: tag ? playback(asset, tag.id).map(entry => entry.frame.id) : [asset.frames[0].id] };
    if (names) input.frameNames = names;
    return input;
  });
  // One night palette for the package: the profiles of the assets that have a night must agree on every colour they share.
  const nightMap = new Map<number, number>();
  for (const profile of new Set([...plan.effectiveProfiles].filter(([id]) => !unlit.has(id)).map(([, profile]) => profile))) for (const [day, dark] of profile.nightPalette ?? []) {
    if (nightMap.has(day) && nightMap.get(day) !== dark) throw new StudioError(`Hai Style Profile đổi màu #${day.toString(16).padStart(8, '0')} sang hai màu đêm khác nhau.`, 409);
    nightMap.set(day, dark);
  }
  const audio = plan.collection.cues && {
    sounds: plan.sounds.map(({ id, name, sha256, samples, loop, origin }) => ({ id, name, loop, origin, wav: store.sound(doc.id, sha256, samples) })),
    cues: plan.cues.map(({ event, surface, assetId, effectId, sounds, gain, pitch }) => ({ event, ...(surface !== undefined && { surface }),
      ...(assetId !== undefined && { asset: assetIds.get(assetId)! }), ...(effectId !== undefined && { effect: assetIds.get(effectId)! }), sounds, gain, pitch })),
  };
  let zip: Buffer;
  try {
    ({ zip } = exportUnityPackage({ document: doc, mapId: scene?.mapId, tilesetIds: [...tilesetIds], tileSize, ppu, spawnPx,
      characters, props, instances, packageId, draft, skippedPlacements, source, backdrop,
      ...(nightMap.size && { night: [...nightMap] }), ...(scene?.time && { time: scene.time }), ...audio }));
  } catch (error) {
    if (error instanceof Error && error.message.includes('bảng màu đêm')) throw new StudioError(error.message, 409);
    throw error;
  }
  return { data: zip, mime: 'application/zip', filename: `unity-${packageId}.zip` };
}

function exportPackage(
  store: PixelStore, doc: PixelDocument, request: Extract<ProductionRequest, { operation: 'package' | 'unity-package' }>,
): ExportResult {
  const { sceneId, collectionId, draft = false, rejectExternalEdits } = request;
  const kind = request.operation === 'unity-package' ? 'unity' : 'production';
  const ledger = readExportLedger(store.dir(doc.id));
  const plan = productionPackagePlan(doc, collectionId, sceneId, { kind, draft, ledger });
  const { source, collectionExportId } = plan;
  const groups = new Map(doc.assets.map(asset => [asset.id, getAssetLibraryInfo(doc, asset.id).groupId]));
  const exportNames = new Map(plan.allAssets.map(asset => {
    const exportId = plan.assetIds.get(asset.id), groupId = groups.get(asset.id);
    const claim = ledger.assetIds.find(c => c.exportId === exportId &&
      c.owners.some(owner => owner === groupId || groups.get(owner) === groupId));
    return [asset.id, resolveExportNames(asset, claim)];
  }));
  const namedPlan = { ...plan, exportNames };
  const result = kind === 'unity' ? packageUnity(store, doc, namedPlan, draft) : packageProduction(store, doc, namedPlan, draft, rejectExternalEdits);
  return { ...result, record: { kind, draft, collectionId, collectionName: source.collectionName, collectionExportId, sceneId: sceneId ?? null,
    assets: source.assets.map(({ assetId, name, exportId, version, sha256 }) => ({ assetId, name, exportId, version, sha256 })),
    inputs: packageInputs(doc, plan, kind) },
    claims: { assetIds: source.assets.map(a => {
      const { frames, clips } = exportNames.get(a.assetId)!;
      return { exportId: a.exportId, owners: [...new Set([a.groupId, a.assetId])],
        frames: Object.fromEntries(frames), ...exportClipClaims(findAsset(doc, a.assetId), clips) };
    }),
      collectionIds: [{ exportId: collectionExportId, owners: [collectionId] }] },
    observedClaims: { assetIds: ledger.assetIds, collectionIds: ledger.collectionIds } };
}

export function productionRequest(request: ProductionRequest): ExportResult {
  const store = new PixelStore(request.root, request.rejectExternalEdits), doc = store.load(request.projectId);
  if (request.operation === 'thumbnail') {
    const asset = findAsset(doc, request.assetId), first = asset.frames[0].id;
    if (assetSha(asset) !== request.sha256) throw new StudioError('Thumbnail đã đổi.', 409, 'STALE_REVISION');
    store.hydrate(doc, (a, frame) => a.id === asset.id && frame === first);
    const source = composite(asset, first), scale = Math.max(1, Math.ceil(Math.max(source.w, source.h) / 64));
    const dest = new Img(Math.ceil(source.w / scale), Math.ceil(source.h / scale));
    for (let y = 0; y < dest.h; y++) for (let x = 0; x < dest.w; x++) dest.set(x, y, source.get(x * scale, y * scale));
    return { data: encodePng(dest), mime: 'image/png', filename: 'thumb.png' };
  }
  if (doc.revision !== request.revision) throw new StudioError('Revision đã thay đổi.', 409, 'STALE_REVISION');
  let result: ExportResult;
  if (request.operation === 'package' || request.operation === 'unity-package') result = exportPackage(store, doc, request);
  else if (request.operation === 'scene') result = { data: Buffer.from(wireStringify(scenePreview(store, doc, findScene(doc, request.sceneId)))),
    mime: 'application/json', filename: 'scene.json' };
  else {
    const asset = findAsset(doc, request.assetId);
    const profile = productionProfile(doc, asset.id, request.collectionId), palette = new Set(profile?.direction.palette);
    let outside = 0;
    if (profile?.lockPalette) {
      if (asset.w * asset.h * asset.frames.length > 8_000_000) throw Error('Kiểm style vượt ngân sách 8 triệu pixel frame.');
      store.hydrate(doc, a => a.id === asset.id);
      for (const frame of asset.frames) {
        for (const ink of composite(asset, frame.id).data) if ((ink & 255) && !palette.has(ink)) outside++;
      }
    }
    const staleReferences = (profile?.direction.references ?? []).filter(ref => {
      const found = findAsset(doc, ref.assetId);
      const approved = doc.studio?.production?.assets.find(entry => entry.assetId === found.id)?.approved;
      return !sameStamp(versionOf(doc, found), approved);
    });
    result = { data: bytes({ profileId: profile?.id ?? null, outside, staleReferences }), mime: 'application/json', filename: 'inspect.json' };
  }
  if (store.load(doc.id).revision !== doc.revision) throw new StudioError('Revision đã thay đổi.', 409, 'STALE_REVISION');
  return result;
}
