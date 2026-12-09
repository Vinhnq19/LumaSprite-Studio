import type { RigDirection } from '../rig/mannequin.ts';
import { identity, isScultaLoop, joint, multiply, rotation, solveLeg, transform, translation, trs } from './sculta-rasterizer.ts';
import type { KnightPose, KnightPoseOptions, Mat4, ScultaActionPreset, Vec3 } from './sculta-rasterizer.ts';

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

const stance = { hipY: 0, feet: [-0.08, 0.08], arms: [12, -9], sword: -75 } satisfies Partial<Keyframe>;
const idle = { ...stance, durationMs: 145 };
const windup = { ...stance, durationMs: 95 };
const stride = { durationMs: 85, hipY: 0, lean: -26, crouch: 0.065, forward: 0.06, sword: -155 };
const sprint = { ...stride, durationMs: 65, lean: -38, cape: -38, sword: -160 };
const slash: SideviewSmearSpec = {
  startDeg: -55, endDeg: 34, outerRadius: 24, thickness: 7, forwardX: 4, forwardY: 2,
};
const finisher: SideviewSmearSpec = {
  startDeg: -120, endDeg: 27, outerRadius: 26, thickness: 8, forwardX: 2, forwardY: 1,
};

const attack: readonly Keyframe[] = [
  { ...windup, arms: [4, 8], sword: -112 },
  { ...windup, durationMs: 90, lean: 6, arms: [-8, 25], sword: -122 },
  { ...windup, lean: 10, crouch: 0.025, arms: [-14, 39], sword: -133, cape: 7 },
  { ...windup, durationMs: 100, lean: 14, crouch: 0.045, arms: [-18, 56], sword: -141, cape: 12 },
  { ...windup, durationMs: 90, lean: 8, crouch: 0.068, arms: [-24, 66], sword: -148, cape: 9 },
  { ...windup, durationMs: 65, lean: -22, crouch: 0.10, forward: 0.09, feet: [-0.22, 0.31], arms: [28, -78], sword: -8, cape: -23, smear: slash },
  { ...windup, durationMs: 70, lean: -18, crouch: 0.08, forward: 0.08, feet: [-0.18, 0.28], arms: [20, -63], sword: 18, cape: -16, smear: { ...slash, startDeg: -21, endDeg: 46, outerRadius: 18, thickness: 5 } },
  { ...windup, durationMs: 85, lean: -5, crouch: 0.04, feet: [-0.14, 0.18], arms: [10, -30], sword: -30 },
  { ...windup, lean: 8, crouch: 0.03, arms: [-16, 92], sword: -106, cape: 8 },
  { ...windup, durationMs: 65, lean: -4, arms: [-30, -146], sword: -42, cape: -14, smear: finisher },
  { ...windup, durationMs: 75, lean: -25, crouch: 0.09, forward: 0.09, feet: [-0.23, 0.32], arms: [34, -72], sword: 24, cape: -25, smear: { ...slash, endDeg: 46, outerRadius: 20 } },
  { ...stance, durationMs: 105, lean: -3, cape: -7 },
];

