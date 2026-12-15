/**
 * Gathers colours that are right but scattered: a sprite can have only twenty colours and still look messy because they lie in scraps
 * of one to three pixels. Scraps join a patch beside them. Same canvas, same silhouette, same alpha, and no colour that was not there.
 *
 * colour-clean.ts does the step before this one: it removes shades that are noise.
 */
import { far, labOf, type CleanStrength, type Lab } from './colour-clean.ts';

/** Scraps are counted as the share of opaque pixels lying in patches of three pixels or fewer. */
export interface TidyStats { coloursBefore: number; coloursAfter: number; scrapsBefore: number; scrapsAfter: number; changed: number; opaque: number }
export interface TidyResult { frames: Uint32Array[]; stats: TidyStats }

/** Largest scrap that may be absorbed. */
const SCRAP: Record<CleanStrength, number> = { light: 1, medium: 3, strong: 5 };
/** How far, in OKLab, a scrap's colour may move. */
const MOVE: Record<CleanStrength, number> = { light: 0.16, medium: 0.28, strong: 0.45 };
/** Shades closer than this are one shade. */
const SAME: Record<CleanStrength, number> = { light: 0.01, medium: 0.016, strong: 0.024 };
/** A scrap this different from a calm surrounding was drawn there: an eye, a buckle, a gem. */
const ACCENT = 0.1;
const CALM = 0.3;
/** Beside a flat patch at least this share of the sprite, such as a face, a detail may be as busy as two eyes and their lashes. */
const FLAT = 0.015, BUSY = 0.65;
/** Nearly white, and lighter than all around it: the white of an eye, or a glint. */
const WHITE = 0.9;
/** Same-coloured pixels in a row on a diagonal that make a drawn line. */
const LINE: Record<CleanStrength, number> = { light: 3, medium: 4, strong: 4 };
const EDGE = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const CORNER = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
const NONE = -1;
/** Beyond this a picture is a photo, not pixel art, and comparing every shade with every other would freeze the page. */
const MOST_COLOURS = 2000;

interface Shade { rgb: number; lab: Lab; count: number; frames: number; /** 0 is grey; the others are slices of the hue circle. */ family: number }

export function tidyColours(frames: readonly Uint32Array[], w: number, h: number, strength: CleanStrength = 'medium', masks?: readonly (Uint8Array | undefined)[]): TidyResult {
  const shades = new Map<number, Shade>();
  for (const f of frames) {
    const seen = new Set<number>();
    for (const c of f) if (c & 255) {
      const rgb = c >>> 8; let s = shades.get(rgb);
      if (!s) { const lab = labOf(rgb); shades.set(rgb, s = { rgb, lab, count: 0, frames: 0, family: familyOf(lab) }); }
      s.count++; if (!seen.has(rgb)) { seen.add(rgb); s.frames++; }
    }
  }
  if (shades.size > MOST_COLOURS) throw new Error('Ảnh có hơn 2.000 màu. Hãy giảm nhiễu màu khi nhập ảnh trước, rồi mới gom mảng.');
  // One list for the whole clip, so a shade never flickers between frames.
  const kept: Shade[] = [], label = new Map<number, number>();
  for (const s of [...shades.values()].sort((a, b) => b.count - a.count || a.rgb - b.rgb)) {
    let at = kept.findIndex(k => far(k.lab, s.lab) < SAME[strength]);
    if (at < 0) at = kept.push({ ...s }) - 1; else { kept[at].count += s.count; kept[at].frames = Math.max(kept[at].frames, s.frames); }
    label.set(s.rgb, at);
  }
  const opaque = [...shades.values()].reduce((n, s) => n + s.count, 0);
  const grids = frames.map(f => Int32Array.from(f, c => (c & 255 ? label.get(c >>> 8)! : NONE)));
  const ink = outline(grids, w, h, kept), precious = treasures(kept, frames.length);
  const out = grids.map((grid, k) => {
    for (let round = 0; round < 8; round++) {
      let moved = closeOutline(grid, w, h, ink) > 0;
      for (let size = 1; size <= SCRAP[strength]; size++) if (gather(grid, w, h, kept, ink, precious, size, strength, opaque / frames.length * FLAT)) moved = true;
      if (!moved) break;
    }
    const source = frames[k], mask = masks?.[k];
    return Uint32Array.from(source, (c, i) => (grid[i] === NONE || (mask && !mask[i]) ? c : ((kept[grid[i]].rgb << 8) | (c & 255)) >>> 0));
  });
  let changed = 0; out.forEach((f, k) => f.forEach((c, i) => { if (c !== frames[k][i]) changed++; }));
  const coloursAfter = new Set<number>(); for (const f of out) for (const c of f) if (c & 255) coloursAfter.add(c >>> 8);
  return { frames: out, stats: { coloursBefore: shades.size, coloursAfter: coloursAfter.size, scrapsBefore: scraps(frames, w, h, opaque), scrapsAfter: scraps(out, w, h, opaque), changed, opaque } };
}

