/**
 * Pixel harmony: clean a pixelized master sprite (for example an ImageGen concept run through
 * Agent Sprite Forge `pixel_look.py master`) and export it at several sizes.
 *
 * Per target size: material ramps sized to the target -> noise cleanup at master size ->
 * area-weighted label downscale (never nearest) -> 1px outer outline -> cluster merge and lone
 * interior line removal (eyes and face lines protected) -> hue-shifted ramps.
 * Sizes larger than the master are refused: a bigger sprite needs a bigger master.
 *
 * Mirrors .claude/skills/pixelharmony/pixelharmony.py (same pixel data and rounding).
 */
import { Img, pack } from '../studio/raster.ts';

export interface HarmonySpec {
  materials: Record<string, string[]>;
  line?: string;
  skin?: string[];
  metal?: string[];
  protect?: string[];
  max_tones?: Record<string, number>;
  ramps?: Record<string, Record<string, string[]>>;
  note?: string;
}

export interface HarmonyResult {
  size: number;
  image: Img;
  colours: number;
  loneRate: number;
}

type RGB = [number, number, number];
type Lab = [number, number, number];

// ------------------------------------------------------------------ helpers
/** Python 3 round(): half to even. */
function pyRound(v: number): number {
  const f = Math.floor(v);
  const d = v - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

function lin(c: number): number {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function gam(c: number): number {
  c = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, pyRound(c * 255)));
}

function cbrt(v: number): number {
  return Math.sign(v) * Math.abs(v) ** (1 / 3);
}

export function oklab([r8, g8, b8]: RGB): Lab {
  const r = lin(r8), g = lin(g8), b = lin(b8);
  const l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

export function fromOklab(L: number, a: number, b: number): RGB {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [
    gam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    gam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    gam(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s),
  ];
}

const key = (c: RGB) => (c[0] << 16) | (c[1] << 8) | c[2];
const unkey = (k: number): RGB => [(k >> 16) & 255, (k >> 8) & 255, k & 255];
export const hex = (c: RGB) => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
export const unhex = (s: string): RGB => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)) as RGB;

/** Counter.most_common(1) with Python's tie order (first inserted wins). */
function mostCommon<K>(items: Iterable<K>): [K, number] | undefined {
  const m = new Map<K, number>();
  for (const k of items) m.set(k, (m.get(k) ?? 0) + 1);
  return mostCommonMap(m);
}

function mostCommonMap<K>(m: Map<K, number>): [K, number] | undefined {
  let best: [K, number] | undefined;
  for (const [k, v] of m) if (!best || v > best[1]) best = [k, v];
  return best;
}

const N4: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const N8: [number, number][] = [];
for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) if (dx || dy) N8.push([dx, dy]);

/** Opaque colour counts in scan order (alpha > 127). */
export function colourCounts(img: Img): Map<number, number> {
  const cnt = new Map<number, number>();
  for (const p of img.data) {
    if ((p & 255) <= 127) continue;
    const k = p >>> 8;
    cnt.set(k, (cnt.get(k) ?? 0) + 1);
  }
  return cnt;
}

// ------------------------------------------------------------------ analyze
const chroma = (l: Lab) => Math.hypot(l[1], l[2]);
const hueDeg = (l: Lab) => (((Math.atan2(l[2], l[1]) * 180) / Math.PI) % 360 + 360) % 360;

