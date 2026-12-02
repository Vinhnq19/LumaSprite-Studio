import { Img } from '../studio/raster.ts';
import {
  applySelout,
  drawCleanStroke,
  fillPolygon,
  shadeForm,
} from '../workbench/primitives.ts';

export type RampColors = readonly [number, number, number, number];
import type { Point } from '../studio/pixel/tools.ts';
import { blitPartRotated } from './rotsprite.ts';
import { computeWalkFootTarget, solveTwoBoneIK, type Vec2 } from './ik.ts';

export type RigDirection = 'down' | 'up' | 'right' | 'left';
export type HandGripPose = 'idle' | 'grip-rod' | 'grip-angled' | 'carry' | 'cast' | 'guard';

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
  'far-leg',
  'near-leg',
  'torso',
  'far-arm',
  'head',
  'near-arm',
  'weapon-socket',
] as const;

export type MannequinLayerName = (typeof MANNEQUIN_LAYERS)[number];

export interface MannequinPaletteSpec {
  outline: number;
  skin: RampColors;
  tunic: RampColors;
  hood: RampColors;
  boots: RampColors;
  steel: RampColors;
  scarf: RampColors;
  wood: RampColors;
  gold: number;
  magic: number;
  magicBright: number;
  shadowSolid: number;
}

export const DEFAULT_MANNEQUIN_PALETTE: MannequinPaletteSpec = {
  outline: 0x141820ff,
  skin: [0x7c4a3aff, 0xb87654ff, 0xe8b48aff, 0xfce0c2ff],
  tunic: [0x1b2e26ff, 0x295240ff, 0x3f7d5cff, 0x6ee7b7ff],
  hood: [0x141820ff, 0x1c2742ff, 0x2f4574ff, 0x7aa6e0ff],
  boots: [0x2a1810ff, 0x422414ff, 0x7c441dff, 0xc47b27ff],
  steel: [0x242c3aff, 0x3b475cff, 0x94a3b8ff, 0xf1f5f9ff],
  scarf: [0x3f1b24ff, 0x7a2b38ff, 0xc2495bff, 0xf472b6ff],
  wood: [0x2a1810ff, 0x4a2c2aff, 0x7c4a3aff, 0xc47b27ff],
  gold: 0xfbbf24ff,
  magic: 0x6ee7b7ff,
  magicBright: 0xfef08aff,
  shadowSolid: 0x1c2432ff,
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
  version: 1,
  targetSize: 64,
  headProportions: 3.6,
  pivotPx: { x: 32, y: 58 },
  groundY: 58,
  limbs: {
    thighLen: 7.5,
    shinLen: 7.5,
    upperArmLen: 6.5,
    forearmLen: 6.0,
    walkStridePx: 11,
    walkLiftPx: 4,
  },
  layers: [...MANNEQUIN_LAYERS],
  grips: {
    idle: {
      id: 'idle',
      label: 'Thả lỏng / Kiếm hạ',
      nearArmAngleDeg: 10,
      farArmAngleDeg: -8,
      weaponAngleDeg: 18,
      socketOffsetSide: { x: 3, y: 9 },
      socketOffsetFront: { x: 1, y: 10 },
    },
    'grip-rod': {
      id: 'grip-rod',
      label: 'Cầm trượng / Giáo thẳng',
      nearArmAngleDeg: -22,
      farArmAngleDeg: -6,
      weaponAngleDeg: -4,
      socketOffsetSide: { x: 6, y: 2 },
      socketOffsetFront: { x: 1, y: 2 },
    },
    'grip-angled': {
      id: 'grip-angled',
      label: 'Thủ kiếm nghiêng 40°',
      nearArmAngleDeg: -32,
      farArmAngleDeg: 18,
      weaponAngleDeg: -42,
      socketOffsetSide: { x: 5, y: 3 },
      socketOffsetFront: { x: 2, y: 5 },
    },
    carry: {
      id: 'carry',
      label: 'Bưng hòm / Đèn lồng',
      nearArmAngleDeg: -62,
      farArmAngleDeg: -58,
      weaponAngleDeg: 0,
      socketOffsetSide: { x: 5, y: 6 },
      socketOffsetFront: { x: 0, y: 6 },
    },
    cast: {
      id: 'cast',
      label: 'Thi triển phép',
      nearArmAngleDeg: -95,
      farArmAngleDeg: 22,
      weaponAngleDeg: -25,
      socketOffsetSide: { x: 3, y: 2 },
      socketOffsetFront: { x: -1, y: -3 },
    },
    guard: {
      id: 'guard',
      label: 'Khiên phòng thủ',
      nearArmAngleDeg: -55,
      farArmAngleDeg: -42,
      weaponAngleDeg: -68,
      socketOffsetSide: { x: 2, y: 1 },
      socketOffsetFront: { x: 3, y: 2 },
    },
  } satisfies Record<HandGripPose, HandGripDescriptor>,
} as const;

