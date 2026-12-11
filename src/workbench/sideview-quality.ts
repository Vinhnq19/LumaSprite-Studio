import { encodePng } from '../node/studio/png.ts';
import { over } from '../studio/pixel/model.ts';
import { Img } from '../studio/raster.ts';
import { opaqueBoundingBox } from './inspection.ts';
import { srgbToOklab, WARRIOR_KNIGHT_PALETTE } from './palette-snapper.ts';
import { WARRIOR_PALETTE_SPEC, type SideviewPaletteRoles } from './sideview-palettes.ts';
import type { ScreenPoint } from './sculta-rasterizer.ts';

export const WARRIOR_CALIBRATED_TARGETS = {
  standingHeightRange: [31, 38],
  footBaselineY: 53,
  normalizedFootBaselineY: 42,
  groundedFootTolerancePx: 1,
  headToBodyHeightRange: [0.28, 0.42],
  uniqueColorsRange: [11, 20],
  maxOffPalettePixels: 0,
  maxSemiTransparentPixels: 0,
  border120022RatioRange: [0, 0.18],
  maxOrphan4ConnRatio: 0.13,
  minFaceSkinPixels: 4,
  minEyeDarkPixels: 2,
  maxSinglePixelHighlightNoise: 0,
  minValueHierarchyDelta: 0.15,
  minAttackPeakWidthRatio: 1.65,
  // Gate v3, calibrated on Warrior-V1.3 (small clusters per-frame max 0.177; doubles clip mean <= 0.011);
  // see test/fixtures/warrior-metrics.json.
  maxSmallClusterRatio: 0.19,
  maxMeanOutlineDoublesRatio: 0.015,
  // Gate v4 value structure, calibrated on Warrior-V1.3 clip means (dark 0.36-0.41, light 0.14-0.25,
  // torso+leg dark 0.47-0.52): the figure needs a dark anchor and scarce highlights.
  minMeanDarkShare: 0.30,
  maxMeanLightShare: 0.30,
  minMeanLowerDarkShare: 0.38,
  maxIdleCompactness: 5.5,
  minIdleFill: 0.60,
  maxRunCentroidTravelPx: 2,
  minRunSilhouetteIoU: 0.58,
  // Gate v5: the deterministic Knight pass reaches zero in both loops and facings.
  maxLoopFlickerRatio: 0,
} as const;

const targets = WARRIOR_CALIBRATED_TARGETS;
const VALUE_DARK = 0.35, VALUE_LIGHT = 0.70;
const normalizedWidth = 64;
const normalizedHeight = 44;

export function cropNormalizedSideview(img: Img, footY: number = targets.footBaselineY): Img {
  if (img.w === normalizedWidth && img.h === normalizedHeight && footY === targets.normalizedFootBaselineY) return img;
  const out = new Img(normalizedWidth, normalizedHeight);
  const offsetY = Math.round(footY) - targets.normalizedFootBaselineY;
  for (let y = 0; y < out.h; y++) {
    for (let x = 0; x < out.w; x++) out.set(x, y, img.get(x, y + offsetY));
  }
  return out;
}

export function normalizeSideviewReviewFrame(frame: Img): Img {
  const baseline = frame.h === normalizedHeight ? targets.normalizedFootBaselineY
    : Math.min(targets.footBaselineY, Math.max(0, frame.h - 2));
  return cropNormalizedSideview(frame, baseline);
}

const isOpaque = (color: number) => (color & 255) === 255;

export function measureSilhouetteShape(img: Img): { compactness: number; fill: number } {
  let area = 0, perimeter = 0;
  let left = img.w, top = img.h, right = -1, bottom = -1;
  for (const [i, pixel] of img.data.entries()) {
    if (!isOpaque(pixel)) continue;
    const x = i % img.w, y = Math.floor(i / img.w);
    area++;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    perimeter += Number(!isOpaque(img.get(x - 1, y))) + Number(!isOpaque(img.get(x + 1, y)))
      + Number(!isOpaque(img.get(x, y - 1))) + Number(!isOpaque(img.get(x, y + 1)));
  }
  return area ? {
    compactness: perimeter ** 2 / (4 * Math.PI * area),
    fill: area / ((right - left + 1) * (bottom - top + 1)),
  } : { compactness: 0, fill: 0 };
}

