import { ATLAS_COLUMNS, ATLAS_ROWS, CANONICAL_MASKS, SPARE_SLOT, TERRAIN_BITS, terrainSlot } from './terrain.ts';
import type { TileSize } from './terrain.ts';
import { Img } from './raster.ts';
import { celFor, newAsset, newLayer, uid } from './pixel/model.ts';
import type { PixelAsset } from './pixel/model.ts';
import { KNIGHT_20_PALETTE } from '../workbench/palette-snapper.ts';

export type TerrainBiomeId = 'grass-overhang' | 'cliff-plateau' | 'water-foam' | 'dungeon-stone';
export interface BiomeVariantTile { index: number; label: string; weight: number; data: Uint32Array }
export interface GeneratedBiomeTileset {
  biome: TerrainBiomeId;
  name: string;
  tileSize: TileSize;
  w: number;
  h: number;
  frames: Uint32Array[];
  frameDurationMs: number;
  variants: BiomeVariantTile[];
  palette: number[];
  defaultCollision: 'empty' | 'solid' | 'one-way';
  group: string;
  drawClass: 'floor' | 'sorted' | 'overhead';
  lapPx: number;
}
export interface BuiltInStampTemplate {
  id: 'stone-bridge' | 'courtyard-gate' | 'dungeon-stairs';
  name: string;
  recommendedBiome: TerrainBiomeId;
  w: number;
  h: number;
  tiles: number[];
  attributes: Record<string, string | number | boolean>;
  previewData: (tileSize?: TileSize) => { w: number; h: number; data: Uint32Array };
}

export const TERRAIN_BIOME_IDS: readonly TerrainBiomeId[] = ['grass-overhang', 'cliff-plateau', 'water-foam', 'dungeon-stone'];
const profiles = {
  'grass-overhang': { name: 'Grass Overhang', group: 'terrain-grass', collision: 'empty', labels: ['plain-turf', 'clover-tufts', 'tiny-wildflowers', 'soil-pebbles'], weights: [10, 4, 2, 2] },
  'cliff-plateau': { name: 'Cliff Plateau', group: 'terrain-cliff', collision: 'solid', labels: ['plateau-flat', 'moss-seam', 'chiseled-crack', 'flagstone-inset'], weights: [10, 3, 2, 2] },
  'water-foam': { name: 'Water Foam', group: 'terrain-water', collision: 'solid', labels: ['calm-water', 'wave-glint', 'deep-ripple', 'lily-accent'], weights: [10, 4, 3, 1] },
  'dungeon-stone': { name: 'Dungeon Stone', group: 'terrain-stone', collision: 'empty', labels: ['ashlar-clean', 'hairline-crack', 'mossy-mortar', 'carved-rune-slab'], weights: [10, 3, 2, 1] },
} as const;

const [ink, , umbra, , wine, red, iron, slate, pewter, silver, white, oak, cedar, , gold, sand, ivory, blue, sky, lilac] = KNIGHT_20_PALETTE;
const pine = 0x1d382eff, fern = 0x2b593cff, turf = 0x44824aff, leaf = 0x6eab57ff, bud = 0xa0cb6bff;
const earth = 0x3d2224ff, loam = 0x663c2dff, clay = 0x8d5a3bff;
const rock = 0x6e7d8aff, fissure = 0x2d3347ff, limestone = 0xa0b0b8ff;
const slab = 0x35394fff, bevel = 0x667385ff, chisel = 0x92a0b0ff;
const deep = 0x162742ff, tide = 0x1f4166ff, swell = 0x467fa3ff, foam = 0xd9f6f7ff;

function hash(x: number, y: number, seed: number) {
  let h = Math.imul(x + 1, 0x9e3779b1) ^ Math.imul(y + 1, 0x85ebca77) ^ seed;
  h = Math.imul(h ^ (h >>> 16), 0x21f0aaad);
  return (h ^ (h >>> 15)) >>> 0;
}

function motif(img: Img, x: number, y: number, rows: string[], colors: Record<string, number>) {
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) if (row[dx] !== '.') img.set(x + dx, y + dy, colors[row[dx]]);
  });
}

