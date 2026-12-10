import { MANNEQUIN_LAYERS } from '../rig/mannequin.ts';
import type { MannequinLayerName, RigDirection } from '../rig/mannequin.ts';
import { solveTwoBoneIK } from '../rig/ik.ts';
import type { SideviewPoseMeta } from './sideview-poses.ts';

export type Vec3 = [number, number, number];
export type Mat4 = readonly number[];
export type ScreenPoint = [number, number];

export const GLB_MATERIALS = [
  'shadow', 'armor', 'armor_hi', 'gold', 'skin', 'helm_crest', 'cape', 'sapphire', 'boots', 'blade_edge',
] as const;
export type GlbMaterialId = (typeof GLB_MATERIALS)[number];

export interface GlbPrimitive {
  positions: Float32Array;
  normals?: Float32Array;
  indices: Uint32Array;
  material: GlbMaterialId;
  doubleSided: boolean;
}

export interface GlbScene {
  parts: { name: string; primitives: GlbPrimitive[] }[];
}

interface GlbAccessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
  normalized?: boolean;
  sparse?: unknown;
}

interface GlbNode {
  name?: string;
  mesh?: number;
  children?: number[];
  matrix?: number[];
  translation?: Vec3;
  rotation?: [number, number, number, number];
  scale?: Vec3;
}

interface GlbDocument {
  asset?: { version?: string };
  buffers?: { byteLength: number; uri?: string }[];
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[];
  accessors?: GlbAccessor[];
  materials?: { name?: string; doubleSided?: boolean }[];
  meshes?: { primitives: {
    attributes: { POSITION: number; NORMAL?: number }; indices?: number; material?: number; mode?: number;
  }[] }[];
  nodes?: GlbNode[];
  scenes?: { nodes?: number[] }[];
  scene?: number;
}

export const identity: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (v: Vec3, n: number): Vec3 => [v[0] * n, v[1] * n, v[2] * n];
const sub = (a: Vec3, b: Vec3): Vec3 => add(a, scale(b, -1));
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
];
const unit = (v: Vec3): Vec3 => scale(v, 1 / (Math.hypot(...v) || 1));
const triple = (values: ArrayLike<number>, i: number): Vec3 => [values[i], values[i + 1], values[i + 2]];

export function transform(m: Mat4, [x, y, z]: Vec3, w = 1): Vec3 {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12] * w,
    m[1] * x + m[5] * y + m[9] * z + m[13] * w,
    m[2] * x + m[6] * y + m[10] * z + m[14] * w,
  ];
}

export function multiply(a: Mat4, b: Mat4): Mat4 {
  return [
    ...transform(a, triple(b, 0), 0), 0,
    ...transform(a, triple(b, 4), 0), 0,
    ...transform(a, triple(b, 8), 0), 0,
    ...transform(a, triple(b, 12)), 1,
  ];
}

export function trs(t: Vec3, q: [number, number, number, number], s: Vec3 = [1, 1, 1]): Mat4 {
  const [x, y, z, w] = q;
  return [
    s[0] * (1 - 2 * (y * y + z * z)), s[0] * 2 * (x * y + z * w), s[0] * 2 * (x * z - y * w), 0,
    s[1] * 2 * (x * y - z * w), s[1] * (1 - 2 * (x * x + z * z)), s[1] * 2 * (y * z + x * w), 0,
    s[2] * 2 * (x * z + y * w), s[2] * 2 * (y * z - x * w), s[2] * (1 - 2 * (x * x + y * y)), 0,
    ...t, 1,
  ];
}

export const MAX_SCULTA_GLB_BYTES = 32 * 1024 * 1024;
export const MAX_SCULTA_GLB_DEPTH = 64;
export const MAX_SCULTA_GLB_VERTICES = 250_000;
export const MAX_SCULTA_GLB_INDICES = 750_000;

