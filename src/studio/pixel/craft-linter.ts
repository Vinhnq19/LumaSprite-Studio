import { channels, luma8 } from '../raster.ts';

export type CraftIssueKind = 'orphan' | 'jaggy' | 'banding' | 'double-outline' | 'night-contrast';

export interface CraftIssue {
  x: number;
  y: number;
  kind: CraftIssueKind;
  message: string;
}

export interface CraftLintSummary {
  total: number;
  counts: Record<CraftIssueKind, number>;
  issues: CraftIssue[];
}

export interface LineRegularitySummary {
  steps: number;
  irregular: number;
  ratio: number;
}

export function measureLineRegularity(
  rgba: Uint32Array, width: number, height: number, maxOutlineLuma = 48,
): LineRegularitySummary {
  let steps = 0, irregular = 0;
  function scan(length: number, rows: number, stride: number, rowStride: number): void {
    if (rows < 3) return;
    let before = new Uint32Array(length), middle = new Uint32Array(length), after = new Uint32Array(length);
    for (let row = 0; row < rows; row++) {
      after.fill(0);
      let start = 0;
      for (let pos = 0; pos <= length; pos++) {
        const px = pos === length ? 0 : rgba[row * rowStride + pos * stride];
        if ((px & 255) >= 200 && luma8(px) <= maxOutlineLuma) continue;
        if (start < pos) after.fill(pos - start, start, pos);
        start = pos + 1;
      }
      // Each dark position holds its full run length, including beyond the overlap window.
      for (let pos = 0; row >= 2 && pos < length;) {
        const run = middle[pos];
        if (run > 0 && run <= 6) {
          const pickAdjacent = (runs: Uint32Array): number => {
            const lo = Math.max(0, pos - 1);
            const hi = Math.min(length - 1, pos + run);
            let bestOverlap = 0;
            let bestDirect = -1;
            let bestLen = 0;
            for (let k = lo; k <= hi;) {
              const len = runs[k];
              if (!len) {
                k++;
                continue;
              }
              let end = k + 1;
              while (end <= hi && runs[end] === len) end++;
              const overlap = end - k;
              const direct = Math.max(0, Math.min(end, pos + run) - Math.max(k, pos));
              if (
                overlap > bestOverlap ||
                (overlap === bestOverlap && (direct > bestDirect || (direct === bestDirect && len > bestLen)))
              ) {
                bestOverlap = overlap;
                bestDirect = direct;
                bestLen = len;
              }
              k = end;
            }
            return bestLen;
          };
          const beforeLength = pickAdjacent(before);
          const afterLength = pickAdjacent(after);
          if (beforeLength && afterLength) {
            steps++;
            const min = Math.min(beforeLength, afterLength), max = Math.max(beforeLength, afterLength);
            if ((run < min && max - run >= 2) || (run > max && run - min >= 2)) irregular++;
          }
        }
        pos += run || 1;
      }
      [before, middle, after] = [middle, after, before];
    }
  }
  if (width > 0 && height > 0 && rgba.length === width * height) {
    scan(width, height, 1, width);
    scan(height, width, width, 1);
  }
  return { steps, irregular, ratio: steps ? irregular / steps : 0 };
}

const NIGHT_R = 24;
const NIGHT_G = 32;
const NIGHT_B = 40;

const DIRS_4: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const CORNERS: readonly [number, number][] = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

function at(rgba: Uint32Array, w: number, h: number, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= w || y >= h) return 0;
  return rgba[y * w + x] >>> 0;
}

function alpha(pixel: number): number {
  return pixel & 255;
}

/**
 * Inspect a composited 0xRRGGBBAA buffer for pixel-art craft defects without mutating it.
 */
