import { DEFAULT_MANNEQUIN_PALETTE, drawCrescentSmear, MANNEQUIN_LAYERS } from '../rig/mannequin.ts';
import type { LayeredMannequinBuffers, RigDirection } from '../rig/mannequin.ts';
import { cleanOutlineCorners } from '../rig/rotsprite.ts';
import { channels, Img, pack } from '../studio/raster.ts';
import { WARRIOR_RAMPS } from './palette-snapper.ts';
import {
  createScultaGBuffer, evaluateKnightPose, GLB_MATERIALS, isScultaLoop, rasterizeSceneGBuffer, SCULTA_FRAME_COUNTS,
} from './sculta-rasterizer.ts';
import type {
  GlbMaterialId, GlbScene, KnightPose, KnightPoseOptions, ScultaActionPreset, ScultaGBuffer, ScultaRasterOptions, ScreenPoint,
  ScultaViewProfile,
} from './sculta-rasterizer.ts';
import { evaluateSideviewPose, SIDEVIEW_KEYFRAMES } from './sideview-poses.ts';
import type { SideviewPoseMeta } from './sideview-poses.ts';
import { applySideviewCraftStamps, CRYPT_HALBERDIER_STAMPS, SALLET_KNIGHT_STAMPS } from './sideview-stamps.ts';
import type { SideviewStampSet } from './sideview-stamps.ts';
import { WARRIOR_PALETTE_SPEC } from './sideview-palettes.ts';
import type { SideviewPaletteSpec } from './sideview-palettes.ts';
import { forEachSideviewColorFlip } from './sideview-quality.ts';

export type ScultaEdgeStyle = 'warrior-selout' | 'ink-outline';

export interface ScultaClipOptions extends ScultaRasterOptions, KnightPoseOptions {
  stampSet?: SideviewStampSet;
  frameCount?: number;
  edgeStyle?: ScultaEdgeStyle;
  clusterClean?: boolean;
  temporalStabilize?: boolean;
}

export interface ScultaClipFrame {
  layers: LayeredMannequinBuffers;
  sockets: ScultaGBuffer['sockets'];
  sideviewMeta?: SideviewPoseMeta;
}

export function downsampleGBufferDominant(gbuf: ScultaGBuffer, factor: number): ScultaGBuffer {
  if (!Number.isSafeInteger(factor) || factor < 1 || gbuf.width % factor || gbuf.height % factor) {
    throw new Error('Sculta downsampling requires an integer factor that divides both dimensions.');
  }
  if (factor === 1) return gbuf;
  const width = gbuf.width / factor, height = gbuf.height / factor;
  const out = createScultaGBuffer(width, height, gbuf.partNames, gbuf.sockets);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const groups = new Map<number, number[]>();
      let opaque = 0;
      for (let dy = 0; dy < factor; dy++) {
        for (let dx = 0; dx < factor; dx++) {
          const i = (y * factor + dy) * gbuf.width + x * factor + dx;
          if (gbuf.partId[i] < 0) continue;
          opaque++;
          const key = gbuf.partId[i] * GLB_MATERIALS.length + gbuf.materialId[i];
          const samples = groups.get(key);
          if (samples) samples.push(i);
          else groups.set(key, [i]);
        }
      }
      if (opaque * 2 < factor * factor) continue;
      let winner: number[] = [], closest = Infinity;
      for (const samples of groups.values()) {
        const depth = samples.reduce((min, i) => Math.min(min, gbuf.depth[i]), Infinity);
        if (samples.length > winner.length || (samples.length === winner.length && depth < closest)) {
          winner = samples;
          closest = depth;
        }
      }
      const at = y * width + x, sample = winner[0];
      out.partId[at] = gbuf.partId[sample];
      out.materialId[at] = gbuf.materialId[sample];
      out.layerIdx[at] = gbuf.layerIdx[sample];
      let nx = 0, ny = 0, nz = 0, depth = 0;
      for (const i of winner) {
        nx += gbuf.normal[i * 3]; ny += gbuf.normal[i * 3 + 1]; nz += gbuf.normal[i * 3 + 2];
        depth += gbuf.depth[i];
      }
      const length = Math.hypot(nx, ny, nz) || 1;
      out.normal.set([nx / length, ny / length, nz / length], at * 3);
      out.depth[at] = depth / winner.length;
    }
  }
  return out;
}

