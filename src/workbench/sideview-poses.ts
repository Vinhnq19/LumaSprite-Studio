import type { RigDirection } from '../rig/mannequin.ts';
import { identity, isScultaLoop, joint, multiply, rotation, solveLeg, transform, translation, trs } from './sculta-rasterizer.ts';
import type { KnightPose, KnightPoseOptions, Mat4, ScultaActionPreset, Vec3 } from './sculta-rasterizer.ts';
import type { TaperedSmearSpec } from './sideview-smear.ts';

export type HeadPoseState = 'idle' | 'run' | 'windup' | 'impact' | 'air' | 'hurt' | 'death';
export type BodyPoseState = 'upright' | 'lean' | 'lunge' | 'overhead' | 'recoil' | 'prone';
export type CapePoseState = 'rest' | 'sway' | 'run' | 'coil' | 'snap' | 'dash' | 'fall';

export interface SideviewSmearSpec {
  startDeg: number;
  endDeg: number;
  outerRadius: number;
  thickness: number;
  forwardX: number;
  forwardY: number;
  tone?: 'slash' | 'dash';
}

export interface SideviewPoseMeta {
  headState?: HeadPoseState;
  bodyState?: BodyPoseState;
  capeState?: CapePoseState;
  phaseFrame?: number;
  taperSmear?: TaperedSmearSpec;
  durationMs: number;
  hipY: number;
  smear?: SideviewSmearSpec;
  headOffset?: [number, number];
  weaponStyle?: 'broadsword' | 'none';
  dustContact?: boolean;
}

interface Keyframe extends SideviewPoseMeta {
  lean?: number;
  crouch?: number;
  forward?: number;
  feet?: [number, number];
  lift?: [number, number];
  arms?: [number, number];
  sword?: number;
  cape?: number;
  fallOver?: number;
}

const stance = { hipY: 0, feet: [0.14, -0.14], arms: [-12, 24], sword: 144 } satisfies Partial<Keyframe>;
const idle = { ...stance, durationMs: 145 };
const windup = { ...stance, durationMs: 95, sword: -75 };
const stride = { durationMs: 85, hipY: 0, lean: -30, crouch: 0.08, forward: 0.07, sword: -152 };
const sprint = { ...stride, durationMs: 65, lean: -38, cape: -38, sword: -160 };
const slash: SideviewSmearSpec = {
  startDeg: -162, endDeg: 28, outerRadius: 25, thickness: 10, forwardX: 1, forwardY: 3,
};
const finisher: SideviewSmearSpec = {
  startDeg: -168, endDeg: -8, outerRadius: 27, thickness: 10, forwardX: 2, forwardY: 1,
};

const taperSlash: TaperedSmearSpec = {
  profile: 'cleave', sweepExtendPx: 3.5, peakWidthPx: 11, sweepDeg: -162, squashX: 0.96, squashY: 0.62, tailBreakup: false, sparks: false,
};
const taperSlashFollow: TaperedSmearSpec = {
  profile: 'cleave', sweepExtendPx: 3.5, peakWidthPx: 4.5, sweepDeg: -162, squashX: 0.96, squashY: 0.62, tailBreakup: true, sparks: false,
};
const taperFinisher: TaperedSmearSpec = {
  sweepExtendPx: 5.5, peakWidthPx: 11.5, sweepDeg: 152, squashX: 1.08, squashY: 0.62, cornerSharpness: 0.84, tailBreakup: true, sparks: false,
};
const taperFinisherFollow: TaperedSmearSpec = {
  sweepExtendPx: 2.5, peakWidthPx: 5, sweepDeg: 118, squashX: 1.04, squashY: 0.60, tailBreakup: true, sparks: false,
};

function poseStates(
  keys: readonly Keyframe[], headState: HeadPoseState, bodyState: BodyPoseState, capeState: CapePoseState,
): Keyframe[] {
  return keys.map((key, phaseFrame) => ({ headState, bodyState, capeState, ...key, phaseFrame }));
}

