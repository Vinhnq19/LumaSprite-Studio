import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerTileset } from '../src/studio/map-commands.ts';
import { applyReturn, planReturn, returnNewBytes, returnTimes, returnUnlinks } from '../src/studio/agent-return.ts';
import { celFor, duplicateFrame, newDocument, type PixelDocument } from '../src/studio/pixel/model.ts';
import { bridgeProjectOf, layerSource } from '../src/node/studio/agent-source.ts';
import { MAX_PROJECT_SOURCES, readProjectSources, writeProjectSource } from '../src/node/bridge/project-sources.ts';
import { buildPrompt } from '../src/node/bridge/prompt.ts';
import { checkLine } from '../src/workbench/agent-edit/merge.ts';
import { draftFor, isLayerProject, replay } from '../src/workbench/animation-edit.ts';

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
  assert.throws(() => replay(source, draftFor(source, [{ frame: 1, op: 'time', ms: 205 }])), /bước 10/);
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

test('Source: pixels left out of the selection cannot be painted, whole tiles on a tileset', () => {
  const { doc, a, layer } = fixture(), make = (selected: number[]) => layerSource(doc, a.id, layer.id, 'x', { x: 0, y: 0, w: 4, h: 1 }, selected);
  const s = make([0, 3]); assert.deepEqual(s.origin!.outside, [1, 2]); assert.notEqual(s.id, make([0, 1, 2, 3]).id);
  const paint = (x: number) => replay(s, draftFor(s, [{ frame: 1, op: 'paint', color: s.palette[0], points: [[x, 0]] }]));
  paint(3); assert.throws(() => paint(1), /ngoài vùng đã chọn/);
  const big = newDocument('Tile', 128, 96, red), t = big.assets[0]; big.studio = { version: 1 };
  registerTileset(big, t.id, t.frames[0].id, 16, 'Đất', 'ground');
  const tiles = layerSource(big, t.id, t.layers[0].id, 'x', { x: 3, y: 2, w: 40, h: 4 }, [2 * 128 + 3, 5 * 128 + 42]);
  assert.deepEqual(tiles.origin!.crop, { x: 0, y: 0, w: 48, h: 16 });
  assert.equal(tiles.origin!.outside!.length, 256); assert.ok(tiles.origin!.outside!.every(i => i % 48 >= 16 && i % 48 < 32));
});

test('Source: resizing the asset makes a new handover, and large new pictures are counted for undo', () => {
  const { doc, a, layer, source } = fixture(), crop = { x: 0, y: 0, w: 2, h: 2 }, one = layerSource(doc, a.id, layer.id, 'x', crop);
  const wide = copy(doc); wide.assets[0].w = 8; wide.assets[0].h = 2; assert.notEqual(layerSource(wide, a.id, layer.id, 'x', crop).id, one.id);
  const empty = copy(doc); empty.assets[0].cels = {}; empty.assets[0].layers[0].cels = {};
  const after = source.pixels.map(f => f.slice()); after[0][0] = blue;
  assert.equal(returnNewBytes(empty, planReturn(empty, source.origin!, source.pixels.map(f => f.map(() => 0)), source.pixels.map(f => f.map((_, i) => i ? 0 : blue)))), 64);
  assert.equal(returnNewBytes(doc, planReturn(doc, source.origin!, source.pixels, after)), 0);
  assert.ok(isLayerProject(bridgeProjectOf('A'))); assert.ok(!isLayerProject('studio-team'));
});