const pal = DEFAULT_MANNEQUIN_PALETTE;
const opaque = (color: number) => {
  const [r, g, b, a] = channels(color);
  return a >= 128 ? pack(r, g, b) : 0;
};

function neighbors(i: number, width: number, height: number): [number, number, number, number] {
  const x = i % width;
  return [
    x > 0 ? i - 1 : -1, x + 1 < width ? i + 1 : -1,
    i >= width ? i - width : -1, i + width < width * height ? i + width : -1,
  ];
}

export function shadeMaterialBuffer(
  gbuf: ScultaGBuffer, viewProfile: ScultaViewProfile = 'topdown-4dir',
  paletteSpec: SideviewPaletteSpec = WARRIOR_PALETTE_SPEC, poseMeta?: SideviewPoseMeta, dir?: RigDirection,
): Uint32Array {
  const sideview = viewProfile === 'sideview-platformer';
  const colors = new Uint32Array(gbuf.partId.length);
  // Vertical extent per part, so tasset plates can get a lit top edge and a dark hem.
  const top = new Map<number, number>(), bottom = new Map<number, number>();
  if (sideview) {
    for (let i = 0; i < colors.length; i++) {
      const part = gbuf.partId[i], y = Math.floor(i / gbuf.width);
      if (part < 0) continue;
      top.set(part, Math.min(top.get(part) ?? y, y));
      bottom.set(part, Math.max(bottom.get(part) ?? y, y));
    }
  }
  for (let i = 0; i < colors.length; i++) {
    if (gbuf.partId[i] < 0) continue;
    const partName = gbuf.partNames[gbuf.partId[i]];
    const rawMat = GLB_MATERIALS[gbuf.materialId[i]];
    const material = sideview && partName.startsWith('part_tasset_')
      ? 'cape'
      : sideview && rawMat === 'blade_edge' && !partName.startsWith('part_weapon_') ? 'armor_hi' : rawMat;
    const ramp = paletteSpec.ramps[material];
    if (material === 'shadow') {
      colors[i] = ramp[0];
      continue;
    }
    const nx = gbuf.normal[i * 3], ny = gbuf.normal[i * 3 + 1], nz = gbuf.normal[i * 3 + 2];
    const key = Math.max(0, -0.58 * nx + 0.70 * ny + 0.41 * nz);
    const fill = Math.max(0, 0.77 * nx + 0.35 * ny + 0.53 * nz);
    const gloss = material === 'armor_hi' || material === 'gold' ? 0.10 : material === 'blade_edge' ? 0.22 : 0;
    let light = 0.17 + 0.70 * key + 0.19 * fill + gloss + (sideview ? paletteSpec.valueBias?.[material] ?? 0 : 0);
    // Tassets reuse the cape ramp but are rigid plates: the cloth fold wave only speckles them.
    if (sideview && material === 'cape' && !partName.startsWith('part_tasset_')) {
      const scale = gbuf.height / 64;
      const facing = dir === 'left' ? -1 : 1;
      const x = i % gbuf.width - gbuf.width / 2, y = Math.floor(i / gbuf.width);
      const fold = (facing * x * 0.48 + y * 0.30) / scale + nz * 1.4 + (poseMeta?.phaseFrame ?? 0) * 0.45;
      light += 0.065 * Math.sin(fold) * (0.65 + 0.35 * Math.abs(nx));
    }
    if (sideview && partName.startsWith('part_tasset_')) {
      const y0 = top.get(gbuf.partId[i])!, y1 = bottom.get(gbuf.partId[i])!;
      light += 0.2 * (0.25 - (Math.floor(i / gbuf.width) - y0) / Math.max(1, y1 - y0));
    }
    let stop = Math.max(0, Math.min(ramp.length - 1, Math.floor(light * ramp.length)));
    // Shading never lands on the ink color (the Sallet cloth ramp starts at the outline color).
    if (sideview && ramp[stop] === paletteSpec.outline && stop + 1 < ramp.length) stop++;
    if (!sideview) {
      if (material === 'cape' && stop === 0) stop = 1;
      if (material === 'skin' && stop < 2 && ny > -0.35) stop = 2;
    }
    colors[i] = ramp[stop];
  }
  return colors;
}