export const SIDEVIEW_KEYFRAMES = {
  idle: [
    idle,
    { ...idle, lean: -2, arms: [10, -11], cape: -4, headOffset: [0, -1] },
    { ...idle, lean: -4, arms: [8, -12], cape: -7, headOffset: [0, -1] },
    { ...idle, lean: -3, arms: [9, -10], cape: -9 },
    { ...idle, lean: 1, arms: [12, -7], cape: -5 },
    { ...idle, lean: 3, arms: [14, -8], cape: 1 },
  ],
  run: [
    { ...stride, feet: [-0.25, 0.27], lift: [0.09, 0], arms: [-42, 37], dustContact: true, cape: -25 },
    { ...stride, hipY: 0.08, feet: [-0.30, 0.14], lift: [0.06, 0], arms: [-25, 23], cape: -32 },
    { ...stride, hipY: 0.08, feet: [-0.13, -0.10], lift: [0.16, 0], arms: [1, -15], cape: -38, sword: -134 },
    { ...stride, feet: [0.15, -0.24], lift: [0.10, 0], arms: [26, -36], dustContact: true, cape: -29, sword: -122 },
    { ...stride, feet: [0.27, -0.25], lift: [0, 0.09], arms: [39, -42], dustContact: true, cape: -23, sword: -139 },
    { ...stride, hipY: 0.08, feet: [0.14, -0.30], lift: [0, 0.06], arms: [24, -22], cape: -30, sword: -149 },
    { ...stride, hipY: 0.08, feet: [-0.10, -0.13], lift: [0, 0.16], arms: [-12, 1], cape: -37 },
    { ...stride, feet: [-0.24, 0.15], lift: [0, 0.10], arms: [-35, 29], dustContact: true, cape: -30 },
  ],
  attack,
  slash: [attack[0], attack[3], attack[5], attack[6], attack[7], attack[11]],
  jump: [
    { ...stance, durationMs: 90, crouch: 0.14, lean: -12, arms: [24, 15] },
    { ...stride, durationMs: 90, hipY: 0.17, feet: [-0.15, 0.14], lift: [0, 0.13], arms: [-40, -24], cape: 12 },
    { ...stride, durationMs: 110, hipY: 0.32, feet: [-0.09, 0.11], lift: [0.07, 0.16], arms: [-25, -43], cape: -5 },
    { ...stance, durationMs: 100, hipY: 0.29, lift: [0.08, 0.05], arms: [11, -35], sword: -140, cape: -14 },
  ],
  fall: [
    { ...stance, durationMs: 95, hipY: 0.24, lift: [0.07, 0], arms: [-32, -42], cape: -25 },
    { ...stance, durationMs: 90, hipY: 0.10, arms: [-17, -26], cape: -35, sword: -105 },
    { ...stance, durationMs: 110, crouch: 0.14, lean: -15, arms: [14, -17], cape: -20 },
  ],
  dash: [
    { ...sprint, feet: [-0.12, 0.16], arms: [15, 30], dustContact: true },
    { ...sprint, hipY: 0.06, feet: [-0.26, -0.02], arms: [30, 49], smear: { startDeg: 143, endDeg: 215, outerRadius: 22, thickness: 5, forwardX: -3, forwardY: 0, tone: 'dash' } },
    { ...sprint, hipY: 0.06, feet: [-0.30, -0.09], arms: [39, 61], cape: -52 },
    { ...sprint, feet: [-0.18, 0.23], arms: [31, 41], dustContact: true },
    { ...stride, feet: [-0.12, 0.15], arms: [18, 12], dustContact: true, cape: -22 },
    { ...stance, durationMs: 100, lean: -8, cape: -12 },
  ],
  hurt: [
    { ...stance, durationMs: 85, lean: 9, arms: [-19, 22] },
    { ...stance, durationMs: 110, lean: 23, crouch: 0.05, feet: [-0.20, 0.08], arms: [-31, 38], sword: -130 },
    { ...stance, durationMs: 120, lean: 13, crouch: 0.06, arms: [-9, 20], sword: -110 },
    { ...stance, durationMs: 145 },
  ],
  death: [
    { ...stance, durationMs: 90, lean: 15, arms: [-21, 25] },
    { ...stance, durationMs: 90, lean: 24, crouch: 0.08, arms: [-42, 39], sword: -142 },
    { ...stance, durationMs: 85, fallOver: 27, crouch: 0.14, arms: [-28, 50], weaponStyle: 'none' },
    { ...stance, durationMs: 85, fallOver: 48, crouch: 0.23, arms: [-19, 59], weaponStyle: 'none' },
    { ...stance, durationMs: 90, fallOver: 65, crouch: 0.32, arms: [-8, 34], feet: [-0.24, -0.12], weaponStyle: 'none' },
    { ...stance, durationMs: 110, fallOver: 75, crouch: 0.39, arms: [8, 19], feet: [-0.32, -0.26], headOffset: [-2, -2], weaponStyle: 'none' },
    { ...stance, durationMs: 140, fallOver: 78, crouch: 0.40, arms: [14, 15], feet: [-0.38, -0.34], headOffset: [-2, -3], weaponStyle: 'none' },
    { ...stance, durationMs: 180, fallOver: 79, crouch: 0.40, arms: [15, 15], feet: [-0.39, -0.35], headOffset: [-2, -3], weaponStyle: 'none' },
  ],
} satisfies Record<string, readonly Keyframe[]>;

