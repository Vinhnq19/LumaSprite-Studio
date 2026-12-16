import test from 'node:test';
import assert from 'node:assert/strict';
import { draftFor, replay, type Source } from '../src/workbench/animation-edit.ts';
import { undoTransaction } from '../src/workbench/agent-edit/merge.ts';
import type { TrackedEdit } from '../src/workbench/agent-edit/contract.ts';
import {
  MAX_UNSENT_BYTES,
  buildHeldEdits,
  mergeHeld,
  savedUids,
  parseUnsentBundle,
  planHeld,
  serializeUnsentBundle,
  type HeldGroup,
} from '../studio/animation/held.ts';

const C1 = 0x112233ff;
const C2 = 0x445566ff;
const C3 = 0x778899ff;
const C4 = 0xaabbccff;

function makeSource(): Source {
  const w = 8, h = 8;
  const makeFrame = () => {
    const px = Array.from({ length: w * h }, () => 0);
    // Connected horizontal body at (3,3) and (4,3) so moving [4,3,4,3] right by 3 px stretches the gap (5,3) and (6,3).
    px[3 * w + 3] = C1;
    px[3 * w + 4] = C1;
    px[2 * w + 4] = C1;
    return px;
  };
  const joints = () => ({
    hip: [4, 4] as [number, number],
    handN: [4, 3] as [number, number],
    footN: [4, 7] as [number, number],
  });
  return {
    id: 'Synth/Run',
    hash: 'hash-run',
    palette: [C1, C2, C3, C4],
    pixels: [makeFrame(), makeFrame()],
    motion: {
      version: 1,
      name: 'Run',
      source: 'test',
      pivot: [4, 7],
      canvas: [w, h],
      duration: 200,
      count: 2,
      lockFeet: true,
      frames: [
        { index: 0, ms: 100, dy: 0, contacts: ['N'], joints: joints() },
        { index: 1, ms: 100, dy: 0, contacts: ['N'], joints: joints() },
      ],
    },
  };
}

test('defect 1: moving a connected 1x1 region 3 px while another window paints the gap detects the gap clash', () => {
  const src = makeSource();
  const move: TrackedEdit = { frame: 1, op: 'joint', name: 'handN', x: 7, y: 3, region: [4, 3, 4, 3], uid: 'u-gap' };
  const theirs: TrackedEdit[] = [{ frame: 1, op: 'paint', color: C2, points: [[5, 3]], uid: 'u-other' }];
  const plan = planHeld(src, [{ baseEdits: [], strokes: [move] }], theirs);

  assert.equal(plan.clashPixels.length, 1);
  assert.equal(plan.clashPixels[0].frame, 1);
  assert.equal(plan.clashPixels[0].index, 3 * 8 + 5);
  assert.deepEqual(plan.frames, [1]);

  // Only non-clashing keeps the other window's gap pixel C2 while moving the rest
  const applied = buildHeldEdits(src, [{ baseEdits: [], strokes: [move] }], theirs, plan, 'nonclash', 'tx-1');
  const after = replay(src, draftFor(src, [...theirs, ...applied]));
  assert.equal(after.pixels[0][3 * 8 + 5], C2);
  assert.equal(after.pixels[0][3 * 8 + 6], C1);
  assert.equal(after.pixels[0][3 * 8 + 7], C1);
  assert.deepEqual(after.motion.frames[0].joints.handN, [7, 3]);
});

test('defect 2: legacy region move without baseEdits flags destination pixel painted by another window', () => {
  const src = makeSource();
  const move: TrackedEdit = { frame: 1, op: 'joint', name: 'handN', x: 5, y: 3, region: [4, 3, 4, 3], uid: 'u-old' };
  const theirs: TrackedEdit[] = [{ frame: 1, op: 'paint', color: C3, points: [[5, 3]], uid: 'u-dest' }];
  const plan = planHeld(src, [{ strokes: [move] }], theirs);

  assert.equal(plan.hasUnknownBase, true);
  assert.ok(plan.clashPixels.some(p => p.frame === 1 && p.index === 3 * 8 + 5));
});

test('defect 5: held paint followed by region move over that paint does not clash with itself', () => {
  const src = makeSource();
  const paint: TrackedEdit = { frame: 1, op: 'paint', color: C2, points: [[4, 3]], uid: 'u-p' };
  const move: TrackedEdit = { frame: 1, op: 'joint', name: 'handN', x: 5, y: 3, region: [4, 3, 4, 3], uid: 'u-m' };
  const plan = planHeld(src, [{ baseEdits: [], strokes: [paint, move] }], []);

  assert.equal(plan.clashCount, 0);
  const applied = buildHeldEdits(src, [{ baseEdits: [], strokes: [paint, move] }], [], plan, 'auto', 'tx-5');
  const after = replay(src, draftFor(src, applied));
  assert.equal(after.pixels[0][3 * 8 + 5], C2);
  assert.deepEqual(after.motion.frames[0].joints.handN, [5, 3]);
});

