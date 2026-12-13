// Automatic part labels for a finished side-view character frame, as a first guess for layer-shift animation.
// Works on any character: it uses only the silhouette (feet, trunk columns, neck, waist) and which side the
// appendages hang on, never colour names. The result is an editable label grid; an agent checks the preview and
// fixes wrong labels by hand before animating, the same way autoMaterials() is a first guess for pixel-harmony.
import { Img } from '../studio/raster.ts';

/** Label characters. 'l' (legs, hips, belt, feet) is a region too, so a preset may move the whole figure. */
export const PART_LEGEND = { b: 'body', h: 'head', t: 'tail', a: 'arm', c: 'cape', l: 'legs' } as const;
export type PartName = (typeof PART_LEGEND)[keyof typeof PART_LEGEND];
/** Paint order for layer-shift, back to front: what trails behind (cape, tail) under the body, head on top. */
export const PART_ORDER: PartName[] = ['cape', 'legs', 'arm', 'body', 'tail', 'head'];
const CHAR: Record<PartName, string> = Object.fromEntries(Object.entries(PART_LEGEND).map(([c, n]) => [n, c])) as never;

export type Facing = 'left' | 'right';
export interface PartOptions { facing?: Facing; neckY?: number; waistY?: number }
export interface PartResult {
  labels: string[];
  facing: Facing;
  /** Figure bounding box [left, top, right, bottom], inclusive. */
  bbox: [number, number, number, number];
  neckY: number;
  waistY: number;
  /** Trunk columns [left, right] (from the feet), inclusive. */
  trunk: [number, number];
  /** Motion unit in px: 1 per 40 px of figure height, at least 1. */
  unit: number;
  counts: Partial<Record<PartName, number>>;
}

const opaque = (img: Img, x: number, y: number) => (img.get(x, y) & 255) !== 0;

function runs(img: Img, y: number): [number, number][] {
  const out: [number, number][] = [];
  for (let x = 0; x < img.w; x++) {
    if (!opaque(img, x, y)) continue;
    const s = x;
    while (x + 1 < img.w && opaque(img, x + 1, y)) x++;
    out.push([s, x]);
  }
  return out;
}

export function figureUnit(height: number): number {
  return Math.max(1, Math.round(height / 40));
}

export function autoParts(img: Img, options: PartOptions = {}): PartResult {
  let left = img.w, top = img.h, right = -1, bottom = -1;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    if (!opaque(img, x, y)) continue;
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  if (right < 0) throw new Error('The frame has no opaque pixels.');
  const H = bottom - top + 1;

  // Trunk columns from the feet: the two widest runs in the bottom three rows (one if they are far apart).
  const feet = [bottom, bottom - 1, bottom - 2].filter(y => y >= top).flatMap(y => runs(img, y))
    .sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]) || a[0] - b[0]);
  const picked = [feet[0]];
  const second = feet.find(r => r[1] < feet[0][0] - 1 || r[0] > feet[0][1] + 1);
  if (second && Math.max(second[1], feet[0][1]) - Math.min(second[0], feet[0][0]) <= 0.5 * H) picked.push(second);
  for (const r of feet) {
    // other runs that overlap the chosen feet (the same foot on another row) widen the trunk a little
    if (picked.some(p => r[0] <= p[1] + 1 && r[1] >= p[0] - 1) && (r[1] - r[0]) >= (feet[0][1] - feet[0][0]) / 2) picked.push(r);
  }
  const trunk: [number, number] = [Math.min(...picked.map(r => r[0])), Math.max(...picked.map(r => r[1]))];
  const cx = (trunk[0] + trunk[1]) / 2;

  // Facing: the head band's mass outside the trunk sits behind the head (plume, hair, hood).
  const headGuess = top + Math.round(0.33 * H);
  let massL = 0, massR = 0;
  for (let y = top; y < headGuess; y++) for (let x = left; x <= right; x++) {
    if (!opaque(img, x, y)) continue;
    if (x < trunk[0]) massL++; else if (x > trunk[1]) massR++;
  }
  const facing: Facing = options.facing ?? (massL > massR * 2 ? 'right' : massR > massL * 2 ? 'left' : 'right');

  // Neck: the first row (20-50 % of the height) where the run around the trunk centre widens into shoulders.
  const centreWidth = (y: number) => {
    const rs = runs(img, y);
    if (!rs.length) return 0;
    const r = rs.find(([a, b]) => a <= cx && b >= cx) ??
      rs.reduce((best, r) => Math.abs((r[0] + r[1]) / 2 - cx) < Math.abs((best[0] + best[1]) / 2 - cx) ? r : best);
    return Math.min(r[1], trunk[1] + 2) - Math.max(r[0], trunk[0] - 2) + 1;
  };
  let neckY = options.neckY ?? -1;
  if (neckY < 0) {
    let narrow = Infinity;
    for (let y = top + Math.round(0.12 * H); y <= top + Math.round(0.5 * H); y++) {
      const w = centreWidth(y);
      if (y >= top + Math.round(0.2 * H) && w >= 1.25 * narrow && w >= 0.8 * (trunk[1] - trunk[0] + 1)) { neckY = y; break; }
      narrow = Math.min(narrow, w);
    }
    if (neckY < 0) neckY = top + Math.round(0.33 * H);
  }
  const waistY = options.waistY ?? Math.round(neckY + 0.33 * (bottom - neckY));

  const label: string[][] = Array.from({ length: img.h }, () => Array(img.w).fill('.'));
  const inTrunk = (x: number) => x >= trunk[0] - 1 && x <= trunk[1] + 1;
  const behind = (x: number) => facing === 'right' ? x < trunk[0] : x > trunk[1];
  const appendage: [number, number][] = [];
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    if (!opaque(img, x, y)) continue;
    if (y < neckY) label[y][x] = behind(x) ? CHAR.tail : CHAR.head;
    else if (inTrunk(x)) label[y][x] = y >= waistY ? CHAR.legs : CHAR.body;
    else appendage.push([x, y]);
  }

  // Appendages: 8-connected pieces outside the trunk. Per side, the sparser piece (a weapon is thin) is the arm,
  // the denser one the cape; a lone side is the arm. Specks under 3 px stay with the trunk.
  const key = (x: number, y: number) => y * img.w + x;
  const pending = new Set(appendage.map(([x, y]) => key(x, y)));
  const sides: Record<'L' | 'R', { px: [number, number][]; box: [number, number, number, number] }> = {
    L: { px: [], box: [Infinity, Infinity, -1, -1] }, R: { px: [], box: [Infinity, Infinity, -1, -1] },
  };
  for (const [sx, sy] of appendage) {
    if (!pending.has(key(sx, sy))) continue;
    const comp: [number, number][] = [];
    const stack = [[sx, sy]];
    pending.delete(key(sx, sy));
    while (stack.length) {
      const [x, y] = stack.pop()!;
      comp.push([x, y]);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const k = key(x + dx, y + dy);
        if ((dx || dy) && x + dx >= 0 && x + dx < img.w && pending.has(k)) { pending.delete(k); stack.push([x + dx, y + dy]); }
      }
    }
    if (comp.length < 3) {
      for (const [x, y] of comp) label[y][x] = y >= waistY ? CHAR.legs : CHAR.body;
      continue;
    }
    const side = sides[comp[0][0] < cx ? 'L' : 'R'];
    for (const [x, y] of comp) {
      side.px.push([x, y]);
      side.box = [Math.min(side.box[0], x), Math.min(side.box[1], y), Math.max(side.box[2], x), Math.max(side.box[3], y)];
    }
  }
  const density = (s: typeof sides.L) => s.px.length / ((s.box[2] - s.box[0] + 1) * (s.box[3] - s.box[1] + 1));
  const both = sides.L.px.length && sides.R.px.length;
  for (const name of ['L', 'R'] as const) {
    const s = sides[name], other = sides[name === 'L' ? 'R' : 'L'];
    const part = both && density(s) > density(other) ? CHAR.cape : CHAR.arm;
    for (const [x, y] of s.px) label[y][x] = part;
  }

  const labels = label.map(row => row.join(''));
  const counts: Partial<Record<PartName, number>> = {};
  for (const row of labels) for (const c of row) {
    const name = PART_LEGEND[c as keyof typeof PART_LEGEND];
    if (name) counts[name] = (counts[name] ?? 0) + 1;
  }
  return { labels, facing, bbox: [left, top, right, bottom], neckY, waistY, trunk, unit: figureUnit(H), counts };
}

