import { luma8 } from './raster.ts';

/** pxl mask order, deliberately independent of engine-specific atlas order. */
export const TERRAIN_BITS = Object.freeze({ N: 1, E: 2, S: 4, W: 8, NE: 16, SE: 32, SW: 64, NW: 128 });
export const ATLAS_COLUMNS = 8;
export const ATLAS_ROWS = 6;
export const SPARE_SLOT = 47;
export type TileSize = 16 | 32;
export function terrainEdgeDifferences(material: Uint32Array, size: TileSize): { horizontal: number[]; vertical: number[] } {
  if ((size !== 16 && size !== 32) || !(material instanceof Uint32Array) || material.length !== size * size) throw new Error('Vật liệu phải là ô RGBA 16 hoặc 32 px.');
  const horizontal: number[] = [], vertical: number[] = [];
  for (let i = 0; i < size; i++) {
    if (material[i * size] !== material[i * size + size - 1]) horizontal.push(i);
    if (material[i] !== material[(size - 1) * size + i]) vertical.push(i);
  }
  return { horizontal, vertical };
}

/** Average adjacent-pixel contrast in a repeated tile, including two steps on each side of the join. */
export function terrainBoundaryContrast(material: Uint32Array, size: TileSize) {
  if (material.length !== size * size || material.some(color => (color & 255) !== 255)) return undefined;
  const luma = Uint8Array.from(material, luma8);
  const measure = (index: (position: number, sample: number) => number) => {
    const line = Array.from({ length: size }, (_, position) => {
      let total = 0;
      for (let sample = 0; sample < size; sample++) {
        total += Math.abs(luma[index(position, sample)] - luma[index((position + 1) % size, sample)]);
      }
      return total;
    });
    const band = line[0] + line[1] + line[size - 3] + line[size - 2] + line[size - 1];
    const inside = line.slice(0, -1).reduce((sum, n) => sum + n, 0);
    return { band: band / (5 * size), inside: inside / ((size - 1) * size) };
  };
  return { leftRight: measure((x, y) => y * size + x), topBottom: measure((y, x) => y * size + x) };
}
export type QuadrantKind = 'outer' | 'horizontal' | 'vertical' | 'inner' | 'interior';

export function canonicalMask(mask: number): number {
  if (!Number.isInteger(mask) || mask < 0 || mask > 255) throw new Error('Mask địa hình phải là số nguyên 0–255.');
  let out = mask & 15;
  for (const [diagonal, pair] of [[16, 3], [32, 6], [64, 12], [128, 9]]) {
    if ((mask & pair) === pair && (mask & diagonal)) out |= diagonal;
  }
  return out;
}

export const CANONICAL_MASKS: readonly number[] = Object.freeze([...new Set(Array.from({ length: 256 }, (_, i) => canonicalMask(i)))].sort((a, b) => a - b));

export function terrainSlot(mask: number): number { return CANONICAL_MASKS.indexOf(canonicalMask(mask)); }

export type TileTransform = 'none' | 'flip-x' | 'flip-y' | 'rot-90' | 'rot-180' | 'rot-270' | 'flip-x-rot-90' | 'flip-y-rot-90';
export interface AutoTileChoice { tileId: number; weight: number }
export interface AutoTileRule {
  same: number; other: number; target?: number; targetGroup?: string;
  allowFlipX?: boolean; allowFlipY?: boolean; allowRotate?: boolean; tiles: readonly AutoTileChoice[];
}
export interface AutoTileRuleMatch { ruleIndex: number; tileId: number; transform: TileTransform; exact: boolean; misses: number }

