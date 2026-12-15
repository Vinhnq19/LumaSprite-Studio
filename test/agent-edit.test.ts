import test from 'node:test';
import assert from 'node:assert/strict';
import { draftFor, replay, type Edit, type Source } from '../src/workbench/animation-edit.ts';
import type { Candidate, FreeFrame, Scope, Snapshot, TrackedEdit } from '../src/workbench/agent-edit/contract.ts';
import {
  applyPlan, checkLine, compose, draftKeyOf, ownerTouched, planMerge, proposalOf, touchedBy, undoTransaction,
} from '../src/workbench/agent-edit/merge.ts';
import { alignByPhase, freeState, takeRegion } from '../src/workbench/agent-edit/variants.ts';

const C1 = 0x112233ff;
const C2 = 0x445566ff;
const C3 = 0x778899ff;
const C4 = 0xaabbccff;

function makeSource(count = 5): Source {
  const w = 6;
  const h = 6;
  const pixels = Array.from({ length: count }, () => {
    const row = Array.from({ length: w * h }, () => 0);
    // Anchor pixel at (1, 2) and part pixels at (2, 2), (2, 3) for joint/shift tests.
    row[2 * w + 1] = C1;
    row[2 * w + 2] = C2;
    row[3 * w + 2] = C2;
    row[4 * w + 4] = C3;
    return row;
  });
  return {
    id: 'Synth/Test',
    hash: 'h1',
    palette: [C1, C2, C3, C4],
    pixels,
    motion: {
      version: 1,
      name: 'Test',
      source: 'synth',
      pivot: [3, 5],
      canvas: [w, h],
      duration: count * 100,
      count,
      lockFeet: true,
      frames: Array.from({ length: count }, (_, index) => ({
        index,
        ms: 100,
        dy: 0,
        contacts: ['N'],
        joints: { handN: [2, 2], footN: [3, 5] },
      })),
    },
  };
}

function makeSnapshot(
  source: Source,
  edits: Edit[] = [],
  overrides: Partial<Pick<Snapshot, 'scope' | 'structure' | 'revision'>> = {},
): Snapshot {
  const scope: Scope = overrides.scope ?? {
    frames: Array.from({ length: source.motion.count }, (_, i) => i + 1),
    regions: {},
    protect: {},
  };
  return {
    version: 1,
    id: 'snap-1',
    projectId: 'proj-1',
    clipId: source.id,
    draft: draftFor(source, edits),
    revision: overrides.revision ?? 1,
    stateHash: 'state-1',
    scope,
    structure: overrides.structure ?? 'sync',
  };
}

function makeCandidate(
  id: string,
  batches: Candidate['batches'],
  snapshotId = 'snap-1',
): Candidate {
  return { id, jobId: 'job-1', snapshotId, batches, state: 'complete' };
}

const idx = (x: number, y: number, w = 6) => y * w + x;

test('erased pixel preserved, repaint same color preserved, and same result not written twice', () => {
  const src = makeSource();
  const snap = makeSnapshot(src);
  // Owner erases (4,4) on frame 1 and repaints (1,2) with its exact existing color C1.
  const ownerEdits: TrackedEdit[] = [
    { frame: 1, op: 'paint', color: 0, points: [[4, 4]] },
    { frame: 1, op: 'paint', color: C1, points: [[1, 2]] },
  ];

  // Verify ownerTouched records both erase and same-color repaint.
  const ot = ownerTouched(src, snap.draft.edits, ownerEdits);
  assert.equal(ot.get(1)?.pixels.has(idx(4, 4)), true);
  assert.equal(ot.get(1)?.pixels.has(idx(1, 2)), true);

  // Proposal writes (4,4)=C4 (conflict with erase), (1,2)=C2 (conflict with same-color repaint),
  // (0,0)=C4 (clean), and (2,2)=C2 (already C2 in owner -> same).
  const cand = makeCandidate('c1', [{
    attemptId: 'a1',
    seq: 1,
    by: 'claude',
    edits: [{
      frame: 1,
      op: 'paint',
      color: C4,
      points: [[4, 4], [0, 0]],
    }, {
      frame: 1,
      op: 'paint',
      color: C2,
      points: [[1, 2], [2, 2]],
    }],
  }]);

  const prop = proposalOf(src, snap, cand);
  const plan = planMerge(src, snap, prop, ownerEdits, 2);
  const byIdx = new Map(plan.pixels.map(p => [p.index, p]));

  assert.equal(byIdx.get(idx(4, 4))?.verdict, 'conflict');
  assert.equal(byIdx.get(idx(1, 2))?.verdict, 'conflict');
  assert.equal(byIdx.get(idx(0, 0))?.verdict, 'clean');
  assert.equal(byIdx.get(idx(2, 2))?.verdict, 'same');

  const merged = applyPlan(src, ownerEdits, plan, { take: 'clean' }, 'tx-1');
  const newEdits = merged.slice(ownerEdits.length);
  // Only (0,0)=C4 should be emitted; (4,4) erased stays 0, (1,2) stays C1, (2,2) not written twice.
  assert.equal(newEdits.length, 1);
  assert.deepEqual(newEdits[0], {
    frame: 1,
    op: 'paint',
    color: C4,
    points: [[0, 0]],
    tx: 'tx-1',
    by: 'claude',
  });
  const finalState = replay(src, draftFor(src, merged));
  assert.equal(finalState.pixels[0][idx(4, 4)], 0);
  assert.equal(finalState.pixels[0][idx(1, 2)], C1);
  assert.equal(finalState.pixels[0][idx(0, 0)], C4);
});

