import { draftFor, replay, type Edit, type Source } from '../../workbench/animation-edit.ts';
import type { AgentName } from './agents.ts';
import type { Batch, FreeFrame, Job, Lesson, Snapshot, Step } from '../../workbench/agent-edit/contract.ts';

const KEY_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()-+=:;?~/|\\<>[]{}';

function buildPaletteMap(source: Source, pixels: readonly (readonly number[])[]): {
  charOf: Map<number, string>;
  entries: { key: string; color: number }[];
} {
  const charOf = new Map<number, string>();
  charOf.set(0, '.');
  const entries: { key: string; color: number }[] = [{ key: '.', color: 0 }];
  let cursor = 0;

  const register = (color: number) => {
    if (charOf.has(color)) return;
    let key: string;
    if (cursor < KEY_CHARS.length) {
      key = KEY_CHARS[cursor++];
    } else {
      // Fallback printable single-codepoint symbol outside ASCII palette range.
      key = String.fromCodePoint(0x0100 + cursor++);
    }
    charOf.set(color, key);
    entries.push({ key, color });
  };

  for (const color of source.palette) register(color);
  for (const frame of pixels) {
    for (const color of frame) register(color);
  }
  return { charOf, entries };
}

function formatRects(rects: readonly [number, number, number, number][]): string {
  return rects.map(([x0, y0, x1, y1]) => `[${x0},${y0},${x1},${y1}]`).join(', ');
}

