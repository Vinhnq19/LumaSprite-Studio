import { CRYPT_HALBERDIER_PALETTE_SPEC as paletteSpec } from '../sideview-palettes.ts';
import type {
  BodyPoseState, CapePoseState, HeadPoseState, SideviewHeadStamp, SideviewStampSet, SocketStamp,
} from '../sideview-stamps.ts';

const { steel, face } = paletteSpec.roles;
const { gold, cape } = paletteSpec.ramps;

const c = {
  o: paletteSpec.outline,
  k: steel[0], d: steel[1], s: steel[2], l: steel[3], p: steel[4], w: steel[5],
  e: face[0], b: face[1],
  m: gold[0], n: gold[1], g: gold[2],
  q: cape[1], t: cape[2], v: cape[3],
};

function hStamp(rows: readonly string[], anchor: readonly [number, number] = [-7, -3]): SideviewHeadStamp {
  return { colors: c, anchor, rows };
}

// Idle: breathing helm + billowing frost crest lag + menacing split cyan eyes
const idle0 = hStamp([
  'ww..........ww',
  'ppdd..dddd..pp',
  '.ssdllllpddss.',
  'qqkklllllpdk..',
  'qtkkddllllkk..',
  '.qqdddoooook..',
  '...kkoeeokeek.',
  '...kkoobkobkk.',
  '....kkddddkk..',
  '....ddkbbkdd..',
  '.....ddssdd...',
  '......dddd....',
]);
const idle1 = hStamp([
  'ww..........ww',
  'ppdd..dddd..pp',
  'qqssdllllpddss',
  'vtkklllllpdk..',
  '.qkkddllllkk..',
  '...dddoooook..',
  '...kkoebkbeek.',
  '...kkoebkobkk.',
  '....kkddddkk..',
  '....ddkbbkdd..',
  '.....ddssdd...',
  '......dddd....',
]);
const idle2 = hStamp([
  'ww..........ww',
  'ppdd..dddd..pp',
  '.ssdllllpddss.',
  '..kklllllpdk..',
  'qqkkddllllkk..',
  'qt.dddoooook..',
  '.qqkkoebkbeek.',
  '...kkoobkobkk.',
  '....kkddddkk..',
  '....ddkbbkdd..',
  '.....ddssdd...',
  '......dddd....',
], [-7, -2]);

// Run: distinct helmet pitch (contact tucked forward -> passing -> recovery lifted) + flowing tattered frost streamer
const run0 = hStamp([
  '.ww........ww.',
  '.ppdd..ddd.pp.',
  '..ssdllllpdss.',
  '..qkkllllpdk..',
  '.qqtkkddllllkk',
  '.qqdddoooook..',
  '....kkoeeokeek',
  '....kkoebkobkk',
  '.....kkddddkk.',
  '.....ddkbbkdd.',
  '......ddssdd..',
  '.......dddd...',
], [-6, -1]);
const run1 = hStamp([
  'ww.........ww.',
  'ppdd..dddd.pp.',
  'qqssdllllpddss',
  'vtkklllllpdk..',
  '.qkkddllllkk..',
  '...dddoooook..',
  '...kkoeeokeekk',
  '...kkoobkobkk.',
  '....kkddddkk..',
  '....ddkbbkdd..',
  '.....ddssdd...',
  '......dddd....',
], [-7, -2]);
const run2 = hStamp([
  'ww..........ww',
  'ppdd..dddd..pp',
  'qtssdllllpddss',
  'vvkklllllpdk..',
  '.qkkddllllkk..',
  '...dddoooook..',
  '...kkoebkbeek.',
  '...kkoobkobkk.',
  '....kkddddkk..',
  '....ddkbbkdd..',
  '.....ddssdd...',
  '......dddd....',
], [-8, -3]);

