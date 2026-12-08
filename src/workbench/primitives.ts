import { channels, pack, parseHex } from '../studio/raster.ts';
import { over } from '../studio/pixel/model.ts';
import { line, type Point } from '../studio/pixel/tools.ts';

export type AlphaMode = 'replace' | 'over';

export interface BoundsRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface StrokeOptions {
  brushSize?: number;
  round?: boolean;
  mirrorX?: boolean;
  mirrorY?: boolean;
  alphaMode?: AlphaMode;
  mask?: Uint8Array;
}

export interface CurveOptions extends StrokeOptions {
  closed?: boolean;
}

export interface PolygonOptions {
  outlineColor?: number;
  preserveExisting?: boolean;
  alphaMode?: AlphaMode;
  mask?: Uint8Array;
}

export type FormShape = 'sphere' | 'cylinder-v' | 'cylinder-h' | 'capsule' | 'box';

export interface ShadeFormOptions {
  shape: FormShape;
  x: number;
  y: number;
  w: number;
  h: number;
  ramp: readonly number[];
  light?: { x: number; y: number; z?: number };
  onlyExistingOpaque?: boolean;
  dither?: 'none' | 'bayer2x2';
  rimColor?: number;
  mask?: Uint8Array;
}

export interface SeloutOptions {
  mode?: 'outer' | 'inner';
  connectivity?: 4 | 8;
  light?: { x: number; y: number };
  darkColor?: number;
  midColor?: number;
  lightColor?: number;
  palette?: readonly number[];
  bounds?: BoundsRect;
  mask?: Uint8Array;
}

export interface PixelPatch {
  x: number;
  y: number;
  color: number;
}

export function resolveColor(input: string | number): number {
  if (typeof input === 'number') {
    if (!Number.isInteger(input) || input < 0 || input > 0xffffffff) {
      throw new Error(`Mã màu số nguyên không hợp lệ: ${input}`);
    }
    return input >>> 0;
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (trimmed.toLowerCase() === 'transparent' || trimmed.toLowerCase() === 'none') {
      return 0;
    }
    const parsed = parseHex(trimmed);
    if (parsed !== undefined) return parsed >>> 0;
  }
  throw new Error(`Mã màu không hợp lệ: ${String(input)}. Dùng #RGB, #RRGGBB, #RRGGBBAA hoặc transparent.`);
}

function writePixel(
  data: Uint32Array,
  w: number,
  h: number,
  x: number,
  y: number,
  color: number,
  alphaMode: AlphaMode,
  mask: Uint8Array | undefined,
  touched: Set<number>,
): void {
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const idx = y * w + x;
  if (mask && !mask[idx]) return;
  const next = alphaMode === 'over' && (color & 255) > 0 ? over(data[idx], color) : color >>> 0;
  if (data[idx] !== next || alphaMode === 'replace') {
    data[idx] = next;
    touched.add(idx);
  }
}

function paintStamp(
  data: Uint32Array,
  w: number,
  h: number,
  cx: number,
  cy: number,
  color: number,
  options: StrokeOptions,
  touched: Set<number>,
): void {
  const size = Math.max(1, Math.min(64, Math.round(options.brushSize ?? 1)));
  const round = !!options.round;
  const alphaMode = options.alphaMode ?? 'replace';
  const start = -Math.floor(size / 2);

  for (let yy = 0; yy < size; yy++) {
    for (let xx = 0; xx < size; xx++) {
      if (round && Math.hypot(xx - (size - 1) / 2, yy - (size - 1) / 2) > size / 2) continue;
      const px = cx + start + xx;
      const py = cy + start + yy;
      writePixel(data, w, h, px, py, color, alphaMode, options.mask, touched);
      if (options.mirrorX) {
        writePixel(data, w, h, w - px - 1, py, color, alphaMode, options.mask, touched);
      }
      if (options.mirrorY) {
        writePixel(data, w, h, px, h - py - 1, color, alphaMode, options.mask, touched);
      }
      if (options.mirrorX && options.mirrorY) {
        writePixel(data, w, h, w - px - 1, h - py - 1, color, alphaMode, options.mask, touched);
      }
    }
  }
}

