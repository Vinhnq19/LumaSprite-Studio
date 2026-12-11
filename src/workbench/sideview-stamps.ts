import { drawCrescentSmear, MANNEQUIN_LAYERS } from '../rig/mannequin.ts';
import type { LayeredMannequinBuffers, RigDirection } from '../rig/mannequin.ts';
import { WARRIOR_PALETTE_SPEC } from './sideview-palettes.ts';
import type { SideviewPaletteSpec } from './sideview-palettes.ts';
import type { BodyPoseState, CapePoseState, SideviewPoseMeta } from './sideview-poses.ts';
import { drawTaperedWeaponSmear } from './sideview-smear.ts';
import type { KnightPose, ScultaActionPreset, ScultaGBuffer, ScultaHeadStyle, ScreenPoint } from './sculta-rasterizer.ts';
import { SALLET_KNIGHT_STAMPS } from './stamps/sallet-knight.ts';

export { SALLET_KNIGHT_STAMPS };
export { CRYPT_HALBERDIER_STAMPS } from './stamps/crypt-halberdier.ts';
export type { BodyPoseState, CapePoseState, HeadPoseState } from './sideview-poses.ts';

export interface SideviewHeadStamp {
  rows: readonly string[];
  colors: Readonly<Record<string, number>>;
  anchor: readonly [number, number];
}

export interface SocketStamp extends SideviewHeadStamp {
  overwrite?: boolean;
}

export interface SideviewStampContext {
  frameIndex: number;
  frameCount: number;
  weaponTrail?: Parameters<typeof drawTaperedWeaponSmear>[4];
  paletteSpec?: SideviewPaletteSpec;
  action: ScultaActionPreset;
}

export interface SideviewStampSet {
  id: string;
  paletteSpec?: SideviewPaletteSpec;
  heads: Readonly<Record<ScultaHeadStyle, SideviewHeadStamp | Partial<Record<NonNullable<SideviewPoseMeta['headState']>, readonly SideviewHeadStamp[]>>>>;
  bodyClusters?: Partial<Record<BodyPoseState, readonly SocketStamp[]>>;
  capeClusters?: Partial<Record<CapePoseState, readonly SocketStamp[]>>;
  framePatches?: Readonly<Record<string, readonly (SocketStamp & {
    socket?: 'headCenter' | 'chestCenter' | 'beltCenter' | 'hilt';
  })[]>>;
  swordColors: { edge: number; light: number; body: number; guard: number; grip: number };
  weaponKind?: 'broadsword' | 'halberd';
  skipBodyHeadRaster?: boolean;
}

/**
 * Merges 1–2px same-color clusters of an ASCII stamp into the dominant neighboring color so the art reads as
 * planes instead of speckle. Characters in `keep` (eyes, brow ink, specular glints) stay as deliberate accents;
 * clusters with no colored neighbor (silhouette tips) are left alone.
 */
export function consolidateStampRows(rows: readonly string[], keep = '', passes = 3): string[] {
  // Neighboring specks can vote for each other, so repeat until stable.
  const once = consolidateOnce(rows, keep);
  return passes > 1 && once.some((row, i) => row !== rows[i]) ? consolidateStampRows(once, keep, passes - 1) : once;
}