// Paint a repeatable substrate once. All 47 cuts sample the same coordinates.
function material(id: TerrainBiomeId, n: TileSize, seed: number, phase: number) {
  const img = new Img(n, n), k = n / 16;
  const shift = hash(0, 0, seed);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x === n - 1 ? 0 : x, v = y === n - 1 ? 0 : y;
    let color: number = turf;
    if (id === 'water-foam') {
      const period = n / 2;
      const row = (v + (shift & 7)) % n;
      const lane = Math.floor(row / (8 * k));
      const wave = (u + Math.floor(phase * period) + lane * 3 * k + (shift >>> 16)) % period;
      const band = row % (8 * k);
      const crest = (lane ? 2 : 3) * k + (wave < 2 * k ? 1 : 0);
      color = tide;
      if (band === crest && wave < (lane ? 4 : 6) * k) color = lane || wave < 3 * k ? blue : swell;
      else if (band === crest + 1 && wave >= 2 * k && wave < 5 * k && !lane) color = blue;
      else if (band === 6 * k + (wave < 4 * k ? 0 : 1) && wave >= 2 * k) color = lane ? deep : blue;
    } else if (id === 'dungeon-stone') {
      const bw = 16, bh = 8;
      const sy = (v + 2 * k) % n, row = Math.floor(sy / bh);
      const sx = (u + 3 * k + (row % 2) * bw / 2) % n;
      const px = sx % bw, py = sy % bh;
      const grain = hash(Math.floor(sx / bw), row, seed);
      const chipped = (grain & 8) && px >= bw - 2 && py === 1;
      color = px === 0 || py === 0 ? ink : chipped || px === bw - 1 || py === bh - 1 ? iron
        : py === 1 && px <= 1 + (grain % (bw - 3)) ? (grain & 4 ? chisel : bevel)
        : px === 1 && py < 5 ? bevel : (grain % 4 === 0 || (grain & 1) && px + py > bw + 2) ? slab : slate;
    } else if (id === 'cliff-plateau') {
      color = 0x677c68ff;
    }
    img.set(x, y, color);
  }
  if (id === 'grass-overhang' || id === 'cliff-plateau') {
    for (let gy = 0; gy < n / 8; gy++) for (let gx = 0; gx < n / 8; gx++) {
      const h = hash(gx, gy, seed);
      if (h % 3 === 0) continue;
      const x = Math.min(gx * 8 + 1 + h % 3, n - 6), y = gy * 8 + 1 + (h >>> 8) % 4;
      if (id === 'cliff-plateau') motif(img, x, y, h & 8 ? ['...aa', '.aabb', 'bbc..'] : ['..aa', '.bba', 'cc..'],
        { a: 0x839079ff, b: h & 4 ? 0x67835fff : 0x596e62ff, c: 0x506657ff });
      else motif(img, x, y, h & 4 ? ['..a.', 'a.b.', '.bbb'] : ['...a', '.aab', 'bb..'], { a: leaf, b: 0x387343ff });
    }
  }
  return img;
}

function decoration(img: Img, id: TerrainBiomeId, variant: number) {
  const x = img.w / 2 - 3, y = img.h / 2 - 2;
  const draw = (dx: number, dy: number, rows: string[], colors: Record<string, number>) => motif(img, x + dx, y + dy, rows, colors);
  if (!variant) return;
  if (id === 'grass-overhang') {
    if (variant === 1) draw(0, 0, ['.aa.bb', 'cca.dd', '..dd..', '.d..cc'], { a: bud, b: leaf, c: fern, d: 0x377341ff });
    if (variant === 2 || variant === 4) draw(-2, -2, ['.aa...b.', '.c...bb.', '.d.e..d.', 'e.dd.ed.'], { a: ivory, b: gold, c: gold, d: fern, e: leaf });
    if (variant >= 3) draw(1, 2, ['..aa...', '.abbb..', '.bccc.a', 'ddddd.d'], { a: pewter, b: rock, c: slate, d: earth });
  } else if (id === 'cliff-plateau') {
    if (variant === 1) draw(-1, 0, ['.....aa.', '...aabb.', 'aaabb..c', '.bb..cc.'], { a: leaf, b: fern, c: turf });
    if (variant === 2) draw(0, -2, ['a.....', '.aa..a', '..abb.', '...ba.', '....ba', '.....a'], { a: fissure, b: limestone });
    if (variant === 3) draw(-1, -1, ['.aaaaaa.', 'abbbbbbc', 'abbbbbbc', '.cccccc.'], { a: limestone, b: rock, c: slate });
  } else if (id === 'water-foam') {
    if (variant === 1) draw(-1, 0, ['.....aa.', '.aaab...', 'bb....cc'], { a: sky, b: swell, c: blue });
    if (variant === 2) draw(-2, 0, ['..aaaa...', 'ab....baa', '..bbbb...'], { a: deep, b: blue });
    if (variant === 3) draw(0, 0, ['..dddd.', '.daabbd', 'dabb...', 'dbbcccd', '.ddddd.'], { a: bud, b: turf, c: fern, d: pine });
  } else {
    if (variant === 1) draw(0, -2, ['a....', '.aa..', '..ba.', '.a.ba', '....a'], { a: iron, b: bevel });
    if (variant === 2) draw(-1, 1, ['..aa...c', '.abbbcc.', 'bb...b..'], { a: 0x64764aff, b: pine, c: fern });
    if (variant === 3) draw(1, -1, ['..a..', '.b.c.', 'b...c', '.b.c.', '..c..'], { a: sky, b: lilac, c: iron });
  }
}

