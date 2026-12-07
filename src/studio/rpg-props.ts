import { Img } from './raster.ts';
import { celFor, newLayer, uid } from './pixel/model.ts';
import type { AnimationTag, PixelAsset } from './pixel/model.ts';
import { KNIGHT_20_PALETTE } from '../workbench/palette-snapper.ts';

export type RpgPropId = 'wall-torch' | 'brazier' | 'treasure-chest' | 'wooden-barrel' | 'wooden-crate' | 'ancient-monolith' | 'knight-banner' | 'round-tree';
export interface RpgPropSpec {
  id: RpgPropId;
  name: string;
  w: number;
  h: number;
  frameCount: number;
  frameDurationMs: number;
  layers: readonly string[];
  pivotPx: { x: number; y: number };
  collisionRect: { x: number; y: number; w: number; h: number };
  drawClass: 'floor' | 'sorted' | 'overhead';
  hasGlow: boolean;
  destructible: boolean;
  ySortSplit?: { trunkLayer: string; canopyLayers: readonly string[]; splitY: number };
  attributes: Record<string, string | number | boolean>;
}
export const RPG_PROP_IDS: readonly RpgPropId[] = ['wall-torch', 'brazier', 'treasure-chest', 'wooden-barrel', 'wooden-crate', 'ancient-monolith', 'knight-banner', 'round-tree'];

function spec(id: RpgPropId, name: string, w: number, h: number, frameCount: number, frameDurationMs: number,
  footprint: [number, number, number, number], hasGlow = false, destructible = false): RpgPropSpec {
  const [x, y, width, height] = footprint;
  return { id, name, w, h, frameCount, frameDurationMs, layers: hasGlow ? ['shadow', 'body', 'trim', 'glow'] : ['shadow', 'body', 'trim'],
    pivotPx: { x: x + Math.floor(width / 2), y: y + height }, collisionRect: { x, y, w: width, h: height },
    drawClass: 'sorted', hasGlow, destructible, attributes: { prop: id } };
}
export const RPG_PROP_SPECS: Readonly<Record<RpgPropId, RpgPropSpec>> = {
  'wall-torch': spec('wall-torch', 'Wall Torch', 32, 32, 4, 130, [12, 24, 8, 5], true),
  brazier: spec('brazier', 'Brazier', 32, 32, 4, 140, [6, 22, 20, 7], true),
  'treasure-chest': spec('treasure-chest', 'Treasure Chest', 32, 32, 2, 300, [4, 20, 24, 8], true),
  'wooden-barrel': spec('wooden-barrel', 'Wooden Barrel', 32, 32, 2, 300, [7, 22, 18, 7], false, true),
  'wooden-crate': spec('wooden-crate', 'Wooden Crate', 32, 32, 2, 300, [4, 20, 24, 8], false, true),
  'ancient-monolith': spec('ancient-monolith', 'Ancient Monolith', 32, 48, 2, 360, [5, 36, 22, 9], true),
  'knight-banner': spec('knight-banner', 'Knight Banner', 32, 48, 4, 160, [10, 39, 12, 6]),
  'round-tree': { ...spec('round-tree', 'Round Tree', 48, 64, 2, 420, [17, 49, 14, 10]),
    layers: ['shadow', 'trunk-collider', 'canopy-ysort', 'canopy-highlight'],
    ySortSplit: { trunkLayer: 'trunk-collider', canopyLayers: ['canopy-ysort', 'canopy-highlight'], splitY: 44 } },
};

const [ink, plum, , oxblood, wine, red, iron, slate, steel, silver, , oak, cedar, orange, gold, sand, ivory, blue, sky] = KNIGHT_20_PALETTE;
const bark = 0x542e29ff, honey = 0xce8845ff;
const pine = 0x1d382eff, fern = 0x2b593cff, turf = 0x44824aff, leaf = 0x6eab57ff, bud = 0xa0cb6bff;
type Point = [number, number];
type Layers = Record<string, Img>;