export interface MannequinRenderParams {
  dir: RigDirection;
  handGrip?: HandGripPose;
  bobY?: number;
  stridePhase?: number;
  armSwingDeg?: number;
  weaponAngleDeg?: number;
  secondaryLagX?: number;
  secondaryLagY?: number;
  binaryShadow?: boolean;
  palette?: MannequinPaletteSpec;
}

export type LayeredMannequinBuffers = Record<MannequinLayerName, Uint32Array>;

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
      } else {
        // Core solid oval with crisp 50% checker rim (100% binary alpha 0 or 255).
        if (d <= 0.68 || ((x + y) & 1) === 0) {
          setPx(buf, w, h, x, y, solidColor);
        }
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
        const px = Math.round(cx + ox);
        const py = Math.round(cy + oy);
        const lightDot = ox * -0.707 + oy * -0.707;
        const col = lightDot > radius * 0.25 ? hiColor : lightDot < -radius * 0.28 ? shadowColor : fillColor;
        setPx(buf, w, h, px, py, col);
      }
    }
  }
}

function buildHeadPart(
  scale: number,
  dir: RigDirection,
  pal: MannequinPaletteSpec,
): { img: Img; pivotX: number; pivotY: number } {
  const s = (n: number) => Math.max(1, Math.round(n * scale));
  const pw = Math.max(18, Math.round(24 * scale));
  const ph = Math.max(18, Math.round(24 * scale));
  const img = new Img(pw, ph);
  const b = img.data;
  const cx = Math.floor(pw / 2);
  const topY = s(3);
  const craniumW = s(15);
  const craniumH = s(15);
  const faceX = cx - Math.floor(craniumW / 2);

  // Sculpted rounded cranium shaded toward upper-left.
  const headPoly: Point[] =
    dir === 'right'
      ? [
          { x: cx - s(5), y: topY + s(1) },
          { x: cx + s(5), y: topY + s(1) },
          { x: cx + s(7), y: topY + s(5) },
          { x: cx + s(7), y: topY + s(12) },
          { x: cx + s(3), y: topY + s(15) },
          { x: cx - s(4), y: topY + s(15) },
          { x: cx - s(7), y: topY + s(11) },
          { x: cx - s(7), y: topY + s(5) },
        ]
      : dir === 'left'
        ? [
            { x: cx - s(5), y: topY + s(1) },
            { x: cx + s(5), y: topY + s(1) },
            { x: cx + s(7), y: topY + s(5) },
            { x: cx + s(7), y: topY + s(11) },
            { x: cx + s(4), y: topY + s(15) },
            { x: cx - s(3), y: topY + s(15) },
            { x: cx - s(7), y: topY + s(12) },
            { x: cx - s(7), y: topY + s(5) },
          ]
        : [
            { x: cx - s(5), y: topY + s(1) },
            { x: cx + s(5), y: topY + s(1) },
            { x: cx + s(7), y: topY + s(4) },
            { x: cx + s(7), y: topY + s(12) },
            { x: cx + s(4), y: topY + s(15) },
            { x: cx - s(4), y: topY + s(15) },
            { x: cx - s(7), y: topY + s(12) },
            { x: cx - s(7), y: topY + s(4) },
          ];

  fillPolygon(b, pw, ph, headPoly, pal.skin[2]);
  shadeForm(b, pw, ph, {
    shape: 'sphere',
    x: faceX,
    y: topY,
    w: craniumW,
    h: craniumH,
    ramp: pal.skin,
    onlyExistingOpaque: true,
    light: { x: -0.707, y: -0.707 },
  });

  // Hood / hair crown + side framing, ALWAYS shaded toward fixed upper-left (-0.707, -0.707).
  const hoodBuf = new Uint32Array(pw * ph);
  const hoodCap: Point[] =
    dir === 'up'
      ? [
          { x: cx - s(6), y: topY },
          { x: cx + s(6), y: topY },
          { x: cx + s(8), y: topY + s(5) },
          { x: cx + s(8), y: topY + s(14) },
          { x: cx + s(5), y: topY + s(16) },
          { x: cx - s(5), y: topY + s(16) },
          { x: cx - s(8), y: topY + s(14) },
          { x: cx - s(8), y: topY + s(5) },
        ]
      : dir === 'down'
        ? [
            { x: cx - s(6), y: topY },
            { x: cx + s(6), y: topY },
            { x: cx + s(8), y: topY + s(4) },
            { x: cx + s(8), y: topY + s(9) },
            { x: cx + s(5), y: topY + s(6) },
            { x: cx, y: topY + s(7) },
            { x: cx - s(5), y: topY + s(6) },
            { x: cx - s(8), y: topY + s(9) },
            { x: cx - s(8), y: topY + s(4) },
          ]
        : dir === 'right'
          ? [
              { x: cx - s(6), y: topY },
              { x: cx + s(6), y: topY },
              { x: cx + s(7), y: topY + s(5) },
              { x: cx + s(1), y: topY + s(6) },
              { x: cx - s(2), y: topY + s(11) },
              { x: cx - s(3), y: topY + s(15) },
              { x: cx - s(8), y: topY + s(13) },
              { x: cx - s(8), y: topY + s(4) },
            ]
          : [
              { x: cx - s(6), y: topY },
              { x: cx + s(6), y: topY },
              { x: cx + s(8), y: topY + s(4) },
              { x: cx + s(8), y: topY + s(13) },
              { x: cx + s(3), y: topY + s(15) },
              { x: cx + s(2), y: topY + s(11) },
              { x: cx - s(1), y: topY + s(6) },
              { x: cx - s(7), y: topY + s(5) },
            ];
  fillPolygon(hoodBuf, pw, ph, hoodCap, pal.hood[2]);
  shadeForm(hoodBuf, pw, ph, {
    shape: 'sphere',
    x: cx - s(8),
    y: topY,
    w: s(16),
    h: s(16),
    ramp: pal.hood,
    onlyExistingOpaque: true,
    light: { x: -0.707, y: -0.707 },
  });
  for (let i = 0; i < b.length; i++) {
    if ((hoodBuf[i] & 255) > 0) b[i] = hoodBuf[i];
  }

  // Expressive eyes & brow accents
  const eyeY = topY + s(9);
  if (dir === 'down') {
    rectFill(b, pw, ph, cx - s(4), eyeY, Math.max(1, s(2)), Math.max(2, s(2)), pal.outline);
    rectFill(b, pw, ph, cx + s(2), eyeY, Math.max(1, s(2)), Math.max(2, s(2)), pal.outline);
    setPx(b, pw, ph, cx - s(4), eyeY, pal.hood[3]);
    setPx(b, pw, ph, cx + s(2), eyeY, pal.hood[3]);
    // Nose & chin shadow
    setPx(b, pw, ph, cx, eyeY + s(3), pal.skin[1]);
  } else if (dir === 'right') {
    rectFill(b, pw, ph, cx + s(3), eyeY, Math.max(1, s(2)), Math.max(2, s(2)), pal.outline);
    setPx(b, pw, ph, cx + s(3), eyeY, pal.hood[3]);
  } else if (dir === 'left') {
    rectFill(b, pw, ph, cx - s(5), eyeY, Math.max(1, s(2)), Math.max(2, s(2)), pal.outline);
    setPx(b, pw, ph, cx - s(5), eyeY, pal.hood[3]);
  } else {
    // Hood fold seam highlight on back
    drawCleanStroke(b, pw, ph, [{ x: cx - s(3), y: topY + s(5) }, { x: cx, y: topY + s(11) }], pal.hood[3]);
  }

  applySelout(b, pw, ph, {
    light: { x: -0.707, y: -0.707 },
    darkColor: pal.outline,
    midColor: 0x1e293bff,
  });

  return { img, pivotX: cx, pivotY: topY + craniumH };
}