function consolidateOnce(rows: readonly string[], keep: string): string[] {
  const grid = rows.map(row => [...row]);
  const at = (x: number, y: number) => rows[y]?.[x];
  const seen = new Set<number>();
  const key = (x: number, y: number) => y * 1024 + x;
  const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      const ch = rows[y][x];
      if (ch === '.' || seen.has(key(x, y))) continue;
      const cluster: [number, number][] = [[x, y]];
      seen.add(key(x, y));
      for (let k = 0; k < cluster.length; k++) {
        for (const [dx, dy] of sides) {
          const nx = cluster[k][0] + dx, ny = cluster[k][1] + dy;
          if (at(nx, ny) !== ch || seen.has(key(nx, ny))) continue;
          seen.add(key(nx, ny));
          cluster.push([nx, ny]);
        }
      }
      if (cluster.length > 2 || keep.includes(ch)) continue;
      const votes = new Map<string, number>();
      for (const [cx, cy] of cluster) {
        for (const [dx, dy] of sides) {
          const n = at(cx + dx, cy + dy);
          if (n && n !== '.' && n !== ch && !keep.includes(n)) votes.set(n, (votes.get(n) ?? 0) + 1);
        }
      }
      let pick = '', best = 0;
      for (const [n, count] of votes) if (count > best) [pick, best] = [n, count];
      if (pick) for (const [cx, cy] of cluster) grid[cy][cx] = pick;
    }
  }
  return grid.map(row => row.join(''));
}

