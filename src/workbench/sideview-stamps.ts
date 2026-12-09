import { DEFAULT_MANNEQUIN_PALETTE, drawCrescentSmear } from '../rig/mannequin.ts';
import type { LayeredMannequinBuffers, RigDirection } from '../rig/mannequin.ts';
import { WARRIOR_RAMPS } from './palette-snapper.ts';
import type { KnightPose, ScultaGBuffer, ScultaHeadStyle } from './sculta-rasterizer.ts';

export interface SideviewHeadStamp {
  rows: readonly string[];
  colors: Readonly<Record<string, number>>;
  anchor: readonly [number, number];
}

export interface SideviewStampSet {
  id: string;
  heads: Readonly<Record<ScultaHeadStyle, SideviewHeadStamp>>;
  swordColors: { edge: number; light: number; body: number; guard: number; grip: number };
  skipBodyHeadRaster?: boolean;
}

const { steel, skin, crest, gold, smear, dust, sapphire } = WARRIOR_RAMPS;
const colors = {
  o: DEFAULT_MANNEQUIN_PALETTE.outline, d: steel[1], s: steel[2], l: steel[3], p: steel[4],
  k: crest[0], r: crest[1], h: crest[2], c: crest[3], f: skin[3], w: skin[2], e: sapphire[1], g: 0xfbffe2ff,
};
const openSallet = {
  colors, anchor: [-7, -2],
  rows: [
    '.....hccc....',
    '...hhccsll...',
    '..hccslppls..',
    '..rrhslppls..',
    '.rrdssllllsd.',
    'rrrdsssssssd.',
    'rrrdsswffffw.',
    '.rrddooffokw.',
    '..r.dgeffekr.',
    '....wwffffw..',
    '.....wwffw...',
    '......www....',
  ],
} satisfies SideviewHeadStamp;

export const SALLET_KNIGHT_STAMPS: SideviewStampSet = {
  id: 'sallet-knight',
  skipBodyHeadRaster: true,
  heads: {
    'open-sallet': openSallet,
    'closed-visor': {
      ...openSallet,
      rows: [...openSallet.rows.slice(0, 6), 'rhdssdsssss.', '.rddsddoooss.', '..r.dsssssds.', '....ddsssd..', '.....ddsd...', '......ddd...'],
    },
    unhelmed: {
      ...openSallet,
      rows: [
        '.....hhhh....', '...hhcccch...', '..hhcccchhh..', '..hcccchhhhr.',
        '.rhccchhhhr..', 'rhhchhhwfff..', 'rhhhrwfffffw.', '.rhhrffoeefff',
        '..r.rffoeefff', '....rwwffffw.', '.....rwwffw..', '......rwww...',
      ],
    },
  },
  swordColors: { edge: steel[4], light: steel[3], body: steel[2], guard: gold[3], grip: gold[1] },
};

