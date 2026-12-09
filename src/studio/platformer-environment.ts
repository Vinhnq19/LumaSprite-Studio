import { Img, luma8 } from './raster.ts';

export const PLATFORMER_ENV_PALETTE = {
  skyZenith: 0x13192aff,
  skyUpper: 0x1a233aff,
  skyMiddle: 0x253252ff,
  skyMist: 0x324268ff,
  skyHorizon: 0x3f527dff,
  moonGlow: 0x4f6391ff,
  moonBody: 0x768cb8ff,
  far: 0x2b3859ff,
  farRim: 0x3a4b73ff,
  mid: 0x1b233aff,
  midRim: 0x273352ff,
  near: 0x0f1422ff,
  nearVine: 0x19282eff,
  mortar: 0x252c3aff,
  stoneShadow: 0x2e3645ff,
  stone: 0x3b4557ff,
  stoneLight: 0x4c586eff,
  mossShadow: 0x29463dff,
  moss: 0x3c6352ff,
  oakShadow: 0x302728ff,
  oak: 0x483834ff,
  oakLight: 0x614b41ff,
} as const;

export const PLATFORMER_TILE_KINDS = [
  'ground_top_l', 'ground_top_m0', 'ground_top_m1', 'ground_top_m2', 'ground_top_r',
  'stone_fill_0', 'stone_fill_1', 'stone_fill_2',
  'platform_l', 'platform_m', 'platform_r', 'pillar_top', 'pillar_mid', 'pillar_base',
] as const;

export type PlatformerTileKind = typeof PLATFORMER_TILE_KINDS[number];

export interface PlatformerTilesetResult {
  tiles: Record<PlatformerTileKind, Img>;
  atlas: Img;
  rects: Record<PlatformerTileKind, { x: number; y: number; w: number; h: number }>;
}

const p = PLATFORMER_ENV_PALETTE;
const tileSize = 16;

function rect(img: Img, x: number, y: number, w: number, h: number, color: number): void {
  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) img.set(col, row, color);
  }
}

function blit(dst: Img, src: Img, x: number, y: number): void {
  for (let row = 0; row < src.h; row++) {
    for (let col = 0; col < src.w; col++) {
      const pixel = src.get(col, row);
      if (pixel & 255) dst.set(x + col, y + row, pixel);
    }
  }
}

function masonry(tile: Img, left: number, right: number): void {
  for (let y = 0; y < tileSize; y++) {
    const course = y < 5 ? 0 : y < 10 ? 1 : 2;
    const courseTop = y === 0 || y === 5 || y === 10;
    const courseBot = y === 4 || y === 9 || y === 15;
    const stagger = course === 1 ? 8 : course === 2 ? 4 : 12;
    for (let x = left; x < right; x++) {
      const brickX = (x + stagger) % 16;
      const onVert = x > 0 && x < 15 && brickX === 0;
      let color: number = p.stone;
      if (courseBot || onVert) color = p.mortar;
      else if (x > 0 && x < 15 && ((courseTop && brickX >= 2 && brickX <= 12) || brickX === 1)) color = p.stoneLight;
      else if (x > 0 && x < 15 && (brickX === 15 || y === 3 || y === 8 || y === 14)) color = p.stoneShadow;
      tile.set(x, y, color);
    }
  }
}

function drawTile(kind: PlatformerTileKind): Img {
  const tile = new Img(tileSize, tileSize);
  if (kind === 'platform_l' || kind === 'platform_m' || kind === 'platform_r') {
    const left = kind === 'platform_l' ? 2 : 0;
    const right = kind === 'platform_r' ? 14 : 16;
    rect(tile, left, 0, right - left, 6, p.oakShadow);
    rect(tile, left, 0, right - left, 1, p.oakLight);
    rect(tile, left, 1, right - left, 3, p.oak);
    rect(tile, left + 3, 2, 4, 1, p.oakLight);
    rect(tile, right - 6, 3, 4, 1, p.oakLight);
    if (left) rect(tile, 5, 6, 3, 2, p.oakShadow);
    if (right < 16) rect(tile, 8, 6, 3, 2, p.oakShadow);
    return tile;
  }

  if (kind === 'pillar_top' || kind === 'pillar_mid' || kind === 'pillar_base') {
    masonry(tile, 3, 13);
    rect(tile, 3, 0, 1, 16, p.stoneLight);
    rect(tile, 12, 0, 1, 16, p.stoneShadow);
    if (kind !== 'pillar_mid') {
      const y = kind === 'pillar_top' ? 0 : 12;
      rect(tile, 1, y, 14, 4, p.stoneShadow);
      rect(tile, 1, y, 14, 1, p.stoneLight);
      rect(tile, 2, y + 1, 12, 2, p.stone);
    }
    return tile;
  }

  const left = kind === 'ground_top_l' ? 1 : 0;
  const right = kind === 'ground_top_r' ? 15 : 16;
  masonry(tile, left, right);
  if (kind.startsWith('ground_top')) {
    rect(tile, left, 0, right - left, 1, p.stoneLight);
    rect(tile, left, 1, right - left, 2, p.stone);
    rect(tile, left, 3, right - left, 1, p.mortar);
    if (left) rect(tile, left, 1, 1, 15, p.stoneLight);
    if (right < 16) rect(tile, right - 1, 1, 1, 15, p.stoneShadow);
    const mossX = kind === 'ground_top_m1' ? 8 : kind === 'ground_top_m0' ? 2 : 5;
    const mossW = kind === 'ground_top_m2' ? 7 : kind === 'ground_top_m1' ? 5 : 4;
    rect(tile, mossX, 0, mossW, 2, p.moss);
    rect(tile, mossX + 1, 2, Math.max(2, mossW - 1), 2, p.mossShadow);
    if (kind !== 'ground_top_m0') rect(tile, mossX + 2, 4, 2, kind === 'ground_top_m1' ? 4 : 2, p.mossShadow);
  } else if (kind !== 'stone_fill_0') {
    const x = kind === 'stone_fill_1' ? 4 : 7;
    const y = kind === 'stone_fill_1' ? 1 : 9;
    rect(tile, x, y, 4, 1, p.stoneShadow);
  }
  return tile;
}

