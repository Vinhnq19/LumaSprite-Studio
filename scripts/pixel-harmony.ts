// Clean a pixelized master sprite and export it at several sizes.
//   node --experimental-strip-types scripts/pixel-harmony.ts analyze <master.png> [--out materials.json]
//   node --experimental-strip-types scripts/pixel-harmony.ts render <master.png> --materials <json> --sizes 32,48,64 --out <dir> [--margin N] [--no-hue-shift]
//   node --experimental-strip-types scripts/pixel-harmony.ts to-grid <sprite.png> --out <sprite.txt>     (legend = the sprite's own colours)
//   node --experimental-strip-types scripts/pixel-harmony.ts from-grid <sprite.txt> --out <sprite.png>   (legend read from the grid header)
//   node --experimental-strip-types scripts/pixel-harmony.ts review <stem> --sizes 32,64,128 --out <dir>
//   node --experimental-strip-types scripts/pixel-harmony.ts render-clip <frames-dir> --materials <json> --sizes 64 --out <dir>
//     frames-dir holds registered NN.png frames (same canvas) and optional durations.json; one palette for the
//     whole clip, same scale and placement in every frame. Writes <out>/<size>/NN.png, durations.json, sheet.png.
//   analyze also accepts a frames dir (materials from the colours of all frames).
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { decodePng, encodePng } from '../src/node/studio/png.ts';
import { Img, parseHex } from '../src/studio/raster.ts';
import { gridToImg, imgToGrid, paletteLegend } from '../src/workbench/pixel-grid.ts';
import {
  autoMaterials, colourCounts, countColours, harmonize, harmonizeClip, harmonySheet, loneRate, type HarmonyResult, type HarmonySpec, unhex,
} from '../src/workbench/pixel-harmony.ts';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string', short: 'o' },
    materials: { type: 'string' },
    sizes: { type: 'string', default: '32,48,64' },
    margin: { type: 'string' },
    'no-hue-shift': { type: 'boolean', default: false },
  },
});

const [command, masterPath] = positionals;
if (!command || !masterPath || !['analyze', 'render', 'render-clip', 'to-grid', 'from-grid', 'review'].includes(command)) {
  console.error('usage: pixel-harmony.ts analyze|render|to-grid|from-grid <file> [options], render-clip <frames-dir> [options] or review <stem> [options]');
  process.exit(2);
}
function readImage(path: string): Img {
  const { w, h, data } = decodePng(readFileSync(path));
  return new Img(w, h, data);
}

function readFrames(dir: string): { names: string[]; frames: Img[] } {
  const names = readdirSync(dir).filter(n => /^\d{2,}\.png$/i.test(n)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (!names.length) throw new Error(`No NN.png frames in ${dir}`);
  return { names, frames: names.map(n => readImage(join(dir, n))) };
}
/** All frames stacked vertically: one image whose colour counts are the clip's. */
function stack(frames: Img[]): Img {
  const w = Math.max(...frames.map(f => f.w));
  const out = new Img(w, frames.reduce((s, f) => s + f.h, 0));
  let oy = 0;
  for (const f of frames) {
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) out.set(x, oy + y, f.get(x, y));
    oy += f.h;
  }
  return out;
}

const sizes = values.sizes!.split(',').map(Number);
if (sizes.some(size => !Number.isSafeInteger(size) || size < 3)) throw new Error('Expected comma-separated integer sizes >= 3.');
const outDir = values.out ?? 'out';
const stem = basename(masterPath, extname(masterPath));
function review(results: HarmonyResult[]) {
  for (const r of results) {
    const check = r.loneRate > 0.08 || (r.size <= 40 && r.colours > 14);
    console.log(`${stem}-${r.size}.png: ${r.colours} colours, ${(r.loneRate * 100).toFixed(2)}% lone px${check ? ' (check)' : ''}`);
  }
  const path = join(outDir, `${stem}-sheet.png`);
  writeFileSync(path, encodePng(harmonySheet(results)));
  console.log('sheet', path);
}