const attack = poseStates([
  { ...windup, crouch: 0.04, feet: [-0.14, 0.14], arms: [-20, 48], sword: -78 },
  { ...windup, durationMs: 90, lean: 8, crouch: 0.14, feet: [-0.36, 0.40], lift: [0.07, 0], arms: [-18, 118], sword: -122, cape: 8 },
  { ...windup, lean: 16, crouch: 0.14, feet: [-0.38, 0.40], arms: [-34, 134], sword: -144, cape: 16 },
  { ...windup, durationMs: 100, lean: 24, crouch: 0.19, feet: [-0.46, 0.48], arms: [-46, 150], sword: -166, cape: 22 },
  { ...windup, durationMs: 90, lean: 20, crouch: 0.20, feet: [-0.46, 0.48], arms: [-48, 152], sword: -168, cape: 20 },
  { ...windup, durationMs: 65, lean: -38, crouch: 0.21, bodyState: 'lunge', capeState: 'snap', headState: 'impact', taperSmear: taperSlash, forward: 0.04, feet: [-0.48, 0.48], arms: [38, -94], sword: 16, cape: -34, headOffset: [1, 1], smear: slash },
  { ...windup, durationMs: 70, lean: -30, crouch: 0.17, bodyState: 'lunge', capeState: 'snap', headState: 'impact', taperSmear: taperSlashFollow, forward: 0.04, feet: [-0.40, 0.42], arms: [28, -76], sword: 26, cape: -26, headOffset: [1, 1], smear: { ...slash, startDeg: -75, endDeg: 48, outerRadius: 23, thickness: 7 } },
  { ...windup, durationMs: 85, lean: -6, crouch: 0.11, bodyState: 'recoil', capeState: 'sway', feet: [-0.28, 0.28], arms: [16, -36], sword: 12 },
  { ...windup, lean: 14, crouch: 0.14, feet: [-0.40, 0.42], arms: [-26, 90], sword: -116, cape: 14 },
  { ...windup, durationMs: 65, lean: 18, crouch: 0.18, forward: 0.04, feet: [-0.48, 0.48], arms: [-22, 132], sword: -138, cape: -24, headOffset: [0, 0], headState: 'impact', bodyState: 'overhead', capeState: 'snap', taperSmear: taperFinisher, smear: finisher },
  { ...windup, durationMs: 75, lean: 8, crouch: 0.15, forward: 0.05, feet: [-0.44, 0.44], arms: [-16, 138], sword: -148, cape: -28, headOffset: [1, 0], headState: 'impact', bodyState: 'overhead', capeState: 'snap', taperSmear: taperFinisherFollow, smear: { ...finisher, startDeg: -130, endDeg: 18, outerRadius: 24, thickness: 7 } },
  { ...stance, durationMs: 105, lean: -3, cape: -7, headState: 'idle', bodyState: 'upright', capeState: 'sway' },
], 'windup', 'recoil', 'coil');

