// Mistfen marsh tiles, 16 px. The pixels are the text grids below; the code only cuts, shears and joins them.
// One grid letter is one pixel and '.' leaves the pixel below untouched.
import { ATLAS_COLUMNS, CANONICAL_MASKS, TERRAIN_BITS } from '../src/studio/terrain.ts';
import { Img } from '../src/studio/raster.ts';

export const MISTFEN_PALETTE: Record<string, number> = {
  K: 0x12171dff, // outline
  1: 0x24463fff, 2: 0x3b634eff, 3: 0x547f65ff, 4: 0x86b392ff, // grass
  a: 0x2a2220ff, b: 0x372d2aff, c: 0x463a35ff, d: 0x5b4c45ff, e: 0x7b6859ff, // mud
  v: 0x0c1a24ff, w: 0x163640ff, x: 0x25505aff, y: 0x3d707bff, z: 0x86b2baff, // water
  5: 0x313840ff, 6: 0x515a62ff, 7: 0x78838aff, 8: 0xa3adb2ff, // wood and stone
  p: 0x172f39ff, q: 0x21454fff, r: 0x2f5a64ff, // wood under water
  s: 0x53684dff, t: 0x869069ff, u: 0x4f362dff, // reeds
};
const N = 16;
type Grid = readonly string[];
const ink = (letter: string) => {
  const colour = MISTFEN_PALETTE[letter];
  if (colour === undefined) throw Error(`Thiếu màu ${letter}`);
  return colour;
};

// Surfaces. Row 0 is the line the feet stand on.
const GRASS: Grid = [
  'K4KK34KKK4KK43KK',
  '3443344334433443',
  '3334333333343333',
  '2332333223332332',
  '2223222222222322',
  '1222112222112221',
  '1121K1122K.K1211',
  'K1K..K11K...K1KK',
];
const MUD: Grid = [
  'KKKKKKKKKKKKKKKK',
  'eedeeeddeeeeddee',
  'ddddcddddddcdddd',
  'dcddccdcddccddcd',
  'ccdccccccdcccccc',
];
// Lit soil under any surface, fading into the plain dark body.
const SOIL: Grid = [
  'cccccccccccccccc',
  'cccccccccccccccc',
  'ccdccccccccdcccc',
  'ccccccdccccccccc',
  'cdccccccccccccdc',
  'ccccccccdccccccc',
  'cccbccccccccbccc',
  'ccccccbccccccccb',
  'bccccccccbcccccc',
  'cccbbcccccccbbcc',
  'bccccccbbccccccb',
  'bbbcccbbbbccbbbb',
  'bbbbbbbbbbbbbbbb',
  'bbabbbbbaabbbbab',
  'aaaabbaaaaaabbaa',
  'aaaaaaaaaaaaaaaa',
];
const BODY: Grid = Array(16).fill('aaaaaaaaaaaaaaaa');
/** Spare slot: the same body with a few lighter clods, mixed in by weight. */
const BODY_ALT: Grid = [
  'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaabbbaaa', 'aaaaaaaaabccbaaa', 'aaaaaaaaaabbaaaa', 'aaaaaaaaaaaaaaaa',
  'aaaaaaaaaaaaaaaa', 'aabbaaaaaaaaaaaa', 'aabaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', 'aaaaaabbaaaaaaaa', 'aaaaabcbaaaaabaa',
  'aaaaaabaaaaaaaaa', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa',
];
// Walls, from the outside in. The left wall faces the light.
const WALL_LEFT: Grid = [
  'Kdcb', 'Kecb', 'Kdccb', 'Kdcb', 'Kecbb', 'Kdcb', 'Kdcb', 'Kdccb', 'Kecb', 'Kdcb', 'Kdcbb', 'Kdcb', 'Kecb', 'Kdccb', 'Kdcb', 'Kdcb',
];
const WALL_RIGHT: Grid = [
  'Kbb', 'Kcb', 'Kcbb', 'Kcb', 'Kbb', 'Kcb', 'Kcbb', 'Kcb', 'Kcb', 'Kbb', 'Kcb', 'Kcbb', 'Kcb', 'Kcb', 'Kbb', 'Kcb',
];

