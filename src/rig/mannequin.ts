import { Img } from '../studio/raster.ts';
import type { Point } from '../studio/pixel/tools.ts';
import { fillPolygon } from '../workbench/primitives.ts';
import { blitPartRotated } from './rotsprite.ts';
import { computeWalkFootTarget, solveTwoBoneIK, type Vec2 } from './ik.ts';

export type RigDirection = 'down' | 'up' | 'right' | 'left';
export type HandGripPose = 'idle' | 'grip-rod' | 'grip-angled' | 'carry' | 'cast' | 'guard';
export type RampColors = readonly [number, number, number, number];

export const MANNEQUIN_DIRECTIONS: readonly RigDirection[] = ['down', 'up', 'right', 'left'];
export const HAND_GRIP_POSES: readonly HandGripPose[] = [
  'idle',
  'grip-rod',
  'grip-angled',
  'carry',
  'cast',
  'guard',
];

export const MANNEQUIN_LAYERS = [
  'shadow',
  'cape-back',
  'far-arm',
  'far-leg',
  'torso',
  'near-leg',
  'head',
  'near-arm',
  'weapon-socket',
  'polish',
] as const;

export type MannequinLayerName = (typeof MANNEQUIN_LAYERS)[number];

export interface MannequinPaletteSpec {
  outline: number;
  outlineLit: number;
  crease: number;
  skin: RampColors;
  armor: RampColors;
  armorSpec: number;
  helmCrest: RampColors;
  cape: RampColors;
  boots: RampColors;
  gold: RampColors;
  sapphire: RampColors;
  smearOuter: number;
  smearInner: number;
  dust: number;
  shadowSolid: number;
}

/**
 * 20-color Knight/Warrior hue-shifted palette anchored directly on Warrior-V1.3 & Knight Pack.
 * Shadows shift cool plum/burgundy (#120022 / #320632 / #4d0f0a); steel highlights snap to crisp #fcfcfc.
 */
export const DEFAULT_MANNEQUIN_PALETTE: MannequinPaletteSpec = {
  outline: 0x120022ff,
  outlineLit: 0x320632ff,
  crease: 0x320632ff,
  skin: [0x7d311aff, 0xb05f28ff, 0xec8d2fff, 0xfcdca0ff],
  armor: [0x232836ff, 0x455163ff, 0x7e8e93ff, 0xc3cbdbff],
  armorSpec: 0xfcfcfcff,
  helmCrest: [0x4d0f0aff, 0x560b28ff, 0x8f2436ff, 0xf2bf57ff],
  cape: [0x320632ff, 0x4d0f0aff, 0x560b28ff, 0x8f2436ff],
  boots: [0x1b1428ff, 0x4d0f0aff, 0x7d311aff, 0xb05f28ff],
  gold: [0x7d311aff, 0xb05f28ff, 0xf2bf57ff, 0xfbffe2ff],
  sapphire: [0x1b1428ff, 0x2e5887ff, 0x78c6fdff, 0xfcfcfcff],
  smearOuter: 0xfcfcfcff,
  smearInner: 0x8b80b6ff,
  dust: 0xc3cbdbff,
  shadowSolid: 0x1b1428ff,
};

export interface HandGripDescriptor {
  id: HandGripPose;
  label: string;
  nearArmAngleDeg: number;
  farArmAngleDeg: number;
  weaponAngleDeg: number;
  socketOffsetSide: Vec2;
  socketOffsetFront: Vec2;
}

export const MANNEQUIN_RIG_SPEC = {
  version: 2,
  targetSize: 64,
  bodyHeightTargetPx: 42,
  headProportions: 3.3,
  pivotPx: { x: 32, y: 51 },
  groundY: 51,
  limbs: {
    thighLen: 5.8,
    shinLen: 5.8,
    upperArmLen: 5.5,
    forearmLen: 5.0,
    walkStridePx: 9,
    walkLiftPx: 3.5,
  },
  layers: [...MANNEQUIN_LAYERS],
  grips: {
    idle: {
      id: 'idle',
      label: 'Thả lỏng / Kiếm sẵn sàng',
      nearArmAngleDeg: 14,
      farArmAngleDeg: -10,
      weaponAngleDeg: 28,
      socketOffsetSide: { x: 3, y: 7 },
      socketOffsetFront: { x: 1, y: 8 },
    },
    'grip-rod': {
      id: 'grip-rod',
      label: 'Cầm giáo / Trượng thẳng',
      nearArmAngleDeg: -20,
      farArmAngleDeg: -6,
      weaponAngleDeg: -2,
      socketOffsetSide: { x: 5, y: 2 },
      socketOffsetFront: { x: 1, y: 2 },
    },
    'grip-angled': {
      id: 'grip-angled',
      label: 'Thủ kiếm hiệp sĩ 40°',
      nearArmAngleDeg: -28,
      farArmAngleDeg: 14,
      weaponAngleDeg: -42,
      socketOffsetSide: { x: 5, y: 3 },
      socketOffsetFront: { x: 2, y: 5 },
    },
    carry: {
      id: 'carry',
      label: 'Bưng hòm tiếp tế',
      nearArmAngleDeg: -60,
      farArmAngleDeg: -56,
      weaponAngleDeg: 0,
      socketOffsetSide: { x: 5, y: 5 },
      socketOffsetFront: { x: 0, y: 6 },
    },
    cast: {
      id: 'cast',
      label: 'Thi triển ấn phép',
      nearArmAngleDeg: -92,
      farArmAngleDeg: 18,
      weaponAngleDeg: -20,
      socketOffsetSide: { x: 4, y: 2 },
      socketOffsetFront: { x: -1, y: -3 },
    },
    guard: {
      id: 'guard',
      label: 'Khiên thủ giáp',
      nearArmAngleDeg: -52,
      farArmAngleDeg: -38,
      weaponAngleDeg: -64,
      socketOffsetSide: { x: 2, y: 2 },
      socketOffsetFront: { x: 2, y: 3 },
    },
  } satisfies Record<HandGripPose, HandGripDescriptor>,
} as const;

export interface CrescentSmearSpec {
  center: Vec2;
  startDeg: number;
  endDeg: number;
  outerRadius: number;
  thickness: number;
  steps?: number;
}

export interface MannequinRenderParams {
  dir: RigDirection;
  handGrip?: HandGripPose;
  bobY?: number;
  bodyOffsetX?: number;
  stridePhase?: number;
  stanceSpreadPx?: number;
  armSwingDeg?: number;
  weaponAngleDeg?: number;
  secondaryLagX?: number;
  secondaryLagY?: number;
  binaryShadow?: boolean;
  dustPuff?: boolean;
  smearPhase?: 'none' | 'peak' | 'follow';
  palette?: MannequinPaletteSpec;
}