export const SIDEVIEW_KEYFRAMES = {
  idle: poseStates([
    { ...idle, lean: 2, crouch: 0.02, capeState: 'rest' },
    { ...idle, lean: 0, crouch: 0.035, arms: [-14, 25], cape: -4, headOffset: [0, -1] },
    { ...idle, lean: -2, crouch: 0.045, arms: [-16, 26], sword: 152, cape: -7, headOffset: [0, -1] },
    { ...idle, lean: -1, crouch: 0.04, arms: [-14, 25], sword: 150, cape: -8 },
    { ...idle, lean: 1, crouch: 0.03, arms: [-12, 23], cape: -4 },
    { ...idle, lean: 3, crouch: 0.025, arms: [-10, 22], cape: 1 },
  ], 'idle', 'upright', 'sway'),
  run: poseStates([
    { ...stride, capeState: 'run', lean: -36, crouch: 0.12, feet: [-0.36, 0.38], lift: [0.14, 0], arms: [-32, 46], dustContact: true, cape: -24, sword: -118, headOffset: [1, 0] },
    { ...stride, capeState: 'snap', lean: -38, hipY: 0.09, crouch: 0.10, feet: [-0.38, 0.18], lift: [0.10, 0], arms: [-14, 28], cape: -34, sword: -116, headOffset: [1, 1] },
    { ...stride, capeState: 'sway', lean: -34, hipY: 0.12, crouch: 0.06, feet: [-0.14, -0.14], lift: [0.22, 0], arms: [16, -18], cape: -42, sword: -112, headOffset: [1, 0] },
    { ...stride, capeState: 'run', lean: -36, crouch: 0.11, feet: [0.22, -0.34], lift: [0.12, 0], arms: [34, -44], dustContact: true, cape: -28, sword: -106, headOffset: [1, 1] },
    { ...stride, capeState: 'run', lean: -36, crouch: 0.12, feet: [0.38, -0.36], lift: [0, 0.14], arms: [30, -34], dustContact: true, cape: -22, sword: -110, headOffset: [1, 0] },
    { ...stride, capeState: 'snap', lean: -38, hipY: 0.09, crouch: 0.10, feet: [0.18, -0.38], lift: [0, 0.10], arms: [18, -22], cape: -32, sword: -114, headOffset: [1, 1] },
    { ...stride, capeState: 'sway', lean: -34, hipY: 0.12, crouch: 0.06, feet: [-0.14, -0.14], lift: [0, 0.22], arms: [-16, 12], cape: -40, sword: -118, headOffset: [1, 0] },
    { ...stride, capeState: 'run', lean: -36, crouch: 0.11, feet: [-0.34, 0.22], lift: [0, 0.12], arms: [-28, 34], dustContact: true, cape: -30, sword: -120, headOffset: [1, 1] },
  ], 'run', 'lean', 'run'),
  attack,
  slash: [0, 3, 5, 6, 7, 11].map((index, phaseFrame) => ({ ...attack[index], phaseFrame })),
  jump: poseStates([
    { ...stance, durationMs: 90, crouch: 0.14, lean: -12, arms: [24, 15] },
    { ...stride, durationMs: 90, hipY: 0.17, feet: [-0.15, 0.14], lift: [0, 0.13], arms: [-40, -24], cape: 12 },
    { ...stride, durationMs: 110, hipY: 0.32, feet: [-0.09, 0.11], lift: [0.07, 0.16], arms: [-25, -43], cape: -5 },
    { ...stance, durationMs: 100, hipY: 0.29, lift: [0.08, 0.05], arms: [11, -35], sword: -140, cape: -14 },
  ], 'air', 'lean', 'fall'),
  fall: poseStates([
    { ...stance, durationMs: 95, hipY: 0.24, lift: [0.07, 0], arms: [-32, -42], cape: -25 },
    { ...stance, durationMs: 90, hipY: 0.10, arms: [-17, -26], cape: -35, sword: -105 },
    { ...stance, durationMs: 110, crouch: 0.14, lean: -15, arms: [14, -17], cape: -20 },
  ], 'air', 'recoil', 'fall'),
  dash: poseStates([
    { ...sprint, feet: [-0.12, 0.16], arms: [15, 30], dustContact: true },
    { ...sprint, hipY: 0.06, feet: [-0.26, -0.02], arms: [30, 49], taperSmear: {
      sweepExtendPx: 4, peakWidthPx: 4, tone: 'dash', tailBreakup: true, sparks: false,
    }, smear: { startDeg: 143, endDeg: 215, outerRadius: 22, thickness: 5, forwardX: -3, forwardY: 0, tone: 'dash' } },
    { ...sprint, hipY: 0.06, feet: [-0.30, -0.09], arms: [39, 61], cape: -52 },
    { ...sprint, feet: [-0.18, 0.23], arms: [31, 41], dustContact: true },
    { ...stride, feet: [-0.12, 0.15], arms: [18, 12], dustContact: true, cape: -22 },
    { ...stance, durationMs: 100, lean: -8, cape: -12 },
  ], 'run', 'lunge', 'dash'),
  hurt: poseStates([
    { ...stance, durationMs: 85, lean: 9, arms: [-19, 22] },
    { ...stance, durationMs: 110, lean: 23, crouch: 0.05, feet: [-0.20, 0.08], arms: [-31, 38], sword: -156 },
    { ...stance, durationMs: 120, lean: 13, crouch: 0.06, arms: [-9, 20], sword: -148 },
    { ...stance, durationMs: 145 },
  ], 'hurt', 'recoil', 'sway'),
  death: poseStates([
    { ...stance, durationMs: 90, lean: 15, arms: [-21, 25], bodyState: 'recoil', capeState: 'sway' },
    { ...stance, durationMs: 90, lean: 24, crouch: 0.08, arms: [-42, 39], sword: -142, bodyState: 'recoil', capeState: 'coil' },
    { ...stance, durationMs: 85, fallOver: 27, crouch: 0.14, arms: [-28, 50], bodyState: 'lean', capeState: 'snap', weaponStyle: 'none' },
    { ...stance, durationMs: 85, fallOver: 48, crouch: 0.23, arms: [-19, 59], capeState: 'fall', weaponStyle: 'none' },
    { ...stance, durationMs: 90, fallOver: 65, crouch: 0.32, arms: [-8, 34], feet: [-0.24, -0.12], capeState: 'fall', weaponStyle: 'none' },
    { ...stance, durationMs: 110, fallOver: 75, crouch: 0.39, arms: [8, 19], feet: [-0.32, -0.26], headOffset: [-2, -2], capeState: 'coil', weaponStyle: 'none' },
    { ...stance, durationMs: 140, fallOver: 78, crouch: 0.40, arms: [14, 15], feet: [-0.38, -0.34], headOffset: [-2, -3], capeState: 'sway', weaponStyle: 'none' },
    { ...stance, durationMs: 180, fallOver: 79, crouch: 0.40, arms: [15, 15], feet: [-0.39, -0.35], headOffset: [-2, -3], capeState: 'rest', weaponStyle: 'none' },
  ], 'death', 'prone', 'fall'),
} satisfies Record<string, readonly Keyframe[]>;

