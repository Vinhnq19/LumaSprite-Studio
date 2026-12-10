import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  buildPlatformerParallaxLayers, buildPlatformerTileset, composePlatformerDiorama,
  CRYPT_HALBERDIER_PALETTE_SPEC, CRYPT_HALBERDIER_STAMPS, DEFAULT_HALBERDIER_GLB_PATH,
  DEFAULT_SIDEVIEW_KNIGHT_GLB_PATH, loadKnightGlbScene, MANNEQUIN_LAYERS, measureFgBgContrastRatio,
  PLATFORMER_ENV_PALETTE, PLATFORMER_TILE_KINDS, renderScultaClipFrames,
  SALLET_KNIGHT_PALETTE_SPEC, SALLET_KNIGHT_STAMPS,
} from '../src/index.ts';
import type { ScultaClipOptions } from '../src/index.ts';
import { Img } from '../src/studio/raster.ts';

test('platformer environment imports only the browser-safe raster module', () => {
  const source = readFileSync(new URL('../src/studio/platformer-environment.ts', import.meta.url), 'utf8');
  const imports = Array.from(source.matchAll(/\b(?:from\s*|import\s*\(?\s*)['"]([^'"]+)['"]/g), match => match[1]);
  assert.deepEqual(imports, ['./raster.ts']);
  assert.doesNotMatch(source, /\b(?:document|window|HTMLElement)\b/);
});

test('terrain atlas holds 14 binary-alpha tiles with continuous repeatable edges', () => {
  const { atlas, tiles, rects } = buildPlatformerTileset();
  assert.deepEqual(Object.keys(tiles), [...PLATFORMER_TILE_KINDS]);
  assert.equal(Object.keys(rects).length, 14);
  assert.deepEqual([atlas.w, atlas.h], [112, 32]);
  const palette = new Set<number>([0, ...Object.values(PLATFORMER_ENV_PALETTE)]);
  assert.equal(palette.has(0x120022ff), false);
  const repeatable = [
    'ground_top_m0', 'ground_top_m1', 'ground_top_m2',
    'stone_fill_0', 'stone_fill_1', 'stone_fill_2', 'platform_m',
  ];
  for (const [i, kind] of PLATFORMER_TILE_KINDS.entries()) {
    const tile = tiles[kind];
    const slot = rects[kind];
    assert.deepEqual([tile.w, tile.h], [16, 16]);
    assert.deepEqual(slot, { x: i % 7 * 16, y: Math.floor(i / 7) * 16, w: 16, h: 16 });
    assert.ok(tile.data.some(pixel => (pixel & 255) === 255), kind);
    for (let y = 0; y < tile.h; y++) {
      if (repeatable.includes(kind)) assert.equal(tile.get(0, y), tile.get(15, y), `${kind}, row ${y}`);
      for (let x = 0; x < tile.w; x++) {
        const pixel = tile.get(x, y);
        assert.ok((pixel & 255) === 0 || (pixel & 255) === 255, kind);
        assert.ok(palette.has(pixel), kind);
        assert.equal(atlas.get(slot.x + x, slot.y + y), pixel);
      }
    }
  }
  for (const variants of [
    [tiles.ground_top_m0, tiles.ground_top_m1, tiles.ground_top_m2],
    [tiles.stone_fill_0, tiles.stone_fill_1, tiles.stone_fill_2],
  ]) {
    for (const tile of variants) {
      for (let y = 0; y < tile.h; y++) assert.equal(tile.get(0, y), variants[0].get(15, y));
      assert.ok(tile.data.every(pixel => (pixel & 255) === 255));
    }
  }
});

test('parallax has opaque sky, binary silhouettes and a bounded horizontal wrap seam', () => {
  const { sky, far, mid, near } = buildPlatformerParallaxLayers(320, 180);
  assert.deepEqual([sky.w, sky.h], [320, 180]);
  assert.ok(sky.data.every(pixel => (pixel & 255) === 255));
  for (const layer of [far, mid, near]) {
    assert.deepEqual([layer.w, layer.h], [320, 180]);
    assert.ok(layer.data.every(pixel => (pixel & 255) === 0 || (pixel & 255) === 255));
    assert.ok(layer.data.includes(0) && layer.data.some(pixel => (pixel & 255) === 255));
    let seamDelta = 0;
    for (let y = 0; y < layer.h; y++) {
      if (layer.get(0, y) !== layer.get(layer.w - 1, y)) seamDelta++;
    }
    assert.ok(seamDelta <= 2, `wrap seam differs by ${seamDelta} pixels`);
  }
  const still = composePlatformerDiorama();
  const scrolled = composePlatformerDiorama({ cameraX: -100 });
  assert.notDeepEqual(scrolled.background.data, still.background.data);
  assert.deepEqual(scrolled.tilesOnly.data, still.tilesOnly.data);
});

test('contrast measures opaque pixels against the underlay and nearby visible background', () => {
  const foreground = Uint32Array.of(0, 0xffffffff, 0, 0xffffffff);
  const background = Uint32Array.of(0x000000ff, 0xffffffff, 0x000000ff, 0xffffffff);
  assert.equal(measureFgBgContrastRatio(foreground, background, 4, 1), 0.5);
  assert.equal(measureFgBgContrastRatio(background, background, 4, 1), 0);
  assert.equal(measureFgBgContrastRatio(new Uint32Array(4), background, 4, 1), 0);
});

function idleSprite(path: string, stampSet: ScultaClipOptions['stampSet'], direction: 'left' | 'right'): Img {
  const [{ layers }] = renderScultaClipFrames(loadKnightGlbScene(path), 'idle', direction, {
    viewProfile: 'sideview-platformer',
    character: stampSet === CRYPT_HALBERDIER_STAMPS ? 'halberdier' : 'knight',
    headStyle: 'open-sallet',
    stampSet,
    frameCount: 1,
  });
  return new Img(64, 64, Uint32Array.from(layers.head, (_, i) =>
    MANNEQUIN_LAYERS.reduce((pixel, layer) => layers[layer][i] || pixel, 0)));
}

test('Sallet Knight and Crypt Halberdier clear the contrast gate together and individually', () => {
  const knightSprite = idleSprite(DEFAULT_SIDEVIEW_KNIGHT_GLB_PATH, SALLET_KNIGHT_STAMPS, 'right');
  const halberdierSprite = idleSprite(DEFAULT_HALBERDIER_GLB_PATH, CRYPT_HALBERDIER_STAMPS, 'left');
  const environmentPalette = new Set<number>(Object.values(PLATFORMER_ENV_PALETTE));
  const actorPalette = new Set<number>([...SALLET_KNIGHT_PALETTE_SPEC.colors, ...CRYPT_HALBERDIER_PALETTE_SPEC.colors]);
  for (const [name, options] of [
    ['duel', { knightSprite, halberdierSprite }],
    ['knight', { knightSprite }],
    ['halberdier', { halberdierSprite }],
  ] as const) {
    const { background, tilesOnly, foregroundSprites, composite, contrastRatio, groundTopY } =
      composePlatformerDiorama(options);
    assert.equal(groundTopY, 148);
    assert.ok(contrastRatio >= 0.22, `${name} contrast: ${contrastRatio}`);
    assert.ok(foregroundSprites.data.some(pixel => (pixel & 255) === 255));
    assert.ok(foregroundSprites.data.slice(147 * composite.w, 148 * composite.w).some(pixel => pixel !== 0));
    assert.ok(foregroundSprites.data.slice(148 * composite.w).every(pixel => pixel === 0));
    for (const [i, underlay] of background.data.entries()) {
      assert.ok(environmentPalette.has(underlay));
      const actor = foregroundSprites.data[i];
      const tile = tilesOnly.data[i];
      if (actor) assert.ok(actorPalette.has(actor), `${name} off-palette actor pixel`);
      if (tile) assert.ok(environmentPalette.has(tile));
      assert.equal(composite.data[i], actor || tile || underlay);
    }
  }
});