test('owner undo after snapshot counts as touched', () => {
  const src = makeSource();
  const snapEdit: Edit = { frame: 1, op: 'paint', color: C4, points: [[0, 1]] };
  const snap = makeSnapshot(src, [snapEdit]);
  // Owner undid snapEdit after snapshot handover.
  const currentEdits: TrackedEdit[] = [];

  const ot = ownerTouched(src, snap.draft.edits, currentEdits);
  assert.equal(ot.get(1)?.pixels.has(idx(0, 1)), true);

  const cand = makeCandidate('c1', [{
    attemptId: 'a1',
    seq: 1,
    by: 'codex',
    edits: [{ frame: 1, op: 'paint', color: C3, points: [[0, 1]] }],
  }]);
  const prop = proposalOf(src, snap, cand);
  const plan = planMerge(src, snap, prop, currentEdits, 2);
  assert.equal(plan.pixels[0].verdict, 'conflict');
  assert.equal(plan.pixels[0].base, C4);
  assert.equal(plan.pixels[0].owner, 0);
  assert.equal(plan.pixels[0].proposal, C3);
});

test('protected pixel handling across checkLine, proposalOf, planMerge, and applyPlan', () => {
  const src = makeSource();
  const protectedIdx = idx(0, 0);
  const unprotectedSnap = makeSnapshot(src, [], {
    scope: { frames: [1], regions: {}, protect: {} },
  });
  const snap = makeSnapshot(src, [], {
    scope: {
      frames: [1],
      regions: {},
      protect: { 1: [protectedIdx] },
    },
  });

  // checkLine and proposalOf both reject writing to a protected pixel.
  assert.throws(
    () => checkLine(src, snap, [], [{ frame: 1, op: 'paint', color: C4, points: [[0, 0]] }]),
    /bảo vệ/,
  );
  const cand = makeCandidate('c1', [
    { attemptId: 'a1', seq: 1, by: 'antigravity', edits: [{ frame: 1, op: 'paint', color: C4, points: [[0, 0], [0, 1]] }] },
    { attemptId: 'a1', seq: 2, by: 'antigravity', edits: [{ frame: 1, op: 'paint', color: C3, points: [[5, 5]] }] },
  ]);
  assert.throws(() => proposalOf(src, snap, cand), /bảo vệ/);

  // Build proposal before protection was added (or from an older scope), then plan against protected snapshot.
  const prop = proposalOf(src, unprotectedSnap, cand);
  const plan = planMerge(src, snap, prop, [], 1);
  const pProt = plan.pixels.find(p => p.index === protectedIdx);
  const pSameGroup = plan.pixels.find(p => p.index === idx(0, 1));
  const pClean = plan.pixels.find(p => p.index === idx(5, 5));
  assert.equal(pProt?.verdict, 'protected');
  assert.equal(pSameGroup?.verdict, 'clean');
  assert.equal(pClean?.verdict, 'clean');
  assert.deepEqual(plan.heldGroups, [pProt!.group]);

  assert.throws(
    () => applyPlan(src, [], plan, { take: 'clean', useProposal: [`1:${protectedIdx}`] }, 'tx-p'),
    /bảo vệ/,
  );

  // Auto merge skips the whole protected group (both (0,0) and (0,1)), applying only (5,5).
  const autoMerged = applyPlan(src, [], plan, { take: 'auto' }, 'tx-auto-p');
  const autoState = replay(src, draftFor(src, autoMerged));
  assert.equal(autoState.pixels[0][protectedIdx], 0);
  assert.equal(autoState.pixels[0][idx(0, 1)], 0);
  assert.equal(autoState.pixels[0][idx(5, 5)], C3);

  const merged = applyPlan(src, [], plan, { take: 'clean' }, 'tx-p');
  assert.equal(replay(src, draftFor(src, merged)).pixels[0][protectedIdx], 0);
  assert.equal(replay(src, draftFor(src, merged)).pixels[0][idx(0, 1)], C4);
  assert.equal(replay(src, draftFor(src, merged)).pixels[0][idx(5, 5)], C3);
});