export function buildPrompt(
  source: Source,
  snapshot: Snapshot,
  step: Step,
  job: Job,
  soFar: readonly Batch[],
  lessons: readonly Lesson[],
  activeAgent?: AgentName,
  framesSoFar?: readonly FreeFrame[],
): string {
  const soFarEdits: Edit[] = soFar.flatMap(b => b.edits);
  const allEdits: Edit[] = [...snapshot.draft.edits, ...soFarEdits];
  const state = replay(source, draftFor(source, allEdits));
  const [w, h] = state.motion.canvas;
  const [px, py] = state.motion.pivot;
  const { charOf, entries } = buildPaletteMap(source, state.pixels);

  const scopeSet = new Set<number>(snapshot.scope.frames);
  const frameSet = new Set<number>();
  for (const f of snapshot.scope.frames) {
    if (f - 1 >= 1) frameSet.add(f - 1);
    if (f >= 1 && f <= state.motion.count) frameSet.add(f);
    if (f + 1 <= state.motion.count) frameSet.add(f + 1);
  }
  const visibleFrames = [...frameSet].sort((a, b) => a - b);

  const lines: string[] = [];
  lines.push(`# LumaSprite Studio — Task ${job.id}`);
  lines.push(`jobId: ${job.id}`);
  lines.push(`clipId: ${snapshot.clipId}`);
  lines.push(`mode: ${job.mode}`);
  lines.push(`structure: ${snapshot.structure}`);
  lines.push(`agent: ${activeAgent ?? step.agent}`);
  lines.push(`role: ${step.role ?? 'general'}`);
  lines.push(`acceptedBatchesSoFar: ${soFar.length}`);
  lines.push('');

  lines.push('## Instruction');
  lines.push(job.instruction);
  lines.push('');

  if (job.sharedChat && job.sharedChat.trim().length > 0) {
    lines.push('## Shared Chat');
    lines.push(job.sharedChat);
    lines.push('');
  }

  if (lessons.length > 0) {
    lines.push('## Confirmed Lessons');
    for (const lesson of lessons) {
      lines.push(`- ${lesson.text}`);
    }
    lines.push('');
  }

  lines.push('## Canvas & Palette');
  lines.push(`canvas: [${w}, ${h}] (0-based x: 0..${w - 1}, y: 0..${h - 1})`);
  lines.push(`pivot: [${px}, ${py}]`);
  lines.push(`frameCount: ${state.motion.count} (1-based)`);
  if (source.origin) {
    const o = source.origin;
    lines.push(`subject: layer "${o.layerName}" of "${o.assetName}", ${o.tile ? `tileset cells of ${o.tile} px. Edge pixels must still meet the neighbouring cells` : o.tag ? `the frames of its animation "${o.tag}" in playing order` : 'one still per frame'}`,
      'You edit this layer only. The other layers are shown further down for reference.');
  } else lines.push(`lockFeet: ${state.motion.lockFeet}`);
  if (state.motion.travel !== undefined) {
    lines.push('travel: locked (time edits are forbidden)');
  }
  lines.push('palette (key = decimal color int):');
  lines.push(entries.map(e => `${e.key}=${e.color}`).join(' '));
  lines.push('');

  lines.push('## Scope');
  lines.push(`editableFrames: [${[...scopeSet].sort((a, b) => a - b).join(', ')}]`);
  for (const f of [...scopeSet].sort((a, b) => a - b)) {
    const hasRegions = Object.hasOwn(snapshot.scope.regions, f) && snapshot.scope.regions[f] !== undefined;
    const regionsText = hasRegions ? formatRects(snapshot.scope.regions[f]) : `full [0,0,${w - 1},${h - 1}]`;
    const prot = snapshot.scope.protect[f] ?? [];
    const protText = prot.length > 0
      ? prot.map(idx => `${idx}@(${idx % w},${Math.floor(idx / w)})`).join(', ')
      : 'none';
    lines.push(`frame ${f}: regions=${regionsText}; protect=${protText}`);
  }
  lines.push('');

  if (framesSoFar) {
    lines.push('## Frame list accepted so far', 'Each entry copies a frame of the state below, then paints. Send a complete new `frames` line to replace it; leave it out to keep it.',
      JSON.stringify(framesSoFar), '');
  }
  lines.push('## Frames (State = snapshot + accepted batches so far)');
  for (const f of visibleFrames) {
    const fi = f - 1;
    const mf = state.motion.frames[fi];
    const roleLabel = scopeSet.has(f) ? 'EDITABLE' : 'READ-ONLY NEIGHBOUR';
    const jointsText = Object.entries(mf.joints)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, [jx, jy]]) => `${name}=[${jx},${jy}]`)
      .join(' ');
    const contactsText = mf.contacts.length > 0 ? mf.contacts.join(',') : 'none';
    if (source.origin) lines.push(`### Frame ${f} [${roleLabel}] ms=${mf.ms}`);
    else lines.push(`### Frame ${f} [${roleLabel}] ms=${mf.ms} dy=${mf.dy} contacts=[${contactsText}]`, `joints: ${jointsText}`);
    const rowPixels = state.pixels[fi];
    for (let y = 0; y < h; y++) {
      let row = '';
      for (let x = 0; x < w; x++) {
        row += charOf.get(rowPixels[y * w + x]) ?? '.';
      }
      lines.push(row);
    }
    lines.push('');
  }

  if (source.origin?.outside) {
    const blocked = new Set(source.origin.outside);
    lines.push('## Selection (# may be painted, - may not)', ...Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => blocked.has(y * w + x) ? '-' : '#').join('')), '');
  }
  if (source.context) {
    // Letters of the palette above where the colour is the same, new ones elsewhere, so nobody paints with a colour that is not allowed.
    const look = new Map(entries.map(e => [e.color, e.key])), extra: string[] = [];
    let next = 0x0400;
    const rows: string[] = [];
    for (const f of visibleFrames) {
      rows.push(`### Frame ${f} whole asset`);
      for (let y = 0; y < h; y++) rows.push(source.context[f - 1].slice(y * w, (y + 1) * w).map(colour => {
        let key = look.get(colour);
        if (!key) { key = String.fromCodePoint(next++); look.set(colour, key); extra.push(`${key}=${colour}`); }
        return key;
      }).join(''));
    }
    lines.push('## Reference: all layers together at handover (do not edit)');
    if (extra.length) lines.push(`colours only seen here, not allowed in paint: ${extra.join(' ')}`);
    lines.push(...rows, '');
  }

  const sampleFrame = snapshot.scope.frames[0] ?? 1;
  const sampleColor = source.palette[0] ?? 0;
  const still = source.origin !== undefined;
  const sampleJoint = Object.keys(state.motion.frames[(sampleFrame - 1)]?.joints ?? {})[0] ?? 'handN';
  const sampleJointPt = state.motion.frames[(sampleFrame - 1)]?.joints[sampleJoint] ?? [0, 0];

  lines.push('## Output Protocol (AgentLine)');
  lines.push('Rules: no tools, no code fence, one JSON object per line, send each batch as soon as it is ready. `seq` starts at 1.');
  if (snapshot.structure === 'sync') {
    lines.push(source.origin ? 'Only `paint` edits are allowed. `joint`, `time` and `frames` are rejected. Colour 0 erases.' : 'Structure is sync: `time` edits and `frames` lines are forbidden.');
  } else {
    lines.push('Structure is free: propose pixel/joint/time batches as needed, and send one `frames` line defining the complete frame sequence.',
      `A frame list has 2 to 64 entries. \`from\` is 1 to ${source.motion.count}. \`ms\` is a multiple of 10 from 10 to 10000, also in \`time\` edits: to reach a total, use unequal durations.`,
      'Paint in a frame list only on editable source frames, inside their regions, off protected pixels, with palette colours.');
  }
  lines.push('Examples (one JSON object per line):');
  lines.push(`progress: {"jobId":"${job.id}","seq":1,"type":"progress","text":"Starting frame ${sampleFrame}"}`);
  lines.push(`paint: {"jobId":"${job.id}","seq":2,"type":"batch","edits":[{"frame":${sampleFrame},"op":"paint","color":${sampleColor},"points":[[0,0]]}]}`);
  if (!still) lines.push(`joint: {"jobId":"${job.id}","seq":3,"type":"batch","edits":[{"frame":${sampleFrame},"op":"joint","name":"${sampleJoint}","x":${sampleJointPt[0]},"y":${sampleJointPt[1]}}]}`);
  if (snapshot.structure === 'free') {
    if (state.motion.travel === undefined) {
      lines.push(`time: {"jobId":"${job.id}","seq":4,"type":"batch","edits":[{"frame":${sampleFrame},"op":"time","ms":100}]}`);
    }
    lines.push(`frames: {"jobId":"${job.id}","seq":5,"type":"frames","frames":[{"from":${sampleFrame},"ms":100,"phase":"idle"},{"from":${sampleFrame},"ms":100,"phase":"idle","paint":[{"color":${sampleColor},"points":[[0,0]]}]}]}`);
  }
  lines.push(`done: {"jobId":"${job.id}","seq":${snapshot.structure === 'free' ? 6 : still ? 3 : 4},"type":"done"}`);

  return lines.join('\n');
}