function span(img: Img, x: number, y: number, width: number, color: number) {
  for (let dx = 0; dx < width; dx++) img.set(x + dx, y, color);
}
function line(img: Img, color: number, points: Point[]) {
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1], [ex, ey] = points[i];
    const steps = Math.max(Math.abs(ex - x), Math.abs(ey - y));
    for (let j = 0; j <= steps; j++) {
      const t = steps ? j / steps : 0;
      img.set(Math.round(x + (ex - x) * t), Math.round(y + (ey - y) * t), color);
    }
  }
}

// Integer vertices and a half-open scanline fill keep adjacent facets watertight.
function poly(img: Img, color: number, points: Point[], edge = color) {
  const ys = points.map(p => p[1]);
  for (let y = Math.min(...ys); y < Math.max(...ys); y++) {
    const cuts: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x1, y1] = points[i], [x2, y2] = points[(i + 1) % points.length];
      if ((y1 > y) !== (y2 > y)) cuts.push(x1 + (y - y1) * (x2 - x1) / (y2 - y1));
    }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i < cuts.length; i += 2) {
      const start = Math.ceil(cuts[i]);
      span(img, start, y, Math.floor(cuts[i + 1]) - start + 1, color);
    }
  }
  line(img, edge, [...points, points[0]]);
}

function oval(img: Img, x: number, y: number, rx: number, ry: number, color: number) {
  for (let dy = -ry; dy <= ry; dy++) {
    const half = Math.floor((rx + 0.5) * Math.sqrt(1 - (dy / (ry + 0.5)) ** 2));
    span(img, x - half, y + dy, half * 2 + 1, color);
  }
}

function flames(img: Img, x: number, base: number, frame: number, small = false) {
  const height = (small ? 9 : 12) + [0, 1, -1, 0][frame];
  const lean = [-1, 1, 2, 0][frame];
  for (let row = 0; row < height; row++) {
    const t = row / (height - 1);
    const bend = Math.round((1 - t) * lean + Math.sin(2 * Math.PI * t) * (1 - t) * 2);
    const width = Math.round(Math.sin(t * Math.PI * 0.89) * t ** 0.5 * (small ? 3 : 5));
    const cy = base - height + row, cx = x + bend;
    span(img, cx - width, cy, width * 2 + 1, orange);
    if (row > height * 0.3) span(img, cx - width + 1, cy, Math.max(1, width + 1), gold);
    if (row > height * 0.62) span(img, cx - 1, cy, Math.max(1, width - 1), ivory);
  }
  img.set(x + [3, 4, -3, -2][frame], base - height - 1 - frame % 2, gold);
}

function torch({ body, trim, glow }: Layers, f: number) {
  poly(body, slate, [[14, 14], [19, 13], [22, 16], [22, 25], [18, 29], [14, 27], [12, 23], [12, 17]], ink);
  line(trim, steel, [[13, 21], [13, 17], [16, 15], [19, 15]]);
  poly(body, iron, [[17, 24], [20, 22], [20, 19], [22, 18], [22, 24], [18, 27], [15, 26]], ink);
  poly(body, cedar, [[10, 13], [14, 12], [18, 25], [16, 27], [14, 25]], ink);
  line(trim, honey, [[12, 16], [14, 21], [15, 23]]);
  line(trim, steel, [[14, 23], [17, 22]]);
  poly(trim, slate, [[7, 12], [17, 10], [18, 13], [15, 17], [11, 18], [8, 15]], ink);
  line(trim, silver, [[8, 13], [11, 14], [15, 13]]);
  span(trim, 10, 16, 3, steel);
  trim.set(19, 25, steel);
  oval(glow, 12, 8, 6, 7, 0xec8d2f20);
  flames(glow, 12, 13, f, true);
}