export function suppressIsolatedHighlightNoise(
  colors: Uint32Array, gbuf: ScultaGBuffer, protect: Uint8Array, paletteSpec: SideviewPaletteSpec = WARRIOR_PALETTE_SPEC,
): void {
  const { whiteHighlight, lightHighlight, steel } = paletteSpec.roles;
  const { width, height } = gbuf;
  for (let i = 0; i < colors.length; i++) {
    if (colors[i] !== whiteHighlight || protect[i] || GLB_MATERIALS[gbuf.materialId[i]] === 'blade_edge') continue;
    const x = i % width, y = Math.floor(i / width);
    let connected = false;
    for (let dy = -1; dy <= 1 && !connected; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const color = colors[surfaceIndex(x + dx, y + dy, width, height)];
        if (color === whiteHighlight || color === lightHighlight) { connected = true; break; }
      }
    }
    if (!connected) colors[i] = steel[2];
  }
}

function bodyMask(gbuf: ScultaGBuffer): Uint8Array {
  return Uint8Array.from(gbuf.materialId, id => Number(id >= 0 && GLB_MATERIALS[id] !== 'shadow'));
}

function logicalPartName(name: string): string {
  if (name.startsWith('part_cape_')) return 'part_cape';
  if (name.startsWith('part_leg_l_') || name === 'part_knee_l' || name === 'part_boot_l') return 'part_leg_l';
  if (name.startsWith('part_leg_r_') || name === 'part_knee_r' || name === 'part_boot_r') return 'part_leg_r';
  return name;
}

export function detectDepthAndNormalCreases(gbuf: ScultaGBuffer): Uint8Array {
  const mask = bodyMask(gbuf), creases = new Uint8Array(mask.length);
  const { width, height, partNames } = gbuf;
  const depthThreshold = 2.62 / height * 1.85;
  function compare(i: number, j: number): void {
    if (j < 0 || !mask[j]) return;
    const diff = gbuf.depth[j] - gbuf.depth[i];
    const a = i * 3, b = j * 3, n = gbuf.normal;
    const similarity = n[a] * n[b] + n[a + 1] * n[b + 1] + n[a + 2] * n[b + 2];
    const pA = logicalPartName(partNames[gbuf.partId[i]] ?? '');
    const pB = logicalPartName(partNames[gbuf.partId[j]] ?? '');
    if (pA === pB && pA === 'part_cape') return;
    const differentParts = pA !== pB;
    if ((differentParts && Math.abs(diff) > depthThreshold) ||
        (!differentParts && similarity < 0.42 && Math.abs(diff) > depthThreshold * 0.65)) {
      const recessed = diff >= 0 ? j : i;
      if (neighbors(recessed, width, height).every(k => k >= 0 && mask[k])) creases[recessed] = 1;
    }
  }
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    if (i % width + 1 < width) compare(i, i + 1);
    compare(i, i + width);
  }
  cleanOutlineCorners(creases, mask, width, height);
  // Drop isolated 1px interior pinhole creases that have no adjacent crease pixel.
  const out = creases.slice();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!creases[i]) continue;
      let linked = false;
      for (let dy = -1; dy <= 1 && !linked; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const k = surfaceIndex(x + dx, y + dy, width, height);
          if (k >= 0 && creases[k]) { linked = true; break; }
        }
      }
      if (!linked) out[i] = 0;
    }
  }
  return out;
}

export function paintSelectiveOutline(
  colors: Uint32Array, gbuf: ScultaGBuffer, creases = detectDepthAndNormalCreases(gbuf),
  edgeStyle: ScultaEdgeStyle = 'warrior-selout', paletteSpec: SideviewPaletteSpec = WARRIOR_PALETTE_SPEC,
  viewProfile: ScultaViewProfile = 'topdown-4dir',
): void {
  const mask = bodyMask(gbuf), { width, height } = gbuf;
  const sideview = viewProfile === 'sideview-platformer';
  const before = colors.slice();
  const border: { i: number; score: number }[] = [];
  let borderCount = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    if (creases[i]) colors[i] = paletteSpec.outline;
    const [l, r, t, b] = neighbors(i, width, height).map(j => Number(j < 0 || !mask[j]));
    if (l + r + t + b === 0) continue;
    borderCount++;
    if (edgeStyle === 'ink-outline') {
      colors[i] = paletteSpec.outline;
      continue;
    }
    const material = viewProfile === 'sideview-platformer' && gbuf.partNames[gbuf.partId[i]].startsWith('part_tasset_')
      ? 'cape' : GLB_MATERIALS[gbuf.materialId[i]];
    const ramp = paletteSpec.ramps[material];
    const shade = ramp.indexOf(colors[i]);
    // Preserve a material edge on top and left, and favor dark undersides and cape hems.
    const score = b * 2.2 + r * 0.6 - t * 2.5 - l * 0.7 - gbuf.normal[i * 3 + 1] +
      (material === 'cape' || material === 'boots' ? 0.65 : 0) - Math.max(0, shade - 1) * 0.6;
    if (score > 0.9 && material !== 'blade_edge' && material !== 'skin') border.push({ i, score });
    if ((t || l) && shade === 0 && ramp.length > 1) colors[i] = ramp[1];
    // The brightest step stays off the silhouette edge, so highlights read 1px inside a defined rim.
    if (sideview && paletteSpec.selOut?.darkenRim && shade === ramp.length - 1 && ramp.length > 2 && material !== 'blade_edge') {
      colors[i] = ramp[shade - 1];
    }
  }
  border.sort((a, b) => b.score - a.score || a.i - b.i);
  const inkShare = sideview ? paletteSpec.selOut?.inkShare ?? 0.19 : 0.19;
  for (const { i } of border.slice(0, Math.round(borderCount * inkShare))) colors[i] = paletteSpec.outline;
  if (sideview) dropOutlineCrumbs(colors, before, width, height, paletteSpec.outline);
}

