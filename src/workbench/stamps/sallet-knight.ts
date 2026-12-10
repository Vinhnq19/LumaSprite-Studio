import { SALLET_KNIGHT_PALETTE_SPEC as paletteSpec } from '../sideview-palettes.ts';
import type {
  BodyPoseState, CapePoseState, HeadPoseState, SideviewHeadStamp, SideviewStampSet, SocketStamp,
} from '../sideview-stamps.ts';

const { steel, eyes } = paletteSpec.roles;
const { gold, cape, helm_crest, skin } = paletteSpec.ramps;

const c = {
  o: paletteSpec.outline,
  i: steel[0], d: steel[1], s: steel[2], l: steel[3], w: steel[4], p: steel[5],
  k: helm_crest[0], r: helm_crest[1], h: helm_crest[2], c: helm_crest[3], y: helm_crest[4],
  m: gold[1], b: gold[3], g: gold[4],
  q: cape[1], t: cape[2], v: cape[3], z: cape[4],
  a: skin[0], n: skin[1], f: skin[2], u: skin[3],
  e: eyes[2],
};

// Base 14x13 hero Sallet head: rounded steel skull dome + crisp brow + warm expressive eye + crest socket
const openBase = [
  '.....yccch....',
  '....chllsl....',
  '...chslppls...',
  '..rrhslppws...',
  '.rrkdllllwsd..',
  'qrrksssssssd..',
  '.qrdssffufuu..',
  '..qddooffoeu..',
  '..r.dsefffeu..',
  '....nnffffu...',
  '.....nnffu....',
  '......nnn.....',
];

function headVariant(rows: readonly string[], anchor: readonly [number, number] = [-7, -2]): SideviewHeadStamp {
  return { colors: c, anchor, rows };
}

// Idle animation: subtle breath & brow nod + plume tail wave + eye blink on f3
const openIdle0 = headVariant(openBase, [-7, -2]);
const openIdle1 = headVariant([
  '....cyccch....',
  '...cchllsl....',
  '..rrhslppls...',
  '..rkdslppws...',
  '.qrkdllllwsd..',
  'qrrksssssssd..',
  '.qrdssffufuu..',
  '..qddooffoeu..',
  '..r.dsefffeu..',
  '....nnffffu...',
  '.....nnffu....',
  '......nnn.....',
], [-7, -2]);
const openIdle2 = headVariant([
  '.....cyccch...',
  '....cchllsl...',
  '..rrchllppls..',
  '.qrrhslppws...',
  '.qdkdllllwsd..',
  '.qdksssssssd..',
  '..qdssffufuu..',
  '..qddooffoeu..',
  '..r.dsefffeu..',
  '....nnffffu...',
  '.....nnffu....',
  '......nnn.....',
], [-7, -2]);
const openIdleBlink = headVariant([
  openIdle2.rows[0],
  openIdle2.rows[1],
  openIdle2.rows[2],
  openIdle2.rows[3],
  openIdle2.rows[4],
  openIdle2.rows[5],
  '..qdssffufuu..',
  '..qddooffoou..',
  '..r.dseeffeu..',
  openIdle2.rows[9],
  openIdle2.rows[10],
  openIdle2.rows[11],
], [-7, -2]);

// Run animation: true 3-angle pitch cycle — contact (brow ducked forward-down), passing (level), drive (chin/visor lifted)
const openRun0 = headVariant([
  '.....yyccch...',
  '...ccccdllsl..',
  '..rrrhsspppls.',
  '.qrrkddllppws.',
  '.qqddllllppwd.',
  '..qdsssssllsd.',
  '..qddssddsssd.',
  '...dddssffuu..',
  '....ddooffoou.',
  '.....dseeffuu.',
  '......nnffffu.',
  '.......nnffu..',
], [-7, -1]);
const openRun1 = headVariant([
  '.....yycchh...',
  '.qcccchdllsl..',
  'qrrrhsslppls..',
  'qrrkddllppws..',
  '.qdkdllllwsd..',
  '..qdsssssssd..',
  '..qdssfffufuu.',
  '...ddooffoeeu.',
  '....dsefffeuu.',
  '....nnffffu...',
  '.....nnffu....',
  '......nnn.....',
], [-7, -2]);
const openRun2 = headVariant([
  '..cccyyccch...',
  'qrrrhddllppw..',
  'qqrkssllppwws.',
  '.qqkddssssssd.',
  '..dkdsssffufuu',
  '..qdddooffoeuu',
  '...ddsefffeuu.',
  '....nnffffuu..',
  '.....nnfffu...',
  '......nnn.....',
  '..............',
  '..............',
], [-7, -2]);