export function paste(to: Img, from: Img, x: number, y: number, flip = false) {
  for (let v = 0; v < from.h; v++) for (let u = 0; u < from.w; u++) {
    const pixel = from.get(flip ? from.w - 1 - u : u, v);
    if (pixel & 255) to.set(x + u, y + v, pixel);
  }
}

type Surface = 'grass' | 'mud';
/** Colour `depth` pixels below the standing line in column x. */
function ground(surface: Surface, x: number, depth: number, strip = 99): number {
  const top = surface === 'grass' ? GRASS : MUD;
  if (depth < Math.min(top.length, strip)) {
    const letter = top[depth][x];
    if (letter !== '.') return ink(surface === 'grass' && depth === strip - 1 && depth > 0 ? (depth % 2 ? 'K' : '1') : letter);
  }
  return ink(depth < N ? SOIL[depth][x] : BODY[depth % N][x]);
}
function walls(img: Img, left: boolean, right: boolean, from: number, to = N) {
  for (let y = from; y < to; y++) {
    if (left) [...WALL_LEFT[y]].forEach((c, i) => img.set(i, y, ink(c)));
    if (right) [...WALL_RIGHT[y]].forEach((c, i) => img.set(N - 1 - i, y, ink(c)));
  }
}
/** Rounds an outside corner whose top row is `y`. Grass hangs a little way down the side. */
function corner(img: Img, surface: Surface, left: boolean, y: number) {
  const at = (i: number) => left ? i : N - 1 - i;
  if (surface === 'grass') {
    const drape = ['.K', 'K3', 'K3', 'K2', 'K2', 'K1', '.K'];
    drape.forEach((row, dy) => { if (y + dy < N) [...row].forEach((c, i) => { if (c !== '.') img.set(at(i), y + dy, ink(c)); }); });
  } else { img.set(at(1), y, ink('K')); img.set(at(0), y + 1, ink('K')); }
  img.set(at(0), y, 0);
}

export function groundTile(surface: Surface, mask: number): Img {
  const img = new Img(N, N), open = (bit: number) => !(mask & bit);
  const top = open(TERRAIN_BITS.N), left = open(TERRAIN_BITS.W), right = open(TERRAIN_BITS.E), bottom = open(TERRAIN_BITS.S);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) img.set(x, y, top ? ground(surface, x, y) : ink(BODY[y][x]));
  walls(img, left, right, top ? (surface === 'grass' ? 6 : 2) : 0);
  if (bottom) for (let x = 0; x < N; x++) {
    img.set(x, 15, ink('K')); img.set(x, 14, ink('b'));
    if ((x * 5) % 7 < 3) img.set(x, 13, ink('b'));
  }
  if (top && left) corner(img, surface, true, 0);
  if (top && right) corner(img, surface, false, 0);
  if (bottom && left) { img.set(0, 15, 0); img.set(1, 14, ink('K')); }
  if (bottom && right) { img.set(15, 15, 0); img.set(14, 14, ink('K')); }
  // Inside corners: a wall above meets a floor beside it.
  for (const [bit, a, b, east] of [[TERRAIN_BITS.NE, TERRAIN_BITS.N, TERRAIN_BITS.E, true], [TERRAIN_BITS.NW, TERRAIN_BITS.N, TERRAIN_BITS.W, false]] as const) {
    if (open(a) || open(b) || !open(bit)) continue;
    // The soil of the floor beside it tapers off instead of stopping at the cell edge.
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const depth = y + 2 * (east ? N - 1 - x : x) + 1;
      if (depth < N) img.set(x, y, ink(SOIL[depth][x]));
    }
    const rows = surface === 'grass' ? ['K2', '321', '211', '11K', '1K'] : ['Kd', 'dcc', 'ccb', 'cb'];
    rows.forEach((row, y) => [...row].forEach((c, i) => img.set(east ? N - 1 - i : i, y, ink(c))));
  }
  for (const [bit, a, b, x] of [[TERRAIN_BITS.SE, TERRAIN_BITS.S, TERRAIN_BITS.E, 15], [TERRAIN_BITS.SW, TERRAIN_BITS.S, TERRAIN_BITS.W, 0]] as const) {
    if (!open(a) && !open(b) && open(bit)) img.set(x, 15, ink('K'));
  }
  return img;
}