export function hashTerrainCell(seed: number, x: number, y: number, layerSalt: number | string = 0): number {
  let salt = 0;
  if (typeof layerSalt === 'string') {
    salt = 0x811c9dc5;
    for (let i = 0; i < layerSalt.length; i++) salt = Math.imul(salt ^ layerSalt.charCodeAt(i), 0x01000193);
  } else salt = layerSalt;
  let h = Math.imul(seed ^ salt, 0x9e3779b1) ^ Math.imul(x, 0x85ebca77) ^ Math.imul(y, 0xc2b2ae3d);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export function pickWeightedVariant<T extends { weight: number }>(choices: readonly T[], seed: number, x: number, y: number, layerSalt: number | string = 0): T {
  if (!choices.length) throw new Error('Weighted variants require at least one choice.');
  let total = 0;
  let firstPositive: T | undefined;
  let lastPositive: T | undefined;
  for (const choice of choices) {
    if (!Number.isFinite(choice.weight) || choice.weight < 0) throw new Error('Variant weights must be finite and non-negative.');
    if (choice.weight > 0) {
      firstPositive ??= choice;
      lastPositive = choice;
    }
    total += choice.weight;
  }
  if (!Number.isFinite(total) || total <= 0 || !firstPositive || !lastPositive) throw new Error('Total variant weight must be finite and positive.');
  const roll = hashTerrainCell(seed, x, y, layerSalt) / 0x100000000;
  if (roll === 0) return firstPositive;
  let cumulative = 0;
  for (const choice of choices) {
    if (choice.weight === 0) continue;
    cumulative += choice.weight;
    if (roll < cumulative / total) return choice;
  }
  return lastPositive;
}

const clockwiseBits = [1, 16, 2, 32, 4, 64, 8, 128]; // N, NE, E, SE, S, SW, W, NW
// Image of north (in eighth-turns), and direction around the transformed ring.
const orientation: Record<TileTransform, readonly [number, number]> = {
  none: [0, 1], 'flip-x': [0, -1], 'flip-y': [4, -1], 'rot-90': [2, 1],
  'rot-180': [4, 1], 'rot-270': [6, 1], 'flip-x-rot-90': [2, -1], 'flip-y-rot-90': [6, -1],
};
export function transformMask(mask: number, transform: TileTransform): number {
  const [start, direction] = orientation[transform];
  let result = 0;
  for (let i = 0; i < 8; i++) if (mask & clockwiseBits[i]) result |= clockwiseBits[(start + direction * i) & 7];
  return result;
}

export function reachableTransforms(allowFlipX = false, allowFlipY = false, allowRotate = false): readonly TileTransform[] {
  const transforms: TileTransform[] = ['none'];
  const all = allowRotate && (allowFlipX || allowFlipY);
  if (all || allowFlipX) transforms.push('flip-x');
  if (all || allowFlipY) transforms.push('flip-y');
  if (allowRotate) transforms.push('rot-90', 'rot-180', 'rot-270');
  else if (allowFlipX && allowFlipY) transforms.push('rot-180');
  if (all) transforms.push('flip-x-rot-90', 'flip-y-rot-90');
  return transforms;
}

export function buildBlob47Rules(tileIds?: readonly number[]): AutoTileRule[] {
  return CANONICAL_MASKS.map((same, slot) => ({
    same, other: (15 | canonicalMask(same | 240)) & ~same,
    tiles: [{ tileId: tileIds?.[slot] ?? slot + 1, weight: 1 }],
  }));
}

function popcount(mask: number): number {
  let count = 0;
  for (let bits = mask & 255; bits; bits &= bits - 1) count++;
  return count;
}

export function buildWetShoreRules(wetGroup: string, shoreTileFor: (sameMask: number, wetMask: number) => number | undefined, cardinalOnly = true): AutoTileRule[] {
  const rules: AutoTileRule[] = [];
  for (const { same, other } of buildBlob47Rules()) {
    const open = ~same & (cardinalOnly ? 15 : 255);
    for (let wet = open; wet; wet = (wet - 1) & open) {
      const tileId = shoreTileFor(same, wet);
      if (tileId !== undefined && Number.isInteger(tileId) && tileId > 0 && tileId <= 0xffffffff) {
        // Require wet bits absent from sameMask (including diagonals when cardinalOnly=false) for stacked maps.
        rules.push({ same, other: other | wet, target: wet, targetGroup: wetGroup, tiles: [{ tileId, weight: 1 }] });
      }
    }
  }
  return rules.sort((a, b) => popcount(b.target!) - popcount(a.target!));
}

type RuleResult = Pick<AutoTileRuleMatch, 'ruleIndex' | 'transform' | 'misses'>;
function compileRules(rules: readonly AutoTileRule[], buildTable: boolean) {
  const expanded = rules.flatMap((rule, ruleIndex) => rule.tiles.length
    ? reachableTransforms(rule.allowFlipX, rule.allowFlipY, rule.allowRotate).map(transform => ({
      ruleIndex, transform, same: transformMask(rule.same, transform), other: transformMask(rule.other, transform),
      target: transformMask(rule.target ?? 0, transform), group: rule.targetGroup ?? '',
    })) : []);
  function match(mask: number, targets?: Readonly<Record<string, number>>): RuleResult | null {
    let best: RuleResult | null = null;
    for (const { same, other, target, group, ruleIndex, transform } of expanded) {
      const targetMask = targets && Object.hasOwn(targets, group) ? targets[group] : 0;
      const misses = popcount(same & ~mask) + popcount(other & mask) + popcount(target & ~targetMask);
      if (!misses) return { ruleIndex, transform, misses };
      if (!best || misses < best.misses) best = { ruleIndex, transform, misses };
    }
    return best;
  }
  if (!buildTable || expanded.some(rule => rule.target)) return match;
  const table = Array.from({ length: 256 }, (_, mask) => match(mask));
  return (mask: number) => table[mask];
}
const ruleCache = new WeakMap<readonly AutoTileRule[], ReturnType<typeof compileRules>>();

function isImmutableRuleList(rules: readonly AutoTileRule[]): boolean {
  return Object.isFrozen(rules) && rules.every(r => Object.isFrozen(r) && Object.isFrozen(r.tiles));
}

export function resolveAutoTileRule(rules: readonly AutoTileRule[], sameMask: number, options: {
  targetMasks?: Readonly<Record<string, number>>; seed?: number; x?: number; y?: number; layerSalt?: number | string;
} = {}): AutoTileRuleMatch | null {
  let lookup: ReturnType<typeof compileRules> | undefined;
  if (isImmutableRuleList(rules)) {
    lookup = ruleCache.get(rules);
    if (!lookup) { lookup = compileRules(rules, true); ruleCache.set(rules, lookup); }
  } else {
    lookup = compileRules(rules, false);
  }
  const match = lookup(sameMask & 255, options.targetMasks);
  if (!match) return null;
  const { tileId } = pickWeightedVariant(rules[match.ruleIndex].tiles, options.seed ?? 0, options.x ?? 0, options.y ?? 0, options.layerSalt);
  return { ...match, exact: match.misses === 0, tileId };
}

export function quadrantKind(horizontal: boolean, vertical: boolean, diagonal: boolean): QuadrantKind {
  if (!horizontal && !vertical) return 'outer';
  if (!horizontal) return 'vertical';
  if (!vertical) return 'horizontal';
  return diagonal ? 'interior' : 'inner';
}

export interface TerrainAssembly {
  tileSize: TileSize;
  /** Transparent edge inset, in native pixels. No smoothing or resampling. */
  inset: number;
  sampling: 'repeat' | 'mirror';
}

/** Build five NW quadrant shapes from one native square material. Each other
 * quadrant uses the same rules reflected geometrically, but texture sampling
 * stays in tile coordinates so the source is never silently rescaled. */
export function assembleTerrain(material: Uint32Array, options: TerrainAssembly): { w: number; h: number; data: Uint32Array; palette: number[] } {
  const { tileSize: size, inset, sampling } = options;
  if (size !== 16 && size !== 32) throw new Error('Ô địa hình chỉ hỗ trợ 16 hoặc 32 px.');
  if (!(material instanceof Uint32Array) || material.length !== size * size) throw new Error('Chọn vật liệu vuông có đúng kích thước ô; không tự co ảnh.');
  if (!Number.isInteger(inset) || inset < 1 || inset >= size / 2) throw new Error('Độ dày mép phải từ 1 đến nửa ô trừ 1 px.');
  if (sampling !== 'repeat' && sampling !== 'mirror') throw new Error('Cách lấy mẫu vật liệu không hợp lệ.');
  if (!material.some(c => c & 255)) throw new Error('Vật liệu đang rỗng. Vẽ hoặc áp dụng vật liệu trước khi dựng tileset.');
  const w = ATLAS_COLUMNS * size, h = ATLAS_ROWS * size, half = size / 2;
  const data = new Uint32Array(w * h);
  // NW, NE, SE, SW. h/v here mean the two adjacent cardinal neighbors.
  const quadrants = [[8, 1, 128], [2, 1, 16], [2, 4, 32], [8, 4, 64]];
  for (let slot = 0; slot <= SPARE_SLOT; slot++) {
    const mask = CANONICAL_MASKS[slot];
    const ox = slot % ATLAS_COLUMNS * size, oy = Math.floor(slot / ATLAS_COLUMNS) * size;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const right = x >= half, bottom = y >= half;
      const q = bottom ? (right ? 2 : 3) : (right ? 1 : 0);
      const u = right ? size - 1 - x : x, v = bottom ? size - 1 - y : y;
      const [horizontal, vertical, diagonal] = quadrants[q];
      const kind = mask === undefined ? 'interior' : quadrantKind(!!(mask & horizontal), !!(mask & vertical), !!(mask & diagonal));
      const keep = kind === 'interior' || (kind === 'outer' ? u >= inset && v >= inset
        : kind === 'vertical' ? u >= inset : kind === 'horizontal' ? v >= inset : u >= inset || v >= inset);
      if (!keep) continue;
      const sx = sampling === 'mirror' ? (right ? size - 1 - x : x) : x;
      const sy = sampling === 'mirror' ? (bottom ? size - 1 - y : y) : y;
      data[(oy + y) * w + ox + x] = material[sy * size + sx];
    }
  }
  return { w, h, data, palette: [...new Set(data)].filter(c => c & 255) };
}