// Elbow flexion per frame as [off-hand, sword-hand] degrees; negative swings the forearm forward.
// Knight rig only: the Halberdier GLB has no forearm parts yet, so it keeps straight arms.
type ElbowTrack = readonly (readonly [number, number])[];
const knightAttackElbows: ElbowTrack = [
  [-30, -30], [-60, -55], [-75, -75], [-85, -90], [-85, -92], [-35, -8],
  [-30, -12], [-30, -25], [-60, -60], [-40, -20], [-35, -25], [-22, -30],
];
const KNIGHT_ELBOWS: Readonly<Record<string, ElbowTrack>> = {
  run: [[-80, -50], [-70, -45], [-60, -40], [-75, -50], [-85, -55], [-75, -50], [-60, -40], [-70, -45]],
  attack: knightAttackElbows,
  slash: [0, 3, 5, 6, 7, 11].map(i => knightAttackElbows[i]),
  jump: [[-35, -30], [-60, -45], [-55, -40], [-40, -35]],
  fall: [[-50, -35], [-45, -30], [-35, -30]],
  dash: [[-45, -20], [-50, -15], [-55, -12], [-45, -20], [-40, -30], [-30, -30]],
  hurt: [[-25, -30], [-15, -20], [-30, -35], [-22, -30]],
  death: [[-25, -30], [-15, -20], [-30, -25], [-20, -15], [-10, -10], [-5, -5], [-5, -5], [-5, -5]],
};

