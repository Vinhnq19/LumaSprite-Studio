import assert from 'node:assert/strict';
import test from 'node:test';
import { distance, measure, readStandard, report, repositoryClips, type Clip, type Frame } from '../scripts/art-check.ts';

const COLOUR: Record<string, number> = { '.': 0, k: 0x13111aff, g: 0x36581aff, h: 0x37591bff, r: 0xc42805ff };
const frame = (...rows: string[]): Frame => ({ w: rows[0].length, h: rows.length, data: Uint32Array.from(rows.join(''), c => COLOUR[c]) });
const clip = (...frames: Frame[]): Clip => ({ character: 'x', name: 'idle', frames });
const clean = frame('.kkkk.', 'kggggk', 'kggggk', 'kggggk', '.kkkk.');

test('a clean figure measures zero', () => {
  const { values, line, notes } = measure([clip(clean)], 8, 1);
  assert.deepEqual({ ...values, colours: 0 }, { innerInk: 0, openOutline: 0, lone: 0, colours: 0, twinColours: 0, rareColours: 0, doubleOutline: 0 });
  assert.equal(line, '#13111a');
  assert.deepEqual(notes, []);
});

test('each fault is counted', () => {
  const of = (...rows: string[]) => measure([clip(frame(...rows))], 8, 1).values;
  assert.ok(of('.kkkk.', 'kggggk', 'kgkkgk', 'kggggk', '.kkkk.').innerInk > 0, 'ink inside');
  assert.ok(of('.kkkk.', 'kggggk', 'kggggg', 'kggggk', '.kkkk.').openOutline > 0, 'open outline');
  assert.ok(of('.kkkk.', 'kggggk', 'kgrggk', 'kggggk', '.kkkk.').lone > 0, 'lone pixel');
  assert.equal(of('.kkkk.', 'kggggk', 'kghhgk', 'kggggk', '.kkkk.').twinColours, 1, 'two colours that look like one');
});

test('a colour left over in few frames is rare, and a weapon clip does not count lines', () => {
  const spot = frame('.kkkk.', 'kggggk', 'kgrggk', 'kggggk', '.kkkk.');
  assert.equal(measure([clip(clean, clean, spot)], 8, 1).values.rareColours, 1);
  const open = frame('.kkkk.', 'kggggk', 'kggggg', 'kggggk', '.kkkk.');
  assert.equal(measure([{ ...clip(open), effects: true }], 8, 1).values.openOutline, 0);
});

test('distance is zero for the same colour and large between ink and green', () => {
  assert.equal(distance(COLOUR.g, COLOUR.g), 0);
  assert.ok(distance(COLOUR.g, COLOUR.h) < 2 && distance(COLOUR.g, COLOUR.k) > 20);
});

test('the characters of the repository keep to the standard or have a written exception', () => {
  const standard = readStandard();
  const rows = report(repositoryClips(standard), standard);
  assert.ok(rows.length >= 4);
  for (const row of rows) assert.deepEqual(row.failed, [], `${row.character}: ${row.notes.join('; ')}`);
});