test('defect 6: importing a legacy paint entry with base.pixels [] does not crash on plan or apply', () => {
  const src = makeSource();
  const legacyFile = JSON.stringify({
    version: 1,
    project: 'default',
    clip: 'Synth/Run',
    hash: 'hash-run',
    strokes: [{ edit: { frame: 1, op: 'paint', color: C4, points: [[1, 1]], uid: 'u-leg' }, base: { pixels: [] } }],
  });
  const groups = parseUnsentBundle(legacyFile, 'default', src, []);
  const plan = planHeld(src, groups, []);
  assert.equal(plan.hasUnknownBase, true);
  assert.equal(plan.clashPixels.length, 1);
  const edits = buildHeldEdits(src, groups, [], plan, 'force', 'tx-6');
  const after = replay(src, draftFor(src, edits));
  assert.equal(after.pixels[0][1 * 8 + 1], C4);
});

test('defect 7: file whose strokes have no uid is refused', () => {
  const src = makeSource();
  const noUid = JSON.stringify({
    version: 1,
    project: 'default',
    clip: 'Synth/Run',
    hash: 'hash-run',
    strokes: [{ frame: 1, op: 'paint', color: C2, points: [[0, 0]] }],
  });
  assert.throws(() => parseUnsentBundle(noUid, 'default', src, []), /uid/i);
});

test('defect 8: download and load share one 20 MB limit and both refuse files over the limit', () => {
  assert.equal(MAX_UNSENT_BYTES, 20 * 1024 * 1024);
  const src = makeSource();
  const group: HeldGroup = {
    baseEdits: [],
    strokes: [{ frame: 1, op: 'paint', color: C2, points: [[0, 0]], uid: 'u-size' }],
  };
  const json = serializeUnsentBundle('default', src, [group]);
  assert.throws(() => serializeUnsentBundle('default', src, [group], 10), /20 MB/);
  assert.throws(() => parseUnsentBundle(json, 'default', src, [], 10), /20 MB/);
});

test('defect 9: batch of three mixed edits (paint + joint + time) applies cleanly and one undo restores exact draft', () => {
  const src = makeSource();
  const theirs: TrackedEdit[] = [{ frame: 1, op: 'paint', color: C3, points: [[0, 0]], uid: 'u-t' }];
  const held: TrackedEdit[] = [
    { frame: 1, op: 'paint', color: C2, points: [[0, 0], [1, 0]], uid: 'u-1' },
    { frame: 1, op: 'joint', name: 'handN', x: 5, y: 3, uid: 'u-2' },
    { frame: 2, op: 'time', ms: 150, uid: 'u-3' },
  ];
  const groups: HeldGroup[] = [{ baseEdits: [], strokes: held }];
  const plan = planHeld(src, groups, theirs);
  assert.equal(plan.clashPixels.length, 1);
  assert.equal(plan.cleanPixels.length, 1);
  assert.equal(plan.cleanJoints.length, 1);
  assert.equal(plan.cleanTimes.length, 1);

  const edits = buildHeldEdits(src, groups, theirs, plan, 'nonclash', 'tx-mixed');
  const combined = [...theirs, ...edits];
  const after = replay(src, draftFor(src, combined));
  assert.equal(after.pixels[0][0], C3);
  assert.equal(after.pixels[0][1], C2);
  assert.deepEqual(after.motion.frames[0].joints.handN, [5, 3]);
  assert.equal(after.motion.frames[1].ms, 150);

  const undone = undoTransaction(combined);
  assert.deepEqual(undone.edits, theirs);
});

const paint = (uid: string, color: number, ...points: [number, number][]): TrackedEdit => ({ frame: 1, op: 'paint', color, points, uid });

test('a legacy erase is still asked about when it sits next to a move that no longer fits', () => {
  const src = makeSource();
  // The other window moved the joint out of the region, so replaying on the current draft fails and the source is used instead.
  const erase = paint('u-erase', 0, [0, 0]);
  const move: TrackedEdit = { frame: 1, op: 'joint', name: 'handN', x: 7, y: 3, region: [4, 3, 4, 3], uid: 'u-move' };
  const theirs: TrackedEdit[] = [paint('t1', C2, [0, 0]), { frame: 1, op: 'joint', name: 'handN', x: 0, y: 1, uid: 't2' }];
  const strokes = [erase, move];
  assert.throws(() => replay(src, draftFor(src, [...theirs, ...strokes])), 'the case needs a move that fails on the current draft');
  const plan = planHeld(src, [{ strokes }], theirs);
  assert.ok(plan.clashPixels.some(p => p.frame === 1 && p.index === 0 && p.color === 0), 'the erase must not vanish');
});

