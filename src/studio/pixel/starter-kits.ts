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

export type StarterKitId =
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
}

export const STARTER_KITS: readonly StarterKitMeta[] = [
  {
    id: 'mannequin-64-4dir',
    title: 'Khuôn Nhân Vật 3/4 · 64×64',
    subtitle: '4 hướng · 8 layer tách khớp',
    category: 'character',
    w: 64,
    h: 64,
    frameCount: 4,
    layerCount: 8,
    badge: '64×64 · 4 hướng',
    description: 'Mannequin chuẩn top-down 3/4 tách sẵn đầu, thân, tay gần/xa, chân và socket vũ khí.',
  },
  {
    id: 'hero-48-4dir',
    title: 'Khuôn Nhân Vật Gọn · 48×48',
    subtitle: '4 hướng · 8 layer tách khớp',
    category: 'character',
    w: 48,
    h: 48,
    frameCount: 4,
    layerCount: 8,
    badge: '48×48 · 4 hướng',
    description: 'Tỉ lệ gọn nhẹ cho NPC hoặc RPG cổ điển, giữ đầy đủ cấu trúc bóng đổ và tay cầm.',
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

type Direction = 'down' | 'up' | 'right' | 'left';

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
    palette: [...new Set([...LUMASPRITE_KIT_PALETTE, ...defaultPalette])].slice(0, 256),
    layers,
    frames,
    cels: {},
    tags,
    metadata: { pivot: { x: 0.5, y: pivotY / h } },
  };
  return { asset, layersByName, frames };
}