function brazier({ body, trim, glow }: Layers, f: number) {
  for (const [x, foot, y] of [[9,5,28],[22,26,28],[16,15,30]]) {
    poly(body, slate, [[x - 1, 21], [x + 2, 20], [foot + 1, y - 2], [foot + 2, y], [foot - 2, y]], ink);
    line(trim, steel, [[x, 22], [foot - 1, y - 2]]);
  }
  poly(body, iron, [[3, 15], [28, 15], [27, 20], [23, 24], [17, 26], [10, 24], [6, 21]], ink);
  poly(body, slate, [[5, 17], [15, 20], [20, 20], [18, 23], [12, 23], [8, 21]]);
  oval(body, 16, 16, 13, 5, ink);
  oval(body, 16, 15, 12, 4, steel);
  oval(body, 16, 15, 10, 3, oxblood);
  oval(body, 16, 15, 8, 2, red);
  span(trim, 9, 16, 3, orange);
  span(trim, 21, 15, 2, orange);
  for (const [x, y] of [[7,19],[12,21],[21,21],[25,19]]) {
    trim.set(x, y, gold);
    trim.set(x + 1, y, cedar);
  }
  oval(glow, 16, 11, 11, 9, 0xec8d2f20);
  flames(glow, 20, 16, (f + 1) % 4, true);
  flames(glow, 12, 16, f);
}

function chest({ body, trim, glow }: Layers, f: number) {
  const lift = f ? -4 : 0;
  poly(body, oak, [[4, 15], [25, 13], [28, 16], [28, 25], [24, 28], [5, 27], [3, 24]], ink);
  poly(body, cedar, [[5, 18], [23, 19], [23, 26], [5, 25]]);
  line(trim, bark, [[6, 22], [22, 23]]);
  poly(body, cedar, [[3, 14 + lift], [5, 10 + lift], [8, 8 + lift], [23, 8 + lift], [27, 11 + lift], [28, 15 + lift], [24, 19 + lift], [4, 18 + lift]], ink);
  poly(body, honey, [[5, 13 + lift], [8, 10 + lift], [22, 10 + lift], [24, 12 + lift], [23, 14 + lift]]);
  line(trim, oak, [[7, 11 + lift], [21, 11 + lift]]);
  line(trim, bark, [[5, 16 + lift], [23, 17 + lift], [26, 15 + lift]]);
  for (const x of [7, 20]) {
    poly(trim, slate, [[x, 10 + lift], [x + 2, 9 + lift], [x + 1, 13 + lift], [x + 1, 17 + lift], [x - 2, 17 + lift], [x - 2, 14 + lift]], iron);
    line(trim, gold, [[x - 1, 14 + lift], [x, 11 + lift], [x + 1, 10 + lift]]);
    span(trim, x, 10 + lift, 2, ivory);
    line(trim, slate, [[x - 1, 20], [x - 1, 25], [x + 1, 26]]);
    trim.set(x, 25, gold);
  }
  if (f) {
    poly(trim, plum, [[4, 15], [8, 13], [24, 13], [27, 15], [24, 19], [5, 18]], ink);
    for (const [x, y] of [[9,16],[13,15],[21,15],[18,17],[11,17],[23,16]]) {
      span(trim, x - 1, y + 1, 3, cedar);
      span(trim, x - 1, y, 3, gold);
      trim.set(x - 1, y, sand);
    }
    poly(glow, sky, [[13, 15], [15, 13], [18, 14], [16, 17]], blue);
    span(glow, 15, 14, 2, ivory);
    glow.set(20, 12, sand);
  }
  poly(trim, gold, [[14, 17 + f * 2], [17, 19 + f * 2], [15, 22 + f * 2], [12, 20 + f * 2]], oak);
  trim.set(15, 20 + f * 2, ink);
  span(trim, 13, 19 + f * 2, 2, sand);
}

