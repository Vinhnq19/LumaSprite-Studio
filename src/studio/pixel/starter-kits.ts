import { renderRigPoseIntoAssetFrame } from '../../rig/animator.ts';
import { MANNEQUIN_LAYERS, rigGroundYForHeight, type RigDirection } from '../../rig/mannequin.ts';
import { KNIGHT_20_PALETTE } from '../../workbench/palette-snapper.ts';
import {
  celFor,
  newLayer,
  uid,
  type AnimationTag,
  type PixelAsset,
  type PixelDocument,
  type PixelFrame,
  type PixelLayer,
} from './model.ts';
import { defaultPalette } from './palette.ts';
import { RANGER_CLIPS, RANGER_PALETTE, RANGER_SIZE } from './ranger-sample.ts';

export type StarterKitId =
  | 'ranger-96-side'
  | 'mannequin-64-4dir'
  | 'hero-48-4dir'
  | 'prop-lantern-32'
  | 'tileset-patch-48';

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
    id: 'hero-48-4dir',
    title: 'Hiệp Sĩ Gọn · 48×48',
    subtitle: '4 hướng · 10 layer tách khớp',
    category: 'character',
    w: 48,
    h: 48,
    frameCount: 4,
    layerCount: 10,
    badge: '48×48 · 4 hướng',
    description: 'Tỉ lệ gọn 31px cho NPC hoặc RPG cổ điển, giữ đầy đủ giáp vai, khiên và đường nếp 1px.',
  },
  {
    id: 'prop-lantern-32',
    title: 'Đạo Cụ Đèn Đá · 32×32',
    subtitle: '2 frame · Hiệu ứng sáng',
    category: 'prop',
    w: 32,
    h: 32,
    frameCount: 2,
    layerCount: 4,
    badge: '32×32 · 2 frame',
    description: 'Cột đèn gỗ–đá phủ bóng nguồn sáng trên-trái, tách riêng lớp ánh sáng nhấp nháy.',
  },
  {
    id: 'tileset-patch-48',
    title: 'Cụm Tile Địa Hình · 48×48',
    subtitle: 'Lưới 16×16 · 3 layer',
    category: 'tileset',
    w: 48,
    h: 48,
    frameCount: 1,
    layerCount: 3,
    badge: '48×48 · Lưới 16',
    description: 'Cụm 3×3 ô đất–cỏ–đá hữu cơ sẵn sàng tách thành autotile 16×16.',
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

function paintPixel(data: Uint32Array, w: number, h: number, x: number, y: number, color: number): void {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= w || iy >= h) return;
  data[iy * w + ix] = color >>> 0;
}

function fillRect(
  data: Uint32Array,
  w: number,
  h: number,
  x0: number,
  y0: number,
  rw: number,
  rh: number,
  color: number,
): void {
  for (let y = y0; y < y0 + rh; y++) {
    for (let x = x0; x < x0 + rw; x++) {
      paintPixel(data, w, h, x, y, color);
    }
  }
}

function fillEllipse(
  data: Uint32Array,
  w: number,
  h: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: number,
): void {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      if (nx * nx + ny * ny <= 1.0) {
        paintPixel(data, w, h, x, y, color);
      }
    }
  }
}

function addShadedBox(
  data: Uint32Array,
  w: number,
  h: number,
  x: number,
  y: number,
  bw: number,
  bh: number,
  outline: number,
  dark: number,
  mid: number,
  hi: number,
): void {
  fillRect(data, w, h, x, y, bw, bh, outline);
  if (bw > 2 && bh > 2) {
    fillRect(data, w, h, x + 1, y + 1, bw - 2, bh - 2, mid);
    fillRect(data, w, h, x + 1, y + 1, Math.max(1, bw - 3), 1, hi);
    fillRect(data, w, h, x + 1, y + 1, 1, Math.max(1, bh - 3), hi);
    fillRect(data, w, h, x + 1, y + bh - 2, bw - 2, 1, dark);
    fillRect(data, w, h, x + bw - 2, y + 1, 1, bh - 2, dark);
  }
}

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

function buildLanternPropAsset(): PixelAsset {
  const { asset, layersByName, frames } = createLayeredAsset(
    'Đèn Đá Luma',
    32,
    32,
    ['shadow', 'body', 'trim', 'glow'],
    [
      { duration: 240, tag: 'idle' },
      { duration: 240 },
    ],
    29,
  );
  const outline = 0x141820ff;
  const stoneDark = 0x242c3aff;
  const stoneMid = 0x5f718cff;
  const stoneHi = 0x94a3b8ff;
  const woodDark = 0x422414ff;
  const woodMid = 0x7c441dff;
  const woodHi = 0xc47b27ff;

  frames.forEach((f, idx) => {
    const shadow = celFor(asset, layersByName.shadow.id, f.id, true)!.data!;
    const body = celFor(asset, layersByName.body.id, f.id, true)!.data!;
    const trim = celFor(asset, layersByName.trim.id, f.id, true)!.data!;
    const glow = celFor(asset, layersByName.glow.id, f.id, true)!.data!;

    fillEllipse(shadow, 32, 32, 16, 28, 8, 3, 0x00000088);
    // Pedestal + post
    addShadedBox(body, 32, 32, 10, 23, 12, 6, outline, stoneDark, stoneMid, stoneHi);
    addShadedBox(body, 32, 32, 13, 13, 6, 11, outline, woodDark, woodMid, woodHi);
    // Lantern roof & bracket
    addShadedBox(trim, 32, 32, 9, 4, 14, 4, outline, stoneDark, stoneMid, stoneHi);
    addShadedBox(trim, 32, 32, 11, 8, 10, 6, outline, stoneDark, stoneMid, stoneHi);
    // Inner glowing core (pulses on frame 2)
    const coreColor = idx === 0 ? 0xfbbf24ff : 0xfef08aff;
    const haloColor = idx === 0 ? 0xc47b27ff : 0xfbbf24ff;
    fillRect(glow, 32, 32, 13, 9, 6, 4, haloColor);
    fillRect(glow, 32, 32, 14, 10, 4, 2, coreColor);
  });

  return asset;
}