test('Return: a full-size draft is planned quickly, and the picture that frames stop sharing is counted too', () => {
  const doc = newDocument('Lớn', 128, 128, red), a = doc.assets[0], layer = a.layers[0];
  for (let i = 1; i < 32; i++) duplicateFrame(a, a.frames[0].id, 'linked');
  const source = layerSource(doc, a.id, layer.id, 'x'), after = source.pixels.map((f, n) => f.map((_, i) => n === 0 && i === 0 ? red : blue));
  const start = performance.now(), plan = planReturn(doc, source.origin!, source.pixels, after);
  assert.equal(returnUnlinks(doc, plan).length, 32);
  assert.equal(returnNewBytes(doc, plan), 33 * 128 * 128 * 4);
  assert.equal(applyReturn(doc, plan), 32 * 128 * 128 - 1);
  assert.ok(performance.now() - start < 5000, `${Math.round(performance.now() - start)} ms`);
});

/** Four directions of a top-down character: `each` frames per tag, every frame its own picture. */
function tagged(side: number, each: number, names = ['idle-S', 'walk-S', 'walk-E', 'walk-N']) {
  const doc = newDocument('Kiếm sĩ', side, side, red), a = doc.assets[0], layer = a.layers[0];
  while (a.frames.length < each * names.length) duplicateFrame(a, a.frames.at(-1)!.id, 'copy');
  a.frames.forEach((f, i) => { f.duration = 100 + i * 10; const cel = celFor(a, layer.id, f.id, true)!; cel.data = new Uint32Array(side * side).fill(red); cel.data[0] = i % 2 ? blue : 0; });
  a.tags = names.map((name, i) => ({ id: name, name, from: a.frames[i * each].id, to: a.frames[(i + 1) * each - 1].id, direction: 'forward' as const, loop: true }));
  return { doc, a, layer, give: (tagId?: string) => layerSource(doc, a.id, layer.id, 'x', undefined, undefined, tagId) };
}

test('Source by tag: only its frames, with their timing, name and hash', () => {
  const { a, give } = tagged(4, 3), s = give('walk-E'), own = a.frames.slice(6, 9);
  assert.deepEqual(s.origin!.frames, own.map(f => f.id)); assert.equal(s.origin!.tag, 'walk-E');
  assert.deepEqual([s.pixels.length, s.context!.length, s.motion.count], [3, 3, 3]);
  assert.deepEqual(s.motion.frames.map(f => [f.index, f.ms]), own.map((f, i) => [i, f.duration])); assert.equal(s.motion.duration, 160 + 170 + 180);
  assert.match(s.id, /^[^/]+\/walk-E · /); assert.equal(s.id.split('/').length, 2);
  assert.equal(give('walk-E').id, s.id); assert.equal(give().origin!.frames.length, 12); assert.equal(give().origin!.tag, undefined);
  // The same pictures in other frames are another handover.
  own.forEach((f, i) => { f.duration = 100; a.frames[i].duration = 100; }); a.tags[0].name = 'walk-E';
  a.frames.slice(0, 3).forEach((f, i) => { celFor(a, a.layers[0].id, f.id)!.data = celFor(a, a.layers[0].id, own[i].id)!.data!.slice(); });
  assert.deepEqual(give('idle-S').pixels, give('walk-E').pixels); assert.notEqual(give('idle-S').hash, give('walk-E').hash);
  assert.throws(() => give('mất'), /tag/);
});

test('Source by tag: play order and looping follow the tag, no frame twice', () => {
  const { a, give } = tagged(4, 3), ids = a.frames.slice(0, 3).map(f => f.id), t = a.tags[0];
  t.direction = 'reverse'; t.loop = false; assert.deepEqual(give(t.id).origin!.frames, [...ids].reverse()); assert.notEqual(give(t.id).motion.end, 'loop');
  t.direction = 'ping-pong'; t.loop = true; assert.deepEqual(give(t.id).origin!.frames, ids); assert.equal(give(t.id).motion.end, 'loop'); assert.equal(give(t.id).origin!.pingPong, true); assert.equal(give('walk-E').origin!.pingPong, undefined);
});

