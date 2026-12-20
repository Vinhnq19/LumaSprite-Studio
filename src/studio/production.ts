import { validateArtDirection, type ArtDirection } from './art-direction.ts';
import { getAssetLibraryInfo } from './asset-library.ts';
import { MAX_NATIVE_SCENES, validateNativeSceneRecord, type NativeSceneRecord } from './native-scene.ts';
import { readCues, soundLimits, soundRate, type Cue } from './sound.ts';
import { dataArray, dataBoolean, dataId, dataName, dataNumber, dataObject, dataUnique } from './util/data.ts';
import type { PixelAsset, PixelDocument } from './pixel/model.ts';

export const productionKinds = ['character', 'prop', 'item', 'tileset', 'animation', 'ui', 'vfx'] as const;
export type ProductionKind = typeof productionKinds[number];
export interface ProductionStamp { version: number; sha256: string }
export const productionLicenses = ['unknown', 'private', 'cc0', 'other'] as const;
export type ProductionLicense = typeof productionLicenses[number];
export interface ProductionOrigin { source: string; author: string; license: ProductionLicense; note: string }
export const defaultPpu = 32;
export interface ProductionAsset {
  assetId: string; kind: ProductionKind; profileId: string | null; approved: ProductionStamp | null;
  /** Name used inside exported packages. Shared by every version of the asset and kept when the asset is renamed. */
  exportId?: string;
  ppu?: number;
  origin?: ProductionOrigin;
  /** Items only: the `ui` asset shown for it in the bag and the HUD. It is drawn on its own, never scaled from the item. */
  iconId?: string;
}
export interface StyleProfile {
  id: string; name: string; direction: ArtDirection; view: string; pixelScale: number; lockPalette: boolean;
  /** Day colour to night colour, packed 0xRRGGBBAA. The only source of night pixels; a colour not listed stops the export. */
  nightPalette?: [number, number][];
}
export interface AssetCollection {
  id: string; name: string; profileId: string | null; assets: string[]; exportId?: string;
  /** The Unity package of this collection carries the cue table, its sounds and its effects. */
  cues?: true;
}
/** A sound of the project. Its file is named by the hash, so `approved` holds the hash the owner approved. */
export interface ProductionSound {
  /** Also the file name in packages, so it stays when the sound is replaced. */
  id: string;
  name: string; sha256: string; samples: number; loop: boolean; approved: string | null; origin: ProductionOrigin;
}
export const actorRoles = ['npc', 'creature'] as const;
export type ActorRole = typeof actorRoles[number];
/** An asset hung on a named point of the actor (metadata.points), in front of or behind the body as the point says. */
export interface SceneAccessory { assetId: string; stamp: ProductionStamp; tagId: string | null; point: string }
/** Where a door leads: a placement of another scene, where the player comes out. `itemId` is the item that opens it and is used up. */
export interface SceneLink { sceneId: string; placementId: string; itemId?: string }
export interface ScenePlacement {
  front?: boolean; id: string; assetId: string; tagId: string | null; x: number; y: number; stamp: ProductionStamp;
  /** A placed character without a role is the player's spawn point. */
  role?: ActorRole;
  /** How far the actor walks to each side of x, in px. */
  range?: number;
  accessories?: SceneAccessory[];
  link?: SceneLink;
}
/** One parallax layer behind (or with `front`, in front of) the scene, back to front. */
export interface BackdropLayer {
  assetId: string; stamp: ProductionStamp; tagId: string | null;
  /** 0 stays with the camera, 1 moves with the map. */
  factor: number; y: number;
  /** Own movement in px per second (fog, rain). */
  drift?: number; front?: boolean; only?: 'day' | 'night'; weather?: 'rain';
}
export interface ProductionScene { id: string; name: string; mapId: string; mapSha256: string; placements: ScenePlacement[]; backdrop?: BackdropLayer[]; time?: 'day' | 'night' }
export interface Production {
  version: 1;
  assets: ProductionAsset[];
  profiles: StyleProfile[];
  collections: AssetCollection[];
  scenes: ProductionScene[];
  nativeScenes?: NativeSceneRecord[];
  sounds?: ProductionSound[];
  /** One table for the whole project, see findCue(). */
  cues?: Cue[];
}
export const emptyProduction = (): Production => ({ version: 1, assets: [], profiles: [], collections: [], scenes: [] });
export const productionLimits = { scenePlacements: 32, accessories: 4, backdropLayers: 12, nightColours: 256, sceneSide: 1024, scenePixels: 3_000_000, packageAssets: 64, packagePixels: 8_000_000 } as const;
export interface ProductionCatalog {
  revision: number;
  assets: Record<string, { stamp: ProductionStamp; status: 'draft' | 'approved' | 'stale'; used: boolean }>;
  maps: Record<string, string>;
}
/** One thing a package was built from. Comparing these lists tells whether the package is out of date. */
export interface ExportInput { key: string; label: string; sha256: string }
export interface ExportRecord {
  id: string;
  time: string;
  kind: 'production' | 'unity';
  draft: boolean;
  collectionId: string;
  collectionName: string;
  collectionExportId: string;
  sceneId: string | null;
  filename: string;
  sha256: string;
  assets: (ProductionStamp & { assetId: string; name: string; exportId: string })[];
  inputs: ExportInput[];
}
/** An ID once used in a package. `owners` holds the group ID and asset IDs of the asset, or the collection ID. */
export interface ExportIdClaim {
  exportId: string; owners: string[];
  frames?: Record<string, number>;
  clips?: Record<string, string>;
  /** Clip name by action. A new version of an asset has new tag IDs; its walk still exports under the old name. */
  actions?: Record<string, string>;
}
export interface ResolvedExportNames { frames: Map<string, number>; clips: Map<string, string> }
export const maxExportFrameNumber = 1_000_000;