export function applySideviewCraftStamps(
  surface: { colors: Uint32Array; gbuf: ScultaGBuffer; protect: Uint8Array; layers: LayeredMannequinBuffers },
  pose: KnightPose, dir: RigDirection, stampSet: SideviewStampSet = SALLET_KNIGHT_STAMPS, context?: SideviewStampContext,
): void {
  const { gbuf, layers, protect } = surface;
  const { width, height, sockets } = gbuf;
  const facing = dir === 'left' ? -1 : 1;
  const scale = height / 64;
  const paletteSpec = stampSet.paletteSpec ?? WARRIOR_PALETTE_SPEC;
  const { smear, dust } = paletteSpec;
  const { weaponTrail } = context ?? {};
  const meta = pose.sideviewMeta;
  const headEntry = stampSet.heads[pose.headStyle];
  const headState = meta?.headState ?? 'idle';
  const headVariants = 'rows' in headEntry ? undefined
    : headEntry[headState] ?? (headState === 'stride' ? headEntry.run : undefined) ?? headEntry.idle;
  const head = 'rows' in headEntry ? headEntry : headVariants?.[(meta?.phaseFrame ?? 0) % headVariants.length];
  const weapon = layers['weapon-socket'];
  function paint(x: number, y: number, color: number, layer: Uint32Array, overwrite: boolean | 'stack' = false): void {
    if (!color || x < 0 || x >= width || y < 0 || y >= height) return;
    const i = y * width + x;
    if ((layer === weapon && layers.head[i]) || ((layer === layers.head || layer === layers.torso) && (layer === layers.head ? weapon[i] : layers.head[i]))) return;
    if ((overwrite === false && protect[i]) || (layer === layers.shadow && surface.colors[i])) return;
    if (overwrite === true) {
      for (const name of MANNEQUIN_LAYERS) {
        if (layers[name] !== layer) layers[name][i] = 0;
      }
    }
    layer[i] = surface.colors[i] = color;
    protect[i] = 1;
  }

  if (sockets.headCenter) layers.head.fill(0);
  weapon.fill(0);
  for (let i = 0; i < gbuf.partId.length; i++) {
    const part = gbuf.partNames[gbuf.partId[i]];
    if (part?.startsWith('part_weapon_') ||
        (sockets.headCenter && (part?.startsWith('part_head_') || part === 'part_plume'))) surface.colors[i] = 0;
  }

  function stamp(
    art: SocketStamp, [x, y]: ScreenPoint, layer: Uint32Array,
    accepts: (i: number) => boolean, [dx, dy] = [0, 0],
  ): void {
    const left = art.anchor[0] + dx, top = art.anchor[1] + dy;
    const columns = Math.max(0, ...art.rows.map(row => row.length));
    for (let row = Math.round(top * scale); row < Math.round((top + art.rows.length) * scale); row++) {
      const chars = art.rows[Math.floor((row + 0.5) / scale - top)];
      for (let col = Math.round(left * scale); col < Math.round((left + columns) * scale); col++) {
        const color = art.colors[chars?.[Math.floor((col + 0.5) / scale - left)]];
        const px = Math.round(x) + facing * col, py = Math.round(y) + row;
        if (px < 0 || px >= width || py < 0 || py >= height) continue;
        if (accepts(py * width + px)) paint(px, py, color, layer, art.overwrite);
      }
    }
  }

  for (const art of stampSet.capeClusters?.[meta?.capeState ?? 'rest'] ?? []) {
    stamp(art, sockets.chestCenter, layers['cape-back'], i => {
      const part = gbuf.partNames[gbuf.partId[i]];
      return !surface.colors[i] || part?.startsWith('part_cape_');
    });
  }
  for (const art of stampSet.bodyClusters?.[meta?.bodyState ?? 'upright'] ?? []) {
    stamp(art, sockets.chestCenter, layers.torso, i => {
      const part = gbuf.partNames[gbuf.partId[i]];
      return Boolean(surface.colors[i]) && (part === 'part_torso_cuirass' || part === 'part_belt');
    });
  }
  if (head && sockets.headCenter) {
    stamp(head, sockets.headCenter, layers.head, () => true, meta?.headOffset);
  }

  if (meta?.weaponStyle !== 'none') {
    const { hilt: [hx, hy], tip: [tx, ty] } = sockets.weaponTrack;
    const length = Math.hypot(tx - hx, ty - hy);
    if (length > 0) {
      const ux = (tx - hx) / length;
      const uy = (ty - hy) / length;
      const nx = facing * uy, ny = -facing * ux;
      const { edge, light, body, guard, grip } = stampSet.swordColors;
      const gripStart = stampSet === SALLET_KNIGHT_STAMPS && pose.action === 'idle' ? -2 : -3;
      const pad = (stampSet.weaponKind === 'halberd' ? 28 : 4) * scale;
      for (let y = Math.max(0, Math.floor(Math.min(hy, ty) - pad)); y <= Math.min(height - 1, Math.ceil(Math.max(hy, ty) + pad)); y++) {
        for (let x = Math.max(0, Math.floor(Math.min(hx, tx) - pad)); x <= Math.min(width - 1, Math.ceil(Math.max(hx, tx) + pad)); x++) {
          const along = ((x - hx) * ux + (y - hy) * uy) / scale;
          const across = ((x - hx) * nx + (y - hy) * ny) / scale;
          const remaining = length / scale - along;
          if (stampSet.weaponKind === 'halberd') {
            const shaftLen = Math.max(length / scale - 4.5, 8);
            const rem = shaftLen - along;
            const rearReach = meta?.smear ? -6 : pose.action === 'idle' ? -8 : -11;
            const axe = rem >= 0.4 && rem <= 6.8 && across >= 0.6 &&
              across <= 5.9 - Math.abs(rem - 3.6) * 0.40 && (rem > 1.7 || across <= 3.2);
            const backSpike = along >= shaftLen - 4.4 && along <= shaftLen - 1.8 && across <= -0.8 && across >= -3.2 + (shaftLen - 3.1 - along) * 0.4;
            const spear = rem >= -4.5 && along >= shaftLen - 3.0 && Math.abs(across) <= Math.max(0.75, (rem + 4.5) * 0.35);
            if (axe) paint(x, y, across >= 3.6 ? edge : light, weapon, 'stack');
            else if (backSpike) paint(x, y, light, weapon, 'stack');
            else if (spear) paint(x, y, across >= 0 ? edge : light, weapon, 'stack');
            else if (along >= rearReach && rem >= 0 && Math.abs(across) <= 0.85) {
              paint(x, y, Math.abs(along) < 3 ? (across < 0 ? guard : grip) : body, weapon, 'stack');
            }
          } else {
            const blade = along >= 2.75 && remaining >= 0 && Math.abs(across) <= Math.min(1.65, 0.5 + remaining);
            if (blade) paint(x, y, across >= 0.25 ? edge : across >= -0.65 || remaining < 1.4 ? light : body, weapon, 'stack');
            else if (along >= 1 && along < 2.75 && Math.abs(across) <= 2.5) paint(x, y, guard, weapon, 'stack');
            else if (along >= gripStart && along < 1 && Math.abs(across) <= 0.85) paint(x, y, grip, weapon, 'stack');
          }
        }
      }
    }
  }

  if (meta?.taperSmear && weaponTrail) {
    const effect = new Uint32Array(width * height);
    drawTaperedWeaponSmear(effect, width, height, {
      ...meta.taperSmear, sweepExtendPx: meta.taperSmear.sweepExtendPx * scale,
      peakWidthPx: meta.taperSmear.peakWidthPx * scale,
    }, { ...weaponTrail, pivot: sockets.chestCenter }, meta.taperSmear.tone === 'dash'
      ? { outer: smear.mid, mid: smear.inner, inner: paletteSpec.dust[0] } : smear, facing);
    for (let i = 0; i < effect.length; i++) paint(i % width, Math.floor(i / width), effect[i], weapon);
    if (meta.taperSmear.brokenArc) {
      const [x, y] = sockets.weaponTrack.tip.map(Math.round);
      paint(x, y, smear.outer, weapon, 'stack');
    }
  } else if (meta?.smear && width >= 7 && height >= 7) {
    const { startDeg, endDeg, outerRadius, thickness, forwardX, forwardY, tone } = meta.smear;
    const [cx, cy] = sockets.chestCenter;
    const spec = {
      center: { x: cx + facing * forwardX * scale, y: cy + forwardY * scale },
      startDeg: facing === 1 ? startDeg : 180 - startDeg, endDeg: facing === 1 ? endDeg : 180 - endDeg,
      outerRadius: outerRadius * scale, thickness: thickness * scale,
    };
    const effect = new Uint32Array(width * height);
    const outerColor = tone === 'dash' ? smear.mid : smear.outer;
    const midColor = tone === 'dash' ? smear.inner : smear.mid;
    const innerColor = smear.inner;
    drawCrescentSmear(effect, width, height, spec, outerColor, midColor);
    if (tone !== 'dash') {
      const innerBand = new Uint32Array(effect.length);
      drawCrescentSmear(innerBand, width, height,
        { ...spec, outerRadius: spec.outerRadius - spec.thickness * 0.38, thickness: spec.thickness * 0.56 },
        innerColor, innerColor);
      for (let i = 0; i < effect.length; i++) if (effect[i] === midColor && innerBand[i]) effect[i] = innerColor;
    }
    for (let i = 0; i < effect.length; i++) paint(i % width, Math.floor(i / width), effect[i], weapon);
  }

  if (context) {
    const patchFrame = stampSet === SALLET_KNIGHT_STAMPS && pose.action === 'attack'
      ? meta?.phaseFrame ?? context.frameIndex : context.frameIndex;
    for (const art of stampSet.framePatches?.[`${pose.action}:${patchFrame}`] ?? []) {
      const socket = art.socket ?? 'chestCenter';
      const point = socket === 'hilt' ? sockets.weaponTrack.hilt : sockets[socket];
      const layer = socket === 'hilt' ? weapon : socket === 'headCenter' ? layers.head : layers.torso;
      const accepts = socket === 'chestCenter' || socket === 'beltCenter'
        ? (i: number) => {
            if (layers.head[i]) return false;
            const part = gbuf.partNames[gbuf.partId[i]];
            return part === 'part_torso_cuirass' || part === 'part_belt';
          }
        : () => true;
      if (point) stamp(art, point, layer, accepts);
    }
  }

  if (meta?.dustContact) {
    for (const contact of pose.contacts) {
      const [x, y] = sockets[contact];
      for (const [dx, dy, tone] of [[2, 0, 0], [3, 0, 0], [3, -1, 1], [4, -1, 1]]) {
        paint(Math.round(x - facing * dx * scale), Math.round(y + dy * scale), dust[tone], layers.shadow);
      }
    }
  }
}