// Combat states: windup (chin raised, helmet coiled back) vs impact (aggressive forward brow crouch, trailing plume)
const openWindup0 = headVariant([
  '..yyyccch.....',
  '.qccchdllsl...',
  '.rrhhsspppls..',
  '.rrkddllppws..',
  '.qdkdllllwsd..',
  '..qdsssssssd..',
  '..qdssfffufuu.',
  '..qddooffoeeu.',
  '...ddsefffeuu.',
  '....nnffffu...',
  '.....nnffu....',
  '......nnn.....',
], [-8, -3]);
const openWindup1 = headVariant([
  '.yyyccch......',
  'qcccchhllsl...',
  'qrrhhlllppws..',
  '.qdkdlllppws..',
  '..dkdllllwsd..',
  '..ddsssssssd..',
  '..qdssfffufuu.',
  '..qddooffoeeu.',
  '...ddsefffeuu.',
  '....nnffffu...',
  '.....nnffu....',
  '......nnn.....',
], [-8, -3]);
const openImpact0 = headVariant([
  '.......hhcc...',
  'qqrrrrddllsl..',
  '.qqkkssllppls.',
  '..qkddlllppws.',
  '...dddllllwsd.',
  '...ddsssssssd.',
  '....dssffufuu.',
  '....ddooffoou.',
  '....ddseeffeu.',
  '.....nnffffu..',
  '......nnffu...',
  '.......nnn....',
], [-6, -1]);
const openImpact1 = headVariant([
  '......ccchh...',
  'qrrrrrddllsl..',
  '.qkkkssllppls.',
  '..qkddlllppws.',
  '...dddllllwsd.',
  '...ddsssssssd.',
  '....dssffufuu.',
  '....ddooffoou.',
  '....ddseeffeu.',
  '.....nnffffu..',
  '......nnffu...',
  '.......nnn....',
], [-6, -2]);

function withClosedVisor(src: SideviewHeadStamp): SideviewHeadStamp {
  return {
    ...src,
    rows: [
      ...src.rows.slice(0, 6),
      src.rows[6].slice(0, 5) + 'dssssss.',
      src.rows[7].slice(0, 4) + 'dsddoooss.',
      '..r.dsssssds.',
      '....ddsssd...',
      '.....ddsd....',
      '......ddd....',
    ],
  };
}

function withUnhelmed(src: SideviewHeadStamp, lift: number): SideviewHeadStamp {
  const top = lift > 0
    ? ['.....hhhh....', '...hhcccch...', '..hhcccchhh..', '..hcccchhhhr.']
    : ['....hhhh.....', '..hhccccch...', '.hhcccchhhh..', '.rhccchhhhhr.'];
  return {
    ...src,
    rows: [
      ...top,
      '.rhccchhhhr..',
      'rhhchhhnfff..',
      'rhhhrnfffffu.',
      '.rhhrffoeefff',
      '..r.rffoeefff',
      '....rnnffffu.',
      '.....rnnffu..',
      '......rnnn...',
    ],
  };
}