/** Ground whose standing line starts at row `line(x)`. Rows above it stay empty; negative lines give the cell below a slope. */
function cut(surface: Surface, line: (x: number) => number, strip?: (x: number) => number): Img {
  const img = new Img(N, N);
  for (let x = 0; x < N; x++) for (let y = Math.max(0, line(x)); y < N; y++) img.set(x, y, ground(surface, x, y - line(x), strip?.(x)));
  return img;
}
const half = (surface: Surface, end?: 'left' | 'right') => {
  const img = cut(surface, () => 8);
  walls(img, end === 'left', end === 'right', surface === 'grass' ? 14 : 10);
  if (end) corner(img, surface, end === 'left', 8);
  return img;
};
const fade = [99, 99, 99, 99, 8, 8, 7, 7, 6, 5, 5, 4, 3, 2, 0, 0];
function meet(grassLeft: boolean): Img {
  const img = new Img(N, N);
  for (let x = 0; x < N; x++) {
    const depth = fade[grassLeft ? x : N - 1 - x];
    for (let y = 0; y < N; y++) img.set(x, y, y < depth ? ground('grass', x, y, depth) : ground('mud', x, y));
  }
  return img;
}
function draw(rows: Grid, top = 0): Img {
  const img = new Img(N, N);
  rows.forEach((row, y) => {
    if (row.length !== N) throw Error(`Dòng ${y} dài ${row.length}: ${row}`);
    [...row].forEach((c, x) => { if (c !== '.') img.set(x, top + y, ink(c)); });
  });
  return img;
}
const flat = (letter: string, rows: Record<number, string> = {}) => draw(Array.from({ length: N }, (_, y) => rows[y] ?? letter.repeat(N)));
const POST = '.....K8765K.....', SUNK = '.....prqqpp.....';

export interface Piece {
  name: string; title: string; img: Img; collision: 'empty' | 'solid' | 'one-way'; floor?: [number, number];
  attributes?: Record<string, string | number | boolean>;
}
const solid = (name: string, title: string, img: Img, floor: [number, number], surface: string): Piece =>
  ({ name, title, img, collision: 'solid', floor, attributes: { piece: name, surface } });
const art = (name: string, title: string, img: Img, attributes: Record<string, string> = {}): Piece =>
  ({ name, title, img, collision: 'empty', attributes: { piece: name, ...attributes } });
const water = (name: string, title: string, img: Img, depth: string) => art(name, title, img, { surface: 'water', depth });
const deck = (name: string, title: string, img: Img): Piece =>
  ({ name, title, img, collision: 'one-way', attributes: { piece: name, surface: 'wood' } });

const DECK: Grid = ['KKKKKKKKKKKKKKKK', '8878887K88788887', '7777677K77777767', '6676666K66667666', 'KKKKKKKKKKKKKKKK', '5565555555655555', 'KKKKKKKKKKKKKKKK'];
const DECK_B: Grid = ['KKKKKKKKKKKKKKKK', '8887K88878888K88', '7767K77777677K77', '6666K66766666K67', 'KKKKKKKKKKKKKKKK', '5555556555555655', 'KKKKKKKKKKKKKKKK'];
const end = (rows: Grid, left: boolean): Grid => rows.map((row, y) => {
  const edge = y === 0 || y === 6 ? '.KK' : 'K' + row.slice(1, 3);
  return left ? edge + row.slice(3) : row.slice(0, 13) + [...edge].reverse().join('');
});
function withPost(rows: Grid): Img {
  const img = draw(Array(N).fill(POST));
  paste(img, draw(rows), 0, 0);
  return img;
}

