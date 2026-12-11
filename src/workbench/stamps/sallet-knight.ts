import { SALLET_KNIGHT_PALETTE_SPEC as paletteSpec } from '../sideview-palettes.ts';
import { consolidateStampRows } from '../sideview-stamps.ts';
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
// Value pass (see docs/reports/quality-64/warrior-gap-analysis.md): helmet and breastplate steel sit one ramp step
// darker so the figure keeps a dark anchor; the 'p' glint and the face stay bright as the focal accents.
const helmColors = { ...c, d: steel[0], s: steel[1], l: steel[2], w: steel[3] };
const plateColors = { ...c, d: steel[0], s: steel[1], l: steel[2], w: steel[3] };

// Base 14x13 hero Sallet head: rounded steel skull dome + crisp brow + warm expressive eye + crest socket
const openBase = [
  '.....yccch....',
  '....chllsl....',
  '...chslppls...',
  '..rrhslppws...',
  '.rrkdllllwsd..',
  '.rrksssssssd..',
  '.qrdssffufuu..',
  '..qddooffoeu..',
  '..r.dsefffeu..',
  '....nnffffu...',
  '.....nnffu....',
  '......fff.....',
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
  '.rrksssssssd..',
  '.qrdssffufuu..',
  '..qddooffoeu..',
  '..r.dsefffeu..',
  '....nnffffu...',
  '.....nnffu....',
  '......fff.....',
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
  '......fff.....',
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

// Eyes, brow ink and specular glints are deliberate 1–2px accents; everything else is consolidated into planes.
const HEAD_ACCENTS = 'eop';

function makeHeadMap(mapFn: (s: SideviewHeadStamp, lift: number) => SideviewHeadStamp): Record<HeadPoseState | 'stride', readonly SideviewHeadStamp[]> {
  const clean = (s: SideviewHeadStamp, lift: number): SideviewHeadStamp => {
    const mapped = mapFn(s, lift);
    return { ...mapped, colors: helmColors, rows: consolidateStampRows(mapped.rows, HEAD_ACCENTS) };
  };
  return {
    idle: [openIdle0, openIdle1, openIdle2, openIdleBlink, openIdle2, openIdle1].map((s, i) => clean(s, i % 2)),
    run: [openRun0, openRun1, openRun2, openRun1].map((s, i) => clean(s, i % 2)),
    stride: [clean(openRun1, 0)],
    windup: [openWindup0, openWindup1].map((s, i) => clean(s, i)),
    impact: [openImpact0, openImpact1].map((s, i) => clean(s, i)),
    air: [openAirJump, openAirFall].map((s, i) => clean(s, i)),
    hurt: [openHurt0, openHurt1].map((s, i) => clean(s, i)),
    death: [openDeath0, openDeath1].map((s, i) => clean(s, i)),
  };
}

// Sculpted cuirass + gorget + gold belt buckle overlays (masked cleanly inside torso/belt bounds)
const armorStamp = (anchor: readonly [number, number], rows: readonly string[], overwrite = false): SocketStamp => ({
  anchor, rows: consolidateStampRows(rows), colors: plateColors, overwrite,
});

// Breastplate read as one curved plate: dark back band -> mid flank -> lit pectoral facing the viewer -> gold belt.
// Every color cluster is >= 3px so the plate reads as planes, not speckle (guarded by phase8 stamp-cluster test).
const uprightPlate = [
  '.iddsssd.',
  'iddsllllw',
  'iddslllww',
  'iddsllwww',
  'iddssllll',
  'iiddsssll',
  'iiddssss.',
  'iiiddsss.',
  'iiidddd..',
  '.iiiiii..',
  'mmbbgggm.',
  'mmbbbgbm.',
];
const bodyClusters: Partial<Record<BodyPoseState, readonly SocketStamp[]>> = {
  upright: [armorStamp([-6, -2], uprightPlate)],
  recoil: [armorStamp([-6, -1], uprightPlate)],
  overhead: [armorStamp([-6, -1], [
    '.iddslll.',
    'iddslllww',
    'iddsllwww',
    'iddslllww',
    'iddssllll',
    'iiddsssll',
    'iiddssss.',
    'iiiddsss.',
    'iiidddd..',
    '.iiiiii..',
    'mmbbgggm.',
    'mmbbbgbm.',
  ])],
  lean: [armorStamp([-8, -5], [
    '..iiddsss.',
    '.iiddsllll',
    'iiddslllww',
    'iiddsllwww',
    'iiddssllll',
    'iiiddsssll',
    'iiiddssss.',
    '.iiidddss.',
    '..iiiddd..',
    '..iiiiii..',
    '.mmbbgggm.',
    '.mmbbbgbm.',
  ])],
  lunge: [armorStamp([-8, -4], [
    '..iiddsss.',
    '.iiddsllll',
    'iiddslllww',
    'iiddsllwww',
    'iiddssllll',
    'iiiddsssss',
    '.iiidddss.',
    '..iiiddd..',
    '..iiiiii..',
    '.mmbbgggm.',
    '.mmbbbgbm.',
  ])],
  prone: [armorStamp([-3, -2], ['lllww', 'lllww', 'ddsss', 'ddsss', 'mmbbb', 'mmbbb'])],
};

// Rich crimson-wine cloth folds behind shoulders/back (4-connected multi-pixel clusters)
const capeStamp = (anchor: readonly [number, number], rows: readonly string[]): SocketStamp => ({
  anchor, rows: consolidateStampRows(rows), colors: c,
});

const capeClusters: Partial<Record<CapePoseState, readonly SocketStamp[]>> = {
  // Folds are long bands (shadow q -> mid t -> lit v) so the cloth reads as hanging/streaming planes.
  rest: [capeStamp([-10, -2], [
    '...qqqtt..',
    '..qqqtttt.',
    '.qqqttvvt.',
    '.qqttvvvt.',
    'qqqttvvt..',
    'qqqqtt....',
  ])],
  sway: [capeStamp([-11, -2], [
    '....qqqtt.',
    '..qqqqtttt',
    '.qqqttvvvt',
    'qqqttvvvt.',
    'qqqttvvt..',
    'qqqqtt....',
  ])],
  run: [capeStamp([-13, -3], [
    '.....qqqtt..',
    '..qqqqttvvt.',
    'qqqqttvvvvtt',
    'qqqtttttqq..',
    'qq..........',
  ])],
  coil: [capeStamp([-12, -4], [
    '...qqqqtt..',
    '.qqqqttvvt.',
    'qqqttvvvtt.',
    'qqqttqqqq..',
    'qqqq.......',
  ])],
  snap: [capeStamp([-16, -4], [
    '......qqqqttt..',
    '..qqqqttvvvvvt.',
    'qqqqtttvvvvvtt.',
    'qqqtttvvqqqqq..',
    'qqqqqq.........',
  ])],
  dash: [capeStamp([-15, -3], [
    '....qqqttt..',
    '.qqqttvvvvtt',
    'qqqtvvvttt..',
    'qqqqq.......',
  ])],
  fall: [capeStamp([-10, -7], [
    '.qqqq..',
    'qqqttq.',
    'qqqttq.',
    '.qqqq..',
    '..qqq..',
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
      { socket: 'hilt', anchor: [0, 0], rows: ['bb'], colors: c, overwrite: true },
    ],
    'run:0': [
      { socket: 'hilt', anchor: [0, 0], rows: ['bb'], colors: c, overwrite: true },
    ],
    'run:4': [
      { socket: 'hilt', anchor: [0, 0], rows: ['bb'], colors: c, overwrite: true },
    ],
    'attack:4': [
      { socket: 'hilt', anchor: [-1, 0], rows: ['bb'], colors: c, overwrite: true },
    ],
    'attack:8': [
      { socket: 'hilt', anchor: [0, 0], rows: ['bb'], colors: c, overwrite: true },
    ],
    'jump:2': [
      { socket: 'hilt', anchor: [0, 0], rows: ['bb'], colors: c, overwrite: true },
    ],
    'dash:1': [
      { socket: 'hilt', anchor: [0, 0], rows: ['bb'], colors: c, overwrite: true },
    ],
  },
  // Mid-steel blade body with a bright edge only, so the sword stops dominating the highlight budget.
  swordColors: { edge: steel[4], light: steel[3], body: steel[2], guard: gold[3], grip: gold[1] },
};