// Sel-out picks scattered border pixels; 1–2px ink crumbs read as noise, so restore their shaded color.
function dropOutlineCrumbs(colors: Uint32Array, before: Uint32Array, width: number, height: number, outline: number): void {
  const seen = new Uint8Array(colors.length);
  for (let start = 0; start < colors.length; start++) {
    if (seen[start] || colors[start] !== outline || before[start] === outline) continue;
    const component = [start];
    seen[start] = 1;
    for (let k = 0; k < component.length && component.length <= 2; k++) {
      const x = component[k] % width, y = Math.floor(component[k] / width);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const j = surfaceIndex(x + dx, y + dy, width, height);
          if (j < 0 || seen[j] || colors[j] !== outline) continue;
          seen[j] = 1;
          component.push(j);
        }
      }
    }
    // Keep crumbs that sit on an underside (e.g. boot soles): they ground the figure.
    const underside = component.some(i => i + width >= colors.length || !colors[i + width]);
    if (component.length <= 2 && !underside) for (const i of component) colors[i] = before[i];
  }
  // Pixel-perfect pass: an ink pixel bridging one horizontal and one vertical ink neighbor is a redundant L corner.
  const ink = (x: number, y: number) => {
    const j = surfaceIndex(x, y, width, height);
    return j >= 0 && colors[j] === outline;
  };
  for (let i = 0; i < colors.length; i++) {
    if (colors[i] !== outline || before[i] === outline) continue;
    const x = i % width, y = Math.floor(i / width);
    const left = ink(x - 1, y), right = ink(x + 1, y), up = ink(x, y - 1), down = ink(x, y + 1);
    if (+left + +right !== 1 || +up + +down !== 1) continue;
    if (!ink(x + (left ? -1 : 1), y + (up ? -1 : 1))) colors[i] = before[i];
  }
}

interface PixelSurface {
  colors: Uint32Array;
  gbuf: ScultaGBuffer;
  protect: Uint8Array;
  layers: LayeredMannequinBuffers;
  sideviewMeta?: SideviewPoseMeta;
}

function surfaceIndex(x: number, y: number, width: number, height: number): number {
  return x >= 0 && x < width && y >= 0 && y < height ? y * width + x : -1;
}

function nearbyPart(gbuf: ScultaGBuffer, [x, y]: ScreenPoint, part: string, radius: number, material?: GlbMaterialId): number {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(radius) || radius < 0) return -1;
  let closest = (radius + 0.5) ** 2, winner = -1;
  const minRow = Math.max(0, Math.round(y) - radius);
  const maxRow = Math.min(gbuf.height - 1, Math.round(y) + radius);
  const minCol = Math.max(0, Math.round(x) - radius);
  const maxCol = Math.min(gbuf.width - 1, Math.round(x) + radius);
  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      const i = surfaceIndex(col, row, gbuf.width, gbuf.height);
      if (i < 0 || gbuf.partNames[gbuf.partId[i]] !== part ||
          (material && GLB_MATERIALS[gbuf.materialId[i]] !== material)) continue;
      const distance = (col - x) ** 2 + (row - y) ** 2;
      if (distance < closest) { closest = distance; winner = i; }
    }
  }
  return winner;
}