function buildTorsoPart(
  scale: number,
  dir: RigDirection,
  secondaryLagX: number,
  secondaryLagY: number,
  pal: MannequinPaletteSpec,
): { img: Img; pivotX: number; pivotY: number } {
  const s = (n: number) => Math.max(1, Math.round(n * scale));
  const pw = Math.max(20, Math.round(28 * scale));
  const ph = Math.max(18, Math.round(24 * scale));
  const img = new Img(pw, ph);
  const b = img.data;
  const cx = Math.floor(pw / 2);
  const topY = s(3);
  const halfShoulder = dir === 'left' || dir === 'right' ? s(6) : s(8);
  const halfWaist = dir === 'left' || dir === 'right' ? s(5) : s(6);
  const torsoH = s(15);

  const torsoPoly: Point[] = [
    { x: cx - halfShoulder, y: topY },
    { x: cx + halfShoulder, y: topY },
    { x: cx + halfShoulder - s(1), y: topY + s(6) },
    { x: cx + halfWaist, y: topY + s(11) },
    { x: cx + halfWaist + s(1), y: topY + torsoH },
    { x: cx - halfWaist - s(1), y: topY + torsoH },
    { x: cx - halfWaist, y: topY + s(11) },
    { x: cx - halfShoulder + s(1), y: topY + s(6) },
  ];
  fillPolygon(b, pw, ph, torsoPoly, pal.tunic[2]);
  shadeForm(b, pw, ph, {
    shape: 'cylinder-v',
    x: cx - halfShoulder,
    y: topY,
    w: halfShoulder * 2 + 1,
    h: torsoH + 1,
    ramp: pal.tunic,
    onlyExistingOpaque: true,
    light: { x: -0.707, y: -0.707 },
  });

  // Belt & brass buckle
  const beltY = topY + s(9);
  const beltH = Math.max(2, s(3));
  for (let y = beltY; y < beltY + beltH; y++) {
    for (let x = cx - halfWaist; x <= cx + halfWaist; x++) {
      if ((b[y * pw + x] & 255) > 0) {
        b[y * pw + x] = y === beltY ? pal.boots[2] : pal.boots[1];
      }
    }
  }
  if (dir === 'down') {
    rectFill(b, pw, ph, cx - s(1), beltY, Math.max(2, s(3)), beltH, pal.gold);
  } else if (dir === 'right') {
    rectFill(b, pw, ph, cx + halfWaist - s(2), beltY, Math.max(2, s(2)), beltH, pal.gold);
  } else if (dir === 'left') {
    rectFill(b, pw, ph, cx - halfWaist, beltY, Math.max(2, s(2)), beltH, pal.gold);
  }

  // Scarf collar + 1-frame-lagged secondary follow-through tail
  const lagX = Math.round(secondaryLagX * scale);
  const lagY = Math.round(secondaryLagY * scale);
  const collarY = topY + s(1);
  for (let x = cx - s(4); x <= cx + s(4); x++) {
    setPx(b, pw, ph, x, collarY, pal.scarf[3]);
    setPx(b, pw, ph, x, collarY + 1, pal.scarf[2]);
  }
  if (dir !== 'down') {
    const tailBaseX = dir === 'right' ? cx - s(4) : dir === 'left' ? cx + s(3) : cx;
    drawCleanStroke(
      b,
      pw,
      ph,
      [
        { x: tailBaseX, y: collarY + s(1) },
        { x: tailBaseX + lagX, y: collarY + s(5) + lagY },
        { x: tailBaseX + lagX * 2, y: collarY + s(8) + lagY },
      ],
      pal.scarf[2],
      { brushSize: Math.max(2, s(2)) },
    );
    setPx(b, pw, ph, tailBaseX + lagX, collarY + s(5) + lagY, pal.scarf[3]);
  }

  applySelout(b, pw, ph, {
    light: { x: -0.707, y: -0.707 },
    darkColor: pal.outline,
    midColor: 0x1e293bff,
  });

  return { img, pivotX: cx, pivotY: topY + s(6) };
}

