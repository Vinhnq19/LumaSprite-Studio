import { DEFAULT_MANNEQUIN_PALETTE } from '../rig/mannequin.ts';
import { WARRIOR_KNIGHT_PALETTE, WARRIOR_RAMPS } from './palette-snapper.ts';
import type { GlbMaterialId } from './sculta-rasterizer.ts';

export interface SideviewPaletteRoles {
  outline: number;
  helm: readonly number[];
  face: readonly number[];
  eyes: readonly number[];
  steel: readonly number[];
  whiteHighlight: number;
  lightHighlight: number;
  smearOuter: number;
  smearMid: number;
  smearInner: number;
  dust: readonly [number, number];
}

export interface SideviewPaletteSpec {
  id: string;
  ramps: Record<GlbMaterialId, readonly number[]>;
  outline: number;
  smear: { outer: number; mid: number; inner: number };
  dust: readonly [number, number];
  colors: readonly number[];
  roles: SideviewPaletteRoles;
  /**
   * Side-view sel-out art direction. `inkShare`: fraction of silhouette border pixels inked (default 0.19);
   * `darkenRim`: keep the brightest ramp step off the silhouette edge. Frost-lit characters keep bright rims.
   */
  selOut?: { inkShare: number; darkenRim: boolean };
  /** Side-view lightness offset per material (before ramp quantization), to build the figure's dark value anchor. */
  valueBias?: Partial<Record<GlbMaterialId, number>>;
}

export function paletteColorsFromSpec(spec: Omit<SideviewPaletteSpec, 'colors'>): readonly number[] {
  return [...new Set([
    ...Object.values(spec.ramps).flat(), spec.outline, ...Object.values(spec.smear), ...spec.dust,
    ...spec.roles.face, ...spec.roles.eyes,
  ].filter(color => (color & 255) === 255))];
}

function definePalette(
  spec: Omit<SideviewPaletteSpec, 'colors' | 'roles'>,
  steel: readonly number[], face: readonly number[], eyes: readonly number[],
): SideviewPaletteSpec {
  const { outline, smear, dust, ramps } = spec;
  const roles: SideviewPaletteRoles = {
    outline, steel, face, eyes, helm: [...ramps.helm_crest, ...face],
    whiteHighlight: smear.outer, lightHighlight: steel[steel.length - 2] ?? smear.mid,
    smearOuter: smear.outer, smearMid: smear.mid, smearInner: smear.inner, dust,
  };
  return { ...spec, roles, colors: paletteColorsFromSpec({ ...spec, roles }) };
}

const shadow = [DEFAULT_MANNEQUIN_PALETTE.shadowSolid];
const warrior = WARRIOR_RAMPS;
const warriorSpec = definePalette({
  id: 'warrior', outline: DEFAULT_MANNEQUIN_PALETTE.outline, smear: warrior.smear, dust: warrior.dust,
  ramps: {
    shadow, armor: warrior.steel, armor_hi: warrior.steel, blade_edge: warrior.steel,
    gold: warrior.gold, skin: warrior.skin, helm_crest: warrior.crest, cape: warrior.cloth,
    sapphire: warrior.sapphire, boots: warrior.boots,
  },
}, warrior.steel, warrior.skin.slice(-2), [0x120022ff, 0x1b1428ff, 0x2c2c2cff, 0x2e5887ff]);

export const WARRIOR_PALETTE_SPEC: SideviewPaletteSpec = {
  ...warriorSpec, colors: [...new Set([...WARRIOR_KNIGHT_PALETTE, ...warriorSpec.colors])],
};

const salletSteel = [0x1b1d30ff, 0x292f45ff, 0x637394ff, 0xa8bbd4ff, 0xe6f0faff, 0xfcfdffff];
const salletCloth = [0x1b081bff, 0x42102cff, 0x561427ff, 0xb23143ff, 0xd95757ff];
const salletGold = [0x4a1d12ff, 0x853d1cff, 0xc77428ff, 0xebb04bff, 0xfbf0b8ff];
const salletSkin = [0x7c351eff, 0xbe6b39ff, 0xf0a360ff, 0xfde1b0ff];

export const SALLET_KNIGHT_PALETTE_SPEC: SideviewPaletteSpec = definePalette({
  id: 'sallet-knight', outline: 0x1b081bff,
  // Warrior-V1.3 dark-border share is 0.24-0.32; still under the 0.18 ink-on-border gate.
  selOut: { inkShare: 0.24, darkenRim: true },
  // Warrior-V1.3 keeps ~half of torso and legs in the darkest values; push cloth, lower armor and boots down.
  valueBias: { cape: -0.12, armor: -0.08, boots: -0.10, gold: -0.10 },
  smear: { outer: 0xfcfdffff, mid: 0xa8bbd4ff, inner: 0x7b6ea8ff }, dust: [0x637394ff, 0xa8bbd4ff],
  ramps: {
    // armor gets a 4th lit step so arms/greaves show a lit plane instead of one flat mid-steel mass.
    shadow, armor: salletSteel.slice(0, 4), armor_hi: salletSteel.slice(1, 4), blade_edge: salletSteel.slice(3),
    gold: salletGold, skin: salletSkin, helm_crest: salletGold, cape: salletCloth, sapphire: salletCloth,
    boots: [0x1b1d30ff, ...salletGold.slice(0, 3)],
  },
}, salletSteel, salletSkin.slice(-2), [0x1b081bff, 0x1b1d30ff, 0x1d2b53ff]);

const cryptSteel = [0x121929ff, 0x26344dff, 0x455c80ff, 0x7b95baff, 0xc3d6ebff, 0xf2f8ffff];
const cryptCloth = [0x14243dff, 0x265285ff, 0x478ec9ff, 0x87d0ffff];
const cryptLeather = [0x2b1b1dff, 0x59352cff, 0x915a3eff, 0xb6c7deff];
const cryptVisor = [0xd6f3ffff, 0x99e2ffff];

export const CRYPT_HALBERDIER_PALETTE_SPEC: SideviewPaletteSpec = definePalette({
  id: 'crypt-halberdier', outline: 0x0b0f1bff,
  smear: { outer: 0xf2f8ffff, mid: 0x87d0ffff, inner: 0x2d6499ff }, dust: [0x455c80ff, 0x7b95baff],
  ramps: {
    shadow, armor: cryptSteel.slice(0, 3), armor_hi: cryptSteel.slice(2, 5), blade_edge: cryptSteel.slice(3),
    gold: cryptLeather, skin: cryptLeather, helm_crest: cryptVisor,
    cape: cryptCloth, sapphire: cryptCloth, boots: cryptSteel.slice(0, 4),
  },
}, cryptSteel, cryptVisor, cryptSteel.slice(0, 2));
