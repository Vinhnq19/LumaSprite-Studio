import { Img } from '../studio/raster.ts';

export interface RotSpriteOptions {
  cleanCorners?: boolean;
}

export interface RotSpriteResult {
  img: Img;
  pivotX: number;
  pivotY: number;
}

export interface BlitRotatedOptions extends RotSpriteOptions {
  overwrite?: boolean;
}

/**
 * Edge-preserving 2x pixel-art upscaler (EPX / AdvMAME2x).
 */
export function scale2x(src: Img): Img {
  const w = src.w;
  const h = src.h;
  const dst = new Img(w * 2, h * 2);
  const s = src.data;
  const d = dst.data;
  const dw = dst.w;

  for (let y = 0; y < h; y++) {
    const yUp = y > 0 ? y - 1 : 0;
    const yDown = y + 1 < h ? y + 1 : h - 1;
    for (let x = 0; x < w; x++) {
      const xLeft = x > 0 ? x - 1 : 0;
      const xRight = x + 1 < w ? x + 1 : w - 1;

      const P = s[y * w + x] >>> 0;
      const A = s[yUp * w + x] >>> 0;
      const B = s[y * w + xRight] >>> 0;
      const C = s[y * w + xLeft] >>> 0;
      const D = s[yDown * w + x] >>> 0;

      let p1 = P;
      let p2 = P;
      let p3 = P;
      let p4 = P;

      if (C !== B && A !== D) {
        if (C === A) p1 = A;
        if (A === B) p2 = B;
        if (D === C) p3 = C;
        if (B === D) p4 = D;
      }

      const ox = x * 2;
      const oy = y * 2;
      d[oy * dw + ox] = p1;
      d[oy * dw + (ox + 1)] = p2;
      d[(oy + 1) * dw + ox] = p3;
      d[(oy + 1) * dw + (ox + 1)] = p4;
    }
  }
  return dst;
}

export function cleanOutlineCorners(lineMask: Uint8Array, modelMask: Uint8Array, w: number, h: number): number {
  let removed = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!lineMask[i]) continue;
      const horizontal = (x > 0 && lineMask[i - 1] ? 1 : 0) + (x + 1 < w && lineMask[i + 1] ? 1 : 0);
      const vertical = (y > 0 && lineMask[i - w] ? 1 : 0) + (y + 1 < h && lineMask[i + w] ? 1 : 0);
      if (horizontal !== 1 || vertical !== 1) continue;
      if (!modelMask[i]) {
        const touching = (x > 0 && modelMask[i - 1] ? 1 : 0) + (x + 1 < w && modelMask[i + 1] ? 1 : 0)
          + (y > 0 && modelMask[i - w] ? 1 : 0) + (y + 1 < h && modelMask[i + w] ? 1 : 0);
        if (touching > 1) continue;
      }
      lineMask[i] = 0;
      removed++;
    }
  }
  return removed;
}

export function squashStretchBuffer(
  src: Uint32Array, w: number, h: number, anchorX: number, anchorY: number, sx: number, sy: number,
  clip?: { minX: number; minY: number; maxX: number; maxY: number },
): Uint32Array {
  if (sx === 1 && sy === 1 && !clip) return src.map(px => (px & 255) === 255 ? px : 0);
  const dst = new Uint32Array(w * h);
  const ax = anchorX + 0.5;
  const ay = anchorY + 1;
  const left = Math.max(0, Math.ceil(clip?.minX ?? 0));
  const right = Math.min(w - 1, clip?.maxX ?? w - 1);
  const top = Math.max(0, Math.ceil(clip?.minY ?? 0));
  const bottom = Math.min(h - 1, clip?.maxY ?? h - 1);
  for (let dy = top; dy <= bottom; dy++) {
    const iy = dy === anchorY ? anchorY : Math.floor(ay + (dy + 0.5 - ay) / sy);
    if (iy < 0 || iy >= h) continue;
    for (let dx = left; dx <= right; dx++) {
      const ix = Math.floor(ax + (dx + 0.5 - ax) / sx);
      if (ix < 0 || ix >= w) continue;
      const pixel = src[iy * w + ix];
      if ((pixel & 255) === 255) dst[dy * w + dx] = pixel;
    }
  }
  return dst;
}

function cleanDiagonalCorners(buf: Uint32Array, w: number, h: number): void {
  const copy = buf.slice();
  const isOpaque = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < w && y < h && (copy[y * w + x] & 255) > 0;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (!isOpaque(x, y)) continue;
      const n = isOpaque(x, y - 1);
      const s = isOpaque(x, y + 1);
      const e = isOpaque(x + 1, y);
      const wSide = isOpaque(x - 1, y);

      // Only prune outer sharp L-corner stairs along 1px strokes where opposite quadrant is empty.
      const removeNW = n && wSide && !s && !e && !isOpaque(x - 1, y - 1) && isOpaque(x + 1, y + 1);
      const removeNE = n && e && !s && !wSide && !isOpaque(x + 1, y - 1) && isOpaque(x - 1, y + 1);
      const removeSW = s && wSide && !n && !e && !isOpaque(x - 1, y + 1) && isOpaque(x + 1, y - 1);
      const removeSE = s && e && !n && !wSide && !isOpaque(x + 1, y + 1) && isOpaque(x - 1, y - 1);
      if (removeNW || removeNE || removeSW || removeSE) {
        buf[y * w + x] = 0;
      }
    }
  }
}

/**
 * Pixel-clean rotation via 3x EPX (8x upscale) + majority sub-pixel sampling.
 */
