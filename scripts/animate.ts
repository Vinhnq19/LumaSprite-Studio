// Animate any character from its master (idle) or its pose keys (run, attack) with a motion preset.
//   node --experimental-strip-types scripts/animate.ts <master.png | keys-dir> --preset idle|run|attack|<preset.json> --out <dir>
//        [--size 42 --materials <json> [--margin 1]]   render the master/keys first, all with ONE palette (render-clip)
//        [--parts <parts.txt | dir with parts-NN.txt>]  hand-fixed part labels (default: automatic, written to <out>)
//        [--parts-only] [--facing left|right] [--neck Y] [--waist Y] [--unit N]   N px per motion unit (default: height / 40)
// keys-dir holds registered NN.png (or NN.txt grid) keys on one canvas, in the order the preset names them.
// Without --size the input must already be the finished frame(s) at the target size (e.g. a hand-fixed grid).
// Writes <out>/parts-NN.txt + parts-NN.png (part labels and a tinted preview to check), NN.png, NN.txt, durations.json,
// sheet.png (1x strip). Fails on new colours, a frame equal to the previous one, or labels that miss opaque pixels.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { decodePng, encodePng } from '../src/node/studio/png.ts';
import { Img, parseHex } from '../src/studio/raster.ts';
import { gridToImg, imgToGrid, paletteLegend } from '../src/workbench/pixel-grid.ts';
import { autoMaterials, countColours, harmonizeClip, loneRate, type HarmonySpec } from '../src/workbench/pixel-harmony.ts';
import { autoParts, checkLabels, formatLabels, parseLabels, partsPreview, figureUnit, type Facing } from '../src/workbench/part-segment.ts';
import { animate, shapeCounts, validatePreset, type MotionPreset } from '../src/workbench/motion-preset.ts';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    preset: { type: 'string', default: 'idle' },
    out: { type: 'string' },
    size: { type: 'string' },
    materials: { type: 'string' },
    margin: { type: 'string' },
    parts: { type: 'string' },
    'parts-only': { type: 'boolean', default: false },
    facing: { type: 'string' },
    neck: { type: 'string' },
    waist: { type: 'string' },
    unit: { type: 'string' },
  },
});
const [input] = positionals;
if (!input || !values.out) {
  console.error('usage: animate.ts <master.png|keys-dir> --preset idle|run|attack|<file.json> --out <dir> [--size N --materials m.json] [--parts p.txt] [--parts-only]');
  process.exit(2);
}
if (values.facing && values.facing !== 'left' && values.facing !== 'right') throw new Error('--facing is left or right');

