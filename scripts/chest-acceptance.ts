// T14.6C. Run with dry, or with live [agent] for a real agent submission.
import { strict as assert } from 'node:assert';
import { createHash, randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { AcceptResult, CodeSubmitResult } from '../src/node/bridge/bridge.ts';
import type { BridgeInfo } from '../src/node/bridge/http.ts';
import { ensureBridge, isOwnerLockAlive, isPidAlive, type LockFileData } from '../src/node/bridge/launch.ts';
import type { ProjectState } from '../src/node/bridge/store.ts';
import { encodePng } from '../src/node/studio/png.ts';
import { celFor, composite } from '../src/studio/pixel/model.ts';
import { Img } from '../src/studio/raster.ts';
import { buildRpgPropAsset } from '../src/studio/rpg-props.ts';
import type { AgentLine, Job, MergePlan, TrackedEdit } from '../src/workbench/agent-edit/contract.ts';
import { proposalOf } from '../src/workbench/agent-edit/merge.ts';
import { draftFor, replay, type Edit, type Source } from '../src/workbench/animation-edit.ts';
import type { Rect } from '../src/workbench/layer-shift.ts';
import { KNIGHT_20_PALETTE } from '../src/workbench/palette-snapper.ts';

const root = resolve('.cache/t14.6/c');
mkdirSync(root, { recursive: true });
const run = mkdtempSync(resolve(root, 'run-')), dataDir = resolve(run, 'data');
const project = 'chest', path = '/projects/' + project, clipId = 'Chest/Open';
const [mode, agent = 'antigravity'] = process.argv.slice(2);
const model = agent === 'antigravity' ? 'gemini-4-neon-low' : agent === 'codex' ? 'gpt-6.2-sol' : undefined;
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
let failed = false, info: BridgeInfo | undefined, window: AbortController | undefined, activeJob: string | undefined;
function log(check: string, state: 'PASS' | 'FAIL' | 'INFO', evidence: string) {
  failed ||= state === 'FAIL';
  appendFileSync(resolve(root, 'evidence.ndjson'), JSON.stringify({ at: new Date().toISOString(), run, mode, check, state, evidence }) + '\n');
  console.log(state, '·', check, '·', evidence);
}
const check = (name: string, ok: boolean, evidence: string) => log(name, ok ? 'PASS' : 'FAIL', evidence);
const url = (route: string) => `http://127.0.0.1:${info!.port}/api${route}`;
const headers = () => ({ authorization: `Bearer ${info!.token}`, 'content-type': 'application/json' });
async function call<T>(route: string, body?: object): Promise<T> {
  const res = await fetch(url(route), {
    headers: headers(), method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const value = await res.json();
  if (!res.ok) throw Error(`${res.status} ${JSON.stringify(value)}`);
  return value as T;
}
async function start() {
  info = await ensureBridge(dataDir, {
    sourcesFile: resolve(run, 'sources.json'), workRoot: resolve(run, 'work'), idleGraceMs: 4000,
  });
}
async function stop() {
  // After an error the agent may still be drawing. Killing the bridge alone would leave its CLI running.
  if (info && activeJob) await call(`${path}/jobs/${activeJob}/cancel`, {}).catch(() => {});
  activeJob = undefined;
  window?.abort();
  let pid = info?.pid;
  if (pid === undefined && isOwnerLockAlive(dataDir)) {
    // A spawned bridge takes the owner lock before publishing its connection info.
    try {
      const owner = JSON.parse(readFileSync(resolve(dataDir, 'bridge.owner.lock'), 'utf8')) as LockFileData;
      if (owner.instance && Number.isInteger(owner.pid) && owner.pid > 0) pid = owner.pid;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  if (pid === undefined) return;
  const deadline = Date.now() + 5500;
  while (isPidAlive(pid) && Date.now() < deadline) await delay(100);
  try {
    if (isPidAlive(pid)) process.kill(pid);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
  }
  for (let i = 0; isPidAlive(pid) && i < 50; i++) await delay(100);
  assert(!isPidAlive(pid), `Bridge PID ${pid} still running`);
  info = undefined;
}

async function main() {
  assert(mode === 'dry' || mode === 'live', 'Usage: node scripts/chest-acceptance.ts dry | live [agent]');
  assert(['antigravity', 'codex', 'claude'].includes(agent), 'Unknown agent: ' + agent);
  const asset = buildRpgPropAsset('treasure-chest'), { w, h } = asset;
  const pivot = asset.metadata.pivot!;
  assert(w === 32 && h === 32 && asset.frames.length === 2);
  const frames = asset.frames.map((f, index) => ({ index, ms: f.duration, dy: 0, contacts: [], joints: {} }));
  const pixels = asset.frames.map(f => Array.from(composite(asset, f.id).data));
  const [closed, open] = pixels;
  const motion: Source['motion'] = {
    version: 1, name: asset.name, source: 'treasure-chest', pivot: [pivot.x * w, pivot.y * h], canvas: [w, h],
    duration: frames.reduce((sum, f) => sum + f.ms, 0), count: frames.length, lockFeet: false, frames,
  };
  const palette = [...new Set(pixels.flat())].filter(Boolean);
  const source: Source = { id: clipId, hash: hash([pixels, motion]), motion, pixels, palette };
  writeFileSync(resolve(run, 'sources.json'), JSON.stringify({ [clipId]: source }));
  const layer = (name: string, frame: number) =>
    celFor(asset, asset.layers.find(l => l.name === name)!.id, asset.frames[frame].id)!.data!;
  const lift = 4 * w, closedTrim = layer('trim', 0), openTrim = layer('trim', 1), glow = layer('glow', 1);
  // The first new trim row marks the mouth. Above it, match the lifted lid and exclude the open-only glow.
  const mouth = Math.floor(openTrim.findIndex((v, i) => v !== 0 && v !== closedTrim[i + lift]) / w);
  const lid = new Set(open.flatMap((v, i) => v && i < mouth * w && v === closed[i + lift] && !glow[i] ? [i] : []));
  assert(lid.size >= 12, 'Could not derive the lifted lid');
  const point = (i: number): [number, number] => [i % w, Math.floor(i / w)];
  const regions: Rect[] = [];
  for (const i of lid) {
    const [x, y] = point(i), last = regions.at(-1);
    if (last && last[1] === y && last[2] + 1 === x) last[2] = x;
    else regions.push([x, y, x, y]);
  }
  const front = [...lid].filter(i => point(i)[1] === mouth - 1);
  assert(front.length >= 12, 'Could not derive a front edge for four strokes and eight dry edit pixels');
  const middle = Math.floor((front.length - 4) / 2);
  const protectedPixels = front.slice(middle, middle + 4);
  const paint = (color: number, indices: number[]): Edit => ({ op: 'paint', frame: 2, color, points: indices.map(point) });
  const alternate = (v: number) => palette.find(c => c !== v)!;
  const scripted = protectedPixels.map((i, n) => paint(n === 3 ? 0 : alternate(open[i]), [i]));
  log('Fixture', 'INFO', `${lid.size} lid pixels. Three scripted paints and one erasure on front row ${mouth - 1}. No joint placeholders.`);
  const scope = { frames: [2], regions: { 2: regions }, protect: { 2: protectedPixels } };
  const state = () => call<ProjectState>(path);
  const clip = async () => (await state()).clips[clipId];
  const read = (edits: TrackedEdit[]) => replay(source, draftFor(source, edits));
  const digest = (edits: TrackedEdit[]) => {
    const { pixels, motion } = read(edits);
    return hash([pixels, motion, edits]);
  };
  const png = (name: string, frame: number[]) =>
    writeFileSync(resolve(root, name + '.png'), encodePng(new Img(w, h, Uint32Array.from(frame))));
  const job = async (via: 'direct' | 'code', revision: number) => (await call<{ job: Job }>(path + '/jobs', {
    requestId: randomUUID(), clipId, expectedRevision: revision, scope, structure: 'sync', mode: 'single', receive: 'review',
    instruction: 'Thêm một viền kim loại mỏng, hơi mòn dọc mép trước của nắp rương. Chỉ dùng màu trong bảng màu và sửa từ 6 đến 20 pixel.',
    steps: [{ agent, model, fallback: [], via }],
  })).job;
  const issue = async (j: Job) => (await call<{ code: string }>(`${path}/steps/${j.steps[0].id}/code`, {})).code;
  const submit = (code: string, lines: AgentLine[]) => call<CodeSubmitResult>('/codes/submit', { code, lines });
  const batch = (j: Job, seq: number, ...edits: Edit[]): AgentLine => ({ jobId: j.id, seq, type: 'batch', edits });

  await start();
  await call('/projects', { id: project, name: 'Treasure chest acceptance' });
  window = new AbortController();
  const events = await fetch(url(path + '/events'), { headers: headers(), signal: window.signal });
  assert(events.ok && events.body, 'Could not attach to bridge events: ' + events.status);
  void events.body.pipeTo(new WritableStream()).catch(() => {});
  const { clip: before } = await call<{ clip: Awaited<ReturnType<typeof clip>> }>(path + '/clips/save', {
    clipId, expectedRevision: 0, edits: scripted,
  });
  const a = read(before.edits);
  png('before', a.pixels[1]);
  const j = await job(mode === 'dry' ? 'code' : 'direct', before.revision);
  activeJob = j.id;
  if (mode === 'dry') {
    const metals = KNIGHT_20_PALETTE.slice(6, 8);
    const points = front.filter(i => !protectedPixels.includes(i) && !metals.includes(open[i])).slice(0, 8);
    assert(metals.every(v => palette.includes(v)) && points.length === 8, 'Dry edit needs eight front pixels and two palette colours');
    const edits = metals.map((v, i) => paint(v, points.slice(i * 4, (i + 1) * 4)));
    await submit(await issue(j), [batch(j, 1, ...edits), { jobId: j.id, seq: 2, type: 'done' }]);
  }
  let current = await state(), finished = current.jobs.find(x => x.id === j.id)!;
  for (const end = Date.now() + 12 * 60_000; ['waiting', 'running'].includes(finished.state);) {
    assert(Date.now() < end, 'Timed out waiting for ' + j.id);
    await delay(1000);
    current = await state();
    finished = current.jobs.find(x => x.id === j.id)!;
  }
  activeJob = undefined;
  const candidateId = j.steps[0].candidateId;
  const candidate = current.candidates.find(c => c.id === candidateId)!;
  const attempt = finished.steps[0].attempts.at(-1);
  assert(finished.steps[0].state === 'done' && candidate?.batches.length, attempt?.error ?? attempt?.rejection ?? `No proposal (${finished.state})`);
  const snapshot = current.snapshots.find(s => s.id === j.snapshotId)!;
  const { planKey } = await call<{ plan: MergePlan; planKey: string }>(path + '/merge/preview', { candidateId });
  png('proposal', proposalOf(source, snapshot, candidate).pixels[1]);
  const accepted = await call<AcceptResult>(path + '/merge/accept', { candidateId, revision: before.revision, planKey, decision: { take: 'clean' } });
  const merged = await state();
  assert(accepted.kind === 'merge' && !('frames' in accepted) && !('variant' in accepted) &&
    candidate.frames === undefined && merged.variants.length === 0, 'Expected a plain merge without free frames or variants');
  const after = merged.clips[clipId], b = read(after.edits);
  const transactionEdits = after.edits.filter(e => e.tx === accepted.transaction.id);
  if (mode === 'dry') {
    const colors = new Set(transactionEdits.flatMap(e => e.op === 'paint' ? [e.color] : []));
    assert(transactionEdits.length >= 2 && colors.size === 2, 'Expected one dry transaction with at least two edits in two colours');
  }
  png('after', b.pixels[1]);
  const changed = (frame: number[], reference: number[]) => frame.flatMap((v, i) => v !== reference[i] ? [i] : []);
  const closedDiff = [a, b].map(s => changed(s.pixels[0], closed).length);
  check('1 Closed frame', closedDiff.every(n => n === 0), `${closedDiff.join(' → ')} pixels differ from source`);
  const outside = [a, b].map(s => changed(s.pixels[1], open).filter(i => !lid.has(i)).length);
  check('2 Outside lid', outside.every(n => n === 0), `${outside.join(' → ')} pixels differ from source`);
  const expected = read(scripted).pixels[1];
  const intact = protectedPixels.filter(i => a.pixels[1][i] === expected[i] && b.pixels[1][i] === expected[i]).length;
  check('3 Scripted strokes', intact === 4, `${intact}/4 intact, erased pixel value ${b.pixels[1][protectedPixels[3]]}`);
  const motionHash = hash(source.motion);
  check('4 Structure', [a, b].every(s => hash(s.motion) === motionHash), `plain merge, motion hashes ${hash(a.motion)} → ${hash(b.motion)}, source ${motionHash}`);
  const inside = changed(b.pixels[1], a.pixels[1]).filter(i => lid.has(i));
  const offPalette = b.pixels.flat().filter(v => v !== 0 && !palette.includes(v)).length;
  check('5 Lid and palette', inside.length > 0 && offPalette === 0, `${inside.length} lid pixels changed, ${offPalette} off-palette`);
  const history = async (op: string, revision: number) =>
    (await call<{ clip: Awaited<ReturnType<typeof clip>> }>(`${path}/clips/${op}`, { clipId, expectedRevision: revision })).clip;
  const originalHash = digest(before.edits), acceptedHash = digest(after.edits);
  const undone = await history('undo', after.revision), undoHash = digest(undone.edits);
  check('6 Undo', acceptedHash !== originalHash && undoHash === originalHash,
    `${transactionEdits.length} edits, accepted ${acceptedHash}, undo ${undoHash}, expected ${originalHash}`);
  const redone = await history('redo', undone.revision);
  const instance = info!.instance;
  await stop();
  await start();
  const reloaded = await clip(), reloadedHash = digest(reloaded.edits);
  const undoneAgain = await history('undo', reloaded.revision), secondUndoHash = digest(undoneAgain.edits);
  check('7 Restart, reload and undo', info!.instance !== instance && digest(redone.edits) === acceptedHash && acceptedHash !== originalHash &&
    reloadedHash === acceptedHash && secondUndoHash === originalHash,
  `reload ${reloadedHash} expected ${acceptedHash}, undo ${secondUndoHash} expected ${originalHash}`);

  const negative = await job('code', undoneAgain.revision), code = await issue(negative);
  const body = open.findIndex((v, i) => i >= mouth * w && v && v === closed[i]);
  assert(body >= 0);
  const out = await submit(code, [batch(negative, 1, paint(alternate(open[body]), [body]))]);
  const rejection = async () => (await state()).jobs.find(x => x.id === negative.id)!.steps[0].attempts.at(-1)!;
  const outReason = (await rejection()).rejection;
  const locked = protectedPixels[3];
  const hit = await submit(code, [batch(negative, 2, paint(alternate(0), [locked]))]);
  const lockReason = (await rejection()).rejection;
  check('8 Refused edits', out.rejected === 1 && hit.rejected === 1 && out.acceptedLines === 0 && hit.acceptedLines === 0 &&
    !!outReason?.includes('ngoài vùng') && !!lockReason?.includes('bảo vệ'), `${outReason} / ${lockReason}`);
}

try {
  await main();
} catch (error) {
  log('Chest acceptance', 'FAIL', String(error));
} finally {
  await stop().catch(error => log('Bridge shutdown', 'FAIL', String(error)));
}
if (failed) process.exitCode = 1;
