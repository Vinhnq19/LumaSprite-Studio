import { renderRigPoseIntoAssetFrame } from '../../rig/animator.ts';
import { MANNEQUIN_LAYERS, rigGroundYForHeight, type RigDirection } from '../../rig/mannequin.ts';
import { registerTileset, setTileCollision, setTileDisplay } from '../map-commands.ts';
import { buildMistfenProp } from '../mistfen-props.ts';
import { terrainSlot } from '../terrain.ts';
import type { ActionClip, AssetMetadata, FrameBox, FramePoint } from '../types.ts';
import { KNIGHT_20_PALETTE } from '../../workbench/palette-snapper.ts';
import {
  celFor,
  composite,
  newAsset,
  newLayer,
  uid,
  type AnimationTag,
  type PixelAsset,
  type PixelDocument,
  type PixelFrame,
  type PixelLayer,
} from './model.ts';
import { defaultPalette } from './palette.ts';
import { BOG_TOAD, FERRYMAN, HAND_LAMP, MISTFEN_GRASS, type SampleActor, type SamplePicture } from './mistfen-samples.ts';
import { RANGER_CLIPS, RANGER_PALETTE, RANGER_SIZE } from './ranger-sample.ts';
import { SMITH_CLIPS, SMITH_PALETTE, SMITH_SIZE } from './smith-sample.ts';

export type StarterKitId =
  | 'ranger-96-side'
  | 'mannequin-64-4dir'
  | 'ferryman-64-side'
  | 'smith-64-side'
  | 'bog-toad-48-side'
  | 'mistfen-chest-32'
  | 'mistfen-grass-16';

export interface StarterKitMeta {
  id: StarterKitId;
  title: string;
  subtitle: string;
  category: 'character' | 'prop' | 'tileset';
  w: number;
  h: number;
  frameCount: number;
  layerCount: number;
  badge: string;
  description: string;
  /** Still available to agents and exporters, but not shown on the shelf. */
  hidden?: true;
}

export const STARTER_KITS: readonly StarterKitMeta[] = [
  {
    id: 'ranger-96-side',
    title: 'Forest Ranger · 96×64',
    subtitle: `Nhìn ngang · ${RANGER_CLIPS.length} clip hoàn chỉnh`,
    category: 'character',
    w: RANGER_SIZE.w,
    h: RANGER_SIZE.h,
    frameCount: RANGER_CLIPS.reduce((n, clip) => n + clip.frames.length, 0),
    layerCount: 1,
    badge: `96×64 · ${RANGER_CLIPS.length} clip`,
    description: 'Nhân vật đã duyệt của dự án: idle, run, jump, attack, hurt, death, crouch, dash, slide. Không thuộc bộ CC0.',
  },
  {
    id: 'mannequin-64-4dir',
    title: 'Hiệp Sĩ Chuẩn 3/4 · 64×64',
    subtitle: '4 hướng · 10 layer tách khớp',
    category: 'character',
    w: 64,
    h: 64,
    frameCount: 4,
    layerCount: 10,
    badge: '64×64 · 4 hướng',
    description: 'Khuôn Hiệp Sĩ chuẩn top-down 3/4 (42px + khoảng trống smear), tách sẵn áo choàng, giáp, khiên, vũ khí & layer polish.',
    hidden: true,
  },
  {
    id: 'ferryman-64-side',
    title: 'Ông Lái Đò · 64×64',
    subtitle: 'Nhìn ngang · 3 clip, đèn cầm tay',
    category: 'character',
    w: FERRYMAN.w,
    h: FERRYMAN.h,
    frameCount: FERRYMAN.clips.reduce((n, clip) => n + clip.frames.length, 0),
    layerCount: 3,
    badge: '64×64 · 3 clip',
    description: 'NPC của đầm Mistfen: đứng, đi và nói. Có sẵn điểm chân, điểm tay và sự kiện bước chân cho Unity.',
  },
  {
    id: 'smith-64-side',
    title: 'Thợ Rèn Đầm · 64×64',
    subtitle: `Nhìn ngang · ${SMITH_CLIPS.length} clip, dáng thấp đậm`,
    category: 'character',
    w: SMITH_SIZE.w,
    h: SMITH_SIZE.h,
    frameCount: SMITH_CLIPS.reduce((n, clip) => n + clip.frames.length, 0),
    layerCount: 1,
    badge: `64×64 · ${SMITH_CLIPS.length} clip`,
    description: 'Đứng thở, chạy và nhảy. Tay chân dựng theo khớp nên búa và vai đi liền nhau qua từng khung.',
  },
  {
    id: 'bog-toad-48-side',
    title: 'Cóc Đầm · 48×40',
    subtitle: 'Sinh vật · 3 clip, hộp trúng đòn',
    category: 'character',
    w: BOG_TOAD.w,
    h: BOG_TOAD.h,
    frameCount: BOG_TOAD.clips.reduce((n, clip) => n + clip.frames.length, 0),
    layerCount: 1,
    badge: '48×40 · 3 clip',
    description: 'Nhảy, trúng đòn và gục. Quãng nhảy chia theo từng khung nên chân không trượt khi chạm đất.',
  },
  {
    id: 'mistfen-chest-32',
    title: 'Rương Đầm Lầy · 32×32',
    subtitle: '4 trạng thái · 4 layer',
    category: 'prop',
    w: 32,
    h: 32,
    frameCount: 4,
    layerCount: 4,
    badge: '32×32 · 4 khung',
    description: 'Đóng, đang mở, đầy và rỗng. Trạng thái nối sẵn với nhau, bấm một phím là mở trong Unity.',
  },
  {
    id: 'mistfen-grass-16',
    title: 'Đất Phủ Cỏ · 16×16',
    subtitle: '48 ô · tự ghép cạnh và góc',
    category: 'tileset',
    w: MISTFEN_GRASS.w,
    h: MISTFEN_GRASS.h,
    frameCount: 1,
    layerCount: 1,
    badge: 'Ô 16×16 · 48 ô',
    description: 'Tileset đã đăng ký sẵn: mở Bản đồ là vẽ được ngay, ô tự chọn cạnh, có va chạm.',
  },
];