const heavyStance: Keyframe = { ...stance, feet: [0.18, -0.18], sword: -120, durationMs: 165 };
const heavyWindup: Keyframe = { ...heavyStance, durationMs: 110, crouch: 0.09 };
const heavyCleaveSmear: TaperedSmearSpec = {
  profile: 'cleave', sweepExtendPx: 4.5, peakWidthPx: 11, sweepDeg: -162, squashX: 1.08, squashY: 0.60, tailBreakup: false, sparks: false,
};
const heavyCleaveFollow: TaperedSmearSpec = {
  profile: 'cleave', sweepExtendPx: 4.5, peakWidthPx: 4.5, sweepDeg: -162, squashX: 1.08, squashY: 0.60, tailBreakup: true, sparks: false,
};
const heavyThrustSmear: TaperedSmearSpec = {
  profile: 'thrust', sweepExtendPx: 6, peakWidthPx: 7.5, tailBreakup: false, sparks: false,
};
const heavyThrustFollow: TaperedSmearSpec = {
  profile: 'thrust', sweepExtendPx: 3.5, peakWidthPx: 3.0, tailBreakup: true, sparks: false,
};
const cleave: Keyframe = {
  ...heavyWindup, durationMs: 75, headState: 'impact', bodyState: 'lunge', capeState: 'snap',
  smear: { ...slash, startDeg: -96, endDeg: 42, outerRadius: 28, thickness: 8 },
  taperSmear: heavyCleaveSmear,
};
const thrust: Keyframe = {
  ...cleave, sword: 2, forward: 0.12, feet: [-0.30, 0.38], arms: [40, -23], lean: -18,
  taperSmear: heavyThrustSmear,
};
const heavyAttack = poseStates([
  { ...heavyWindup, lean: 6, feet: [-0.22, 0.24], arms: [-8, 36], sword: -110 },
  { ...heavyWindup, durationMs: 105, lean: 14, crouch: 0.13, feet: [-0.38, 0.42], lift: [0.06, 0], arms: [-18, 62], sword: -128 },
  { ...heavyWindup, lean: 20, crouch: 0.15, feet: [-0.40, 0.42], arms: [-22, 82], sword: -146, cape: 10 },
  { ...heavyWindup, lean: 26, crouch: 0.17, feet: [-0.42, 0.44], arms: [-26, 98], sword: -162, cape: 16 },
  { ...heavyWindup, durationMs: 120, lean: 24, crouch: 0.18, feet: [-0.42, 0.44], arms: [-30, 108], sword: -174 },
  { ...cleave, lean: -30, crouch: 0.16, forward: 0.01, feet: [-0.34, 0.40], arms: [22, -48], sword: 14, cape: -28 },
  { ...cleave, durationMs: 90, lean: -28, crouch: 0.15, forward: 0.01, feet: [-0.28, 0.34], arms: [16, -54], sword: 26, cape: -22, taperSmear: heavyCleaveFollow },
  { ...heavyWindup, lean: -12, crouch: 0.10, feet: [-0.24, 0.28], arms: [12, -32], sword: -120, bodyState: 'recoil', capeState: 'coil' },
  { ...heavyWindup, lean: 12, crouch: 0.12, feet: [-0.30, 0.32], arms: [-15, 42], sword: -156, cape: 8 },
  thrust,
  { ...thrust, durationMs: 95, lean: -15, crouch: 0.14, arms: [33, -21], taperSmear: heavyThrustFollow },
  { ...heavyStance, durationMs: 150, lean: -7, crouch: 0.12, headState: 'idle', bodyState: 'upright', capeState: 'sway' },
], 'windup', 'recoil', 'coil');