export function isUnityName(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(value) &&
    !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(value);
}

export function resolveExportNames(asset: PixelAsset, claim?: ExportIdClaim): ResolvedExportNames {
  const savedFrames = new Map(Object.entries(claim?.frames ?? {}));
  const frames = new Map<string, number>(), usedNumbers = new Set<number>();
  for (const { id } of asset.frames) {
    const number = savedFrames.get(id);
    if (number === undefined || usedNumbers.has(number)) continue;
    frames.set(id, number);
    usedNumbers.add(number);
  }
  let next = 0;
  // Only a version that was never exported and shares no frame takes over numbers by position. Elsewhere a new frame is a new picture.
  if (frames.size || claim?.owners.includes(asset.id)) for (const number of savedFrames.values()) next = Math.max(next, number + 1);
  for (const { id } of asset.frames) {
    if (frames.has(id)) continue;
    if (next > maxExportFrameNumber) throw Error(`Asset “${asset.name}” đã hết số frame dùng để xuất.`);
    frames.set(id, next++);
  }

  const savedClips = new Map(Object.entries(claim?.clips ?? {}));
  const clips = new Map<string, string>(), usedNames = new Set<string>();
  const assign = (id: string, name: string) => {
    if (!isUnityName(name)) throw Error(`Clip của “${asset.name}” không hợp lệ cho gói Unity: ${name}`);
    let candidate = name;
    for (let i = 2; usedNames.has(candidate.toLowerCase()); i++) {
      const suffix = `-${i}`;
      candidate = name.slice(0, 64 - suffix.length) + suffix;
    }
    clips.set(id, candidate);
    usedNames.add(candidate.toLowerCase());
  };
  // Reserve existing names before resolving collisions with newly added tags.
  const sharedNames: [string, string][] = [];
  const actions = asset.metadata.actions ?? [];
  for (const { id } of asset.tags) {
    const name = savedClips.get(id) ?? actions.map(a => a.tagId === id ? claim?.actions?.[a.action] : undefined).find(saved => saved !== undefined);
    if (name === undefined) continue;
    if (usedNames.has(name.toLowerCase())) sharedNames.push([id, name]);
    else assign(id, name);
  }
  for (const [id, name] of sharedNames) assign(id, name);
  for (const { id, name } of asset.tags) if (!clips.has(id)) assign(id, name);
  return { frames, clips };
}
/** Clip names to remember in the ledger: by tag, and by action when the asset has actions. */
export function exportClipClaims({ metadata: { actions } }: PixelAsset, clips: ReadonlyMap<string, string>): Pick<ExportIdClaim, 'clips' | 'actions'> {
  return { clips: Object.fromEntries(clips), ...(actions && { actions: Object.fromEntries(actions.map(a => [a.action, clips.get(a.tagId)!])) }) };
}
/** Every asset a scene shows: placements, their accessories, backdrop layers. The ID tells source checks which one changed. */
export function sceneAssetRefs(scene: ProductionScene): { id: string; assetId: string; stamp: ProductionStamp; tagId: string | null }[] {
  const pick = (id: string, { assetId, stamp, tagId }: SceneAccessory | ScenePlacement | BackdropLayer) => ({ id, assetId, stamp, tagId });
  return [...scene.placements.map(p => pick(p.id, p)),
    ...scene.placements.flatMap(p => (p.accessories ?? []).map((a, i) => pick(`accessory:${i}:${p.id}`, a))),
    ...(scene.backdrop ?? []).map((layer, i) => pick(`backdrop:${i}`, layer))];
}
/** What stands in a Unity scene as an instance: characters become actors or the spawn point, tilesets nothing. Unknown passes. */
export const isDoorKind = (kind: ProductionKind | undefined): boolean => !kind || !['character', 'animation', 'tileset'].includes(kind);
/** Items that open the doors of a scene. They are not drawn in it, so they carry no stamp. */
export function sceneKeyItems(scene: ProductionScene): string[] {
  return scene.placements.flatMap(p => p.link?.itemId ?? []);
}
/** The given assets and the icons of the items among them. */
export function withIcons(production: Production | undefined, ids: Iterable<string>): Set<string> {
  const all = new Set(ids);
  for (const { assetId, iconId } of production?.assets ?? []) if (iconId !== undefined && all.has(assetId)) all.add(iconId);
  return all;
}
/** Stored as exports.json beside the project, outside undo and revisions. Claims are newest first and never dropped. */
export interface ExportLedger { version: 1; assetIds: ExportIdClaim[]; collectionIds: ExportIdClaim[]; records: ExportRecord[] }
/** The cues a collection's Unity package carries: all of them, less the rows that belong to an asset outside it. */
export function collectionCues(production: Production | undefined, collection: AssetCollection, assets: ReadonlySet<string>): Cue[] {
  return collection.cues ? (production?.cues ?? []).filter(cue => cue.assetId === undefined || assets.has(cue.assetId)) : [];
}
export type SceneSourceIssue = { kind: 'map'; mapId: string; expected: string; current: string | null }
  | { kind: 'asset'; placementId: string; assetId: string; expected: ProductionStamp; current: ProductionStamp | null; status: 'draft' | 'approved' | 'stale' | 'missing' };