test('checkLine validates region shifts, canvas edge, gap pixels, palette, planted foot, sync time, travel time, wrong frame, unknown key', () => {
  const src = makeSource();
  const snap = makeSnapshot(src, [], {
    scope: {
      frames: [1, 2],
      regions: { 1: [[1, 2, 4, 3]], 2: [[0, 0, 5, 5]] },
      protect: {},
    },
    structure: 'sync',
  });

  // Region shift that leaves scope.regions on frame 1 (moves right to x=5, outside x<=4).
  assert.throws(
    () => checkLine(src, snap, [], [{ frame: 1, op: 'joint', name: 'handN', x: 5, y: 2, region: [2, 2, 2, 3] }]),
    /ngoài vùng/,
  );

  // Shift across the canvas edge rejected.
  assert.throws(
    () => checkLine(src, snap, [], [{ frame: 2, op: 'joint', name: 'handN', x: 5, y: 2, region: [2, 2, 3, 3] }]),
    /vượt ô/,
  );

  // Gap pixels touched: (2,2) moves by dx=+2 to (4,2), adjacent to still opaque (1,2) behind move -> fills (3,2) with C2.
  // Even if (3,2) is already C2 in source, gap pixel (3,2) MUST be marked touched by touchedBy!
  const srcWithGap = makeSource();
  srcWithGap.pixels[0][idx(3, 2)] = C2;
  const gapEdit: Edit = { frame: 1, op: 'joint', name: 'handN', x: 4, y: 2, region: [2, 2, 2, 3] };
  const touchedGap = touchedBy(srcWithGap, [gapEdit], 0);
  assert.equal(touchedGap.get(1)?.pixels.has(idx(3, 2)), true);
  assert.equal(touchedGap.get(1)?.pixels.has(idx(4, 2)), true);
  assert.equal(touchedGap.get(1)?.pixels.has(idx(2, 2)), true);

  // Gap pixel hitting protected pixel is rejected by checkLine.
  const gapProtectSnap = makeSnapshot(srcWithGap, [], {
    scope: { frames: [1], regions: { 1: [[1, 2, 5, 3]] }, protect: { 1: [idx(3, 2)] } },
  });
  assert.throws(() => checkLine(srcWithGap, gapProtectSnap, [], [gapEdit]), /bảo vệ/);

  // Off-palette colour rejected.
  assert.throws(
    () => checkLine(src, snap, [], [{ frame: 2, op: 'paint', color: 0xdeadbeff, points: [[0, 0]] }]),
    /bảng màu/,
  );

  // Planted foot lift rejected by checkLine and surfaced by applyPlan.
  assert.throws(
    () => checkLine(src, snap, [], [{ frame: 2, op: 'joint', name: 'footN', x: 3, y: 4 }]),
    /chân trụ/,
  );
  const footPlan = {
    snapshotId: snap.id,
    revision: 1,
    draftKey: draftKeyOf(src, []),
    pixels: [],
    joints: [{
      frame: 2,
      name: 'footN',
      base: [3, 5] as [number, number],
      owner: [3, 5] as [number, number],
      proposal: [3, 4] as [number, number],
      verdict: 'clean' as const,
      by: 'codex',
      group: 0,
    }],
    times: [],
    heldGroups: [],
  };
  assert.throws(() => applyPlan(src, [], footPlan, { take: 'clean' }, 'tx-foot'), /chân trụ/);

  // Time edit rejected in sync mode.
  assert.throws(
    () => checkLine(src, snap, [], [{ frame: 1, op: 'time', ms: 150 }]),
    /đồng bộ/,
  );

  // Time edit rejected on a clip with travel even in free mode.
  const travelSrc: Source = { ...makeSource(), motion: { ...makeSource().motion, travel: [{ dx: 1 }] } };
  const travelFreeSnap = makeSnapshot(travelSrc, [], { structure: 'free' });
  assert.throws(
    () => checkLine(travelSrc, travelFreeSnap, [], [{ frame: 1, op: 'time', ms: 150 }]),
    /di chuyển/,
  );

  // Wrong frame (outside scope.frames).
  assert.throws(
    () => checkLine(src, snap, [], [{ frame: 3, op: 'paint', color: C4, points: [[0, 0]] }]),
    /ngoài phạm vi/,
  );

  // Unknown extra key on an edit rejected (all or nothing).
  const badEdit = { frame: 2, op: 'paint', color: C4, points: [[0, 0]], extra: 1 } as unknown as Edit;
  assert.throws(() => checkLine(src, snap, [], [badEdit]), /trường không hợp lệ/);
});

test('planMerge throws when currentEdits belong to another source id or hash', () => {
  const src = makeSource();
  const snap = makeSnapshot(src);
  const cand = makeCandidate('c1', [{
    attemptId: 'a1',
    seq: 1,
    by: 'claude',
    edits: [{ frame: 1, op: 'paint', color: C4, points: [[0, 0]] }],
  }]);
  const prop = proposalOf(src, snap, cand);

  assert.throws(
    () => planMerge(src, snap, prop, { version: 1, id: 'Other/Clip', hash: src.hash, edits: [] }, 2),
    /Sai phiên bản nguồn/,
  );
  assert.throws(
    () => planMerge(src, snap, prop, { version: 1, id: src.id, hash: 'other-hash', edits: [] }, 2),
    /Sai phiên bản nguồn/,
  );
});

