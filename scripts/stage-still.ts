// Stage one sprite as a blind-round still: a 64x44 frame, lowest opaque row on y=42, figure centred.
//   node --experimental-strip-types scripts/stage-still.ts <in.png|in.txt> <source-dir> [--clip idle]
// Writes <source-dir>/<clip>/00.png. A .txt input is a pixel-harmony grid (legend in its header).
// Fails if the figure is taller than 43 px or wider than 64 px (it would be cropped in the review window).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { decodePng, encodePng } from '../src/node/studio/png.ts';
import { Img, parseHex } from '../src/studio/raster.ts';
import { gridToImg } from '../src/workbench/pixel-grid.ts';

const W = 64, H = 44, FOOT = 42;
const { positionals, values } = parseArgs({ allowPositionals: true, options: { clip: { type: 'string', default: 'idle' } } });
const [input, outDir] = positionals;
if (!input || !outDir) {
  console.error('usage: stage-still.ts <in.png|in.txt> <source-dir> [--clip idle]');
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
let left = src.w, top = src.h, right = -1, bottom = -1;
for (let y = 0; y < src.h; y++) {
  for (let x = 0; x < src.w; x++) {
    if ((src.get(x, y) & 255) === 0) continue;
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
}
if (right < 0) throw new Error(`${input}: no opaque pixels`);
const bw = right - left + 1, bh = bottom - top + 1;
if (bh > FOOT + 1 || bw > W) throw new Error(`${input}: figure is ${bw}x${bh}; the review window fits at most ${W}x${FOOT + 1}. Render a smaller size.`);
const out = new Img(W, H);
const ox = Math.floor((W - bw) / 2) - left, oy = FOOT - bottom;
for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
  const p = src.get(x, y);
  if ((p & 255) !== 0) out.set(x + ox, y + oy, p);
}
const dir = join(outDir, values.clip!);
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, '00.png'), encodePng(out));
console.log(`${join(dir, '00.png')}: figure ${bw}x${bh}, feet on y=${FOOT}`);