function buildBootPart(
  scale: number,
  pal: MannequinPaletteSpec,
  facingSign: 1 | -1 | 0,
): { img: Img; pivotX: number; pivotY: number } {
  const s = (n: number) => Math.max(1, Math.round(n * scale));
  const pw = Math.max(10, Math.round(14 * scale));
  const ph = Math.max(10, Math.round(12 * scale));
  const img = new Img(pw, ph);
  const b = img.data;
  const cx = Math.floor(pw / 2);
  const soleY = ph - s(2);
  const cuffTop = Math.max(2, soleY - s(5));

  // Boot cuff + vamp
  rectFill(b, pw, ph, cx - s(2), cuffTop, s(4), s(4), pal.boots[2]);
  rectFill(b, pw, ph, cx - s(2), cuffTop, s(2), 1, pal.boots[3]);
  // Toe extending toward facing direction, resting cleanly on soleY
  if (facingSign > 0) {
    rectFill(b, pw, ph, cx - s(2), soleY - s(2), s(6), s(3), pal.boots[2]);
    rectFill(b, pw, ph, cx - s(1), soleY - s(2), s(4), 1, pal.boots[3]);
    rectFill(b, pw, ph, cx - s(2), soleY, s(6), 1, pal.boots[1]);
  } else if (facingSign < 0) {
    rectFill(b, pw, ph, cx - s(3), soleY - s(2), s(6), s(3), pal.boots[2]);
    rectFill(b, pw, ph, cx - s(3), soleY - s(2), s(4), 1, pal.boots[3]);
    rectFill(b, pw, ph, cx - s(3), soleY, s(6), 1, pal.boots[1]);
  } else {
    rectFill(b, pw, ph, cx - s(2), soleY - s(2), s(5), s(3), pal.boots[2]);
    rectFill(b, pw, ph, cx - s(2), soleY - s(2), s(3), 1, pal.boots[3]);
    rectFill(b, pw, ph, cx - s(2), soleY, s(5), 1, pal.boots[1]);
  }

  applySelout(b, pw, ph, {
    light: { x: -0.707, y: -0.707 },
    darkColor: pal.outline,
    midColor: 0x1e293bff,
  });

  // Pivot sits right at bottom center of sole so stance phase pins strictly onto groundY.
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
  const rad = Math.max(1.7, 2.2 * scale);
  // Draw trouser thigh (hip -> knee) and shin (knee -> ankle above sole)
  const ankle: Vec2 = { x: foot.x, y: foot.y - Math.max(2, Math.round(2 * scale)) };
  drawCapsuleSegment(buf, w, h, hip, ik.joint, rad, pal.tunic[1], pal.tunic[2], pal.tunic[0]);
  drawCapsuleSegment(buf, w, h, ik.joint, ankle, Math.max(1.5, 1.9 * scale), pal.tunic[0], pal.tunic[1], pal.outline);
  applySelout(buf, w, h, {
    light: { x: -0.707, y: -0.707 },
    darkColor: pal.outline,
    midColor: 0x1e293bff,
  });

  const boot = buildBootPart(scale, pal, facingSign);
  const ankleTilt = foot.y < hip.y + thighL + shinL - 1.5 ? (ik.lowerAngleDeg - 90) * 0.35 : 0;
  blitPartRotated(buf, w, h, boot.img, boot.pivotX, boot.pivotY, foot.x, foot.y, ankleTilt);
}