function readGlb(bytes: Uint8Array): { doc: GlbDocument; bin: DataView } {
  if (bytes.length > MAX_SCULTA_GLB_BYTES) {
    throw new Error(`Sculta GLB exceeds ${MAX_SCULTA_GLB_BYTES} byte limit: ${bytes.length} bytes.`);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20 || view.getUint32(0, true) !== 0x46546c67 ||
      view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== bytes.length) {
    throw new Error('Invalid GLB v2 header or file length.');
  }
  let doc: GlbDocument | undefined;
  let bin: DataView | undefined;
  for (let offset = 12; offset < view.byteLength;) {
    if (offset + 8 > view.byteLength) throw new Error('Truncated GLB chunk header.');
    const size = view.getUint32(offset, true), kind = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (size % 4 || start + size > view.byteLength) throw new Error('Invalid GLB chunk length.');
    if (offset === 12 && kind !== 0x4e4f534a) throw new Error('Missing initial GLB JSON chunk.');
    if (kind === 0x4e4f534a) {
      if (doc) throw new Error('Duplicate GLB JSON chunk.');
      doc = JSON.parse(new TextDecoder().decode(bytes.subarray(start, start + size))) as GlbDocument;
    } else if (kind === 0x004e4942) {
      if (bin) throw new Error('Duplicate GLB BIN chunk.');
      bin = new DataView(bytes.buffer, bytes.byteOffset + start, size);
    }
    offset = start + size;
  }
  const buffer = doc?.buffers?.[0];
  if (doc?.asset?.version !== '2.0' || doc.buffers?.length !== 1 || !buffer || buffer.uri !== undefined ||
      !bin || !Number.isSafeInteger(buffer.byteLength) || buffer.byteLength < 0 ||
      bin.byteLength - buffer.byteLength > 3 || buffer.byteLength > bin.byteLength) {
    throw new Error('GLB must contain one embedded glTF 2.0 buffer.');
  }
  return { doc, bin: new DataView(bin.buffer, bin.byteOffset, buffer.byteLength) };
}

const componentBytes: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const nonnegativeInteger = (n: number) => Number.isSafeInteger(n) && n >= 0;

function readAccessor(doc: GlbDocument, bin: DataView, index: number, kind: 'POSITION' | 'NORMAL' | 'indices') {
  const accessor = doc.accessors?.[index];
  const view = accessor?.bufferView === undefined ? undefined : doc.bufferViews?.[accessor.bufferView];
  if (!accessor || !view || accessor.sparse || view.buffer !== 0) {
    throw new Error('GLB accessor requires a dense embedded bufferView.');
  }
  const { componentType: type, count, normalized } = accessor;
  const indices = kind === 'indices';
  const components = indices ? 1 : 3;
  if (accessor.type !== (indices ? 'SCALAR' : 'VEC3') ||
      (indices ? normalized || ![5121, 5123, 5125].includes(type)
        : type !== 5126 && !(kind === 'NORMAL' && normalized && [5120, 5122].includes(type)))) {
    throw new Error('Unsupported GLB accessor format for ' + kind);
  }
  const componentSize = componentBytes[type], elementSize = components * componentSize;
  const maxElements = indices ? MAX_SCULTA_GLB_INDICES : MAX_SCULTA_GLB_VERTICES;
  const stride = view.byteStride ?? elementSize;
  const viewOffset = view.byteOffset ?? 0, offset = accessor.byteOffset ?? 0;
  if (![viewOffset, view.byteLength, offset, count, stride].every(nonnegativeInteger) ||
      !count || count > maxElements || offset % componentSize || viewOffset % componentSize ||
      stride < elementSize || stride % componentSize || (indices && view.byteStride !== undefined) ||
      viewOffset + view.byteLength > bin.byteLength ||
      offset + (count - 1) * stride + elementSize > view.byteLength) {
    throw new Error('GLB accessor exceeds its bufferView or has invalid alignment.');
  }

  const result = indices ? new Uint32Array(count) : new Float32Array(count * components);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < components; c++) {
      const at = viewOffset + offset + i * stride + c * componentSize;
      let value: number;
      switch (type) {
        case 5120: value = Math.max(-1, bin.getInt8(at) / 127); break;
        case 5121: value = bin.getUint8(at); break;
        case 5122: value = Math.max(-1, bin.getInt16(at, true) / 32767); break;
        case 5123: value = bin.getUint16(at, true); break;
        case 5125: value = bin.getUint32(at, true); break;
        default: value = bin.getFloat32(at, true);
      }
      if (!Number.isFinite(value)) throw new Error('Non-finite vertex attribute in GLB.');
      result[i * components + c] = value;
    }
  }
  return result;
}