export function sceneSourceIssues(scene: ProductionScene, catalog: ProductionCatalog): SceneSourceIssue[] {
  const issues: SceneSourceIssue[] = [], map = catalog.maps[scene.mapId];
  if (map !== scene.mapSha256) issues.push({ kind: 'map', mapId: scene.mapId, expected: scene.mapSha256, current: map ?? null });
  for (const placement of sceneAssetRefs(scene)) {
    const entry = catalog.assets[placement.assetId];
    if (entry?.status !== 'approved' || !sameStamp(entry.stamp, placement.stamp)) issues.push({
      kind: 'asset', placementId: placement.id, assetId: placement.assetId, expected: placement.stamp, current: entry?.stamp ?? null, status: entry?.status ?? 'missing',
    });
  }
  return issues;
}

export function productionKind(doc: PixelDocument, assetId: string): ProductionKind {
  const explicit = doc.studio?.production?.assets.find(entry => entry.assetId === assetId)?.kind;
  if (explicit) return explicit;
  if (Object.values(doc.studio?.tilesets ?? {}).some(set => set.assetId === assetId)) return 'tileset';
  const kind = getAssetLibraryInfo(doc, assetId).kind;
  return kind === 'object' ? 'prop' : kind;
}

export function productionProfile(doc: PixelDocument, assetId: string, collectionId?: string): StyleProfile | undefined {
  const data = doc.studio?.production, collection = data?.collections.find(c => c.id === collectionId && c.assets.includes(assetId));
  const id = data?.assets.find(entry => entry.assetId === assetId)?.profileId ?? collection?.profileId;
  return data?.profiles.find(profile => profile.id === id);
}

export function sameStamp(a: ProductionStamp | null | undefined, b: ProductionStamp | null | undefined): boolean {
  return !!a && !!b && a.version === b.version && a.sha256 === b.sha256;
}

function digest(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) throw Error('Hash nội dung không hợp lệ.');
  return value;
}

function stamp(value: unknown): ProductionStamp {
  const v = dataObject(value, ['version', 'sha256'], 'Phiên bản sản xuất');
  return { version: dataNumber(v.version, 1, 1_000_000, 'Phiên bản', true), sha256: digest(v.sha256) };
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (!allowed.includes(value as T)) throw Error(`${label} phải là một trong: ${allowed.join(', ')}.`);
  return value as T;
}

function readNightPalette(value: unknown): [number, number][] {
  const pairs = dataArray(value, 0, productionLimits.nightColours, 'Bảng màu đêm').map(raw => {
    const pair = dataArray(raw, 2, 2, 'Cặp màu đêm');
    return [dataNumber(pair[0], 0, 0xffffffff, 'Màu ngày', true), dataNumber(pair[1], 0, 0xffffffff, 'Màu đêm', true)] as [number, number];
  });
  dataUnique(pairs.map(([day]) => String(day)), 'Bảng màu đêm');
  return pairs;
}

/** Night copy of packed RGBA pixels. Fully transparent pixels pass; any other colour must be in the palette. */
export function nightPixels(rgba: Uint32Array, palette: readonly [number, number][], label: string): Uint32Array {
  const map = new Map(palette);
  return rgba.map(pixel => {
    if ((pixel & 255) === 0) return pixel;
    const night = map.get(pixel);
    if (night === undefined) throw Error(`${label}: màu #${pixel.toString(16).padStart(8, '0')} chưa có trong bảng màu đêm.`);
    return night;
  });
}

function optionalObject(value: unknown, required: string[], optional: string[], label: string) {
  const present = value && typeof value === 'object' ? optional.filter(key => Object.hasOwn(value, key)) : [];
  return dataObject(value, [...required, ...present], label);
}

function isExportId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,39}$/.test(value) &&
    !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(value) && !value.endsWith('-draft');
}