function barrel({ body, trim }: Layers, f: number) {
  if (f) {
    poly(body, cedar, [[4, 23], [2, 13], [7, 17], [8, 14], [9, 24], [7, 26]], ink);
    poly(body, oak, [[9, 24], [10, 10], [12, 14], [15, 11], [14, 25]], ink);
    poly(body, cedar, [[16, 25], [19, 14], [20, 18], [24, 13], [22, 25], [18, 27]], ink);
    poly(body, honey, [[21, 26], [27, 19], [29, 18], [27, 24], [24, 28]], bark);
    line(trim, honey, [[5, 18], [7, 23]]);
    line(trim, cedar, [[12, 16], [11, 22]]);
    line(trim, iron, [[4, 23], [10, 25], [17, 24], [21, 21], [27, 22], [26, 25]]);
    line(trim, steel, [[4, 22], [10, 24], [17, 23], [21, 20], [26, 21]]);
    for (const [x, y] of [[3, 27], [8, 29], [17, 28], [27, 27]]) span(trim, x, y, 2, honey);
    return;
  }
  for (let y = 8; y <= 28; y++) {
    const half = Math.round(8 + 3 * Math.sin((y - 8) / 20 * Math.PI));
    for (let dx = -half; dx <= half; dx++) {
      const stave = Math.floor((dx / half + 1) * 11);
      const color = Math.abs(dx) === half || y === 28 && Math.abs(dx) > 5 ? ink
        : stave % 5 === 0 ? bark : dx < -half / 3 ? honey : dx < half / 3 ? cedar : oak;
      body.set(16 + dx, y, color);
    }
    for (const top of [13,22]) {
      const bow = Math.abs(y - top) <= 3;
      if (bow) for (let dx = -half; dx <= half; dx++) {
        const band = y - top - Math.round(2 * (1 - (dx / half) ** 2));
        if (band >= 0 && band < 3) trim.set(16 + dx, y, band === 2 ? iron : band === 0 && dx < 3 ? steel : slate);
      }
    }
  }
  oval(body, 16, 9, 9, 4, bark);
  oval(body, 16, 8, 9, 4, ink);
  oval(body, 16, 8, 8, 3, honey);
  oval(body, 16, 8, 6, 2, oak);
  span(trim, 11, 8, 10, cedar);
  span(trim, 13, 7, 7, bark);
  span(trim, 11, 6, 4, sand);
  for (const [x, y] of [[9, 15], [21, 15], [9, 24], [21, 24]]) trim.set(x, y, silver);
}

function crate({ body, trim }: Layers, f: number) {
  if (f) {
    poly(body, oak, [[3, 21], [6, 10], [9, 9], [7, 20], [10, 24], [8, 27]], ink);
    poly(body, cedar, [[9, 19], [7, 8], [11, 9], [13, 16], [12, 14], [15, 20]], bark);
    poly(body, oak, [[18, 23], [23, 8], [27, 7], [24, 14], [25, 13], [21, 23]], ink);
    poly(body, cedar, [[4, 27], [12, 21], [16, 22], [15, 20], [23, 19], [18, 24], [9, 28]], ink);
    poly(body, honey, [[16, 26], [20, 23], [28, 18], [29, 20], [22, 26], [21, 25], [19, 28]], bark);
    line(trim, honey, [[5, 20], [7, 12]]);
    line(trim, honey, [[7, 26], [14, 22]]);
    trim.set(8, 25, iron);
    trim.set(26, 21, iron);
    return;
  }
  poly(body, oak, [[3, 11], [9, 6], [27, 7], [28, 24], [23, 28], [3, 26]], ink);
  poly(body, honey, [[4, 11], [9, 7], [26, 8], [22, 12]]);
  poly(body, cedar, [[4, 13], [22, 14], [22, 26], [4, 25]]);
  for (const x of [8,14,19]) {
    line(trim, bark, [[x, 14], [x, 25]]);
    line(trim, oak, [[x, 11], [x + 4, 8]]);
  }
  line(trim, bark, [[24, 14], [24, 25]]);
  line(trim, honey, [[26, 10], [26, 22]]);
  poly(trim, cedar, [[4, 13], [8, 14], [22, 24], [22, 26], [19, 26], [4, 16]], bark);
  poly(trim, honey, [[4, 23], [19, 13], [22, 13], [22, 16], [7, 26], [4, 26]], bark);
  line(trim, sand, [[5, 23], [8, 21]]);
  line(trim, honey, [[4, 12], [22, 13], [26, 9]]);
  for (const [x, y] of [[5, 14], [20, 15], [5, 24], [20, 25], [25, 9]]) trim.set(x, y, iron);
}