function buildTilesetPatchAsset(): PixelAsset {
  const { asset, layersByName, frames } = createLayeredAsset(
    'Cụm Địa Hình 3×3',
    48,
    48,
    ['soil', 'turf', 'stones'],
    [{ duration: 100, tag: 'static' }],
    24,
  );
  const f = frames[0];
  const soil = celFor(asset, layersByName.soil.id, f.id, true)!.data!;
  const turf = celFor(asset, layersByName.turf.id, f.id, true)!.data!;
  const stones = celFor(asset, layersByName.stones.id, f.id, true)!.data!;

  fillRect(soil, 48, 48, 0, 0, 48, 48, 0x4a2c2aff);
  fillRect(soil, 48, 48, 2, 2, 44, 44, 0x7c4a3aff);

  // Organic grass island across 3x3 16px patch
  addShadedBox(turf, 48, 48, 4, 4, 40, 40, 0x1b2e26ff, 0x295240ff, 0x3f7d5cff, 0x6ee7b7ff);
  // Subtle organic turf tufts
  fillRect(turf, 48, 48, 11, 13, 3, 2, 0x6ee7b7ff);
  fillRect(turf, 48, 48, 29, 20, 4, 2, 0x6ee7b7ff);
  fillRect(turf, 48, 48, 18, 33, 3, 2, 0x295240ff);

  // Pebbles
  addShadedBox(stones, 48, 48, 8, 27, 5, 4, 0x141820ff, 0x3b475cff, 0x5f718cff, 0x94a3b8ff);
  addShadedBox(stones, 48, 48, 33, 10, 4, 4, 0x141820ff, 0x3b475cff, 0x5f718cff, 0x94a3b8ff);
  return asset;
}

function buildRangerAsset(): PixelAsset {
  const { w, h, pivot } = RANGER_SIZE;
  const layer = newLayer('ranger', 'image');
  const asset: PixelAsset = {
    id: uid(), name: 'Forest Ranger', w, h, palette: [...RANGER_PALETTE], layers: [layer], frames: [], cels: {}, tags: [],
    metadata: { pivot: { x: pivot[0] / w, y: pivot[1] / h } },
  };
  for (const clip of RANGER_CLIPS) {
    const frames: PixelFrame[] = clip.ms.map(duration => ({ id: uid(), duration }));
    asset.frames.push(...frames);
    asset.tags.push({ id: uid(), name: clip.name, from: frames[0].id, to: frames.at(-1)!.id, direction: 'forward', loop: clip.loop });
    clip.frames.forEach((text, i) => {
      const data = celFor(asset, layer.id, frames[i].id, true)!.data!;
      let at = 0;
      for (const [, key, run] of text.matchAll(/([.a-z])(\d*)/g)) {
        const n = Number(run || 1);
        if (key !== '.') data.fill(RANGER_PALETTE[key.charCodeAt(0) - 97], at, at + n);
        at += n;
      }
    });
  }
  return asset;
}

export function buildStarterAsset(kitId: StarterKitId): PixelAsset {
  if (kitId === 'ranger-96-side') return buildRangerAsset();
  if (kitId === 'mannequin-64-4dir' || kitId === 'hero-48-4dir') {
    const size = kitId === 'mannequin-64-4dir' ? 64 : 48;
    const pivotY = rigGroundYForHeight(size);
    const dirs: { dir: RigDirection; tag: string }[] = [
      { dir: 'down', tag: 'idle-down' },
      { dir: 'up', tag: 'idle-up' },
      { dir: 'right', tag: 'idle-right' },
      { dir: 'left', tag: 'idle-left' },
    ];
    const { asset, layersByName, frames } = createLayeredAsset(
      kitId === 'mannequin-64-4dir' ? 'Hero Mannequin 64' : 'Hero Mannequin 48',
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
  if (kitId === 'prop-lantern-32') return buildLanternPropAsset();
  return buildTilesetPatchAsset();
}

/** Files a character kit under "Nhân vật"; an asset with no entry is listed as an object. */
export function fileStarterAsset(doc: PixelDocument, asset: PixelAsset, kitId: StarterKitId): void {
  if (STARTER_KITS.find(kit => kit.id === kitId)?.category !== 'character') return;
  doc.studio = { ...(doc.studio ?? { version: 1 }), library: { ...doc.studio?.library, [asset.id]: { kind: 'character', groupId: asset.id, version: 1 } } };
}

export function buildStarterDocument(kitId: StarterKitId, customName?: string): PixelDocument {
  const meta = STARTER_KITS.find(k => k.id === kitId);
  if (!meta) throw new Error(`Không tìm thấy Base Kit: ${kitId}`);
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
