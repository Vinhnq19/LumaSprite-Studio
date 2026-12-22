// Measures every character against assets/art-standard.json (the rules and their reasons: docs/ART_STANDARD.md).
// Technical checks only: whether the art is good is for the owner to say.
//   node scripts/art-check.ts [--json <file>] [<topdown8 build folder> ...]
// Without folders it checks the characters of the repository and those of "topdown" in the standard that exist on this computer.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { decodePng } from '../src/node/studio/png.ts';
import { lintPixelCraft } from '../src/studio/pixel/craft-linter.ts';
import { BOG_TOAD, FERRYMAN } from '../src/studio/pixel/mistfen-samples.ts';
import { RANGER_CLIPS, RANGER_PALETTE, RANGER_SIZE } from '../src/studio/pixel/ranger-sample.ts';
import { SMITH_CLIPS, SMITH_PALETTE, SMITH_SIZE } from '../src/studio/pixel/smith-sample.ts';
import { channels, luma8, toHex } from '../src/studio/raster.ts';

export interface Frame { w: number; h: number; data: Uint32Array }
/** `effects`: a weapon and its trail are drawn into the clip. A weapon keeps its outline over the body and a trail has none, so lines are not counted. */
export interface Clip { character: string; name: string; frames: Frame[]; effects?: boolean }
/** `doubleOutline` has no limit: approved art has thick spots on hats and plumes. */
export interface Values { innerInk: number; openOutline: number; lone: number; colours: number; twinColours: number; rareColours: number; doubleOutline: number }
export type Measure = keyof Values;
interface Standard { limits: Partial<Record<Measure, number>>; twinDistance: number; rarePixels: number; topdown: Record<string, string>; exceptions: Record<string, Partial<Record<Measure, string>>> }

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SIDES = [[0, -1], [0, 1], [-1, 0], [1, 0]] as const;

export function readStandard(): Standard {
  return JSON.parse(readFileSync(join(ROOT, 'assets/art-standard.json'), 'utf8')) as Standard;
}