/** First guess at material groups; an agent should review and edit the result. */
export function autoMaterials(img: Img): HarmonySpec {
  const cnt = colourCounts(img);
  const total = [...cnt.values()].reduce((a, b) => a + b, 0);
  const cols = [...cnt.keys()];
  const lab = new Map(cols.map(k => [k, oklab(unkey(k))]));
  const L = (k: number) => lab.get(k)!;
  const line = cols.filter(c => L(c)[0] < 0.2 && chroma(L(c)) < 0.04);
  let rest = cols.filter(c => !line.includes(c));
  const skin = rest.filter(c => L(c)[0] > 0.75 && chroma(L(c)) > 0.05 && chroma(L(c)) < 0.11 &&
    hueDeg(L(c)) >= 50 && hueDeg(L(c)) <= 80);
  rest = rest.filter(c => !skin.includes(c));
  const neutral = rest.filter(c => chroma(L(c)) < 0.03 && L(c)[0] > 0.38);
  rest = rest.filter(c => !neutral.includes(c));
  const accent = rest.filter(c => cnt.get(c)! / total < 0.004 && chroma(L(c)) > 0.09);
  rest = rest.filter(c => !accent.includes(c));
  const groups = rest.map(c => [c]);
  const d = (a: number, b: number) => Math.hypot(L(a)[1] - L(b)[1], L(a)[2] - L(b)[2]);
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        let m = Infinity;
        for (const a of groups[i]) for (const b of groups[j]) m = Math.min(m, d(a, b));
        if (m < 0.032) { groups[i].push(...groups.splice(j, 1)[0]); merged = true; break outer; }
      }
    }
  }
  const mats: [string, number[]][] = [];
  if (line.length) mats.push(['line', line]);
  if (skin.length) mats.push(['skin', skin]);
  if (neutral.length) mats.push(['neutral', neutral]);
  const weight = (g: number[]) => g.reduce((s, c) => s + cnt.get(c)!, 0);
  const sorted = groups.map((g, i) => [g, i] as const).sort((a, b) => weight(b[0]) - weight(a[0]) || a[1] - b[1]);
  sorted.forEach(([g], k) => mats.push([`m${k}`, g]));
  accent.forEach((c, k) => mats.push([`accent${k}`, [c]]));
  const materials: Record<string, string[]> = {};
  for (const [name, cs] of mats) {
    materials[name] = cs.map(c => hex(unkey(c))).sort((a, b) => oklab(unhex(a))[0] - oklab(unhex(b))[0]);
  }
  return {
    materials,
    line: 'line',
    skin: skin.length ? ['skin'] : [],
    protect: accent.map((_, k) => `accent${k}`),
    note: 'Rename/move colours between groups as needed. Colours in one group = one material ramp, dark to light.',
  };
}

// ------------------------------------------------------------------ ramps
function tonesFor(height: number, share: number, ncolors: number, isLine: boolean): number {
  if (isLine) return 1;
  let base = height <= 40 ? 2 : height <= 80 ? 4 : 5;
  if (share < 0.03) base = Math.min(base, height <= 40 ? 1 : 2);
  return Math.max(1, Math.min(base, ncolors));
}

interface Ramps {
  /** colour key -> label */
  cmap: Map<number, number>;
  /** material index -> tone colours */
  ramps: RGB[][];
}