function walkLine(
  from: ScreenPoint, to: ScreenPoint, width: number, height: number, paint: (x: number, y: number) => void,
): void {
  if (!Number.isFinite(from[0]) || !Number.isFinite(from[1]) ||
      !Number.isFinite(to[0]) || !Number.isFinite(to[1])) return;
  let t0 = 0, t1 = 1;
  const dxLine = to[0] - from[0], dyLine = to[1] - from[1];
  for (const [p, q] of [
    [-dxLine, from[0] + 1],
    [dxLine, width - from[0]],
    [-dyLine, from[1] + 1],
    [dyLine, height - from[1]],
  ] as const) {
    if (p === 0) {
      if (q < 0) return;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return;
        if (r < t1) t1 = r;
      }
    }
  }
  let x = Math.round(from[0] + t0 * dxLine), y = Math.round(from[1] + t0 * dyLine);
  const ex = Math.round(from[0] + t1 * dxLine), ey = Math.round(from[1] + t1 * dyLine);
  const dx = Math.abs(ex - x), dy = -Math.abs(ey - y);
  const sx = x < ex ? 1 : -1, sy = y < ey ? 1 : -1;
  let error = dx + dy;
  const maxSteps = (width + height) * 2 + 4;
  for (let step = 0; step < maxSteps; step++) {
    paint(x, y);
    if (x === ex && y === ey) break;
    const e = 2 * error;
    if (e >= dy) { error += dy; x += sx; }
    if (e <= dx) { error += dx; y += sy; }
  }
}

export function paintSocketMicroDetails(surface: PixelSurface): void {
  const { colors, gbuf, protect, layers } = surface;
  const { sockets, width, height } = gbuf;
  const reach = Math.max(1, Math.round(height / 64));
  function paint(i: number, color: number): void {
    if (i < 0) return;
    colors[i] = color;
    protect[i] = 1;
  }
  if (sockets.faceVisible) {
    for (const eye of [sockets.eyesLeft, sockets.eyesRight]) {
      const i = nearbyPart(gbuf, eye, 'part_head_face', reach, 'skin');
      if (i < 0 || protect[i]) continue;
      paint(i, pal.outline);
      const row = Math.floor(i / width);
      const below = nearbyPart(gbuf, [i % width, row + 1], 'part_head_face', 0, 'skin');
      if (below >= 0 && !protect[below]) paint(below, pal.crease);
    }
  }
  for (const [point, part] of [
    [sockets.beltCenter, 'part_belt'], [sockets.kneeL, 'part_knee_l'], [sockets.kneeR, 'part_knee_r'],
  ] as const) {
    const i = nearbyPart(gbuf, point, part, reach);
    if (i < 0 || gbuf.normal[i * 3 + 2] < 0.25) continue;
    paint(i, WARRIOR_RAMPS.gold[3]);
    const glint = i % width > 0 ? i - 1 : -1;
    if (glint >= 0 && gbuf.partId[glint] === gbuf.partId[i]) paint(glint, WARRIOR_RAMPS.gold[4]);
  }
  const { hilt, tip } = sockets.weaponTrack;
  walkLine(hilt, tip, width, height, (x, y) => {
    const i = surfaceIndex(x, y, width, height);
    if (i < 0) return;
    const part = gbuf.partNames[gbuf.partId[i]];
    if (part === 'part_weapon_blade') {
      paint(i, WARRIOR_RAMPS.steel[4]);
    } else if ((gbuf.partId[i] < 0 || GLB_MATERIALS[gbuf.materialId[i]] === 'shadow') &&
        nearbyPart(gbuf, [x, y], 'part_weapon_blade', reach) >= 0) {
      layers['weapon-socket'][i] = WARRIOR_RAMPS.steel[4];
      protect[i] = 1;
    }
  });
}