export type LayeredMannequinBuffers = Record<MannequinLayerName, Uint32Array>;

export function rigGroundYForHeight(h: number): number {
  return h === 48 ? 39 : Math.round((51 / 64) * h);
}

function setPx(buf: Uint32Array, w: number, h: number, x: number, y: number, color: number): void {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= w || iy >= h) return;
  buf[iy * w + ix] = color >>> 0;
}

function rectFill(
  buf: Uint32Array,
  w: number,
  h: number,
  x0: number,
  y0: number,
  rw: number,
  rh: number,
  color: number,
): void {
  for (let y = y0; y < y0 + rh; y++) {
    for (let x = x0; x < x0 + rw; x++) {
      setPx(buf, w, h, x, y, color);
    }
  }
}

/**
 * Shades existing opaque pixels inside a rectangular area with planar top-left directional facets
 * and optional hard specular clusters instead of smooth pillow/sphere rings.
 */
function shadePlanarArmor(
  buf: Uint32Array,
  w: number,
  h: number,
  x0: number,
  y0: number,
  bw: number,
  bh: number,
  ramp: RampColors,
  specColor?: number,
): void {
  const cx = x0 + bw * 0.5;
  const cy = y0 + bh * 0.5;
  for (let y = Math.max(0, y0); y < Math.min(h, y0 + bh); y++) {
    for (let x = Math.max(0, x0); x < Math.min(w, x0 + bw); x++) {
      const idx = y * w + x;
      if ((buf[idx] & 255) === 0) continue;
      const nx = (x - cx) / Math.max(1, bw * 0.5);
      const ny = (y - cy) / Math.max(1, bh * 0.5);
      const dot = nx * -0.707 + ny * -0.707;
      let col = dot > 0.25 ? ramp[3] : dot > -0.25 ? ramp[2] : dot > -0.68 ? ramp[1] : ramp[0];
      if (specColor && nx > -0.58 && nx < -0.05 && ny > -0.62 && ny < -0.1) {
        col = specColor;
      }
      buf[idx] = col;
    }
  }
}

function drawGroundShadow(
  buf: Uint32Array,
  w: number,
  h: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  binaryShadow: boolean,
  solidColor: number,
): void {
  const rxi = Math.max(4, Math.round(rx));
  const ryi = Math.max(2, Math.round(ry));
  for (let y = cy - ryi; y <= cy + ryi; y++) {
    for (let x = cx - rxi; x <= cx + rxi; x++) {
      const nx = (x - cx) / rxi;
      const ny = (y - cy) / ryi;
      const d = nx * nx + ny * ny;
      if (d > 1.0) continue;
      if (!binaryShadow) {
        setPx(buf, w, h, x, y, 0x00000088);
      } else if (d <= 0.65 || ((x + y) & 1) === 0) {
        setPx(buf, w, h, x, y, solidColor);
      }
    }
  }
}

function drawCapsuleSegment(
  buf: Uint32Array,
  w: number,
  h: number,
  p0: Vec2,
  p1: Vec2,
  radius: number,
  fillColor: number,
  hiColor: number,
  shadowColor: number,
): void {
  const steps = Math.max(4, Math.ceil(Math.hypot(p1.x - p0.x, p1.y - p0.y) * 2));
  const rSq = radius * radius;
  const rMin = Math.floor(-radius - 1);
  const rMax = Math.ceil(radius + 1);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = p0.x + (p1.x - p0.x) * t;
    const cy = p0.y + (p1.y - p0.y) * t;
    for (let oy = rMin; oy <= rMax; oy++) {
      for (let ox = rMin; ox <= rMax; ox++) {
        if (ox * ox + oy * oy > rSq) continue;
        const lightDot = ox * -0.707 + oy * -0.707;
        const col = lightDot > radius * 0.25 ? hiColor : lightDot < -radius * 0.3 ? shadowColor : fillColor;
        setPx(buf, w, h, Math.round(cx + ox), Math.round(cy + oy), col);
      }
    }
  }
}

/**
 * Draws a crisp Warrior-V1.3 style 2-tone crescent sword smear (#fcfcfc cutting edge + #8b80b6 core)
 * clamped inside `[2..w-3, 2..h-3]` so frames never clip canvas borders.
 */
export function drawCrescentSmear(
  buf: Uint32Array,
  w: number,
  h: number,
  spec: CrescentSmearSpec,
  outerColor: number,
  innerColor: number,
  fxMask?: Uint8Array,
): void {
  const steps = spec.steps ?? 26;
  const clampX = (x: number) => Math.max(2, Math.min(w - 3, Math.round(x)));
  const clampY = (y: number) => Math.max(2, Math.min(h - 3, Math.round(y)));

  const outerPts: Point[] = [];
  const cutInnerPts: Point[] = [];
  const innerPts: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const deg = spec.startDeg + (spec.endDeg - spec.startDeg) * t;
    const rad = (deg * Math.PI) / 180;
    // Asymmetric Warrior-V1.3 crescent: thick razor edge along leading 75%, tapered speed tail at t=0.
    const taper = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const localThick = Math.max(1.4, spec.thickness * (0.22 + 0.85 * taper));
    const cutThick = Math.max(1.0, localThick * (t > 0.3 ? 0.44 : 0.25));
    const rOut = spec.outerRadius;
    const rCut = Math.max(3, rOut - cutThick);
    const rIn = Math.max(2, rOut - localThick);
    outerPts.push({
      x: clampX(spec.center.x + Math.cos(rad) * rOut),
      y: clampY(spec.center.y + Math.sin(rad) * rOut),
    });
    cutInnerPts.push({
      x: clampX(spec.center.x + Math.cos(rad) * rCut),
      y: clampY(spec.center.y + Math.sin(rad) * rCut),
    });
    innerPts.push({
      x: clampX(spec.center.x + Math.cos(rad) * rIn),
      y: clampY(spec.center.y + Math.sin(rad) * rIn),
    });
  }

  const smearBuf = new Uint32Array(w * h);
  fillPolygon(smearBuf, w, h, [...outerPts, ...innerPts.reverse()], innerColor);
  fillPolygon(smearBuf, w, h, [...outerPts.slice(1), ...cutInnerPts.slice(1).reverse()], outerColor);

  for (let i = 0; i < smearBuf.length; i++) {
    if ((smearBuf[i] & 255) === 0) continue;
    buf[i] = smearBuf[i];
    if (fxMask) fxMask[i] = 1;
  }
}