export function readExportId(value: unknown): string {
  if (!isExportId(value)) throw Error(`Mã xuất “${typeof value === 'string' ? value : ''}” không hợp lệ.`);
  return value;
}

function readOrigin(value: unknown): ProductionOrigin {
  const v = dataObject(value, ['source', 'author', 'license', 'note'], 'Nguồn gốc');
  const license = v.license as ProductionLicense;
  if (!productionLicenses.includes(license)) throw Error('Giấy phép không hợp lệ.');
  function field(raw: unknown, limit: number, label: string, multiline = false): string {
    if (typeof raw !== 'string' || raw.length > limit || /\p{Cc}/u.test(multiline ? raw.replaceAll('\n', '') : raw)) {
      throw Error(`${label} tối đa ${limit} ký tự và không được chứa ký tự điều khiển.`);
    }
    return raw;
  }
  return { source: field(v.source, 200, 'Nguồn'), author: field(v.author, 200, 'Tác giả'), license, note: field(v.note, 1000, 'Ghi chú', true) };
}

interface ExportOwner { id: string; name: string; groupId: string }

function exportIdConflict(id: string, a: ExportOwner, b: ExportOwner): never {
  throw Error(`Mã xuất “${id}” bị trùng giữa “${a.name}” (${a.id}) và “${b.name}” (${b.id}).`);
}

function indexExportIds<T>(rows: readonly T[], ownerOf: (row: T) => ExportOwner, idOf: (row: T) => string | undefined) {
  const byGroup = new Map<string, string>(), byExportId = new Map<string, ExportOwner>();
  for (const row of rows) {
    const raw = idOf(row);
    if (raw === undefined) continue;
    const id = readExportId(raw), owner = ownerOf(row), groupId = owner.groupId;
    const previous = byGroup.get(groupId), other = byExportId.get(id);
    if (previous !== undefined && previous !== id) throw Error(`Nhóm “${groupId}” có hai mã xuất “${previous}” và “${id}”.`);
    if (other && other.groupId !== groupId) exportIdConflict(id, owner, other);
    byGroup.set(groupId, id);
    byExportId.set(id, owner);
  }
  return { byGroup, byExportId };
}

function assetExportOwners(doc: PixelDocument): ExportOwner[] {
  return doc.assets.map(({ id, name }) => ({ id, name, groupId: getAssetLibraryInfo(doc, id).groupId }));
}

function collectionExportOwner({ id, name }: AssetCollection): ExportOwner {
  return { id, name, groupId: id };
}

function readLink(value: unknown, assetId: (raw: unknown) => string): SceneLink {
  const v = optionalObject(value, ['sceneId', 'placementId'], ['itemId'], 'Nối cửa');
  return { sceneId: dataId(v.sceneId, 'ID cảnh đích'), placementId: dataId(v.placementId, 'ID nơi ra'), ...(Object.hasOwn(v, 'itemId') && { itemId: assetId(v.itemId) }) };
}