// Extra clip head states: air (jump plume swept down-back vs fall flared up-high), hurt (recoil wince), death (drooped visor & flat plume)
const openAirJump = headVariant([
  '......hhcc....',
  '....cchdllsl..',
  '..rrrhsspppls.',
  '.qrrkddllppws.',
  'qrrkddllllwsd.',
  '.qqddsssssssd.',
  '..qdssfffufuu.',
  '..qddooffoeeu.',
  '...ddsefffeuu.',
  '....nnffffu...',
  '.....nnffu....',
  '......nnn.....',
], [-7, -2]);
const openAirFall = headVariant([
  '.yyccchhh.....',
  'qcccchhdllsl..',
  'qrrrhssllppls.',
  '.qqkddlllppws.',
  '..dkdllllwsd..',
  '..qdsssssssd..',
  '..qdssfffufuu.',
  '..qddooffoeeu.',
  '...ddsefffeuu.',
  '....nnffffu...',
  '.....nnffu....',
  '......nnn.....',
], [-7, -3]);
const openHurt0 = headVariant([
  '..yyccch......',
  '.qccchdllsl...',
  '.rrrksspppls..',
  '.qqkddllppws..',
  '..dkdllllwsd..',
  '..ddsssssssd..',
  '..qdssfffufuu.',
  '...ddooffoou..',
  '...ddseeffeu..',
  '....nnffffu...',
  '.....nnffu....',
  '......nnn.....',
], [-8, -3]);
const openHurt1 = headVariant([
  '...yycchh.....',
  '..ccchhllsl...',
  '.qrrksspppls..',
  '.qqkddllppws..',
  '..dkdllllwsd..',
  '..ddsssssssd..',
  '..qdssfffufuu.',
  '...dddoffoou..',
  '...ddseeffeu..',
  '....nnffffu...',
  '.....nnffu....',
  '......nnn.....',
], [-8, -3]);
const openDeath0 = headVariant([
  '......ccchh...',
  '..qqrrddllsl..',
  '.qqkkssllppls.',
  '..dkddlllppws.',
  '..dddllllwsd..',
  '...ddsssssssd.',
  '...ddssffufuu.',
  '....ddooffoou.',
  '....ddseeffeu.',
  '.....nnffffu..',
  '......nnffu...',
  '.......nnn....',
], [-7, -1]);
const openDeath1 = headVariant([
  '.......ccch...',
  '.qqqrrddllsl..',
  '.qqkkssllppls.',
  '..dkddlllppws.',
  '..dddllllwsd..',
  '...ddsssssssd.',
  '...ddssffufuu.',
  '....ddooffoou.',
  '....ddseeeffu.',
  '.....nnffffu..',
  '......nnffu...',
  '.......nnn....',
], [-7, -1]);

function makeHeadMap(mapFn: (s: SideviewHeadStamp, lift: number) => SideviewHeadStamp): Record<HeadPoseState, readonly SideviewHeadStamp[]> {
  return {
    idle: [openIdle0, openIdle1, openIdle2, openIdleBlink, openIdle2, openIdle1].map((s, i) => mapFn(s, i % 2)),
    run: [openRun0, openRun1, openRun2, openRun1].map((s, i) => mapFn(s, i % 2)),
    windup: [openWindup0, openWindup1].map((s, i) => mapFn(s, i)),
    impact: [openImpact0, openImpact1].map((s, i) => mapFn(s, i)),
    air: [openAirJump, openAirFall].map((s, i) => mapFn(s, i)),
    hurt: [openHurt0, openHurt1].map((s, i) => mapFn(s, i)),
    death: [openDeath0, openDeath1].map((s, i) => mapFn(s, i)),
  };
}

// Sculpted cuirass + gorget + gold belt buckle overlays (masked cleanly inside torso/belt bounds)
const armorStamp = (anchor: readonly [number, number], rows: readonly string[], overwrite = false): SocketStamp => ({
  anchor, rows, colors: c, overwrite,
});