export function applySideviewCraftStamps(
  surface: { colors: Uint32Array; gbuf: ScultaGBuffer; protect: Uint8Array; layers: LayeredMannequinBuffers },
  pose: KnightPose, dir: RigDirection, stampSet: SideviewStampSet = SALLET_KNIGHT_STAMPS,
): void {
  const { gbuf, layers, protect } = surface;
  const { width, height, sockets } = gbuf;
  const facing = dir === 'left' ? -1 : 1;
  const scale = height / 64;
  const head = stampSet.heads[pose.headStyle];
  const meta = pose.sideviewMeta;
  const weapon = layers['weapon-socket'];
  function paint(x: number, y: number, color: number, layer: Uint32Array): void {
    if (!color || x < 0 || x >= width || y < 0 || y >= height) return;
    const i = y * width + x;
    if (protect[i] || (layer === layers.shadow && surface.colors[i])) return;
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

  if (sockets.headCenter) {
    const [x, y] = sockets.headCenter;
    const [dx, dy] = meta?.headOffset ?? [0, 0];
    const left = head.anchor[0] + dx, top = head.anchor[1] + dy;
    const columns = Math.max(...head.rows.map(row => row.length));
    for (let row = Math.round(top * scale); row < Math.round((top + head.rows.length) * scale); row++) {
      const chars = head.rows[Math.floor((row + 0.5) / scale - top)];
      for (let col = Math.round(left * scale); col < Math.round((left + columns) * scale); col++) {
        const color = head.colors[chars?.[Math.floor((col + 0.5) / scale - left)]];
        paint(Math.round(x) + facing * col, Math.round(y) + row, color, layers.head);
      }
    }
  }

  if (meta?.weaponStyle !== 'none') {
    const { hilt: [hx, hy], tip: [tx, ty] } = sockets.weaponTrack;
    const length = Math.hypot(tx - hx, ty - hy);
    if (length > 0) {
      const ux = (tx - hx) / length, uy = (ty - hy) / length;
      const nx = facing * uy, ny = -facing * ux;
      const { edge, light, body, guard, grip } = stampSet.swordColors;
      const pad = 4 * scale;
      for (let y = Math.max(0, Math.floor(Math.min(hy, ty) - pad)); y <= Math.min(height - 1, Math.ceil(Math.max(hy, ty) + pad)); y++) {
        for (let x = Math.max(0, Math.floor(Math.min(hx, tx) - pad)); x <= Math.min(width - 1, Math.ceil(Math.max(hx, tx) + pad)); x++) {
          const along = ((x - hx) * ux + (y - hy) * uy) / scale;
          const across = ((x - hx) * nx + (y - hy) * ny) / scale;
          const remaining = length / scale - along;
          const blade = along >= 2.75 && remaining >= 0 && Math.abs(across) <= Math.min(1.65, 0.5 + remaining);
          if (blade) paint(x, y, across >= 0.25 ? edge : across >= -0.65 || remaining < 1.4 ? light : body, weapon);
          else if (along >= 1 && along < 2.75 && Math.abs(across) <= 2.5) paint(x, y, guard, weapon);
          else if (along >= -3 && along < 1 && Math.abs(across) <= 0.85) paint(x, y, grip, weapon);
        }
      }
    }
  }

  if (meta?.smear && width >= 7 && height >= 7) {
    const { startDeg, endDeg, outerRadius, thickness, forwardX, forwardY, tone } = meta.smear;
    const [cx, cy] = sockets.chestCenter;
    const spec = {
      center: { x: cx + facing * forwardX * scale, y: cy + forwardY * scale },
      startDeg: facing === 1 ? startDeg : 180 - startDeg, endDeg: facing === 1 ? endDeg : 180 - endDeg,
      outerRadius: outerRadius * scale, thickness: thickness * scale,
    };
    const effect = new Uint32Array(width * height);
    const highlight = tone === 'dash' ? smear.mid : smear.outer;
    drawCrescentSmear(effect, width, height, spec, highlight, tone === 'dash' ? smear.inner : smear.mid);
    if (tone !== 'dash') {
      const innerBand = new Uint32Array(effect.length);
      drawCrescentSmear(innerBand, width, height,
        { ...spec, outerRadius: spec.outerRadius - spec.thickness * 0.38, thickness: spec.thickness * 0.56 },
        smear.inner, smear.inner);
      for (let i = 0; i < effect.length; i++) if (effect[i] === smear.mid && innerBand[i]) effect[i] = smear.inner;
    }
    for (let i = 0; i < effect.length; i++) paint(i % width, Math.floor(i / width), effect[i], weapon);
  }

  if (meta?.dustContact) {
    for (const contact of pose.contacts) {
      const [x, y] = sockets[contact];
      for (const [dx, dy, tone] of [[3, -1, 0], [4, -1, 0], [5, -1, 1], [6, -2, 1], [7, -2, 0]]) {
        paint(Math.round(x - facing * dx * scale), Math.round(y + dy * scale), dust[tone], layers.shadow);
      }
    }
  }
}