function buildRamps(spec: HarmonySpec, names: string[], cnt: Map<number, number>, height: number, hueShift: boolean): Ramps {
  const total = [...cnt.values()].reduce((a, b) => a + b, 0);
  const cmap = new Map<number, number>();
  const ramps: RGB[][] = names.map(() => []);
  names.forEach((name, mi) => {
    const cols = spec.materials[name].map(c => key(unhex(c))).filter(c => cnt.has(c));
    if (!cols.length) return;
    const materialPixels = cols.reduce((s, c) => s + cnt.get(c)!, 0);
    const share = materialPixels / total;
    let k = tonesFor(height, share, cols.length, name === spec.line);
    if (spec.max_tones && name in spec.max_tones) k = Math.max(1, Math.min(k, spec.max_tones[name]));
    const labs = new Map(cols.map(c => [c, oklab(unkey(c))]));
    const lab = (c: number) => labs.get(c)!;
    cols.sort((a, b) => lab(a)[0] - lab(b)[0]);
    // Keep a specular white only if it occupies a small accent and has its
    // own tone. Otherwise fold it into the next lightest metal BEFORE fitting
    // so the white cannot take a centroid away from the base or shadow.
    const metal = spec.metal?.includes(name) ??
      /(^|[-_ ])(steel|metal|iron|silver|armou?r|gold|neutral)($|[-_ ])/i.test(name);
    if (height <= 40 && k <= 2 && metal && name !== spec.line) {
      const white = cols.filter(c => lab(c)[0] >= 0.88 && chroma(lab(c)) <= 0.06);
      const body = cols.filter(c => !white.includes(c));
      const glints = white.reduce((sum, c) => sum + cnt.get(c)!, 0);
      if (glints && body.length && (body.length >= k || glints * 20 > materialPixels)) {
        for (const c of white) labs.set(c, lab(body[body.length - 1]));
        cols.sort((a, b) => lab(a)[0] - lab(b)[0]);
      }
    }
    const cent = k > 1
      ? Array.from({ length: k }, (_, i) => lab(cols[pyRound((i * (cols.length - 1)) / Math.max(1, k - 1))])[0])
      : [0];
    const assign = new Map<number, number>();
    for (let it = 0; it < 20; it++) {
      for (const c of cols) {
        let bi = 0;
        for (let i = 1; i < k; i++) if (Math.abs(lab(c)[0] - cent[i]) < Math.abs(lab(c)[0] - cent[bi])) bi = i;
        assign.set(c, bi);
      }
      for (let i = 0; i < k; i++) {
        const mem = cols.filter(c => assign.get(c) === i);
        if (mem.length) {
          cent[i] = mem.reduce((s, c) => s + lab(c)[0] * cnt.get(c)!, 0) / mem.reduce((s, c) => s + cnt.get(c)!, 0);
        }
      }
    }
    const order = Array.from({ length: k }, (_, i) => i).sort((a, b) => cent[a] - cent[b] || a - b);
    const rank = new Map(order.map((i, r) => [i, r]));
    const toneCols: Lab[] = [];
    for (const i of order) {
      let mem = cols.filter(c => assign.get(c) === i);
      if (!mem.length) {
        let best = cols[0];
        for (const c of cols) if (Math.abs(lab(c)[0] - cent[i]) < Math.abs(lab(best)[0] - cent[i])) best = c;
        mem = [best];
      }
      let dom = mem[0];
      for (const c of mem) if (cnt.get(c)! > cnt.get(dom)!) dom = c;
      if (i === order[order.length - 1] && order.length > 1) {
        const big = mem.filter(c => cnt.get(c)! >= 0.5 * cnt.get(dom)!);
        let top = big[0];
        for (const c of big) if (lab(c)[0] > lab(top)[0]) top = c;
        dom = top;
      }
      toneCols.push([...lab(dom)] as Lab);
    }
    if (hueShift && !(spec.protect ?? []).includes(name)) {
      const mid = (k - 1) / 2;
      toneCols.forEach(([L, A, B], r) => {
        const t = k > 1 ? (r - mid) / Math.max(1, mid) : 0;
        const C = Math.hypot(A, B);
        let h = Math.atan2(B, A);
        const target = ((t < 0 ? 305 : 75) * Math.PI) / 180;
        const lim = (((t < 0 ? 14 : 8) * Math.PI) / 180) * Math.abs(t);
        let dh = Math.atan2(Math.sin(target - h), Math.cos(target - h));
        dh = Math.max(-lim, Math.min(lim, dh));
        if (C < 0.03) {
          A += Math.cos(target) * 0.012 * Math.abs(t);
          B += Math.sin(target) * 0.012 * Math.abs(t);
        } else {
          h += dh;
          A = C * Math.cos(h);
          B = C * Math.sin(h);
        }
        toneCols[r] = [L, A, B];
      });
    }
    if (name === spec.line) {
      const [L, A, B] = toneCols[0];
      toneCols[0] = [L, A + 0.006, B - 0.012];
    }
    ramps[mi] = toneCols.map(t => fromOklab(...t));
    const pinned = spec.ramps?.[name]?.[String(k)];
    if (pinned) ramps[mi] = pinned.map(unhex);
    for (const c of cols) cmap.set(c, mi * 16 + (k > 1 ? rank.get(assign.get(c)!)! : 0));
  });
  return { cmap, ramps };
}