test('auto merge holds a whole dependent group transitively across batches', () => {
  const src = makeSource();
  const snap = makeSnapshot(src);
  // Batch 0 touches P1=(0,0) and P2=(0,1).
  // Batch 1 touches P2=(0,1) and P3=(0,2) -> joined transitively with batch 0.
  // Batch 2 touches P4=(5,5) -> independent group.
  const cand = makeCandidate('c1', [
    { attemptId: 'a1', seq: 1, by: 'claude', edits: [{ frame: 1, op: 'paint', color: C4, points: [[0, 0], [0, 1]] }] },
    { attemptId: 'a1', seq: 2, by: 'claude', edits: [{ frame: 1, op: 'paint', color: C3, points: [[0, 1], [0, 2]] }] },
    { attemptId: 'a1', seq: 3, by: 'claude', edits: [{ frame: 1, op: 'paint', color: C4, points: [[5, 5]] }] },
  ]);
  const prop = proposalOf(src, snap, cand);

  // Owner conflicts on P1=(0,0) only.
  const ownerEdits: TrackedEdit[] = [{ frame: 1, op: 'paint', color: C1, points: [[0, 0]] }];
  const plan = planMerge(src, snap, prop, ownerEdits, 2);

  assert.equal(plan.heldGroups.length, 1);
  const p3 = plan.pixels.find(p => p.index === idx(0, 2));
  const p4 = plan.pixels.find(p => p.index === idx(5, 5));
  assert.equal(p3?.verdict, 'clean');
  assert.equal(p4?.verdict, 'clean');
  assert.equal(plan.heldGroups.includes(p3!.group), true);
  assert.equal(plan.heldGroups.includes(p4!.group), false);

  // Auto merge holds the whole dependent group (P1, P2, P3) and only applies P4.
  const autoMerged = applyPlan(src, ownerEdits, plan, { take: 'auto' }, 'tx-auto');
  const autoState = replay(src, draftFor(src, autoMerged));
  assert.equal(autoState.pixels[0][idx(0, 0)], C1);
  assert.equal(autoState.pixels[0][idx(0, 1)], 0);
  assert.equal(autoState.pixels[0][idx(0, 2)], 0);
  assert.equal(autoState.pixels[0][idx(5, 5)], C4);

  // Clean merge still takes clean items inside the held group (P2, P3) plus P4.
  const cleanMerged = applyPlan(src, ownerEdits, plan, { take: 'clean' }, 'tx-clean');
  const cleanState = replay(src, draftFor(src, cleanMerged));
  assert.equal(cleanState.pixels[0][idx(0, 0)], C1);
  assert.equal(cleanState.pixels[0][idx(0, 1)], C3);
  assert.equal(cleanState.pixels[0][idx(0, 2)], C3);
  assert.equal(cleanState.pixels[0][idx(5, 5)], C4);
});

test('compose A + B (frames 3-4) + C (frame 5) keeps owner stroke & erase intact, order-independent, single undoTransaction', () => {
  const src = makeSource(5);
  const snap = makeSnapshot(src);

  const candA = makeCandidate('A', [{
    attemptId: 'aA',
    seq: 1,
    by: 'claude',
    edits: [
      { frame: 1, op: 'paint', color: C4, points: [[0, 0]] },
      { frame: 3, op: 'joint', name: 'handN', x: 3, y: 2 },
    ],
  }]);
  const candB = makeCandidate('B', [{
    attemptId: 'aB',
    seq: 1,
    by: 'codex',
    edits: [
      { frame: 3, op: 'paint', color: C3, points: [[1, 0], [2, 0], [5, 0]] },
      { frame: 4, op: 'paint', color: C4, points: [[1, 1]] },
    ],
  }]);
  const candC = makeCandidate('C', [{
    attemptId: 'aC',
    seq: 1,
    by: 'antigravity',
    edits: [
      { frame: 5, op: 'paint', color: C2, points: [[0, 5], [4, 4]] },
    ],
  }]);

  const composition = {
    base: 'A',
    pieces: [
      { candidateId: 'B', frames: [3, 4], regions: [[0, 0, 2, 2] as [number, number, number, number]] },
      { candidateId: 'C', frames: [5], regions: [[0, 4, 5, 5] as [number, number, number, number]] },
    ],
  };

  // Result must not depend on candidate order in the array.
  const composed1 = compose(src, snap, [candA, candB, candC], composition);
  const composed2 = compose(src, snap, [candC, candA, candB], composition);
  assert.deepEqual(composed1.pixels, composed2.pixels);
  assert.deepEqual(composed1.motion, composed2.motion);
  assert.deepEqual(composed1.touched, composed2.touched);

  // Piece outside canvas or outside scope is rejected.
  assert.throws(
    () => compose(src, snap, [candA, candB, candC], {
      base: 'A',
      pieces: [{ candidateId: 'B', frames: [3], regions: [[0, 0, 6, 2]] }],
    }),
    /ngoài ô/,
  );
  const restrictedSnap = makeSnapshot(src, [], {
    scope: { frames: [1, 3, 4], regions: { 3: [[0, 0, 2, 2]] }, protect: {} },
  });
  assert.throws(
    () => compose(src, restrictedSnap, [candA, candB, candC], composition),
    /ngoài phạm vi|ngoài vùng/,
  );
  // Piece rectangle 1 pixel outside scope.regions on an allowed frame throws.
  const onePxOutSnap = makeSnapshot(src, [], {
    scope: { frames: [1, 3, 4, 5], regions: { 3: [[0, 0, 1, 2]] }, protect: {} },
  });
  assert.throws(
    () => compose(src, onePxOutSnap, [candA, candB, candC], {
      base: 'A',
      pieces: [{ candidateId: 'B', frames: [3], regions: [[0, 0, 2, 2]] }],
    }),
    /ngoài vùng/,
  );

  // Owner has a stroke on frame 3 at (1,0) and erased (4,4) on frame 5.
  const ownerEdits: TrackedEdit[] = [
    { frame: 3, op: 'paint', color: C1, points: [[1, 0]] },
    { frame: 5, op: 'paint', color: 0, points: [[4, 4]] },
  ];
  const preState = replay(src, draftFor(src, ownerEdits));

  const plan = planMerge(src, snap, composed1, ownerEdits, 2);
  // Verify B contributes a clean pixel (2,0) on frame 3 with exact colour & author,
  // and owner's overlapping pixel (1,0) on frame 3 is reported as 'conflict'.
  const bCleanFrame3 = plan.pixels.find(p => p.frame === 3 && p.index === idx(2, 0));
  const ownerConflictFrame3 = plan.pixels.find(p => p.frame === 3 && p.index === idx(1, 0));
  assert.equal(bCleanFrame3?.verdict, 'clean');
  assert.equal(bCleanFrame3?.proposal, C3);
  assert.equal(bCleanFrame3?.by, 'codex');
  assert.equal(ownerConflictFrame3?.verdict, 'conflict');

  const merged = applyPlan(src, ownerEdits, plan, { take: 'clean' }, 'tx-compose');
  const postState = replay(src, draftFor(src, merged));

  // Owner stroke on frame 3 (1,0)=C1 and erased pixel on frame 5 (4,4)=0 remain intact.
  assert.equal(postState.pixels[2][idx(1, 0)], C1);
  assert.equal(postState.pixels[4][idx(4, 4)], 0);
  // Non-conflicting pixels & base joint applied.
  assert.equal(postState.pixels[0][idx(0, 0)], C4);
  assert.equal(postState.pixels[2][idx(2, 0)], C3);
  assert.equal(postState.pixels[3][idx(1, 1)], C4);
  assert.equal(postState.pixels[4][idx(0, 5)], C2);
  assert.deepEqual(postState.motion.frames[2].joints.handN, [3, 2]);
  // B's pixel outside piece rect (5,0) on frame 3 was NOT copied.
  assert.equal(postState.pixels[2][idx(5, 0)], 0);

  // Single undoTransaction restores exact pre-merge edits and pixels.
  const undone = undoTransaction(merged);
  assert.deepEqual(undone.edits, ownerEdits);
  assert.deepEqual(replay(src, draftFor(src, undone.edits)).pixels, preState.pixels);

  // Untracked trailing edit removes only 1 edit.
  const singleUndone = undoTransaction(ownerEdits);
  assert.equal(singleUndone.edits.length, 1);
  assert.equal(singleUndone.removed.length, 1);
});

