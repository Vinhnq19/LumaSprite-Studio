import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyReturn, planReturn, returnUnlinks } from '../src/studio/agent-return.ts';
import { celFor, duplicateFrame, newDocument, type PixelDocument } from '../src/studio/pixel/model.ts';
import { bridgeProjectOf, layerSource } from '../src/node/studio/agent-source.ts';
import { MAX_PROJECT_SOURCES, readProjectSources, writeProjectSource } from '../src/node/bridge/project-sources.ts';
import { buildPrompt } from '../src/node/bridge/prompt.ts';
import { draftFor, replay } from '../src/workbench/animation-edit.ts';

const red = 0xff0000ff, blue = 0x0000ffff;
function fixture() {
  const doc = newDocument('T', 4, 4, red), a = doc.assets[0], layer = a.layers[0];
  const source = layerSource(doc, a.id, layer.id, 'http://127.0.0.1:1');
  const edit = (frame: number, ...points: [number, number][]) => replay(source, draftFor(source, [{ frame, op: 'paint', color: source.palette[0], points }])).pixels;
  return { doc, a, layer, source, ink: source.palette[0], edit };
}
const copy = (d: PixelDocument) => structuredClone(d);

test('Return: three states per pixel, owner pixels kept by default', () => {
  const { doc, a, layer, source, ink, edit } = fixture(), after = edit(1, [0, 0], [1, 0], [2, 0]);
  const cel = celFor(a, layer.id, a.frames[0].id)!, old = cel.data!; cel.data = old.slice(); cel.data[0] = blue; cel.data[1] = ink;
  const plan = planReturn(doc, source.origin!, source.pixels, after);
  assert.deepEqual(plan.changes.map(c => [c.index, c.conflict]), [[0, true], [2, false]]);
  const kept = copy(doc), taken = copy(doc);
  assert.equal(applyReturn(kept, plan), 1); assert.equal(applyReturn(taken, plan, true), 2);
  const px = (d: PixelDocument) => Array.from(celFor(d.assets[0], layer.id, a.frames[0].id)!.data!.slice(0, 4));
  assert.deepEqual(px(kept), [blue, ink, ink, red]); assert.deepEqual(px(taken), [ink, ink, ink, red]);
  assert.equal(applyReturn(kept, planReturn(kept, source.origin!, source.pixels, after)), 0);
  assert.equal(old[0], red, 'the buffer held by undo is never written');
});

test('Return: linked frames and layers are separated only when they must differ', () => {
  const { doc, a, layer } = fixture(), second = duplicateFrame(a, a.frames[0].id, 'linked');
  const source = layerSource(doc, a.id, layer.id, 'x'), paint = (frames: number[]) => replay(source, draftFor(source, frames.map(frame => ({ frame, op: 'paint' as const, color: source.palette[0], points: [[3, 3]] as [number, number][] })))).pixels;
  const both = copy(doc), one = copy(doc), p2 = planReturn(both, source.origin!, source.pixels, paint([1, 2])), p1 = planReturn(one, source.origin!, source.pixels, paint([2]));
  assert.deepEqual([returnUnlinks(both, p2), returnUnlinks(one, p1)], [[], [second]]);
  applyReturn(both, p2); applyReturn(one, p1);
  const at = (d: PixelDocument, f: string) => celFor(d.assets[0], layer.id, f)!;
  assert.equal(at(both, a.frames[0].id), at(both, second)); assert.notEqual(at(one, a.frames[0].id).id, at(one, second).id);
  assert.equal(at(one, a.frames[0].id).data![15], red); assert.equal(at(one, second).data![15], source.palette[0]);
  // Another layer showing the same picture must not change with this one.
  const shared = copy(doc), b = shared.assets[0], twin = { ...structuredClone(b.layers[0]), id: 'twin', name: 'Bản đôi' }; b.layers.push(twin);
  const p = planReturn(shared, source.origin!, source.pixels, paint([1, 2])); assert.equal(returnUnlinks(shared, p).length, 2); applyReturn(shared, p);
  assert.equal(celFor(b, 'twin', b.frames[0].id)!.data![15], red); assert.equal(at(shared, b.frames[0].id).data![15], source.palette[0]);
  // Frames that only the owner's kept pixels concern are not separated, and nothing is announced for them.
  const mine = copy(doc), cel = at(mine, second); cel.data = cel.data!.slice(); cel.data[15] = blue;
  const q = planReturn(mine, source.origin!, source.pixels, paint([2])); assert.deepEqual([returnUnlinks(mine, q), returnUnlinks(mine, q, true)], [[], [second]]); assert.equal(applyReturn(mine, q), 0);
});