test('an overlapping backup keeps the drawing order, so an erased stroke does not come back', () => {
  const src = makeSource(), a = paint('A', C2, [0, 0]), b = paint('B', 0, [0, 0]);
  const merged = mergeHeld([{ baseEdits: [], strokes: [a] }], [], [{ baseEdits: [], strokes: [a, b] }], new Set());
  assert.deepEqual([merged.added, merged.skipped], [1, 1]);
  assert.deepEqual(merged.groups.flatMap(g => g.strokes.map(e => e.uid)), ['A', 'B']);
  const plan = planHeld(src, merged.groups, []), edits = buildHeldEdits(src, merged.groups, [], plan, 'auto', 'tx');
  assert.equal(replay(src, draftFor(src, edits)).pixels[0][0], 0);
});

test('strokes saved together are remembered one by one, so their file is not applied twice', () => {
  const src = makeSource(), strokes = [paint('A', C2, [0, 0]), paint('B', C3, [1, 0])], groups: HeldGroup[] = [{ baseEdits: [], strokes }];
  const theirs = [paint('other', C4, [0, 0])];
  for (const mode of ['force', 'nonclash'] as const) {
    const saved = [...theirs, ...buildHeldEdits(src, groups, theirs, planHeld(src, groups, theirs), mode, 'tx')];
    assert.deepEqual(mergeHeld([], [], groups, savedUids(saved)), { groups: [], added: 0, skipped: 2 }, mode);
    assert.equal(mergeHeld([], [], groups, savedUids(undoTransaction(saved).edits)).added, 2, mode + ': after undo the file works again');
  }
});

test('a stroke drawn on a full draft can be downloaded, loaded and asked about', () => {
  const src = makeSource(), base = Array.from({ length: 2000 }, (_, i) => paint('b' + i, i % 2 ? C2 : C3, [7, 7]));
  const groups: HeldGroup[] = [{ baseEdits: base, strokes: [paint('A', C4, [0, 0])] }];
  const loaded = parseUnsentBundle(serializeUnsentBundle('proj', src, groups), 'proj', src, []);
  assert.equal(loaded[0].strokes[0].uid, 'A');
  assert.equal(planHeld(src, groups, []).clashCount, 1, 'without a usable base the owner is asked');
});

test('loading a stroke that is already held leaves it in its place', () => {
  const src = makeSource(), red = paint('A', C2, [0, 0]), blue = paint('B', C3, [0, 0]);
  const held: HeldGroup[] = [{ baseEdits: [], strokes: [red] }, { baseEdits: [], strokes: [blue] }];
  const merged = mergeHeld(held, [], [{ baseEdits: [], strokes: [red] }], new Set());
  assert.deepEqual(merged, { groups: held, added: 0, skipped: 1 });
  assert.equal(planHeld(src, merged.groups, []).cleanPixels[0].color, C3);
});

test('a stroke drawn and then erased while cut off stays erased', () => {
  const src = makeSource();
  const groups: HeldGroup[] = [{ baseEdits: [], strokes: [paint('A', C2, [0, 0], [1, 0])] }, { baseEdits: [], strokes: [paint('B', 0, [0, 0])] }];
  const plan = planHeld(src, groups, []), edits = buildHeldEdits(src, groups, [], plan, 'auto', 'tx');
  const after = replay(src, draftFor(src, edits)).pixels[0];
  assert.deepEqual([after[0], after[1]], [0, C2]);
  // The other window happens to paint the same colour as the first stroke. The later erase is still the owner's last word.
  const same = [paint('t', C2, [0, 0])], asked = planHeld(src, groups, same);
  assert.deepEqual(asked.clashPixels, [{ frame: 1, index: 0, color: 0 }]);
  const old: HeldGroup[] = [{ strokes: [paint('A', C2, [0, 0])] }, groups[1]], plan2 = planHeld(src, old, []);
  assert.ok(![...plan2.clashPixels, ...plan2.cleanPixels].some(p => p.index === 0 && p.color === C2), 'also after a stroke kept by an older version');
  assert.deepEqual(planHeld(src, old, same).clashPixels, [{ frame: 1, index: 0, color: 0 }], 'also where the older stroke matches the draft');
  const oldErase: HeldGroup[] = [{ baseEdits: [], strokes: [paint('A', C2, [0, 0])] }, { strokes: [paint('B', 0, [0, 0])] }], plan3 = planHeld(src, oldErase, []);
  assert.equal(plan3.clashPixels.length + plan3.cleanPixels.length, 0, 'an erase kept by an older version ends the earlier paint');
  const time = (uid: string, ms: number): TrackedEdit => ({ frame: 1, op: 'time', ms, uid });
  const back: HeldGroup[] = [{ baseEdits: [], strokes: [time('C', 160)] }, { baseEdits: [], strokes: [time('D', 100)] }];
  assert.equal(planHeld(src, back, []).cleanTimes.length, 0, 'the last choice wins for timing too');
});