test('owner edits while a plan is open -> a new planMerge reflects them', () => {
  const src = makeSource();
  const snap = makeSnapshot(src);
  const cand = makeCandidate('c1', [{
    attemptId: 'a1',
    seq: 1,
    by: 'claude',
    edits: [{ frame: 1, op: 'paint', color: C4, points: [[0, 0], [1, 0]] }],
  }]);
  const prop = proposalOf(src, snap, cand);

  const plan1 = planMerge(src, snap, prop, [], 1);
  assert.equal(plan1.pixels.every(p => p.verdict === 'clean'), true);
  assert.deepEqual(plan1.heldGroups, []);

  // Owner edits (0,0) to C1 and (1,0) to C4 while plan1 is open.
  const updatedEdits: TrackedEdit[] = [
    { frame: 1, op: 'paint', color: C1, points: [[0, 0]] },
    { frame: 1, op: 'paint', color: C4, points: [[1, 0]] },
  ];
  const plan2 = planMerge(src, snap, prop, updatedEdits, 2);
  assert.equal(plan2.revision, 2);
  assert.equal(plan2.pixels.find(p => p.index === idx(0, 0))?.verdict, 'conflict');
  assert.equal(plan2.pixels.find(p => p.index === idx(1, 0))?.verdict, 'same');
  assert.deepEqual(plan2.heldGroups, [0]);
});