function drawDustPuff(
  buf: Uint32Array,
  w: number,
  h: number,
  x: number,
  y: number,
  dirSign: 1 | -1,
  scale: number,
  pal: MannequinPaletteSpec,
): void {
  const s = (n: number) => Math.max(1, Math.round(n * scale));
  const bx = Math.max(2, Math.min(w - 5, Math.round(x - dirSign * s(3))));
  const by = Math.max(2, Math.min(h - 4, Math.round(y - s(1))));
  setPx(buf, w, h, bx, by, pal.dust);
  setPx(buf, w, h, bx - dirSign, by - 1, pal.armor[2]);
  setPx(buf, w, h, bx - dirSign * 2, by, pal.dust);
  setPx(buf, w, h, bx + dirSign, by, pal.armor[2]);
}

function buildKnightHeadPart(
  scale: number,
  dir: RigDirection,
  pal: MannequinPaletteSpec,
): { img: Img; pivotX: number; pivotY: number } {
  const s = (n: number) => Math.max(1, Math.round(n * scale));
  const pw = Math.max(18, Math.round(22 * scale));
  const ph = Math.max(18, Math.round(22 * scale));
  const img = new Img(pw, ph);
  const b = img.data;
  const cx = Math.floor(pw / 2);
  const topY = s(4);
  const helmW = s(12);
  const helmH = s(12);

  // Sallet / Barbute knight helmet polygon with clean chin & brow angle
  const helmPoly: Point[] =
    dir === 'right'
      ? [
          { x: cx - s(4), y: topY + s(1) },
          { x: cx + s(3), y: topY + s(1) },
          { x: cx + s(6), y: topY + s(4) },
          { x: cx + s(6), y: topY + s(9) },
          { x: cx + s(4), y: topY + s(12) },
          { x: cx - s(5), y: topY + s(12) },
          { x: cx - s(6), y: topY + s(7) },
        ]
      : dir === 'left'
        ? [
            { x: cx - s(3), y: topY + s(1) },
            { x: cx + s(4), y: topY + s(1) },
            { x: cx + s(6), y: topY + s(7) },
            { x: cx + s(5), y: topY + s(12) },
            { x: cx - s(4), y: topY + s(12) },
            { x: cx - s(6), y: topY + s(9) },
            { x: cx - s(6), y: topY + s(4) },
          ]
        : [
            { x: cx - s(4), y: topY + s(1) },
            { x: cx + s(4), y: topY + s(1) },
            { x: cx + s(6), y: topY + s(4) },
            { x: cx + s(6), y: topY + s(10) },
            { x: cx + s(4), y: topY + s(12) },
            { x: cx - s(4), y: topY + s(12) },
            { x: cx - s(6), y: topY + s(10) },
            { x: cx - s(6), y: topY + s(4) },
          ];

  fillPolygon(b, pw, ph, helmPoly, pal.armor[2]);
  shadePlanarArmor(b, pw, ph, cx - s(6), topY + s(1), helmW + s(1), helmH, pal.armor, pal.armorSpec);

  // Iconic helmet ridge / gold-trimmed crimson crest
  rectFill(b, pw, ph, cx - s(1), topY - s(1), Math.max(2, s(2)), s(4), pal.helmCrest[2]);
  setPx(b, pw, ph, cx - s(1), topY - s(1), pal.helmCrest[3]);

  // Visor face opening + expressive sapphire eyes + nose/brow ridge
  const eyeY = topY + s(7);
  if (dir === 'down') {
    rectFill(b, pw, ph, cx - s(4), eyeY - s(1), s(8), s(3), pal.outlineLit);
    rectFill(b, pw, ph, cx - s(3), eyeY + s(1), s(6), s(3), pal.skin[2]);
    setPx(b, pw, ph, cx - s(2), eyeY, pal.sapphire[2]);
    setPx(b, pw, ph, cx + s(1), eyeY, pal.sapphire[2]);
    setPx(b, pw, ph, cx - s(2), eyeY + s(1), pal.sapphire[3]);
    setPx(b, pw, ph, cx + s(1), eyeY + s(1), pal.sapphire[3]);
    // Center nasal bridge bar
    rectFill(b, pw, ph, cx, eyeY - s(1), 1, s(3), pal.armor[3]);
  } else if (dir === 'right') {
    rectFill(b, pw, ph, cx + s(1), eyeY - s(1), s(5), s(3), pal.outlineLit);
    rectFill(b, pw, ph, cx + s(1), eyeY + s(1), s(4), s(3), pal.skin[2]);
    setPx(b, pw, ph, cx + s(3), eyeY, pal.sapphire[2]);
    setPx(b, pw, ph, cx + s(4), eyeY, pal.sapphire[3]);
    // Protruding visor/nose beak + chin bevel
    setPx(b, pw, ph, cx + s(6), eyeY + s(1), pal.armor[3]);
    setPx(b, pw, ph, cx + s(5), eyeY + s(3), pal.skin[1]);
  } else if (dir === 'left') {
    rectFill(b, pw, ph, cx - s(5), eyeY - s(1), s(5), s(3), pal.outlineLit);
    rectFill(b, pw, ph, cx - s(4), eyeY + s(1), s(4), s(3), pal.skin[2]);
    setPx(b, pw, ph, cx - s(3), eyeY, pal.sapphire[2]);
    setPx(b, pw, ph, cx - s(4), eyeY, pal.sapphire[3]);
    setPx(b, pw, ph, cx - s(6), eyeY + s(1), pal.armor[3]);
    setPx(b, pw, ph, cx - s(5), eyeY + s(3), pal.skin[1]);
  } else {
    // Back of Sallet helm tail guard + neck plate
    rectFill(b, pw, ph, cx - s(4), topY + s(9), s(8), s(3), pal.armor[1]);
    rectFill(b, pw, ph, cx - s(1), topY + s(2), Math.max(2, s(2)), s(6), pal.armor[3]);
  }

  return { img, pivotX: cx, pivotY: topY + helmH };
}