function drawSlashSmear(surface: PixelSurface, dir: RigDirection, peak: boolean): void {
  const { gbuf, layers, protect } = surface;
  const { width, height, sockets } = gbuf;
  if (width < 7 || height < 7) return;
  const scale = height / 64;
  const [cx, cy] = sockets.chestCenter, [tx, ty] = sockets.weaponTrack.tip;
  const aim = Math.atan2(ty - cy, tx - cx) * 180 / Math.PI;
  const base = { right: -32, left: -148, down: 80, up: -90 }[dir];
  const centerAngle = base + 12 * Math.sin((aim - base) * Math.PI / 180);
  const sweep = (peak ? 142 : 112) * (dir === 'left' ? -1 : 1);
  const forwardX = dir === 'right' ? 6 : dir === 'left' ? -6 : 0;
  const forwardY = dir === 'down' ? 4 : dir === 'up' ? -4 : 3;
  const spec = {
    center: { x: cx + forwardX * scale, y: cy + forwardY * scale },
    startDeg: centerAngle - sweep / 2, endDeg: centerAngle + sweep / 2,
    outerRadius: (peak ? 23 : 19) * scale, thickness: (peak ? 9 : 5) * scale,
  };
  const { outer, mid, inner } = WARRIOR_RAMPS.smear;
  const smear = new Uint32Array(width * height);
  drawCrescentSmear(smear, width, height, spec, outer, mid);
  const innerBand = new Uint32Array(smear.length);
  drawCrescentSmear(innerBand, width, height,
    { ...spec, outerRadius: spec.outerRadius - spec.thickness * 0.38, thickness: spec.thickness * 0.56 },
    inner, inner);
  const weapon = layers['weapon-socket'];
  for (let i = 0; i < smear.length; i++) {
    if (!smear[i] || protect[i] || MANNEQUIN_LAYERS[gbuf.layerIdx[i]] === 'weapon-socket') continue;
    weapon[i] = smear[i] === mid && innerBand[i] ? inner : smear[i];
    protect[i] = 1;
  }
}

export function drawWarriorSmearAndDust(
  surface: PixelSurface, pose: KnightPose, dir: RigDirection, frameIndex: number, frameCount: number,
): void {
  const { gbuf, layers, protect } = surface;
  const { width, height } = gbuf;
  const follow = Math.min(frameCount - 1, Math.round((frameCount - 1) * 0.6));
  const peak = Math.round((frameCount - 1) * 0.4);
  if (pose.action === 'slash' && (frameIndex === peak || frameIndex === follow)) {
    drawSlashSmear(surface, dir, frameIndex === peak);
  }
  const [dark, light] = WARRIOR_RAMPS.dust;
  const trail = dir === 'left' ? 1 : -1;
  const scale = Math.max(1, Math.round(height / 64));
  for (const contact of pose.contacts) {
    const [x, y] = gbuf.sockets[contact].map(Math.round);
    for (const [dx, dy, color] of [[2, 0, dark], [3, 0, light], [4, 0, dark], [4, -1, light], [5, -1, dark]]) {
      const i = surfaceIndex(x + dx * trail * scale, y + dy * scale, width, height);
      if (i < 0) continue;
      layers.shadow[i] = color;
      protect[i] = 1;
    }
  }
}

export function cleanPixelClusters(
  colors: Uint32Array, width: number, height: number, protect: Uint8Array = new Uint8Array(colors.length), groupId?: Int8Array | Int32Array,
  outline = pal.outline,
): Uint32Array {
  const source = Uint32Array.from(colors, opaque);
  const output = source.slice();
  for (let i = 0; i < source.length; i++) {
    if (!source[i] || protect[i]) continue;
    const allN = neighbors(i, width, height);
    const isExteriorBorder = allN.some(j => j < 0 || !source[j]);
    const adjacent = allN.filter(j => j >= 0 && source[j]);
    if (!adjacent.length) {
      output[i] = 0;
      continue;
    }
    if (adjacent.some(j => source[j] === source[i])) continue;
    const same = adjacent.filter(j => !groupId || groupId[j] === groupId[i]);
    const pool = same.length >= 2 ? same : (!isExteriorBorder && adjacent.length >= 3 ? adjacent : []);
    if (!pool.length) continue;
    const counts = new Map<number, number>();
    let bestColor = 0;
    let bestCount = 0;
    for (const j of pool) {
      const c = source[j];
      const next = (counts.get(c) ?? 0) + 1;
      counts.set(c, next);
      if (next > bestCount && c !== outline) {
        bestCount = next;
        bestColor = c;
      }
    }
    if (bestCount >= 2 && bestColor && (!isExteriorBorder || source[i] !== outline)) {
      output[i] = bestColor;
    }
  }
  return output;
}

