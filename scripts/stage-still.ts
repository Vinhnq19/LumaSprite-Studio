// Stage one sprite (or a whole clip) for a blind round: 64x44 frames, lowest opaque row on y=42, figure centred.
//   node --experimental-strip-types scripts/stage-still.ts <in.png|in.txt|frames-dir> <source-dir> [--clip idle]
// Writes <source-dir>/<clip>/NN.png. A .txt input is a pixel-harmony grid (legend in its header).
// A frames dir (NN.png or NN.txt, same canvas) is staged with one shared offset from the union of all frames, so
// motion is kept; its durations.json is copied.
// Fails if the figure is taller than 43 px or wider than 64 px (it would be cropped in the review window).
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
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

const isDir = statSync(input).isDirectory();
const names = isDir
  ? readdirSync(input).filter(n => /^\d+\.(png|txt)$/i.test(n)).sort().filter((n, i, all) => !(n.endsWith('.txt') && all.includes(n.replace(/\.txt$/i, '.png'))))
  : [input];
if (!names.length) throw new Error(`${input}: no NN.png or NN.txt frames`);
const frames = names.map(n => load(isDir ? join(input, n) : n));
if (frames.some(f => f.w !== frames[0].w || f.h !== frames[0].h)) throw new Error(`${input}: frames must share one canvas`);
let left = Infinity, top = Infinity, right = -1, bottom = -1;
for (const src of frames) for (let y = 0; y < src.h; y++) {
  for (let x = 0; x < src.w; x++) {
    if ((src.get(x, y) & 255) === 0) continue;
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
}
if (right < 0) throw new Error(`${input}: no opaque pixels`);
const bw = right - left + 1, bh = bottom - top + 1;
if (bh > FOOT + 1 || bw > W) throw new Error(`${input}: figure is ${bw}x${bh}; the review window fits at most ${W}x${FOOT + 1}. Render a smaller size.`);
const ox = Math.floor((W - bw) / 2) - left, oy = FOOT - bottom;
const dir = join(outDir, values.clip!);
mkdirSync(dir, { recursive: true });
frames.forEach((src, i) => {
  const out = new Img(W, H);
  for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
    const p = src.get(x, y);
    if ((p & 255) !== 0) out.set(x + ox, y + oy, p);
  }
  writeFileSync(join(dir, `${String(i).padStart(2, '0')}.png`), encodePng(out));
});
if (isDir && existsSync(join(input, 'durations.json'))) copyFileSync(join(input, 'durations.json'), join(dir, 'durations.json'));
console.log(`${dir}: ${frames.length} frame(s), figure ${bw}x${bh}, feet on y=${FOOT}`);