/**
 * Strip 3-pixel L-corner jaggies from an ordered 8-connected pixel path.
 */
export function cleanPixelPath(raw: readonly Point[]): Point[] {
  const deduped: Point[] = [];
  for (const pt of raw) {
    const x = Math.round(pt.x);
    const y = Math.round(pt.y);
    const prev = deduped.at(-1);
    if (!prev || prev.x !== x || prev.y !== y) {
      deduped.push({ x, y });
    }
  }
  if (deduped.length < 3) return deduped;

  const out: Point[] = [];
  for (const pt of deduped) {
    out.push(pt);
    while (out.length >= 3) {
      const p = out[out.length - 3];
      const q = out[out.length - 2];
      const r = out[out.length - 1];
      const isLCorner =
        Math.abs(p.x - r.x) === 1 &&
        Math.abs(p.y - r.y) === 1 &&
        ((p.x === q.x && q.y === r.y) || (p.y === q.y && q.x === r.x));
      if (!isLCorner) break;
      out.splice(out.length - 2, 1);
    }
  }
  return out;
}

function rasterizePolyline(points: readonly Point[], clean: boolean): Point[] {
  if (points.length === 0) return [];
  const raw: Point[] = [];
  const rounded = points.map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  if (rounded.length === 1) {
    raw.push(rounded[0]);
  } else {
    for (let i = 0; i < rounded.length - 1; i++) {
      line(rounded[i], rounded[i + 1], (x, y) => {
        const last = raw.at(-1);
        if (!last || last.x !== x || last.y !== y) raw.push({ x, y });
      });
    }
  }
  return clean ? cleanPixelPath(raw) : raw;
}

export function drawCleanStroke(
  data: Uint32Array,
  w: number,
  h: number,
  points: readonly Point[],
  color: number,
  options: StrokeOptions = {},
): { pixelsWritten: number; points: Point[] } {
  if (!points.length) throw new Error('Cần ít nhất 1 điểm để vẽ nét.');
  const size = Math.max(1, Math.min(64, Math.round(options.brushSize ?? 1)));
  const trace = rasterizePolyline(points, size === 1);
  const touched = new Set<number>();
  for (const pt of trace) {
    paintStamp(data, w, h, pt.x, pt.y, color >>> 0, options, touched);
  }
  return { pixelsWritten: touched.size, points: trace };
}