function cleanSideviewRampSingles(
  colors: Uint32Array, gbuf: ScultaGBuffer, protect: Uint8Array, outline: number,
): void {
  // Merges unprotected same-color clusters of 1–2px into the dominant neighboring shade of the same material.
  const { width, height } = gbuf;
  const source = colors.slice();
  const seen = new Uint8Array(source.length);
  for (let start = 0; start < source.length; start++) {
    const color = source[start];
    if (seen[start] || !color || protect[start] || color === outline) continue;
    const cluster = [start];
    seen[start] = 1;
    for (let k = 0; k < cluster.length && cluster.length <= 2; k++) {
      for (const j of neighbors(cluster[k], width, height)) {
        if (j < 0 || seen[j] || source[j] !== color) continue;
        seen[j] = 1;
        cluster.push(j);
      }
    }
    if (cluster.length > 2 || cluster.some(i => protect[i])) continue;
    const votes = new Map<number, number>();
    for (const i of cluster) {
      for (const j of neighbors(i, width, height)) {
        if (j < 0 || !source[j] || source[j] === color || source[j] === outline) continue;
        if (gbuf.materialId[j] !== gbuf.materialId[i] && gbuf.partId[j] !== gbuf.partId[i]) continue;
        votes.set(source[j], (votes.get(source[j]) ?? 0) + 1);
      }
    }
    let pick = 0, best = 0;
    for (const [c, n] of votes) if (n > best) [pick, best] = [c, n];
    if (pick) for (const i of cluster) colors[i] = pick;
  }
}

interface TemporalFrame {
  colors: Uint32Array;
  gbuf: ScultaGBuffer;
  protect: Uint8Array;
}

export function stabilizeTemporalFrames(frames: readonly TemporalFrame[], loop = false): Uint32Array[] {
  const masks = frames.map(({ gbuf }) => bodyMask(gbuf));
  function onBorder(frame: number, i: number): boolean {
    const { width, height } = frames[frame].gbuf;
    return !masks[frame][i] || neighbors(i, width, height).some(j => j < 0 || !masks[frame][j]);
  }
  return frames.map(({ colors, gbuf, protect }, frame) => {
    if (frames.length < 3 || (!loop && (frame === 0 || frame === frames.length - 1))) return colors.slice();
    const prevIndex = (frame + frames.length - 1) % frames.length, nextIndex = (frame + 1) % frames.length;
    const previous = frames[prevIndex], next = frames[nextIndex];
    return Uint32Array.from(colors, (color, i) => {
      const part = gbuf.partId[i];
      if (!color || protect[i] || part < 0 || previous.gbuf.partId[i] !== part || next.gbuf.partId[i] !== part ||
          previous.gbuf.materialId[i] !== gbuf.materialId[i] || next.gbuf.materialId[i] !== gbuf.materialId[i] ||
          previous.protect[i] || next.protect[i]) return color;
      const candidate = previous.colors[i];
      if (!candidate || candidate === color || candidate !== next.colors[i]) return color;
      return onBorder(frame, i) || onBorder(prevIndex, i) || onBorder(nextIndex, i) ? color : candidate;
    });
  });
}

function allocateLayers(size: number): LayeredMannequinBuffers {
  return Object.fromEntries(MANNEQUIN_LAYERS.map(name => [name, new Uint32Array(size)])) as LayeredMannequinBuffers;
}

export function defaultScultaFrameCount(action: ScultaActionPreset, options: ScultaClipOptions): number {
  return options.viewProfile === 'sideview-platformer' && options.character !== 'halberdier' && action === 'attack'
    ? SIDEVIEW_KEYFRAMES.attack.length : SCULTA_FRAME_COUNTS[action];
}