/** Colour distance in CIELAB (CIE76). Below about 8 two colours side by side look like one at 1x. */
export function distance(a: number, b: number): number {
  const lab = (pixel: number): number[] => {
    const [r, g, b] = channels(pixel).slice(0, 3).map(v => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    const f = (t: number): number => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  const p = lab(a), q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

const at = (f: Frame, x: number, y: number): number => x < 0 || y < 0 || x >= f.w || y >= f.h ? 0 : f.data[y * f.w + x] >>> 0;
const solid = (pixel: number): boolean => (pixel & 255) > 0;

/** Measures the clips of one character. Shares are per cent of its visible pixels, averaged over a clip; the worst clip counts. */
export function measure(clips: readonly Clip[], twinDistance: number, rarePixels: number): { values: Values; line: string; notes: string[] } {
  const edge = new Map<number, number>(), seen = new Map<number, number>(), touching = new Map<string, [number, number]>();
  let frames = 0;
  for (const { frames: list } of clips) for (const f of list) {
    frames++;
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
      const p = at(f, x, y);
      if (!solid(p)) continue;
      seen.set(p, (seen.get(p) ?? 0) + 1);
      if (SIDES.some(([dx, dy]) => !solid(at(f, x + dx, y + dy)))) edge.set(p, (edge.get(p) ?? 0) + 1);
      for (const q of [at(f, x + 1, y), at(f, x, y + 1)]) if (solid(q) && q !== p) touching.set(p < q ? `${p},${q}` : `${q},${p}`, [p, q]);
    }
  }
  const line = [...edge].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  const values: Values = { innerInk: 0, openOutline: 0, lone: 0, colours: seen.size, twinColours: 0, rareColours: 0, doubleOutline: 0 };
  for (const { frames: list, effects } of clips) {
    const sum = { innerInk: 0, openOutline: 0, doubleOutline: 0 };
    for (const f of list) {
      let all = 0, inner = 0, open = 0, border = 0, lone = 0;
      for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
        const p = at(f, x, y);
        if (!solid(p)) continue;
        const near = SIDES.map(([dx, dy]) => at(f, x + dx, y + dy)), outside = near.some(q => !solid(q));
        all++;
        if (outside) { border++; if (p !== line) open++; } else if (p === line) inner++;
        if (!near.includes(p)) lone++;
      }
      sum.innerInk += 100 * inner / all;
      sum.openOutline += 100 * open / border;
      sum.doubleOutline += lintPixelCraft(f.data, f.w, f.h).counts['double-outline'];
      values.lone = Math.max(values.lone, 100 * lone / all); // the worst frame, as in topdown8.py
    }
    if (effects) continue;
    for (const key of ['innerInk', 'openOutline', 'doubleOutline'] as const) values[key] = Math.max(values[key], sum[key] / list.length);
  }
  const notes: string[] = [];
  for (const [a, b] of touching.values()) if (a !== line && b !== line && distance(a, b) < twinDistance) {
    values.twinColours++;
    notes.push(`${toHex(a)} và ${toHex(b)} nằm sát nhau mà gần như một màu`);
  }
  for (const [pixel, count] of seen) if (count / frames < rarePixels && luma8(pixel) < 200) {
    values.rareColours++;
    notes.push(`${toHex(pixel)} chỉ có ${(count / frames).toFixed(1)} px mỗi khung`);
  }
  return { values, line: toHex(line), notes };
}

/** The run list of the sample files: a letter is a palette colour, '.' is clear, a number repeats it. */
function unpack(px: string, w: number, h: number, palette: readonly number[]): Frame {
  const data = new Uint32Array(w * h);
  let i = 0;
  for (const [, c, n] of px.matchAll(/([.a-z])(\d*)/g)) {
    const end = i + Number(n || 1);
    if (c !== '.') data.fill(palette[c.charCodeAt(0) - 97], i, end);
    i = end;
  }
  return { w, h, data };
}

function cut(file: string, w: number, h: number): Frame[][] {
  const sheet = decodePng(readFileSync(file)), rows: Frame[][] = [];
  for (let top = 0; top + h <= sheet.h; top += h) {
    const row: Frame[] = [];
    for (let left = 0; left + w <= sheet.w; left += w) {
      const data = new Uint32Array(w * h);
      for (let y = 0; y < h; y++) data.set(sheet.data.subarray((top + y) * sheet.w + left, (top + y) * sheet.w + left + w), y * w);
      row.push({ w, h, data });
    }
    rows.push(row);
  }
  return rows;
}

export function topdownClips(character: string, folder: string): Clip[] {
  const build = JSON.parse(readFileSync(join(folder, 'topdown8.json'), 'utf8')) as { cell: [number, number]; clips: Record<string, { sheet: string; hit?: number }> };
  return Object.entries(build.clips).flatMap(([name, clip]) => cut(join(folder, clip.sheet), ...build.cell)
    .map(frames => ({ character, name, frames, effects: clip.hit !== undefined })));
}

export function repositoryClips(standard: Standard): Clip[] {
  const clips: Clip[] = [];
  for (const [character, a] of [['Ông lái đò', FERRYMAN], ['Cóc đầm', BOG_TOAD]] as const) {
    for (const c of a.clips) clips.push({ character, name: c.action, frames: c.frames.map(f => unpack(f.px, a.w, a.h, a.palette)) });
  }
  for (const c of RANGER_CLIPS) clips.push({ character: 'Forest Ranger', name: c.name, frames: c.frames.map(px => unpack(px, RANGER_SIZE.w, RANGER_SIZE.h, RANGER_PALETTE)) });
  for (const c of SMITH_CLIPS) clips.push({ character: 'Thợ rèn đầm', name: c.name, frames: c.frames.map(px => unpack(px, SMITH_SIZE.w, SMITH_SIZE.h, SMITH_PALETTE)) });
  for (const name of ['Attack', 'Crouch', 'Dash', 'Death', 'Hurt', 'Idle', 'Jump', 'Run', 'Slide']) {
    const file = join(ROOT, 'assets/characters/balanced-knight/media', name, 'sheet.png'); // on the owner's computer only
    if (existsSync(file)) clips.push({ character: name === 'Run' ? 'Balanced Knight (chạy)' : 'Balanced Knight', name, frames: cut(file, name === 'Attack' ? 96 : 64, 64).flat() });
  }
  for (const [character, folder] of Object.entries(standard.topdown)) {
    if (existsSync(join(ROOT, folder, 'topdown8.json'))) clips.push(...topdownClips(character, join(ROOT, folder)));
  }
  return clips;
}

const LABEL: Record<Measure, string> = {
  innerInk: 'mực trong %', openOutline: 'viền hở %', lone: 'pixel lẻ %', colours: 'số màu', twinColours: 'cặp màu trùng', rareColours: 'màu hiếm', doubleOutline: 'viền đôi',
};

export function report(clips: readonly Clip[], standard: Standard) {
  return [...new Set(clips.map(c => c.character))].map(character => {
    const result = measure(clips.filter(c => c.character === character), standard.twinDistance, standard.rarePixels);
    const over = (Object.keys(standard.limits) as Measure[]).filter(k => result.values[k] > standard.limits[k]!);
    const allowed = standard.exceptions[character] ?? {};
    return { character, ...result, failed: over.filter(k => !allowed[k]), excused: over.filter(k => allowed[k]) };
  });
}

function main(): void {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: { json: { type: 'string' } } });
  const standard = readStandard();
  const rows = report(positionals.length ? positionals.flatMap(folder => topdownClips(folder, folder)) : repositoryClips(standard), standard);
  for (const row of rows) {
    console.log(`${row.failed.length ? 'LỆCH' : 'đạt '} ${row.character}  viền ${row.line}`);
    console.log(`     ${(Object.keys(LABEL) as Measure[]).map(k => `${LABEL[k]} ${+row.values[k].toFixed(1)}${row.failed.includes(k) ? ' (!)' : row.excused.includes(k) ? ' (ngoại lệ)' : ''}`).join(' · ')}`);
    for (const note of row.notes) console.log(`     - ${note}`);
  }
  if (values.json) writeFileSync(values.json, JSON.stringify(rows, null, 2) + '\n');
  process.exitCode = rows.some(row => row.failed.length) ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