export const HALBERDIER_SIDEVIEW_KEYFRAMES = {
  ...SIDEVIEW_KEYFRAMES,
  idle: poseStates([
    { ...heavyStance, lean: 4, crouch: 0.075, capeState: 'rest' },
    { ...heavyStance, lean: 3, crouch: 0.085, cape: -2 },
    { ...heavyStance, lean: 1, crouch: 0.10, cape: -5 },
    { ...heavyStance, lean: 0, crouch: 0.11, cape: -6 },
    { ...heavyStance, lean: 1, crouch: 0.10, cape: -4 },
    { ...heavyStance, lean: 3, crouch: 0.085, cape: -1 },
  ], 'idle', 'upright', 'sway'),
  run: SIDEVIEW_KEYFRAMES.run.map(({ feet = stance.feet, ...key }, i): Keyframe => ({
    ...key, durationMs: 95, lean: -37, crouch: key.hipY ? 0.12 : 0.17,
    capeState: (['run', 'snap', 'sway', 'run'] as const)[i % 4],
    forward: 0.10, sword: -155 + (i % 4) * 6, arms: [14 - i % 4 * 9, 32 - i % 4 * 13],
    feet: [feet[0] * 1.15, feet[1] * 1.15],
  })),
  attack: heavyAttack,
  slash: [0, 3, 5, 6, 7, 11].map((index, phaseFrame) => ({ ...heavyAttack[index], phaseFrame })),
  hurt: poseStates([
    { ...heavyStance, durationMs: 100, lean: 14, crouch: 0.07, sword: -117, capeState: 'sway' },
    { ...heavyStance, durationMs: 130, lean: 31, crouch: 0.14, feet: [-0.21, 0.19], arms: [-38, 42], sword: -151, capeState: 'coil' },
    { ...heavyStance, durationMs: 145, lean: 18, crouch: 0.125, arms: [-18, 27], sword: -128, capeState: 'sway' },
    { ...heavyStance, crouch: 0.09, lean: 5, capeState: 'rest' },
  ], 'hurt', 'recoil', 'sway'),
  death: SIDEVIEW_KEYFRAMES.death.map((key, i): Keyframe => ({
    ...key, durationMs: key.durationMs + (i < 5 ? 25 : 45),
    bodyState: i < 2 ? 'recoil' : i === 2 ? 'lean' : 'prone',
    capeState: (['sway', 'coil', 'snap', 'fall', 'fall', 'coil', 'sway', 'rest'] as const)[i],
    lean: key.fallOver ? 0 : 23 + i * 7, crouch: Math.min(0.42, (key.crouch ?? 0.035) + 0.025),
    fallOver: key.fallOver ? key.fallOver - 6 + i : 0, sword: -112 - i * 19,
    arms: [-29 + i * 5, 36 - i * 2],
  })),
} satisfies Record<string, readonly Keyframe[]>;