function familyOf(lab: Lab): number {
  return Math.hypot(lab[1], lab[2]) < 0.03 ? 0 : 1 + (Math.round(Math.atan2(lab[2], lab[1]) / (Math.PI / 4)) + 8) % 8;
}

/** The dark shades the silhouette is drawn in; empty when the sprite has no outline. */
function outline(grids: Int32Array[], w: number, h: number, kept: Shade[]): Set<number> {
  const rim = new Float64Array(kept.length); let total = 0;
  for (const g of grids) for (let i = 0; i < g.length; i++) if (g[i] !== NONE && onRim(g, w, h, i)) { rim[g[i]]++; total++; }
  if (!total) return new Set();
  const top = rim.indexOf(Math.max(...rim)), dark = (s: Shade) => s.lab[0] < 0.35 && far(s.lab, kept[top].lab) < 0.06;
  const ink = kept.flatMap((s, k) => (dark(s) ? [k] : []));
  return ink.reduce((n, k) => n + rim[k], 0) >= total * 0.4 ? new Set(ink) : new Set();
}
function onRim(g: Int32Array, w: number, h: number, i: number): boolean {
  const x = i % w, y = (i - x) / w;
  return x === 0 || y === 0 || x === w - 1 || y === h - 1 || g[i - 1] === NONE || g[i + 1] === NONE || g[i - w] === NONE || g[i + w] === NONE;
}

/** Rare shades unlike every other one, and in a clip the ones that come back in most frames. */
function treasures(kept: Shade[], frames: number): Set<number> {
  return new Set(kept.flatMap((s, k) => {
    if (s.count > 4 * s.frames || (frames >= 4 && s.frames < frames * 0.75)) return [];
    return kept.every(o => o === s || far(o.lab, s.lab) >= 0.14) ? [k] : [];
  }));
}

/** Patches of one shade joined by their sides. Patch k is `queue` from `start[k]` up to `start[k + 1]`. */
function patches(g: Int32Array | Uint32Array, w: number, h: number, empty: number): { size: Int32Array; queue: Int32Array; start: Int32Array; count: number } {
  const size = new Int32Array(g.length), queue = new Int32Array(g.length), start = new Int32Array(g.length + 1); let count = 0, end = 0;
  for (let i = 0; i < g.length; i++) {
    const v = g[i]; if (size[i] || v === empty) continue;
    const from = end; queue[end++] = i; size[i] = 1;
    for (let at = from; at < end; at++) {
      const p = queue[at], x = p % w;
      if (x > 0 && !size[p - 1] && g[p - 1] === v) { size[p - 1] = 1; queue[end++] = p - 1; }
      if (x < w - 1 && !size[p + 1] && g[p + 1] === v) { size[p + 1] = 1; queue[end++] = p + 1; }
      if (p >= w && !size[p - w] && g[p - w] === v) { size[p - w] = 1; queue[end++] = p - w; }
      if (p < g.length - w && !size[p + w] && g[p + w] === v) { size[p + w] = 1; queue[end++] = p + w; }
    }
    for (let at = from; at < end; at++) size[queue[at]] = end - from;
    start[++count] = end;
  }
  return { size, queue, start, count };
}
function scraps(frames: readonly Uint32Array[], w: number, h: number, opaque: number): number {
  let n = 0;
  for (const f of frames) for (const size of patches(f.map(c => (c & 255 ? c | 255 : 0)), w, h, 0).size) if (size && size <= 3) n++;
  return opaque ? n / opaque : 0;
}

/** Fills a pixel that breaks a straight outline: two outline pixels on each side of it, in line. */
function closeOutline(g: Int32Array, w: number, h: number, ink: Set<number>): number {
  if (!ink.size) return 0;
  let n = 0;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? NONE : g[y * w + x]);
  for (let i = 0; i < g.length; i++) {
    if (g[i] === NONE || ink.has(g[i]) || !onRim(g, w, h, i)) continue;
    const x = i % w, y = (i - x) / w;
    for (const [dx, dy] of [[1, 0], [0, 1]]) if ([-2, -1, 1, 2].every(k => ink.has(at(x + dx * k, y + dy * k))) && (at(x + dy, y + dx) === NONE) !== (at(x - dy, y - dx) === NONE)) { g[i] = at(x + dx, y + dy); n++; break; }
  }
  return n;
}