function monolith({ body, trim, glow }: Layers, f: number) {
  poly(body, iron, [[3, 38], [10, 34], [23, 34], [28, 38], [28, 42], [23, 45], [5, 43]], ink);
  poly(body, steel, [[4, 38], [10, 35], [22, 35], [27, 38], [22, 41], [7, 40]]);
  line(trim, slate, [[14, 40], [16, 39], [15, 38], [18, 37]]);
  line(trim, silver, [[5, 39], [9, 40]]);
  poly(body, slate, [[7, 35], [10, 31], [21, 31], [25, 35], [25, 38], [21, 40], [8, 38]], ink);
  poly(body, steel, [[8, 35], [12, 32], [20, 32], [24, 35], [20, 37], [9, 36]]);
  poly(body, slate, [[9, 34], [11, 13], [13, 6], [18, 2], [21, 8], [24, 34], [20, 37], [12, 36]], ink);
  poly(body, steel, [[10, 33], [12, 14], [14, 7], [17, 4], [15, 13], [14, 33], [12, 35]]);
  poly(body, iron, [[19, 8], [20, 9], [23, 33], [20, 35], [18, 34]]);
  line(trim, silver, [[11, 25], [12, 13], [14, 7], [17, 4]]);
  line(trim, iron, [[11, 29], [14, 27], [15, 24]]);
  line(trim, steel, [[12, 30], [14, 28]]);
  line(trim, iron, [[18, 9], [17, 11], [18, 12]]);
  poly(trim, fern, [[6, 39], [7, 35], [9, 37], [10, 34], [11, 37], [14, 36], [12, 39]], pine);
  line(trim, leaf, [[7, 37], [8, 38], [10, 35]]);
  span(trim, 21, 40, 3, fern);
  const rune: Point[] = [[16,14],[19,18],[16,22],[13,18],[16,14]];
  if (f) {
    line(glow, 0x78c6fd36, [[16, 12], [21, 18], [16, 24], [11, 18], [16, 12]]);
    line(glow, 0x78c6fd36, [[17, 21], [17, 27]]);
  }
  line(glow, f ? sky : blue, rune);
  line(glow, f ? sky : blue, [[14, 23], [18, 23]]);
  line(glow, f ? sky : blue, [[16, 21], [16, 27]]);
  line(glow, f ? ivory : steel, [[14, 17], [16, 14]]);
}

const shield = [
  'ggggggg', 'g..i..g', 'g..i..g', 'giiiiig',
  'g..i..g', '.g.i.g.', '..gig..', '...g...',
];
function banner({ body, trim }: Layers, f: number) {
  poly(body, slate, [[10, 39], [15, 36], [21, 38], [23, 41], [21, 45], [11, 45], [8, 42]], ink);
  poly(body, steel, [[10, 40], [14, 37], [20, 39], [21, 41], [13, 42]]);
  line(trim, silver, [[10, 40], [13, 41]]);
  poly(body, slate, [[14, 6], [17, 6], [17, 40], [14, 41]], ink);
  line(body, steel, [[15, 8], [15, 39]]);
  poly(body, gold, [[16, 1], [19, 5], [16, 9], [13, 6]], oak);
  line(trim, ivory, [[15, 5], [16, 3]]);
  line(trim, cedar, [[3, 9], [28, 9]]);
  line(trim, gold, [[3, 8], [28, 8]]);
  for (const x of [3,28]) {
    trim.set(x, 7, sand);
    trim.set(x, 10, oak);
  }
  for (let v = 0; v < 29; v++) {
    const shift = Math.round(v / 28 * 1.8 * Math.sin(f * Math.PI / 2 - v / 8));
    for (let u = 0; u < 19; u++) {
      const hem = 28 - Math.max(0, 8 - Math.abs(u - 9));
      if (v > hem) continue;
      const fold = Math.sin((u + v * 0.12) * 0.65 + f * Math.PI / 2);
      let color = u === 0 || u === 18 || v === hem ? plum
        : u === 1 || u === 17 || v === hem - 1 ? cedar : fold < -0.65 ? oxblood : fold < 0 ? wine : red;
      const embroidery = shield[v - 6]?.[u - 6];
      if (embroidery === 'g') color = fold < -0.4 ? cedar : gold;
      if (embroidery === 'i') color = fold > 0.7 ? ivory : sand;
      body.set(6 + u + shift, 10 + v, color);
    }
  }
  for (const x of [7,13,21]) {
    line(trim, oak, [[x, 10], [x, 8], [x + 2, 8], [x + 2, 10]]);
    span(trim, x, 8, 2, sand);
  }
}