test('Return: a layer that can no longer take the draft is refused with the reason', () => {
  const { doc, source, edit } = fixture(), after = edit(1, [0, 0]), go = (change: (d: PixelDocument) => void) => { const d = copy(doc); change(d); return () => planReturn(d, source.origin!, source.pixels, after); };
  assert.throws(go(d => { d.assets[0].layers[0].locked = true; }), /khóa/);
  assert.throws(go(d => { d.assets = []; }), /không còn/);
  assert.throws(go(d => { d.assets[0].layers = []; }), /Layer/);
  assert.throws(go(d => { d.assets[0].w = 5; }), /đổi cỡ/);
  assert.throws(go(d => { d.assets[0].frames = []; }), /Khung 1/);
  assert.throws(go(d => { d.id = 'khac'; }), /dự án khác/);
});

test('Source: stable ID, pixels only, and a prompt without joints that separates reference colours', () => {
  const { doc, a, layer, source } = fixture(), top = { ...structuredClone(layer), id: 'top', name: 'Trên', cels: { [a.frames[0].id]: 'c2' } };
  assert.equal(layerSource(doc, a.id, layer.id, 'http://127.0.0.1:2').id, source.id, 'the Studio port does not change the ID');
  assert.throws(() => replay(source, draftFor(source, [{ frame: 1, op: 'time', ms: 200 }])), /chỉ sửa được pixel/);
  assert.throws(() => replay(source, draftFor(source, [{ frame: 1, op: 'joint', name: 'handN', x: 1, y: 1 }])), /Khớp/);
  a.layers.push(top); a.cels.c2 = { id: 'c2', data: new Uint32Array(16).fill(0x123456ff) };
  const s = layerSource(doc, a.id, layer.id, 'x');
  const text = buildPrompt(s, { version: 1, id: 's', projectId: 'p', clipId: s.id, draft: draftFor(s, []), revision: 0, stateHash: '', scope: { frames: [1], regions: {}, protect: {} }, structure: 'sync' },
    { via: 'direct', id: 't', agent: 'claude', fallback: [], candidateId: 'c', attempts: [], state: 'running' }, { id: 'j', projectId: 'p', snapshotId: 's', mode: 'single', receive: 'review', instruction: 'i', steps: [], state: 'running', createdAt: '' }, [], []);
  assert.doesNotMatch(text, /joints:|joint:|lockFeet/); assert.match(text, new RegExp(`not allowed in paint: \\S=${0x123456ff}`)); assert.match(text, /Reference: all layers/);
});

test('Source store: latest handovers are kept, each Studio project apart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sources-'));
  try {
    const { source } = fixture(), id = bridgeProjectOf('A'); assert.notEqual(id, bridgeProjectOf('B')); assert.match(id, /^studio-[a-f0-9]{24}$/);
    for (let i = 0; i < MAX_PROJECT_SOURCES + 5; i++) writeProjectSource(dir, id, { ...source, id: `a/${i}` });
    writeProjectSource(dir, id, { ...source, id: 'a/10' });
    const ids = Object.keys(readProjectSources(dir, id)!); assert.equal(ids.length, MAX_PROJECT_SOURCES); assert.equal(ids.at(-1), 'a/10'); assert.ok(!ids.includes('a/0'));
    assert.equal(readProjectSources(dir, bridgeProjectOf('B')), undefined);
    // Studio may prune a source between the bridge reading the list and the picture.
    const open = readProjectSources(dir, id)!; rmSync(join(dir, 'project-sources', id), { recursive: true }); assert.equal(open['a/9'], undefined);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