export function validateProduction(value: unknown, doc?: PixelDocument, maps = doc?.studio?.mapIndex): Production {
  if (!value || typeof value !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    throw Error('Production: phải là object thuần.');
  }
  const rawObj = value as Record<string, unknown>;
  const allowedKeys = new Set(['version', 'assets', 'profiles', 'collections', 'scenes', 'nativeScenes', 'sounds', 'cues']);
  const requiredKeys = ['version', 'assets', 'profiles', 'collections', 'scenes'] as const;
  for (const key of Reflect.ownKeys(rawObj)) {
    if (typeof key !== 'string' || !allowedKeys.has(key)) throw Error('Production: thuộc tính không được hỗ trợ.');
  }
  for (const req of requiredKeys) {
    if (!Object.hasOwn(rawObj, req)) throw Error(`Production: thiếu thuộc tính ${req}.`);
  }
  const coreInput = { version: rawObj.version, assets: rawObj.assets, profiles: rawObj.profiles, collections: rawObj.collections, scenes: rawObj.scenes };
  const input = dataObject(coreInput, ['version', 'assets', 'profiles', 'collections', 'scenes'], 'Production');
  if (input.version !== 1) throw Error('Phiên bản Production không được hỗ trợ.');
  const ids = doc && new Set(doc.assets.map(asset => asset.id));
  const assetId = (raw: unknown) => {
    const id = dataId(raw, 'ID asset');
    if (ids && !ids.has(id)) throw Error('Asset còn được Production Workspace tham chiếu hoặc không tồn tại.');
    return id;
  };
  const profiles = dataArray(input.profiles, 0, 32, 'Style Profiles').map(raw => {
    const v = optionalObject(raw, ['id', 'name', 'direction', 'view', 'pixelScale', 'lockPalette'], ['nightPalette'], 'Style Profile');
    const direction = validateArtDirection(v.direction, doc), lockPalette = dataBoolean(v.lockPalette, 'Khóa palette');
    if (lockPalette && !direction.palette?.some(ink => ink & 255)) throw Error('Palette khóa cần ít nhất một màu nhìn thấy.');
    return { id: dataId(v.id, 'ID profile'), name: dataName(v.name, 'Tên profile'), direction, lockPalette,
      view: dataName(v.view, 'Hướng nhìn'), pixelScale: dataNumber(v.pixelScale, 1, 16, 'Pixel scale', true),
      ...(Object.hasOwn(v, 'nightPalette') && { nightPalette: readNightPalette(v.nightPalette) }) };
  });
  const profileIds = new Set(dataUnique(profiles.map(p => p.id), 'Style Profiles'));
  const profileId = (raw: unknown) => {
    if (raw === null) return null;
    const id = dataId(raw, 'ID profile');
    if (!profileIds.has(id)) throw Error('Profile đang được tham chiếu hoặc không tồn tại.');
    return id;
  };
  const assets = dataArray(input.assets, 0, 1000, 'Danh mục asset').map((raw): ProductionAsset => {
    const v = optionalObject(raw, ['assetId', 'kind', 'profileId', 'approved'], ['exportId', 'ppu', 'origin', 'iconId'], 'Asset sản xuất');
    if (!productionKinds.includes(v.kind as ProductionKind)) throw Error('Loại asset sản xuất không hợp lệ.');
    return { assetId: assetId(v.assetId), kind: v.kind as ProductionKind, profileId: profileId(v.profileId), approved: v.approved === null ? null : stamp(v.approved),
      ...(Object.hasOwn(v, 'exportId') && { exportId: readExportId(v.exportId) }),
      ...(Object.hasOwn(v, 'ppu') && { ppu: dataNumber(v.ppu, 1, 512, 'PPU', true) }),
      ...(Object.hasOwn(v, 'origin') && { origin: readOrigin(v.origin) }),
      ...(Object.hasOwn(v, 'iconId') && { iconId: assetId(v.iconId) }) };
  });
  const collections = dataArray(input.collections, 0, 64, 'Collections').map((raw): AssetCollection => {
    const v = optionalObject(raw, ['id', 'name', 'profileId', 'assets'], ['exportId', 'cues'], 'Collection');
    if (Object.hasOwn(v, 'cues') && v.cues !== true) throw Error('Collection: cues chỉ nhận true.');
    return { id: dataId(v.id, 'ID collection'), name: dataName(v.name, 'Tên collection'), profileId: profileId(v.profileId),
      assets: dataUnique(dataArray(v.assets, 0, 256, 'Thành viên collection').map(assetId), 'Thành viên collection'),
      ...(Object.hasOwn(v, 'exportId') && { exportId: readExportId(v.exportId) }), ...(v.cues === true && { cues: true as const }) };
  });
  const scenes = dataArray(input.scenes, 0, 32, 'Scenes').map(raw => {
    const v = optionalObject(raw, ['id', 'name', 'mapId', 'mapSha256', 'placements'], ['backdrop', 'time'], 'Cảnh game');
    const mapId = dataId(v.mapId, 'ID map');
    if (doc && !(maps && Object.hasOwn(maps, mapId))) throw Error('Bản đồ còn được cảnh tham chiếu hoặc không tồn tại.');
    const placements = dataArray(v.placements, 0, productionLimits.scenePlacements, 'Bố trí cảnh').map(rawPlacement => {
      const p = optionalObject(rawPlacement, ['id', 'assetId', 'tagId', 'x', 'y', 'stamp'], ['front', 'role', 'range', 'accessories', 'link'], 'Sprite trong cảnh');
      if (!Object.hasOwn(p, 'role') && (Object.hasOwn(p, 'range') || Object.hasOwn(p, 'accessories'))) throw Error('Tầm đi và phụ kiện cần vai trò npc hoặc creature.');
      if (Object.hasOwn(p, 'role') && Object.hasOwn(p, 'link')) throw Error('Nhân vật có vai trò không làm cửa nối được.');
      return { id: dataId(p.id, 'ID bố trí'), assetId: assetId(p.assetId), stamp: stamp(p.stamp),
        ...(p.front === undefined ? {} : { front: dataBoolean(p.front, 'Lớp trước') }),
        tagId: p.tagId === null ? null : dataId(p.tagId, 'ID tag'), x: dataNumber(p.x, -4096, 8192, 'X', true), y: dataNumber(p.y, -4096, 8192, 'Y', true),
        ...(Object.hasOwn(p, 'role') && { role: oneOf(p.role, actorRoles, 'Vai trò') }),
        ...(Object.hasOwn(p, 'range') && { range: dataNumber(p.range, 0, 4096, 'Tầm đi', true) }),
        ...(Object.hasOwn(p, 'accessories') && { accessories: dataArray(p.accessories, 1, productionLimits.accessories, 'Phụ kiện').map(raw => {
          const a = dataObject(raw, ['assetId', 'stamp', 'tagId', 'point'], 'Phụ kiện');
          return { assetId: assetId(a.assetId), stamp: stamp(a.stamp), tagId: a.tagId === null ? null : dataId(a.tagId, 'ID tag'), point: dataId(a.point, 'Tên điểm') };
        }) }),
        ...(Object.hasOwn(p, 'link') && { link: readLink(p.link, assetId) }) };
    });
    dataUnique(placements.map(p => p.id), 'Bố trí cảnh');
    const backdrop = Object.hasOwn(v, 'backdrop') ? dataArray(v.backdrop, 0, productionLimits.backdropLayers, 'Nền cảnh').map(rawLayer => {
      const b = optionalObject(rawLayer, ['assetId', 'stamp', 'tagId', 'factor', 'y'], ['drift', 'front', 'only', 'weather'], 'Lớp nền');
      return { assetId: assetId(b.assetId), stamp: stamp(b.stamp), tagId: b.tagId === null ? null : dataId(b.tagId, 'ID tag'),
        factor: dataNumber(b.factor, 0, 1, 'Hệ số cuộn'), y: dataNumber(b.y, -4096, 8192, 'Y', true),
        ...(Object.hasOwn(b, 'drift') && { drift: dataNumber(b.drift, -256, 256, 'Tốc độ trôi') }),
        ...(Object.hasOwn(b, 'front') && { front: dataBoolean(b.front, 'Lớp trước') }),
        ...(Object.hasOwn(b, 'only') && { only: oneOf(b.only, ['day', 'night'] as const, 'Chỉ hiện') }),
        ...(Object.hasOwn(b, 'weather') && { weather: oneOf(b.weather, ['rain'] as const, 'Thời tiết') }) };
    }) : undefined;
    return { id: dataId(v.id, 'ID cảnh'), name: dataName(v.name, 'Tên cảnh'), mapId, mapSha256: digest(v.mapSha256), placements,
      ...(backdrop && { backdrop }), ...(Object.hasOwn(v, 'time') && { time: oneOf(v.time, ['day', 'night'] as const, 'Thời điểm') }) };
  });
  dataUnique(assets.map(a => a.assetId), 'Danh mục asset');
  const kinds = new Map(assets.map(a => [a.assetId, a.kind]));
  for (const { kind, iconId } of assets) if (iconId !== undefined && (kind !== 'item' || kinds.get(iconId) !== 'ui')) {
    throw Error('Icon cần là asset loại Giao diện và chỉ gắn vào Vật phẩm. Gỡ icon trước khi đổi loại.');
  }
  dataUnique(collections.map(c => c.id), 'Collections');
  if (doc) {
    const owners = new Map(assetExportOwners(doc).map(owner => [owner.id, owner]));
    indexExportIds(assets, row => owners.get(row.assetId)!, row => row.exportId);
  }
  indexExportIds(collections, collectionExportOwner, row => row.exportId);
  dataUnique(scenes.map(s => s.id), 'Scenes');
  for (const scene of scenes) for (const { id, assetId, link } of scene.placements as ScenePlacement[]) if (link) {
    const target = scenes.find(s => s.id === link.sceneId)?.placements.find(p => p.id === link.placementId) as ScenePlacement | undefined;
    if (!target) throw Error(`Cửa “${id}” của cảnh “${scene.name}” dẫn tới nơi không còn. Gỡ hoặc đổi nối cửa trước.`);
    if (link.sceneId === scene.id) throw Error(`Cửa “${id}” của cảnh “${scene.name}” cần dẫn sang một cảnh khác.`);
    for (const end of [assetId, target.assetId]) if (target.role || !isDoorKind(kinds.get(end) ?? (doc && productionKind(doc, end)))) throw Error(`Cửa “${id}” của cảnh “${scene.name}” và nơi nó dẫn tới cần là đạo cụ. Gỡ nối cửa trước khi đổi loại.`);
    if (link.itemId !== undefined && kinds.get(link.itemId) !== 'item') throw Error('Chìa của cửa cần là asset loại Vật phẩm. Gỡ khỏi cửa trước khi đổi loại.');
  }
  const nativeScenes = rawObj.nativeScenes !== undefined
    ? dataArray(rawObj.nativeScenes, 0, MAX_NATIVE_SCENES, 'Native Scenes').map(entry =>
        validateNativeSceneRecord(entry, doc, doc?.studio?.resources, profileIds))
    : undefined;
  if (nativeScenes) dataUnique(nativeScenes.map(ns => ns.id), 'Native Scenes');
  const sounds = rawObj.sounds === undefined ? undefined : dataArray(rawObj.sounds, 0, soundLimits.sounds, 'Kho tiếng').map((raw): ProductionSound => {
    const v = dataObject(raw, ['id', 'name', 'sha256', 'samples', 'loop', 'approved', 'origin'], 'Tiếng');
    return { id: readExportId(v.id), name: dataName(v.name, 'Tên tiếng'), sha256: digest(v.sha256), samples: dataNumber(v.samples, 1, soundRate * soundLimits.seconds, 'Số mẫu', true),
      loop: dataBoolean(v.loop, 'Lặp liền'), approved: v.approved === null ? null : digest(v.approved), origin: readOrigin(v.origin) };
  });
  if (sounds) dataUnique(sounds.map(s => s.id), 'Kho tiếng');
  const cues = rawObj.cues === undefined ? undefined : readCues(rawObj.cues, assetId, new Map(sounds?.map(s => [s.id, s])));
  for (const { effectId } of cues ?? []) if (effectId !== undefined && kinds.get(effectId) !== 'vfx') throw Error('Hiệu ứng trong bảng nối cần là asset loại Hiệu ứng. Gỡ khỏi bảng nối trước khi đổi loại.');
  return { version: 1, assets, profiles, collections, scenes, ...(nativeScenes !== undefined && { nativeScenes }), ...(sounds && { sounds }), ...(cues && { cues }) };
}