// Combat: windup (helm pitched back, crest flung high) vs impact (helm tucked fiercely forward, crest trailing)
const windup0 = hStamp([
  'ww..........ww',
  'ppdd..dddd..pp',
  'ttssdllllpddss',
  'vvkklllllpdk..',
  '.qkkddllllkk..',
  '...dddoooook..',
  '...kkoeeokeek.',
  '...kkoebkobkk.',
  '....kkddddkk..',
  '....ddkbbkdd..',
  '.....ddssdd...',
  '......dddd....',
], [-8, -3]);
const windup1 = hStamp([
  '.ww........ww.',
  'qqppd.dddd..pp',
  'vtssdllllpddss',
  '.qkklllllpdk..',
  '..kkddllllkk..',
  '...dddoooook..',
  '...kkoeeokeek.',
  '...kkoebkobkk.',
  '....kkddddkk..',
  '....ddkbbkdd..',
  '.....ddssdd...',
  '......dddd....',
], [-8, -3]);
const impact0 = hStamp([
  '..ww........ww',
  '..ppd..dddd.pp',
  '...ssdllllpdds',
  '..qkkllllpddk.',
  '.qqkkddllllkk.',
  'qq..dddoooook.',
  '....kkoeeokeek',
  '....kkoeeokeek',
  '.....kkddddkk.',
  '.....ddkbbkdd.',
  '......ddssdd..',
  '.......dddd...',
], [-6, -1]);
const impact1 = hStamp([
  '..ww........ww',
  '..ppd..dddd.pp',
  '...ssdllllpdds',
  'qq.kkllllpddk.',
  'vt.kkddllllkk.',
  '.q..dddoooook.',
  '....kkoeeokeek',
  '....kkoebkobkk',
  '.....kkddddkk.',
  '.....ddkbbkdd.',
  '......ddssdd..',
  '.......dddd...',
], [-6, -1]);

// Hurt & Death: recoiled glare -> dimming visor embers
const hurt0 = hStamp([
  'ww..........ww',
  'ppdd..dddd..pp',
  '.ssdllllpddss.',
  '..kklllllpdk..',
  '..kkddllllkk..',
  '...dddoooook..',
  '...kkoebkobkk.',
  '...kkoobkobkk.',
  '....kkddddkk..',
  '....ddkbbkdd..',
  '.....ddssdd...',
  '......dddd....',
], [-8, -3]);
const hurt1 = hStamp([
  'ww..........ww',
  'ppdd..dddd..pp',
  '.ssdllllpddss.',
  '..kklllllpdk..',
  '.mkkddllllkk..',
  '...dddoooook..',
  '...kkoobkobkk.',
  '...kkooookkkk.',
  '....kkddddkk..',
  '....ddkbbkdd..',
  '.....ddssdd...',
  '......dddd....',
], [-8, -3]);
const death0 = hStamp([
  '.ww........ww.',
  '.ppdd..ddddpp.',
  '..ssdllllpddss',
  '...kklllllpdk.',
  '...kkddllllkk.',
  '....dddoooook.',
  '....kkoobkobkk',
  '....kkoooookk.',
  '.....kkddddkk.',
  '.....ddkbbkdd.',
  '......ddssdd..',
  '.......dddd...',
], [-7, -2]);
const death1 = hStamp([
  '.ww........ww.',
  '.ppdd..ddddpp.',
  '..ssdllllpddss',
  '...kklllllpdk.',
  '...kkddllllkk.',
  '....dddoooook.',
  '....kkoooookk.',
  '....kkoooookk.',
  '.....kkddddkk.',
  '.....dddddddd.',
  '......ddssdd..',
  '.......dddd...',
], [-7, -1]);

const headMap: Record<HeadPoseState, readonly SideviewHeadStamp[]> = {
  idle: [idle0, idle1, idle2, idle1, idle2, idle0],
  run: [run0, run1, run2, run1],
  windup: [windup0, windup1],
  impact: [impact0, impact1],
  air: [windup0, impact0],
  hurt: [hurt0, hurt1],
  death: [death0, death1],
};