const { N, E, S, W, NE, SE, SW, NW } = TERRAIN_BITS;
const blades = [0, 0, 1, 3, 2, 0, 1, 1, 0, 0, 1, 2, 1, 0, 1, 0];

// Nested silhouettes share the cardinal tangent at each tile join. Missing
// diagonals cut a quarter ellipse whose radii follow the two meeting bevels.
function inside(u: number, v: number, side: boolean, end: boolean, diagonal: boolean, a: number, b: number, radius: number) {
  if (side && end) {
    // Both samples along a tile join lie on the same contour tangent.
    const dx = u === 0.5 ? 0 : u / a, dy = v === 0.5 ? 0 : v / b;
    return diagonal || dx * dx + dy * dy >= 1;
  }
  if ((!side && u < a) || (!end && v < b)) return false;
  if (side || end) return true;
  const dx = Math.max(0, a + radius - u), dy = Math.max(0, b + radius - v);
  return dx * dx + dy * dy <= radius * radius;
}

function edged(id: TerrainBiomeId, base: Img, mask: number, seed: number, phase: number) {
  const img = new Img(base.w, base.h), n = img.w, k = n / 16;
  const offset = hash(1, 2, seed) % n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    // The south cliff and its cap lip can extend past the horizontal midline.
    const east = x >= n / 2, south = y >= (id === 'cliff-plateau' ? 6 * k : n / 2);
    const u = (east ? n - 1 - x : x) + 0.5, v = (south ? n - 1 - y : y) + 0.5;
    const side = !!(mask & (east ? E : W)), end = !!(mask & (south ? S : N));
    const diag = !!(mask & (south ? (east ? SE : SW) : (east ? NE : NW)));
    const within = (a: number, b: number, r = 2 * k) => inside(u, v, side, end, diag, a, b, r);
    if (!within(0.6 * k, 0.6 * k)) continue;
    let color = base.get(x, y);
    if (!(side && end && diag)) {
      const tx = x === n - 1 ? 0 : x, ty = y === n - 1 ? 0 : y;
      const t = (tx + offset) % (4 * k), tooth = Math.min(t, 4 * k - t);
      const s = (ty + offset) % (4 * k), scallop = Math.min(s, 4 * k - s);
      const sideFacing = side && end ? u >= v : !side && (end || u < v);
      const sunlit = sideFacing ? !east : !south;
      if (id === 'grass-overhang') {
        const tongue = blades[Math.floor((tx + offset) / k) % 16] * (k + 2) / 3;
        const fringe = blades[Math.floor((ty + offset) / k) % 16] * (k + 2) / 3;
        const a = 3.4 * k - fringe * 0.65, b = south ? 5 * k - tongue : 2.5 * k - tongue * 0.4;
        if (!within(1.3 * k, 1.3 * k)) color = !south && !sideFacing ? pine : earth;
        else if (!within(a - k, b - k)) color = (tx + Math.floor(ty / 2)) % (7 * k) < 3 * k ? clay : loam;
        else if (!within(a, b)) color = umbra;
        else if (!within(a + 1, b + 1)) color = sunlit ? pine : fern;
        else if (!within(a + 2, b + 2)) color = sunlit ? ((sideFacing ? s : t) <= k ? bud : leaf) : tongue > k ? 0x55924eff : turf;
      } else if (id === 'cliff-plateau') {
        const a = (east ? 3 : 2.5) * k, b = south ? 7.2 * k + (t < 2 * k ? 0.5 * k : 0) : 2 * k;
        const rowHeight = 3 * k, row = Math.floor(ty / rowHeight);
        const joint = (tx + offset + row * 3 * k + Math.floor((ty % rowHeight) / 2)) % (7 * k);
        if (!within(1.25 * k, 1.25 * k)) color = ink;
        else if (!within(a, b)) {
          const course = ty % rowHeight;
          color = joint === 0 ? ink : joint === 1 || course === rowHeight - 1 && joint < 5 * k ? fissure
            : course === 0 && joint < 4 * k ? rock : east && sideFacing ? fissure
            : joint > 2 * k && joint + course < 7 * k ? 0x596779ff : slate;
        } else if (!within(a + 1, b + 1)) color = rock;
        else if (!within(a + 2, b + 2)) color = joint < k ? silver : limestone;
        if (south && !end && u > a + 1) {
          const moss = (tx + offset) % (8 * k);
          if (moss < 2 * k && v >= b - (moss < k ? 2 * k : k) && v <= b + 2) color = v < b ? fern : turf;
        }
      } else if (id === 'water-foam') {
        const pulse = Math.cos(2 * Math.PI * phase);
        const a = (2.75 + 0.6 * pulse) * k + scallop * 0.32;
        const b = (2.75 + 0.6 * pulse) * k + tooth * 0.32;
        if (!within(1.3 * k, 1.3 * k)) color = iron;
        else if (!within(a - 1, b - 1)) color = slate;
        else if (!within(a, b)) color = (t + s) % (4 * k) === 0 ? white : foam;
        else if (!within(a + 1, b + 1)) color = sky;
        else if (!within(a + k + 1, b + k + 1)) color = swell;
      } else {
        const joint = (tx + 2 * k) % (n / 2) === 0 || (ty + 2 * k) % (n / 2) === 0;
        if (!within(1.5 * k, 1.5 * k, k)) color = ink;
        else if (!within(2.5 * k, 2.5 * k, k)) color = joint ? iron : sunlit ? chisel : slate;
        else if (!within(3.5 * k, 3.5 * k, k)) color = joint ? iron : bevel;
        else if (!within(3.5 * k + 1, 3.5 * k + 1, k)) color = ink;
      }
    }
    img.set(x, y, color);
  }
  return img;
}