/** Parse a label grid file: rows of label characters; lines starting with '#' are comments. */
export function parseLabels(text: string): string[] {
  return text.split(/\r?\n/).filter(line => line.trim() && !line.startsWith('#'));
}

export function formatLabels(result: PartResult): string {
  const legend = Object.entries(PART_LEGEND).map(([c, n]) => `${c}=${n}`).join(' ');
  return [
    `# parts ${result.labels[0].length}x${result.labels.length} facing=${result.facing} neck=${result.neckY} waist=${result.waistY} trunk=${result.trunk.join('-')}`,
    `# ${legend} .=empty. Fix wrong labels by hand, keep the size. Every opaque pixel needs a label.`,
    ...result.labels,
  ].join('\n') + '\n';
}

/** Labels must cover every opaque pixel and nothing else. Returns problems as "row,col: ..." strings. */
export function checkLabels(img: Img, labels: string[]): string[] {
  const problems: string[] = [];
  if (labels.length !== img.h || labels.some(r => r.length !== img.w)) return [`label grid must be ${img.w}x${img.h}`];
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    const c = labels[y][x];
    const on = opaque(img, x, y);
    if (on && !(c in PART_LEGEND)) problems.push(`row ${y + 1}, col ${x + 1}: opaque pixel has label "${c}"`);
    if (!on && c !== '.') problems.push(`row ${y + 1}, col ${x + 1}: empty pixel has label "${c}"`);
  }
  return problems;
}

const TINT: Record<PartName, [number, number, number]> = {
  head: [255, 220, 0], tail: [255, 0, 200], body: [0, 160, 255], arm: [255, 80, 0], cape: [0, 220, 120], legs: [120, 120, 120],
};

/** Review image: each pixel blended half-way towards its part's tint, enlarged by `zoom` (a diagnostic, not art). */
export function partsPreview(img: Img, labels: string[], zoom = 8): Img {
  const out = new Img(img.w * zoom, img.h * zoom);
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    const p = img.get(x, y);
    const name = PART_LEGEND[labels[y]?.[x] as keyof typeof PART_LEGEND];
    let px = 0;
    if ((p & 255) !== 0 && name) {
      const t = TINT[name];
      const ch = [p >>> 24, (p >>> 16) & 255, (p >>> 8) & 255].map((v, i) => Math.round(v * 0.45 + t[i] * 0.55));
      px = ((ch[0] << 24) | (ch[1] << 16) | (ch[2] << 8) | 255) >>> 0;
    } else if ((p & 255) !== 0) px = p;
    for (let j = 0; j < zoom; j++) for (let i = 0; i < zoom; i++) out.set(x * zoom + i, y * zoom + j, px);
  }
  return out;
}
