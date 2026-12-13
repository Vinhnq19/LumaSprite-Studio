// Weapon swing frames for a side-view character, drawn on a palette text grid.
// The body comes from a finished still with the weapon arm removed (a hand-checked "base" grid); each frame moves
// body parts by whole pixels (layer-shift), then draws the weapon arm, the weapon and an optional smear arc with
// palette characters only. Blades are straight lines with clean pixel ratios (0, 1:2, 1:1, 2:1, ...), so they keep
// the even 1 px outline of the base instead of the broken edges a rotated bitmap gets.
import { Img } from '../studio/raster.ts';
import { rotSprite } from '../rig/rotsprite.ts';
import { shiftFrame, type LayerShiftSpec, type ShiftOffset } from './layer-shift.ts';

export type Pt = [number, number];
export type Grid = string[][];

export interface SwingColours {
  /** outline */ outline: string;
  /** arm fill and the shade on its lower edge */ arm: string; armShade?: string;
  /** optional sleeve on the upper half of the arm: fill and shade */ sleeve?: [string, string];
  /** gauntlet / hand */ hand: string;
  blade: string; guard: string; grip: string;
  /** smear: leading (thick) colour and trailing colour */ smear: [string, string];
}

export interface SwingFrame {
  ms: number;
  /** body part offsets [dx, dy] by region name (layer-shift regions of the spec) */
  offsets?: Record<string, ShiftOffset>;
  /** use this grid file (or index into extraKeys) unchanged instead of drawing (e.g. the idle key) */
  key?: number;
  /** shoulder in base coordinates; it moves with the `shoulderPart` offset */
  shoulder?: Pt;
  /** grip centre, absolute frame coordinates */
  hand?: Pt;
  /** blade direction as a small integer step, e.g. [2, 1] = forward and 1 down per 2 across */
  dir?: Pt;
  /** blade length in px (default spec.blade) */
  blade?: number;
  /** previous blade direction for the smear arc (swing goes from this to dir) */
  smearFrom?: Pt;
  /** smear thickness at the blade end (default 3); 0 = no smear */
  smearWidth?: number;
  /** leave gaps in the arc (thin broken smear) */
  smearBroken?: boolean;
  /** draw the weapon arm behind the body instead of on top */
  behind?: boolean;
}

export interface SwingSpec {
  colours: SwingColours;
  /** blade length in px */
  blade: number;
  /** body regions for the offsets (layer-shift rects) */
  regions: LayerShiftSpec['regions'];
  /** region whose offset moves the shoulder (default torso) */
  shoulderPart?: string;
  frames: SwingFrame[];
  /**
   * Optional: rotate this finished weapon bitmap (hand + guard + blade cut from the still) with RotSprite instead of
   * drawing a clean-ratio blade. rows = grid rows; pivot = grip inside rows; angle = blade angle in rows (degrees,
   * 0 = +x, 90 = down).
   */
  sprite?: { rows: string[]; pivot: Pt; angle: number };
}