function buildKnightTorsoPart(
  scale: number,
  dir: RigDirection,
  pal: MannequinPaletteSpec,
): { img: Img; pivotX: number; pivotY: number } {
  const s = (n: number) => Math.max(1, Math.round(n * scale));
  const pw = Math.max(18, Math.round(24 * scale));
  const ph = Math.max(16, Math.round(20 * scale));
  const img = new Img(pw, ph);
  const b = img.data;
  const cx = Math.floor(pw / 2);
  const topY = s(2);
  const halfShoulder = dir === 'left' || dir === 'right' ? s(5) : s(6);
  const halfWaist = dir === 'left' || dir === 'right' ? s(4) : s(5);
  const torsoH = s(12);

  // V-tapered steel cuirass
  const chestPoly: Point[] = [
    { x: cx - halfShoulder, y: topY },
    { x: cx + halfShoulder, y: topY },
    { x: cx + halfWaist, y: topY + s(8) },
    { x: cx + halfWaist + s(1), y: topY + torsoH },
    { x: cx - halfWaist - s(1), y: topY + torsoH },
    { x: cx - halfWaist, y: topY + s(8) },
  ];
  fillPolygon(b, pw, ph, chestPoly, pal.armor[2]);
  shadePlanarArmor(
    b,
    pw,
    ph,
    cx - halfShoulder,
    topY,
    halfShoulder * 2 + 1,
    torsoH + 1,
    pal.armor,
    pal.armorSpec,
  );

  // Maroon scarf / gorget neck trim
  rectFill(b, pw, ph, cx - s(3), topY, s(7), Math.max(1, s(2)), pal.cape[3]);

  // Waist belt + gold buckle
  const beltY = topY + s(7);
  for (let y = beltY; y < beltY + Math.max(2, s(2)); y++) {
    for (let x = cx - halfWaist; x <= cx + halfWaist; x++) {
      if ((b[y * pw + x] & 255) > 0) b[y * pw + x] = y === beltY ? pal.boots[2] : pal.boots[1];
    }
  }
  if (dir === 'down') {
    rectFill(b, pw, ph, cx - s(1), beltY, Math.max(2, s(3)), Math.max(2, s(2)), pal.gold[2]);
  } else if (dir === 'right') {
    rectFill(b, pw, ph, cx + halfWaist - s(2), beltY, Math.max(2, s(2)), Math.max(2, s(2)), pal.gold[2]);
  } else if (dir === 'left') {
    rectFill(b, pw, ph, cx - halfWaist, beltY, Math.max(2, s(2)), Math.max(2, s(2)), pal.gold[2]);
  }

  // Split burgundy-plum battle tabard / tassets below belt
  const skirtPoly: Point[] = [
    { x: cx - halfWaist - s(1), y: beltY + s(2) },
    { x: cx + halfWaist + s(1), y: beltY + s(2) },
    { x: cx + halfWaist + s(2), y: topY + torsoH + s(3) },
    { x: cx + s(1), y: topY + torsoH + s(1) },
    { x: cx - s(1), y: topY + torsoH + s(3) },
    { x: cx - halfWaist - s(2), y: topY + torsoH + s(2) },
  ];
  fillPolygon(b, pw, ph, skirtPoly, pal.cape[2]);
  shadePlanarArmor(
    b,
    pw,
    ph,
    cx - halfWaist - s(2),
    beltY + s(2),
    (halfWaist + s(2)) * 2 + 1,
    s(6),
    pal.cape,
  );

  return { img, pivotX: cx, pivotY: topY + s(5) };
}

function buildCapePart(
  scale: number,
  dir: RigDirection,
  lagX: number,
  lagY: number,
  pal: MannequinPaletteSpec,
): { img: Img; pivotX: number; pivotY: number } {
  const s = (n: number) => Math.max(1, Math.round(n * scale));
  const pw = Math.max(18, Math.round(24 * scale));
  const ph = Math.max(18, Math.round(24 * scale));
  const img = new Img(pw, ph);
  const b = img.data;
  const cx = Math.floor(pw / 2);
  const topY = s(3);
  const lx = Math.round(lagX * 2 * scale);
  const ly = Math.round(lagY * scale);

  const poly: Point[] =
    dir === 'right'
      ? [
          { x: cx - s(2), y: topY },
          { x: cx + s(1), y: topY + s(2) },
          { x: cx - s(5) + lx, y: topY + s(13) + ly },
          { x: cx - s(9) + lx, y: topY + s(11) + ly },
        ]
      : dir === 'left'
        ? [
            { x: cx - s(1), y: topY + s(2) },
            { x: cx + s(2), y: topY },
            { x: cx + s(9) + lx, y: topY + s(11) + ly },
            { x: cx + s(5) + lx, y: topY + s(13) + ly },
          ]
        : [
            { x: cx - s(5), y: topY },
            { x: cx + s(5), y: topY },
            { x: cx + s(7) + lx, y: topY + s(13) + ly },
            { x: cx + s(2) + lx, y: topY + s(11) + ly },
            { x: cx - s(2) + lx, y: topY + s(13) + ly },
            { x: cx - s(7) + lx, y: topY + s(12) + ly },
          ];

  fillPolygon(b, pw, ph, poly, pal.cape[2]);
  shadePlanarArmor(b, pw, ph, 0, 0, pw, ph, pal.cape);
  return { img, pivotX: cx, pivotY: topY };
}

function buildKnightBootPart(
  scale: number,
  pal: MannequinPaletteSpec,
  facingSign: 1 | -1 | 0,
): { img: Img; pivotX: number; pivotY: number } {
  const s = (n: number) => Math.max(1, Math.round(n * scale));
  const pw = Math.max(10, Math.round(12 * scale));
  const ph = Math.max(10, Math.round(11 * scale));
  const img = new Img(pw, ph);
  const b = img.data;
  const cx = Math.floor(pw / 2);
  const soleY = ph - s(2);
  const cuffTop = Math.max(2, soleY - s(5));

  // Steel greave shin plate + dark leather sabaton sole
  rectFill(b, pw, ph, cx - s(2), cuffTop, s(4), s(4), pal.armor[2]);
  setPx(b, pw, ph, cx - s(2), cuffTop + 1, pal.armorSpec);
  if (facingSign > 0) {
    rectFill(b, pw, ph, cx - s(2), soleY - s(2), s(5), s(3), pal.boots[2]);
    setPx(b, pw, ph, cx, soleY - s(2), pal.boots[3]);
    rectFill(b, pw, ph, cx - s(2), soleY, s(5), 1, pal.boots[0]);
  } else if (facingSign < 0) {
    rectFill(b, pw, ph, cx - s(3), soleY - s(2), s(5), s(3), pal.boots[2]);
    setPx(b, pw, ph, cx - s(2), soleY - s(2), pal.boots[3]);
    rectFill(b, pw, ph, cx - s(3), soleY, s(5), 1, pal.boots[0]);
  } else {
    rectFill(b, pw, ph, cx - s(2), soleY - s(2), s(4), s(3), pal.boots[2]);
    setPx(b, pw, ph, cx - s(1), soleY - s(2), pal.boots[3]);
    rectFill(b, pw, ph, cx - s(2), soleY, s(4), 1, pal.boots[0]);
  }

  return { img, pivotX: cx, pivotY: soleY };
}

