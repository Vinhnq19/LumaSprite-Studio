// Renders a side-view character, measures every clip with the sideview gate and writes review sheets.
// Usage: node --experimental-strip-types scripts/review-sideview.ts [--character knight|halberdier] [--run <id>]
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { encodeGif } from '../src/node/studio/gif.ts';
import { decodePng, encodePng } from '../src/node/studio/png.ts';
import { MANNEQUIN_LAYERS } from '../src/rig/mannequin.ts';
import type { RigDirection } from '../src/rig/mannequin.ts';
import { over } from '../src/studio/pixel/model.ts';
import { Img } from '../src/studio/raster.ts';
import { renderScultaClipFrames } from '../src/workbench/pixel-polish.ts';
import type { ScultaClipFrame, ScultaClipOptions } from '../src/workbench/pixel-polish.ts';
import { DEFAULT_HALBERDIER_GLB_PATH, DEFAULT_SIDEVIEW_KNIGHT_GLB_PATH, loadKnightGlbScene } from '../src/workbench/sculta-bridge.ts';
import { CRYPT_HALBERDIER_PALETTE_SPEC, SALLET_KNIGHT_PALETTE_SPEC } from '../src/workbench/sideview-palettes.ts';
import {
  cropNormalizedSideview, evaluateSideviewClip, measureSideviewFrame, renderBlindABSheet, renderFilmstripComparisonSheet,
} from '../src/workbench/sideview-quality.ts';
import { CRYPT_HALBERDIER_STAMPS, SALLET_KNIGHT_STAMPS } from '../src/workbench/sideview-stamps.ts';

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const character = arg('--character') ?? 'knight';
if (character !== 'knight' && character !== 'halberdier') throw new Error(`Unknown character: ${character}`);
const commit = execSync('git rev-parse --short HEAD').toString().trim();
const runId = arg('--run') ?? `${new Date().toISOString().slice(0, 10)}-${commit}`;

const knight = character === 'knight';
const scene = loadKnightGlbScene(knight ? DEFAULT_SIDEVIEW_KNIGHT_GLB_PATH : DEFAULT_HALBERDIER_GLB_PATH);
const spec = knight ? SALLET_KNIGHT_PALETTE_SPEC : CRYPT_HALBERDIER_PALETTE_SPEC;
const opts: ScultaClipOptions = {
  viewProfile: 'sideview-platformer', character, headStyle: 'open-sallet',
  stampSet: knight ? SALLET_KNIGHT_STAMPS : CRYPT_HALBERDIER_STAMPS,
};
const actions = knight
  ? ['idle', 'run', 'attack', 'jump', 'fall', 'dash', 'hurt', 'death'] as const
  : ['idle', 'run', 'attack', 'hurt', 'death'] as const;
const gated = new Set(['idle', 'run', 'attack']);

const flatten = ({ layers }: ScultaClipFrame): Img =>
  new Img(64, 64, Uint32Array.from(layers.head, (_, i) => MANNEQUIN_LAYERS.reduce((c, name) => layers[name][i] || c, 0)));

// Opaque nearest-neighbour preview on a neutral backdrop (GIF has no partial alpha).
const upscale = (img: Img, k: number): Img => {
  const out = new Img(img.w * k, img.h * k);
  for (let i = 0; i < out.data.length; i++) {
    out.data[i] = over(0x2b2b3bff, img.get(Math.floor((i % out.w) / k), Math.floor(i / out.w / k)));
  }
  return out;
};

const outDir = resolve('docs/reports/quality-64', runId);
const privateRoot = join(realpathSync('.'), '.cache', 'quality-64');
const privateDir = resolve(privateRoot, runId);
const runPath = relative(privateRoot, privateDir);
if (!runPath || isAbsolute(runPath) || runPath === '..' || runPath.startsWith('..' + sep)) {
  throw new Error('--run must identify a directory inside .cache/quality-64.');
}
mkdirSync(outDir, { recursive: true });

function makeCacheDir(dir: string) {
  mkdirSync(dir, { recursive: true });
  if (realpathSync(dir) !== dir) throw new Error(`Output directory must stay inside the local cache: ${dir}.`);
}

const metrics: Record<string, unknown> = { character, commit, runId };
const ours: Record<string, Img[]> = {};
let passed = true;
for (const dir of ['right', 'left'] as RigDirection[]) {
  let idleWidth: number | undefined;
  const byAction: Record<string, unknown> = {};
  for (const action of actions) {
    const frames = renderScultaClipFrames(scene, action, dir, opts);
    const imgs = frames.map(flatten);
    if (dir === 'right') {
      ours[action] = imgs;
      writeFileSync(join(outDir, `${character}-${action}.png`), encodePng(renderFilmstripComparisonSheet(imgs)));
      const gif = imgs.map((img, i) => ({ img: upscale(img, 4), ms: frames[i].sideviewMeta?.durationMs ?? 100 }));
      writeFileSync(join(outDir, `${character}-${action}.gif`), encodeGif(gif, { loop: true }));
      const frameDir = join(privateDir, 'frames', character, action);
      makeCacheDir(frameDir);
      for (const [i, img] of imgs.entries()) {
        writeFileSync(join(frameDir, `${String(i).padStart(2, '0')}.png`), encodePng(img));
      }
      writeFileSync(join(frameDir, 'durations.json'), JSON.stringify(gif.map(frame => frame.ms)) + '\n');
    }
    const frameMetrics = imgs.map(img => measureSideviewFrame(img, spec.colors, { footY: 53, roles: spec.roles }));
    if (!gated.has(action)) {
      byAction[action] = { frames: frameMetrics };
      continue;
    }
    const result = evaluateSideviewClip(imgs.map(img => cropNormalizedSideview(img, 53)), action, spec.colors, {
      footY: 42, idleWidth, roles: spec.roles,
    });
    if (action === 'idle') idleWidth = result.summary.maxWidth;
    passed &&= result.passed;
    byAction[action] = { ...result, frames: frameMetrics };
  }
  metrics[dir] = byAction;
}
metrics.passed = passed;
writeFileSync(join(outDir, `${character}-metrics.json`), JSON.stringify(metrics, null, 2) + '\n');

// Blind sheets mix in licensed Warrior frames, so they stay in the gitignored cache.
const warrior = 'd:/Download/Knight pack/Warrior-V1.3/Warrior/Individual Sprite';
if (existsSync(warrior)) {
  makeCacheDir(privateDir);
  const mapping: Record<string, unknown> = {};
  // One seed for every clip, so "A" means the same source on all sheets and per-criterion verdicts stay coherent.
  const seed = Math.floor(Math.random() * 1024);
  for (const [action, folder] of [['idle', 'idle'], ['run', 'Run'], ['attack', 'Attack']] as const) {
    const dir = join(warrior, folder);
    const ref = readdirSync(dir).filter(n => n.toLowerCase().endsWith('.png'))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      .map(n => {
        const { w, h, data } = decodePng(readFileSync(join(dir, n)));
        return new Img(w, h, data);
      });
    const blind = renderBlindABSheet(ours[action], ref, { seed });
    writeFileSync(join(privateDir, `blind-${character}-${action}.png`), blind.png);
    mapping[action] = { ours: blind.mapping.A, warrior: blind.mapping.B };
  }
  writeFileSync(join(privateDir, `blind-${character}-answers.json`), JSON.stringify(mapping, null, 2) + '\n');
}

const hasBlindSheets = existsSync(join(privateDir, `blind-${character}-answers.json`));
console.log(JSON.stringify({ runId, character, passed, outDir, blindSheets: hasBlindSheets ? privateDir : null }));