// Sculpted dark-iron ribbed cuirass anchored strictly to measured Halberdier chestCenter bounds
const armorStamp = (anchor: readonly [number, number], rows: readonly string[], overwrite = false): SocketStamp => ({
  anchor, rows, colors: c, overwrite,
});

// Sculpted dark-iron ribbed cuirass: crisp 3-step iron ribs (pp -> ll -> ss) recessed by deep grooves (dd/kk) so armor volume pops at 1x
const bodyClusters: Partial<Record<BodyPoseState, readonly SocketStamp[]>> = {
  upright: [armorStamp([-6, -1], [
    '.kkssllpp',
    'kkddllpps',
    'kkssllsss',
    'kkkddllss',
    'kkssllssd',
    'kkkddssdd',
    'kkddssddd',
    'kkkkdddkk',
    '..kkkkkk.',
    'mmnnggmm.',
    'mmnnggmm.',
  ])],
  recoil: [armorStamp([-5, -1], [
    '.kkssllpp',
    'kkddllpps',
    'kkssllsss',
    'kkkddllss',
    'kkssllssd',
    'kkkddssdd',
    'kkddssddd',
    'kkkkdddkk',
    '..kkkkkk.',
    'mmnnggmm.',
    'mmnnggmm.',
  ])],
  overhead: [armorStamp([-5, -1], [
    '.kksspppl',
    'kkddppsss',
    'kkssllppp',
    'kkkddllss',
    'kkssllssd',
    'kkkddssdd',
    'kkddssddd',
    'kkkkdddkk',
    '..kkkkkk.',
    'mmnnggmm.',
    'mmnnggmm.',
  ])],
  lean: [armorStamp([-8, -4], [
    '..kkkkssll',
    '.kkkssllpp',
    'kkkddssllp',
    'kkkkssllss',
    'kkkddssll.',
    'kkkkddssdd',
    'kkkdddddd.',
    '.kkkkddkk.',
    '..kkkkkk..',
    '.mmnnggmm.',
    '.mmnnggmm.',
  ])],
  lunge: [armorStamp([-7, -4], [
    '..kkkssll',
    '.kkssllpp',
    'kkddssllp',
    'kkkssllss',
    'kkkddllss',
    'kkkkddssd',
    'kkkdddddd',
    '.kkkdddkk',
    '..kkkkkk.',
    '.mmnnggmm',
    '.mmnnggmm',
  ])],
  prone: [armorStamp([-7, -4], [
    '.kkkkssll',
    'kkddllpps',
    'kkkssllss',
    'kkkkddddk',
    '..mmnngg.',
  ])],
};

// Heavy tattered frost-indigo shroud behind shoulders/back (4-connected clusters, qq outer rim for low border ink)
const capeStamp = (anchor: readonly [number, number], rows: readonly string[]): SocketStamp => ({
  anchor, rows, colors: c,
});

const capeClusters: Partial<Record<CapePoseState, readonly SocketStamp[]>> = {
  rest: [capeStamp([-10, -1], [
    '....qqqq..',
    '..qqqqtt..',
    '.qqqtvvt..',
    '.qqtvvtt..',
    'qqqttqqq..',
    'ooqq......',
  ])],
  sway: [capeStamp([-11, -1], [
    '....qqqq..',
    '..qqqqtt..',
    '.qqqtvvvt.',
    'qqqttvvtt.',
    'qqtttqqq..',
    'ooqq......',
  ])],
  run: [capeStamp([-13, -3], [
    '.....qqqqq..',
    '..qqqqtvvvt.',
    'qqqtttvvvtt.',
    'qqtttqqqqq..',
    'oqq.........',
  ])],
  coil: [capeStamp([-11, -3], [
    '...qqqqtt..',
    '.qqqqtvvvt.',
    'qqqttvvvtt.',
    'qqqttqqqq..',
    'ooqq.......',
  ])],
  snap: [capeStamp([-16, -4], [
    '......qqqqttt..',
    '..qqqqttvvvvvt.',
    'qqqqtttvvvvvtt.',
    'qqqtttvvqqqqq..',
    'ooqqqq.........',
  ])],
  dash: [capeStamp([-15, -3], [
    '....qqqttt..',
    '.qqqttvvvvtt',
    'qqqtvvttqq..',
    'ooqqq.......',
  ])],
  fall: [capeStamp([-10, -6], [
    '.qqtt..',
    'qqtvvt.',
    'qqvttq.',
    '.qqtt..',
    '..oqq..',
  ])],
};

