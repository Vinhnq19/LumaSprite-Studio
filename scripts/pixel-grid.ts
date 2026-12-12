import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { decodePng, encodePng } from '../src/node/studio/png.ts';
import { Img } from '../src/studio/raster.ts';
import { composeParts, parsePartGrid } from '../src/workbench/part-compose.ts';
import { gridToImg, imgToGrid, paletteLegend } from '../src/workbench/pixel-grid.ts';
import { renderPoseSkeleton } from '../src/workbench/pose-skeleton.ts';
import { CRYPT_HALBERDIER_PALETTE_SPEC, SALLET_KNIGHT_PALETTE_SPEC } from '../src/workbench/sideview-palettes.ts';
import {
  evaluateSideviewClip, measureSideviewFrame, measureSideviewMotion, normalizeSideviewReviewFrame,
  renderFilmstripComparisonSheet, WARRIOR_CALIBRATED_TARGETS,
} from '../src/workbench/sideview-quality.ts';

function readPng(path: string): Img {
  const { w, h, data } = decodePng(readFileSync(path));
  return new Img(w, h, data);
}

function filesWithExtension(dir: string, extension: string): string[] {
  const names = readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isFile() && extname(entry.name).toLowerCase() === extension)
    .map(entry => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (!names.length) throw new Error(`No ${extension} files in ${dir}.`);
  return names;
}

function write(path: string, data: string | Buffer) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

function writeFrames(out: string, frames: Img[], legend: ReturnType<typeof paletteLegend>) {
  if (existsSync(out)) {
    const stale = readdirSync(out, { withFileTypes: true }).filter(entry => {
      if (!entry.isFile() && !entry.isSymbolicLink()) return false;
      const match = /^(\d{2,})\.(?:png|txt)$/i.exec(entry.name);
      return match && Number(match[1]) >= frames.length;
    }).map(entry => entry.name).sort();
    if (stale.length) throw new Error(`Stale frames in ${out}: ${stale.join(', ')}.`);
  }
  for (const [i, frame] of frames.entries()) {
    const name = String(i).padStart(2, '0');
    write(join(out, `${name}.png`), encodePng(frame));
    write(join(out, `${name}.txt`), imgToGrid(frame, legend));
  }
}

function diff(img: Img, base: Img) {
  const w = Math.max(img.w, base.w), h = Math.max(img.h, base.h);
  let changedPixels = 0;
  let left = w, right = -1, top = h, bottom = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (img.get(x, y) === base.get(x, y)) continue;
      changedPixels++;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return { changedPixels, bbox: changedPixels ? { x: left, y: top, w: right - left + 1, h: bottom - top + 1 } : null };
}

function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      in: { type: 'string' }, out: { type: 'string' }, base: { type: 'string' }, palette: { type: 'string' },
      parts: { type: 'string' }, track: { type: 'string' },
    },
  });
  const [command] = positionals;
  if (positionals.length !== 1 || !['to-grid', 'from-grid', 'preview', 'lint', 'diff', 'skeleton', 'compose'].includes(command)) {
    throw new Error('Usage: node --experimental-strip-types scripts/pixel-grid.ts <to-grid|from-grid|preview|lint|diff|skeleton|compose>');
  }
  const { out, base, parts } = values;
  const input = command === 'compose' ? values.track : values.in;
  if (!input) throw new Error(command === 'compose' ? '--track is required.' : '--in is required.');

  if (command === 'diff') {
    if (!base) throw new Error('--base is required.');
    console.log(JSON.stringify(diff(readPng(input), readPng(base))));
    return;
  }

  if (command === 'preview') {
    if (!out) throw new Error('--out is required.');
    const frames = filesWithExtension(input, '.png').map(name => readPng(join(input, name)));
    write(out, encodePng(renderFilmstripComparisonSheet(frames, undefined, { scale: 4 })));
    return;
  }

  const palette = values.palette ?? (command === 'skeleton' || command === 'compose' ? 'knight' : undefined);
  if (palette !== 'knight' && palette !== 'halberdier') throw new Error('--palette must be knight or halberdier.');
  const spec = palette === 'knight' ? SALLET_KNIGHT_PALETTE_SPEC : CRYPT_HALBERDIER_PALETTE_SPEC;
  const legend = paletteLegend([...spec.colors, spec.outline]);
  const colors = legend.map(({ color }) => color);

  if (command === 'lint') {
    const names = filesWithExtension(input, '.png');
    const frames = names.map(name => readPng(join(input, name)));
    const action = basename(resolve(input)).toLowerCase();
    const options = { roles: spec.roles };
    const gateV3V4 = ['idle', 'run', 'attack'].includes(action)
      ? evaluateSideviewClip(frames.map(normalizeSideviewReviewFrame), action, colors, options)
      : null;
    const metrics = frames.map((img, i) => ({
      file: names[i],
      ...measureSideviewFrame(img, colors, {
        ...options,
        footY: img.h === 44 ? WARRIOR_CALIBRATED_TARGETS.normalizedFootBaselineY : WARRIOR_CALIBRATED_TARGETS.footBaselineY,
      }),
    }));
    console.log(JSON.stringify({ frames: metrics, motion: measureSideviewMotion(frames, { loop: true }), gateV3V4 }, null, 2));
    return;
  }

  if (!out) throw new Error('--out is required.');
  if (command === 'skeleton') {
    const { frames, table } = renderPoseSkeleton(JSON.parse(readFileSync(input, 'utf8')), colors);
    writeFrames(out, frames, legend);
    console.log(table);
    return;
  }
  if (command === 'compose') {
    if (!parts) throw new Error('--parts is required.');
    const grids = new Map<string, ReturnType<typeof parsePartGrid>>();
    for (const entry of readdirSync(parts, { withFileTypes: true })) {
      if (!entry.isFile() || extname(entry.name) !== '.txt') continue;
      const path = join(parts, entry.name);
      try {
        grids.set(basename(entry.name, '.txt'), parsePartGrid(readFileSync(path, 'utf8'), legend));
      } catch (error) {
        throw new Error(`${path}: ${error instanceof Error ? error.message : error}`);
      }
    }
    const { frames, clipped } = composeParts(JSON.parse(readFileSync(input, 'utf8')), grids);
    writeFrames(out, frames, legend);
    if (clipped) console.warn(`Warning: clipped ${clipped} opaque ${clipped === 1 ? 'pixel' : 'pixels'} outside the canvas.`);
    return;
  }

  const toGrid = command === 'to-grid';
  const fromExtension = toGrid ? '.png' : '.txt';
  const toExtension = toGrid ? '.txt' : '.png';
  const convert = (source: string, dest: string) => {
    try {
      const data = toGrid ? imgToGrid(readPng(source), legend) : encodePng(gridToImg(readFileSync(source, 'utf8'), legend));
      write(dest, data);
    } catch (error) {
      throw new Error(`${source}: ${error instanceof Error ? error.message : error}`);
    }
  };
  if (!statSync(input).isDirectory()) {
    convert(input, out);
    return;
  }
  for (const name of filesWithExtension(input, fromExtension)) {
    convert(join(input, name), join(out, basename(name, extname(name)) + toExtension));
  }
  const durations = join(input, 'durations.json');
  if (resolve(input) !== resolve(out) && existsSync(durations)) copyFileSync(durations, join(out, 'durations.json'));
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