type BiomeOptions = { tileSize?: TileSize; seed?: number; frameCount?: number };
export function generateBiomeTileset(biome: TerrainBiomeId, options: BiomeOptions = {}): GeneratedBiomeTileset {
  const n = options.tileSize ?? 32, seed = options.seed ?? 0;
  if (n !== 16 && n !== 32) throw new RangeError('Tile size must be 16 or 32.');
  const count = biome === 'water-foam' ? options.frameCount ?? 4 : 1;
  if (!Number.isInteger(count) || count < 1 || count > 600) throw new RangeError('Expected 1 to 600 frames.');
  const w = ATLAS_COLUMNS * n, h = ATLAS_ROWS * n, profile = profiles[biome];
  const first = material(biome, n, seed, 0);
  const variants = profile.labels.map((label, index) => {
    const tile = new Img(n, n, first.data.slice());
    decoration(tile, biome, index);
    return { index, label, weight: profile.weights[index], data: tile.data };
  });
  const palette = new Set<number>();
  const frames = Array.from({ length: count }, (_, frame) => {
    const base = frame === 0 ? first : material(biome, n, seed, frame / count);
    const atlas = new Uint32Array(w * h);
    for (let slot = 0; slot <= SPARE_SLOT; slot++) {
      const tile = slot === SPARE_SLOT ? base : edged(biome, base, CANONICAL_MASKS[slot], seed, frame / count);
      if (slot === SPARE_SLOT) decoration(tile, biome, biome === 'grass-overhang' ? 4 : 3);
      const start = Math.floor(slot / ATLAS_COLUMNS) * n * w + slot % ATLAS_COLUMNS * n;
      for (let y = 0; y < n; y++) atlas.set(tile.data.subarray(y * n, (y + 1) * n), start + y * w);
    }
    for (const color of atlas) if (color) palette.add(color);
    return atlas;
  });
  for (const tile of variants) for (const color of tile.data) if (color) palette.add(color);
  return { biome, name: profile.name, tileSize: n, w, h, frames, frameDurationMs: biome === 'water-foam' ? 180 : 100,
    variants, palette: [...palette], defaultCollision: profile.collision, group: profile.group, drawClass: 'floor', lapPx: biome === 'grass-overhang' ? 2 : 0 };
}