function evalCatmullRom(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const t2 = t * t;
  const t3 = t2 * t;
  const x =
    0.5 *
    (2 * p1.x +
      (-p0.x + p2.x) * t +
      (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
      (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
  const y =
    0.5 *
    (2 * p1.y +
      (-p0.y + p2.y) * t +
      (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
      (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
  return { x: Math.round(x), y: Math.round(y) };
}

export function drawCurve(
  data: Uint32Array,
  w: number,
  h: number,
  controlPoints: readonly Point[],
  color: number,
  options: CurveOptions = {},
): { pixelsWritten: number; points: Point[] } {
  if (controlPoints.length < 2) {
    return drawCleanStroke(data, w, h, controlPoints, color, options);
  }
  if (controlPoints.length === 2 && !options.closed) {
    return drawCleanStroke(data, w, h, controlPoints, color, options);
  }

  const samples: Point[] = [];
  if (controlPoints.length === 3 && !options.closed) {
    const [p0, p1, p2] = controlPoints;
    const chord = Math.hypot(p1.x - p0.x, p1.y - p0.y) + Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const steps = Math.max(24, Math.ceil(chord * 4));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      samples.push({
        x: Math.round(mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x),
        y: Math.round(mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y),
      });
    }
  } else if (controlPoints.length === 4 && !options.closed) {
    const [p0, p1, p2, p3] = controlPoints;
    const chord =
      Math.hypot(p1.x - p0.x, p1.y - p0.y) +
      Math.hypot(p2.x - p1.x, p2.y - p1.y) +
      Math.hypot(p3.x - p2.x, p3.y - p2.y);
    const steps = Math.max(28, Math.ceil(chord * 4));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      samples.push({
        x: Math.round(
          mt * mt * mt * p0.x +
            3 * mt * mt * t * p1.x +
            3 * mt * t * t * p2.x +
            t * t * t * p3.x,
        ),
        y: Math.round(
          mt * mt * mt * p0.y +
            3 * mt * mt * t * p1.y +
            3 * mt * t * t * p2.y +
            t * t * t * p3.y,
        ),
      });
    }
  } else {
    const n = controlPoints.length;
    const segments = options.closed ? n : n - 1;
    for (let seg = 0; seg < segments; seg++) {
      const p1 = controlPoints[seg];
      const p2 = controlPoints[(seg + 1) % n];
      const p0 = options.closed ? controlPoints[(seg - 1 + n) % n] : controlPoints[Math.max(0, seg - 1)];
      const p3 = options.closed ? controlPoints[(seg + 2) % n] : controlPoints[Math.min(n - 1, seg + 2)];
      const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const steps = Math.max(12, Math.ceil(segLen * 4));
      for (let i = 0; i <= steps; i++) {
        if (seg > 0 && i === 0) continue;
        samples.push(evalCatmullRom(p0, p1, p2, p3, i / steps));
      }
    }
  }

  return drawCleanStroke(data, w, h, samples, color, options);
}

export function fillPolygon(
  data: Uint32Array,
  w: number,
  h: number,
  vertices: readonly Point[],
  color: number,
  options: PolygonOptions = {},
): { pixelsWritten: number; bounds: BoundsRect } {
  if (vertices.length < 3) throw new Error('Đa giác cần tối thiểu 3 đỉnh.');
  const pts = vertices.map(v => ({ x: Math.round(v.x), y: Math.round(v.y) }));
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const yStart = Math.max(0, minY);
  const yEnd = Math.min(h - 1, maxY);
  const alphaMode = options.alphaMode ?? 'replace';
  const touched = new Set<number>();

  for (let py = yStart; py <= yEnd; py++) {
    const sy = py + 0.5;
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if ((a.y <= sy && b.y > sy) || (b.y <= sy && a.y > sy)) {
        const ix = a.x + ((sy - a.y) * (b.x - a.x)) / (b.y - a.y);
        xs.push(ix);
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const x0 = Math.max(0, Math.ceil(xs[k] - 0.5));
      const x1 = Math.min(w - 1, Math.floor(xs[k + 1] - 0.5));
      for (let px = x0; px <= x1; px++) {
        if (options.preserveExisting && (data[py * w + px] & 255) > 0) continue;
        writePixel(data, w, h, px, py, color >>> 0, alphaMode, options.mask, touched);
      }
    }
  }

  if (options.outlineColor !== undefined) {
    const outlineRes = drawCleanStroke(
      data,
      w,
      h,
      [...pts, pts[0]],
      options.outlineColor >>> 0,
      { brushSize: 1, alphaMode, mask: options.mask },
    );
    return {
      pixelsWritten: touched.size + outlineRes.pixelsWritten,
      bounds: {
        x: Math.max(0, minX),
        y: Math.max(0, minY),
        w: Math.max(0, Math.min(w - 1, maxX) - Math.max(0, minX) + 1),
        h: Math.max(0, Math.min(h - 1, maxY) - Math.max(0, minY) + 1),
      },
    };
  }

  return {
    pixelsWritten: touched.size,
    bounds: {
      x: Math.max(0, minX),
      y: Math.max(0, minY),
      w: Math.max(0, Math.min(w - 1, maxX) - Math.max(0, minX) + 1),
      h: Math.max(0, Math.min(h - 1, maxY) - Math.max(0, minY) + 1),
    },
  };
}

export function shadeForm(
  data: Uint32Array,
  w: number,
  h: number,
  options: ShadeFormOptions,
): { pixelsWritten: number; rampUsage: number[] } {
  const { shape, x, y, w: bw, h: bh, ramp } = options;
  if (!Number.isInteger(bw) || !Number.isInteger(bh) || bw < 1 || bh < 1) {
    throw new Error('Kích thước khối shade_form phải >= 1.');
  }
  if (ramp.length < 2) {
    throw new Error('Ramp màu cho shade_form cần ít nhất 2 sắc độ (tối -> sáng).');
  }

  const rawL = options.light ?? { x: -0.65, y: -0.65, z: 0.42 };
  const lzRaw = rawL.z ?? 0.42;
  const lLen = Math.hypot(rawL.x, rawL.y, lzRaw) || 1;
  const lx = rawL.x / lLen;
  const ly = rawL.y / lLen;
  const lz = lzRaw / lLen;

  const cx = x + bw / 2;
  const cy = y + bh / 2;
  const rx = Math.max(0.5, bw / 2);
  const ry = Math.max(0.5, bh / 2);

  const bayer2 = [
    [-0.08, 0.04],
    [0.08, -0.04],
  ];

  const insideMask = new Uint8Array(bw * bh);
  const litScores = new Float32Array(bw * bh);
  const rampUsage = new Array<number>(ramp.length).fill(0);
  const touched = new Set<number>();

  for (let lyOff = 0; lyOff < bh; lyOff++) {
    const py = Math.round(y + lyOff);
    if (py < 0 || py >= h) continue;
    for (let lxOff = 0; lxOff < bw; lxOff++) {
      const px = Math.round(x + lxOff);
      if (px < 0 || px >= w) continue;
      const idx = py * w + px;
      if (options.mask && !options.mask[idx]) continue;
      if (options.onlyExistingOpaque && (data[idx] & 255) === 0) continue;

      let nx = 0;
      let ny = 0;
      let nz = 1;
      let inside = false;

      if (shape === 'sphere') {
        nx = (px + 0.5 - cx) / rx;
        ny = (py + 0.5 - cy) / ry;
        const r2 = nx * nx + ny * ny;
        if (r2 <= 1) {
          inside = true;
          nz = Math.sqrt(Math.max(0, 1 - r2));
        }
      } else if (shape === 'cylinder-v') {
        nx = (px + 0.5 - cx) / rx;
        if (Math.abs(nx) <= 1) {
          inside = true;
          ny = ((py + 0.5 - cy) / ry) * 0.18;
          nz = Math.sqrt(Math.max(0, 1 - nx * nx));
        }
      } else if (shape === 'cylinder-h') {
        ny = (py + 0.5 - cy) / ry;
        if (Math.abs(ny) <= 1) {
          inside = true;
          nx = ((px + 0.5 - cx) / rx) * 0.18;
          nz = Math.sqrt(Math.max(0, 1 - ny * ny));
        }
      } else if (shape === 'capsule') {
        if (bh >= bw) {
          const capR = rx;
          if (py + 0.5 < y + capR) {
            nx = (px + 0.5 - cx) / capR;
            ny = (py + 0.5 - (y + capR)) / capR;
            const r2 = nx * nx + ny * ny;
            if (r2 <= 1) { inside = true; nz = Math.sqrt(Math.max(0, 1 - r2)); }
          } else if (py + 0.5 > y + bh - capR) {
            nx = (px + 0.5 - cx) / capR;
            ny = (py + 0.5 - (y + bh - capR)) / capR;
            const r2 = nx * nx + ny * ny;
            if (r2 <= 1) { inside = true; nz = Math.sqrt(Math.max(0, 1 - r2)); }
          } else {
            nx = (px + 0.5 - cx) / capR;
            if (Math.abs(nx) <= 1) {
              inside = true;
              ny = ((py + 0.5 - cy) / ry) * 0.12;
              nz = Math.sqrt(Math.max(0, 1 - nx * nx));
            }
          }
        } else {
          const capR = ry;
          if (px + 0.5 < x + capR) {
            nx = (px + 0.5 - (x + capR)) / capR;
            ny = (py + 0.5 - cy) / capR;
            const r2 = nx * nx + ny * ny;
            if (r2 <= 1) { inside = true; nz = Math.sqrt(Math.max(0, 1 - r2)); }
          } else if (px + 0.5 > x + bw - capR) {
            nx = (px + 0.5 - (x + bw - capR)) / capR;
            ny = (py + 0.5 - cy) / capR;
            const r2 = nx * nx + ny * ny;
            if (r2 <= 1) { inside = true; nz = Math.sqrt(Math.max(0, 1 - r2)); }
          } else {
            ny = (py + 0.5 - cy) / capR;
            if (Math.abs(ny) <= 1) {
              inside = true;
              nx = ((px + 0.5 - cx) / rx) * 0.12;
              nz = Math.sqrt(Math.max(0, 1 - ny * ny));
            }
          }
        }
      } else {
        inside = true;
        const leftEdge = lxOff === 0;
        const topEdge = lyOff === 0;
        const rightEdge = lxOff === bw - 1;
        const bottomEdge = lyOff === bh - 1;
        if (topEdge || leftEdge) {
          nx = leftEdge ? -0.65 : -0.2;
          ny = topEdge ? -0.65 : -0.2;
          nz = 0.7;
        } else if (bottomEdge || rightEdge) {
          nx = rightEdge ? 0.65 : 0.2;
          ny = bottomEdge ? 0.65 : 0.2;
          nz = 0.5;
        } else {
          nx = ((px + 0.5 - cx) / rx) * 0.3;
          ny = ((py + 0.5 - cy) / ry) * 0.3;
          nz = 0.9;
        }
      }

      if (!inside) continue;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      const dot = (nx / nLen) * lx + (ny / nLen) * ly + (nz / nLen) * lz;
      const localIdx = lyOff * bw + lxOff;
      insideMask[localIdx] = 1;
      litScores[localIdx] = (nx / nLen) * lx + (ny / nLen) * ly;

      let t = Math.max(0, Math.min(1, (dot + 0.28) / 1.18));
      if (options.dither === 'bayer2x2') {
        t = Math.max(0, Math.min(1, t + bayer2[py & 1][px & 1]));
      }
      const step = Math.min(ramp.length - 1, Math.max(0, Math.round(t * (ramp.length - 1))));
      rampUsage[step]++;
      data[idx] = ramp[step] >>> 0;
      touched.add(idx);
    }
  }

  if (options.rimColor !== undefined) {
    const rim = options.rimColor >>> 0;
    for (let lyOff = 0; lyOff < bh; lyOff++) {
      const py = Math.round(y + lyOff);
      if (py < 0 || py >= h) continue;
      for (let lxOff = 0; lxOff < bw; lxOff++) {
        const localIdx = lyOff * bw + lxOff;
        if (!insideMask[localIdx] || litScores[localIdx] <= 0.15) continue;
        const hasOpenTopOrLeft =
          lxOff === 0 ||
          lyOff === 0 ||
          !insideMask[lyOff * bw + (lxOff - 1)] ||
          !insideMask[(lyOff - 1) * bw + lxOff];
        if (!hasOpenTopOrLeft) continue;
        const px = Math.round(x + lxOff);
        const idx = py * w + px;
        data[idx] = rim;
        touched.add(idx);
      }
    }
  }

  return { pixelsWritten: touched.size, rampUsage };
}

function shadeNeighborColor(base: number, factor: number, coolShift: number): number {
  const [r, g, b] = channels(base);
  const nr = Math.max(0, Math.min(255, Math.round(r * factor)));
  const ng = Math.max(0, Math.min(255, Math.round(g * factor)));
  const nb = Math.max(0, Math.min(255, Math.round(b * factor + coolShift)));
  return pack(nr, ng, nb, 255);
}

function snapToPalette(color: number, palette: readonly number[] | undefined): number {
  if (!palette || !palette.length) return color >>> 0;
  const [r, g, b] = channels(color);
  let best = color >>> 0;
  let bestDist = Infinity;
  for (const c of palette) {
    if ((c & 255) < 200) continue;
    const [pr, pg, pb] = channels(c);
    const dr = r - pr;
    const dg = g - pg;
    const db = b - pb;
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      best = c >>> 0;
    }
  }
  return best;
}

export function applySelout(
  data: Uint32Array,
  w: number,
  h: number,
  options: SeloutOptions = {},
): { pixelsWritten: number } {
  const mode = options.mode ?? 'outer';
  const connectivity = options.connectivity ?? 4;
  const rawL = options.light ?? { x: -0.707, y: -0.707 };
  const lLen = Math.hypot(rawL.x, rawL.y) || 1;
  const lx = rawL.x / lLen;
  const ly = rawL.y / lLen;

  const bounds = options.bounds ?? { x: 0, y: 0, w, h };
  const x0 = Math.max(0, Math.floor(bounds.x));
  const y0 = Math.max(0, Math.floor(bounds.y));
  const x1 = Math.min(w - 1, Math.floor(bounds.x + bounds.w - 1));
  const y1 = Math.min(h - 1, Math.floor(bounds.y + bounds.h - 1));

  // Snapshot read-only copy so single pass never cascades into 2px double-outline.
  const snapshot = data.slice();
  const offsets: readonly [number, number][] =
    connectivity === 8
      ? [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, 1],
          [-1, 1],
          [1, -1],
          [-1, -1],
        ]
      : [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
  const cardinal: readonly [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let pixelsWritten = 0;

  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      const idx = py * w + px;
      if (options.mask && !options.mask[idx]) continue;
      const cur = snapshot[idx] >>> 0;
      const curAlpha = cur & 255;

      if (mode === 'outer') {
        if (curAlpha !== 0) continue;
        let ox = 0;
        let oy = 0;
        let count = 0;
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        for (const [dx, dy] of offsets) {
          const nx = px + dx;
          const ny = py + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const np = snapshot[ny * w + nx] >>> 0;
          if ((np & 255) >= 128) {
            ox -= dx;
            oy -= dy;
            const [r, g, b] = channels(np);
            sumR += r;
            sumG += g;
            sumB += b;
            count++;
          }
        }
        if (count === 0) continue;
        const oLen = Math.hypot(ox, oy) || 1;
        const lit = (ox / oLen) * lx + (oy / oLen) * ly;
        const avg = pack(Math.round(sumR / count), Math.round(sumG / count), Math.round(sumB / count), 255);
        let nextColor: number;
        if (lit > 0.25) {
          nextColor = options.lightColor ?? snapToPalette(shadeNeighborColor(avg, 0.58, 0), options.palette);
        } else if (lit >= -0.25) {
          nextColor = options.midColor ?? snapToPalette(shadeNeighborColor(avg, 0.4, 4), options.palette);
        } else {
          nextColor = options.darkColor ?? snapToPalette(shadeNeighborColor(avg, 0.24, 10), options.palette);
        }
        data[idx] = nextColor >>> 0;
        pixelsWritten++;
      } else {
        if (curAlpha < 128) continue;
        let ox = 0;
        let oy = 0;
        let openCount = 0;
        for (const [dx, dy] of cardinal) {
          const nx = px + dx;
          const ny = py + dy;
          const np = nx < 0 || ny < 0 || nx >= w || ny >= h ? 0 : snapshot[ny * w + nx] >>> 0;
          if ((np & 255) === 0) {
            ox += dx;
            oy += dy;
            openCount++;
          }
        }
        if (openCount === 0) continue;
        const oLen = Math.hypot(ox, oy) || 1;
        const lit = (ox / oLen) * lx + (oy / oLen) * ly;
        let nextColor: number;
        if (lit > 0.25) {
          nextColor = options.lightColor ?? snapToPalette(shadeNeighborColor(cur, 0.62, 0), options.palette);
        } else if (lit >= -0.25) {
          nextColor = options.midColor ?? snapToPalette(shadeNeighborColor(cur, 0.42, 4), options.palette);
        } else {
          nextColor = options.darkColor ?? snapToPalette(shadeNeighborColor(cur, 0.25, 10), options.palette);
        }
        data[idx] = nextColor >>> 0;
        pixelsWritten++;
      }
    }
  }

  return { pixelsWritten };
}

export function setPixels(
  data: Uint32Array,
  w: number,
  h: number,
  patches: readonly PixelPatch[],
  options: { alphaMode?: AlphaMode; mask?: Uint8Array } = {},
): { pixelsWritten: number } {
  const alphaMode = options.alphaMode ?? 'replace';
  const touched = new Set<number>();
  for (const p of patches) {
    const px = Math.round(p.x);
    const py = Math.round(p.y);
    const color = p.color >>> 0;
    if ((color & 255) === 0) {
      if (px >= 0 && py >= 0 && px < w && py < h) {
        const idx = py * w + px;
        if (!options.mask || options.mask[idx]) {
          data[idx] = 0;
          touched.add(idx);
        }
      }
    } else {
      writePixel(data, w, h, px, py, color, alphaMode, options.mask, touched);
    }
  }
  return { pixelsWritten: touched.size };
}

export function stripRowRulerPrefixes(rows: readonly string[]): string[] {
  const prefix = /^\s*-?\d+\|(.*)$/;
  return rows.map(row => row.replace(prefix, '$1'));
}

export function drawSymbolGrid(
  data: Uint32Array,
  w: number,
  h: number,
  x: number,
  y: number,
  rows: readonly string[],
  legend: Record<string, string | number>,
  options: { alphaMode?: AlphaMode; mask?: Uint8Array } = {},
): { pixelsWritten: number } {
  const normalizedRows = Object.hasOwn(legend, '|') ? rows : stripRowRulerPrefixes(rows);
  const alphaMode = options.alphaMode ?? 'replace';
  const touched = new Set<number>();
  const resolvedLegend = new Map<string, number>();
  for (const [key, val] of Object.entries(legend)) {
    if (key.length !== 1) throw new Error(`Ký tự legend phải có độ dài 1: "${key}"`);
    resolvedLegend.set(key, resolveColor(val));
  }

  const ox = Math.round(x);
  const oy = Math.round(y);
  for (let rowIdx = 0; rowIdx < normalizedRows.length; rowIdx++) {
    const row = normalizedRows[rowIdx];
    for (let colIdx = 0; colIdx < row.length; colIdx++) {
      const ch = row[colIdx];
      const px = ox + colIdx;
      const py = oy + rowIdx;
      if (px < 0 || py < 0 || px >= w || py >= h) continue;
      let color = 0;
      if (resolvedLegend.has(ch)) {
        color = resolvedLegend.get(ch)!;
      } else {
        if (ch === '.' || ch === ' ') continue;
        if (ch !== '_') throw new Error(`Ký tự '${ch}' ở dòng ${rowIdx} chưa khai báo trong legend.`);
      }
      if ((color & 255) === 0) {
        const idx = py * w + px;
        if (!options.mask || options.mask[idx]) {
          data[idx] = 0;
          touched.add(idx);
        }
      } else {
        writePixel(data, w, h, px, py, color, alphaMode, options.mask, touched);
      }
    }
  }
  return { pixelsWritten: touched.size };
}