function readMesh(
  doc: GlbDocument,
  bin: DataView,
  index: number,
  decodedBudget: { vertices: number; indices: number },
): GlbPrimitive[] {
  const mesh = doc.meshes?.[index];
  if (!mesh) throw new Error('Missing GLB mesh ' + index);
  return mesh.primitives.map(p => {
    if ((p.mode ?? 4) !== 4) throw new Error('GLB mesh must use triangle primitives.');
    const posCount = doc.accessors?.[p.attributes.POSITION]?.count;
    if (posCount === undefined || !Number.isSafeInteger(posCount) || posCount <= 0) {
      throw new Error('GLB mesh requires a valid POSITION accessor.');
    }
    const idxCount = p.indices === undefined ? posCount : doc.accessors?.[p.indices]?.count;
    if (idxCount === undefined || !Number.isSafeInteger(idxCount) || idxCount <= 0) {
      throw new Error('GLB mesh requires valid triangle indices.');
    }
    decodedBudget.vertices += posCount;
    decodedBudget.indices += idxCount;
    if (decodedBudget.vertices > MAX_SCULTA_GLB_VERTICES || decodedBudget.indices > MAX_SCULTA_GLB_INDICES) {
      throw new Error('GLB mesh exceeds decoded vertex/index limit.');
    }
    const positions = readAccessor(doc, bin, p.attributes.POSITION, 'POSITION') as Float32Array;
    const normals = p.attributes.NORMAL === undefined ? undefined
      : readAccessor(doc, bin, p.attributes.NORMAL, 'NORMAL') as Float32Array;
    const vertexCount = positions.length / 3;
    const indices = p.indices === undefined ? Uint32Array.from({ length: vertexCount }, (_, i) => i)
      : readAccessor(doc, bin, p.indices, 'indices') as Uint32Array;
    if ((normals && normals.length !== positions.length) || indices.length % 3 || indices.some(i => i >= vertexCount)) {
      throw new Error('GLB triangle index or normal count is invalid.');
    }
    const material = p.material === undefined ? undefined : doc.materials?.[p.material];
    if (p.material !== undefined && !material) throw new Error('Missing GLB material ' + p.material);
    const name = material?.name as GlbMaterialId;
    return { positions, normals, indices, material: GLB_MATERIALS.includes(name) ? name : 'armor',
      doubleSided: material?.doubleSided === true || name === 'cape' };
  });
}