// ------------------------------------------------------------------ label grid ops
const NONE = -1;
type Grid = number[][];
const mat = (l: number) => (l < 0 ? -1 : l >> 4);
const tone = (l: number) => l & 15;
const copy = (g: Grid) => g.map(r => r.slice());

function* components(L: Grid, W: number, H: number): Generator<[number, [number, number][]]> {
  const seen = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (L[y][x] === NONE || seen[y * W + x]) continue;
      const lab = L[y][x];
      const st: [number, number][] = [[x, y]];
      seen[y * W + x] = 1;
      const comp: [number, number][] = [];
      while (st.length) {
        const [a, b] = st.pop()!;
        comp.push([a, b]);
        for (const [dx, dy] of N4) {
          const px = a + dx, py = b + dy;
          if (px >= 0 && px < W && py >= 0 && py < H && !seen[py * W + px] && L[py][px] === lab) {
            seen[py * W + px] = 1;
            st.push([px, py]);
          }
        }
      }
      yield [lab, comp];
    }
  }
}

function cleanNative(L: Grid, W: number, H: number, line: number, protect: Set<number>): Grid {
  for (let pass = 0; pass < 2; pass++) {
    const nw = copy(L);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const l = L[y][x];
        if (l === NONE || mat(l) === line || protect.has(mat(l))) continue;
        const nb: number[] = [];
        for (const [dx, dy] of N4) if (x + dx >= 0 && x + dx < W && y + dy >= 0 && y + dy < H) nb.push(L[y + dy][x + dx]);
        if (nb.includes(l)) continue;
        const same = nb.filter(n => n !== NONE && mat(n) === mat(l));
        if (same.length >= 2) nw[y][x] = mostCommon(same)![0];
      }
    }
    L = nw;
  }
  return L;
}

function downscale(L: Grid, W: number, H: number, s: number, line: number, protect: Set<number>, LT: number) {
  const TW = Math.max(1, pyRound(W * s)), TH = Math.max(1, pyRound(H * s));
  const out: Grid = Array.from({ length: TH }, () => new Array(TW).fill(NONE));
  for (let ty = 0; ty < TH; ty++) {
    for (let tx = 0; tx < TW; tx++) {
      const x0 = tx / s, x1 = (tx + 1) / s, y0 = ty / s, y1 = (ty + 1) / s;
      const wts = new Map<number, number>();
      for (let y = Math.trunc(y0); y < Math.min(H, Math.ceil(y1)); y++) {
        const oy = Math.min(y1, y + 1) - Math.max(y0, y);
        for (let x = Math.trunc(x0); x < Math.min(W, Math.ceil(x1)); x++) {
          const ox = Math.min(x1, x + 1) - Math.max(x0, x);
          if (ox > 0 && oy > 0) wts.set(L[y][x], (wts.get(L[y][x]) ?? 0) + ox * oy);
        }
      }
      let tot = 0;
      for (const v of wts.values()) tot += v;
      const trans = wts.get(NONE) ?? 0;
      wts.delete(NONE);
      if (!wts.size || trans > tot * 0.5) continue;
      let accSum = 0;
      let accBest: [number, number] | undefined;
      for (const [k, v] of wts) {
        if (!protect.has(mat(k))) continue;
        accSum += v;
        if (!accBest || v > accBest[1]) accBest = [k, v];
      }
      if (accBest && accSum >= Math.min(0.2, 0.6 * s * s) * tot) { out[ty][tx] = accBest[0]; continue; }
      let lineW = 0;
      for (const [k, v] of wts) if (mat(k) === line) lineW += v;
      if (lineW >= LT * tot) { out[ty][tx] = line * 16; continue; }
      const mw = new Map<number, number>();
      for (const [k, v] of wts) if (mat(k) !== line) mw.set(mat(k), (mw.get(mat(k)) ?? 0) + v);
      if (!mw.size) { out[ty][tx] = line * 16; continue; }
      const m = mostCommonMap(mw)![0];
      let lv = 0;
      for (const [k, v] of wts) if (mat(k) === m) lv += tone(k) * v;
      lv /= mw.get(m)!;
      out[ty][tx] = m * 16 + Math.trunc(lv + 0.5);
    }
  }
  return { out, TW, TH };
}

