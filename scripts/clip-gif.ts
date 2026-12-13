// Preview a clip for the owner: scaled GIF (nearest, preview only) + frame strip PNG.
//   node --experimental-strip-types scripts/clip-gif.ts <frames-dir> --out <name-without-ext> [--zoom 6] [--bg #c8d0d8]
// Reads NN.png (or NN.txt grids) and durations.json (ms per frame, default 100). Writes <name>.gif and <name>-strip.png
// (zoomed frames side by side with a 1-frame gap). Previews only: never feed these back into the sprite pipeline.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { decodePng, encodePng } from '../src/node/studio/png.ts';
import { encodeGif } from '../src/node/studio/gif.ts';
import { Img, parseHex } from '../src/studio/raster.ts';
import { gridToImg } from '../src/workbench/pixel-grid.ts';

const { positionals, values } = parseArgs({ allowPositionals: true, options: {
  out: { type: 'string' }, zoom: { type: 'string', default: '6' }, bg: { type: 'string', default: '#c8d0d8' } } });
const [dir] = positionals;
if (!dir || !values.out) { console.error('usage: clip-gif.ts <frames-dir> --out <name> [--zoom 6]'); process.exit(2); }
const names = readdirSync(dir).filter(n => /^\d+\.(png|txt)$/i.test(n)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  .filter((n, _, all) => !(n.endsWith('.txt') && all.includes(n.replace(/\.txt$/i, '.png'))));
const frames = names.map(n => {
  const p = join(dir, n);
  if (n.endsWith('.txt')) {
    const text = readFileSync(p, 'utf8');
    return gridToImg(text, [...text.matchAll(/^# (\S) (#[0-9a-fA-F]{6})\b/gm)].map(m => ({ char: m[1], color: parseHex(m[2])! })));
  }
  const { w, h, data } = decodePng(readFileSync(p));
  return new Img(w, h, data);
});
const durations: number[] = existsSync(join(dir, 'durations.json')) ? JSON.parse(readFileSync(join(dir, 'durations.json'), 'utf8')) : frames.map(() => 100);
const Z = Number(values.zoom), bg = parseHex(values.bg!)!;
const zoomed = frames.map(f => {
  const o = new Img(f.w * Z, f.h * Z);
  for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
    const p = f.get(Math.floor(x / Z), Math.floor(y / Z));
    o.set(x, y, (p & 255) ? p : bg);
  }
  return o;
});
writeFileSync(`${values.out}.gif`, encodeGif(zoomed.map((img, i) => ({ img, ms: durations[i] ?? 100 })), { loop: true }));
const fw = zoomed[0].w, gap = Z * 2;
const strip = new Img(zoomed.length * (fw + gap) - gap, zoomed[0].h);
strip.data.fill(0xffffffff);
zoomed.forEach((z, i) => { for (let y = 0; y < z.h; y++) for (let x = 0; x < z.w; x++) strip.set(i * (fw + gap) + x, y, z.get(x, y)); });
writeFileSync(`${values.out}-strip.png`, encodePng(strip));
console.log(`${values.out}.gif: ${frames.length} frames, ${durations.reduce((a, b) => a + b, 0)} ms, ${Z}x`);