test('variants: freeState, alignByPhase (8 -> 10 -> 12 and unmatched phase), and takeRegion', () => {
  const src = makeSource(8);
  // Snapshot carries an owner edit on frame 1 so we verify freeState starts from snapshot state.
  const snap = makeSnapshot(src, [{ frame: 1, op: 'paint', color: C4, points: [[5, 5]] }], {
    structure: 'free',
  });

  const free10Frames: FreeFrame[] = [
    { from: 1, ms: 80, phase: 'windup', paint: [{ color: C3, points: [[0, 0]] }] },
    { from: 2, ms: 80, phase: 'windup' },
    { from: 3, ms: 60, phase: 'swing', paint: [{ color: C4, points: [[0, 1], [1, 1]] }] },
    { from: 4, ms: 60, phase: 'swing' },
    { from: 5, ms: 60, phase: 'swing' },
    { from: 6, ms: 60, phase: 'swing' },
    { from: 7, ms: 100, phase: 'recover' },
    { from: 7, ms: 100, phase: 'recover' },
    { from: 8, ms: 100, phase: 'recover' },
    { from: 8, ms: 100, phase: 'recover' },
  ];
  const state10 = freeState(src, snap, free10Frames);
  assert.equal(state10.motion.count, 10);
  assert.equal(state10.motion.duration, 800);
  assert.deepEqual(state10.motion.frames.map(f => f.index), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(state10.pixels[0][idx(5, 5)], C4);
  assert.equal(state10.pixels[0][idx(0, 0)], C3);

  // Validation checks on freeState.
  assert.throws(() => freeState(src, snap, [free10Frames[0]]), /2 đến 64/);
  assert.throws(() => freeState(src, snap, [{ from: 1, ms: 15 }, { from: 2, ms: 100 }]), /bước 10/);
  assert.throws(
    () => freeState(src, snap, [{ from: 1, ms: 100, paint: [{ color: 0x123456ff, points: [[0, 0]] }] }, { from: 2, ms: 100 }]),
    /bảng màu/,
  );
  assert.throws(
    () => freeState(src, snap, [{ from: 1, ms: 100, paint: [{ color: C1, points: [[6, 0]] }] }, { from: 2, ms: 100 }]),
    /ngoài ô/,
  );
  const travelSrc: Source = { ...src, motion: { ...src.motion, travel: [{ dx: 1 }] } };
  assert.throws(() => freeState(travelSrc, makeSnapshot(travelSrc, [], { structure: 'free' }), free10Frames), /di chuyển/);

  // 8 -> 10 -> 12 phase alignment + unmatched phase.
  const base8 = [
    { ms: 100, phase: 'windup' },
    { ms: 100, phase: 'windup' },
    { ms: 100, phase: 'swing' },
    { ms: 100, phase: 'swing' },
    { ms: 100, phase: 'impact' },
    { ms: 100, phase: 'recover' },
    { ms: 100, phase: 'recover' },
    { ms: 100, phase: 'recover' },
  ];
  const map8to10 = alignByPhase(base8, free10Frames);
  // 'impact' does not exist in free10Frames -> undefined.
  assert.deepEqual(map8to10, [1, 2, 4, 6, undefined, 7, 9, 10]);

  const free12 = [
    { ms: 80, phase: 'windup' },
    { ms: 80, phase: 'windup' },
    { ms: 80, phase: 'windup' },
    { ms: 50, phase: 'swing' },
    { ms: 50, phase: 'swing' },
    { ms: 50, phase: 'swing' },
    { ms: 50, phase: 'swing' },
    { ms: 50, phase: 'swing' },
    { ms: 100, phase: 'recover' },
    { ms: 100, phase: 'recover' },
    { ms: 100, phase: 'recover' },
    { ms: 100, phase: 'recover' },
  ];
  const map10to12 = alignByPhase(free10Frames, free12);
  assert.deepEqual(map10to12, [1, 3, 4, 5, 7, 8, 9, 10, 11, 12]);

  // Neither has any phase -> every entry is undefined.
  assert.deepEqual(alignByPhase([{ ms: 100 }, { ms: 100 }], [{ ms: 100 }]), [undefined, undefined]);

  // takeRegion copies matched regions without mutating inputs or changing ms/joints, and rejects missing pairs.
  const beforeSrcPixels = src.pixels.map(r => r.slice());
  const pairs: [number, number][] = [[1, 1], [3, 3]];
  const taken = takeRegion(src.pixels, state10.pixels, pairs, [[0, 0, 1, 1]], 6);
  assert.equal(taken[0][idx(0, 0)], C3);
  assert.equal(taken[2][idx(0, 1)], C4);
  assert.equal(taken[2][idx(1, 1)], C4);
  assert.deepEqual(src.pixels, beforeSrcPixels);

  assert.throws(
    () => takeRegion(src.pixels, state10.pixels, [[1, 1], [5, undefined]], [[0, 0, 1, 1]], 6),
    /Thiếu khung ghép/,
  );
  assert.throws(
    () => takeRegion(src.pixels, state10.pixels, [[1, 1]], { 1: [[0, 0, 1, 1]], 2: [[0, 0, 1, 1]] }, 6),
    /Thiếu cặp khung/,
  );
});

test('1b-1: freeState enforces scope.frames, scope.regions, and scope.protect on paint', () => {
  const src = makeSource(4);
  const snap = makeSnapshot(src, [], {
    structure: 'free',
    scope: {
      frames: [1, 2],
      regions: { 1: [[0, 0, 2, 2]] },
      protect: { 1: [idx(1, 1)] },
    },
  });

  // Copying a frame outside scope.frames without painting succeeds; painting inside region succeeds.
  const ok = freeState(src, snap, [
    { from: 3, ms: 100 },
    { from: 1, ms: 100, paint: [{ color: C4, points: [[0, 0]] }] },
  ]);
  assert.equal(ok.pixels[1][idx(0, 0)], C4);

  // Painting on `from` outside scope.frames throws.
  assert.throws(
    () => freeState(src, snap, [
      { from: 3, ms: 100, paint: [{ color: C4, points: [[0, 0]] }] },
      { from: 1, ms: 100 },
    ]),
    /ngoài phạm vi/,
  );

  // Painting outside scope.regions[from] throws.
  assert.throws(
    () => freeState(src, snap, [
      { from: 1, ms: 100, paint: [{ color: C4, points: [[3, 0]] }] },
      { from: 2, ms: 100 },
    ]),
    /ngoài vùng/,
  );

  // Painting on scope.protect[from] throws.
  assert.throws(
    () => freeState(src, snap, [
      { from: 1, ms: 100, paint: [{ color: C4, points: [[1, 1]] }] },
      { from: 2, ms: 100 },
    ]),
    /bảo vệ/,
  );
});

test('1b-3: applyPlan rejects useProposal in auto mode and holds conflicted joint-with-region in clean mode', () => {
  const src = makeSource();
  const snap = makeSnapshot(src);
  const cand = makeCandidate('c1', [{
    attemptId: 'a1',
    seq: 1,
    by: 'claude',
    edits: [{ frame: 1, op: 'joint', name: 'handN', x: 3, y: 2, region: [2, 2, 2, 3] }],
  }]);
  const prop = proposalOf(src, snap, cand);
  // Owner painted (3, 2) on frame 1 -> conflict on pixel (3, 2), while joint handN and other pixels are clean.
  const ownerEdits: TrackedEdit[] = [{ frame: 1, op: 'paint', color: C4, points: [[3, 2]] }];
  const plan = planMerge(src, snap, prop, ownerEdits, 2);

  // Auto mode rejects non-empty useProposal (group hold wins).
  assert.throws(
    () => applyPlan(src, ownerEdits, plan, { take: 'auto', useProposal: [`1:${idx(3, 2)}`] }, 'tx-reject'),
    /tự động/,
  );

  // Clean mode must NOT apply a joint-with-region move by halves when its group has unresolved conflicts.
  const cleanHeld = applyPlan(src, ownerEdits, plan, { take: 'clean' }, 'tx-half');
  assert.equal(cleanHeld.length, ownerEdits.length);
  const stateHeld = replay(src, draftFor(src, cleanHeld));
  assert.deepEqual(stateHeld.motion.frames[0].joints.handN, [2, 2]);
  assert.equal(stateHeld.pixels[0][idx(3, 3)], 0);

  // When the owner explicitly settles the conflict via useProposal, the whole move applies.
  const cleanResolved = applyPlan(
    src,
    ownerEdits,
    plan,
    { take: 'clean', useProposal: [`1:${idx(3, 2)}`] },
    'tx-resolve',
  );
  const stateResolved = replay(src, draftFor(src, cleanResolved));
  assert.deepEqual(stateResolved.motion.frames[0].joints.handN, [3, 2]);
  assert.equal(stateResolved.pixels[0][idx(3, 2)], C2);
  assert.equal(stateResolved.pixels[0][idx(3, 3)], C2);
  assert.equal(stateResolved.pixels[0][idx(2, 2)], C2);
  assert.equal(stateResolved.pixels[0][idx(2, 3)], 0);
});

test('1b-4: compose preserves piece candidate dependency groups transitively', () => {
  const src = makeSource();
  const snap = makeSnapshot(src);
  const candA = makeCandidate('A', [{
    attemptId: 'aA',
    seq: 1,
    by: 'claude',
    edits: [{ frame: 1, op: 'paint', color: C4, points: [[5, 5]] }],
  }]);
  // B has one dependent group (batches 0+1 sharing (0,1)) spanning frame 2 and frame 3,
  // and one independent group (batch 2) at (1,0) on frame 2.
  const candB = makeCandidate('B', [
    { attemptId: 'aB', seq: 1, by: 'codex', edits: [{ frame: 2, op: 'paint', color: C3, points: [[0, 0], [0, 1]] }] },
    {
      attemptId: 'aB',
      seq: 2,
      by: 'codex',
      edits: [
        { frame: 2, op: 'paint', color: C3, points: [[0, 1]] },
        { frame: 3, op: 'paint', color: C4, points: [[0, 2]] },
      ],
    },
    { attemptId: 'aB', seq: 3, by: 'codex', edits: [{ frame: 2, op: 'paint', color: C2, points: [[1, 0]] }] },
  ]);

  const composed = compose(src, snap, [candA, candB], {
    base: 'A',
    pieces: [
      { candidateId: 'B', frames: [2], regions: [[0, 0, 1, 1]] },
      { candidateId: 'B', frames: [3], regions: [[0, 2, 0, 2]] },
    ],
  });

  // Owner conflicts on (0,0) frame 2 (in piece 0, linked to B's first group).
  const ownerEdits: TrackedEdit[] = [{ frame: 2, op: 'paint', color: C1, points: [[0, 0]] }];
  const plan = planMerge(src, snap, composed, ownerEdits, 2);

  const p200 = plan.pixels.find(p => p.frame === 2 && p.index === idx(0, 0))!;
  const p302 = plan.pixels.find(p => p.frame === 3 && p.index === idx(0, 2))!;
  const p210 = plan.pixels.find(p => p.frame === 2 && p.index === idx(1, 0))!;
  assert.equal(p200.group, p302.group);
  assert.notEqual(p210.group, p200.group);
  assert.deepEqual(plan.heldGroups, [p200.group]);

  // Auto merge holds frame 3 (0,2) along with frame 2 (0,0) & (0,1), while applying B's independent (1,0) and A's (5,5).
  const merged = applyPlan(src, ownerEdits, plan, { take: 'auto' }, 'tx-comp-grp');
  const st = replay(src, draftFor(src, merged));
  assert.equal(st.pixels[1][idx(0, 0)], C1);
  assert.equal(st.pixels[1][idx(0, 1)], 0);
  assert.equal(st.pixels[2][idx(0, 2)], 0);
  assert.equal(st.pixels[1][idx(1, 0)], C2);
  assert.equal(st.pixels[0][idx(5, 5)], C4);
});

test('1b-5: applyPlan rejects stale MergePlan via draftKey after erase or same-colour repaint', () => {
  const src = makeSource();
  const snap = makeSnapshot(src);
  const cand = makeCandidate('c1', [{
    attemptId: 'a1',
    seq: 1,
    by: 'claude',
    edits: [{ frame: 1, op: 'paint', color: C4, points: [[0, 0]] }],
  }]);
  const prop = proposalOf(src, snap, cand);
  const plan = planMerge(src, snap, prop, [], 1);

  const afterErase: TrackedEdit[] = [{ frame: 1, op: 'paint', color: 0, points: [[4, 4]] }];
  assert.throws(() => applyPlan(src, afterErase, plan, { take: 'clean' }, 'tx-stale-1'), /cũ/);

  const afterSameColor: TrackedEdit[] = [{ frame: 1, op: 'paint', color: C1, points: [[1, 2]] }];
  assert.throws(() => applyPlan(src, afterSameColor, plan, { take: 'clean' }, 'tx-stale-2'), /cũ/);
});

test('1b-6 & 1b-7: proposalOf enforces batch scope and rejects free candidates with frames', () => {
  const src = makeSource();
  const snap = makeSnapshot(src, [], {
    structure: 'sync',
    scope: { frames: [1], regions: { 1: [[0, 0, 2, 2]] }, protect: { 1: [idx(0, 0)] } },
  });

  // Candidate with frames must throw.
  assert.throws(
    () => proposalOf(src, snap, {
      id: 'free-cand',
      jobId: 'job-1',
      snapshotId: snap.id,
      batches: [],
      frames: [{ from: 1, ms: 100 }],
      state: 'complete',
    }),
    /cấu trúc tự do/,
  );

  // Batch scope checks: wrong frame, out of region, protected, sync time, unknown key.
  assert.throws(
    () => proposalOf(src, snap, makeCandidate('c', [{
      attemptId: 'a', seq: 1, by: 'claude',
      edits: [{ frame: 2, op: 'paint', color: C4, points: [[0, 1]] }],
    }])),
    /ngoài phạm vi/,
  );
  assert.throws(
    () => proposalOf(src, snap, makeCandidate('c', [{
      attemptId: 'a', seq: 1, by: 'claude',
      edits: [{ frame: 1, op: 'paint', color: C4, points: [[3, 0]] }],
    }])),
    /ngoài vùng/,
  );
  assert.throws(
    () => proposalOf(src, snap, makeCandidate('c', [{
      attemptId: 'a', seq: 1, by: 'claude',
      edits: [{ frame: 1, op: 'paint', color: C4, points: [[0, 0]] }],
    }])),
    /bảo vệ/,
  );
  assert.throws(
    () => proposalOf(src, snap, makeCandidate('c', [{
      attemptId: 'a', seq: 1, by: 'claude',
      edits: [{ frame: 1, op: 'time', ms: 120 }],
    }])),
    /đồng bộ/,
  );
  assert.throws(
    () => proposalOf(src, snap, makeCandidate('c', [{
      attemptId: 'a', seq: 1, by: 'claude',
      edits: [{ frame: 1, op: 'paint', color: C4, points: [[0, 1]], rogue: true } as unknown as Edit],
    }])),
    /trường không hợp lệ/,
  );
});

test('1b-8: three-batch transitive chain {0,1},{1,2},{2,3} with conflict at 0 + independent batch, and unequal phase alignment', () => {
  const src = makeSource();
  const snap = makeSnapshot(src);
  const cand = makeCandidate('c-chain', [
    { attemptId: 'a', seq: 1, by: 'claude', edits: [{ frame: 1, op: 'paint', color: C4, points: [[0, 0], [1, 0]] }] },
    { attemptId: 'a', seq: 2, by: 'claude', edits: [{ frame: 1, op: 'paint', color: C4, points: [[1, 0], [2, 0]] }] },
    { attemptId: 'a', seq: 3, by: 'claude', edits: [{ frame: 1, op: 'paint', color: C4, points: [[2, 0], [3, 0]] }] },
    { attemptId: 'a', seq: 4, by: 'claude', edits: [{ frame: 1, op: 'paint', color: C3, points: [[5, 0]] }] },
  ]);
  const prop = proposalOf(src, snap, cand);
  const ownerEdits: TrackedEdit[] = [{ frame: 1, op: 'paint', color: C1, points: [[0, 0]] }];
  const plan = planMerge(src, snap, prop, ownerEdits, 2);

  const p0 = plan.pixels.find(p => p.index === idx(0, 0))!;
  const p3 = plan.pixels.find(p => p.index === idx(3, 0))!;
  const p5 = plan.pixels.find(p => p.index === idx(5, 0))!;
  assert.equal(p0.group, p3.group);
  assert.notEqual(p5.group, p0.group);
  assert.deepEqual(plan.heldGroups, [p0.group]);

  const autoRes = replay(src, draftFor(src, applyPlan(src, ownerEdits, plan, { take: 'auto' }, 'tx-c1')));
  assert.equal(autoRes.pixels[0][idx(0, 0)], C1);
  assert.equal(autoRes.pixels[0][idx(1, 0)], 0);
  assert.equal(autoRes.pixels[0][idx(2, 0)], 0);
  assert.equal(autoRes.pixels[0][idx(3, 0)], 0);
  assert.equal(autoRes.pixels[0][idx(5, 0)], C3);

  const cleanRes = replay(src, draftFor(src, applyPlan(src, ownerEdits, plan, { take: 'clean' }, 'tx-c2')));
  assert.equal(cleanRes.pixels[0][idx(0, 0)], C1);
  assert.equal(cleanRes.pixels[0][idx(1, 0)], C4);
  assert.equal(cleanRes.pixels[0][idx(2, 0)], C4);
  assert.equal(cleanRes.pixels[0][idx(3, 0)], C4);
  assert.equal(cleanRes.pixels[0][idx(5, 0)], C3);

  // Unequal durations phase alignment: [90, 10] onto [20, 80] must give [2, 2].
  assert.deepEqual(
    alignByPhase([{ ms: 90, phase: 'p' }, { ms: 10, phase: 'p' }], [{ ms: 20, phase: 'p' }, { ms: 80, phase: 'p' }]),
    [2, 2],
  );
});