function outlineAndClean(L: Grid, W: number, H: number, line: number, skin: Set<number>, protect: Set<number>,
  maxc: number, small: boolean): Grid {
  const LINE = line * 16;
  const inb = (x: number, y: number) => x >= 0 && x < W && y >= 0 && y < H;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (L[y][x] === NONE) continue;
      if (N4.some(([dx, dy]) => !inb(x + dx, y + dy) || L[y + dy][x + dx] === NONE) && !protect.has(mat(L[y][x]))) L[y][x] = LINE;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (L[y][x] !== LINE) continue;
      const nb = N4.map(([dx, dy]) => (inb(x + dx, y + dy) ? L[y + dy][x + dx] : NONE));
      if (nb.includes(NONE)) continue;
      const c = mostCommon(nb.filter(n => mat(n) !== line));
      if (c && c[1] >= 3) L[y][x] = c[0];
      else if (small) {
        const [r, l, d, u] = nb;
        const sep = (mat(l) !== line && mat(r) !== line && mat(l) !== mat(r)) ||
          (mat(u) !== line && mat(d) !== line && mat(u) !== mat(d));
        if (!sep && c && c[1] >= 2) L[y][x] = c[0];
      }
    }
  }
  const keep = new Set<number>();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const l = L[y][x];
      if (l === NONE) continue;
      if (protect.has(mat(l))) {
        for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) if (inb(x + dx, y + dy)) keep.add((y + dy) * W + x + dx);
      } else if (mat(l) === line && N4.some(([dx, dy]) => inb(x + dx, y + dy) && L[y + dy][x + dx] !== NONE && skin.has(mat(L[y + dy][x + dx])))) {
        keep.add(y * W + x);
      }
    }
  }
  const orig = copy(L);

  const mergeSmall = () => {
    for (const [lab, comp] of [...components(L, W, H)]) {
      if (mat(lab) === line || protect.has(mat(lab)) || comp.length > maxc) continue;
      const bord = new Map<number, number>();
      for (const [a, b] of comp) {
        for (const [dx, dy] of N4) {
          if (!inb(a + dx, b + dy)) continue;
          const n = L[b + dy][a + dx];
          if (n !== NONE && n !== lab && mat(n) === mat(lab)) bord.set(n, (bord.get(n) ?? 0) + 1);
        }
      }
      const t = mostCommonMap(bord);
      if (t) for (const [a, b] of comp) L[b][a] = t[0];
    }
  };
  const mergeCross = (limit: number) => {
    for (const [lab, comp] of [...components(L, W, H)]) {
      if (mat(lab) === line || protect.has(mat(lab)) || skin.has(mat(lab)) || comp.length > limit) continue;
      const bord = new Map<number, number>();
      for (const [a, b] of comp) {
        for (const [dx, dy] of N4) {
          if (!inb(a + dx, b + dy)) continue;
          const n = L[b + dy][a + dx];
          if (n !== NONE && n !== lab) bord.set(n, (bord.get(n) ?? 0) + 1);
        }
      }
      const nonline = new Map([...bord].filter(([k]) => mat(k) !== line));
      if (nonline.size && new Set([...nonline.keys()].map(mat)).size === 1) {
        const t = mostCommonMap(nonline)![0];
        for (const [a, b] of comp) L[b][a] = t;
      }
    }
  };
  const modeFilter = (): Grid => {
    const nw = copy(L);
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const l = L[y][x];
        if (l === NONE || mat(l) === line || protect.has(mat(l))) continue;
        const c = mostCommon(N8.map(([dx, dy]) => L[y + dy][x + dx]).filter(n => n !== NONE && mat(n) === mat(l)));
        if (c && c[0] !== l && c[1] >= 6) nw[y][x] = c[0];
      }
    }
    return nw;
  };
  const lone = (): Grid => {
    const nw = copy(L);
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const l = L[y][x];
        if (l === NONE || protect.has(mat(l))) continue;
        const n4 = N4.map(([dx, dy]) => L[y + dy][x + dx]);
        if (n4.includes(NONE) || n4.includes(l)) continue;
        if (mat(l) === line && N8.some(([dx, dy]) => L[y + dy][x + dx] === l)) continue;
        const c = mostCommon(n4.filter(n => mat(n) !== line));
        if (c && c[1] >= 2) nw[y][x] = c[0];
      }
    }
    return nw;
  };

  for (let i = 0; i < 3; i++) mergeSmall();
  if (small) mergeCross(2);
  L = modeFilter();
  mergeSmall();
  for (let i = 0; i < 2; i++) L = lone();
  mergeSmall();
  for (const p of keep) {
    const x = p % W, y = Math.floor(p / W);
    L[y][x] = orig[y][x];
  }
  return L;
}