function buildArmPart(
  scale: number,
  lengthPx: number,
  hasBuckler: boolean,
  pal: MannequinPaletteSpec,
): { img: Img; pivotX: number; pivotY: number } {
  const s = (n: number) => Math.max(1, Math.round(n * scale));
  const pw = Math.max(12, Math.round(16 * scale));
  const ph = Math.max(14, Math.round((lengthPx + 7) * scale));
  const img = new Img(pw, ph);
  const b = img.data;
  const cx = Math.floor(pw / 2);
  const topY = s(3);
  const handY = topY + Math.max(6, Math.round(lengthPx * scale));

  // Sleeve upper arm
  drawCapsuleSegment(
    b,
    pw,
    ph,
    { x: cx, y: topY },
    { x: cx, y: topY + Math.round((handY - topY) * 0.55) },
    Math.max(1.6, 2.2 * scale),
    pal.tunic[2],
    pal.tunic[3],
    pal.tunic[1],
  );
  // Forearm + gloved hand
  drawCapsuleSegment(
    b,
    pw,
    ph,
    { x: cx, y: topY + Math.round((handY - topY) * 0.55) },
    { x: cx, y: handY },
    Math.max(1.5, 2.0 * scale),
    pal.skin[2],
    pal.skin[3],
    pal.skin[1],
  );
  rectFill(b, pw, ph, cx - s(1), handY - s(1), s(3), s(3), pal.skin[2]);

  if (hasBuckler) {
    // Small round ranger buckler with upper-left highlight on forearm
    const bx = cx - s(3);
    const by = topY + Math.round((handY - topY) * 0.7) - s(3);
    const bw = Math.max(5, s(7));
    shadeForm(b, pw, ph, {
      shape: 'sphere',
      x: bx,
      y: by,
      w: bw,
      h: bw,
      ramp: pal.steel,
      light: { x: -0.707, y: -0.707 },
    });
    setPx(b, pw, ph, cx, by + Math.floor(bw / 2), pal.gold);
  }

  applySelout(b, pw, ph, {
    light: { x: -0.707, y: -0.707 },
    darkColor: pal.outline,
    midColor: 0x1e293bff,
  });

  return { img, pivotX: cx, pivotY: topY };
}