export function forEachSideviewColorFlip(
  frames: readonly Img[], loop: boolean, visit: (frame: number, x: number, y: number, color: number) => void,
): void {
  const count = frames.length;
  if (count < 2) return;
  for (let i = loop ? 0 : 1; i < (loop ? count : count - 1); i++) {
    const [prev, mid, next] = [frames[(i + count - 1) % count], frames[i], frames[(i + 1) % count]];
    for (const [p, color] of mid.data.entries()) {
      if (!isOpaque(color)) continue;
      const x = p % mid.w, y = Math.floor(p / mid.w);
      const before = prev.get(x, y);
      if (!isOpaque(before) || before === color || before !== next.get(x, y)) continue;
      let stable = true;
      for (let dy = -1; dy <= 1 && stable; dy++) {
        for (let dx = -1; dx <= 1 && stable; dx++) {
          const opaque = isOpaque(mid.get(x + dx, y + dy));
          stable = opaque === isOpaque(prev.get(x + dx, y + dy)) && opaque === isOpaque(next.get(x + dx, y + dy));
        }
      }
      if (stable) visit(i, x, y, before);
    }
  }
}

export function measureSideviewMotion(frames: readonly Img[], opts?: { loop?: boolean }): {
  centroidTravelPx: number; silhouetteIoU: number; flickerRatio: number;
} {
  const masks = frames.map(img => {
    let area = 0, x = 0, y = 0;
    for (const [i, pixel] of img.data.entries()) {
      if (!isOpaque(pixel)) continue;
      area++;
      x += i % img.w;
      y += Math.floor(i / img.w);
    }
    return { area, x: x / (area || 1), y: y / (area || 1) };
  });
  let travel = 0, travelSteps = 0, iou = 0, steps = 0, flips = 0;
  for (let i = 1; i < frames.length + Number(!!opts?.loop) && frames.length > 1; i++) {
    const j = i % frames.length;
    const a = frames[i - 1], b = frames[j];
    const start = masks[i - 1], end = masks[j];
    if (start.area && end.area) {
      travel += Math.hypot(end.x - start.x, end.y - start.y);
      travelSteps++;
    }
    let shared = 0;
    for (let y = 0; y < Math.min(a.h, b.h); y++) {
      for (let x = 0; x < Math.min(a.w, b.w); x++) {
        if (isOpaque(a.get(x, y)) && isOpaque(b.get(x, y))) shared++;
      }
    }
    const union = start.area + end.area - shared;
    iou += union ? shared / union : 1;
    steps++;
  }
  forEachSideviewColorFlip(frames, opts?.loop ?? false, () => flips++);
  const area = masks.reduce((sum, mask) => sum + mask.area, 0);
  return {
    centroidTravelPx: travel / (travelSteps || 1),
    silhouetteIoU: iou / (steps || 1),
    flickerRatio: area ? flips * frames.length / area : 0,
  };
}

export interface SideviewFrameMetrics {
  w: number;
  h: number;
  bbox: ReturnType<typeof opaqueBoundingBox>;
  footY: number;
  uniqueOpaqueColors: number;
  offPalettePixels: number;
  semiTransparentPixels: number;
  border120022Ratio: number;
  orphan4ConnRatio: number;
  headToBodyRatio: number;
  faceSkinPixels: number;
  eyeDarkPixels: number;
  singlePixelHighlightNoise: number;
  valueHierarchyDelta: number;
  /** L-shaped outline pixels (one horizontal + one vertical ink neighbor, jaggy "doubles") per silhouette border pixel. */
  outlineDoublesRatio: number;
  /** Opaque pixels in same-color 4-connected clusters of at most 2 pixels (color noise). */
  smallClusterRatio: number;
  /** Opaque pixels darker than OKLab L 0.35 (the value mass that anchors the figure). */
  darkShare: number;
  /** Opaque pixels lighter than OKLab L 0.70 (highlights should stay scarce). */
  lightShare: number;
  /** Dark share within the torso and leg thirds of the bbox. */
  lowerDarkShare: number;
  weaponThicknessMaxPx?: number;
}

