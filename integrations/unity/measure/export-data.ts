import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodePng, encodePng } from '../../../src/node/studio/png.ts';
import { composite, playback } from '../../../src/studio/pixel/model.ts';
import { RANGER_SIZE } from '../../../src/studio/pixel/ranger-sample.ts';
import { buildStarterAsset } from '../../../src/studio/pixel/starter-kits.ts';
import {
  buildPlatformerParallaxLayers, buildPlatformerTileset, PLATFORMER_ENV_PALETTE as palette,
} from '../../../src/studio/platformer-environment.ts';
import { Img } from '../../../src/studio/raster.ts';
import { buildRpgPropAsset } from '../../../src/studio/rpg-props.ts';
import { nightColour } from '../../../scripts/mistfen-night.ts';
import type { Source } from '../../../src/workbench/animation-edit.ts';

const rangeOrder = ['launch', 'Jump', 'UptoFall', 'Fall', 'land'] as const;
type Motion = Source['motion'] & {
  end: string;
  rangesInclusive?: Record<typeof rangeOrder[number], [number, number]>;
  travel?: { left: number; ms: number }[];
};
type PinnedSource = Source & { motion: Motion };

const sourcePath = 'out/review/t14/sources.json';
const samplePath = 'src/studio/pixel/ranger-sample.ts';
const cameraW = 320, cameraH = 208;
const images: { name: string; raster: Img; origin: string; temporary: boolean }[] = [];

function addImage(name: string, raster: Img, origin: string) {
  images.push({ name, raster, origin, temporary: origin === 'TẠM' });
}