export function lintPixelCraft(rgba: Uint32Array, width: number, height: number): CraftLintSummary {
  const counts: Record<CraftIssueKind, number> = {
    orphan: 0,
    jaggy: 0,
    banding: 0,
    'double-outline': 0,
    'night-contrast': 0,
  };
  const issues: CraftIssue[] = [];
  if (width < 1 || height < 1 || rgba.length !== width * height) {
    return { total: 0, counts, issues };
  }

  let totalOpaque = 0;
  for (let i = 0; i < rgba.length; i++) {
    if ((rgba[i] & 255) > 0) totalOpaque++;
  }
  if (totalOpaque === 0) {
    return { total: 0, counts, issues };
  }

  const seen = new Set<string>();
  const addIssue = (x: number, y: number, kind: CraftIssueKind, message: string) => {
    const key = `${x},${y},${kind}`;
    if (seen.has(key)) return;
    seen.add(key);
    counts[kind]++;
    issues.push({ x, y, kind, message });
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = rgba[y * width + x] >>> 0;
      const a = alpha(p);
      if (a === 0) continue;

      let opaque8 = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (alpha(at(rgba, width, height, x + dx, y + dy)) > 0) opaque8++;
        }
      }
      if (totalOpaque >= 5 && opaque8 === 0) {
        addIssue(x, y, 'orphan', 'Pixel mồ côi tách rời khỏi cụm nét chính.');
      }

      for (const [dx, dy] of CORNERS) {
        const armX = at(rgba, width, height, x + dx, y);
        const armY = at(rgba, width, height, x, y + dy);
        const inner = at(rgba, width, height, x + dx, y + dy);
        const oppX = at(rgba, width, height, x - dx, y);
        const oppY = at(rgba, width, height, x, y - dy);
        if (armX === p && armY === p && alpha(inner) === 0 && oppX !== p && oppY !== p) {
          const diagContinuation =
            at(rgba, width, height, x + 2 * dx, y - dy) === p ||
            at(rgba, width, height, x - dx, y + 2 * dy) === p ||
            at(rgba, width, height, x + dx, y - dy) === p ||
            at(rgba, width, height, x - dx, y + dy) === p;
          if (diagContinuation) {
            addIssue(x, y, 'jaggy', 'Góc chữ L dư nét (jaggy) làm gãy đường cong pixel.');
            break;
          }
        }
      }

      if (a >= 200) {
        let hasTransparent4 = false;
        let neighborLumaSum = 0;
        let neighborCount = 0;
        for (const [dx, dy] of DIRS_4) {
          const np = at(rgba, width, height, x + dx, y + dy);
          if (alpha(np) === 0) {
            hasTransparent4 = true;
          } else {
            neighborLumaSum += luma8(np);
            neighborCount++;
          }
        }
        if (hasTransparent4 && neighborCount > 0) {
          const [r, g, b] = channels(p);
          const dist = Math.abs(r - NIGHT_R) + Math.abs(g - NIGHT_G) + Math.abs(b - NIGHT_B);
          const avgNeighborLuma = neighborLumaSum / neighborCount;
          if (dist < 22 && avgNeighborLuma < 42) {
            addIssue(x, y, 'night-contrast', 'Viền quá tối, có nguy cơ chìm trên nền Đêm (#182028).');
          }
        }
      }
    }
  }

  for (let y = 0; y < height - 1; y++) {
    let x = 0;
    while (x < width) {
      const pA = rgba[y * width + x] >>> 0;
      if (alpha(pA) === 0) {
        x++;
        continue;
      }
      let endX = x;
      while (endX + 1 < width && (rgba[y * width + endX + 1] >>> 0) === pA) {
        endX++;
      }
      const len = endX - x + 1;
      if (len >= 3) {
        const pB = rgba[(y + 1) * width + x] >>> 0;
        if (alpha(pB) > 0 && pB !== pA) {
          let matchB = true;
          for (let k = x + 1; k <= endX; k++) {
            if ((rgba[(y + 1) * width + k] >>> 0) !== pB) {
              matchB = false;
              break;
            }
          }
          const leftOk = x === 0 || (rgba[(y + 1) * width + x - 1] >>> 0) !== pB;
          const rightOk = endX === width - 1 || (rgba[(y + 1) * width + endX + 1] >>> 0) !== pB;
          const thinA = y === 0 || Array.from({ length: len }, (_, i) => at(rgba, width, height, x + i, y - 1)).some(c => c !== pA);
          const thinB = y + 2 >= height || Array.from({ length: len }, (_, i) => at(rgba, width, height, x + i, y + 2)).some(c => c !== pB);
          if (matchB && leftOk && rightOk && thinA && thinB) {
            for (let k = x; k <= endX; k++) {
              addIssue(k, y, 'banding', 'Hai dải màu song song thẳng hàng dễ gây sọc cầu thang (banding).');
            }
          }
        }
      }
      x = endX + 1;
    }
  }

  for (let x = 0; x < width - 1; x++) {
    let y = 0;
    while (y < height) {
      const pA = rgba[y * width + x] >>> 0;
      if (alpha(pA) === 0) {
        y++;
        continue;
      }
      let endY = y;
      while (endY + 1 < height && (rgba[(endY + 1) * width + x] >>> 0) === pA) {
        endY++;
      }
      const len = endY - y + 1;
      if (len >= 3) {
        const pB = rgba[y * width + x + 1] >>> 0;
        if (alpha(pB) > 0 && pB !== pA) {
          let matchB = true;
          for (let k = y + 1; k <= endY; k++) {
            if ((rgba[k * width + x + 1] >>> 0) !== pB) {
              matchB = false;
              break;
            }
          }
          const topOk = y === 0 || (rgba[(y - 1) * width + x + 1] >>> 0) !== pB;
          const bottomOk = endY === height - 1 || (rgba[(endY + 1) * width + x + 1] >>> 0) !== pB;
          const thinA = x === 0 || Array.from({ length: len }, (_, i) => at(rgba, width, height, x - 1, y + i)).some(c => c !== pA);
          const thinB = x + 2 >= width || Array.from({ length: len }, (_, i) => at(rgba, width, height, x + 2, y + i)).some(c => c !== pB);
          if (matchB && topOk && bottomOk && thinA && thinB) {
            for (let k = y; k <= endY; k++) {
              addIssue(x, k, 'banding', 'Hai dải màu song song thẳng hàng dễ gây sọc cầu thang (banding).');
            }
          }
        }
      }
      y = endY + 1;
    }
  }

  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const p = rgba[y * width + x] >>> 0;
      if (alpha(p) < 200 || luma8(p) > 45) continue;
      if (
        (rgba[y * width + x + 1] >>> 0) !== p ||
        (rgba[(y + 1) * width + x] >>> 0) !== p ||
        (rgba[(y + 1) * width + x + 1] >>> 0) !== p
      ) {
        continue;
      }
      const perimeter: readonly [number, number][] = [
        [x, y - 1],
        [x + 1, y - 1],
        [x, y + 2],
        [x + 1, y + 2],
        [x - 1, y],
        [x - 1, y + 1],
        [x + 2, y],
        [x + 2, y + 1],
      ];
      let touchesOutside = false;
      let touchesBrightInterior = false;
      const baseLuma = luma8(p);
      for (const [nx, ny] of perimeter) {
        const np = at(rgba, width, height, nx, ny);
        const na = alpha(np);
        if (na === 0) touchesOutside = true;
        else if (na >= 200 && luma8(np) >= baseLuma + 25) touchesBrightInterior = true;
      }
      if (touchesOutside && touchesBrightInterior) {
        const block: readonly [number, number][] = [
          [x, y],
          [x + 1, y],
          [x, y + 1],
          [x + 1, y + 1],
        ];
        let flagged = false;
        for (const [bx, by] of block) {
          if (DIRS_4.some(([dx, dy]) => alpha(at(rgba, width, height, bx + dx, by + dy)) === 0)) {
            addIssue(bx, by, 'double-outline', 'Viền đôi dày 2px vô ý (double-outline) làm nặng đường bao.');
            flagged = true;
          }
        }
        if (!flagged) {
          addIssue(x, y, 'double-outline', 'Viền đôi dày 2px vô ý (double-outline) làm nặng đường bao.');
        }
      }
    }
  }

  return { total: issues.length, counts, issues };
}