function generateExportId(name: string, taken: Set<string>): string {
  const slug = name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'asset';
  for (let count = 1; ; count++) {
    const suffix = count === 1 ? '' : `-${count}`;
    const id = slug.slice(0, 40 - suffix.length).replace(/-$/, '') + suffix;
    if (isExportId(id) && !taken.has(id)) return id;
  }
}

function resolveIds(
  selectedIds: readonly string[], owners: readonly ExportOwner[],
  { byGroup, byExportId }: ReturnType<typeof indexExportIds>, claims: readonly ExportIdClaim[],
  label: string,
): Map<string, string> {
  const byId = new Map(owners.map(owner => [owner.id, owner]));
  const groupOwners = new Map(owners.map(owner => [owner.groupId, owner]));
  const newest = new Map<string, string>(), claimed = new Map<string, ExportOwner[]>();
  for (const claim of claims) {
    const matches = claimed.get(claim.exportId) ?? [];
    for (const key of claim.owners) {
      for (const owner of [byId.get(key), groupOwners.get(key)]) {
        if (!owner) continue;
        if (!newest.has(owner.groupId)) newest.set(owner.groupId, claim.exportId);
        matches.push(owner);
      }
    }
    claimed.set(claim.exportId, matches);
  }
  const selected = new Map<string, ExportOwner>();
  for (const id of selectedIds) {
    const owner = byId.get(id);
    if (!owner) throw Error(`${label} “${id}” không tồn tại.`);
    const previous = selected.get(owner.groupId);
    if (previous) throw Error(`“${previous.name}” (${previous.id}) và “${owner.name}” (${owner.id}) thuộc cùng nhóm phiên bản.`);
    selected.set(owner.groupId, owner);
  }
  const taken = new Set([...byExportId.keys(), ...claimed.keys()]);
  const resolved = new Map<string, string>();
  for (const owner of selected.values()) {
    const known = byGroup.get(owner.groupId) ?? newest.get(owner.groupId);
    const exportId = known === undefined ? generateExportId(owner.name, taken) : readExportId(known);
    const conflict = [byExportId.get(exportId), ...(claimed.get(exportId) ?? [])]
      .find(other => other && other.groupId !== owner.groupId);
    if (conflict) exportIdConflict(exportId, owner, conflict);
    taken.add(exportId);
    resolved.set(owner.id, exportId);
  }
  return resolved;
}