// Read the actual PNGs, including hand edits and any replacement small master.
if (command === 'review') {
  review(sizes.map(size => {
    const path = join(outDir, `${stem}-${size}.png`);
    const image = readImage(path);
    const colours = countColours(image);
    if (image.w !== size || image.h !== size || !colours) throw new Error(`Expected a non-empty ${size}x${size} sprite: ${path}`);
    return { size, image, colours, loneRate: loneRate(image) };
  }));
  process.exit(0);
}
if (command === 'from-grid') {
  const text = readFileSync(masterPath, 'utf8');
  const legend = [...text.matchAll(/^# (\S) (#[0-9a-fA-F]{6})\b/gm)].map(m => ({ char: m[1], color: parseHex(m[2])! }));
  if (!legend.length) throw new Error('No legend lines (# <char> #rrggbb) in the grid header.');
  writeFileSync(values.out ?? masterPath.replace(/\.txt$/i, '.png'), encodePng(gridToImg(text, legend)));
  process.exit(0);
}
const isDir = statSync(masterPath).isDirectory();
if (command === 'render-clip') {
  if (!isDir) throw new Error('render-clip expects a folder of NN.png frames.');
  const { names, frames } = readFrames(masterPath);
  const spec: HarmonySpec = values.materials ? JSON.parse(readFileSync(values.materials, 'utf8')) : autoMaterials(stack(frames));
  for (const size of sizes) {
    const dir = join(outDir, String(size));
    mkdirSync(dir, { recursive: true });
    const results = harmonizeClip(frames, spec, size, {
      margin: values.margin === undefined ? undefined : Number(values.margin),
      hueShift: !values['no-hue-shift'],
    });
    const palette = new Set<number>();
    results.forEach((r, i) => {
      writeFileSync(join(dir, names[i]), encodePng(r.image));
      for (const p of r.image.data) if (p & 255) palette.add(p);
      console.log(`${size}/${names[i]}: ${r.colours} colours, ${(r.loneRate * 100).toFixed(2)}% lone px`);
    });
    const durations = join(masterPath, 'durations.json');
    if (existsSync(durations)) copyFileSync(durations, join(dir, 'durations.json'));
    writeFileSync(join(dir, 'sheet.png'), encodePng(harmonySheet(results)));
    console.log(`${size}: ${frames.length} frames, ${palette.size} colours in the shared palette, sheet ${join(dir, 'sheet.png')}`);
  }
  process.exit(0);
}
const master = isDir ? stack(readFrames(masterPath).frames) : readImage(masterPath);

if (command === 'to-grid') {
  const colours = [...new Set([...master.data].filter(p => (p & 255) !== 0))];
  writeFileSync(values.out ?? masterPath.replace(/\.png$/i, '.txt'), imgToGrid(master, paletteLegend(colours)));
  process.exit(0);
}

if (command === 'analyze') {
  const spec = autoMaterials(master);
  const out = values.out ?? masterPath.replace(/\.png$/i, '') + '.materials.json';
  writeFileSync(out, JSON.stringify(spec, null, 2) + '\n');
  const cnt = colourCounts(master);
  for (const [name, cs] of Object.entries(spec.materials)) {
    console.log(name.padEnd(10), cs.map(c => {
      const [r, g, b] = unhex(c);
      return `${c}(${cnt.get((r << 16) | (g << 8) | b)})`;
    }).join(' '));
  }
  console.log('wrote', out, '- review the groups before rendering');
} else {
  const spec: HarmonySpec = values.materials ? JSON.parse(readFileSync(values.materials, 'utf8')) : autoMaterials(master);
  mkdirSync(outDir, { recursive: true });
  const results: HarmonyResult[] = [];
  for (const size of sizes) {
    try {
      const r = harmonize(master, spec, size, {
        margin: values.margin === undefined ? undefined : Number(values.margin),
        hueShift: !values['no-hue-shift'],
      });
      const p = join(outDir, `${stem}-${size}.png`);
      writeFileSync(p, encodePng(r.image));
      results.push(r);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      console.error('skip', error.message);
      process.exitCode = 1;
    }
  }
  if (results.length) review(results);
}