// Normalized by silhouette border length, not ink count: sel-out art has little ink, so a per-ink ratio
// would swing on 2–3 corners while a full-outline reference stays flat.
function outlineDoublesRatio(img: Img, outline: number): number {
  let border = 0, doubles = 0;
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      if ((img.get(x, y) & 255) === 255 &&
          [img.get(x - 1, y), img.get(x + 1, y), img.get(x, y - 1), img.get(x, y + 1)].some(p => !(p & 255))) border++;
      if (img.get(x, y) !== outline) continue;
      const dx = img.get(x - 1, y) === outline ? -1 : img.get(x + 1, y) === outline ? 1 : 0;
      const dy = img.get(x, y - 1) === outline ? -1 : img.get(x, y + 1) === outline ? 1 : 0;
      const horizontal = +(img.get(x - 1, y) === outline) + +(img.get(x + 1, y) === outline);
      const vertical = +(img.get(x, y - 1) === outline) + +(img.get(x, y + 1) === outline);
      if (horizontal === 1 && vertical === 1 && img.get(x + dx, y + dy) !== outline) doubles++;
    }
  }
  return border ? doubles / border : 0;
}

function smallClusterRatio(img: Img): number {
  const seen = new Uint8Array(img.w * img.h);
  let opaque = 0, small = 0;
  for (let start = 0; start < seen.length; start++) {
    const color = img.data[start];
    if (seen[start] || (color & 255) !== 255) continue;
    const stack = [start];
    let size = 0;
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      size++;
      const x = i % img.w;
      for (const j of [x > 0 ? i - 1 : -1, x + 1 < img.w ? i + 1 : -1, i - img.w, i + img.w]) {
        if (j < 0 || j >= seen.length || seen[j] || img.data[j] !== color) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    opaque += size;
    if (size <= 2) small += size;
  }
  return opaque ? small / opaque : 0;
}

function extremeMedian(values: number[], fraction: number, brightest = false): number {
  if (!values.length) return 0;
  values.sort((a, b) => brightest ? b - a : a - b);
  const count = Math.ceil(values.length * fraction);
  return (values[Math.floor((count - 1) / 2)] + values[Math.floor(count / 2)]) / 2;
}

export function measureSideviewFrame(
  img: Img, palette: readonly number[] = WARRIOR_KNIGHT_PALETTE, opts?: { footY?: number; isGrounded?: boolean; roles?: SideviewPaletteRoles },
): SideviewFrameMetrics {
  const { w, h } = img;
  const bbox = opaqueBoundingBox(img);
  const footY = bbox ? bbox.y + bbox.h - 1 : -1;
  const metrics: SideviewFrameMetrics = {
    w, h, bbox, footY, uniqueOpaqueColors: 0, offPalettePixels: 0, semiTransparentPixels: 0,
    border120022Ratio: 0, orphan4ConnRatio: 0, headToBodyRatio: 0, faceSkinPixels: 0, eyeDarkPixels: 0,
    singlePixelHighlightNoise: 0, valueHierarchyDelta: 0, outlineDoublesRatio: 0, smallClusterRatio: 0,
    darkShare: 0, lightShare: 0, lowerDarkShare: 0,
  };
  if (!bbox) return metrics;

  const baseline = h === normalizedHeight ? targets.normalizedFootBaselineY : targets.footBaselineY;
  const anchorFootY = opts?.footY ?? (opts?.isGrounded === true ? baseline : footY);
  const roles = opts?.roles ?? WARRIOR_PALETTE_SPEC.roles;
  const { whiteHighlight, lightHighlight, smearOuter, smearMid, smearInner } = roles;
  const allowed = new Set(palette);
  const colors = new Set<number>();
  const upper: number[] = [], lower: number[] = [];
  let opaque = 0, orphan = 0, border = 0, borderInk = 0, dark = 0, light = 0, lowerThirds = 0, lowerDark = 0;
  let headSpan = 0, eyesThroughRow = 0;

  // The lower-body footprint excludes detached sword effects at torso height.
  let bodyLeft = w, bodyRight = -1;
  for (let y = bbox.y + Math.floor(bbox.h * 0.8); y <= footY; y++) {
    for (let x = bbox.x; x < bbox.x + bbox.w; x++) {
      const p = img.get(x, y);
      if ((p & 255) !== 255 || p === smearOuter || p === smearMid || p === smearInner) continue;
      bodyLeft = Math.min(bodyLeft, x);
      bodyRight = Math.max(bodyRight, x);
    }
  }

  for (let y = bbox.y; y <= footY; y++) {
    const row = y - bbox.y;
    let eyesInRow = 0;
    for (let x = bbox.x; x < bbox.x + bbox.w; x++) {
      const p = img.get(x, y);
      const alpha = p & 255;
      if (!alpha) continue;
      if (alpha !== 255) {
        metrics.semiTransparentPixels++;
        continue;
      }
      opaque++;
      colors.add(p);
      if (!allowed.has(p)) metrics.offPalettePixels++;
      const neighbors = [img.get(x - 1, y), img.get(x + 1, y), img.get(x, y - 1), img.get(x, y + 1)];
      if (!neighbors.includes(p)) orphan++;
      if (neighbors.some(color => !(color & 255))) {
        border++;
        if (p === roles.outline) borderInk++;
      }
      const lightness = srgbToOklab(p)[0];
      if (lightness < VALUE_DARK) dark++;
      if (lightness > VALUE_LIGHT) light++;
      if (row >= bbox.h / 3) {
        lowerThirds++;
        if (lightness < VALUE_DARK) lowerDark++;
      }
      if (row < bbox.h * 0.48) {
        upper.push(lightness);
        if (roles.helm.includes(p)) headSpan = row + 1;
        if (roles.face.includes(p)) metrics.faceSkinPixels++;
        if (roles.eyes.includes(p)) eyesInRow++;
      } else if (row >= bbox.h * 0.65) {
        lower.push(lightness);
      }
      if (p === whiteHighlight && y >= anchorFootY - 22 && y <= anchorFootY - 12
          && (bodyRight < bodyLeft || (x >= bodyLeft - 2 && x <= bodyRight + 2))) {
        const highlightNeighbors = [...neighbors, img.get(x - 1, y - 1), img.get(x + 1, y - 1),
          img.get(x - 1, y + 1), img.get(x + 1, y + 1)];
        if (!highlightNeighbors.some(color => color === whiteHighlight || color === lightHighlight)) {
          metrics.singlePixelHighlightNoise++;
        }
      }
      if ((x < bodyLeft - 2 || x > bodyRight + 2) && bodyRight >= bodyLeft && roles.steel.includes(p)) {
        // Scan away from the body so horizontal runs stop at its boundary.
        const dx = x < bodyLeft - 2 ? -1 : 1;
        let horizontal = 1, vertical = 1;
        if (!roles.steel.includes(img.get(x - dx, y)) || x - dx === bodyLeft - 2 || x - dx === bodyRight + 2) {
          while (roles.steel.includes(img.get(x + horizontal * dx, y))) horizontal++;
        }
        if (!roles.steel.includes(img.get(x, y - 1))) {
          while (roles.steel.includes(img.get(x, y + vertical))) vertical++;
        }
        metrics.weaponThicknessMaxPx = Math.max(metrics.weaponThicknessMaxPx ?? 0, horizontal, vertical);
      }
    }
    eyesThroughRow += eyesInRow;
    if (headSpan === row + 1) metrics.eyeDarkPixels = eyesThroughRow;
  }

  metrics.uniqueOpaqueColors = colors.size;
  metrics.border120022Ratio = border ? borderInk / border : 0;
  metrics.orphan4ConnRatio = opaque ? orphan / opaque : 0;
  metrics.headToBodyRatio = headSpan / bbox.h;
  metrics.outlineDoublesRatio = outlineDoublesRatio(img, roles.outline);
  metrics.smallClusterRatio = smallClusterRatio(img);
  metrics.darkShare = opaque ? dark / opaque : 0;
  metrics.lightShare = opaque ? light / opaque : 0;
  metrics.lowerDarkShare = lowerThirds ? lowerDark / lowerThirds : 0;
  if (upper.length && lower.length) metrics.valueHierarchyDelta = extremeMedian(upper, 0.2, true) - extremeMedian(lower, 0.3);
  return metrics;
}

export interface SideviewClipEvaluation {
  passed: boolean;
  failures: string[];
  summary: {
    frameCount: number;
    maxWidth: number;
    minHeight: number;
    maxHeight: number;
    maxOffPalettePixels: number;
    maxSemiTransparentPixels: number;
    maxSinglePixelHighlightNoise: number;
    minValueHierarchyDelta: number;
    maxOrphan4ConnRatio: number;
    maxSmallClusterRatio: number;
    meanOutlineDoublesRatio: number;
    meanDarkShare: number;
    meanLightShare: number;
    meanLowerDarkShare: number;
    meanCompactness: number;
    meanFill: number;
    centroidTravelPx: number;
    silhouetteIoU: number;
    flickerRatio: number;
    attackPeakWidthRatio?: number;
  };
}

function pixelDelta(a: Img, b: Img): number {
  let changed = 0;
  for (let y = 0; y < a.h; y++) {
    for (let x = 0; x < a.w; x++) {
      const before = a.get(x, y), after = b.get(x, y);
      if (before !== after && ((before | after) & 255)) changed++;
    }
  }
  for (let y = 0; y < b.h; y++) {
    for (let x = y < a.h ? a.w : 0; x < b.w; x++) {
      if (b.get(x, y) & 255) changed++;
    }
  }
  return changed;
}

export function evaluateSideviewClip(
  frames: readonly Img[], action: string, palette?: readonly number[],
  opts?: { footY?: number; idleWidth?: number; roles?: SideviewPaletteRoles; motionGate?: boolean },
): SideviewClipEvaluation {
  const kind = action.toLowerCase();
  const measured = frames.map(img => measureSideviewFrame(img, palette, {
    roles: opts?.roles,
    footY: opts?.footY ?? (img.h === normalizedHeight ? targets.normalizedFootBaselineY : targets.footBaselineY),
  }));
  const failures: string[] = [];
  const normalized = frames.map(img => opts?.footY === undefined
    ? normalizeSideviewReviewFrame(img) : cropNormalizedSideview(img, opts.footY));
  const summary: SideviewClipEvaluation['summary'] = {
    frameCount: frames.length, maxWidth: 0, minHeight: 0, maxHeight: 0, maxOffPalettePixels: 0,
    maxSemiTransparentPixels: 0, maxSinglePixelHighlightNoise: 0, minValueHierarchyDelta: 0, maxOrphan4ConnRatio: 0,
    maxSmallClusterRatio: 0, meanOutlineDoublesRatio: 0, meanDarkShare: 0, meanLightShare: 0, meanLowerDarkShare: 0,
    meanCompactness: 0, meanFill: 0,
    ...measureSideviewMotion(normalized, { loop: kind === 'idle' || kind === 'run' }),
  };
  const idleWidth = opts?.idleWidth ?? measured[0]?.bbox?.w ?? 0;
  const deltas: number[] = [];
  let grounded = 0;
  for (const [i, m] of measured.entries()) {
    const height = m.bbox?.h ?? 0;
    const width = m.bbox?.w ?? 0;
    const baseline = opts?.footY ?? (m.h === normalizedHeight ? targets.normalizedFootBaselineY : targets.footBaselineY);
    const planted = m.bbox !== null && Math.abs(m.footY - baseline) <= targets.groundedFootTolerancePx;
    if (planted) grounded++;
    summary.maxWidth = Math.max(summary.maxWidth, width);
    summary.minHeight = i === 0 ? height : Math.min(summary.minHeight, height);
    summary.maxHeight = Math.max(summary.maxHeight, height);
    summary.maxOffPalettePixels = Math.max(summary.maxOffPalettePixels, m.offPalettePixels);
    summary.maxSemiTransparentPixels = Math.max(summary.maxSemiTransparentPixels, m.semiTransparentPixels);
    summary.maxSinglePixelHighlightNoise = Math.max(summary.maxSinglePixelHighlightNoise, m.singlePixelHighlightNoise);
    summary.minValueHierarchyDelta = i === 0 ? m.valueHierarchyDelta : Math.min(summary.minValueHierarchyDelta, m.valueHierarchyDelta);
    summary.maxOrphan4ConnRatio = Math.max(summary.maxOrphan4ConnRatio, m.orphan4ConnRatio);
    summary.maxSmallClusterRatio = Math.max(summary.maxSmallClusterRatio, m.smallClusterRatio);
    summary.meanOutlineDoublesRatio += m.outlineDoublesRatio / measured.length;
    summary.meanDarkShare += m.darkShare / measured.length;
    summary.meanLightShare += m.lightShare / measured.length;
    summary.meanLowerDarkShare += m.lowerDarkShare / measured.length;
    const shape = measureSilhouetteShape(normalized[i]);
    summary.meanCompactness += shape.compactness / measured.length;
    summary.meanFill += shape.fill / measured.length;

    const fail = (reason: string) => failures.push(`${kind} frame ${i + 1}: ${reason}`);
    if (!m.bbox) fail('empty frame');
    if (m.offPalettePixels > targets.maxOffPalettePixels) fail('off-palette pixels');
    if (m.semiTransparentPixels > targets.maxSemiTransparentPixels) fail('semi-transparent pixels');
    if (m.singlePixelHighlightNoise > targets.maxSinglePixelHighlightNoise) fail('isolated white torso highlights');
    if (m.valueHierarchyDelta < targets.minValueHierarchyDelta) fail('weak value hierarchy');
    if (m.orphan4ConnRatio > targets.maxOrphan4ConnRatio) fail('too many 4-connected color orphans');
    if (m.smallClusterRatio > targets.maxSmallClusterRatio) fail(`noisy color clusters (${m.smallClusterRatio.toFixed(3)})`);
    if ((kind === 'idle' || (kind === 'attack' && width <= idleWidth)) && !planted) fail('foot is outside the ground tolerance');
    if (kind === 'idle' || kind === 'run') {
      if (m.faceSkinPixels < targets.minFaceSkinPixels) fail('too few face skin pixels');
      if (m.eyeDarkPixels < targets.minEyeDarkPixels) fail('too few dark eye pixels');
    }
    if (kind === 'idle') {
      if (height < targets.standingHeightRange[0] || height > targets.standingHeightRange[1]) fail('standing height is outside the target range');
      if (m.headToBodyRatio < targets.headToBodyHeightRange[0] || m.headToBodyRatio > targets.headToBodyHeightRange[1]) {
        fail('head-to-body ratio is outside the target range');
      }
      if (m.border120022Ratio > targets.border120022RatioRange[1]) fail(opts?.roles && opts.roles.outline !== WARRIOR_PALETTE_SPEC.outline ? 'too much outline on the border' : 'too much #120022 on the border');
    }
    if (i > 0) {
      const delta = pixelDelta(frames[i - 1], frames[i]);
      deltas.push(delta);
      if (kind === 'idle' && (delta < 20 || delta > 320)) fail(`idle pixel delta ${delta} is outside [20, 320]`);
      if (kind === 'run' && delta <= 100) fail(`run pixel delta ${delta} must exceed 100`);
    }
  }

  if (!frames.length) failures.push('Clip has no frames');
  if (frames.length && summary.meanDarkShare < targets.minMeanDarkShare) {
    failures.push(`${kind}: too little dark value mass (mean ${summary.meanDarkShare.toFixed(3)})`);
  }
  if (summary.meanLightShare > targets.maxMeanLightShare) {
    failures.push(`${kind}: too many highlights (mean ${summary.meanLightShare.toFixed(3)})`);
  }
  if (frames.length && summary.meanLowerDarkShare < targets.minMeanLowerDarkShare) {
    failures.push(`${kind}: torso and legs lack a dark anchor (mean ${summary.meanLowerDarkShare.toFixed(3)})`);
  }
  if (summary.meanOutlineDoublesRatio > targets.maxMeanOutlineDoublesRatio) {
    failures.push(`${kind}: jaggy outline doubles (mean ${summary.meanOutlineDoublesRatio.toFixed(3)})`);
  }
  if (kind === 'idle' && frames.length === 1) failures.push('Idle needs consecutive frames to measure motion');
  if (kind === 'run' && grounded < 2) failures.push('Run needs at least two grounded frames');
  if (opts?.motionGate) {
    const fail = (metric: string, value: number) => failures.push(`v5 motion ${kind}: ${metric} (${value.toFixed(3)})`);
    if (kind === 'idle' && summary.meanCompactness > targets.maxIdleCompactness) fail('compactness too high', summary.meanCompactness);
    if (kind === 'idle' && summary.meanFill < targets.minIdleFill) fail('bbox fill too low', summary.meanFill);
    if (kind === 'run' && summary.centroidTravelPx > targets.maxRunCentroidTravelPx) fail('centroid travel too high', summary.centroidTravelPx);
    if (kind === 'run' && summary.silhouetteIoU < targets.minRunSilhouetteIoU) fail('silhouette IoU too low', summary.silhouetteIoU);
    if ((kind === 'idle' || kind === 'run') && summary.flickerRatio > targets.maxLoopFlickerRatio) fail('interior flicker', summary.flickerRatio);
  }
  if (kind === 'attack') {
    const ratio = idleWidth > 0 ? summary.maxWidth / idleWidth : 0;
    summary.attackPeakWidthRatio = ratio;
    if (ratio < targets.minAttackPeakWidthRatio) failures.push('Attack peak width is below 1.65 times idle width');
    const peak = measured.findIndex(m => m.bbox?.w === summary.maxWidth);
    if (!measured.slice(0, Math.max(0, peak)).some(m => (m.bbox?.w ?? 0) * targets.minAttackPeakWidthRatio <= summary.maxWidth)
        || (deltas[peak - 1] ?? 0) <= 100 || deltas.filter(delta => delta > 100).length < 2) {
      failures.push('Attack needs distinct motion phases from windup to impact');
    }
  }
  return { passed: failures.length === 0, failures, summary };
}

export function renderBlindABSheet(
  framesA: readonly Img[], framesB: readonly Img[], opts?: { seed?: number; bg?: number },
): { png: Buffer; mapping: { A: 'left' | 'right'; B: 'left' | 'right' } } {
  const swapped = ((opts?.seed ?? 0) & 1) === 1;
  const mapping = { A: swapped ? 'right' : 'left', B: swapped ? 'left' : 'right' } as const;
  const [left, right] = swapped ? [framesB, framesA] : [framesA, framesB];
  return { png: encodePng(renderSideBySideSheet(left, right, opts)), mapping };
}

export function renderSideBySideSheet(left: readonly Img[], right: readonly Img[], opts?: { bg?: number }): Img {
  const sharedCount = Math.min(left.length, right.length);
  const count = Math.min(4, sharedCount);
  const gap = 8, firstRow = 21;
  const slot = normalizedWidth * 4;
  const section = Math.max(1, count) * slot;
  const bg = opts?.bg ?? 0x2b2b3bff;
  const sheet = new Img(2 * section + 3 * gap, firstRow + 9 * normalizedHeight + 3 * gap);
  sheet.data.fill(bg);
  const labels = [['010', '101', '111', '101', '101'], ['110', '101', '110', '101', '110']];
  for (const [side, frames] of [left, right].entries()) {
    const sectionX = gap + side * (section + gap);
    for (const [y, row] of labels[side].entries()) {
      for (let x = 0; x < row.length; x++) {
        if (row[x] === '1') sheet.set(sectionX + Math.floor((section - 3) / 2) + x, gap + y, 0xffffffff);
      }
    }
    for (let i = 0; i < count; i++) {
      const index = count === 1 ? 0 : Math.round(i * (sharedCount - 1) / (count - 1));
      const img = normalizeSideviewReviewFrame(frames[index]);
      let top = firstRow;
      for (const [row, scale] of [1, 4, 4].entries()) {
        const startX = sectionX + i * slot + (slot - img.w * scale) / 2;
        for (let y = 0; y < img.h; y++) {
          for (let x = 0; x < img.w; x++) {
            const p = img.get(x, y);
            if (!(p & 255)) continue;
            const color = row === 2 ? 0xffffffff : over(bg, p);
            for (let dy = 0; dy < scale; dy++) {
              const start = (top + y * scale + dy) * sheet.w + startX + x * scale;
              sheet.data.fill(color, start, start + scale);
            }
          }
        }
        top += img.h * scale + gap;
      }
    }
  }
  return sheet;
}

export function measureRecenteredHeadVariants(
  frames: readonly Img[], headCenters: readonly (ScreenPoint | undefined)[], radiusPx = 11,
): number {
  const variants = new Set<string>();
  const radius = Math.max(0, Math.floor(radiusPx));
  for (const [i, frame] of frames.entries()) {
    const center = headCenters[i];
    if (!center) continue;
    const x = Math.round(center[0]), y = Math.round(center[1]);
    const crop: number[] = [];
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) crop.push(frame.get(x + dx, y + dy));
    }
    variants.add(crop.join(','));
  }
  return variants.size;
}