/** One sweep over the scraps of exactly `size` pixels. */
function gather(g: Int32Array, w: number, h: number, kept: Shade[], ink: Set<number>, precious: Set<number>, size: number, strength: CleanStrength, flat: number): boolean {
  const move = MOVE[strength], gaps = new Map<number, number>();
  const apartOf = (a: number, b: number) => { const key = a * kept.length + b; let d = gaps.get(key); if (d === undefined) gaps.set(key, d = far(kept[a].lab, kept[b].lab)); return d; };
  const { size: sizes, queue, start, count } = patches(g, w, h, NONE);
  const same = (x: number, y: number, v: number) => x >= 0 && y >= 0 && x < w && y < h && g[y * w + x] === v;
  /** Part of a thin diagonal line or of a dither, the line's end included. */
  const corners = (x: number, y: number, v: number) => CORNER.filter(([dx, dy]) => same(x + dx, y + dy, v));
  const drawn = (p: number, v: number): boolean => {
    const x = p % w, y = (p - x) / w, near = corners(x, y, v);
    if (near.length > 2 || (near.length === 2 && near.some(([dx, dy]) => corners(x + dx, y + dy, v).length > 2))) return true;
    for (const dy of [1, -1]) { let n = 1; for (const d of [1, -1]) for (let k = 1; same(x + k * d, y + k * d * dy, v); k++) n++; if (n >= LINE[strength]) return true; }
    return false;
  };
  let moved = false;
  for (let at = 0; at < count; at++) {
    if (start[at + 1] - start[at] !== size) continue;
    const patch = queue.subarray(start[at], start[at + 1]), v = g[patch[0]], own = kept[v];
    if (precious.has(v) || patch.some(p => g[p] !== v || (ink.has(v) && onRim(g, w, h, p)) || drawn(p, v))) continue;
    const votes = new Map<number, number>(); let total = 0, busy = 0, around = 0, calm = 0, stands = 0, pupil = false;
    for (const p of patch) {
      const x = p % w, y = (p - x) / w;
      for (const [list8, weight] of [[EDGE, 1], [CORNER, 0.4]] as const) for (const [dx, dy] of list8) {
        const px = x + dx, py = y + dy; if (px < 0 || py < 0 || px >= w || py >= h) continue;
        const o = g[py * w + px]; if (o === NONE || o === v) continue;
        votes.set(o, (votes.get(o) ?? 0) + weight); total += weight;
        if (weight === 1 && sizes[py * w + px] <= 4 && kept[o].lab[0] >= WHITE && own.lab[0] < 0.5) pupil = true;
        if (sizes[py * w + px] >= flat && !ink.has(o)) { calm += weight; stands += weight * apartOf(o, v); }
      }
    }
    if (!total) continue;
    if (pupil || (own.lab[0] >= WHITE && [...votes.keys()].every(o => own.lab[0] - kept[o].lab[0] >= 0.04))) continue;
    const families = new Map<number, number>(); let contrast = 0;
    for (const [o, n] of votes) { const f = kept[o].family; families.set(f, (families.get(f) ?? 0) + n); contrast += apartOf(o, v) * n / total; }
    const beside = calm >= total * 0.25 && stands >= calm * ACCENT * 0.8;
    if (contrast >= ACCENT || beside) {
      for (const p of patch) {
        const x = p % w, y = (p - x) / w;
        for (let py = Math.max(0, y - 2); py <= Math.min(h - 1, y + 2); py++) for (let px = Math.max(0, x - 2); px <= Math.min(w - 1, x + 2); px++) {
          const q = py * w + px; if (g[q] === NONE || patch.includes(q)) continue;
          around++; if (sizes[q] <= 3) busy++;
        }
      }
      if ((contrast >= ACCENT && busy <= around * CALM) || (beside && busy <= around * BUSY)) continue;
    }
    let best = -1, low = Infinity;
    for (const [o, n] of votes) {
      const to = kept[o], apart = apartOf(o, v); if (apart > move || (size > 3 && to.family !== own.family) || (to.lab[0] >= WHITE && own.lab[0] < WHITE)) continue;
      // Within a material the nearest shade fits best; a stray from another one takes whatever is as light as it is.
      const step = to.family === own.family ? apart : Math.abs(to.lab[0] - own.lab[0]) + 0.04;
      const score = step / 0.12 - n / total - families.get(to.family)! / total;
      if (score < low || (score === low && o < best)) { low = score; best = o; }
    }
    if (best < 0) continue;
    for (const p of patch) g[p] = best;
    moved = true;
  }
  return moved;
}