// Curated 32-color LumaSprite craft palette (0xRRGGBBAA).
export const LUMASPRITE_KIT_PALETTE: number[] = [
  0x141820ff, 0x242c3aff, 0x3b475cff, 0x5f718cff,
  0x94a3b8ff, 0xcbd5e1ff, 0xf1f5f9ff, 0x1e1416ff,
  0x4a2c2aff, 0x7c4a3aff, 0xb87654ff, 0xe8b48aff,
  0xfce0c2ff, 0x1b2e26ff, 0x295240ff, 0x3f7d5cff,
  0x6ee7b7ff, 0xa7f3d0ff, 0x1c2742ff, 0x2f4574ff,
  0x4b6ea8ff, 0x7aa6e0ff, 0x422414ff, 0x7c441dff,
  0xc47b27ff, 0xfbbf24ff, 0xfef08aff, 0x3f1b24ff,
  0x7a2b38ff, 0xc2495bff, 0xf472b6ff, 0x00000088,
];

function createLayeredAsset(
  name: string,
  w: number,
  h: number,
  layerNames: string[],
  framesSpec: { duration: number; tag?: string }[],
  pivotY: number,
): { asset: PixelAsset; layersByName: Record<string, PixelLayer>; frames: PixelFrame[] } {
  const frames: PixelFrame[] = framesSpec.map(spec => ({ id: uid(), duration: spec.duration }));
  const layers: PixelLayer[] = layerNames.map(layerName => newLayer(layerName, 'image'));
  const layersByName: Record<string, PixelLayer> = {};
  for (const layer of layers) layersByName[layer.name] = layer;

  const tags: AnimationTag[] = [];
  framesSpec.forEach((spec, index) => {
    if (spec.tag) {
      tags.push({
        id: uid(),
        name: spec.tag,
        from: frames[index].id,
        to: frames[index].id,
        direction: 'forward',
        loop: true,
      });
    }
  });

  const asset: PixelAsset = {
    id: uid(),
    name,
    w,
    h,
    palette: [...new Set([...KNIGHT_20_PALETTE, ...LUMASPRITE_KIT_PALETTE, ...defaultPalette])].slice(0, 256),
    layers,
    frames,
    cels: {},
    tags,
    metadata: { pivot: { x: 0.5, y: pivotY / h } },
  };
  return { asset, layersByName, frames };
}

/** Draws a run list: '.' is transparent, a letter is a palette colour, a number repeats it. */
function paintRuns(data: Uint32Array, text: string, palette: readonly number[]): void {
  let at = 0;
  for (const [, key, run] of text.matchAll(/([.a-zA-Z])(\d*)/g)) {
    const n = Number(run || 1), code = key.charCodeAt(0);
    if (key !== '.') data.fill(palette[code >= 97 ? code - 97 : code - 65 + 26], at, at + n);
    at += n;
  }
}