export function buildBiomeAsset(biome: TerrainBiomeId, options: BiomeOptions & { name?: string } = {}): { asset: PixelAsset; generated: GeneratedBiomeTileset } {
  const name = options.name?.trim() || profiles[biome].name;
  if (name.length > 100) throw new RangeError('Asset name exceeds 100 characters.');
  const generated = generateBiomeTileset(biome, options), layer = newLayer('Terrain');
  const frames = generated.frames.map(() => ({ id: uid(), duration: generated.frameDurationMs }));
  const asset: PixelAsset = { id: uid(), name, w: generated.w, h: generated.h, layers: [layer],
    frames, cels: {}, palette: [...generated.palette], metadata: {},
    tags: [{ id: uid(), name: 'idle', from: frames[0].id, to: frames[frames.length - 1].id, direction: 'forward', loop: true }] };
  for (const [index, frame] of frames.entries()) {
    const id = uid();
    layer.cels[frame.id] = id;
    asset.cels[id] = { id, data: generated.frames[index].slice() };
  }
  return { asset, generated };
}

// Stamp art uses a 16 px construction grid. Evaluate curves and masonry at
// the destination pixel centers to keep both native sizes crisp.
function masonry(x: number, y: number, light: boolean) {
  const row = Math.floor(y / 4), bed = Math.floor(y) % 4;
  const joint = (Math.floor(x) + (row % 2) * 4) % 8;
  if (!joint || bed === 3) return fissure;
  if (!bed && joint < 6) return light ? limestone : rock;
  return light ? rock : slate;
}

function bridge(x: number, y: number) {
  const dx = Math.abs(x - 24), rise = Math.floor(4 * (dx / 24) ** 2);
  const depth = y - rise;
  if (x < 1 || x >= 47 || depth < 3 || y >= 30) return 0;
  // Far and near pairs stand proud of the parapets.
  const post = Math.min(Math.abs(x - 4.5), Math.abs(x - 43.5));
  for (const top of [1, 16]) {
    const py = depth - top;
    if (post < 2.5 && py >= 2 && py < 9) {
      if (py < 3) return pewter;
      if (py < 4.5) return post < 1.5 ? silver : slate;
      if (py > 7 || post > 1.8) return iron;
      return x % 39 < 4.5 ? pewter : slate;
    }
  }
  if (depth < 6) return 0;
  if (depth < 9) return depth < 7 ? limestone : masonry(x, depth, true);
  if (depth < 18) {
    const board = Math.floor(x - Math.floor(depth / 5) * 0.35) % 5;
    if (depth < 10 || !board) return earth;
    if (board === 1) return clay;
    if (board === 2 && (depth < 11 || depth >= 16 && depth < 17)) return iron;
    if (board === 3 && (depth + Math.floor(x / 5)) % 8 < 2) return loam;
    return (Math.floor(x / 5) % 3 === 0 || depth >= 16) ? oak : cedar;
  }
  if (depth < 20) return depth < 19 ? silver : rock;
  const arch = (dx / 17) ** 2 + ((30 - y) / 8) ** 2;
  if (arch < 1) return 0;
  if (arch < 1.23) return ink;
  if (arch < 1.9) {
    const voussoir = Math.floor(Math.atan2(30 - y, x - 24) * 10);
    return voussoir % 3 === 0 ? slate : limestone;
  }
  return masonry(x, depth, false);
}

function gate(x: number, y: number) {
  const dx = Math.abs(x - 24), tower = dx >= 14;
  if (dx > 22 || y >= 31 || y < (tower ? 2 : 5)) return 0;
  const crown = y - (tower ? 2 : 5);
  if (crown < 3 && Math.floor(dx / 4) % 2 === 0) return 0;
  if (tower && dx >= 20 && y > 9 && y < 28) return 0;
  if (tower && dx < 20 && dx > 15 && y >= 10 && y < 24 - Math.abs(dx - 17.5)) {
    if (y < 11) return gold;
    if (Math.abs(dx - 17.5) < 0.65 && y < 19 || y >= 14 && y < 15 && dx > 16 && dx < 19) return sand;
    return dx > 18 ? wine : red;
  }
  if (crown < 1 || crown >= 5 && crown < 6 || y >= 28 && y < 29 && tower) return limestone;
  // The portal rises as a semicircle over straight jambs.
  const arch = Math.hypot(dx, Math.max(0, 23 - y));
  if (arch < 9.5) {
    const bar = Math.floor(x - 12) % 4;
    if (y < 19) return y % 5 < 1 ? slate : bar < 1 ? pewter : bar < 2 ? iron : 0;
    if (bar < 2 && y < 22.5 - (bar === 0 ? 1 : 0)) return bar === 0 ? slate : iron;
    return 0;
  }
  if (arch < 10.6) return ink;
  if (arch < 13.7) {
    if (dx < 2 && y < 14) return y < 12 ? sand : limestone;
    const seam = y < 23 ? Math.floor((Math.atan2(23 - y, x - 24) + Math.PI) * 13) % 6 === 0 : Math.floor(y) % 4 === 0;
    return seam ? fissure : x < 24 ? limestone : rock;
  }
  return masonry(x, y, tower && x < 24);
}