export function buildPlatformerTileset(): PlatformerTilesetResult {
  const atlas = new Img(112, 32);
  const tiles = {} as PlatformerTilesetResult['tiles'];
  const rects = {} as PlatformerTilesetResult['rects'];
  for (const [i, kind] of PLATFORMER_TILE_KINDS.entries()) {
    const x = i % 7 * tileSize;
    const y = Math.floor(i / 7) * tileSize;
    tiles[kind] = drawTile(kind);
    rects[kind] = { x, y, w: tileSize, h: tileSize };
    blit(atlas, tiles[kind], x, y);
  }
  return { tiles, atlas, rects };
}

export interface PlatformerParallaxResult {
  sky: Img;
  far: Img;
  mid: Img;
  near: Img;
}

export function buildPlatformerParallaxLayers(width = 320, height = 180): PlatformerParallaxResult {
  const sky = new Img(width, height);
  const far = new Img(width, height);
  const mid = new Img(width, height);
  const near = new Img(width, height);

  // 1. Nocturnal sky mist gradient + crescent moon halo + subtle sky stars
  for (let y = 0; y < height; y++) {
    const t = y / height;
    const band = t < 0.22 ? p.skyZenith
      : t < 0.38 ? p.skyUpper
      : t < 0.54 ? p.skyMiddle
      : t < 0.70 ? p.skyMist
      : p.skyHorizon;
    sky.data.fill(band, y * width, (y + 1) * width);
  }
  const moonX = Math.round(width * 0.5), moonY = Math.round(height * 0.20);
  for (let y = Math.max(0, moonY - 12); y <= Math.min(height - 1, moonY + 12); y++) {
    for (let x = Math.max(0, moonX - 12); x <= Math.min(width - 1, moonX + 12); x++) {
      const d = Math.hypot(x - moonX, y - moonY);
      if (d <= 7.5 && Math.hypot(x - (moonX - 3), y - (moonY - 1)) > 5.8) sky.set(x, y, p.moonBody);
      else if (d <= 11 && sky.get(x, y) !== p.moonBody) sky.set(x, y, p.moonGlow);
    }
  }
  for (const [sx, sy] of [[38, 22], [96, 16], [124, 34], [204, 18], [248, 30], [292, 14]] as const) {
    if (sx < width && sy < height) sky.set(sx, sy, p.moonGlow);
  }

  // 2. Seamlessly wrapping 3-layer Gothic parallax silhouettes
  const archSpan = Math.max(32, Math.floor(width / 5));
  for (let x = 0; x < width; x++) {
    const angle = 2 * Math.PI * x / width;
    const ridge = 0.34 + 0.045 * Math.sin(2 * angle) + 0.025 * Math.sin(5 * angle + 0.7);
    const keep = Math.cos(3 * angle + 0.9);
    const spire = keep > 0.93 ? 0.14 : keep > 0.72 ? 0.06 : 0;
    const farY = Math.round(height * (ridge - spire));
    rect(far, x, farY, 1, height - farY, p.far);
    far.set(x, farY, p.farRim);

    // Midground: ruined Gothic viaduct with periodic open arches & battlements
    const localX = x % archSpan;
    const halfArch = archSpan / 2;
    const archDist = Math.abs(localX - halfArch);
    const crenellation = (localX % 10 < 5) ? 0 : 3;
    const deckY = Math.round(height * 0.56) + crenellation;
    const archOpeningTop = Math.round(height * 0.63 + archDist * archDist * 0.045);
    const pierBottom = Math.round(height * 0.86);
    if (archDist < halfArch * 0.48) {
      rect(mid, x, deckY, 1, Math.max(0, archOpeningTop - deckY), p.mid);
      mid.set(x, deckY, p.midRim);
      if (archOpeningTop < pierBottom) mid.set(x, archOpeningTop, p.midRim);
    } else {
      rect(mid, x, deckY, 1, height - deckY, p.mid);
      mid.set(x, deckY, p.midRim);
    }

    // Near layer: jagged dark battlements + hanging foreground vines framing the horizon
    const crags = 0.77 + 0.035 * Math.sin(3 * angle - 0.6) + 0.015 * Math.sin(7 * angle);
    const nearY = Math.round(height * crags);
    rect(near, x, nearY, 1, height - nearY, p.near);
    if ((x % 40 >= 4 && x % 40 <= 7) || (x % 64 >= 22 && x % 64 <= 24)) {
      const vineTop = Math.max(0, nearY - (x % 40 <= 7 ? 10 : 6));
      rect(near, x, vineTop, 1, nearY - vineTop, p.nearVine);
    }
  }
  return { sky, far, mid, near };
}

