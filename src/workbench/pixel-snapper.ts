import { Img } from '../studio/raster.ts';
import { cleanMixels, snapPalette } from './palette-snapper.ts';

function detectCellSize(pixels: Uint32Array, w: number, h: number): number {
  const columns = new Uint32Array(w), rows = new Uint32Array(h);
  let horizontal = 0, vertical = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x > 0 && pixels[i] !== pixels[i - 1]) { columns[x]++; horizontal++; }
      if (y > 0 && pixels[i] !== pixels[i - w]) { rows[y]++; vertical++; }
    }
  }
  if (horizontal + vertical === 0) return 1;

  // Test large cells first since their edges also align with every smaller divisor.
  function aligned(counts: Uint32Array, size: number, total: number): boolean {
    let hits = 0;
    for (let i = size; i < counts.length; i += size) hits += counts[i];
    return hits >= total * 0.9;
  }
  for (let size = Math.min(8, w, h); size > 1; size--) {
    if (aligned(columns, size, horizontal) && aligned(rows, size, vertical)) return size;
  }
  return 1;
}

function voteCells(
  source: Uint32Array, w: number, h: number, output: Img, cellSize: number,
  resizeX: boolean, resizeY: boolean,
): void {
  // Scale to integer coordinates so fractional overlaps and exactly half coverage are exact.
  const scaleX = resizeX ? output.w : 1, stepX = resizeX ? w : cellSize;
  const scaleY = resizeY ? output.h : 1, stepY = resizeY ? h : cellSize;
  const votes = new Map<number, number>();
  for (let y = 0; y < output.h; y++) {
    const top = y * stepY, bottom = Math.min(top + stepY, h * scaleY);
    for (let x = 0; x < output.w; x++) {
      const left = x * stepX, right = Math.min(left + stepX, w * scaleX);
      votes.clear();
      let coverage = 0;
      for (let sy = Math.floor(top / scaleY); sy < Math.ceil(bottom / scaleY); sy++) {
        const overlapY = Math.min(bottom, (sy + 1) * scaleY) - Math.max(top, sy * scaleY);
        for (let sx = Math.floor(left / scaleX); sx < Math.ceil(right / scaleX); sx++) {
          const color = source[sy * w + sx];
          if (!color) continue;
          const overlapX = Math.min(right, (sx + 1) * scaleX) - Math.max(left, sx * scaleX);
          const area = overlapX * overlapY;
          coverage += area;
          votes.set(color, (votes.get(color) ?? 0) + area);
        }
      }
      if (coverage * 2 < (right - left) * (bottom - top)) continue;
      let most = 0;
      for (const [color, area] of votes) {
        if (area > most) {
          most = area;
          output.data[y * output.w + x] = color;
        }
      }
    }
  }
}

export function snapPixelGrid(
  data: Uint32Array, w: number, h: number,
  options: {
    targetW?: number; targetH?: number; palette?: readonly number[]; cleanMixels?: boolean;
    paletteMode?: 'nearest-oklab' | 'ramp-lightness';
  } = {},
): { w: number; h: number; data: Uint32Array; detectedCellSize: number; snapped: boolean } {
  new Img(w, h, data);
  let pixels: Uint32Array = data.map(px => (px & 255) >= 128 ? (px | 255) >>> 0 : 0);
  const detectedCellSize = detectCellSize(pixels, w, h);
  const naturalW = Math.ceil(w / detectedCellSize), naturalH = Math.ceil(h / detectedCellSize);
  const targetW = options.targetW ?? naturalW, targetH = options.targetH ?? naturalH;
  const snapped = detectedCellSize > 1 || targetW !== w || targetH !== h;
  if (snapped) {
    const output = new Img(targetW, targetH);
    voteCells(pixels, w, h, output, detectedCellSize, targetW !== naturalW, targetH !== naturalH);
    pixels = output.data;
  }
  if (options.palette?.length) {
    pixels = snapPalette(pixels, targetW, targetH, options.palette, { mode: options.paletteMode }).data;
  }
  if (options.cleanMixels) pixels = cleanMixels(pixels, targetW, targetH).data;
  return { w: targetW, h: targetH, data: pixels, detectedCellSize, snapped };
}