export function evaluateSideviewPose(
  action: ScultaActionPreset, frameIndex: number, frameCount: number, _dir: RigDirection, options: KnightPoseOptions = {},
): KnightPose {
  const motion = action === 'walk' ? 'run' : action === 'thrust' || action === 'spin' ? 'slash'
    : action === 'cast' ? 'idle' : action;
  const heavy = options.character === 'halberdier';
  const keys = (heavy ? HALBERDIER_SIDEVIEW_KEYFRAMES : SIDEVIEW_KEYFRAMES)[motion];
  const at = isScultaLoop(action) ? Math.floor(frameIndex * keys.length / Math.max(1, frameCount))
    : Math.round(frameIndex * (keys.length - 1) / Math.max(1, frameCount - 1));
  const {
    hipY, durationMs, smear, taperSmear, headOffset, dustContact, headState, bodyState, capeState, phaseFrame, weaponStyle = 'broadsword',
    lean = 0, crouch = 0.035, forward = 0, feet = stance.feet, lift = [0, 0],
    arms = stance.arms, sword = stance.sword, cape = 0, fallOver = 0,
  } = keys[Math.max(0, Math.min(keys.length - 1, at))];
  const elbows = (heavy ? undefined : KNIGHT_ELBOWS[motion]?.[Math.max(0, Math.min(keys.length - 1, at))]) ?? [0, 0];
  const headStyle = options.headStyle ?? 'open-sallet';
  const hips = translation([0, hipY - crouch, forward]);
  const body = joint(hips, [0, fallOver ? 0.54 : 0.65, 0], fallOver - lean);
  const headJoint: Vec3 = [0, 1.32, 0];
  const neck = joint(body, [0, 1.14, 0], lean * 0.48);
  const head = headStyle === 'unhelmed'
    ? multiply(neck, trs([0, -0.25 * headJoint[1], 0], [0, 0, 0, 1], [1.25, 1.25, 1.25])) : neck;
  const capeUpper = joint(body, [0, 1.07, -0.08], -cape * 0.65);
  const capeMid = joint(capeUpper, [0, 0.84, -0.13], -cape * 0.45);
  const capeHem = joint(capeMid, [0, 0.59, -0.20], -cape * 0.24);
  const armL = joint(body, [0.25, 1.04, 0], arms[0], 0, 5);
  const armR = joint(body, [-0.25, 1.04, 0], arms[1], 0, -5);
  // Elbow pivots sit where the upper arm meets the forearm (Z=0.72 in the .sculta rig).
  const forearmL = joint(armL, [0.23, 0.72, 0.02], elbows[0]);
  const forearmR = joint(armR, [-0.23, 0.72, 0.02], elbows[1]);
  const hilt = transform(forearmR, [-0.29, 0.63, 0.09]);
  const reach = heavy
    ? (sword === 4 ? 0.94 : motion === 'attack' && phaseFrame === 4 ? 0.93 : 0.98)
    : headState === 'impact' ? 0.68 : headState === 'windup' ? 0.62 : 0.57;
  const tip = transform(multiply(translation(hilt), rotation(0, sword)), [0, 0, reach]);
  // The blade angle is authored in world space, so cancel the whole arm chain's rotation.
  const weapon = joint(forearmR, [-0.29, 0.63, 0.09], sword + 31 + lean - fallOver - arms[1] - elbows[1]);
  const transforms: Record<string, Mat4> = {
    part_torso_cuirass: body, part_belt: hips, part_head_face: head, part_head_helm: head,
    part_plume: joint(head, [0, 1.43, -0.10], cape * 0.4),
    part_cape_upper: capeUpper, part_cape_mid: capeMid, part_cape_hem: capeHem,
    part_arm_l: armL, part_pauldron_l: armL, part_forearm_l: forearmL, part_shield_face: forearmL, part_shield_rim: forearmL,
    part_arm_r: armR, part_pauldron_r: armR, part_forearm_r: forearmR,
    part_weapon_hilt: weapon, part_weapon_blade: weapon,
  };
  const bend = fallOver >= 65 ? 1 : -1;
  const legL = solveLeg(0.135, [0.135, 0.54 + hipY - crouch, forward], feet[0], hipY + lift[0], identity, bend);
  const legR = solveLeg(-0.135, [-0.135, 0.54 + hipY - crouch, forward], feet[1], hipY + lift[1], identity, bend);
  for (const [side, leg, foot, sign] of [['l', legL, feet[0], 1], ['r', legR, feet[1], -1]] as const) {
    transforms['part_tasset_' + side] = joint(fallOver ? body : hips, [sign * 0.11, 0.64, 0], -foot * 68, 0, sign * 7);
    transforms['part_leg_' + side + '_thigh'] = leg.thigh;
    transforms['part_leg_' + side + '_greave'] = transforms['part_knee_' + side] = leg.shin;
    transforms['part_boot_' + side] = leg.boot;
  }
  const contact = lift[0] > 0 || (lift[1] === 0 && feet[1] < feet[0]) ? 'footR' : 'footL';
  return {
    action, headStyle, transforms, contacts: dustContact ? [contact] : [],
    sideviewMeta: { hipY, durationMs, smear, taperSmear, headOffset, weaponStyle, dustContact, headState, bodyState, capeState, phaseFrame },
    sockets: {
      headCenter: transform(head, headJoint),
      eyesLeft: transform(head, [0.048, 1.325, 0.174]), eyesRight: transform(head, [-0.048, 1.325, 0.174]),
      faceVisible: headStyle !== 'closed-visor',
      beltCenter: transform(hips, [0, 0.663, 0.135]), chestCenter: transform(body, [0, 0.94, 0.14]),
      kneeL: transform(legL.shin, [0.135, 0.310, 0.084]), kneeR: transform(legR.shin, [-0.135, 0.310, 0.084]),
      footL: transform(legL.boot, [0.135, 0, 0.04]), footR: transform(legR.boot, [-0.135, 0, 0.04]),
      weaponTrack: { hilt, tip },
    },
  };
}