export function measureSmearTipGapPx(img: Img, tip: ScreenPoint, smearColors: readonly number[]): number | null {
  const x = Math.round(tip[0]), y = Math.round(tip[1]);
  const colors = new Set(smearColors);
  let best = Infinity;
  for (const [i, pixel] of img.data.entries()) {
    if (!colors.has(pixel)) continue;
    best = Math.min(best, Math.max(Math.abs(i % img.w - x), Math.abs(Math.floor(i / img.w) - y)));
    if (best === 0) return 0;
  }
  return Number.isFinite(best) ? best : null;
}

type PoseTrack = { chestCenter: ScreenPoint; weaponTrack: { hilt: ScreenPoint; tip: ScreenPoint } };

export function compareClipPoseTracks(
  a: readonly PoseTrack[], b: readonly PoseTrack[],
): { meanWeaponAngleDeltaDeg: number; meanTipDeltaPx: number } {
  const count = Math.min(a.length, b.length);
  const angle = ({ weaponTrack: { tip, hilt } }: PoseTrack) => Math.atan2(tip[1] - hilt[1], tip[0] - hilt[0]);
  let angles = 0, tips = 0;
  for (let i = 0; i < count; i++) {
    const delta = angle(a[i]) - angle(b[i]);
    angles += Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta)));
    const { chestCenter: ca, weaponTrack: { tip: ta } } = a[i];
    const { chestCenter: cb, weaponTrack: { tip: tb } } = b[i];
    tips += Math.hypot((ta[0] - ca[0]) - (tb[0] - cb[0]), (ta[1] - ca[1]) - (tb[1] - cb[1]));
  }
  return { meanWeaponAngleDeltaDeg: angles * 180 / Math.PI / (count || 1), meanTipDeltaPx: tips / (count || 1) };
}