// ------------------------------------------------------------------ public API
export function loneRate(img: Img): number {
  let tot = 0, o = 0;
  for (let y = 1; y < img.h - 1; y++) {
    for (let x = 1; x < img.w - 1; x++) {
      const p = img.get(x, y);
      if ((p & 255) === 0) continue;
      tot++;
      if (N4.every(([dx, dy]) => img.get(x + dx, y + dy) !== p)) o++;
    }
  }
  return o / Math.max(1, tot);
}

export function countColours(img: Img): number {
  return new Set([...img.data].filter(p => (p & 255) !== 0)).size;
}

/** Colours of the master that are in no material group. */
export function missingColours(master: Img, spec: HarmonySpec): string[] {
  const known = new Set(Object.values(spec.materials).flat().map(c => key(unhex(c))));
  return [...colourCounts(master).keys()].filter(k => !known.has(k)).map(k => hex(unkey(k)));
}

export function harmonize(master: Img, spec: HarmonySpec, canvas: number,
  options: { margin?: number; hueShift?: boolean } = {}): HarmonyResult {
  return renderFrames([master], colourCounts(master), spec, canvas, options)[0];
}

/**
 * Harmonize the frames of one clip with ONE palette: the ramps come from the summed colour counts of all
 * frames, every frame uses the same scale and the same placement (frames are cropped to their union
 * bounding box first), so nothing shifts or changes shade between frames except what the artist changed.
 * All frames must share one canvas size (registered frames, e.g. from pixel_look pose).
 */
export function harmonizeClip(frames: readonly Img[], spec: HarmonySpec, canvas: number,
  options: { margin?: number; hueShift?: boolean } = {}): HarmonyResult[] {
  if (!frames.length) throw new Error('A clip needs at least one frame.');
  const { w, h } = frames[0];
  if (frames.some(f => f.w !== w || f.h !== h)) throw new Error('All frames of a clip must have the same size (register them first).');
  let left = w, top = h, right = -1, bottom = -1;
  for (const f of frames) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if ((f.get(x, y) & 255) <= 127) continue;
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) throw new Error('The clip has no opaque pixels.');
  const cw = right - left + 1, ch = bottom - top + 1;
  const cropped = frames.map(f => {
    const out = new Img(cw, ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) out.set(x, y, f.get(left + x, top + y));
    return out;
  });
  const cnt = new Map<number, number>();
  for (const f of cropped) for (const [k, v] of colourCounts(f)) cnt.set(k, (cnt.get(k) ?? 0) + v);
  return renderFrames(cropped, cnt, spec, canvas, options);
}