function drawMannequinFrame(
  layersByName: Record<string, PixelLayer>,
  asset: PixelAsset,
  frameId: string,
  dir: Direction,
  scale: number,
): void {
  const w = asset.w;
  const h = asset.h;
  const s = (n: number) => Math.round(n * scale);
  const cx = Math.floor(w / 2);
  const footY = h - s(6);

  const cel = (layerName: string) => celFor(asset, layersByName[layerName].id, frameId, true)!.data!;

  const outline = 0x141820ff;
  const skinDark = 0xb87654ff;
  const skinMid = 0xe8b48aff;
  const skinHi = 0xfce0c2ff;
  const tunicDark = 0x295240ff;
  const tunicMid = 0x3f7d5cff;
  const tunicHi = 0x6ee7b7ff;
  const bootDark = 0x422414ff;
  const bootMid = 0x7c441dff;
  const bootHi = 0xc47b27ff;
  const steelDark = 0x3b475cff;
  const steelMid = 0x94a3b8ff;
  const steelHi = 0xf1f5f9ff;
  const gold = 0xfbbf24ff;

  // 1. Ground shadow
  fillEllipse(cel('shadow'), w, h, cx, footY + s(1), s(11), s(4), 0x00000088);

  const legW = Math.max(4, s(5));
  const legH = Math.max(8, s(12));
  const legTop = footY - legH;
  const torsoW = dir === 'left' || dir === 'right' ? s(14) : s(18);
  const torsoH = s(17);
  const torsoX = cx - Math.floor(torsoW / 2);
  const torsoY = legTop - torsoH + s(2);
  const headSize = s(16);
  const headX = cx - Math.floor(headSize / 2);
  const headY = torsoY - headSize + s(2);

  // 2. Legs (far / near)
  if (dir === 'down' || dir === 'up') {
    addShadedBox(cel('far-leg'), w, h, cx - legW - s(1), legTop, legW, legH, outline, bootDark, bootMid, bootHi);
    addShadedBox(cel('near-leg'), w, h, cx + s(1), legTop, legW, legH, outline, bootDark, bootMid, bootHi);
  } else {
    const stride = dir === 'right' ? 2 : -2;
    addShadedBox(cel('far-leg'), w, h, cx - Math.floor(legW / 2) - stride, legTop, legW, legH, outline, bootDark, bootMid, bootHi);
    addShadedBox(cel('near-leg'), w, h, cx - Math.floor(legW / 2) + stride, legTop, legW, legH, outline, bootDark, bootMid, bootHi);
  }

  // 3. Far arm (drawn behind torso)
  const armW = Math.max(4, s(5));
  const armH = s(14);
  if (dir === 'down' || dir === 'up') {
    const farArmX = dir === 'down' ? torsoX - armW + s(1) : torsoX + torsoW - s(1);
    addShadedBox(cel('far-arm'), w, h, farArmX, torsoY + s(1), armW, armH, outline, skinDark, skinMid, skinHi);
  } else {
    const reach = dir === 'right' ? s(4) : -s(4) - armW;
    addShadedBox(cel('far-arm'), w, h, cx + reach, torsoY + s(2), armW, armH - s(2), outline, skinDark, skinMid, skinHi);
  }

  // 4. Torso
  addShadedBox(cel('torso'), w, h, torsoX, torsoY, torsoW, torsoH, outline, tunicDark, tunicMid, tunicHi);
  // Belt + buckle
  fillRect(cel('torso'), w, h, torsoX + 1, torsoY + torsoH - s(5), torsoW - 2, Math.max(2, s(2)), bootDark);
  paintPixel(cel('torso'), w, h, cx, torsoY + torsoH - s(5), gold);

  // 5. Head
  const headData = cel('head');
  addShadedBox(headData, w, h, headX, headY, headSize, headSize, outline, skinDark, skinMid, skinHi);
  // Hair cap / hood top (upper-left highlight)
  addShadedBox(headData, w, h, headX, headY, headSize, Math.max(4, s(5)), outline, 0x1c2742ff, 0x2f4574ff, 0x7aa6e0ff);
  if (dir === 'down') {
    const eyeY = headY + Math.floor(headSize * 0.56);
    fillRect(headData, w, h, cx - s(4), eyeY, Math.max(1, s(2)), Math.max(2, s(2)), outline);
    fillRect(headData, w, h, cx + s(2), eyeY, Math.max(1, s(2)), Math.max(2, s(2)), outline);
  } else if (dir === 'up') {
    fillRect(headData, w, h, headX + 1, headY + Math.max(4, s(5)), headSize - 2, headSize - Math.max(5, s(6)), 0x2f4574ff);
  } else {
    const eyeX = dir === 'right' ? headX + headSize - s(5) : headX + s(3);
    const eyeY = headY + Math.floor(headSize * 0.56);
    fillRect(headData, w, h, eyeX, eyeY, Math.max(1, s(2)), Math.max(2, s(2)), outline);
  }

  // 6. Near arm + weapon socket (respecting upper-left lighting, swapped hand for Left/Right)
  const nearArmData = cel('near-arm');
  const weaponData = cel('weapon-socket');
  if (dir === 'down') {
    const handX = torsoX + torsoW - s(1);
    const handY = torsoY + s(1);
    addShadedBox(nearArmData, w, h, handX, handY, armW, armH, outline, skinDark, skinMid, skinHi);
    addShadedBox(weaponData, w, h, handX + s(1), handY + armH - s(3), s(4), s(14), outline, steelDark, steelMid, steelHi);
    fillRect(weaponData, w, h, handX, handY + armH - s(4), s(6), Math.max(2, s(2)), gold);
  } else if (dir === 'up') {
    const handX = torsoX - armW + s(1);
    const handY = torsoY + s(1);
    addShadedBox(nearArmData, w, h, handX, handY, armW, armH, outline, skinDark, skinMid, skinHi);
    addShadedBox(weaponData, w, h, handX, handY - s(8), s(4), s(12), outline, steelDark, steelMid, steelHi);
  } else if (dir === 'right') {
    const handX = cx - s(2);
    const handY = torsoY + s(3);
    addShadedBox(nearArmData, w, h, handX, handY, armW, armH - s(1), outline, skinDark, skinMid, skinHi);
    addShadedBox(weaponData, w, h, handX + armW - 1, handY + armH - s(7), s(13), s(4), outline, steelDark, steelMid, steelHi);
    fillRect(weaponData, w, h, handX + armW - 1, handY + armH - s(8), Math.max(2, s(2)), s(6), gold);
  } else {
    const handX = cx - armW + s(2);
    const handY = torsoY + s(3);
    addShadedBox(nearArmData, w, h, handX, handY, armW, armH - s(1), outline, skinDark, skinMid, skinHi);
    addShadedBox(weaponData, w, h, handX - s(12), handY + armH - s(7), s(13), s(4), outline, steelDark, steelMid, steelHi);
    fillRect(weaponData, w, h, handX - 1, handY + armH - s(8), Math.max(2, s(2)), s(6), gold);
  }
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

export function buildStarterAsset(kitId: StarterKitId): PixelAsset {
  if (kitId === 'mannequin-64-4dir' || kitId === 'hero-48-4dir') {
    const size = kitId === 'mannequin-64-4dir' ? 64 : 48;
    const scale = size / 64;
    const pivotY = kitId === 'mannequin-64-4dir' ? 58 : 44;
    const dirs: { dir: Direction; tag: string }[] = [
      { dir: 'down', tag: 'idle-down' },
      { dir: 'up', tag: 'idle-up' },
      { dir: 'right', tag: 'idle-right' },
      { dir: 'left', tag: 'idle-left' },
    ];
    const { asset, layersByName, frames } = createLayeredAsset(
      kitId === 'mannequin-64-4dir' ? 'Hero Mannequin 64' : 'Hero Mannequin 48',
      size,
      size,
      ['shadow', 'far-leg', 'near-leg', 'torso', 'far-arm', 'head', 'near-arm', 'weapon-socket'],
      dirs.map(d => ({ duration: 160, tag: d.tag })),
      pivotY,
    );
    dirs.forEach((d, index) => {
      drawMannequinFrame(layersByName, asset, frames[index].id, d.dir, scale);
    });
    return asset;
  }
  if (kitId === 'prop-lantern-32') return buildLanternPropAsset();
  return buildTilesetPatchAsset();
}

export function buildStarterDocument(kitId: StarterKitId, customName?: string): PixelDocument {
  const meta = STARTER_KITS.find(k => k.id === kitId);
  if (!meta) throw new Error(`Không tìm thấy Base Kit: ${kitId}`);
  const asset = buildStarterAsset(kitId);
  const name = (customName?.trim() || meta.title).slice(0, 100);
  return {
    schemaVersion: 2,
    kind: 'pixel',
    id: uid(),
    name,
    revision: 1,
    assets: [asset],
  };
}
