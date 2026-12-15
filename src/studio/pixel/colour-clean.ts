/**
 * Removes colour noise from finished-size pixel art in place: same canvas, same silhouette, same alpha. It decides by where a colour
 * sits as well as by its value. A colour that forms patches is the artist's; one that only shows up as scattered pixels near
 * another colour is noise. Frames of one clip share a palette, so a shade never flickers between them.
 *
 * src/workbench/pixel-harmony.ts does a different job: it turns a large master into smaller sprites, with new outlines and ramps.
 */
import { oklab } from '../../workbench/pixel-harmony.ts';

export type CleanStrength = 'light' | 'medium' | 'strong';
export interface CleanStats { coloursBefore: number; coloursAfter: number; loneBefore: number; loneAfter: number; changed: number; opaque: number }
export interface CleanResult { frames: Uint32Array[]; stats: CleanStats }

/** How far apart, in OKLab, a scattered colour may be from a real one and still count as its noise. */
const REACH: Record<CleanStrength, number> = { light: 0.045, medium: 0.07, strong: 0.1 };
/** How much a pixel's neighbours weigh against its own value. */
const PULL: Record<CleanStrength, number> = { light: 1, medium: 2, strong: 3 };
const GRAIN: Record<CleanStrength, number> = { light: 3, medium: 4, strong: 6 };
/** A rare colour this far from every other one is an eye or a glint, never noise. */
const DISTINCT = 0.14;
/** The eight neighbours and their weight; 1 marks the four that share an edge. */
const AROUND = [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-1, -1, 0.7], [1, -1, 0.7], [-1, 1, 0.7], [1, 1, 0.7]] as const;
/** OKLab, then plain RGB on the same scale. */
export type Lab = [number, number, number, number, number, number];
/** OKLab stretches the darkest shades, where a few steps of noise would look like another colour, so the shorter of the two counts. */
export const far = (a: Lab, b: Lab) => Math.min(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(a[3] - b[3], a[4] - b[4], a[5] - b[5]));
export const labOf = (rgb: number): Lab => {
  const c: [number, number, number] = [rgb >>> 16, (rgb >>> 8) & 255, rgb & 255];
  return [...oklab(c), c[0] / 510, c[1] / 510, c[2] / 510];
};

/** Share of opaque pixels that match none of their four neighbours. */
function lone(frames: readonly Uint32Array[], w: number, h: number): { rate: number; opaque: number; colours: number } {
  let n = 0, opaque = 0;
  const colours = new Set<number>();
  for (const f of frames) for (let i = 0; i < f.length; i++) {
    const c = f[i];
    if (!(c & 255)) continue;
    opaque++; colours.add(c);
    const x = i % w, y = (i - x) / w;
    if (!(x > 0 && f[i - 1] === c) && !(x < w - 1 && f[i + 1] === c) && !(y > 0 && f[i - w] === c) && !(y < h - 1 && f[i + w] === c)) n++;
  }
  return { rate: opaque ? n / opaque : 0, opaque, colours: colours.size };
}

/** Typical distance between a pixel and its most similar neighbour. */
function grain(frames: readonly Uint32Array[], w: number, h: number): number {
  const steps: number[] = [], labs = new Map<number, Lab>(), lab = (c: number) => labs.get(c >>> 8) ?? (labs.set(c >>> 8, labOf(c >>> 8)), labs.get(c >>> 8)!);
  const total = frames.length * w * h, stride = Math.max(1, Math.floor(total / 20000)) | 1;
  for (let at = 0; at < total; at += stride) {
    const f = frames[Math.floor(at / (w * h))], i = at % (w * h), x = i % w, y = (i - x) / w;
    if (!(f[i] & 255)) continue;
    let low = Infinity;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && f[j] & 255) low = Math.min(low, far(lab(f[i]), lab(f[j])));
    if (low < Infinity) steps.push(low);
  }
  return steps.sort((a, b) => a - b)[steps.length >> 1] ?? 0;
}

/** True when a sprite looks noisy enough for cleaning to be offered already switched on. */
export function looksNoisy(frames: readonly Uint32Array[], w: number, h: number): boolean {
  const { rate, colours } = lone(frames, w, h);
  return rate > 0.13 || colours > 96;
}

interface Colour { lab: Lab; count: number; patch: number; density: number; /** Most frames any one exact member appears in. */ frames: number; members: Map<number, number> }