function bounds(pixels: ArrayLike<number>, w: number, h: number) {
  let left = w, top = h, right = -1, bottom = -1;
  for (let i = 0; i < pixels.length; i++) {
    if (!(pixels[i] & 255)) continue;
    const x = i % w, y = Math.floor(i / w);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  if (right < 0) throw new Error('Frame has no opaque bounds');
  return { left, top, right, bottom };
}

/** The cells a weapon covers while it strikes: the frames that reach farthest, beyond where the character stands in Idle. Numbers only. */
function addHitBoxes(clips: ReturnType<typeof addClip>[]) {
  for (const attack of clips.filter(c => c.name === 'Attack')) {
    const idle = clips.find(c => c.actor === attack.actor && c.name === 'Idle');
    if (!idle) throw new Error(`Missing Idle: ${attack.actor}`);
    const from = Math.max(...idle.frames.map(f => f.right)) - idle.pivotX + attack.pivotX + 1;
    const reach = Math.max(...attack.frames.map(f => f.right));
    const { raster } = images.find(i => i.name === attack.image)!;
    attack.frames.forEach((frame, i) => {
      if (frame.right !== reach) return;
      let top = attack.h, bottom = -1;
      for (let y = 0; y < attack.h; y++) for (let x = from; x <= reach; x++) {
        if (raster.get(i * attack.w + x, y) & 255) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
      }
      Object.assign(frame, { hitX: from, hitY: top, hitW: reach - from + 1, hitH: bottom - top + 1 });
    });
  }
}

/** Night sheets of the player characters in the Mistfen colours, for the local T16E build only. */
function addNightClips(clips: ReturnType<typeof addClip>[]) {
  for (const { image } of clips) {
    const { raster, origin } = images.find(i => i.name === image)!;
    addImage(`${image}_night`, new Img(raster.w, raster.h, raster.data.map(nightColour)), origin);
  }
}

function addClip(id: string, hash: string, motion: Motion, pixels: readonly (number[] | Uint32Array)[],
  w: number, h: number, pivotX: number, soleEdge: number, origin: string) {
  if (pixels.length !== motion.frames.length) throw new Error(`Frame count mismatch: ${id}`);
  const [actor, name] = id.split('/');
  const image = `${actor}_${name}`;
  const strip = new Img(w * pixels.length, h);
  const dx = pivotX - motion.pivot[0];
  const frames = motion.frames.map(({ ms, dy, contacts, joints }, i) => {
    const frame = pixels[i];
    if (frame.length !== w * h) throw new Error(`Invalid cell: ${id} frame ${i}`);
    for (let y = 0; y < h; y++) {
      strip.data.set(frame.slice(y * w, (y + 1) * w), y * strip.w + i * w);
    }
    const [nx, footNY] = joints.footN, [fx, footFY] = joints.footF;
    return {
      ms, dy, contacts: ['N', 'F'].filter(foot => contacts.includes(foot)).join(''),
      footNX: nx + dx, footNY, footFX: fx + dx, footFY, ...bounds(frame, w, h),
    };
  });
  const { end, rangesInclusive } = motion;
  const ranges = rangesInclusive ? rangeOrder.flatMap(key => rangesInclusive[key]) : [];
  const travel = (motion.travel ?? []).flatMap(({ left, ms }) => {
    if (!Number.isInteger(ms) || ms < 0 || ms % 20) throw new Error(`Invalid travel step: ${id} (${ms} ms)`);
    return Array<number>(ms / 20).fill(left);
  });
  addImage(image, strip, origin);
  return { id, actor, name, image, hash, end, w, h, pivotX, soleEdge, ranges, travel, frames };
}

function buildClips() {
  const pins = JSON.parse(readFileSync('docs/tasks/T14-inputs.json', 'utf8')) as Record<string, {
    sheet: string; motion: string;
  }>;
  const sources = JSON.parse(readFileSync(sourcePath, 'utf8')) as Record<string, PinnedSource>;
  for (const [id, source] of Object.entries(sources)) {
    const pin = pins[id];
    if (!pin || source.id !== id || source.hash !== `${pin.sheet}:${pin.motion}`) {
      throw new Error(`Changed source: ${id}`);
    }
  }
  const clips = Object.keys(pins).map(id => {
    const source = sources[id];
    if (!source) throw new Error(`Missing source: ${id}`);
    const { motion, pixels, hash } = source;
    return addClip(id, hash, motion, pixels, ...motion.canvas, motion.pivot[0], motion.pivot[1] + 1, sourcePath);
  });

  const sample = buildStarterAsset('ranger-96-side');
  const { w, h, pivot } = RANGER_SIZE;
  for (const tag of sample.tags) {
    const name = tag.name[0].toUpperCase() + tag.name.slice(1);
    const { motion } = sources[`Ranger/${name}`];
    const pixels = playback(sample, tag.id).map(({ frame }) => composite(sample, frame.id).data);
    clips.push(addClip(`Sample/${name}`, '', motion, pixels, w, h, pivot[0], pivot[1] + 1, samplePath));
  }
  return clips;
}

const dayColors: Record<keyof typeof palette, number> = {
  skyZenith: 0x79b9e4ff, skyUpper: 0x8ec8ebff, skyMiddle: 0xa6d6eeff,
  skyMist: 0xc3e2edff, skyHorizon: 0xe3e8d5ff, moonGlow: 0xf0e9c6ff, moonBody: 0xfff3ceff,
  far: 0x768fa1ff, farRim: 0x9bafbaff, mid: 0x576e7bff, midRim: 0x748d97ff,
  near: 0x354c4dff, nearVine: 0x456d53ff, mortar: 0x515965ff,
  stoneShadow: 0x626b74ff, stone: 0x7a828aff, stoneLight: 0x979fa5ff,
  mossShadow: 0x4a6954ff, moss: 0x669367ff, oakShadow: 0x59433aff, oak: 0x805f48ff, oakLight: 0xa77c56ff,
};
const dayPalette = new Map<number, number>([[0, 0]]);
for (const key of Object.keys(dayColors) as (keyof typeof palette)[]) dayPalette.set(palette[key], dayColors[key]);

function rect(img: Img, x: number, y: number, w: number, h: number, color: number) {
  for (let row = y; row < y + h; row++) img.data.fill(color, row * img.w + x, row * img.w + x + w);
}

function label(img: Img, x: number, y: number, vertical = false) {
  const glyphs = [
    ['111', '010', '010', '010', '010'],
    ['010', '101', '111', '101', '101', '000', '010'],
    ['101', '111', '111', '101', '101'],
  ];
  rect(img, x - 1, y - 1, vertical ? 5 : 13, vertical ? 22 : 9, palette.near);
  let gx = x, gy = y;
  for (const glyph of glyphs) {
    for (const [row, bits] of glyph.entries()) {
      for (let col = 0; col < bits.length; col++) {
        if (bits[col] === '1') img.set(gx + col, gy + row, palette.moonBody);
      }
    }
    if (vertical) gy += glyph.length + 1;
    else gx += 4;
  }
}

function buildEnvironment() {
  const { atlas, rects } = buildPlatformerTileset();
  addImage('tiles', atlas, 'buildPlatformerTileset');
  const layers = buildPlatformerParallaxLayers(cameraW, cameraH);
  for (const name of ['sky', 'far', 'mid', 'near'] as const) {
    const night = layers[name];
    addImage(`${name}_night`, night, 'buildPlatformerParallaxLayers');
    const day = new Img(night.w, night.h, night.data.map(pixel => {
      const color = dayPalette.get(pixel);
      if (color === undefined) throw new Error(`Unmapped night color: 0x${pixel.toString(16)}`);
      return color;
    }));
    if (name === 'sky') label(day, 5, 5);
    addImage(`${name}_day`, day, 'TẠM');
  }
  return Object.entries(rects).map(([name, tile]) => ({ name, ...tile }));
}

function buildShapes() {
  const back = new Img(48, 72), front = new Img(48, 72);
  rect(back, 0, 0, 48, 8, palette.stone);
  rect(back, 0, 8, 8, 64, palette.stoneShadow);
  rect(back, 40, 8, 8, 64, palette.stoneShadow);
  label(back, 2, 13, true);
  rect(front, 40, 8, 8, 64, palette.stoneLight);
  label(front, 42, 13, true);
  addImage('door_frame_back', back, 'TẠM');
  addImage('door_frame_front', front, 'TẠM');

  const closed = new Img(32, 64), open = new Img(32, 64);
  rect(closed, 0, 0, 32, 64, palette.oak);
  rect(closed, 0, 0, 32, 3, palette.oakLight);
  rect(closed, 25, 32, 3, 3, palette.stoneLight);
  label(closed, 10, 8);
  rect(open, 0, 0, 6, 64, palette.oakShadow);
  rect(open, 0, 0, 1, 64, palette.oakLight);
  label(open, 2, 8, true);
  addImage('door_closed', closed, 'TẠM');
  addImage('door_open', open, 'TẠM');

  const ceiling = new Img(48, 48), foreground = new Img(32, 24);
  rect(ceiling, 0, 0, 48, 48, palette.stoneShadow);
  label(ceiling, 18, 37);
  rect(foreground, 9, 0, 14, 24, palette.oakShadow);
  rect(foreground, 9, 0, 14, 2, palette.oakLight);
  label(foreground, 11, 5);
  addImage('low_ceiling', ceiling, 'TẠM');
  addImage('foreground', foreground, 'TẠM');
}

function sha256(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex');
}

function main() {
  const [flag, out, night, ...extra] = process.argv.slice(2);
  if (flag !== '--out' || !out || (night && night !== '--night') || extra.length) {
    throw new Error('Usage: node --experimental-strip-types integrations/unity/measure/export-data.ts --out <dir> [--night]');
  }
  const clips = buildClips();
  addHitBoxes(clips);
  if (night) addNightClips(clips);
  const tiles = buildEnvironment();
  const chest = buildRpgPropAsset('treasure-chest');
  for (const tag of chest.tags) addImage(`chest_${tag.name}`, composite(chest, tag.to), 'buildRpgPropAsset');
  const pivot = chest.metadata?.pivot;
  if (!pivot) throw new Error('Missing chest pivot');
  buildShapes();

  mkdirSync(out, { recursive: true });
  const imageManifest = images.map(({ name, raster, origin, temporary }) => {
    const { w, h, data } = raster;
    const raw = Buffer.alloc(data.length * 4);
    data.forEach((pixel, i) => raw.writeUInt32BE(pixel, i * 4));
    const hash = sha256(raw);
    const path = join(out, `${name}.png`);
    writeFileSync(path, encodePng(raster));
    const decoded = decodePng(readFileSync(path));
    if (decoded.w !== w || decoded.h !== h || sha256(decoded.rgbaBytes) !== hash) {
      throw new Error(`PNG round-trip mismatch: ${name}`);
    }
    return { name, sha256: hash, w, h, temporary, origin };
  });
  const manifest = {
    version: 1, ppu: 32, cameraW, cameraH, clips, images: imageManifest, tiles,
    chestPivotX: pivot.x * 32, chestPivotY: pivot.y * 32,
  };
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  const frames = clips.reduce((count, clip) => count + clip.frames.length, 0);
  const temporary = imageManifest.filter(image => image.temporary).length;
  console.log(`${clips.length} clips, ${frames} frames, ${images.length} images, ${temporary} temporary`);
}

main();
