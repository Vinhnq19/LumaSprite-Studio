import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { messageWords, pageWords, VIETNAMESE } from '../scripts/studio-words.ts';
import { translator } from '../studio/i18n/translate.ts';

const words = JSON.parse(readFileSync(new URL('../studio/i18n/en.json', import.meta.url), 'utf8')) as Record<string, string>;
const slots = (text: string) => [...text.matchAll(/\{\d+\}/g)].map(m => m[0]).sort();

test('every Vietnamese text of the Studio has an English one', () => {
  const missing = [...new Set([...pageWords(), ...messageWords()])].filter(text => !Object.hasOwn(words, text));
  assert.deepEqual(missing, [], 'run node scripts/studio-words.ts and add the texts to studio/i18n/en.json');
});

test('the English texts keep the inserted values and hold no Vietnamese', () => {
  for (const [vi, en] of Object.entries(words)) {
    assert.deepEqual(slots(en), slots(vi), vi);
    assert.ok(en.trim() && !VIETNAMESE.test(en), `${vi} -> ${en}`);
  }
});

test('texts are found whole, with values in them, and in parts', () => {
  const say = translator({ 'Lưu': 'Save', 'Đã lưu {0} khung của {1}.': 'Saved {0} frames of {1}.', 'Bản đồ': 'Map', 'Nháp': 'Draft', '{0} của {1}': '{1}: {0}' });
  assert.equal(say('Lưu'), 'Save');
  assert.equal(say('\n  Lưu '), '\n  Save ');
  assert.equal(say('Đã lưu 3 khung của Bản đồ.'), 'Saved 3 frames of Map.');
  assert.equal(say('Nháp · 64 × 64 · Bản đồ'), 'Draft · 64 × 64 · Map');
  assert.equal(say('Nháp\nBản đồ'), 'Draft\nMap');
  assert.equal(say('Nháp · 3 layer · 1 frame (2 lần)'), 'Draft · 3 layers · 1 frame (2×)');
  assert.equal(say('Ông lái đò'), 'Ông lái đò', 'names the user gave stay');
});
