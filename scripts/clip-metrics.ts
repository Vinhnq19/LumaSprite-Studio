// Clip-level metrics (value, silhouette, motion) for folders of NN.png frames, comparable with
// test/fixtures/warrior-metrics.json. Usage: node --experimental-strip-types scripts/clip-metrics.ts <dir> [<dir> ...]
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { decodePng } from '../src/node/studio/png.ts';
import { Img } from '../src/studio/raster.ts';
import { measureSideviewFrame, measureSideviewMotion, measureSilhouetteShape } from '../src/workbench/sideview-quality.ts';
const dirs = process.argv.slice(2);
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
for (const d of dirs) {
  const files = readdirSync(d).filter(f => /^\d+\.png$/.test(f)).sort();
  const imgs = files.map(f => { const { w, h, data } = decodePng(readFileSync(join(d, f))); return new Img(w, h, data); });
  const m = imgs.map(i => measureSideviewFrame(i) as any);
  const s = imgs.map(i => measureSilhouetteShape(i));
  const mo = measureSideviewMotion(imgs, { loop: true });
  const widths = m.map(x => x.bbox?.w ?? 0);
  const out = { n: imgs.length, dark: mean(m.map(x => x.darkShare)), light: mean(m.map(x => x.lightShare)), lowerDark: mean(m.map(x => x.lowerDarkShare)), colors: mean(m.map(x => x.uniqueOpaqueColors)), compact: mean(s.map(x => x.compactness)), fill: mean(s.map(x => x.fill)), maxW: Math.max(...widths), peakRatio: Math.max(...widths) / Math.min(...widths), hMin: Math.min(...m.map(x => x.bbox?.h ?? 0)), hMax: Math.max(...m.map(x => x.bbox?.h ?? 0)), small: mean(m.map(x => x.smallClusterRatio)), orphan: mean(m.map(x => x.orphan4ConnRatio)), ...mo };
  console.log(d.replace(/.*quality-64\/|.*\.cache\//, ''), Object.entries(out).map(([k, v]) => `${k}=${typeof v === 'number' ? +v.toFixed(2) : v}`).join(' '));
}