test('Source by tag: limits count the frames handed over, not the whole asset', () => {
  const big = tagged(96, 24);
  assert.throws(() => big.give(), /64 khung.*Tag phát/); assert.equal(big.give('walk-E').pixels.length, 24);
  const long = tagged(4, 65, ['idle-S']); assert.throws(() => long.give('idle-S'), /64 khung/);
  const wide = tagged(128, 33, ['idle-S']); assert.throws(() => wide.give('idle-S'), /quá lớn/);
});

test('Return: a draft of one tag changes only its frames, also when they share a picture with another tag', () => {
  const { doc, a, layer, give } = tagged(4, 3), walk = a.frames.slice(6, 9), cels = a.layers[0].cels;
  cels[a.frames[0].id] = cels[walk[1].id]; // idle-S 1 shows the same picture as walk-E 2
  const s = give('walk-E'), before = copy(doc), after = replay(s, draftFor(s, [1, 2, 3].map(frame => ({ frame, op: 'paint' as const, color: blue, points: [[3, 3]] as [number, number][] })))).pixels;
  const plan = planReturn(doc, s.origin!, s.pixels, after);
  assert.deepEqual(plan.changes.map(c => c.frameId), walk.map(f => f.id));
  assert.equal(applyReturn(doc, plan), 3);
  const at = (d: PixelDocument, f: string) => Array.from(celFor(d.assets[0], layer.id, f)!.data!);
  for (const f of a.frames) if (walk.includes(f)) assert.equal(at(doc, f.id)[15], blue); else assert.deepEqual(at(doc, f.id), at(before, f.id));
});

test('Return: the owner may change durations, and one changed in Studio meanwhile is kept unless the draft is chosen', () => {
  const { doc, a, give } = tagged(4, 3), s = give('walk-E'), walk = a.frames.slice(6, 9), was = a.frames.map(f => f.duration);
  const draft = replay(s, draftFor(s, [{ frame: 1, op: 'time', ms: 200 }, { frame: 2, op: 'time', ms: 300 }])), of = (x: typeof s) => x.motion.frames.map(f => f.ms);
  const plan = (d: PixelDocument) => planReturn(d, s.origin!, s.pixels, draft.pixels, { before: of(s), after: of(draft) }), ms = (d: PixelDocument) => d.assets[0].frames.map(f => f.duration);
  const plain = copy(doc), p = plan(plain); assert.deepEqual([p.changes.length, p.times.length], [0, 2]); assert.equal(applyReturn(plain, p), 0);
  assert.deepEqual(ms(plain), was.map((v, i) => i === 6 ? 200 : i === 7 ? 300 : v)); assert.deepEqual(plan(plain).times, []);
  const mine = copy(doc); mine.assets[0].frames[7].duration = 90; const q = plan(mine), taken = copy(mine);
  assert.deepEqual(q.times.map(t => [t.frameId, t.now, t.after, t.conflict]), [[walk[0].id, 160, 200, false], [walk[1].id, 90, 300, true]]);
  assert.deepEqual([returnTimes(q).length, returnTimes(q, true).length], [1, 2]);
  applyReturn(mine, q); applyReturn(taken, q, true); assert.deepEqual([ms(mine)[7], ms(taken)[7]], [90, 300]);
  const cut = copy(doc); cut.assets[0].frames.splice(6, 1); assert.throws(() => plan(cut), /Khung 1/);
});

test('Agents still cannot change the durations of a layer', () => {
  const { give } = tagged(4, 3), s = give('walk-E');
  const snapshot = { version: 1 as const, id: 's', projectId: 'p', clipId: s.id, draft: draftFor(s, []), revision: 0, stateHash: '', scope: { frames: [1], regions: {}, protect: {} }, structure: 'sync' as const };
  checkLine(s, snapshot, [], [{ frame: 1, op: 'paint', color: blue, points: [[1, 1]] }]);
  assert.throws(() => checkLine(s, snapshot, [], [{ frame: 1, op: 'time', ms: 200 }]), /không cho phép đổi thời lượng/);
});
