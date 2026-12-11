import type { ScreenPoint } from './sculta-rasterizer.ts';

export interface TaperedSmearSpec {
  sweepExtendPx: number;
  peakWidthPx: number;
  sweepDeg?: number;
  backSwingRatio?: number;
  squashX?: number;
  squashY?: number;
  cornerSharpness?: number;
  profile?: 'arc' | 'cleave' | 'thrust';
  tailBreakup?: boolean;
  sparks?: boolean;
  tone?: 'slash' | 'dash';
  reverseSweep?: boolean;
  brokenArc?: boolean;
}

function quad(a: ScreenPoint, b: ScreenPoint, c: ScreenPoint, t: number): ScreenPoint {
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]];
}

export function drawTaperedWeaponSmear(
  buf: Uint32Array, width: number, height: number, spec: TaperedSmearSpec,
  { prev2, prev1, current, hilt, pivot: pivotPoint }: {
    prev2: ScreenPoint; prev1: ScreenPoint; current: ScreenPoint; hilt: ScreenPoint; pivot?: ScreenPoint;
  },
  colors: { outer: number; mid: number; inner: number }, facing: 1 | -1,
): void {
  const write = (x: number, y: number, color: number) => {
    if (x >= 0 && x < width && y >= 0 && y < height) buf[y * width + x] = color | 255;
  };
  const center: ScreenPoint = pivotPoint
    ? [pivotPoint[0] * 0.65 + hilt[0] * 0.35, pivotPoint[1] * 0.55 + hilt[1] * 0.45]
    : hilt;
  const pivot = (p: ScreenPoint) => Math.atan2(p[1] - hilt[1], p[0] - hilt[0]);
  const aCurHilt = pivot(current), aPrev1 = pivot(prev1), aPrev2 = pivot(prev2);
  const seg1 = Math.atan2(Math.sin(aCurHilt - aPrev1), Math.cos(aCurHilt - aPrev1));
  const seg2 = Math.atan2(Math.sin(aPrev1 - aPrev2), Math.cos(aPrev1 - aPrev2));
  const back = Math.max(0.25, Math.min(1, spec.backSwingRatio ?? 0.78));
  const swingRad = spec.sweepDeg !== undefined
    ? (spec.sweepDeg * Math.PI / 180) * facing
    : (Math.abs(seg1) >= 0.35 ? seg1 : Math.abs(seg2) > 0.05 ? seg2 : -facing * 1.9) * back * (spec.reverseSweep ? -1 : 1);
  const curR = Math.hypot(current[0] - hilt[0], current[1] - hilt[1]);
  const prevR = Math.hypot(prev1[0] - hilt[0], prev1[1] - hilt[1]);
  const baseRadius = Math.max(curR, prevR, (spec.tone === 'dash' ? 12 : 17.5) * (height / 64));
  const scale = height / 64;
  const clampX = (x: number) => Math.max(2 * scale, Math.min(width - 3 * scale, x));
  const [hx, hy] = current;
  const peakWidth = Math.max(0, spec.peakWidthPx);
  write(Math.round(hx), Math.round(hy), colors.outer);
  if (!curR || !peakWidth || (spec.profile !== 'thrust' && Math.abs(swingRad) < 0.05)) return;

  const squashX = spec.squashX ?? 1.08;
  const squashY = spec.squashY ?? 0.68;
  const sharp = spec.cornerSharpness ?? 1;
  const shape = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), sharp);
  const aCur = Math.atan2((hy - center[1]) / squashY, (hx - center[0]) / squashX);
  const extend = Math.max(0, spec.sweepExtendPx);
  const endPos: ScreenPoint = [
    center[0] + shape(Math.cos(aCur)) * baseRadius * squashX,
    center[1] + shape(Math.sin(aCur)) * baseRadius * squashY,
  ];
  const errX = hx - endPos[0], errY = hy - endPos[1];
  const steps = Math.max(28, Math.ceil(3 * (baseRadius * Math.abs(swingRad) * squashX + extend + peakWidth)));
  const outer: ScreenPoint[] = [];
  const inner: ScreenPoint[] = [];
  const leadCut = spec.tone === 'dash' ? 0 : Math.min(peakWidth * 0.95, Math.max(3, curR * 0.65));
  const bladeDir: ScreenPoint = curR > 0 ? [(hx - hilt[0]) / curR, (hy - hilt[1]) / curR] : [Math.cos(aCur), Math.sin(aCur)];

  if (spec.profile === 'cleave') {
    const rCleave = Math.max(curR, 20.5 * scale);
    const spanX = rCleave * squashX, spanY = rCleave * squashY;
    const tail: ScreenPoint = [clampX(center[0] - facing * spanX * 0.86), Math.max(13 * scale, center[1] - spanY * 0.82)];
    const corner: ScreenPoint = [clampX(center[0] + facing * spanX * 1.18), Math.max(12.5 * scale, center[1] - spanY * 1.55)];
    const mid1: ScreenPoint = [(tail[0] + corner[0]) * 0.5, Math.max(11.5 * scale, (tail[1] + corner[1]) * 0.5 - 2.6 * scale)];
    const mid2: ScreenPoint = [clampX((corner[0] + hx) * 0.5 + facing * 1.8 * scale), (corner[1] + hy) * 0.5];
    const innerHead: ScreenPoint = [clampX(hx - bladeDir[0] * leadCut), Math.max(1, hy - bladeDir[1] * leadCut)];
    const follow = peakWidth <= 6 * scale;
    const innerCorner: ScreenPoint = follow
      ? [clampX(corner[0] - facing * 1.6 * scale), corner[1] + 1.4 * scale]
      : [clampX(corner[0] - facing * (peakWidth * 0.85)), corner[1] + peakWidth * 0.28];
    const inMid1: ScreenPoint = [
      (tail[0] + innerCorner[0]) * 0.5,
      (tail[1] + innerCorner[1]) * 0.5 - (follow ? 1.8 : 2.2) * scale,
    ];
    const inMid2: ScreenPoint = [clampX((innerCorner[0] + innerHead[0]) * 0.5 + facing * 1.0 * scale), (innerCorner[1] + innerHead[1]) * 0.5];
    const followEndCtrl: ScreenPoint = [clampX((innerCorner[0] + hx) * 0.5 + facing * 0.4 * scale), (innerCorner[1] + hy) * 0.5];
    const followEndPt: ScreenPoint = [clampX(hx - facing * 1.6 * scale), Math.max(1, hy - 1.2 * scale)];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const outPt = t <= 0.5 ? quad(tail, mid1, corner, t / 0.5) : quad(corner, mid2, [hx, hy], (t - 0.5) / 0.5);
      outer.push([outPt[0], Math.max(1, outPt[1])]);
      if (spec.brokenArc) continue;
      if (t <= 0.5) {
        const inPt = quad(tail, inMid1, innerCorner, t / 0.5);
        inner.push([inPt[0], Math.max(1, inPt[1])]);
      } else if (!follow) {
        const inPt = quad(innerCorner, inMid2, innerHead, (t - 0.5) / 0.5);
        inner.push([inPt[0], Math.max(1, inPt[1])]);
      } else {
        const u = (t - 0.5) / 0.5;
        const thinPt = quad(innerCorner, followEndCtrl, followEndPt, u);
        const mix = u <= 0.65 ? 0 : (u - 0.65) / 0.35;
        inner.push([thinPt[0] * (1 - mix) + innerHead[0] * mix, Math.max(1, thinPt[1] * (1 - mix) + innerHead[1] * mix)]);
      }
    }
  } else if (spec.profile === 'thrust') {
    const leadTipX = clampX(hx + bladeDir[0] * 5 * scale);
    const leadTipY = Math.max(1, hy + bladeDir[1] * 5 * scale);
    const len = curR + extend + 5 * scale;
    const nx = -bladeDir[1], ny = bladeDir[0];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const cx = clampX(leadTipX - bladeDir[0] * len * (1 - t));
      const cy = Math.max(1, leadTipY - bladeDir[1] * len * (1 - t));
      const hw = (t < 0.72 ? Math.pow(t / 0.72, 1.3) : Math.pow((1 - t) / 0.28, 0.85)) * (peakWidth * 0.55);
      outer.push([clampX(cx + nx * hw), Math.max(1, cy + ny * hw)]);
      inner.push([clampX(cx - nx * hw), Math.max(1, cy - ny * hw)]);
    }
  } else {
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      // Skew angular speed and flare corner toward t ~ 0.62 so entry tail whips fast into the strike corner.
      const tArc = t * 0.55 + t * t * 0.45;
      const theta = aCur + swingRad * (1 - tArc);
      const cos = shape(Math.cos(theta)), sin = shape(Math.sin(theta));
      const asymSwell = extend * Math.sin(Math.PI * Math.pow(t, 1.35));
      const blend = Math.pow(t, 1.35);
      const ox = center[0] + cos * (baseRadius + asymSwell) * squashX + errX * blend;
      const oy = Math.max(1, center[1] + sin * (baseRadius + asymSwell) * squashY + errY * blend);
      outer.push([ox, oy]);
    }
    for (let i = 0; !spec.brokenArc && i <= steps; i++) {
      const t = i / steps;
      const [ox, oy] = outer[i];
      if (spec.tone === 'dash') {
        const ixDelta = ox - center[0], iyDelta = oy - center[1];
        const dCenter = Math.hypot(ixDelta, iyDelta) || 1;
        const w = peakWidth * Math.sin(Math.PI * Math.pow(t, 0.85));
        inner.push([ox - ixDelta / dCenter * w, oy - iyDelta / dCenter * w]);
      } else {
        // Lean overhead entry tail (t < 0.50) surging rapidly into the front cutting wedge over t = 0.50..0.90.
        const wTail = peakWidth * 0.22 * Math.pow(t / 0.50, 1.4);
        const wWedge = peakWidth * (0.22 + 0.78 * Math.sin((t - 0.50) / 0.40 * (Math.PI * 0.5)));
        const endMix = t > 0.90 ? (t - 0.90) / 0.10 : 0;
        const w = t < 0.50 ? wTail : (t <= 0.90 ? wWedge : peakWidth * (1 - endMix) + leadCut * endMix);
        const inX = t <= 0.85
          ? (ox - center[0]) / (Math.hypot(ox - center[0], oy - center[1]) || 1)
          : (ox - center[0]) / (Math.hypot(ox - center[0], oy - center[1]) || 1) * (1 - (t - 0.85) / 0.15) + bladeDir[0] * ((t - 0.85) / 0.15);
        const inY = t <= 0.85
          ? (oy - center[1]) / (Math.hypot(ox - center[0], oy - center[1]) || 1)
          : (oy - center[1]) / (Math.hypot(ox - center[0], oy - center[1]) || 1) * (1 - (t - 0.85) / 0.15) + bladeDir[1] * ((t - 0.85) / 0.15);
        const nLen = Math.hypot(inX, inY) || 1;
        inner.push([ox - inX / nLen * w, Math.max(1, oy - inY / nLen * w)]);
      }
    }
  }
  if (spec.brokenArc) {
    const radius = peakWidth / 2;
    const gap = (t: number) => (t > 0.14 && t < 0.22) || (t > 0.39 && t < 0.48);
    const stroke = outer.filter((_, i) => !gap(i / steps));
    const minX = Math.max(0, Math.floor(Math.min(...stroke.map(p => p[0])) - radius));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(...stroke.map(p => p[0])) + radius));
    const minY = Math.max(0, Math.floor(Math.min(...stroke.map(p => p[1])) - radius));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(...stroke.map(p => p[1])) + radius));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        let nearest = -1, distance = Infinity;
        for (const [j, [px, py]] of outer.entries()) {
          const d = (x - px) ** 2 + (y - py) ** 2;
          if (d < distance) {
            nearest = j;
            distance = d;
          }
        }
        const t = nearest / steps;
        const half = Math.max(0.72 * scale, radius * (0.65 + 0.35 * Math.sin(Math.PI * t)));
        if (gap(t) || distance > half ** 2) continue;
        const [px, py] = outer[nearest];
        const inward = (x - px) * (center[0] - px) + (y - py) * (center[1] - py);
        const color = t >= 0.58 && inward > 0 && distance > (half * 0.55) ** 2 ? colors.inner
          : t < 0.23 || (t >= 0.48 && t < 0.68) ? colors.outer : colors.mid;
        write(x, y, color);
      }
    }
    write(Math.round(hx), Math.round(hy), colors.outer);
    return;
  }

  const polygon = [...outer, ...inner.slice(1).reverse()];
  const minY = Math.max(0, Math.ceil(polygon.reduce((min, p) => Math.min(min, p[1]), Infinity)));
  const maxY = Math.min(height - 1, Math.floor(polygon.reduce((max, p) => Math.max(max, p[1]), -Infinity)));

  const cleaveGap = (t: number) => spec.profile === 'cleave' && spec.tailBreakup !== false &&
    ((t > 0.08 && t < 0.14) || (t > 0.24 && t < 0.30));

  for (let y = minY; y <= maxY; y++) {
    const crossings: number[] = [];
    for (let i = 0; i < polygon.length; i++) {
      const [ax, ay] = polygon[i], [bx, by] = polygon[(i + 1) % polygon.length];
      if ((ay > y) !== (by > y)) crossings.push(ax + (bx - ax) * (y - ay) / (by - ay));
    }
    crossings.sort((a, b) => a - b);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      for (let x = Math.max(0, Math.ceil(crossings[i])); x <= Math.min(width - 1, Math.floor(crossings[i + 1])); x++) {
        let outerDistance = Infinity, innerDistance = Infinity, t = 0;
        for (let j = 0; j <= steps; j++) {
          const d = (x - outer[j][0]) ** 2 + (y - outer[j][1]) ** 2;
          if (d < outerDistance) {
            outerDistance = d;
            t = j / steps;
          }
          innerDistance = Math.min(innerDistance, (x - inner[j][0]) ** 2 + (y - inner[j][1]) ** 2);
        }
        if (cleaveGap(t)) continue;
        if (spec.profile === 'thrust') {
          if (spec.tailBreakup !== false && t < 0.25 && ((x + y) % 3 === 0)) continue;
          const rim = Math.min(outerDistance, innerDistance);
          if (rim <= 1.2 ** 2 && t >= 0.35) write(x, y, colors.outer);
          else if (t >= 0.48 && rim > 1.8 ** 2) write(x, y, colors.outer);
          else if (t >= 0.30) write(x, y, colors.mid);
          else write(x, y, colors.inner);
        } else {
          const shadow = innerDistance < outerDistance * 0.28;
          const edgeLimit = spec.profile === 'cleave' ? (t > 0.50 ? 2.2 : 1.3) : (t > 0.52 ? 2.2 : 1.35);
          if (outerDistance <= edgeLimit ** 2) write(x, y, colors.outer);
          else if (!shadow) write(x, y, colors.mid);
          else if (spec.tailBreakup === false || t >= 0.36) write(x, y, colors.inner);
        }
      }
    }
  }
  const strokeStart = spec.profile === 'cleave'
    ? 0
    : spec.profile === 'thrust' ? Math.floor(steps * 0.40) : spec.tailBreakup !== false ? Math.floor(steps * 0.14) : 0;
  for (let j = strokeStart; j < steps; j++) {
    const t = j / steps;
    if (cleaveGap(t)) continue;
    const ax = Math.round(outer[j][0]), ay = Math.round(outer[j][1]);
    const bx = Math.round(outer[j + 1][0]), by = Math.round(outer[j + 1][1]);
    write(ax, ay, colors.outer);
    if (Math.abs(bx - ax) > 1 || Math.abs(by - ay) > 1) {
      write(Math.round((ax + bx) * 0.5), Math.round((ay + by) * 0.5), colors.outer);
    }
  }
  write(Math.round(hx), Math.round(hy), colors.outer);

  // Strip isolated 8-connected stray pixels (and <=2px fragments for cleave) so trails leave no orphan bright specks.
  const visited = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = y * width + x;
      if (!buf[start] || visited[start]) continue;
      const component: number[] = [start];
      visited[start] = 1;
      for (let head = 0; head < component.length; head++) {
        const cur = component[head];
        const cx = cur % width, cy = Math.floor(cur / width);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = cx + dx, ny = cy + dy;
            if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
            const ni = ny * width + nx;
            if (buf[ni] && !visited[ni]) {
              visited[ni] = 1;
              component.push(ni);
            }
          }
        }
      }
      const minKeep = spec.profile === 'cleave' ? 3 : 2;
      if (component.length < minKeep) {
        for (const p of component) buf[p] = 0;
      }
    }
  }
}