// Sculpted cylindrical cuirass anchored to real chestCenter bounds (gorget -> bright pectoral -> ribcage shadow -> gold belt)
const bodyClusters: Partial<Record<BodyPoseState, readonly SocketStamp[]>> = {
  upright: [armorStamp([-6, -2], [
    '.iiddssdd',
    'iiddllwwl',
    'iiddllwww',
    'iiiddllss',
    'iiiiddssd',
    'iiiiddddi',
    'iiidddddd',
    'iiiidddii',
    'iiiidddii',
    '..iiiiii.',
    'mmggbbmm.',
    'mmggbbmm.',
  ])],
  recoil: [armorStamp([-6, -1], [
    '.iiddssdd',
    'iiddllwwl',
    'iiddllwww',
    'iiiddllss',
    'iiiiddssd',
    'iiiiddddi',
    'iiidddddd',
    'iiiidddii',
    'iiiidddii',
    '..iiiiii.',
    'mmggbbmm.',
    'mmggbbmm.',
  ])],
  overhead: [armorStamp([-6, -1], [
    '.iiddwwll',
    'iiddwwwww',
    'iiddllwws',
    'iiiddllss',
    'iiiiddssd',
    'iiiiddddi',
    'iiidddddd',
    'iiiidddii',
    'iiiidddii',
    '..iiiiii.',
    'mmggbbmm.',
    'mmggbbmm.',
  ])],
  lean: [armorStamp([-8, -5], [
    '..iiiiddss',
    '.iiiddwwll',
    'iiiddwwwll',
    'iiidddllss',
    'iiiidddssd',
    'iiiidddddi',
    'iiidddddd.',
    '.iiiiddii.',
    '..iiiddd..',
    '..iiiiii..',
    '.mmggbbmm.',
    '.mmggbbmm.',
  ])],
  lunge: [armorStamp([-8, -4], [
    '..iiiiddss',
    '.iiiddwwll',
    'iiiddlwwwl',
    'iiiddllsss',
    'iiiiddssdd',
    'iiiidddddi',
    'iiidddddd.',
    '.iiiiddii.',
    '..iiiiii..',
    '.mmggbbmm.',
    '.mmggbbmm.',
  ])],
  prone: [armorStamp([-3, -2], ['wwlls', 'iidds', '.mmgg'])],
};

// Rich crimson-wine cloth folds behind shoulders/back (4-connected multi-pixel clusters)
const capeStamp = (anchor: readonly [number, number], rows: readonly string[]): SocketStamp => ({
  anchor, rows, colors: c,
});

const capeClusters: Partial<Record<CapePoseState, readonly SocketStamp[]>> = {
  rest: [capeStamp([-10, -2], [
    '....qqqq..',
    '..qqqqtt..',
    '.qqqtvvt..',
    '.qqtzztt..',
    'qqqttqqq..',
    'ooqq......',
  ])],
  sway: [capeStamp([-11, -2], [
    '....qqqq..',
    '..qqqqtt..',
    '.qqqtvvvt.',
    'qqqttzztt.',
    'qqtttqqq..',
    'ooqq......',
  ])],
  run: [capeStamp([-13, -3], [
    '.....ooqqq..',
    '..ooqqtvvvt.',
    'ooqtttvvvtt.',
    'oqtttqqqqq..',
    'oqq.........',
  ])],
  coil: [capeStamp([-12, -4], [
    '...qqqqtt..',
    '.qqqqtvvvt.',
    'qqqttvzztt.',
    'qqqttqqqq..',
    'ooqq.......',
  ])],
  snap: [capeStamp([-16, -4], [
    '......ooqqttt..',
    '..ooqqttvvvvvt.',
    'ooqqtttvvvvvtt.',
    'oqqtttvvqqqqq..',
    'ooqqqq.........',
  ])],
  dash: [capeStamp([-15, -3], [
    '....qqqttt..',
    '.qqqttvvvvtt',
    'qqqtvvttqq..',
    'ooqqq.......',
  ])],
  fall: [capeStamp([-10, -7], [
    '.qqtt..',
    'qqtvvt.',
    'qqvttq.',
    '.qqtt..',
    '..oqq..',
  ])],
};