/** A sample with one layer and one tag per clip. */
function buildClipSample(name: string, layerName: string, size: typeof RANGER_SIZE | typeof SMITH_SIZE, palette: readonly number[], clips: typeof RANGER_CLIPS | typeof SMITH_CLIPS): PixelAsset {
  const { w, h, pivot } = size;
  const layer = newLayer(layerName, 'image');
  const asset: PixelAsset = {
    id: uid(), name, w, h, palette: [...palette], layers: [layer], frames: [], cels: {}, tags: [],
    metadata: { pivot: { x: pivot[0] / w, y: pivot[1] / h } },
  };
  for (const clip of clips) {
    const frames: PixelFrame[] = clip.ms.map(duration => ({ id: uid(), duration }));
    asset.frames.push(...frames);
    asset.tags.push({ id: uid(), name: clip.name, from: frames[0].id, to: frames.at(-1)!.id, direction: 'forward', loop: clip.loop });
    clip.frames.forEach((text, i) => {
      paintRuns(celFor(asset, layer.id, frames[i].id, true)!.data!, text, palette);
    });
  }
  return asset;
}

/** One tag per action, with the points, boxes, events and distances the Unity actor reads. `held` hangs on the "hand" point, on a layer before or behind the body. */
function buildSampleActor(sample: SampleActor, held?: SamplePicture): PixelAsset {
  const { name, w, h, pivot, palette } = sample;
  const body = newLayer(name, 'image'), behind = newLayer('Đèn sau thân', 'image'), before = newLayer('Đèn trước thân', 'image');
  const events: NonNullable<AssetMetadata['events']> = [], points: FramePoint[] = [], boxes: FrameBox[] = [], actions: ActionClip[] = [];
  const asset: PixelAsset = {
    id: uid(), name, w, h, palette: [...new Set([...palette, ...held?.palette ?? []])], layers: held ? [behind, body, before] : [body],
    frames: [], cels: {}, tags: [], metadata: { pivot: { x: pivot[0] / w, y: pivot[1] / h }, events, points, ...(sample.clips.some(c => c.frames.some(f => f.boxes)) && { boxes }), actions },
  };
  for (const clip of sample.clips) {
    const frames: PixelFrame[] = clip.frames.map(({ ms }) => ({ id: uid(), duration: ms })), first = asset.frames.length;
    asset.frames.push(...frames);
    const tag: AnimationTag = { id: uid(), name: clip.action[0].toUpperCase() + clip.action.slice(1), from: frames[0].id, to: frames.at(-1)!.id, direction: 'forward', loop: clip.loop };
    asset.tags.push(tag);
    actions.push({ action: clip.action, tagId: tag.id, ...(clip.steps ? { steps: frames.map((f, i) => ({ frameId: f.id, px: clip.steps![i] })) } : clip.travelPx ? { travelPx: clip.travelPx } : {}) });
    clip.frames.forEach((source, i) => {
      const frameId = frames[i].id;
      paintRuns(celFor(asset, body.id, frameId, true)!.data!, source.px, palette);
      if (source.event) events.push({ frame: first + i, name: source.event });
      for (const [point, x, y, flag] of source.points) {
        points.push({ frameId, name: point, x, y, ...(flag && { [flag]: true }) });
        if (!held || point !== 'hand') continue;
        const ink = new Uint32Array(held.w * held.h), cel = celFor(asset, (flag === 'front' ? before : behind).id, frameId, true)!.data!;
        paintRuns(ink, held.px, held.palette);
        ink.forEach((p, n) => { if (p & 255) cel[(y + Math.floor(n / held.w)) * w + x - held.w / 2 + n % held.w] = p; });
      }
      for (const [kind, x, y, bw, bh] of source.boxes ?? []) boxes.push({ frameId, kind, x, y, w: bw, h: bh });
    });
  }
  return asset;
}

function buildMistfenGrass(): PixelAsset {
  const { w, h, palette, px } = MISTFEN_GRASS, asset = newAsset('Đất phủ cỏ Mistfen', w, h);
  asset.palette = [...palette];
  paintRuns(celFor(asset, asset.layers[0].id, asset.frames[0].id, true)!.data!, px, palette);
  return asset;
}