function stairs(x: number, y: number) {
  const dx = Math.abs(x - 16), width = 10 + y * 0.17;
  if (y < 2 || y >= 30 || dx > width) return 0;
  if (dx > width - 0.9 || y >= 29) return ink;
  if (dx > width - 3.5) {
    if (Math.floor(y) % 7 === 1) return earth;
    if (dx > width - 1.8) return x < 16 ? sand : clay;
    return x < 16 ? clay : 0xc79567ff;
  }
  if (dx > width - 4.6 || y < 5) return fissure;
  const tread = Math.floor(y < 12 ? (y - 5) % 3 : (y - 12) % 4);
  const joint = (Math.floor(x) + Math.floor(y / 4) * 7) % 17;
  if (joint === 0 && tread < 2) return slate;
  if (!tread) return y < 12 ? slate : rock;
  if (tread === 1) return y > 18 && (x + Math.floor(y / 4) * 3) % 11 > 2 ? limestone : bevel;
  return tread === 2 ? slab : ink;
}

function stamp(id: BuiltInStampTemplate['id'], name: string, biome: TerrainBiomeId, columns: number,
  pixel: (x: number, y: number) => number, attributes: BuiltInStampTemplate['attributes']): BuiltInStampTemplate {
  const rows = 2;
  const tiles = Array.from({ length: columns * rows }, (_, i) => {
    const x = i % columns, y = Math.floor(i / columns);
    const mask = (x > 0 ? W | (y ? NW : SW) : 0) | (x < columns - 1 ? E | (y ? NE : SE) : 0) | (y ? N : S);
    return terrainSlot(mask) + 1;
  });
  return { id, name, recommendedBiome: biome, w: columns, h: rows, tiles, attributes,
    previewData(tileSize = 32) {
      const img = new Img(columns * tileSize, rows * tileSize);
      const scale = 16 / tileSize;
      for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) img.set(x, y, pixel((x + 0.5) * scale, (y + 0.5) * scale));
      return img;
    } };
}

export const BUILT_IN_STAMP_TEMPLATES: readonly BuiltInStampTemplate[] = [
  stamp('stone-bridge', 'Stone Bridge', 'dungeon-stone', 3, bridge, { structure: 'bridge', walkable: true }),
  stamp('courtyard-gate', 'Courtyard Gate', 'dungeon-stone', 3, gate, { structure: 'gate', passage: true }),
  stamp('dungeon-stairs', 'Dungeon Stairs', 'dungeon-stone', 2, stairs, { structure: 'stairs', descending: true }),
];

export function resolveBuiltInStampByStructure(structure: string): BuiltInStampTemplate | undefined {
  return BUILT_IN_STAMP_TEMPLATES.find(tpl => tpl.id === structure || tpl.attributes.structure === structure);
}

export function buildStructureAsset(
  id: BuiltInStampTemplate['id'],
  tileSize: TileSize = 32,
): { asset: PixelAsset; template: BuiltInStampTemplate } {
  const template = BUILT_IN_STAMP_TEMPLATES.find(tpl => tpl.id === id);
  if (!template) throw new RangeError(`Unknown structure stamp template: ${id}`);
  const preview = template.previewData(tileSize);
  const asset = newAsset(template.name, preview.w, preview.h);
  const cel = celFor(asset, asset.layers[0].id, asset.frames[0].id, true)!;
  cel.data!.set(preview.data);
  const palette = new Set<number>();
  for (const px of preview.data) if ((px & 255) > 0) palette.add(px);
  asset.palette = [...palette];
  asset.metadata = { pivot: { x: 0.5, y: 1 } };
  return { asset, template };
}
