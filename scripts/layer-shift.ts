// Make in-between frames by moving whole parts of one finished frame by whole pixels (idle breathing).
//   node --experimental-strip-types scripts/layer-shift.ts <frame.png|frame.txt> --spec <spec.json> --out <dir> [--durations 160,120,160,120]
// spec.json: { "regions": [{ "name": "torso", "rects": [[x0,y0,x1,y1], ...], "z"?: n }, ...],
//              "frames": [{ "torso": -1, "head": 0 }, ...] }   offsets are dy or [dx, dy]; unlisted pixels never move.
// Writes <dir>/NN.png, NN.txt (grid, legend = the source's colours), durations.json and sheet.png (1x strip),
// then prints per-frame colours and lone-pixel rate, and fails on new colours or a frame equal to the previous one.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { decodePng, encodePng } from '../src/node/studio/png.ts';
import { Img, parseHex } from '../src/studio/raster.ts';
import { gridToImg, imgToGrid, paletteLegend } from '../src/workbench/pixel-grid.ts';
import { countColours, loneRate } from '../src/workbench/pixel-harmony.ts';
import { clipChecks, layerShiftClip, type LayerShiftSpec } from '../src/workbench/layer-shift.ts';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { spec: { type: 'string' }, out: { type: 'string' }, durations: { type: 'string' } },
});
const [input] = positionals;
if (!input || !values.spec || !values.out) {
  console.error('usage: layer-shift.ts <frame.png|frame.txt> --spec <spec.json> --out <dir> [--durations 160,120,...]');
  process.exit(2);
}

function load(path: string): Img {
  if (path.toLowerCase().endsWith('.txt')) {
    const text = readFileSync(path, 'utf8');
    const legend = [...text.matchAll(/^# (\S) (#[0-9a-fA-F]{6})\b/gm)].map(m => ({ char: m[1], color: parseHex(m[2])! }));
    return gridToImg(text, legend);
  }
  const { w, h, data } = decodePng(readFileSync(path));
  return new Img(w, h, data);
}

const src = load(input);
const spec = JSON.parse(readFileSync(values.spec, 'utf8')) as LayerShiftSpec;
const frames = layerShiftClip(src, spec);
const durations = values.durations ? values.durations.split(',').map(Number) : frames.map(() => 100);
if (durations.length !== frames.length || durations.some(ms => !Number.isFinite(ms) || ms <= 0)) {
  throw new Error(`Expected ${frames.length} positive durations.`);
}
mkdirSync(values.out, { recursive: true });
const legend = paletteLegend([...src.data].filter(p => (p & 255) !== 0));
const sheet = new Img(frames.length * (src.w + 2), src.h);
frames.forEach((frame, i) => {
  const name = String(i).padStart(2, '0');
  writeFileSync(join(values.out!, `${name}.png`), encodePng(frame));
  writeFileSync(join(values.out!, `${name}.txt`), imgToGrid(frame, legend));
  for (let y = 0; y < frame.h; y++) for (let x = 0; x < frame.w; x++) sheet.set(i * (src.w + 2) + x, y, frame.get(x, y));
  console.log(`${name}: ${countColours(frame)} colours, ${(loneRate(frame) * 100).toFixed(2)}% lone px, ${durations[i]} ms`);
});
writeFileSync(join(values.out, 'durations.json'), JSON.stringify(durations) + '\n');
writeFileSync(join(values.out, 'sheet.png'), encodePng(sheet));
const { newColours, repeats } = clipChecks(src, spec, frames);
console.log(`clip: ${frames.length} frames, ${newColours} new colours, repeated frames: ${repeats.length ? repeats.join(',') : 'none'}`);
if (newColours || repeats.length) process.exit(1);