/** What the shelf shows of a tileset: a small piece of ground instead of the bare tile sheet. */
export function tilesetPreview(atlas: PixelAsset): { w: number; h: number; data: Uint32Array } {
  const ground = ['.......', '..##...', '######.', '######.', '.......'], size = 16, w = 7 * size, h = 5 * size, data = new Uint32Array(w * h);
  const sheet = composite(atlas, atlas.frames[0].id).data, at = (x: number, y: number) => ground[y]?.[x] === '#';
  ground.forEach((row, cy) => [...row].forEach((_, cx) => {
    if (!at(cx, cy)) return;
    const mask = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]].reduce((sum, [dx, dy], bit) => sum + (at(cx + dx, cy + dy) ? 1 << bit : 0), 0), slot = terrainSlot(mask);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++)
      data[(cy * size + y) * w + cx * size + x] = sheet[(Math.floor(slot / 8) * size + y) * atlas.w + slot % 8 * size + x];
  }));
  return { w, h, data };
}

export function buildStarterAsset(kitId: StarterKitId): PixelAsset {
  if (kitId === 'ranger-96-side') return buildClipSample('Forest Ranger', 'ranger', RANGER_SIZE, RANGER_PALETTE, RANGER_CLIPS);
  if (kitId === 'smith-64-side') return buildClipSample('Thợ rèn đầm', 'Thợ rèn đầm', SMITH_SIZE, SMITH_PALETTE, SMITH_CLIPS);
  if (kitId === 'ferryman-64-side') return buildSampleActor(FERRYMAN, HAND_LAMP);
  if (kitId === 'bog-toad-48-side') return buildSampleActor(BOG_TOAD);
  if (kitId === 'mistfen-chest-32') return buildMistfenProp('chest');
  if (kitId === 'mistfen-grass-16') return buildMistfenGrass();
  if (kitId !== 'mannequin-64-4dir') throw new Error(`Không tìm thấy mẫu: ${String(kitId)}`);
  const size = 64;
  const pivotY = rigGroundYForHeight(size);
  const dirs: { dir: RigDirection; tag: string }[] = [
    { dir: 'down', tag: 'idle-down' },
    { dir: 'up', tag: 'idle-up' },
    { dir: 'right', tag: 'idle-right' },
    { dir: 'left', tag: 'idle-left' },
  ];
  const { asset, layersByName, frames } = createLayeredAsset(
    'Hero Mannequin 64',
    size,
    size,
    [...MANNEQUIN_LAYERS],
    dirs.map(d => ({ duration: 160, tag: d.tag })),
    pivotY,
  );
  dirs.forEach((d, index) => {
    renderRigPoseIntoAssetFrame(asset, layersByName, frames[index].id, {
      dir: d.dir,
      handGrip: 'grip-angled',
      binaryShadow: true,
    });
  });
  return asset;
}

/** Files a character or tileset kit under its heading and makes a tileset ready to paint maps with; an asset with no entry is listed as an object. */
export function fileStarterAsset(doc: PixelDocument, asset: PixelAsset, kitId: StarterKitId): void {
  const category = STARTER_KITS.find(kit => kit.id === kitId)?.category;
  if (category === 'tileset') {
    const id = uid();
    registerTileset(doc, asset.id, asset.frames[0].id, 16, asset.name, id);
    // Tile 48 is a second plain soil tile that breaks up large areas.
    setTileCollision(doc, id, 48, 'solid');
    setTileDisplay(doc, id, 47, { variants: [{ tileId: 47, weight: 7 }, { tileId: 48, weight: 1 }] });
  }
  if (category !== 'character' && category !== 'tileset') return;
  doc.studio = { ...(doc.studio ?? { version: 1 }), library: { ...doc.studio?.library, [asset.id]: { kind: category, groupId: asset.id, version: 1 } } };
}

export function buildStarterDocument(kitId: StarterKitId, customName?: string): PixelDocument {
  const meta = STARTER_KITS.find(k => k.id === kitId);
  if (!meta) throw new Error(`Không tìm thấy mẫu: ${kitId}`);
  const asset = buildStarterAsset(kitId);
  const name = (customName?.trim() || meta.title).slice(0, 100);
  const doc: PixelDocument = {
    schemaVersion: 2,
    kind: 'pixel',
    id: uid(),
    name,
    revision: 1,
    assets: [asset],
  };
  fileStarterAsset(doc, asset, kitId);
  return doc;
}