export function mistfenPieces(): Piece[] {
  const up = (x: number) => -(x >> 1), down = (x: number) => x >> 1;
  const list: Piece[] = [];
  for (const s of ['grass', 'mud'] as const) {
    const vn = s === 'grass' ? 'cỏ' : 'bùn';
    list.push(
      solid(`${s}-up-low`, `Dốc ${vn} lên phải, nửa thấp`, cut(s, x => 15 + up(x)), [0, 8], s),
      solid(`${s}-up-high`, `Dốc ${vn} lên phải, nửa cao`, cut(s, x => 7 + up(x)), [8, 16], s),
      solid(`${s}-down-high`, `Dốc ${vn} xuống phải, nửa cao`, cut(s, down), [16, 8], s),
      solid(`${s}-down-low`, `Dốc ${vn} xuống phải, nửa thấp`, cut(s, x => 8 + down(x)), [8, 0], s));
  }
  for (const s of ['grass', 'mud'] as const) {
    const vn = s === 'grass' ? 'cỏ' : 'bùn';
    list.push(
      solid(`${s}-half-left`, `Nửa bậc ${vn}, đầu trái`, half(s, 'left'), [8, 8], s),
      solid(`${s}-half`, `Nửa bậc ${vn}`, half(s), [8, 8], s),
      solid(`${s}-half-right`, `Nửa bậc ${vn}, đầu phải`, half(s, 'right'), [8, 8], s),
      solid(s === 'grass' ? 'grass-to-mud' : 'mud-to-grass', s === 'grass' ? 'Chuyển cỏ sang bùn' : 'Chuyển bùn sang cỏ', meet(s === 'grass'), [16, 16], 'mixed'));
  }
  // Cells under slopes and half steps, so the soil keeps one depth below the standing line.
  list.push(
    art('grass-under-up', 'Dưới dốc cỏ lên phải', cut('grass', x => -1 + up(x))),
    art('grass-under-down', 'Dưới dốc cỏ xuống phải', cut('grass', x => -8 + down(x))),
    art('mud-under-up', 'Dưới dốc bùn lên phải', cut('mud', x => -1 + up(x))),
    art('mud-under-down', 'Dưới dốc bùn xuống phải', cut('mud', x => -8 + down(x))),
    art('under-up-high', 'Dưới nửa cao lên phải', cut('mud', x => -9 + up(x))),
    art('under-down-high', 'Dưới nửa cao xuống phải', cut('mud', x => -16 + down(x))),
    art('under-half', 'Dưới nửa bậc', draw(SOIL)));

  // On a sloping shore the water stops at the mud.
  const shore = (img: Img, ground: (x: number) => number) => {
    for (let x = 0; x < N; x++) for (let y = ground(x); y < N; y++) img.set(x, y, 0);
    return img;
  };
  const line = (a: string, b: string, c: string) => draw([a, b, c, 'wwwwwwwwwwwwwwww', 'wwwwwwwwwwwwwwww'], 11);
  list.push(
    water('water-top', 'Mặt nước', line('yyzzyyyxyzzzyyyx', 'xxxyxxxxxxyxxxxx', 'wwxxwwwwwwwxxwww'), 'surface'),
    water('water-top-b', 'Mặt nước 2', line('zzyyyxxyyyyzzyyy', 'xyxxxxxxxxxxxyxx', 'wwwwwxxxwwwwwwww'), 'surface'),
    water('water-bank-left', 'Mặt nước sát bờ trái', line('zzzzyyyxyzzzyyyx', 'zyxxxxxxxxyxxxxx', 'yxwwwwwwwwwxxwww'), 'surface'),
    water('water-bank-right', 'Mặt nước sát bờ phải', line('yyzzyyyxyyyyzzzz', 'xxxyxxxxxxxxxxyz', 'wwxxwwwwwwwwwwxy'), 'surface'),
    water('water-shore-left', 'Mép nước trên dốc xuống phải', shore(line('yyzzzzzzyzzzyyyx', 'xxxyxxzzzzyxxxxx', 'wwxxwwwwyyyxxwww'), x => 8 + down(x)), 'surface'),
    water('water-shore-right', 'Mép nước trên dốc lên phải', shore(line('yyzzyyyxzzzzzzyy', 'xxxyxxxyzzzzxxxx', 'wwxxwyyyyywwwwww'), x => 15 + up(x)), 'surface'),
    water('water-body', 'Lòng nước', flat('w', { 4: 'wwwwxxxwwwwwwwww', 11: 'wwwwwwwwwwwxxwww' }), 'deep'),
    water('water-fade', 'Nước nông xuống sâu', draw([...Array(4).fill('w'.repeat(N)), 'wwwwwvvvwwwwwwww', 'wwwwwwwwwwwwwwww', 'vvwwwwwwwvvvvwwv', 'wwwwvvvwwwwwwwww', 'vvvvvwwvvvvwwvvv', 'vwwvvvvvvwwvvvvv', ...Array(6).fill('v'.repeat(N))]), 'deep'),
    water('water-deep', 'Nước sâu', flat('v', { 5: 'vvvvvvvvvwwvvvvv', 13: 'vvwwvvvvvvvvvvvv' }), 'deep'));

  list.push(
    deck('dock-left', 'Bến gỗ, đầu trái', draw(end(DECK_B, true))),
    deck('dock', 'Bến gỗ', draw(DECK)),
    deck('dock-post', 'Bến gỗ có cọc', withPost(DECK_B)),
    deck('dock-right', 'Bến gỗ, đầu phải', draw(end(DECK, false))),
    art('post-head', 'Đầu cọc trên sàn', draw(['......KKKK......', '.....K8887K.....', '.....K7776K.....', POST, '.....K8775K.....', POST, POST], 9)),
    art('post', 'Cọc', draw(['.....K8765K.....', '.....K8765K.....', '.....K8665K.....', '.....K8765K.....', '.....K7765K.....', '.....K8765K.....', '.....K8755K.....', '.....K8765K.....', '.....K8765K.....', '.....K8765K.....', '.....K7665K.....', '.....K8765K.....', '.....K8765K.....', '.....K8755K.....', '.....K8765K.....', '.....K8765K.....'])),
    art('post-water', 'Cọc chạm mặt nước', draw(['....zK8765Kz....', '...zzzyyyyzzz...', '....yprqqpy.....', SUNK, SUNK, SUNK], 10)),
    art('post-under', 'Cọc dưới nước', draw([SUNK, SUNK, '.....prqpp......', SUNK, SUNK, '.....pqqqpp.....', SUNK, SUNK, SUNK, '.....prqppp.....', SUNK, SUNK, SUNK, '.....pqqqpp.....', SUNK, SUNK])),
    art('post-foot', 'Chân cọc dưới đáy', draw([SUNK, SUNK, '.....pqqqpp.....', SUNK, SUNK, SUNK, '.....prqppp.....', SUNK, SUNK, SUNK, SUNK, '.....pqqppp.....', '.....pqqppp.....', '....pqqqqppp....', '..ppqrqpqrqppp..', '.pqqrqqpqqqqqpp.'])),

    art('tuft', 'Bụi cỏ', draw(['.........4......', '..4......3..4...', '..3..4..43..3...', '.43.43..32.43.4.', '.324323432332433'], 11)),
    art('tuft-small', 'Cỏ thưa', draw(['....4...........', '....3......4....', '...43..4..43....'], 13)),
    art('roots', 'Rễ dưới cỏ', draw(['...e.......e....', '...d.......de...', '..ed......d.d...', '..d.d.....d..d..', '.d..d....d......', '....d...........', '...d............'], 7)),
    art('stones', 'Sỏi trong đất', draw(['..........76....', '..........65....', '................', '..765...........', '..655......6....', '................', '.......65.......'], 5)),
    art('reed', 'Lau sậy', draw(['....t.....s.....', '....s.....t..s..', '..t.s..t..s..s..', '..s.s..s..s..t..', '..s.t..s..t..s..', '..s.s..t..s..s..', '..t.s..s..s..s..', '..s.s..s..s.s...', '...ss..s..s.s...', '...st..s.s..s...', '...ss..s.s.s....', '...ss..s.ss.....', '...ss.s..ss.....', '....s.s..ss.....', '....sss..s......', '....sss..s......'])),
    art('reed-top', 'Ngọn lau sậy', draw(['....t...........', '....u...........', '...uu.....t.....', '...uu.....u.....', '...uu....uu.....', '....u....uu.....', '....t....uu.....', '....s.....u.....', '....s.....t..t..', '....t.....s..s..', '....s..t..s..s..', '....s..s..s..s..'], 4)),
    art('lily', 'Lá súng', draw(['.......zt.......', '..2344.st.4432..', '.12333322333321.', '..111222222111..'], 9)));
  if (list.length !== 48) throw Error(`Cần 48 mảnh, đang có ${list.length}`);
  return list;
}

const sheet = (tiles: readonly Img[]) => {
  const out = new Img(N * ATLAS_COLUMNS, N * 6);
  tiles.forEach((t, i) => paste(out, t, i % ATLAS_COLUMNS * N, Math.floor(i / ATLAS_COLUMNS) * N));
  return out;
};
export const groundAtlas = (surface: Surface): Img => sheet([...CANONICAL_MASKS.map(mask => groundTile(surface, mask)), draw(BODY_ALT)]);
export const pieceAtlas = (): Img => sheet(mistfenPieces().map(p => p.img));