export function rotSprite(
  src: Img,
  angleDeg: number,
  pivotX: number,
  pivotY: number,
  options: RotSpriteOptions = {},
): RotSpriteResult {
  const normAngle = ((angleDeg % 360) + 360) % 360;
  if (normAngle < 0.01 || Math.abs(normAngle - 360) < 0.01) {
    return {
      img: new Img(src.w, src.h, src.data.slice()),
      pivotX,
      pivotY,
    };
  }

  // Upscale 3 passes via Scale2x -> 8x intermediate buffer.
  const up = scale2x(scale2x(scale2x(src)));
  const rad = (normAngle * Math.PI) / 180;
  const q = normAngle / 90;
  const r = Math.round(q);
  const [sin, cos] = Math.abs(q - r) < 1e-9
    ? [[0, 1], [1, 0], [0, -1], [-1, 0]][((r % 4) + 4) % 4]
    : [Math.sin(rad), Math.cos(rad)];

  // Compute tight rotated bounding box around the source rectangle in 1x pixel space.
  const cx = pivotX + 0.5;
  const cy = pivotY + 0.5;
  const corners = [
    { x: 0 - cx, y: 0 - cy },
    { x: src.w - cx, y: 0 - cy },
    { x: 0 - cx, y: src.h - cy },
    { x: src.w - cx, y: src.h - cy },
  ];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pt of corners) {
    const rx = cos * pt.x - sin * pt.y;
    const ry = sin * pt.x + cos * pt.y;
    if (rx < minX) minX = rx;
    if (rx > maxX) maxX = rx;
    if (ry < minY) minY = ry;
    if (ry > maxY) maxY = ry;
  }

  const pad = 1;
  const xStart = Math.floor(minX) - pad;
  const yStart = Math.floor(minY) - pad;
  const outW = Math.max(1, Math.ceil(maxX) - xStart + pad);
  const outH = Math.max(1, Math.ceil(maxY) - yStart + pad);
  const outPivotX = -xStart;
  const outPivotY = -yStart;

  const out = new Img(outW, outH);
  const upPivotX = (pivotX + 0.5) * 8;
  const upPivotY = (pivotY + 0.5) * 8;
  const upData = up.data;
  const upW = up.w;
  const upH = up.h;

  const sample8x = (vx: number, vy: number): number => {
    const sx = upPivotX + (cos * vx + sin * vy) * 8;
    const sy = upPivotY + (-sin * vx + cos * vy) * 8;
    const ix = Math.floor(sx);
    const iy = Math.floor(sy);
    if (ix < 0 || iy < 0 || ix >= upW || iy >= upH) return 0;
    const px = upData[iy * upW + ix] >>> 0;
    return (px & 255) >= 128 ? (px | 0xff) >>> 0 : 0;
  };

  const offsets = [
    { ox: 0.3, oy: 0.3 },
    { ox: 0.7, oy: 0.3 },
    { ox: 0.3, oy: 0.7 },
    { ox: 0.7, oy: 0.7 },
  ];

  for (let dy = 0; dy < outH; dy++) {
    for (let dx = 0; dx < outW; dx++) {
      const centerColor = sample8x(dx - outPivotX, dy - outPivotY);
      const samples = offsets.map(o => sample8x(dx - 0.5 + o.ox - outPivotX, dy - 0.5 + o.oy - outPivotY));
      const opaqueSamples = samples.filter(c => c !== 0);
      if (opaqueSamples.length === 0 && centerColor === 0) continue;

      // Require center hit or >= 2 sub-pixel hits so silhouettes stay crisp and mass-preserving.
      if (centerColor === 0 && opaqueSamples.length < 2) continue;
      if (centerColor !== 0 && opaqueSamples.length === 0) {
        out.data[dy * outW + dx] = centerColor;
        continue;
      }

      if (centerColor !== 0 && opaqueSamples.length <= 2) {
        out.data[dy * outW + dx] = centerColor;
        continue;
      }

      // Majority vote among opaque samples, breaking ties toward centerColor.
      let bestColor = centerColor || opaqueSamples[0];
      let bestCount = 0;
      for (const candidate of opaqueSamples) {
        let count = 0;
        for (const other of opaqueSamples) {
          if (other === candidate) count++;
        }
        if (count > bestCount || (count === bestCount && candidate === centerColor)) {
          bestCount = count;
          bestColor = candidate;
        }
      }
      out.data[dy * outW + dx] = bestColor;
    }
  }

  if (options.cleanCorners) {
    cleanDiagonalCorners(out.data, outW, outH);
  }

  return {
    img: out,
    pivotX: outPivotX,
    pivotY: outPivotY,
  };
}

/**
 * Rotates a modular part via RotSprite and anchors its integer pivot onto a destination buffer.
 */
export function blitPartRotated(
  dst: Uint32Array,
  dstW: number,
  dstH: number,
  part: Img,
  srcPivotX: number,
  srcPivotY: number,
  dstPivotX: number,
  dstPivotY: number,
  angleDeg: number,
  options: BlitRotatedOptions = {},
): void {
  const rotated = rotSprite(part, angleDeg, srcPivotX, srcPivotY, options);
  const startX = Math.round(dstPivotX) - rotated.pivotX;
  const startY = Math.round(dstPivotY) - rotated.pivotY;
  const overwrite = options.overwrite ?? true;

  for (let sy = 0; sy < rotated.img.h; sy++) {
    const dy = startY + sy;
    if (dy < 0 || dy >= dstH) continue;
    for (let sx = 0; sx < rotated.img.w; sx++) {
      const dx = startX + sx;
      if (dx < 0 || dx >= dstW) continue;
      const px = rotated.img.data[sy * rotated.img.w + sx] >>> 0;
      if ((px & 255) === 0) continue;
      const idx = dy * dstW + dx;
      if (overwrite || (dst[idx] & 255) === 0) {
        dst[idx] = px;
      }
    }
  }
}