export const CRYPT_HALBERDIER_STAMPS: SideviewStampSet = {
  id: 'crypt-halberdier',
  paletteSpec,
  skipBodyHeadRaster: true,
  weaponKind: 'halberd',
  heads: {
    'open-sallet': headMap,
    'closed-visor': headMap,
    unhelmed: headMap,
  },
  bodyClusters,
  capeClusters,
  framePatches: {
    'idle:0': [
      { socket: 'chestCenter', anchor: [-3, 0], rows: ['pppll', 'ddsss', 'llsss', 'kkddd'], colors: c, overwrite: true },
      { socket: 'hilt', anchor: [0, 0], rows: ['gg'], colors: c, overwrite: true },
    ],
    'idle:3': [
      { socket: 'chestCenter', anchor: [-3, 1], rows: ['llpp', 'ddss', 'llss'], colors: c, overwrite: true },
    ],
    'run:0': [
      { socket: 'chestCenter', anchor: [-5, -3], rows: ['pppll', 'ddsss', 'llss'], colors: c, overwrite: true },
      { socket: 'hilt', anchor: [0, 0], rows: ['gg'], colors: c, overwrite: true },
    ],
    'run:4': [
      { socket: 'chestCenter', anchor: [-4, -3], rows: ['pppll', 'ddss', 'llss'], colors: c, overwrite: true },
      { socket: 'hilt', anchor: [0, 0], rows: ['gg'], colors: c, overwrite: true },
    ],
    'attack:2': [
      { socket: 'chestCenter', anchor: [-3, 1], rows: ['pppll', 'ddsss', 'llss'], colors: c, overwrite: true },
    ],
    'attack:4': [
      { socket: 'chestCenter', anchor: [-3, 1], rows: ['llpp', 'ddss', 'sskk'], colors: c, overwrite: true },
    ],
    'attack:5': [
      { socket: 'chestCenter', anchor: [-4, -2], rows: ['pppll', 'ddsss', 'llsss'], colors: c, overwrite: true },
      { socket: 'hilt', anchor: [0, 0], rows: ['gg'], colors: c, overwrite: true },
    ],
    'attack:6': [
      { socket: 'chestCenter', anchor: [-4, -1], rows: ['ppll', 'ddss', 'llss'], colors: c, overwrite: true },
    ],
    'attack:9': [
      { socket: 'chestCenter', anchor: [-4, -2], rows: ['pppll', 'ddsss', 'llsss'], colors: c, overwrite: true },
      { socket: 'hilt', anchor: [0, 0], rows: ['gg'], colors: c, overwrite: true },
    ],
    'attack:10': [
      { socket: 'chestCenter', anchor: [-4, -1], rows: ['ppll', 'ddss', 'llss'], colors: c, overwrite: true },
    ],
    'hurt:1': [
      { socket: 'chestCenter', anchor: [-2, 1], rows: ['ddll', 'kkdd'], colors: c, overwrite: true },
    ],
    'death:3': [
      { socket: 'chestCenter', anchor: [-4, -3], rows: ['ppll', 'ddss'], colors: c, overwrite: true },
    ],
    'death:5': [
      { socket: 'chestCenter', anchor: [-4, -3], rows: ['llss', 'ddkk'], colors: c, overwrite: true },
    ],
    'death:7': [
      { socket: 'chestCenter', anchor: [-4, -3], rows: ['ddss', 'kkdd'], colors: c, overwrite: true },
    ],
  },
  swordColors: { edge: steel[5], light: steel[4], body: steel[2], guard: gold[3], grip: gold[1] },
};