function bakePrimitive(primitive: GlbPrimitive, world: Mat4): GlbPrimitive {
  const x = triple(world, 0), y = triple(world, 4), z = triple(world, 8);
  const nx = cross(y, z), ny = cross(z, x), nz = cross(x, y);
  const det = dot(x, nx), sign = Math.sign(det);
  const normalMat = [...scale(nx, sign), 0, ...scale(ny, sign), 0, ...scale(nz, sign), 0, 0, 0, 0, 1];
  const positions = new Float32Array(primitive.positions.length);
  const normals = primitive.normals && det !== 0 ? new Float32Array(positions.length) : undefined;
  for (let i = 0; i < positions.length; i += 3) {
    positions.set(transform(world, triple(primitive.positions, i)), i);
    if (normals && primitive.normals) normals.set(unit(transform(normalMat, triple(primitive.normals, i), 0)), i);
  }
  const indices = det < 0 ? primitive.indices.slice() : primitive.indices;
  if (det < 0) for (let i = 0; i < indices.length; i += 3) {
    [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  }
  return { ...primitive, positions, normals, indices };
}

export function parseGlbScene(bytes: Uint8Array): GlbScene {
  const { doc, bin } = readGlb(bytes);
  const nodes = doc.nodes ?? [];
  const children = new Set(nodes.flatMap(node => node.children ?? []));
  const roots = doc.scenes?.[doc.scene ?? 0]?.nodes ?? (doc.scenes ? [] : nodes.map((_, i) => i).filter(i => !children.has(i)));
  const parts: GlbScene['parts'] = [];
  const meshes = new Map<number, GlbPrimitive[]>();
  const visited = new Set<number>();
  const decodedBudget = { vertices: 0, indices: 0 };
  let totalVertices = 0;
  let totalIndices = 0;
  function visit(index: number, parent: Mat4, depth: number): void {
    if (depth > MAX_SCULTA_GLB_DEPTH) throw new Error('GLB node tree exceeds maximum depth ' + MAX_SCULTA_GLB_DEPTH);
    const node = nodes[index];
    if (!node || visited.has(index)) throw new Error('Invalid GLB node tree at index ' + index);
    visited.add(index);
    const local = node.matrix ?? trs(node.translation ?? [0, 0, 0], node.rotation ?? [0, 0, 0, 1], node.scale);
    if (local.length !== 16 || !local.every(Number.isFinite) ||
        local[3] !== 0 || local[7] !== 0 || local[11] !== 0 || local[15] !== 1) {
      throw new Error('Invalid GLB affine node transform.');
    }
    const world = multiply(parent, local);
    if (node.mesh !== undefined) {
      const primitives = meshes.get(node.mesh) ?? readMesh(doc, bin, node.mesh, decodedBudget);
      meshes.set(node.mesh, primitives);
      const bakedPrimitives = primitives.map(p => {
        totalVertices += p.positions.length / 3;
        totalIndices += p.indices.length;
        if (totalVertices > MAX_SCULTA_GLB_VERTICES || totalIndices > MAX_SCULTA_GLB_INDICES) {
          throw new Error('GLB scene exceeds cumulative vertex/index limit.');
        }
        return bakePrimitive(p, world);
      });
      parts.push({ name: node.name ?? 'node_' + index, primitives: bakedPrimitives });
    }
    for (const child of node.children ?? []) visit(child, world, depth + 1);
  }
  for (const root of roots) visit(root, identity, 0);
  if (!parts.length) throw new Error('GLB scene contains no mesh parts.');
  return { parts };
}

export type ScultaViewProfile = 'topdown-4dir' | 'sideview-platformer';
export type ScultaActionPreset =
  | 'idle' | 'walk' | 'slash' | 'thrust' | 'spin' | 'cast' | 'hurt'
  | 'attack' | 'run' | 'jump' | 'fall' | 'dash' | 'death';
export type ScultaHeadStyle = 'open-sallet' | 'closed-visor' | 'unhelmed';
export const SCULTA_FRAME_COUNTS: Readonly<Record<ScultaActionPreset, number>> = {
  idle: 6, walk: 8, slash: 6, thrust: 6, spin: 8, cast: 6, hurt: 4,
  attack: 12, run: 8, jump: 4, fall: 3, dash: 6, death: 8,
};

export interface KnightPoseOptions {
  headStyle?: ScultaHeadStyle;
  viewProfile?: ScultaViewProfile;
  character?: 'knight' | 'halberdier';
}

export interface KnightPose {
  action: ScultaActionPreset;
  headStyle: ScultaHeadStyle;
  transforms: Readonly<Record<string, Mat4>>;
  sockets: KnightSockets<Vec3>;
  contacts: readonly ('footL' | 'footR')[];
  sideviewMeta?: SideviewPoseMeta;
}

export interface KnightSockets<T> {
  headCenter?: T;
  eyesLeft: T;
  eyesRight: T;
  faceVisible: boolean;
  beltCenter: T;
  kneeL: T;
  kneeR: T;
  chestCenter: T;
  footL: T;
  footR: T;
  weaponTrack: { hilt: T; tip: T };
}

export type ProjectedKnightSockets = KnightSockets<ScreenPoint>;

export function knightPartLayer(name: string, dir: RigDirection): MannequinLayerName {
  if (name === 'part_shadow') return 'shadow';
  if (name.startsWith('part_cape_')) return 'cape-back';
  if (name.startsWith('part_head_') || name === 'part_plume') return 'head';
  if (name.startsWith('part_weapon_')) return 'weapon-socket';
  const nearSide = dir === 'left' ? 'l' : 'r';
  if (name.startsWith('part_tasset_')) return name.endsWith(nearSide) ? 'torso' : 'cape-back';
  const leg = /^part_(?:leg_|boot_|knee_)([lr])(?:_|$)/.exec(name);
  const arm = /^part_(?:arm_|forearm_|pauldron_)([lr])$/.exec(name);
  if (leg) return leg[1] === nearSide ? 'near-leg' : 'far-leg';
  if (arm || name.startsWith('part_shield_')) return (arm?.[1] ?? 'l') === nearSide ? 'near-arm' : 'far-arm';
  return 'torso';
}

const radians = (deg: number) => deg * Math.PI / 180;
export const translation = (t: Vec3): Mat4 => trs(t, [0, 0, 0, 1]);

export function rotation(axis: 0 | 1 | 2, deg: number): Mat4 {
  const half = radians(deg) / 2;
  const q: [number, number, number, number] = [0, 0, 0, Math.cos(half)];
  q[axis] = Math.sin(half);
  return trs([0, 0, 0], q);
}

export function joint(parent: Mat4, pivot: Vec3, pitch = 0, yaw = 0, roll = 0): Mat4 {
  const local = multiply(rotation(1, yaw), multiply(rotation(0, pitch), rotation(2, roll)));
  return multiply(parent, multiply(translation(pivot), multiply(local, translation(scale(pivot, -1)))));
}

interface PoseControls {
  crouch: number; forward: number; pitch: number; yaw: number; roll: number;
  armL: number; armR: number; weaponYaw: number; weaponPitch: number;
  strideL: number; strideR: number; liftL: number; liftR: number;
}

type PoseKey = [crouch: number, forward: number, pitch: number, yaw: number, roll: number,
  armL: number, armR: number, weaponYaw: number, weaponPitch: number, strideL: number, strideR: number];

const poseKeys: Record<'slash' | 'thrust' | 'cast' | 'hurt', readonly PoseKey[]> = {
  slash: [
    [0.07, -0.05, 5, -24, 6, 12, -55, -75, -30, 0.04, -0.13],
    [0.12, -0.08, 10, -36, 8, 22, -78, -94, -40, 0.06, -0.20],
    [0.13, 0.22, 26, 20, -6, -26, -78, 12, 48, -0.16, 0.34],
    [0.10, 0.16, 21, 34, -8, -20, -48, 38, 42, -0.14, 0.28],
    [0.06, 0.08, 12, 18, -4, -10, -18, 22, 20, -0.08, 0.16],
    [0.01, 0.01, 4, 3, 0, 0, -4, 4, 4, 0, 0.04],
  ],
  thrust: [
    [0.05, -0.04, 7, -16, 2, 8, -18, -18, 8, 0.03, -0.07],
    [0.10, -0.06, 12, -23, 4, 17, -29, -15, 18, 0.06, -0.13],
    [0.09, 0.19, 24, 8, -3, 20, -68, 3, 66, -0.08, 0.33],
    [0.08, 0.16, 22, 9, -2, 16, -58, 2, 57, -0.08, 0.28],
    [0.05, 0.06, 12, 4, 0, 7, -28, -4, 32, -0.03, 0.15],
    [0.01, 0, 3, 0, 0, 0, -5, 0, 5, 0, 0.03],
  ],
  cast: [
    [0.02, 0, 4, 5, 0, -10, 10, 9, -6, 0.02, -0.02],
    [0.04, -0.02, -2, 13, -4, -38, 19, 16, -12, 0.05, -0.06],
    [0.06, -0.03, -8, 18, -7, -115, 21, 23, -16, 0.09, -0.10],
    [0.06, 0.05, 16, -14, 6, -78, 13, 13, -10, 0.16, -0.10],
    [0.04, 0.04, 9, -8, 4, -39, 8, 7, -5, 0.09, -0.05],
    [0.01, 0, 3, 0, 0, -7, 2, 1, 0, 0.02, -0.01],
  ],
  hurt: [
    [0.04, -0.03, -6, -6, 5, -12, 10, -11, 4, 0.02, -0.06],
    [0.09, -0.13, -21, -18, 14, -32, 31, -27, 17, -0.04, -0.25],
    [0.08, -0.09, -12, -10, 9, -24, 20, -18, 12, -0.02, -0.18],
    [0.02, -0.02, 2, -3, 2, -6, 5, -5, 3, 0, -0.03],
  ],
};

type TopdownAction = 'idle' | 'walk' | 'spin' | keyof typeof poseKeys;
const topdownActions: Record<'attack' | 'run' | 'jump' | 'fall' | 'dash' | 'death', TopdownAction> = {
  attack: 'slash', run: 'walk', jump: 'idle', fall: 'hurt', dash: 'thrust', death: 'hurt',
};

function poseControls(action: TopdownAction, t: number, phase: number): PoseControls {
  const wave = Math.cos(phase), swing = Math.sin(phase);
  if (action === 'idle') return {
    crouch: 0.006 * (1 - wave), forward: 0, pitch: 2 + swing * 2, yaw: wave * 2, roll: swing,
    armL: wave * 4, armR: -wave * 4, weaponYaw: swing * 3, weaponPitch: wave * 4,
    strideL: 0, strideR: 0, liftL: 0, liftR: 0,
  };
  if (action === 'walk') return {
    crouch: 0.062 + 0.015 * wave ** 2, forward: 0.04, pitch: 24 + 3 * Math.sin(phase * 2),
    yaw: 11 * wave, roll: 3 * swing, armL: 34 * wave, armR: -34 * wave,
    weaponYaw: 12 + 8 * swing, weaponPitch: 7, strideL: 0.17 * wave, strideR: -0.17 * wave,
    liftL: 0.085 * Math.max(0, -swing), liftR: 0.085 * Math.max(0, swing),
  };
  if (action === 'spin') return {
    crouch: 0.08, forward: 0, pitch: 10, yaw: wave * 12, roll: 9 * swing,
    armL: -24, armR: -35, weaponYaw: 58, weaponPitch: 22, strideL: 0.08, strideR: -0.08,
    liftL: 0.06 * Math.max(0, swing), liftR: 0.06 * Math.max(0, -swing),
  };
  const keys = poseKeys[action], at = t * (keys.length - 1);
  const first = keys[Math.floor(at)], last = keys[Math.ceil(at)];
  const [crouch, forward, pitch, yaw, roll, armL, armR, weaponYaw, weaponPitch, strideL, strideR] =
    first.map((v, i) => v + (last[i] - v) * (at % 1));
  return { crouch, forward, pitch, yaw, roll, armL, armR, weaponYaw, weaponPitch, strideL, strideR, liftL: 0, liftR: 0 };
}

export function solveLeg(x: number, hip: Vec3, stride: number, lift: number, root: Mat4, bend: 1 | -1 = -1) {
  // Solve in the sagittal plane with forward as screen X and down as screen Y.
  const leg = solveTwoBoneIK({ x: hip[2], y: -hip[1] }, { x: stride, y: -0.10 - lift }, 0.234, 0.206, bend);
  const restHip: Vec3 = [x, 0.54, 0], restKnee: Vec3 = [x, 0.306, 0];
  const knee: Vec3 = [x, -leg.joint.y, leg.joint.x];
  return {
    thigh: joint(multiply(root, translation(sub(hip, restHip))), restHip, leg.upperAngleDeg - 90),
    shin: joint(multiply(root, translation(sub(knee, restKnee))), restKnee, leg.lowerAngleDeg - 90),
    boot: multiply(root, translation([0, lift, stride])),
  };
}

export function isScultaLoop(action: ScultaActionPreset): boolean {
  return action === 'idle' || action === 'walk' || action === 'run' || action === 'spin';
}

const viewPositions: Record<RigDirection, Vec3> = {
  down: [0, 3.05, 6], up: [0, 3.05, -6], right: [-6, 3.05, 0], left: [6, 3.05, 0],
};

export function evaluateKnightPose(
  action: ScultaActionPreset, frameIndex: number, frameCount: number, dir: RigDirection, options: KnightPoseOptions = {},
): KnightPose {
  const headStyle = options.headStyle ?? 'open-sallet';
  const t = Math.max(0, Math.min(1, frameIndex / Math.max(1, frameCount - 1)));
  const phase = 2 * Math.PI * frameIndex / Math.max(1, frameCount);
  const motion = Object.hasOwn(topdownActions, action)
    ? topdownActions[action as keyof typeof topdownActions] : action as TopdownAction;
  const p = poseControls(motion, t, phase);
  const root = action === 'spin' ? rotation(1, frameIndex * 360 / Math.max(1, frameCount)) : identity;
  const hips = multiply(root, translation([0, -p.crouch, p.forward]));
  const body = joint(hips, [0, 0.65, 0], p.pitch, p.yaw, p.roll);
  const head = joint(body, [0, 1.14, 0], -p.pitch * 0.38, -p.yaw * 0.48, -p.roll * 0.5);
  const clothPhase = isScultaLoop(action) ? phase : t * Math.PI * 2;
  const clothKick = motion === 'walk' ? 6 : action === 'spin' ? 20 : Math.abs(p.yaw) * 0.18;
  const capeUpper = joint(body, [0, 1.07, -0.08], clothKick + 4 * Math.sin(clothPhase), -p.yaw * 0.20);
  const capeMid = joint(capeUpper, [0, 0.84, -0.13], 6 * Math.sin(clothPhase - 0.7), 4 * Math.cos(clothPhase - 0.7));
  const capeHem = joint(capeMid, [0, 0.59, -0.20], 9 * Math.sin(clothPhase - 1.4), 6 * Math.cos(clothPhase - 1.4));
  const armL = joint(body, [0.25, 1.04, 0], p.armL, -p.yaw * 0.38, 5);
  const armR = joint(body, [-0.25, 1.04, 0], p.armR, -p.yaw * 0.38, action === 'spin' ? -33 : -5);
  const hilt: Vec3 = [-0.29, 0.63, 0.09];
  const weapon = joint(armR, hilt, p.weaponPitch, p.weaponYaw);
  const legL = solveLeg(0.135, [0.135, 0.54 - p.crouch, p.forward], p.strideL, p.liftL, root);
  const legR = solveLeg(-0.135, [-0.135, 0.54 - p.crouch, p.forward], p.strideR, p.liftR, root);
  const transforms = {
    // Put the modeled shadow disc under the soles so it cannot mask them at grazing angles.
    part_shadow: translation([0, -0.025, 0]),
    part_torso_cuirass: body, part_belt: hips, part_head_face: head, part_head_helm: head,
    part_plume: joint(head, [0, 1.43, -0.10], 9 * Math.sin(clothPhase - 0.45), 7 * Math.cos(clothPhase - 0.45)),
    part_tasset_l: joint(hips, [0.11, 0.64, 0], -p.strideL * 38, 0, 5 + 10 * Math.abs(p.strideL)),
    part_tasset_r: joint(hips, [-0.11, 0.64, 0], -p.strideR * 38, 0, -5 - 10 * Math.abs(p.strideR)),
    part_cape_upper: capeUpper, part_cape_mid: capeMid, part_cape_hem: capeHem,
    part_pauldron_l: armL, part_pauldron_r: armR, part_arm_l: armL, part_arm_r: armR,
    part_shield_face: armL, part_shield_rim: armL,
    part_leg_l_thigh: legL.thigh, part_leg_r_thigh: legR.thigh,
    part_knee_l: legL.shin, part_knee_r: legR.shin,
    part_leg_l_greave: legL.shin, part_leg_r_greave: legR.shin, part_boot_l: legL.boot, part_boot_r: legR.boot,
    part_weapon_hilt: weapon, part_weapon_blade: weapon,
  };
  const face = transform(head, [0, 1.28, 0.18]);
  const faceVisible = headStyle !== 'closed-visor' && dot(transform(head, [0, 0, 1], 0), unit(sub(viewPositions[dir], face))) > 0.06;
  const contacts: ('footL' | 'footR')[] = [];
  if (motion === 'walk') {
    if (frameIndex === 0) contacts.push('footL');
    if (frameIndex === Math.ceil(frameCount / 2)) contacts.push('footR');
  } else if (motion === 'slash' && Math.abs(t - 0.4) <= 0.5 / Math.max(1, frameCount - 1) + 1e-9) {
    contacts.push('footR');
  }
  return {
    action, headStyle, transforms, contacts,
    sockets: {
      eyesLeft: transform(head, [0.048, 1.325, 0.174]), eyesRight: transform(head, [-0.048, 1.325, 0.174]), faceVisible,
      beltCenter: transform(hips, [0, 0.663, 0.135]),
      kneeL: transform(legL.shin, [0.135, 0.310, 0.084]), kneeR: transform(legR.shin, [-0.135, 0.310, 0.084]),
      chestCenter: transform(body, [0, 0.94, 0.14]),
      footL: transform(legL.boot, [0.135, 0, 0.04]), footR: transform(legR.boot, [-0.135, 0, 0.04]),
      weaponTrack: { hilt: transform(weapon, hilt), tip: transform(weapon, [-0.29, 0.990, 0.667]) },
    },
  };
}

export interface ScultaRasterOptions {
  viewProfile?: ScultaViewProfile;
  width?: number;
  height?: number;
  supersample?: number;
  orthoScale?: number;
  target?: readonly [number, number, number];
}

export interface ScultaGBuffer {
  width: number;
  height: number;
  partNames: readonly string[];
  partId: Int32Array;
  materialId: Int8Array;
  layerIdx: Int8Array;
  normal: Float32Array;
  depth: Float32Array;
  sockets: ProjectedKnightSockets;
}

export function createScultaGBuffer(
  width: number, height: number, partNames: readonly string[], sockets: ProjectedKnightSockets,
): ScultaGBuffer {
  const size = width * height;
  return {
    width, height, partNames, sockets,
    partId: new Int32Array(size).fill(-1),
    materialId: new Int8Array(size).fill(-1),
    layerIdx: new Int8Array(size).fill(-1),
    normal: new Float32Array(size * 3),
    depth: new Float32Array(size).fill(Infinity),
  };
}

function projectSockets(sockets: KnightSockets<Vec3>, project: (v: Vec3) => Vec3): ProjectedKnightSockets {
  function point(v: Vec3): ScreenPoint {
    const [x, y] = project(v);
    return [x, y];
  }
  return {
    ...(sockets.headCenter && { headCenter: point(sockets.headCenter) }),
    eyesLeft: point(sockets.eyesLeft), eyesRight: point(sockets.eyesRight), faceVisible: sockets.faceVisible,
    beltCenter: point(sockets.beltCenter), chestCenter: point(sockets.chestCenter),
    kneeL: point(sockets.kneeL), kneeR: point(sockets.kneeR), footL: point(sockets.footL), footR: point(sockets.footR),
    weaponTrack: { hilt: point(sockets.weaponTrack.hilt), tip: point(sockets.weaponTrack.tip) },
  };
}

const edge = (a: Vec3, b: Vec3, x: number, y: number) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);

