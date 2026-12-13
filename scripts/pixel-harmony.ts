// Clean a pixelized master sprite and export it at several sizes.
//   node --experimental-strip-types scripts/pixel-harmony.ts analyze <master.png> [--out materials.json]
//   node --experimental-strip-types scripts/pixel-harmony.ts render <master.png> --materials <json> --sizes 32,48,64 --out <dir> [--margin N] [--no-hue-shift]
//   node --experimental-strip-types scripts/pixel-harmony.ts to-grid <sprite.png> --out <sprite.txt>     (legend = the sprite's own colours)
//   node --experimental-strip-types scripts/pixel-harmony.ts from-grid <sprite.txt> --out <sprite.png>   (legend read from the grid header)
//   node --experimental-strip-types scripts/pixel-harmony.ts review <stem> --sizes 32,64,128 --out <dir>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { decodePng, encodePng } from '../src/node/studio/png.ts';
import { Img, parseHex } from '../src/studio/raster.ts';
import { gridToImg, imgToGrid, paletteLegend } from '../src/workbench/pixel-grid.ts';
import {
  autoMaterials, colourCounts, countColours, harmonize, harmonySheet, loneRate, type HarmonyResult, type HarmonySpec, unhex,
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
if (!command || !masterPath || !['analyze', 'render', 'to-grid', 'from-grid', 'review'].includes(command)) {
  console.error('usage: pixel-harmony.ts analyze|render|to-grid|from-grid <file> [options] or review <stem> [options]');
  process.exit(2);
}
function readImage(path: string): Img {
  const { w, h, data } = decodePng(readFileSync(path));
  return new Img(w, h, data);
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
const master = readImage(masterPath);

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