export function renderScultaClipFrames(
  scene: GlbScene, action: ScultaActionPreset, dir: RigDirection, options: ScultaClipOptions = {},
): ScultaClipFrame[] {
  const {
    frameCount = defaultScultaFrameCount(action, options),
    edgeStyle = 'warrior-selout',
    supersample = 2,
    clusterClean = true,
    temporalStabilize = true,
    viewProfile = 'topdown-4dir',
    stampSet = options.character === 'halberdier' ? CRYPT_HALBERDIER_STAMPS : SALLET_KNIGHT_STAMPS,
  } = options;
  if (!Number.isSafeInteger(frameCount) || frameCount < 1) throw new Error('Sculta frame count must be a positive integer.');
  const sideview = viewProfile === 'sideview-platformer';
  const rasterScene = sideview ? {
    parts: scene.parts.filter(({ name }) => !name.startsWith('part_weapon_') &&
      (!stampSet.skipBodyHeadRaster || (!name.startsWith('part_head_') && name !== 'part_plume'))),
  } : scene;
  const paletteSpec = (sideview ? stampSet.paletteSpec : undefined) ?? WARRIOR_PALETTE_SPEC;
  const poses = sideview ? Array.from({ length: frameCount }, (_, i) =>
    evaluateSideviewPose(action, i, frameCount, dir, options)) : undefined;
  const rasterize = (pose: KnightPose) =>
    downsampleGBufferDominant(rasterizeSceneGBuffer(rasterScene, pose, dir, options), supersample);
  const sideviewBuffers = poses?.map(rasterize);
  const loop = isScultaLoop(action);
  const frames: PixelSurface[] = [];
  for (let i = 0; i < frameCount; i++) {
    const pose = poses?.[i] ?? evaluateKnightPose(action, i, frameCount, dir, options);
    const gbuf = sideviewBuffers?.[i] ?? rasterize(pose);
    const colors = shadeMaterialBuffer(gbuf, viewProfile, paletteSpec, pose.sideviewMeta, dir);
    paintSelectiveOutline(colors, gbuf, detectDepthAndNormalCreases(gbuf), edgeStyle, paletteSpec, viewProfile);
    const surface: PixelSurface = {
      colors, gbuf, protect: new Uint8Array(colors.length), layers: allocateLayers(colors.length),
      sideviewMeta: pose.sideviewMeta,
    };
    if (sideviewBuffers) {
      const track = gbuf.sockets.weaponTrack;
      const prev1 = loop ? (i + frameCount - 1) % frameCount : Math.max(0, i - 1);
      const prev2 = loop ? (i + 2 * frameCount - 2) % frameCount : Math.max(0, i - 2);
      applySideviewCraftStamps(surface, pose, dir, stampSet, {
        frameIndex: i, frameCount, paletteSpec, action,
        weaponTrail: {
          prev2: sideviewBuffers[prev2].sockets.weaponTrack.tip,
          prev1: sideviewBuffers[prev1].sockets.weaponTrack.tip,
          current: track.tip, hilt: track.hilt,
        },
      });
      suppressIsolatedHighlightNoise(colors, gbuf, surface.protect, paletteSpec);
    } else {
      paintSocketMicroDetails(surface);
      drawWarriorSmearAndDust(surface, pose, dir, i, frameCount);
    }
    surface.colors = clusterClean ? cleanPixelClusters(colors, gbuf.width, gbuf.height, surface.protect, gbuf.materialId, paletteSpec.outline) : colors;
    frames.push(surface);
  }
  const stable = temporalStabilize ? stabilizeTemporalFrames(frames, loop) : frames.map(f => f.colors);
  const rendered = frames.map(({ gbuf, layers, protect, sideviewMeta }, frame) => {
    const finalColors = clusterClean
      ? cleanPixelClusters(stable[frame], gbuf.width, gbuf.height, protect, gbuf.materialId, paletteSpec.outline)
      : stable[frame].slice();
    if (sideviewBuffers) {
      suppressIsolatedHighlightNoise(finalColors, gbuf, protect, paletteSpec);
      if (clusterClean) cleanSideviewRampSingles(finalColors, gbuf, protect, paletteSpec.outline);
    }
    for (let i = 0; i < finalColors.length; i++) {
      if (!finalColors[i] || (sideview && protect[i])) continue;
      const layer = layers[MANNEQUIN_LAYERS[gbuf.layerIdx[i]]];
      if (!layer[i]) layer[i] = finalColors[i];
    }
    return { layers, sockets: gbuf.sockets, ...(sideviewMeta && { sideviewMeta }) };
  });
  if (sideview && loop && temporalStabilize && stampSet === SALLET_KNIGHT_STAMPS && (action === 'idle' || action === 'run')) {
    const topLayers = rendered.map(({ layers }) => Object.values(layers).reverse());
    const { width, height } = frames[0].gbuf;
    const composite = topLayers.map(layers => new Img(width, height,
      Uint32Array.from(layers[0], (_, i) => layers.find(layer => layer[i] & 255)?.[i] ?? 0)));
    let changed: boolean;
    // In-place edits reduce color changes around each pixel's loop, including alternating two-color patterns.
    do {
      changed = false;
      forEachSideviewColorFlip(composite, true, (frame, x, y, color) => {
        const i = y * width + x;
        topLayers[frame].find(layer => layer[i] & 255)![i] = color;
        composite[frame].data[i] = color;
        changed = true;
      });
    } while (changed);
  }
  return rendered;
}