export function evaluateSideviewPose(
  action: ScultaActionPreset, frameIndex: number, frameCount: number, _dir: RigDirection, options: KnightPoseOptions = {},
): KnightPose {
  const motion = action === 'walk' ? 'run' : action === 'thrust' || action === 'spin' ? 'slash'
    : action === 'cast' ? 'idle' : action;
  const keys: readonly Keyframe[] = SIDEVIEW_KEYFRAMES[motion];
  const at = isScultaLoop(action) ? Math.floor(frameIndex * keys.length / Math.max(1, frameCount))
    : Math.round(frameIndex * (keys.length - 1) / Math.max(1, frameCount - 1));
  const {
    hipY, durationMs, smear, headOffset, dustContact, weaponStyle = 'broadsword',
    lean = 0, crouch = 0.035, forward = 0, feet = stance.feet, lift = [0, 0],
    arms = stance.arms, sword = stance.sword, cape = 0, fallOver = 0,
  } = keys[Math.max(0, Math.min(keys.length - 1, at))];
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
  const hilt = transform(armR, [-0.29, 0.63, 0.09]);
  const tip = transform(multiply(translation(hilt), rotation(0, sword)), [0, 0, 0.57]);
  const weapon = joint(armR, [-0.29, 0.63, 0.09], sword + 31 + lean - fallOver - arms[1]);
  const transforms: Record<string, Mat4> = {
    part_torso_cuirass: body, part_belt: hips, part_head_face: head, part_head_helm: head,
    part_plume: joint(head, [0, 1.43, -0.10], cape * 0.4),
    part_cape_upper: capeUpper, part_cape_mid: capeMid, part_cape_hem: capeHem,
    part_arm_l: armL, part_pauldron_l: armL, part_shield_face: armL, part_shield_rim: armL,
    part_arm_r: armR, part_pauldron_r: armR,
    part_weapon_hilt: weapon, part_weapon_blade: weapon,
  };
  const bend = fallOver >= 65 ? 1 : -1;
  const legL = solveLeg(0.135, [0.135, 0.54 + hipY - crouch, forward], feet[0], hipY + lift[0], identity, bend);
  const legR = solveLeg(-0.135, [-0.135, 0.54 + hipY - crouch, forward], feet[1], hipY + lift[1], identity, bend);
  for (const [side, leg, foot, sign] of [['l', legL, feet[0], 1], ['r', legR, feet[1], -1]] as const) {
    transforms['part_tasset_' + side] = joint(fallOver ? body : hips, [sign * 0.11, 0.64, 0], -foot * 38, 0, sign * 5);
    transforms['part_leg_' + side + '_thigh'] = leg.thigh;
    transforms['part_leg_' + side + '_greave'] = transforms['part_knee_' + side] = leg.shin;
    transforms['part_boot_' + side] = leg.boot;
  }
  const contact = lift[0] > 0 || (lift[1] === 0 && feet[1] < feet[0]) ? 'footR' : 'footL';
  return {
    action, headStyle, transforms, contacts: dustContact ? [contact] : [],
    sideviewMeta: { hipY, durationMs, smear, headOffset, weaponStyle, dustContact },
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