function rasterizePrimitive(
  gbuf: ScultaGBuffer, primitive: GlbPrimitive, partId: number, materialId: number, layerIdx: number, doubleSided: boolean,
  project: (v: Vec3) => Vec3, screenNormal: (v: Vec3) => Vec3,
): void {
  const { indices, positions, normals } = primitive;
  const { width, height } = gbuf;
  const vertices: Vec3[] = [], directions: Vec3[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    vertices.push(project(triple(positions, i)));
    if (normals) directions.push(screenNormal(triple(normals, i)));
  }
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i], ib = indices[i + 1], ic = indices[i + 2];
    const a = vertices[ia], b = vertices[ib], c = vertices[ic];
    const area = edge(a, b, c[0], c[1]);
    if (Math.abs(area) < 1e-9 || (area > 0 && !doubleSided)) continue;
    const minX = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0])));
    const maxX = Math.min(width - 1, Math.floor(Math.max(a[0], b[0], c[0])));
    const minY = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1])));
    const maxY = Math.min(height - 1, Math.floor(Math.max(a[1], b[1], c[1])));
    const faceNormal = normals ? undefined : screenNormal(unit(cross(
      sub(triple(positions, ib * 3), triple(positions, ia * 3)),
      sub(triple(positions, ic * 3), triple(positions, ia * 3)),
    )));
    const sign = area > 0 ? -1 : 1;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const u = edge(b, c, x, y) / area, v = edge(c, a, x, y) / area, w = 1 - u - v;
        if (u < -1e-8 || v < -1e-8 || w < -1e-8) continue;
        const at = y * width + x, depth = u * a[2] + v * b[2] + w * c[2];
        if (depth >= gbuf.depth[at]) continue;
        gbuf.depth[at] = depth;
        gbuf.partId[at] = partId;
        gbuf.materialId[at] = materialId;
        gbuf.layerIdx[at] = layerIdx;
        const normal = faceNormal ?? unit(add(add(scale(directions[ia], u), scale(directions[ib], v)), scale(directions[ic], w)));
        gbuf.normal.set(scale(normal, sign), at * 3);
      }
    }
  }
}

