// Draw a weapon attack from a base still (weapon arm removed) and a swing spec.
//   node --experimental-strip-types scripts/weapon-swing.ts <spec.json> --out <dir>
// spec.json: { "base": "<grid.txt>", "keys": ["<grid.txt>", ...], "blade": 12, "colours": {...}, "regions": [...],
//              "frames": [{ "ms", "offsets", "key" | "shoulder", "hand", "dir", "smearFrom", ... }] }
// (see src/workbench/weapon-swing.ts). Paths are relative to the repo root. Writes NN.txt, NN.png, durations.json,
// sheet.png (1x strip) and prints technical checks: colours, lone px, width, frames equal to the previous one.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { encodePng } from '../src/node/studio/png.ts';
import { Img } from '../src/studio/raster.ts';
import { countColours, loneRate } from '../src/workbench/pixel-harmony.ts';
import { formatGrid, gridImg, parseGrid, swingClip, type SwingSpec } from '../src/workbench/weapon-swing.ts';

const { positionals, values } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' } } });
const [specPath] = positionals;
if (!specPath || !values.out) { console.error('usage: weapon-swing.ts <spec.json> --out <dir>'); process.exit(2); }
const spec = JSON.parse(readFileSync(specPath, 'utf8')) as SwingSpec & { base: string; keys?: string[] };
const { legend, grid: base } = parseGrid(readFileSync(spec.base, 'utf8'));
// Optional room for the swing: "pad": [left, top, right, bottom] transparent px around base and keys. Frame points
// stay in base coordinates; they are moved by the pad here.
const [pl, pt, pr, pb] = (spec as { pad?: number[] }).pad ?? [0, 0, 0, 0];
const pad = (g: string[][]) => [
  ...Array.from({ length: pt }, () => Array(g[0].length + pl + pr).fill('.')),
  ...g.map(r => [...Array(pl).fill('.'), ...r, ...Array(pr).fill('.')]),
  ...Array.from({ length: pb }, () => Array(g[0].length + pl + pr).fill('.')),
];
const mv = (p?: [number, number]) => p && [p[0] + pl, p[1] + pt] as [number, number];
const keys = (spec.keys ?? []).map(k => pad(parseGrid(readFileSync(k, 'utf8')).grid));
spec.regions = spec.regions.map(r => ({ ...r, rects: r.rects?.map(([x0, y0, x1, y1]) => [x0 + pl, y0 + pt, x1 + pl, y1 + pt]) }));
spec.frames = spec.frames.map(f => ({ ...f, shoulder: mv(f.shoulder), hand: mv(f.hand) }));
const { frames, durations, tips } = swingClip(pad(base), legend, spec, keys);
mkdirSync(values.out, { recursive: true });
const imgs = frames.map(f => gridImg(legend, f));
const sheet = new Img(imgs.length * (imgs[0].w + 2), imgs[0].h);
imgs.forEach((img, i) => {
  const nn = String(i).padStart(2, '0');
  writeFileSync(join(values.out!, `${nn}.txt`), formatGrid(legend, frames[i]));
  writeFileSync(join(values.out!, `${nn}.png`), encodePng(img));
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) sheet.set(i * (img.w + 2) + x, y, img.get(x, y));
  let x0 = Infinity, x1 = -1;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (img.get(x, y) & 255) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  const same = i > 0 && img.data.every((p, k) => p === imgs[i - 1].data[k]);
  console.log(`${nn}: ${durations[i]} ms, ${countColours(img)} colours, ${(loneRate(img) * 100).toFixed(2)}% lone px, width ${x1 - x0 + 1}` +
    `${tips[i] ? `, tip ${tips[i]}` : ''}${same ? ' (SAME AS PREVIOUS)' : ''}`);
});
writeFileSync(join(values.out, 'durations.json'), JSON.stringify(durations) + '\n');
writeFileSync(join(values.out, 'sheet.png'), encodePng(sheet));
