import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { bladeTip, cleanLine, parseGrid, swingClip, type SwingSpec } from '../src/workbench/weapon-swing.ts';

test('blade lines keep clean ratios', () => {
  const pts = cleanLine([0, 0], [2, 1], 5);
  assert.deepEqual(bladeTip([0, 0], [2, 1], 12), [10, 5]);
  assert.deepEqual(pts.at(-1), [10, 5]);
  // 2:1 -> every y step comes after exactly two x steps
  const rows = new Map<number, number>();
  for (const [, y] of pts) rows.set(y, (rows.get(y) ?? 0) + 1);
  assert.deepEqual([...rows.values()], [2, 2, 2, 2, 2, 1]);
});

test('knight attack A: palette characters only, key frames unchanged, no repeated frames', () => {
  const spec = JSON.parse(readFileSync('docs/tasks/T07/knight-attack-a-spec.json', 'utf8')) as SwingSpec & { base: string; keys: string[] };
  const { legend, grid } = parseGrid(readFileSync(spec.base, 'utf8'));
  const key = parseGrid(readFileSync(spec.keys[0], 'utf8')).grid;
  const { frames } = swingClip(grid, legend, { ...spec, frames: spec.frames }, [key]);
  const allowed = new Set(['.', ...Object.keys(legend)]);
  for (const f of frames) for (const row of f) for (const c of row) assert.ok(allowed.has(c), `unexpected ${c}`);
  assert.deepEqual(frames[0].map(r => r.join('')), key.map(r => r.join('')));
  frames.forEach((f, i) => { if (i) assert.notDeepEqual(f, frames[i - 1]); });
});