function drawArticulatedIKLeg(
  buf: Uint32Array,
  w: number,
  h: number,
  hip: Vec2,
  foot: Vec2,
  thighL: number,
  shinL: number,
  bendDir: 1 | -1,
  scale: number,
  pal: MannequinPaletteSpec,
  facingSign: 1 | -1 | 0,
): void {
  const ik = solveTwoBoneIK(hip, foot, thighL, shinL, bendDir);
  const rad = Math.max(1.5, 2.0 * scale);
  const ankle: Vec2 = { x: foot.x, y: foot.y - Math.max(2, Math.round(2 * scale)) };
  drawCapsuleSegment(buf, w, h, hip, ik.joint, rad, pal.armor[1], pal.armor[2], pal.armor[0]);
  drawCapsuleSegment(
    buf,
    w,
    h,
    ik.joint,
    ankle,
    Math.max(1.4, 1.7 * scale),
    pal.armor[2],
    pal.armor[3],
    pal.armor[0],
  );
  // Crisp gold/steel kneecap glint
  setPx(buf, w, h, Math.round(ik.joint.x), Math.round(ik.joint.y), pal.gold[2]);

  const boot = buildKnightBootPart(scale, pal, facingSign);
  const ankleTilt = foot.y < hip.y + thighL + shinL - 1.5 ? (ik.lowerAngleDeg - 90) * 0.35 : 0;
  blitPartRotated(buf, w, h, boot.img, boot.pivotX, boot.pivotY, foot.x, foot.y, ankleTilt);
}

function buildKnightArmPart(
  scale: number,
  lengthPx: number,
  hasShield: boolean,
  pal: MannequinPaletteSpec,
): { img: Img; pivotX: number; pivotY: number } {
  const s = (n: number) => Math.max(1, Math.round(n * scale));
  const pw = Math.max(14, Math.round(18 * scale));
  const ph = Math.max(14, Math.round((lengthPx + 7) * scale));
  const img = new Img(pw, ph);
  const b = img.data;
  const cx = Math.floor(pw / 2);
  const topY = s(3);
  const handY = topY + Math.max(5, Math.round(lengthPx * scale));

  // Pauldron shoulder armor (broad top cap with gold rim + bright steel specular)
  rectFill(b, pw, ph, cx - s(3), topY - s(1), s(6), s(4), pal.armor[2]);
  rectFill(b, pw, ph, cx - s(2), topY - s(1), s(3), s(2), pal.armorSpec);
  rectFill(b, pw, ph, cx - s(3), topY + s(2), s(6), 1, pal.gold[2]);

  // Narrow under-arm vambrace + armored gauntlet (preserves negative space against torso)
  drawCapsuleSegment(
    b,
    pw,
    ph,
    { x: cx, y: topY + s(2) },
    { x: cx, y: topY + Math.round((handY - topY) * 0.58) },
    Math.max(1.3, 1.6 * scale),
    pal.armor[0],
    pal.armor[1],
    pal.outline,
  );
  drawCapsuleSegment(
    b,
    pw,
    ph,
    { x: cx, y: topY + Math.round((handY - topY) * 0.58) },
    { x: cx, y: handY },
    Math.max(1.4, 1.8 * scale),
    pal.armor[2],
    pal.armor[3],
    pal.armor[1],
  );
  rectFill(b, pw, ph, cx - s(1), handY - s(1), s(3), s(3), pal.armor[3]);

  if (hasShield) {
    // Pointed Knight Heater Shield mounted on forearm
    const sy = topY + Math.round((handY - topY) * 0.48);
    const shieldPoly: Point[] = [
      { x: cx - s(4), y: sy - s(3) },
      { x: cx + s(4), y: sy - s(3) },
      { x: cx + s(4), y: sy + s(2) },
      { x: cx, y: sy + s(6) },
      { x: cx - s(4), y: sy + s(2) },
    ];
    fillPolygon(b, pw, ph, shieldPoly, pal.armor[3]);
    // Royal sapphire heraldic interior + top-left glint
    const innerPoly: Point[] = [
      { x: cx - s(2), y: sy - s(2) },
      { x: cx + s(2), y: sy - s(2) },
      { x: cx + s(2), y: sy + s(1) },
      { x: cx, y: sy + s(4) },
      { x: cx - s(2), y: sy + s(1) },
    ];
    fillPolygon(b, pw, ph, innerPoly, pal.sapphire[1]);
    setPx(b, pw, ph, cx - s(1), sy - s(1), pal.sapphire[2]);
    setPx(b, pw, ph, cx - s(3), sy - s(2), pal.armorSpec);
    setPx(b, pw, ph, cx, sy + s(1), pal.gold[2]);
  }

  return { img, pivotX: cx, pivotY: topY };
}

function buildWeaponOrPropPart(
  scale: number,
  grip: HandGripPose,
  dir: RigDirection,
  pal: MannequinPaletteSpec,
): { img: Img; pivotX: number; pivotY: number } {
  const s = (n: number) => Math.max(1, Math.round(n * scale));
  const pw = Math.max(16, Math.round(22 * scale));
  const ph = Math.max(18, Math.round(24 * scale));
  const img = new Img(pw, ph);
  const b = img.data;
  const cx = Math.floor(pw / 2);
  const cy = Math.floor(ph / 2);

  if (grip === 'carry') {
    const cw = Math.max(6, s(8));
    const ch = Math.max(5, s(7));
    rectFill(b, pw, ph, cx - Math.floor(cw / 2), cy - Math.floor(ch / 2), cw, ch, pal.boots[2]);
    rectFill(b, pw, ph, cx - Math.floor(cw / 2), cy - Math.floor(ch / 2), cw, s(2), pal.boots[3]);
    rectFill(b, pw, ph, cx - Math.floor(cw / 2), cy, cw, 1, pal.gold[2]);
  } else if (grip === 'cast') {
    rectFill(b, pw, ph, cx - s(2), cy - s(2), s(5), s(5), pal.sapphire[1]);
    rectFill(b, pw, ph, cx - s(1), cy - s(1), s(3), s(3), pal.sapphire[2]);
    setPx(b, pw, ph, cx - s(1), cy - s(1), pal.gold[3]);
    setPx(b, pw, ph, cx + s(3), cy - s(2), pal.sapphire[2]);
    setPx(b, pw, ph, cx - s(3), cy + s(2), pal.gold[2]);
  } else if (grip === 'grip-rod') {
    const shaftTop = cy - s(8);
    const shaftBot = cy + s(8);
    rectFill(b, pw, ph, cx, shaftTop + s(3), Math.max(1, s(2)), shaftBot - shaftTop - s(3), pal.boots[2]);
    // Halberd/banner spear tip
    rectFill(b, pw, ph, cx - s(1), shaftTop, s(3), s(4), pal.armor[3]);
    setPx(b, pw, ph, cx, shaftTop, pal.armorSpec);
    rectFill(b, pw, ph, cx - s(2), shaftTop + s(3), s(4), 1, pal.gold[2]);
  } else {
    // Broad Knight sword with gleaming bevel + gold crossguard
    const dirFlip = dir === 'left' ? -1 : 1;
    const tipY = cy - s(10);
    const hiltY = cy + s(2);
    rectFill(b, pw, ph, cx, tipY, 1, hiltY - tipY, pal.armorSpec);
    rectFill(b, pw, ph, cx + dirFlip, tipY + s(1), 1, hiltY - tipY - s(1), pal.armor[3]);
    rectFill(b, pw, ph, cx - s(2), hiltY, s(5), Math.max(2, s(2)), pal.gold[2]);
    rectFill(b, pw, ph, cx, hiltY + s(2), Math.max(1, s(2)), s(3), pal.boots[1]);
    return { img, pivotX: cx, pivotY: hiltY + s(1) };
  }

  return { img, pivotX: cx, pivotY: cy };
}