function buildWeaponOrPropPart(
  scale: number,
  grip: HandGripPose,
  dir: RigDirection,
  pal: MannequinPaletteSpec,
): { img: Img; pivotX: number; pivotY: number } {
  const s = (n: number) => Math.max(1, Math.round(n * scale));
  const pw = Math.max(16, Math.round(24 * scale));
  const ph = Math.max(16, Math.round(24 * scale));
  const img = new Img(pw, ph);
  const b = img.data;
  const cx = Math.floor(pw / 2);
  const cy = Math.floor(ph / 2);

  if (grip === 'carry') {
    // Carried brass-trimmed supply crate
    const cw = Math.max(6, s(9));
    const ch = Math.max(5, s(7));
    shadeForm(b, pw, ph, {
      shape: 'box',
      x: cx - Math.floor(cw / 2),
      y: cy - Math.floor(ch / 2),
      w: cw,
      h: ch,
      ramp: pal.wood,
      light: { x: -0.707, y: -0.707 },
    });
    rectFill(b, pw, ph, cx - Math.floor(cw / 2), cy, cw, 1, pal.gold);
  } else if (grip === 'cast') {
    // Glowing emerald/gold arcane focus spark
    shadeForm(b, pw, ph, {
      shape: 'sphere',
      x: cx - s(3),
      y: cy - s(3),
      w: Math.max(5, s(7)),
      h: Math.max(5, s(7)),
      ramp: [pal.tunic[1], pal.tunic[2], pal.magic, pal.magicBright],
      light: { x: -0.707, y: -0.707 },
    });
    setPx(b, pw, ph, cx - s(4), cy - s(2), pal.magicBright);
    setPx(b, pw, ph, cx + s(4), cy - s(3), pal.magic);
  } else if (grip === 'grip-rod') {
    // Tall oak staff with glowing amber orb
    const shaftTop = cy - s(9);
    const shaftBot = cy + s(9);
    rectFill(b, pw, ph, cx - Math.floor(s(2) / 2), shaftTop + s(3), Math.max(2, s(2)), shaftBot - shaftTop - s(3), pal.wood[2]);
    setPx(b, pw, ph, cx - Math.floor(s(2) / 2), shaftTop + s(4), pal.wood[3]);
    shadeForm(b, pw, ph, {
      shape: 'sphere',
      x: cx - s(2),
      y: shaftTop,
      w: Math.max(4, s(5)),
      h: Math.max(4, s(5)),
      ramp: [pal.boots[1], pal.boots[2], pal.gold, pal.magicBright],
      light: { x: -0.707, y: -0.707 },
    });
  } else {
    // Sword blade + crossguard (oriented cleanly; rotated via RotSprite by pose angle)
    const dirFlip = dir === 'left' ? -1 : 1;
    const tipY = cy - s(10);
    const hiltY = cy + s(2);
    rectFill(b, pw, ph, cx, tipY, 1, hiltY - tipY, pal.steel[3]);
    rectFill(b, pw, ph, cx + dirFlip, tipY + s(1), 1, hiltY - tipY - s(1), pal.steel[2]);
    // Crossguard + pommel
    rectFill(b, pw, ph, cx - s(2), hiltY, s(5), Math.max(2, s(2)), pal.gold);
    rectFill(b, pw, ph, cx, hiltY + s(2), Math.max(1, s(2)), s(3), pal.boots[2]);
    return { img, pivotX: cx, pivotY: hiltY + s(1) };
  }

  applySelout(b, pw, ph, {
    light: { x: -0.707, y: -0.707 },
    darkColor: pal.outline,
    midColor: 0x1e293bff,
  });
  return { img, pivotX: cx, pivotY: cy };
}