/** Average the underlay and available two-pixel silhouette halo comparisons. */
export function measureFgBgContrastRatio(
  foregroundRgba: Uint32Array, backgroundRgba: Uint32Array, width: number, height: number,
): number {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 ||
      foregroundRgba.length !== width * height || backgroundRgba.length !== width * height) {
    throw new RangeError('Invalid contrast raster dimensions or pixel count.');
  }
  let total = 0;
  let opaque = 0;
  for (let i = 0; i < foregroundRgba.length; i++) {
    const pixel = foregroundRgba[i];
    if ((pixel & 255) !== 255) continue;
    const foreground = luma8(pixel);
    const underlay = Math.abs(foreground - luma8(backgroundRgba[i]));
    const x = i % width;
    const y = Math.floor(i / width);
    let halo = 0;
    let samples = 0;
    for (let row = Math.max(0, y - 2); row <= Math.min(height - 1, y + 2); row++) {
      for (let col = Math.max(0, x - 2); col <= Math.min(width - 1, x + 2); col++) {
        const j = row * width + col;
        if (foregroundRgba[j] & 255) continue;
        halo += Math.abs(foreground - luma8(backgroundRgba[j]));
        samples++;
      }
    }
    total += samples ? (underlay + halo / samples) / 2 : underlay;
    opaque++;
  }
  return opaque ? total / (opaque * 255) : 0;
}

export function composePlatformerDiorama(options: {
  width?: number;
  height?: number;
  cameraX?: number;
  knightSprite?: Img;
  knightX?: number;
  halberdierSprite?: Img;
  halberdierX?: number;
} = {}) {
  const { width = 320, height = 180, cameraX = 0, knightSprite, halberdierSprite,
    knightX = Math.floor(width * 0.25) - 32, halberdierX = Math.floor(width * 0.72) - 32 } = options;
  const { sky, far, mid, near } = buildPlatformerParallaxLayers(width, height);
  const background = sky;
  for (const [layer, speed] of [[far, 0.2], [mid, 0.45], [near, 0.7]] as const) {
    const offset = (Math.round(cameraX * speed) % width + width) % width;
    blit(background, layer, -offset, 0);
    blit(background, layer, width - offset, 0);
  }

  const tilesOnly = new Img(width, height);
  const foregroundSprites = new Img(width, height);
  const { tiles } = buildPlatformerTileset();
  const groundTopY = 148;
  for (const x of [16, width - 32]) {
    blit(tilesOnly, tiles.pillar_top, x, groundTopY - 48);
    blit(tilesOnly, tiles.pillar_mid, x, groundTopY - 32);
    blit(tilesOnly, tiles.pillar_base, x, groundTopY - 16);
  }
  const ledgeX = Math.floor((width - 64) / 2);
  for (const [i, kind] of (['platform_l', 'platform_m', 'platform_m', 'platform_r'] as const).entries()) {
    blit(tilesOnly, tiles[kind], ledgeX + i * tileSize, 112);
  }

  const ground = [tiles.ground_top_m0, tiles.ground_top_m1, tiles.ground_top_m2];
  const fill = [tiles.stone_fill_0, tiles.stone_fill_1, tiles.stone_fill_2];
  const columns = Math.ceil(width / tileSize);
  for (let i = 0; i < columns; i++) {
    const x = i * tileSize;
    const top = i === 0 ? tiles.ground_top_l : i === columns - 1 ? tiles.ground_top_r : ground[i % 3];
    blit(tilesOnly, top, x, groundTopY);
    for (let y = groundTopY + tileSize, row = 0; y < height; y += tileSize, row++) {
      blit(tilesOnly, fill[(i + row) % 3], x, y);
    }
  }

  const spriteY = groundTopY - 54;
  if (knightSprite) blit(foregroundSprites, knightSprite, Math.round(knightX), spriteY);
  if (halberdierSprite) blit(foregroundSprites, halberdierSprite, Math.round(halberdierX), spriteY);
  const composite = new Img(width, height, background.data.slice());
  blit(composite, tilesOnly, 0, 0);
  const contrastRatio = measureFgBgContrastRatio(foregroundSprites.data, composite.data, width, height);
  blit(composite, foregroundSprites, 0, 0);
  return { composite, background, tilesOnly, foregroundSprites, contrastRatio, groundTopY };
}
