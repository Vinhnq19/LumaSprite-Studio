import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { decodePng, encodePng } from '../src/node/studio/png.ts';
import { Img } from '../src/studio/raster.ts';
import { countColours, harmonySheet, loneRate } from '../src/workbench/pixel-harmony.ts';

test('review measures edited PNGs and replaces only the sheet', t => {
  const dir = mkdtempSync(join(tmpdir(), 'harmony-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = (...args: string[]) => execFileSync(process.execPath,
    ['--experimental-strip-types', 'scripts/pixel-harmony.ts', ...args], { encoding: 'utf8' });
  const fixture = 'test/fixtures/pixel-harmony/amber';
  const png = join(dir, 'amber-master-32.png');
  const grid = join(dir, 'edit.txt');
  cli('render', fixture + '-master.png', '--materials', fixture + '.materials.json', '--sizes', '32', '--out', dir);
  cli('to-grid', png, '--out', grid);
  const text = readFileSync(grid, 'utf8').replace(/^\.{32}$/m, '.a' + '.'.repeat(30));
  writeFileSync(grid, text);
  cli('from-grid', grid, '--out', png);
  const edited = readFileSync(png);
  const { w, h, data } = decodePng(edited);
  const image = new Img(w, h, data);
  assert.ok(image.get(1, 0));
  const result = { size: 32, image, colours: countColours(image), loneRate: loneRate(image) };
  const output = cli('review', 'amber-master', '--sizes', '32', '--out', dir);
  assert.ok(output.includes(`${result.colours} colours, ${(result.loneRate * 100).toFixed(2)}% lone px`));
  assert.deepEqual(readFileSync(png), edited);
  assert.deepEqual(readFileSync(join(dir, 'amber-master-sheet.png')), encodePng(harmonySheet([result])));
});