function load(path: string): Img {
  if (path.toLowerCase().endsWith('.txt')) {
    const text = readFileSync(path, 'utf8');
    const legend = [...text.matchAll(/^# (\S) (#[0-9a-fA-F]{6})\b/gm)].map(m => ({ char: m[1], color: parseHex(m[2])! }));
    return gridToImg(text, legend);
  }
  const { w, h, data } = decodePng(readFileSync(path));
  return new Img(w, h, data);
}
function stack(frames: Img[]): Img {
  const out = new Img(frames[0].w, frames[0].h * frames.length);
  frames.forEach((f, i) => out.data.set(f.data, i * f.w * f.h));
  return out;
}

const presetPath = values.preset!.endsWith('.json')
  ? values.preset!
  : join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'motion-presets', `${values.preset}.json`);
const preset = validatePreset(JSON.parse(readFileSync(presetPath, 'utf8')) as MotionPreset);

const isDir = statSync(input).isDirectory();
const keyNames = isDir
  ? readdirSync(input).filter(n => /^\d+\.(png|txt)$/i.test(n)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .filter((n, _, all) => !(n.endsWith('.txt') && all.includes(n.replace(/\.txt$/i, '.png'))))
  : [input];
if (!keyNames.length) throw new Error(`${input}: no NN.png or NN.txt keys`);
let keys = keyNames.map(n => load(isDir ? join(input, n) : n));
if (values.size) {
  // Render all keys together: one palette, one scale and placement (pixel-harmony render-clip).
  const spec: HarmonySpec = values.materials ? JSON.parse(readFileSync(values.materials, 'utf8')) : autoMaterials(stack(keys));
  if (!values.materials) console.log('note: no --materials, using autoMaterials (check it; pixel-harmony analyze writes an editable file)');
  keys = harmonizeClip(keys, spec, Number(values.size), { margin: values.margin === undefined ? undefined : Number(values.margin) })
    .map(r => r.image);
}

const out = values.out;
mkdirSync(out, { recursive: true });
let facing = values.facing as Facing | undefined;
const labels = keys.map((key, i) => {
  const nn = String(i).padStart(2, '0');
  const given = values.parts && (statSync(values.parts).isDirectory() ? join(values.parts, `parts-${nn}.txt`) : i === 0 ? values.parts : '');
  let rows: string[];
  if (given && existsSync(given)) {
    const text = readFileSync(given, 'utf8');
    rows = parseLabels(text);
    facing ??= text.match(/facing=(left|right)/)?.[1] as Facing | undefined;
    console.log(`parts-${nn}: from ${given}`);
  } else {
    const auto = autoParts(key, {
      facing: values.facing as Facing | undefined,
      neckY: values.neck === undefined ? undefined : Number(values.neck),
      waistY: values.waist === undefined ? undefined : Number(values.waist),
    });
    rows = auto.labels;
    facing ??= auto.facing;
    writeFileSync(join(out, `parts-${nn}.txt`), formatLabels(auto));
    console.log(`parts-${nn}: auto, facing ${auto.facing}, neck y=${auto.neckY}, waist y=${auto.waistY}, ` +
      Object.entries(auto.counts).map(([k, v]) => `${k} ${v}`).join(', '));
  }
  const problems = checkLabels(key, rows);
  if (problems.length) throw new Error(`parts-${nn}: ${problems.slice(0, 5).join('; ')}${problems.length > 5 ? ` (+${problems.length - 5} more)` : ''}`);
  writeFileSync(join(out, `parts-${nn}.png`), encodePng(partsPreview(key, rows)));
  return rows;
});
if (values['parts-only']) {
  console.log(`parts written to ${out}; check parts-NN.png (yellow head, pink tail, blue body, orange arm, green cape, grey legs), fix parts-NN.txt, then run again with --parts ${out}`);
  process.exit(0);
}

let top = Infinity, bottom = -1;
for (let y = 0; y < keys[0].h; y++) for (let x = 0; x < keys[0].w; x++) {
  if ((keys[0].get(x, y) & 255) !== 0) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
}
const unit = values.unit === undefined ? figureUnit(bottom - top + 1) : Number(values.unit);
if (!Number.isInteger(unit) || unit < 1) throw new Error('--unit is a whole number of px, 1 or more');
const result = animate(keys, labels, preset, { unit, facing: facing ?? 'right' });
const legend = paletteLegend([...new Set(keys.flatMap(k => [...k.data].filter(p => (p & 255) !== 0)))]);
const tornFrames: number[] = [];
const sheet = new Img(result.frames.length * (keys[0].w + 2), keys[0].h);
result.frames.forEach((frame, i) => {
  const nn = String(i).padStart(2, '0');
  writeFileSync(join(out, `${nn}.png`), encodePng(frame));
  writeFileSync(join(out, `${nn}.txt`), imgToGrid(frame, legend));
  for (let y = 0; y < frame.h; y++) for (let x = 0; x < frame.w; x++) sheet.set(i * (frame.w + 2) + x, y, frame.get(x, y));
  const shape = shapeCounts(frame), base = shapeCounts(keys[preset.frames[i].key]);
  const torn = shape.holes > base.holes || shape.pieces > base.pieces;
  if (torn) tornFrames.push(i);
  console.log(`${nn}: key ${preset.frames[i].key}, ${countColours(frame)} colours, ${(loneRate(frame) * 100).toFixed(2)}% lone px, ` +
    `${result.durations[i]} ms, holes ${shape.holes}/${base.holes} pieces ${shape.pieces}/${base.pieces}${torn ? ' (TORN: fix parts)' : ''}`);
});
writeFileSync(join(out, 'durations.json'), JSON.stringify(result.durations) + '\n');
writeFileSync(join(out, 'sheet.png'), encodePng(sheet));
if (result.missingParts.length) console.log(`note: no ${result.missingParts.join(', ')} in the labels; those offsets were skipped`);
console.log(`${preset.name}: ${result.frames.length} frames, unit ${unit} px, facing ${facing ?? 'right'}, ${result.newColours} new colours, repeated frames: ${result.repeats.length ? result.repeats.join(',') : 'none'}`);
if (tornFrames.length) console.log(`torn frames: ${tornFrames.join(',')} — a part pulled away from a still neighbour; fix its labels in parts-NN.txt`);
if (result.newColours || result.repeats.length || tornFrames.length) process.exit(1);