export function renderFilmstripComparisonSheet(
  framesOurs: readonly Img[], framesRef?: readonly Img[], opts?: { bg?: number; scale?: number; footBaseline?: number },
): Img {
  const blocks = framesRef ? [framesRef, framesOurs] : [framesOurs];
  const frames = blocks.flat();
  const scale = Math.max(1, Math.round(opts?.scale ?? 6));
  const bg = opts?.bg ?? 0x2b2b3bff;
  const baseline = (img: Img) => Math.round(opts?.footBaseline ??
    (img.h === normalizedHeight ? targets.normalizedFootBaselineY : Math.min(img.h - 1, targets.footBaselineY)));
  const above = frames.reduce((max, img) => Math.max(max, baseline(img)), 0);
  const below = frames.reduce((max, img) => Math.max(max, img.h - baseline(img)), 1);
  const slot = frames.reduce((max, img) => Math.max(max, img.w), 1) * scale;
  const rowHeight = above + below;
  const blockHeight = rowHeight * (1 + 2 * scale);
  const sheet = new Img(Math.max(1, ...blocks.map(block => block.length)) * slot,
    blockHeight * blocks.length + 12 * (blocks.length - 1));
  sheet.data.fill(bg);

  for (const [blockIndex, block] of blocks.entries()) {
    for (const [col, img] of block.entries()) {
      let top = blockIndex * (blockHeight + 12);
      for (const [row, zoom] of [1, scale, scale].entries()) {
        const left = col * slot + Math.floor((slot - img.w * zoom) / 2);
        const startY = top + (above - baseline(img)) * zoom;
        for (const [i, p] of img.data.entries()) {
          if (!(p & 255)) continue;
          const x = left + (i % img.w) * zoom;
          const y = startY + Math.floor(i / img.w) * zoom;
          const color = row === 2 ? 0xffffffff : over(bg, p);
          for (let dy = 0; dy < zoom; dy++) {
            const start = (y + dy) * sheet.w + x;
            sheet.data.fill(color, start, start + zoom);
          }
        }
        top += rowHeight * zoom;
      }
    }
  }
  return sheet;
}