/**
 * Renders the 2D Modular Mannequin across all 8 canonical layers for a single frame/direction.
 * Uses analytic 2-Bone IK (legs + arms), RotSprite rotation, 1-frame secondary lag,
 * fixed upper-left lighting, and non-mirror Left vs Right weapon/buckler swapping.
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
  const binaryShadow = params.binaryShadow ?? true;
  const lagX = params.secondaryLagX ?? 0;
  const lagY = params.secondaryLagY ?? 0;

  const out: LayeredMannequinBuffers = {
    shadow: new Uint32Array(w * h),
    'far-leg': new Uint32Array(w * h),
    'near-leg': new Uint32Array(w * h),
    torso: new Uint32Array(w * h),
    'far-arm': new Uint32Array(w * h),
    head: new Uint32Array(w * h),
    'near-arm': new Uint32Array(w * h),
    'weapon-socket': new Uint32Array(w * h),
  };

  const cx = Math.floor(w / 2);
  const groundY = Math.round(MANNEQUIN_RIG_SPEC.groundY * scale);
  const hipBaseY = groundY - s(13) + bobY;
  const torsoPivotY = hipBaseY - s(9);
  const headNeckY = hipBaseY - s(14);
  const shoulderY = hipBaseY - s(13);

  // 1. Ground shadow (anchored on ground plane, invariant to bob)
  drawGroundShadow(out.shadow, w, h, cx, groundY + s(1), s(11), s(3), binaryShadow, pal.shadowSolid);

  // 2. Legs via 2-Bone IK + Stance Lock + RotSprite boot rotation
  const phase = params.stridePhase;
  const thighL = MANNEQUIN_RIG_SPEC.limbs.thighLen * scale;
  const shinL = MANNEQUIN_RIG_SPEC.limbs.shinLen * scale;

  if (params.dir === 'down' || params.dir === 'up') {
    const leftHip: Vec2 = { x: cx - s(4), y: hipBaseY };
    const rightHip: Vec2 = { x: cx + s(4), y: hipBaseY };
    const liftA = phase !== undefined ? Math.max(0, Math.round(Math.sin(phase * Math.PI * 2) * s(3))) : 0;
    const liftB = phase !== undefined ? Math.max(0, Math.round(Math.sin(((phase + 0.5) % 1) * Math.PI * 2) * s(3))) : 0;
    const targetA: Vec2 = { x: leftHip.x, y: groundY - liftA };
    const targetB: Vec2 = { x: rightHip.x, y: groundY - liftB };
    drawArticulatedIKLeg(out['far-leg'], w, h, leftHip, targetA, thighL, shinL, 1, scale, pal, 0);
    drawArticulatedIKLeg(out['near-leg'], w, h, rightHip, targetB, thighL, shinL, -1, scale, pal, 0);
  } else {
    const dirSign: 1 | -1 = params.dir === 'right' ? 1 : -1;
    const bendDir: 1 | -1 = dirSign > 0 ? -1 : 1;
    const stride = MANNEQUIN_RIG_SPEC.limbs.walkStridePx * scale;
    const lift = MANNEQUIN_RIG_SPEC.limbs.walkLiftPx * scale;
    const nearPhase = phase ?? 0.15;
    const farPhase = phase !== undefined ? (phase + 0.5) % 1 : 0.65;

    const hipNear: Vec2 = { x: cx + dirSign * s(1), y: hipBaseY };
    const hipFar: Vec2 = { x: cx - dirSign * s(1), y: hipBaseY };
    const footNear = computeWalkFootTarget({ phase: nearPhase, hipX: hipNear.x, groundY, stridePx: stride, liftPx: lift, dirSign });
    const footFar = computeWalkFootTarget({ phase: farPhase, hipX: hipFar.x, groundY, stridePx: stride, liftPx: lift, dirSign });

    drawArticulatedIKLeg(out['far-leg'], w, h, hipFar, footFar, thighL, shinL, bendDir, scale, pal, dirSign);
    drawArticulatedIKLeg(out['near-leg'], w, h, hipNear, footNear, thighL, shinL, bendDir, scale, pal, dirSign);
  }

  // 3. Torso (with 1-frame-lagged scarf trail)
  const torsoPart = buildTorsoPart(scale, params.dir, lagX, lagY, pal);
  blitPartRotated(out.torso, w, h, torsoPart.img, torsoPart.pivotX, torsoPart.pivotY, cx, torsoPivotY, 0);

  // 4. Head (independent of weapon hand swap, lit strictly from upper-left)
  const headPart = buildHeadPart(scale, params.dir, pal);
  blitPartRotated(out.head, w, h, headPart.img, headPart.pivotX, headPart.pivotY, cx, headNeckY, 0);

  // 5. Arms & Weapon Socket — TRUE NON-MIRROR synthesis for Left vs Right!
  const swingDeg = params.armSwingDeg ?? 0;
  const armLen = 10;
  const weaponPart = buildWeaponOrPropPart(scale, grip, params.dir, pal);
  const weaponRot = params.weaponAngleDeg ?? gripSpec.weaponAngleDeg;

  if (params.dir === 'down') {
    // Character's right weapon arm is on viewer-left (cx - 8); left buckler arm is on viewer-right (cx + 8)
    const weaponShoulder: Vec2 = { x: cx - s(8), y: shoulderY };
    const bucklerShoulder: Vec2 = { x: cx + s(8), y: shoulderY };
    const nearAngle = gripSpec.nearArmAngleDeg * 0.4 + swingDeg * 0.5;
    const farAngle = -gripSpec.farArmAngleDeg * 0.3 - swingDeg * 0.5;

    const weaponArm = buildArmPart(scale, armLen, false, pal);
    const bucklerArm = buildArmPart(scale, armLen, true, pal);
    blitPartRotated(out['far-arm'], w, h, bucklerArm.img, bucklerArm.pivotX, bucklerArm.pivotY, bucklerShoulder.x, bucklerShoulder.y, farAngle);
    blitPartRotated(out['near-arm'], w, h, weaponArm.img, weaponArm.pivotX, weaponArm.pivotY, weaponShoulder.x, weaponShoulder.y, nearAngle);

    const wPos: Vec2 = {
      x: weaponShoulder.x + s(gripSpec.socketOffsetFront.x) - Math.round(Math.sin((nearAngle * Math.PI) / 180) * s(armLen)),
      y: weaponShoulder.y + s(gripSpec.socketOffsetFront.y),
    };
    const frontWeaponAngle = grip === 'idle' ? 165 : grip === 'grip-angled' ? 140 : weaponRot;
    blitPartRotated(out['weapon-socket'], w, h, weaponPart.img, weaponPart.pivotX, weaponPart.pivotY, wPos.x, wPos.y, frontWeaponAngle, { cleanCorners: true });
  } else if (params.dir === 'up') {
    // Facing away: weapon arm is on viewer-RIGHT (cx + 8), buckler arm on viewer-LEFT (cx - 8)
    const weaponShoulder: Vec2 = { x: cx + s(8), y: shoulderY };
    const bucklerShoulder: Vec2 = { x: cx - s(8), y: shoulderY };
    const nearAngle = -gripSpec.nearArmAngleDeg * 0.35 - swingDeg * 0.5;
    const farAngle = gripSpec.farArmAngleDeg * 0.35 + swingDeg * 0.5;

    const weaponArm = buildArmPart(scale, armLen, false, pal);
    const bucklerArm = buildArmPart(scale, armLen, true, pal);
    blitPartRotated(out['far-arm'], w, h, bucklerArm.img, bucklerArm.pivotX, bucklerArm.pivotY, bucklerShoulder.x, bucklerShoulder.y, farAngle);
    blitPartRotated(out['near-arm'], w, h, weaponArm.img, weaponArm.pivotX, weaponArm.pivotY, weaponShoulder.x, weaponShoulder.y, nearAngle);

    const wPos: Vec2 = {
      x: weaponShoulder.x + s(gripSpec.socketOffsetFront.x),
      y: weaponShoulder.y + s(gripSpec.socketOffsetFront.y - 4),
    };
    blitPartRotated(out['weapon-socket'], w, h, weaponPart.img, weaponPart.pivotX, weaponPart.pivotY, wPos.x, wPos.y, grip === 'grip-rod' ? 4 : -25, { cleanCorners: true });
  } else if (params.dir === 'right') {
    // Facing RIGHT: Right (weapon) arm is NEAR OVER torso; Left (buckler) arm is FAR BEHIND torso!
    const nearShoulder: Vec2 = { x: cx - s(1), y: shoulderY + s(1) };
    const farShoulder: Vec2 = { x: cx + s(4), y: shoulderY + s(1) };
    const nearAngle = gripSpec.nearArmAngleDeg + swingDeg * 0.65;
    const farAngle = gripSpec.farArmAngleDeg - swingDeg * 0.65;

    const weaponArm = buildArmPart(scale, armLen, false, pal);
    const bucklerArm = buildArmPart(scale, armLen - 1, true, pal);
    blitPartRotated(out['far-arm'], w, h, bucklerArm.img, bucklerArm.pivotX, bucklerArm.pivotY, farShoulder.x, farShoulder.y, farAngle);
    blitPartRotated(out['near-arm'], w, h, weaponArm.img, weaponArm.pivotX, weaponArm.pivotY, nearShoulder.x, nearShoulder.y, nearAngle);

    const reachX = Math.round(-Math.sin((nearAngle * Math.PI) / 180) * s(armLen));
    const reachY = Math.round(Math.cos((nearAngle * Math.PI) / 180) * s(armLen));
    const socketPos: Vec2 = {
      x: nearShoulder.x + reachX + s(gripSpec.socketOffsetSide.x),
      y: nearShoulder.y + reachY + s(gripSpec.socketOffsetSide.y - 9),
    };
    const sideWeaponAngle = grip === 'idle' ? 75 : grip === 'guard' ? 18 : grip === 'grip-angled' ? 52 : weaponRot;
    blitPartRotated(out['weapon-socket'], w, h, weaponPart.img, weaponPart.pivotX, weaponPart.pivotY, socketPos.x, socketPos.y, sideWeaponAngle, { cleanCorners: true });
  } else {
    // Facing LEFT: NON-MIRROR swap! Left (buckler) arm is NEAR OVER torso; Right (weapon) arm is FAR BEHIND torso!
    const nearBucklerShoulder: Vec2 = { x: cx + s(1), y: shoulderY + s(1) };
    const farWeaponShoulder: Vec2 = { x: cx - s(4), y: shoulderY + s(1) };
    const bucklerAngle = -gripSpec.farArmAngleDeg + swingDeg * 0.65;
    const weaponArmAngle = -gripSpec.nearArmAngleDeg - swingDeg * 0.65;

    const bucklerArm = buildArmPart(scale, armLen, true, pal);
    const weaponArm = buildArmPart(scale, armLen - 1, false, pal);
    blitPartRotated(out['far-arm'], w, h, weaponArm.img, weaponArm.pivotX, weaponArm.pivotY, farWeaponShoulder.x, farWeaponShoulder.y, weaponArmAngle);
    blitPartRotated(out['near-arm'], w, h, bucklerArm.img, bucklerArm.pivotX, bucklerArm.pivotY, nearBucklerShoulder.x, nearBucklerShoulder.y, bucklerAngle);

    const reachX = Math.round(-Math.sin((weaponArmAngle * Math.PI) / 180) * s(armLen - 1));
    const reachY = Math.round(Math.cos((weaponArmAngle * Math.PI) / 180) * s(armLen - 1));
    const socketPos: Vec2 = {
      x: farWeaponShoulder.x + reachX - s(gripSpec.socketOffsetSide.x),
      y: farWeaponShoulder.y + reachY + s(gripSpec.socketOffsetSide.y - 9),
    };
    const leftWeaponAngle = grip === 'idle' ? -75 : grip === 'guard' ? -18 : grip === 'grip-angled' ? -52 : -weaponRot;
    blitPartRotated(out['weapon-socket'], w, h, weaponPart.img, weaponPart.pivotX, weaponPart.pivotY, socketPos.x, socketPos.y, leftWeaponAngle, { cleanCorners: true });
  }

  return out;
}