export function resolveExportIds(doc: PixelDocument, assetIds: readonly string[], claims: readonly ExportIdClaim[] = []): Map<string, string> {
  const owners = assetExportOwners(doc), byId = new Map(owners.map(owner => [owner.id, owner]));
  const rows = (doc.studio?.production?.assets ?? []).filter(row => byId.has(row.assetId));
  const index = indexExportIds(rows, row => byId.get(row.assetId)!, row => row.exportId);
  return resolveIds(assetIds, owners, index, claims, 'Asset');
}

export function resolveCollectionExportId(doc: PixelDocument, collectionId: string, claims: readonly ExportIdClaim[] = []): string {
  const rows = doc.studio?.production?.collections ?? [];
  const index = indexExportIds(rows, collectionExportOwner, row => row.exportId);
  return resolveIds([collectionId], rows.map(collectionExportOwner), index, claims, 'Collection').get(collectionId)!;
}

export function withExportIds(
  doc: PixelDocument, resolved: ReadonlyMap<string, string>, collectionId?: string, collectionExportId?: string,
): Production {
  const data = doc.studio?.production ?? emptyProduction();
  const groupIds = new Map([...resolved].map(([id, exportId]) => [getAssetLibraryInfo(doc, id).groupId, exportId]));
  const assets = new Map(data.assets.map(row => [row.assetId, row]));
  for (const { id, groupId } of assetExportOwners(doc)) {
    const exportId = groupIds.get(groupId);
    if (exportId === undefined) continue;
    const row = assets.get(id) ?? { assetId: id, kind: productionKind(doc, id), profileId: null, approved: null };
    assets.set(id, { ...row, exportId });
  }
  const collections = data.collections.map(row => row.id === collectionId && collectionExportId !== undefined
    ? { ...row, exportId: collectionExportId } : row);
  return { ...data, assets: [...assets.values()], collections };
}