const OUTLINE_BODY_PRIORITY: readonly MannequinLayerName[] = [
  'head',
  'weapon-socket',
  'near-arm',
  'near-leg',
  'torso',
  'far-leg',
  'far-arm',
  'cape-back',
];

/**
 * Replaces per-part paper-doll outlines with unified exterior selective outline + 1px internal occlusion creases.
 */
function applyUnifiedKnightOutlines(
  layers: LayeredMannequinBuffers,
  w: number,
  h: number,
  pal: MannequinPaletteSpec,
  fxMask: Uint8Array,
): void {
  const ownerMap = new Int8Array(w * h).fill(-1);
  for (let li = OUTLINE_BODY_PRIORITY.length - 1; li >= 0; li--) {
    const name = OUTLINE_BODY_PRIORITY[li];
    const buf = layers[name];
    for (let i = 0; i < buf.length; i++) {
      if ((buf[i] & 255) > 0 && !fxMask[i]) {
        ownerMap[i] = li;
      }
    }
  }

  // Pass 1: 1px internal occlusion crease along bottom/right step where foreground layer overlaps deeper layer.
  const creasePairs = new Set<string>([
    'head>torso',
    'head>far-arm',
    'head>cape-back',
    'near-arm>torso',
    'torso>far-leg',
    'near-leg>far-leg',
  ]);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const topIdx = ownerMap[idx];
      if (topIdx < 0) continue;
      const topName = OUTLINE_BODY_PRIORITY[topIdx];
      const belowIdx = ownerMap[(y + 1) * w + x];
      const rightIdx = ownerMap[y * w + (x + 1)];
      const bottomName = belowIdx >= 0 ? OUTLINE_BODY_PRIORITY[belowIdx] : '';
      const rightName = rightIdx >= 0 ? OUTLINE_BODY_PRIORITY[rightIdx] : '';

      if (
        (belowIdx > topIdx && creasePairs.has(`${topName}>${bottomName}`)) ||
        (rightIdx > topIdx && creasePairs.has(`${topName}>${rightName}`))
      ) {
        layers[topName][idx] = pal.crease;
      }
    }
  }

  // Pass 2: 1px unified outer selective outline on empty background pixels adjacent to the merged body.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (ownerMap[idx] >= 0 || fxMask[idx]) continue;

      let bestLayer = Infinity;
      const neighbors: Array<[number, number]> = [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ];
      for (const [nx, ny] of neighbors) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const nLayer = ownerMap[ny * w + nx];
        if (nLayer >= 0 && nLayer < bestLayer) {
          bestLayer = nLayer;
        }
      }
      if (!Number.isFinite(bestLayer)) continue;

      const ownerName = OUTLINE_BODY_PRIORITY[bestLayer];
      const hasBodyRightOrDown =
        (x + 1 < w && ownerMap[y * w + (x + 1)] >= 0) ||
        (y + 1 < h && ownerMap[(y + 1) * w + x] >= 0);
      layers[ownerName][idx] = hasBodyRightOrDown ? pal.outlineLit : pal.outline;
    }
  }
}

/**
 * Renders the 42px-tall Armored Knight across 10 depth-accurate layers (with 'polish' preserved by caller).
 */