const N4: Pt[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function parseGrid(text: string): { legend: Record<string, string>; grid: Grid } {
  const legend: Record<string, string> = {};
  for (const m of text.matchAll(/^# (\S) (#[0-9a-fA-F]{6})\b/gm)) legend[m[1]] = m[2];
  const grid = text.split(/\r?\n/).filter(l => l && !l.startsWith('#')).map(l => [...l]);
  return { legend, grid };
}

export function formatGrid(legend: Record<string, string>, grid: Grid): string {
  const header = `# ${grid[0].length}x${grid.length}\n` + Object.entries(legend).map(([c, hex]) => `# ${c} ${hex}`).join('\n');
  return header + '\n' + grid.map(r => r.join('')).join('\n') + '\n';
}

/** Bresenham line, endpoints included. */
export function line([x0, y0]: Pt, [x1, y1]: Pt): Pt[] {
  const pts: Pt[] = [];
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, x = x0, y = y0;
  for (;;) {
    pts.push([x, y]);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
  return pts;
}

/** Line of `steps` repeats of a small integer direction: equal runs (2:1 -> runs of exactly 2), unlike Bresenham. */
export function cleanLine(start: Pt, dir: Pt, steps: number): Pt[] {
  const major = Math.max(Math.abs(dir[0]), Math.abs(dir[1])) || 1;
  const pts: Pt[] = [];
  for (let i = 0; i <= major * steps; i++) {
    pts.push([start[0] + Math.sign(dir[0]) * Math.floor((i * Math.abs(dir[0])) / major),
      start[1] + Math.sign(dir[1]) * Math.floor((i * Math.abs(dir[1])) / major)]);
  }
  return pts;
}

/** A layer of characters drawn on top of the grid, with its own outline on transparent neighbours. */
class Layer {
  readonly px = new Map<string, string>();
  set([x, y]: Pt, c: string) { this.px.set(`${x},${y}`, c); }
  has([x, y]: Pt) { return this.px.has(`${x},${y}`); }
  stamp(grid: Grid, outline: string, outlineOverBody: boolean) {
    const h = grid.length, w = grid[0].length;
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h;
    const ring = new Set<string>();
    for (const key of this.px.keys()) {
      const [x, y] = key.split(',').map(Number);
      for (const [dx, dy] of N4) {
        const k = `${x + dx},${y + dy}`;
        if (this.px.has(k) || !inside(x + dx, y + dy)) continue;
        if (grid[y + dy][x + dx] === '.' || outlineOverBody) ring.add(k);
      }
    }
    for (const k of ring) { const [x, y] = k.split(',').map(Number); grid[y][x] = outline; }
    for (const [k, c] of this.px) { const [x, y] = k.split(',').map(Number); if (inside(x, y)) grid[y][x] = c; }
  }
}

function unit([dx, dy]: Pt): Pt { const l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; }
const add = (a: Pt, b: Pt, k = 1): Pt => [Math.round(a[0] + b[0] * k), Math.round(a[1] + b[1] * k)];

/** Blade tip for a clean-ratio direction: a whole number of steps of `dir`, as close to `length` as possible. */
export function bladeSteps(dir: Pt, length: number): number {
  return Math.max(1, Math.round(length / Math.hypot(dir[0], dir[1])));
}
export function bladeTip(guard: Pt, dir: Pt, length: number): Pt {
  const steps = bladeSteps(dir, length);
  return [guard[0] + dir[0] * steps, guard[1] + dir[1] * steps];
}

/** Weapon arm + sword (+ smear) for one frame, drawn on `grid` in place. */
export function drawSwing(grid: Grid, colours: SwingColours, shoulder: Pt, hand: Pt, dir: Pt, blade: number,
  smear?: { from: Pt; width: number; broken?: boolean },
  sprite?: { img: Img; legend: Record<string, string>; pivot: Pt; angle: number }): { tip: Pt } {
  const u = unit(dir);
  const guard = add(hand, u, 2);
  const tip = bladeTip(guard, dir, blade);

  // Smear first, under everything: a ring sector around the hand from the old blade angle to the new one (the outer
  // part of the area the blade swept), thickest next to the blade, thinning to 1 px at the trailing end.
  if (smear && smear.width > 0) {
    const s = new Layer();
    const c = hand;
    const r = Math.hypot(tip[0] - c[0], tip[1] - c[1]);
    const a1 = Math.atan2(tip[1] - c[1], tip[0] - c[0]);
    const a0 = Math.atan2(smear.from[1], smear.from[0]);
    // swing the short way round unless that is under 30 degrees
    let sweep = a1 - a0;
    while (sweep > Math.PI) sweep -= 2 * Math.PI;
    while (sweep < -Math.PI) sweep += 2 * Math.PI;
    const h = grid.length, w = grid[0].length;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dr = Math.hypot(x - c[0], y - c[1]);
      let da = Math.atan2(y - c[1], x - c[0]) - a0;
      while (da > Math.PI) da -= 2 * Math.PI;
      while (da < -Math.PI) da += 2 * Math.PI;
      const t = da / sweep; // 0 at the old blade, 1 at the new one
      if (!(t > 0 && t < 1)) continue;
      const thick = 0.6 + (smear.width - 0.6) * t;
      if (dr > r + 0.5 || dr < r + 0.5 - thick) continue;
      if (smear.broken && t < 0.75 && Math.floor(t * 8) % 3 === 1) continue;
      s.set([x, y], dr > r + 0.5 - Math.min(1.5, thick) ? colours.smear[0] : colours.smear[1]);
    }
    for (const [k, c] of s.px) { const [x, y] = k.split(',').map(Number); grid[y][x] = c; }
  }

  // Arm: a 2 px wide limb from shoulder to hand, shade on the lower/back edge.
  const arm = new Layer();
  const core = line(shoulder, hand);
  const steep = Math.abs(hand[1] - shoulder[1]) > Math.abs(hand[0] - shoulder[0]);
  core.forEach((p, i) => {
    const upper = colours.sleeve && i < core.length / 2;
    arm.set(p, upper ? colours.sleeve![0] : colours.arm);
    const side: Pt = steep ? [p[0] + (hand[0] >= shoulder[0] ? -1 : 1), p[1]] : [p[0], p[1] + 1];
    if (!arm.has(side)) arm.set(side, upper ? colours.sleeve![1] : colours.armShade ?? colours.arm);
  });
  arm.stamp(grid, colours.outline, false);

  if (sprite) {
    // RotSprite the cut-out weapon so its grip lands on the hand (no new colours: it only picks source pixels).
    const deg = Math.atan2(dir[1], dir[0]) * 180 / Math.PI - sprite.angle;
    const rot = rotSprite(sprite.img, deg, sprite.pivot[0], sprite.pivot[1], { cleanCorners: true });
    const g = imgGrid(rot.img, sprite.legend);
    g.forEach((row, y) => row.forEach((c, x) => {
      const gx = hand[0] - rot.pivotX + x, gy = hand[1] - rot.pivotY + y;
      if (c !== '.' && gy >= 0 && gx >= 0 && gy < grid.length && gx < grid[0].length) grid[gy][gx] = c;
    }));
    return { tip };
  }

  // Sword: grip behind the guard, guard across the blade, 1 px blade to the tip.
  const sword = new Layer();
  for (const p of cleanLine(guard, dir, bladeSteps(dir, blade))) sword.set(p, colours.blade);
  const perp = unit([-dir[1], dir[0]]);
  for (const p of line(add(guard, perp, -1.5), add(guard, perp, 1.5))) sword.set(p, colours.guard);
  sword.set(add(guard, u, -1), colours.grip);
  sword.stamp(grid, colours.outline, true);

  // Hand over the grip: 2x2 gauntlet.
  const fist = new Layer();
  for (const p of [hand, add(hand, [1, 0]), add(hand, [0, 1]), add(hand, [1, 1])] as Pt[]) fist.set(p, colours.hand);
  fist.stamp(grid, colours.outline, false);
  return { tip };
}

export function gridImg(legend: Record<string, string>, grid: Grid): Img {
  const img = new Img(grid[0].length, grid.length);
  const hex = (h: string) => (parseInt(h.slice(1), 16) * 256 + 255) >>> 0;
  grid.forEach((row, y) => row.forEach((c, x) => { if (c !== '.') img.set(x, y, hex(legend[c])); }));
  return img;
}

export function imgGrid(img: Img, legend: Record<string, string>): Grid {
  const back = new Map(Object.entries(legend).map(([c, h]) => [(parseInt(h.slice(1), 16) * 256 + 255) >>> 0, c]));
  const grid: Grid = [];
  for (let y = 0; y < img.h; y++) {
    const row: string[] = [];
    for (let x = 0; x < img.w; x++) {
      const p = img.get(x, y);
      row.push((p & 255) === 0 ? '.' : back.get(p) ?? '?');
    }
    grid.push(row);
  }
  return grid;
}

/** All frames of a swing. `keys` are finished grids used unchanged by frames with `key`. */
export function swingClip(base: Grid, legend: Record<string, string>, spec: SwingSpec, keys: Grid[] = []):
  { frames: Grid[]; durations: number[]; tips: (Pt | null)[] } {
  const baseImg = gridImg(legend, base);
  const frames: Grid[] = [], tips: (Pt | null)[] = [];
  const lsSpec: LayerShiftSpec = { regions: spec.regions, frames: [] };
  const sprite = spec.sprite && {
    img: gridImg(legend, spec.sprite.rows.map(r => [...r])), legend, pivot: spec.sprite.pivot, angle: spec.sprite.angle,
  };
  for (const f of spec.frames) {
    const src = f.key !== undefined ? gridImg(legend, keys[f.key]) : baseImg;
    const grid = imgGrid(shiftFrame(src, lsSpec, f.offsets ?? {}, { diagonal: true }), legend);
    let tip: Pt | null = null;
    if (f.key === undefined) {
      if (!f.shoulder || !f.hand || !f.dir) throw new Error('a drawn frame needs shoulder, hand and dir');
      const o = f.offsets?.[spec.shoulderPart ?? 'torso'];
      const [ox, oy] = o === undefined ? [0, 0] : typeof o === 'number' ? [0, o] : o;
      const shoulder: Pt = [f.shoulder[0] + ox, f.shoulder[1] + oy];
      if (f.behind) {
        const front = grid.map(r => [...r]);
        const back: Grid = grid.map(r => r.map(() => '.'));
        tip = drawSwing(back, spec.colours, shoulder, f.hand, f.dir, f.blade ?? spec.blade,
          f.smearFrom ? { from: f.smearFrom, width: f.smearWidth ?? 3, broken: f.smearBroken } : undefined, sprite).tip;
        back.forEach((row, y) => row.forEach((c, x) => { if (c !== '.' && front[y][x] === '.') grid[y][x] = c; }));
      } else {
        tip = drawSwing(grid, spec.colours, shoulder, f.hand, f.dir, f.blade ?? spec.blade,
          f.smearFrom ? { from: f.smearFrom, width: f.smearWidth ?? 3, broken: f.smearBroken } : undefined, sprite).tip;
      }
    }
    frames.push(grid);
    tips.push(tip);
  }
  return { frames, durations: spec.frames.map(f => f.ms), tips };
}