export interface AssetDependency {
  kind: 'asset' | 'profile' | 'tileset' | 'map' | 'scene' | 'collection' | 'nativeScene' | 'cue';
  id: string;
  name: string;
}

export function assetDependencies(doc: PixelDocument, id: string, collectionId?: string): { uses: AssetDependency[]; usedBy: AssetDependency[] } {
  const uses: AssetDependency[] = [], usedBy: AssetDependency[] = [];
  const studio = doc.studio, data = studio?.production, profile = productionProfile(doc, id, collectionId);
  if (profile) {
    uses.push({ kind: 'profile', id: profile.id, name: profile.name });
    const refs = new Set(profile.direction.references?.map(ref => ref.assetId));
    for (const asset of doc.assets) {
      if (refs.has(asset.id)) uses.push({ kind: 'asset', id: asset.id, name: asset.name });
    }
  }
  for (const row of data?.assets ?? []) {
    if (row.iconId === undefined || (row.assetId !== id && row.iconId !== id)) continue;
    const other = doc.assets.find(asset => asset.id === (row.assetId === id ? row.iconId : row.assetId));
    if (other) (row.assetId === id ? uses : usedBy).push({ kind: 'asset', id: other.id, name: other.name });
  }
  const used = (data?.cues ?? []).filter(cue => cue.effectId === id);
  if (used.length) usedBy.push({ kind: 'cue', id: 'cues', name: [...new Set(used.map(cue => cue.event))].join(', ') });
  const tilesets = new Set<string>(), maps = new Set<string>();
  for (const row of Object.values(studio?.tilesets ?? {})) {
    if (row.assetId !== id) continue;
    tilesets.add(row.id);
    usedBy.push({ kind: 'tileset', id: row.id, name: row.name });
  }
  for (const row of Object.values(studio?.mapIndex ?? {})) {
    if (![...row.layers, ...(row.stamps ?? [])].some(part => tilesets.has(part.tilesetId))) continue;
    maps.add(row.id);
    usedBy.push({ kind: 'map', id: row.id, name: row.name });
  }
  for (const row of data?.scenes ?? []) {
    if (maps.has(row.mapId) || sceneAssetRefs(row).some(ref => ref.assetId === id) || sceneKeyItems(row).includes(id)) usedBy.push({ kind: 'scene', id: row.id, name: row.name });
  }
  for (const row of data?.collections ?? []) {
    if (row.assets.includes(id)) usedBy.push({ kind: 'collection', id: row.id, name: row.name });
  }
  for (const row of data?.profiles ?? []) {
    if (row.direction.references?.some(ref => ref.assetId === id)) usedBy.push({ kind: 'profile', id: row.id, name: row.name });
  }
  for (const row of data?.nativeScenes ?? []) {
    const { actorOverrides, propOverrides } = row.studioState;
    if ([...Object.values(actorOverrides), ...Object.values(propOverrides)].some(override => override.assetId === id)) {
      usedBy.push({ kind: 'nativeScene', id: row.id, name: row.name });
    }
  }
  const sort = (a: AssetDependency, b: AssetDependency) => a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id);
  return { uses: uses.sort(sort), usedBy: usedBy.sort(sort) };
}

export function publishable(
  doc: PixelDocument, assetId: string, statuses: Readonly<Partial<Record<string, ProductionCatalog['assets'][string]['status']>>>, collectionId?: string,
): { publishable: boolean; reasons: string[] } {
  const assets = new Map(doc.assets.map(asset => [asset.id, asset]));
  const licenses = new Map(doc.studio?.production?.assets.map(row => [row.assetId, row.origin?.license]));
  const reasons: string[] = [];
  // The set visits newly added references once, including in cycles.
  const pending = new Set([assetId]);
  for (const id of pending) {
    const asset = assets.get(id);
    if (!asset) {
      reasons.push(`Asset “${id}” không tồn tại.`);
      continue;
    }
    const label = `“${asset.name}”`;
    const status = statuses[id], license = licenses.get(id) ?? 'unknown';
    if (status !== 'approved') reasons.push(`${label} ${status === 'stale' ? 'đã đổi sau khi duyệt' : 'chưa được duyệt'}.`);
    if (license === 'unknown') reasons.push(`${label} có giấy phép chưa rõ.`);
    if (license === 'private') reasons.push(`${label} có giấy phép riêng tư.`);
    if (license === 'other') reasons.push(`Chủ dự án cần xác nhận giấy phép của ${label}.`);
    for (const ref of productionProfile(doc, id, collectionId)?.direction.references ?? []) pending.add(ref.assetId);
    for (const ref of withIcons(doc.studio?.production, [id])) pending.add(ref);
  }
  return { publishable: reasons.length === 0, reasons };
}