export function renderMannequinLayers(
  w: number,
  h: number,
  params: MannequinRenderParams,
): LayeredMannequinBuffers {
  const scale = h / 64;
  const s = (n: number) => Math.round(n * scale);
  const pal = params.palette ?? DEFAULT_MANNEQUIN_PALETTE;
  const grip = params.handGrip ?? 'idle';
  const gripSpec = MANNEQUIN_RIG_SPEC.grips[grip];
  const bobY = Math.round((params.bobY ?? 0) * scale);
  const shiftX = Math.round((params.bodyOffsetX ?? 0) * scale);
  const binaryShadow = params.binaryShadow ?? true;
  const lagX = params.secondaryLagX ?? 0;
  const lagY = params.secondaryLagY ?? 0;

  const out: LayeredMannequinBuffers = {
    shadow: new Uint32Array(w * h),
    'cape-back': new Uint32Array(w * h),
    'far-arm': new Uint32Array(w * h),
    'far-leg': new Uint32Array(w * h),
    torso: new Uint32Array(w * h),
    'near-leg': new Uint32Array(w * h),
    head: new Uint32Array(w * h),
    'near-arm': new Uint32Array(w * h),
    'weapon-socket': new Uint32Array(w * h),
    polish: new Uint32Array(w * h),
  };

  const fxMask = new Uint8Array(w * h);
  const cx = Math.floor(w / 2) + shiftX;
  const groundY = rigGroundYForHeight(h);
  const hipBaseY = groundY - s(11) + bobY;
  const torsoPivotY = hipBaseY - s(8);
  const headNeckY = hipBaseY - s(12);
  const shoulderY = hipBaseY - s(12);

  // 1. Ground shadow (anchored at pivotY = groundY)
  drawGroundShadow(out.shadow, w, h, cx, groundY + s(1), s(10), s(3), binaryShadow, pal.shadowSolid);

  // 2. Cape-back behind torso & legs
  const capePart = buildCapePart(scale, params.dir, lagX, lagY, pal);
  blitPartRotated(out['cape-back'], w, h, capePart.img, capePart.pivotX, capePart.pivotY, cx, shoulderY, 0);

  // 3. Legs via 2-Bone IK + Stance Lock at groundY
  const phase = params.stridePhase;
  const thighL = MANNEQUIN_RIG_SPEC.limbs.thighLen * scale;
  const shinL = MANNEQUIN_RIG_SPEC.limbs.shinLen * scale;
  const stanceExtra = Math.round((params.stanceSpreadPx ?? 0) * scale);

  if (params.dir === 'down' || params.dir === 'up') {
    const leftHip: Vec2 = { x: cx - s(4) - stanceExtra, y: hipBaseY };
    const rightHip: Vec2 = { x: cx + s(4) + stanceExtra, y: hipBaseY };
    const liftA = phase !== undefined ? Math.max(0, Math.round(Math.sin(phase * Math.PI * 2) * s(3))) : 0;
    const liftB = phase !== undefined ? Math.max(0, Math.round(Math.sin(((phase + 0.5) % 1) * Math.PI * 2) * s(3))) : 0;
    drawArticulatedIKLeg(out['far-leg'], w, h, leftHip, { x: leftHip.x, y: groundY - liftA }, thighL, shinL, 1, scale, pal, 0);
    drawArticulatedIKLeg(out['near-leg'], w, h, rightHip, { x: rightHip.x, y: groundY - liftB }, thighL, shinL, -1, scale, pal, 0);
    if (params.dustPuff) {
      drawDustPuff(out.shadow, w, h, rightHip.x + s(2), groundY, 1, scale, pal);
    }
  } else {
    const dirSign: 1 | -1 = params.dir === 'right' ? 1 : -1;
    const bendDir: 1 | -1 = dirSign > 0 ? -1 : 1;
    const stride = (MANNEQUIN_RIG_SPEC.limbs.walkStridePx + stanceExtra) * scale;
    const lift = MANNEQUIN_RIG_SPEC.limbs.walkLiftPx * scale;
    const nearPhase = phase ?? 0.15;
    const farPhase = phase !== undefined ? (phase + 0.5) % 1 : 0.65;

    const hipNear: Vec2 = { x: cx + dirSign * s(1), y: hipBaseY };
    const hipFar: Vec2 = { x: cx - dirSign * s(1), y: hipBaseY };
    const footNear = computeWalkFootTarget({ phase: nearPhase, hipX: hipNear.x, groundY, stridePx: stride, liftPx: lift, dirSign });
    const footFar = computeWalkFootTarget({ phase: farPhase, hipX: hipFar.x, groundY, stridePx: stride, liftPx: lift, dirSign });

    drawArticulatedIKLeg(out['far-leg'], w, h, hipFar, footFar, thighL, shinL, bendDir, scale, pal, dirSign);
    drawArticulatedIKLeg(out['near-leg'], w, h, hipNear, footNear, thighL, shinL, bendDir, scale, pal, dirSign);
    if (params.dustPuff) {
      drawDustPuff(out.shadow, w, h, footFar.x, groundY, dirSign, scale, pal);
    }
  }

  // 4. Torso + Head
  const torsoPart = buildKnightTorsoPart(scale, params.dir, pal);
  blitPartRotated(out.torso, w, h, torsoPart.img, torsoPart.pivotX, torsoPart.pivotY, cx, torsoPivotY, 0);

  const headPart = buildKnightHeadPart(scale, params.dir, pal);
  blitPartRotated(out.head, w, h, headPart.img, headPart.pivotX, headPart.pivotY, cx, headNeckY, 0);

  // 5. Arms, Heater Shield & Broadsword (TRUE NON-MIRROR synthesis for Left vs Right!)
  const swingDeg = params.armSwingDeg ?? 0;
  const armLen = 9;
  const weaponPart = buildWeaponOrPropPart(scale, grip, params.dir, pal);
  const hasExplicitWeaponAngle = params.weaponAngleDeg !== undefined;
  const weaponRot = params.weaponAngleDeg ?? gripSpec.weaponAngleDeg;

  if (params.dir === 'down') {
    const weaponShoulder: Vec2 = { x: cx - s(7), y: shoulderY };
    const shieldShoulder: Vec2 = { x: cx + s(7), y: shoulderY };
    const nearAngle = gripSpec.nearArmAngleDeg * 0.4 + swingDeg * 0.45;
    const farAngle = -gripSpec.farArmAngleDeg * 0.3 - swingDeg * 0.45;

    const swordArm = buildKnightArmPart(scale, armLen, false, pal);
    const shieldArm = buildKnightArmPart(scale, armLen, true, pal);
    blitPartRotated(out['far-arm'], w, h, shieldArm.img, shieldArm.pivotX, shieldArm.pivotY, shieldShoulder.x, shieldShoulder.y, farAngle);
    blitPartRotated(out['near-arm'], w, h, swordArm.img, swordArm.pivotX, swordArm.pivotY, weaponShoulder.x, weaponShoulder.y, nearAngle);

    const wPos: Vec2 = {
      x: weaponShoulder.x + s(gripSpec.socketOffsetFront.x) - Math.round(Math.sin((nearAngle * Math.PI) / 180) * s(armLen)),
      y: weaponShoulder.y + s(gripSpec.socketOffsetFront.y),
    };
    const frontWeaponAngle = hasExplicitWeaponAngle
      ? weaponRot
      : grip === 'idle'
        ? 162
        : grip === 'grip-angled'
          ? 138
          : weaponRot;
    blitPartRotated(out['weapon-socket'], w, h, weaponPart.img, weaponPart.pivotX, weaponPart.pivotY, wPos.x, wPos.y, frontWeaponAngle, { cleanCorners: true });
  } else if (params.dir === 'up') {
    const weaponShoulder: Vec2 = { x: cx + s(7), y: shoulderY };
    const shieldShoulder: Vec2 = { x: cx - s(7), y: shoulderY };
    const nearAngle = -gripSpec.nearArmAngleDeg * 0.35 - swingDeg * 0.45;
    const farAngle = gripSpec.farArmAngleDeg * 0.35 + swingDeg * 0.45;

    const swordArm = buildKnightArmPart(scale, armLen, false, pal);
    const shieldArm = buildKnightArmPart(scale, armLen, true, pal);
    blitPartRotated(out['far-arm'], w, h, shieldArm.img, shieldArm.pivotX, shieldArm.pivotY, shieldShoulder.x, shieldShoulder.y, farAngle);
    blitPartRotated(out['near-arm'], w, h, swordArm.img, swordArm.pivotX, swordArm.pivotY, weaponShoulder.x, weaponShoulder.y, nearAngle);

    const wPos: Vec2 = {
      x: weaponShoulder.x + s(gripSpec.socketOffsetFront.x),
      y: weaponShoulder.y + s(gripSpec.socketOffsetFront.y - 3),
    };
    const backWeaponAngle = hasExplicitWeaponAngle ? -weaponRot * 0.5 : grip === 'grip-rod' ? 4 : -22;
    blitPartRotated(out['weapon-socket'], w, h, weaponPart.img, weaponPart.pivotX, weaponPart.pivotY, wPos.x, wPos.y, backWeaponAngle, { cleanCorners: true });
  } else if (params.dir === 'right') {
    const nearShoulder: Vec2 = { x: cx - s(2), y: shoulderY + s(1) };
    const farShoulder: Vec2 = { x: cx + s(4), y: shoulderY + s(1) };
    const nearAngle = gripSpec.nearArmAngleDeg + swingDeg * 0.6;
    const farAngle = gripSpec.farArmAngleDeg - swingDeg * 0.6;

    const swordArm = buildKnightArmPart(scale, armLen, false, pal);
    const shieldArm = buildKnightArmPart(scale, armLen - 1, true, pal);
    blitPartRotated(out['far-arm'], w, h, shieldArm.img, shieldArm.pivotX, shieldArm.pivotY, farShoulder.x, farShoulder.y, farAngle);
    blitPartRotated(out['near-arm'], w, h, swordArm.img, swordArm.pivotX, swordArm.pivotY, nearShoulder.x, nearShoulder.y, nearAngle);

    const reachX = Math.round(-Math.sin((nearAngle * Math.PI) / 180) * s(armLen));
    const reachY = Math.round(Math.cos((nearAngle * Math.PI) / 180) * s(armLen));
    const socketPos: Vec2 = {
      x: nearShoulder.x + reachX + s(gripSpec.socketOffsetSide.x),
      y: nearShoulder.y + reachY + s(gripSpec.socketOffsetSide.y - 8),
    };
    const sideWeaponAngle = hasExplicitWeaponAngle
      ? weaponRot
      : grip === 'idle'
        ? 72
        : grip === 'guard'
          ? 18
          : grip === 'grip-angled'
            ? 50
            : weaponRot;
    blitPartRotated(out['weapon-socket'], w, h, weaponPart.img, weaponPart.pivotX, weaponPart.pivotY, socketPos.x, socketPos.y, sideWeaponAngle, { cleanCorners: true });
  } else {
    // Facing LEFT: Left Shield Arm moves to foreground 'near-arm'; Right Weapon Arm moves behind torso into 'far-arm'!
    const nearShieldShoulder: Vec2 = { x: cx + s(2), y: shoulderY + s(1) };
    const farSwordShoulder: Vec2 = { x: cx - s(4), y: shoulderY + s(1) };
    const shieldAngle = -gripSpec.farArmAngleDeg + swingDeg * 0.6;
    const swordAngle = -gripSpec.nearArmAngleDeg - swingDeg * 0.6;

    const shieldArm = buildKnightArmPart(scale, armLen, true, pal);
    const swordArm = buildKnightArmPart(scale, armLen - 1, false, pal);
    blitPartRotated(out['far-arm'], w, h, swordArm.img, swordArm.pivotX, swordArm.pivotY, farSwordShoulder.x, farSwordShoulder.y, swordAngle);
    blitPartRotated(out['near-arm'], w, h, shieldArm.img, shieldArm.pivotX, shieldArm.pivotY, nearShieldShoulder.x, nearShieldShoulder.y, shieldAngle);

    const reachX = Math.round(-Math.sin((swordAngle * Math.PI) / 180) * s(armLen - 1));
    const reachY = Math.round(Math.cos((swordAngle * Math.PI) / 180) * s(armLen - 1));
    const socketPos: Vec2 = {
      x: farSwordShoulder.x + reachX - s(gripSpec.socketOffsetSide.x),
      y: farSwordShoulder.y + reachY + s(gripSpec.socketOffsetSide.y - 8),
    };
    const leftWeaponAngle = hasExplicitWeaponAngle
      ? -weaponRot
      : grip === 'idle'
        ? -72
        : grip === 'guard'
          ? -18
          : grip === 'grip-angled'
            ? -50
            : -weaponRot;
    blitPartRotated(out['weapon-socket'], w, h, weaponPart.img, weaponPart.pivotX, weaponPart.pivotY, socketPos.x, socketPos.y, leftWeaponAngle, { cleanCorners: true });

    // Occlude any portion of weapon-socket tucked behind torso/head on left facing unless flaring forward in smear!
    if ((params.smearPhase ?? 'none') === 'none') {
      const ws = out['weapon-socket'];
      const torsoBuf = out.torso;
      const headBuf = out.head;
      for (let i = 0; i < ws.length; i++) {
        if ((ws[i] & 255) > 0 && ((torsoBuf[i] & 255) > 0 || (headBuf[i] & 255) > 0)) {
          ws[i] = 0;
        }
      }
    }
  }

  // 6. Optional Warrior-V1.3 2-tone crescent sword smear on Slash cleave/follow frames
  if (params.smearPhase === 'peak' || params.smearPhase === 'follow') {
    const rOuter = params.smearPhase === 'peak' ? s(22) : s(18);
    const thick = params.smearPhase === 'peak' ? s(7) : s(4);
    if (params.dir === 'right') {
      drawCrescentSmear(
        out['weapon-socket'],
        w,
        h,
        { center: { x: cx + s(2), y: torsoPivotY - s(1) }, startDeg: -125, endDeg: 55, outerRadius: rOuter, thickness: thick },
        pal.smearOuter,
        pal.smearInner,
        fxMask,
      );
    } else if (params.dir === 'left') {
      drawCrescentSmear(
        out['weapon-socket'],
        w,
        h,
        { center: { x: cx - s(2), y: torsoPivotY - s(1) }, startDeg: -55, endDeg: -235, outerRadius: rOuter, thickness: thick },
        pal.smearOuter,
        pal.smearInner,
        fxMask,
      );
    } else if (params.dir === 'down') {
      drawCrescentSmear(
        out['weapon-socket'],
        w,
        h,
        { center: { x: cx, y: torsoPivotY + s(3) }, startDeg: 175, endDeg: -10, outerRadius: rOuter, thickness: thick },
        pal.smearOuter,
        pal.smearInner,
        fxMask,
      );
    } else {
      drawCrescentSmear(
        out['weapon-socket'],
        w,
        h,
        { center: { x: cx, y: shoulderY - s(2) }, startDeg: -175, endDeg: 10, outerRadius: rOuter, thickness: thick },
        pal.smearOuter,
        pal.smearInner,
        fxMask,
      );
    }
  }

  // 7. Apply unified selective outer outline + 1px internal occlusion creases (preserving crisp smears!)
  applyUnifiedKnightOutlines(out, w, h, pal, fxMask);
  return out;
}