export const SALLET_KNIGHT_STAMPS: SideviewStampSet = {
  id: 'sallet-knight',
  paletteSpec,
  skipBodyHeadRaster: true,
  heads: {
    'open-sallet': makeHeadMap(s => s),
    'closed-visor': makeHeadMap(s => withClosedVisor(s)),
    unhelmed: makeHeadMap((s, lift) => withUnhelmed(s, lift)),
  },
  bodyClusters,
  capeClusters,
  framePatches: {
    'idle:0': [
      { socket: 'chestCenter', anchor: [-2, 0], rows: ['wwwl', 'llss', 'ddss'], colors: c, overwrite: true },
      { socket: 'hilt', anchor: [0, 0], rows: ['bb'], colors: c, overwrite: true },
    ],
    'idle:3': [
      { socket: 'chestCenter', anchor: [-2, 1], rows: ['wwll', 'llss', 'ddss'], colors: c, overwrite: true },
    ],
    'run:0': [
      { socket: 'chestCenter', anchor: [-4, -3], rows: ['wwll', 'ddll'], colors: c, overwrite: true },
      { socket: 'hilt', anchor: [0, 0], rows: ['bb'], colors: c, overwrite: true },
    ],
    'run:4': [
      { socket: 'chestCenter', anchor: [-3, -3], rows: ['wwll', 'llss'], colors: c, overwrite: true },
      { socket: 'hilt', anchor: [0, 0], rows: ['bb'], colors: c, overwrite: true },
    ],
    'attack:3': [
      { socket: 'chestCenter', anchor: [-3, 1], rows: ['wwll', 'llss', 'ddii'], colors: c, overwrite: true },
    ],
    'attack:5': [
      { socket: 'chestCenter', anchor: [-4, -2], rows: ['wwwl', 'llss', 'ddii'], colors: c, overwrite: true },
      { socket: 'hilt', anchor: [-1, 0], rows: ['bb'], colors: c, overwrite: true },
    ],
    'attack:6': [
      { socket: 'chestCenter', anchor: [-4, -1], rows: ['wwll', 'llss'], colors: c, overwrite: true },
    ],
    'attack:9': [
      { socket: 'chestCenter', anchor: [-2, 0], rows: ['wwwl', 'llss', 'ddii'], colors: c, overwrite: true },
      { socket: 'hilt', anchor: [0, 0], rows: ['bb'], colors: c, overwrite: true },
    ],
    'attack:10': [
      { socket: 'chestCenter', anchor: [-2, 1], rows: ['wwll', 'llss'], colors: c, overwrite: true },
    ],
    'jump:1': [
      { socket: 'chestCenter', anchor: [-4, -3], rows: ['wwll', 'llss'], colors: c, overwrite: true },
    ],
    'jump:2': [
      { socket: 'chestCenter', anchor: [-4, -3], rows: ['wwwl', 'llss'], colors: c, overwrite: true },
      { socket: 'hilt', anchor: [0, 0], rows: ['bb'], colors: c, overwrite: true },
    ],
    'fall:0': [
      { socket: 'chestCenter', anchor: [-2, 0], rows: ['wwll', 'ddss'], colors: c, overwrite: true },
    ],
    'fall:2': [
      { socket: 'chestCenter', anchor: [-2, 1], rows: ['llww', 'ddss'], colors: c, overwrite: true },
    ],
    'dash:1': [
      { socket: 'chestCenter', anchor: [-4, -2], rows: ['wwwl', 'llss', 'ddii'], colors: c, overwrite: true },
      { socket: 'hilt', anchor: [0, 0], rows: ['bb'], colors: c, overwrite: true },
    ],
    'dash:2': [
      { socket: 'chestCenter', anchor: [-4, -2], rows: ['wwll', 'ddss'], colors: c, overwrite: true },
    ],
    'hurt:1': [
      { socket: 'chestCenter', anchor: [-3, 1], rows: ['ddll', 'iidd'], colors: c, overwrite: true },
    ],
    'death:4': [
      { socket: 'chestCenter', anchor: [-2, -1], rows: ['wwll', 'ddss'], colors: c, overwrite: true },
    ],
    'death:6': [
      { socket: 'chestCenter', anchor: [-2, -1], rows: ['llss', 'ddii'], colors: c, overwrite: true },
    ],
    'death:7': [
      { socket: 'chestCenter', anchor: [-2, -1], rows: ['ddss', 'iidd'], colors: c, overwrite: true },
    ],
  },
  swordColors: { edge: steel[5], light: steel[4], body: steel[3], guard: gold[3], grip: gold[1] },
};