export function cleanColours(frames: readonly Uint32Array[], w: number, h: number, strength: CleanStrength = 'medium'): CleanResult {
  const before = lone(frames, w, h);
  // When most pixels differ from all their neighbours the whole sprite is grainy, and the grain itself says how far noise reaches.
  // Going further would merge shades the artist kept apart.
  const reach = before.rate > 0.4 ? Math.min(REACH[strength], Math.max(0.02, grain(frames, w, h) * GRAIN[strength])) : REACH[strength];

  // Colours with how many of their pixels touch another pixel of the same colour. Photos of thousands of colours are binned first.
  const exact = new Map<number, [count: number, patch: number, frames: number, last: number]>();
  for (const [k, f] of frames.entries()) for (let i = 0; i < f.length; i++) {
    if (!(f[i] & 255)) continue;
    const c = f[i] >>> 8, x = i % w;
    // Beside one of its own, or at the corner of two: a patch, a diagonal line or a dither.
    let beside = false, corners = 0;
    for (const [dx, dy, v] of AROUND) {
      const px = x + dx, py = (i - x) / w + dy; if (px < 0 || px >= w || py < 0 || py >= h) continue;
      const o = f[py * w + px]; if (o & 255 && o >>> 8 === c) { if (v === 1) beside = true; else corners++; }
    }
    const touches = beside || corners > 1;
    const e = exact.get(c); if (e) { e[0]++; if (touches) e[1]++; if (e[3] !== k) { e[2]++; e[3] = k; } } else exact.set(c, [1, touches ? 1 : 0, 1, k]);
  }
  let drop = 0;
  while (new Set([...exact.keys()].map(c => binOf(c, drop))).size > 1500) drop++;
  const bins = new Map<number, Colour>();
  for (const [c, [count, patch, seen]] of exact) {
    const key = binOf(c, drop), b = bins.get(key) ?? { lab: [0, 0, 0, 0, 0, 0] as Lab, count: 0, patch: 0, density: 0, frames: 0, members: new Map() };
    const l = labOf(c); for (let k = 0; k < 6; k++) b.lab[k] = (b.lab[k] * b.count + l[k] * count) / (b.count + count);
    b.count += count; b.patch += patch; b.frames = Math.max(b.frames, seen); b.members.set(c, count); bins.set(key, b);
  }
  const colours = [...bins.values()];
  for (const a of colours) for (const b of colours) { const d = far(a.lab, b.lab); if (d < reach) a.density += b.count * (1 - d / reach); }

  // Palette. Patch-forming colours come first and stay apart unless the eye cannot tell them apart. A colour that is common, or often
  // repeated exactly, needs to be out of reach of the others; a rare one has to be distinct from all of them. A clip gives one more
  // clue: a single pixel that comes back in exactly the same colour frame after frame, such as an eye, was put there.
  const solid = (c: Colour) => (c.count >= 4 && c.patch >= c.count * 0.5) || (frames.length >= 4 && c.members.size === 1 && before.colours <= 64 && c.frames >= frames.length * 0.75);
  const common = (c: Colour) => c.density >= before.opaque * 0.004 || Math.max(...c.members.values()) >= Math.max(3, before.opaque * 0.001);
  colours.sort((a, b) => Number(solid(b)) - Number(solid(a)) || b.density - a.density || b.count - a.count);
  const palette: { lab: Lab; from: Colour[] }[] = [];
  for (const c of colours) {
    const limit = solid(c) ? 0.012 : common(c) ? reach : Math.max(reach, DISTINCT);
    if (!palette.some(p => far(p.lab, c.lab) < limit)) palette.push({ lab: c.lab, from: [c] });
  }
  for (let round = 0; round < 4; round++) {
    for (const p of palette) p.from = [];
    for (const c of colours) nearest(palette, c.lab).from.push(c);
    for (const p of palette) if (p.from.length) p.lab = settle(p.from, solid).lab;
  }
  const kept = palette.filter(p => p.from.length).map(p => settle(p.from, solid));

  // Each pixel takes the palette colour that fits both its own value and its neighbours.
  const label = new Map<number, number>(), keptLab = kept.map(k => k.lab);
  for (const c of exact.keys()) {
    const l = labOf(c); let best = 0;
    for (let k = 1; k < keptLab.length; k++) if (far(l, keptLab[k]) < far(l, keptLab[best])) best = k;
    label.set(c, best);
  }
  const exactPalette = new Set(kept.map(k => k.rgb)), cost = new Map<number, Float64Array>();
  for (const c of exact.keys()) { const l = labOf(c); cost.set(c, Float64Array.from(keptLab, k => (far(l, k) / reach) ** 2)); }
  const who = new Int32Array(8), votes = new Float64Array(8), pull = PULL[strength];
  const alike = (grid: Int32Array, i: number) => {
    const x = i % w, y = (i - x) / w; let n = 0;
    for (const [dx, dy] of AROUND) if (x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h && grid[(y + dy) * w + x + dx] === grid[i]) n++;
    return n;
  };
  const out = frames.map(f => {
    let grid = Int32Array.from(f, c => (c & 255 ? label.get(c >>> 8)! : -1));
    for (let pass = 0; pass < 3; pass++) {
      const next = grid.slice(); let moved = false;
      for (let i = 0; i < f.length; i++) {
        const own = grid[i]; if (own < 0) continue;
        const x = i % w, y = (i - x) / w;
        let n = 0, all = 0, beside = false, corners = 0, corner = -1;
        for (const [dx, dy, v] of AROUND) {
          const px = x + dx, py = y + dy; if (px < 0 || px >= w || py < 0 || py >= h) continue;
          const g = grid[py * w + px]; if (g < 0) continue;
          if (g === own) { if (v === 1) beside = true; else { corners++; corner = py * w + px; } }
          all += v; let k = 0; while (k < n && who[k] !== g) k++;
          if (k === n) { who[n] = g; votes[n++] = v; } else votes[k] += v;
        }
        if (!n || (n === 1 && who[0] === own)) continue;
        // A pixel already in a kept colour that continues a patch, a diagonal line (its end too) or a dither was drawn that way.
        const c = f[i] >>> 8; if ((beside || corners > 1 || (corners === 1 && alike(grid, corner) > 1)) && exactPalette.has(c)) continue;
        const fit = cost.get(c)!; let best = own, low = fit[own];
        for (let k = 0; k < n; k++) if (who[k] === own) low -= pull * votes[k] / all;
        for (let k = 0; k < n; k++) { const s = fit[who[k]] - pull * votes[k] / all; if (fit[who[k]] < 1 && s < low) { best = who[k]; low = s; } }
        if (best !== own) { next[i] = best; moved = true; }
      }
      grid = next; if (!moved) break;
    }
    return Uint32Array.from(f, (c, i) => (grid[i] < 0 ? c : ((kept[grid[i]].rgb << 8) | (c & 255)) >>> 0));
  });
  const after = lone(out, w, h);
  let changed = 0; out.forEach((f, k) => f.forEach((c, i) => { if (c !== frames[k][i]) changed++; }));
  return { frames: out, stats: { coloursBefore: before.colours, coloursAfter: after.colours, loneBefore: before.rate, loneAfter: after.rate, changed, opaque: before.opaque } };
}

const binOf = (c: number, drop: number) => ((c >>> 16) >> drop) << 16 | (((c >>> 8) & 255) >> drop) << 8 | (c & 255) >> drop;
function nearest<T extends { lab: Lab }>(list: T[], lab: Lab): T {
  let best = list[0]; for (const p of list) if (far(p.lab, lab) < far(best.lab, lab)) best = p; return best;
}
/** The group's own main colour when it has one, so clean art keeps its exact palette; otherwise the average the noise was spread around. */
function settle(all: Colour[], solid: (c: Colour) => boolean): { rgb: number; lab: Lab } {
  let total = 0, top = 0, rgb = 0; const sum = [0, 0, 0], own = all.filter(solid), group = own.length ? own : all;
  for (const g of group) for (const [c, n] of g.members) {
    total += n; sum[0] += (c >>> 16) * n; sum[1] += ((c >>> 8) & 255) * n; sum[2] += (c & 255) * n;
    if (n > top) { top = n; rgb = c; }
  }
  if (!own.length && top < total * 0.3) rgb = Math.round(sum[0] / total) << 16 | Math.round(sum[1] / total) << 8 | Math.round(sum[2] / total);
  return { rgb, lab: labOf(rgb) };
}