// One bough, with interlocking scallops and a broken lower shadow. Overlap
// five differently proportioned boughs before outlining the whole crown.
const bough = [
  '.........aaaa...........',
  '......aaaAAAaaa.........',
  '....aaAAAAAAAAaa........',
  '...aAAAAAAAAAAAAaa......',
  '..aaAAAAAAAaaAAAaaaa....',
  '..aAAAAAAaaAAaaaaaBBa...',
  '.aaAAAAAAAaaaaaaBBBBBa..',
  '.aAAAAAAaaaaaaaaBBBBBBa.',
  'aaAAAAaaaaaBaaaaBBaaBBa.',
  'aAAAAaaaBBaaaBBBBaaBBBCa',
  'aAAaaaBBBaaBBBBBBBBBBBCa',
  'aaaaBBBBBBBBBBBaaBBBBBCa',
  'aaBaBBBBaBBBBBBBBBBBBCc.',
  '.BBBBBBaaBBBBBBBBBBBBCcc',
  '.BBBaBBBBBBBBBBCCBBCCcc.',
  '.cBBBBBBBBBBBBBCCCCCccc.',
  '..cBBBCCBBBBCBBCCCCCcc..',
  '...ccccCCBBCCCCCccCcc...',
  '.....cccCCCCCCccc.cc....',
  '........cccCccc.........',
  '..........ccc...........',
];
function tree(layers: Layers, f: number) {
  const trunk = layers['trunk-collider'], crown = layers['canopy-ysort'], tips = layers['canopy-highlight'];
  poly(trunk, oak, [[17, 36], [27, 36], [29, 40], [26, 48], [28, 52], [34, 56], [32, 58], [26, 56], [24, 59], [20, 58], [19, 56], [13, 59], [12, 57], [17, 52], [19, 46]], ink);
  poly(trunk, cedar, [[19, 39], [23, 39], [22, 47], [21, 52], [16, 56], [19, 51], [20, 45]]);
  poly(trunk, bark, [[25, 39], [28, 38], [25, 47], [26, 52], [31, 56], [26, 54], [24, 52]]);
  line(trunk, honey, [[20, 40], [21, 44], [20, 48], [20, 50], [17, 54]]);
  line(trunk, bark, [[22, 58], [22, 54], [24, 51], [23, 47]]);
  line(trunk, honey, [[23, 54], [24, 56]]);
  poly(trunk, fern, [[13, 56], [14, 53], [16, 55], [17, 52], [17, 56], [15, 57]], pine);
  trunk.set(15, 54, leaf);
  const lobes = [
    { x: 14, y: 24, w: 26, h: 21, shade: true },
    { x: 23, y: 11, w: 23, h: 24, shade: true },
    { x: 2 + f, y: 16, w: 24, h: 24, shade: false },
    { x: 7 + f, y: 4, w: 27, h: 23, shade: false },
    { x: 17, y: 16 + f, w: 22, h: 20, shade: false },
  ];
  for (const lobe of lobes) {
    const colors: Record<string, number> = { A: lobe.shade ? turf : leaf, a: lobe.shade ? fern : turf, B: lobe.shade ? fern : 0x3a7345ff, C: fern, c: pine };
    for (let y = 0; y < lobe.h; y++) for (let x = 0; x < lobe.w; x++) {
      const symbol = bough[Math.floor(y * bough.length / lobe.h)][Math.floor(x * 24 / lobe.w)];
      if (colors[symbol]) crown.set(lobe.x + x, lobe.y + y, colors[symbol]);
    }
  }
  const leaves = crown.data.slice();
  for (let y = 1; y < crown.h - 1; y++) for (let x = 1; x < crown.w - 1; x++) {
    const i = y * crown.w + x;
    if (!leaves[i] && (leaves[i - 1] || leaves[i + 1] || leaves[i - crown.w] || leaves[i + crown.w])) crown.set(x, y, ink);
  }
  for (const [x,y] of [[17+f,9],[22+f,7],[13+f,13],[7+f,24],[11+f,21],[23,22+f],[27,20+f]]) {
    line(tips, bud, [[x - 1, y + 2], [x, y], [x + 2, y]]);
    span(tips, x + 3, y + 1, 2, leaf);
  }
  span(tips, 21 + f, 8, 2, 0xd3e588ff);
  line(tips, pine, [[10 + f, 32], [12 + f, 33], [14 + f, 32]]);
  line(tips, fern, [[29, 28 + f], [31, 29 + f], [33, 27 + f]]);
}