function renderFrames(frames: readonly Img[], cnt: Map<number, number>, spec: HarmonySpec, canvas: number,
  options: { margin?: number; hueShift?: boolean }): HarmonyResult[] {
  const colours = Object.values(spec.materials).flat().map(c => c.toLowerCase());
  if (new Set(colours).size !== colours.length) throw new Error('Duplicate material colour. Assign each colour exactly once.');
  for (const f of frames) {
    const missing = missingColours(f, spec);
    if (missing.length) throw new Error(`Colours not in any material: ${missing.join(', ')}`);
  }
  const W = frames[0].w, H = frames[0].h;
  const margin = options.margin ?? Math.max(1, pyRound(canvas * 0.03));
  const avail = canvas - 2 * margin;
  if (!Number.isSafeInteger(canvas) || !Number.isSafeInteger(margin) || margin < 0 || avail < 1) {
    throw new RangeError('Expected a positive integer canvas with a non-negative integer margin leaving room for the sprite.');
  }
  const s = Math.min(avail / H, avail / W);
  if (s > 1) {
    throw new RangeError(`${canvas}px: master is only ${W}x${H}; a bigger size needs a bigger master (re-pixelize the source at a finer grid).`);
  }
  const names = Object.keys(spec.materials);
  const idx = (n: string) => names.indexOf(n);
  const line = idx(spec.line ?? 'line');
  const skin = new Set((spec.skin ?? []).map(idx));
  const protect = new Set((spec.protect ?? []).map(idx));
  const targetH = pyRound(H * s);
  const { cmap, ramps } = buildRamps(spec, names, cnt, targetH, options.hueShift ?? true);
  return frames.map(master => {
    let L: Grid = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => {
      const p = master.get(x, y);
      return (p & 255) > 127 ? cmap.get(p >>> 8) ?? NONE : NONE;
    }));
    L = cleanNative(L, W, H, line, protect);
    let TW = W, TH = H;
    if (s < 1) ({ out: L, TW, TH } = downscale(L, W, H, s, line, protect, 0.45 + Math.max(0, 0.8 - s) * 0.5));
    const small = TH <= 40;
    const maxc = small ? 2 : TH <= 48 ? 2 : 3;
    L = outlineAndClean(L, TW, TH, line, skin, protect, maxc, small);
    const image = new Img(canvas, canvas);
    const ox = Math.floor((canvas - TW) / 2), oy = canvas - margin - TH;
    for (let y = 0; y < TH; y++) {
      for (let x = 0; x < TW; x++) {
        const l = L[y][x];
        if (l === NONE) continue;
        const r = ramps[mat(l)];
        const [cr, cg, cb] = r[Math.min(tone(l), r.length - 1)];
        image.set(ox + x, oy + y, pack(cr, cg, cb));
      }
    }
    return { size: canvas, image, colours: countColours(image), loneRate: loneRate(image) };
  });
}

/** Review sheet: each size zoomed, then 1x on light, dark and grass backgrounds. */
export function harmonySheet(results: HarmonyResult[], zoom = 6): Img {
  const pad = 20;
  const bgs: RGB[] = [[190, 192, 200], [40, 44, 56], [120, 150, 90]];
  const width = Math.max(results.reduce((s, r) => s + r.image.w * zoom + pad, pad),
    results.reduce((s, r) => s + r.image.w * 3 + 16 + pad, pad));
  const hmax = Math.max(...results.map(r => r.image.h));
  const sheet = new Img(width, pad + hmax * zoom + pad + hmax + pad);
  sheet.data.fill(pack(...bgs[0]));
  const blit = (img: Img, ox: number, oy: number, z: number, bg: RGB) => {
    for (let y = 0; y < img.h * z; y++) {
      for (let x = 0; x < img.w * z; x++) {
        const p = img.get(Math.floor(x / z), Math.floor(y / z));
        sheet.set(ox + x, oy + y, (p & 255) ? p : pack(...bg));
      }
    }
  };
  let x = pad;
  for (const r of results) { blit(r.image, x, pad, zoom, bgs[0]); x += r.image.w * zoom + pad; }
  x = pad;
  const y1 = pad + hmax * zoom + pad;
  for (const r of results) {
    for (const bg of bgs) { blit(r.image, x, y1, 1, bg); x += r.image.w + 8; }
    x += pad;
  }
  return sheet;
}