export function rasterizeSceneGBuffer(
  scene: GlbScene, pose: KnightPose, dir: RigDirection, options: ScultaRasterOptions = {},
): ScultaGBuffer {
  const sideview = options.viewProfile === 'sideview-platformer';
  const {
    width = 64, height = 64, supersample = 2,
    orthoScale = sideview ? 2.56 : 2.62, target = [0, sideview ? 0.86 : 0.80, 0],
  } = options;
  if (![width, height, supersample].every(n => Number.isSafeInteger(n) && n > 0) ||
      !Number.isFinite(orthoScale) || orthoScale < 0.05 || orthoScale > 1000 || !target.every(Number.isFinite)) {
    throw new Error('Invalid Sculta raster dimensions or camera.');
  }
  const eye: Vec3 = sideview ? [dir === 'left' ? 4.8 : -4.8, target[1], 3.5] : viewPositions[dir];
  const center: Vec3 = [...target];
  const back = unit(sub(eye, center)), right = unit(cross([0, 1, 0], back)), up = cross(back, right);
  const screenNormal = (v: Vec3): Vec3 => [dot(v, right), dot(v, up), dot(v, back)];
  const pxPerUnit = height / orthoScale;
  const coordBound = Math.max(width, height) * supersample * 64 + 1024;
  function project(v: Vec3, samples: number): Vec3 {
    const delta = sub(v, center);
    const px = (width / 2 + pxPerUnit * dot(delta, right)) * samples - 0.5;
    const py = (height / 2 - pxPerUnit * dot(delta, up)) * samples - 0.5;
    const pz = dot(sub(eye, v), back);
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz) ||
        Math.abs(px) > coordBound || Math.abs(py) > coordBound || Math.abs(pz) > coordBound) {
      throw new Error('Projected Sculta coordinates out of bounds.');
    }
    return [px, py, pz];
  }
  const sockets = projectSockets(pose.sockets, v => project(v, 1));
  const gbuf = createScultaGBuffer(width * supersample, height * supersample, scene.parts.map(p => p.name), sockets);
  for (const [id, { name, primitives }] of scene.parts.entries()) {
    if (sideview && name === 'part_shadow') continue;
    if (pose.headStyle === 'unhelmed' && (name === 'part_head_helm' || name === 'part_plume')) continue;
    const matrix = Object.hasOwn(pose.transforms, name) ? pose.transforms[name] : identity;
    const layerIdx = MANNEQUIN_LAYERS.indexOf(knightPartLayer(name, dir));
    for (const primitive of primitives) {
      const material = pose.headStyle === 'closed-visor' && name === 'part_head_face' ? 'armor_hi' : primitive.material;
      rasterizePrimitive(gbuf, primitive, id, GLB_MATERIALS.indexOf(material), layerIdx,
        primitive.doubleSided || material === 'cape' || name.startsWith('part_tasset_'),
        v => project(transform(matrix, v), supersample), v => screenNormal(transform(matrix, v, 0)));
    }
  }
  return gbuf;
}
