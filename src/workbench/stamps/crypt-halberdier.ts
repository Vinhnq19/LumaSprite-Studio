import { CRYPT_HALBERDIER_PALETTE_SPEC as paletteSpec } from '../sideview-palettes.ts';
import type { HeadPoseState, SideviewHeadStamp, SideviewStampSet } from '../sideview-stamps.ts';

const { steel, face } = paletteSpec.roles;
const { gold, cape } = paletteSpec.ramps;
const colors = {
  d: steel[1], s: steel[2], l: steel[3], p: steel[4],
  k: steel[0], o: paletteSpec.outline, e: face[0], b: face[1],
  f: steel[3], w: steel[2],
};
const halberdierHead = {
  colors,
  anchor: [-7, -3] as const,
  rows: [
    'pl..........lp',
    'ls..dddddd..sl',
    '.ssddsppsddss.',
    '..kddsppsddk..',
    '..kkddddddkk..',
    '..kkddooookk..',
    '...kooebffek..',
    '...kkobffbbk..',
    '....kkffffk...',
    '....kkffffk...',
    '.....kwwffk...',
    '......kwwk....',
    '.......kk.....',
  ],
} satisfies SideviewHeadStamp;

function poses(head: SideviewHeadStamp): Record<HeadPoseState, readonly SideviewHeadStamp[]> {
  const shifted = (x: number, y: number): SideviewHeadStamp => ({
    ...head, anchor: [head.anchor[0] + x, head.anchor[1] + y],
  });
  return {
    idle: [head, head, shifted(0, 1), head, head, head],
    run: [head, shifted(0, 1)],
    windup: [shifted(-1, 0)],
    impact: [shifted(1, 0)],
    air: [shifted(0, -1)],
    hurt: [shifted(-1, 1)],
    death: [shifted(-1, 1)],
  };
}

export const CRYPT_HALBERDIER_STAMPS: SideviewStampSet = {
  id: 'crypt-halberdier',
  paletteSpec,
  skipBodyHeadRaster: true,
  weaponKind: 'halberd',
  heads: {
    'open-sallet': poses(halberdierHead),
    'closed-visor': poses(halberdierHead),
    unhelmed: poses(halberdierHead),
  },
  bodyClusters: {
    upright: [{ anchor: [-2, -2], rows: ['lss', 'ssd'], colors }],
    lean: [{ anchor: [-2, -3], rows: ['ls.', '.sd', '..d'], colors }],
    lunge: [{ anchor: [0, -2], rows: ['.ls', 'ssd'], colors }],
    overhead: [{ anchor: [-1, -3], rows: ['ls', 'sd'], colors }],
    recoil: [{ anchor: [-2, -1], rows: ['sd', '.d'], colors }],
    prone: [{ anchor: [-1, 0], rows: ['ssd'], colors }],
  },
  capeClusters: {
    rest: [{ anchor: [-4, 2], rows: ['.h', 'hd', '.d'], colors: { h: cape[2], d: cape[1] } }],
    sway: [{ anchor: [-5, 3], rows: ['.hh', 'hd.', 'd..'], colors: { h: cape[2], d: cape[1] } }],
    run: [{ anchor: [-8, 1], rows: ['.hh', 'hd.', 'd..'], colors: { h: cape[2], d: cape[1] } }],
    coil: [{ anchor: [-5, 1], rows: ['.hh', 'd.h', '.d.'], colors: { h: cape[2], d: cape[1] } }],
    snap: [{ anchor: [-9, 1], rows: ['...h', '..hd', 'hdd.'], colors: { h: cape[2], d: cape[1] } }],
    dash: [{ anchor: [-9, 0], rows: ['..hh', 'hhd.'], colors: { h: cape[2], d: cape[1] } }],
    fall: [{ anchor: [-4, -1], rows: ['.h', 'hd', 'd.'], colors: { h: cape[2], d: cape[1] } }],
  },
  framePatches: {
    'attack:6': [{ socket: 'chestCenter', anchor: [1, -2], rows: ['ls'], colors, overwrite: true }],
    'attack:9': [{ socket: 'hilt', anchor: [0, 0], rows: ['g'], colors: { g: gold[2] }, overwrite: true }],
  },
  swordColors: { edge: steel[4], light: steel[3], body: steel[2], guard: gold[2], grip: gold[1] },
};