const paint: Record<RpgPropId, (layers: Layers, frame: number) => void> = {
  'wall-torch': torch, brazier, 'treasure-chest': chest, 'wooden-barrel': barrel, 'wooden-crate': crate,
  'ancient-monolith': monolith, 'knight-banner': banner, 'round-tree': tree,
};
const states: Record<RpgPropId, readonly string[]> = {
  'wall-torch': ['burn'], brazier: ['burn'], 'treasure-chest': ['closed', 'open'], 'wooden-barrel': ['intact', 'broken'],
  'wooden-crate': ['intact', 'broken'], 'ancient-monolith': ['pulse'], 'knight-banner': ['wave'], 'round-tree': ['sway'],
};
export function buildRpgPropAsset(id: RpgPropId, options: { name?: string } = {}): PixelAsset {
  const s = RPG_PROP_SPECS[id], { w, h } = s;
  const name = options.name?.trim() || s.name;
  if (name.length > 100) throw new RangeError('Asset name exceeds 100 characters.');
  const layers = s.layers.map(name => newLayer(name));
  const frames = Array.from({ length: s.frameCount }, () => ({ id: uid(), duration: s.frameDurationMs }));
  const tags: AnimationTag[] = states[id].map((name, i) => {
    const loop = states[id].length === 1;
    return { id: uid(), name, from: frames[i].id, to: frames[loop ? frames.length - 1 : i].id, direction: 'forward', loop };
  });
  const asset: PixelAsset = { id: uid(), name, w, h, frames, layers, tags, cels: {}, palette: [],
    metadata: { pivot: { x: s.pivotPx.x / w, y: s.pivotPx.y / h }, hitbox: { ...s.collisionRect } } };
  const palette = new Set<number>();
  for (const [i, frame] of frames.entries()) {
    const parts: Layers = {};
    for (const layer of layers) parts[layer.name] = new Img(w, h, celFor(asset, layer.id, frame.id, true)!.data);
    const box = s.collisionRect, isTree = id === 'round-tree';
    oval(parts.shadow, s.pivotPx.x + 1, s.pivotPx.y - (isTree ? 3 : 1),
      isTree ? 20 : Math.floor(box.w / 2) + 1, isTree ? 6 : 2, isTree ? 0x12002266 : 0x12002277);
    paint[id](parts, i);
    for (const img of Object.values(parts)) for (const px of img.data) if (px) palette.add(px);
  }
  asset.palette = [...palette];
  return asset;
}

export function splitTreeColliderAndCanopy(asset: PixelAsset, frameIndex = 0): {
  w: number; h: number; trunkCollider: Uint32Array; canopyYSort: Uint32Array; shadow: Uint32Array;
} {
  const frame = asset.frames[frameIndex];
  if (!frame) throw new RangeError('Tree frame does not exist.');
  function read(name: string) {
    const layer = asset.layers.find(item => item.name === name);
    if (!layer) throw new Error('Missing tree layer: ' + name);
    const cel = celFor(asset, layer.id, frame.id);
    if (cel && !cel.data) throw new Error('Load tree cel pixels before splitting.');
    return cel?.data?.slice() ?? new Uint32Array(asset.w * asset.h);
  }
  const canopyYSort = read('canopy-ysort'), highlight = read('canopy-highlight');
  for (let i = 0; i < highlight.length; i++) if (highlight[i] & 255) canopyYSort[i] = highlight[i];
  return { w: asset.w, h: asset.h, trunkCollider: read('trunk-collider'), canopyYSort, shadow: read('shadow') };
}
