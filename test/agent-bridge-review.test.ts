// Regressions for the last cross-review of T14.5: what one undo takes back, empty accepts, free checkpoints, visible failures.
import test from 'node:test';
import {once} from 'node:events';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {rm} from 'node:fs/promises'; // rmSync ignores maxRetries on Windows with Node 22 and 24
import {tmpdir} from 'node:os';
import {join, relative} from 'node:path';
import type {AgentLink, AgentName, RunOptions} from '../src/node/bridge/agents.ts';
import {Bridge} from '../src/node/bridge/bridge.ts';
import {serveBridge} from '../src/node/bridge/http.ts';
import type {HandoverInput} from '../src/node/bridge/bridge.ts';
import type {Edit, Source} from '../src/workbench/animation-edit.ts';

const ink = 0x112233ff, gold = 0xffcc55ff, id = 'Synth/Run';
const source: Source = {id, hash: 'h', palette: [ink, gold], pixels: [0, 1, 2].map(() => Array(36).fill(0)),
  motion: {version: 1, name: 'Run', source: 'synth', pivot: [3, 5], canvas: [6, 6], duration: 300, count: 3, lockFeet: true,
    frames: [0, 1, 2].map(index => ({index, ms: 100, dy: 0, contacts: [], joints: {handN: [2, 2]}}))}} as unknown as Source;
const paint = (frame: number, x: number, color = ink): Edit => ({frame, op: 'paint', color, points: [[x, 0]]});
type Reply = (jobId: string, options: RunOptions) => object[];

async function withBridge(replies: Partial<Record<AgentName, Reply>>, body: (bridge: Bridge, prompts: string[], hand: (o: Partial<HandoverInput>) => Promise<string>) => Promise<void>) {
  const root = mkdtempSync(join(tmpdir(), 'bridge-review-')), prompts: string[] = [];
  const link = (name: AgentName): AgentLink => ({name, detect: async () => ({agent: name, installed: true, login: 'subscription', usable: true}), sessions: async () => [],
    async run(o) {
      prompts.push(o.prompt);
      const jobId = /^jobId: (\S+)/m.exec(o.prompt)![1], lines = replies[name]?.(jobId, o);
      if (!lines) return {status: 'quota', error: 'hết hạn mức'};
      const broken = lines.some(l => 'fail' in l);
      for (const [i, line] of lines.filter(l => !('fail' in l)).entries()) o.onText?.(JSON.stringify({jobId, seq: i + 1, ...line}) + '\n');
      if (broken) return {status: 'failed', error: 'CLI dừng sau khi đã trả lời xong'};
      return {status: lines.some(l => 'type' in l && l.type === 'done') ? 'completed' : 'quota'};
    }});
  const bridge = new Bridge({dataDir: join(root, 'data'), workRoot: join(root, 'work'), links: {claude: link('claude'), codex: link('codex'), antigravity: link('antigravity')}, sources: () => ({[id]: source})});
  let n = 0;
  try {
    bridge.createProject('p', 'P');
    await body(bridge, prompts, async o => {
      const job = await bridge.handover('p', {requestId: 'r' + ++n, clipId: id, expectedRevision: bridge.getProjectState('p').clips[id]?.revision ?? 0, scope: {frames: [1, 2, 3], regions: {}, protect: {}},
        structure: 'sync', mode: 'single', receive: 'live', instruction: 'x', steps: [{agent: 'codex', fallback: [], via: 'direct'}], ...o} as HandoverInput);
      for (let i = 0; i < 300 && ['waiting', 'running'].includes(find(bridge, job.id).state); i++) await new Promise(r => setTimeout(r, 10));
      return job.id;
    });
  } finally { await bridge.close(); await rm(root, {recursive: true, force: true, maxRetries: 5, retryDelay: 50}); }
}
const find = (b: Bridge, jobId: string) => b.getProjectState('p').jobs.find(j => j.id === jobId)!;
const candidate = (b: Bridge, jobId: string) => b.getProjectState('p').candidates.find(c => c.jobId === jobId)!;

test('undo and redo from a window showing an older revision are refused', () => withBridge({}, async bridge => {
  bridge.saveClip('p', id, 0, [paint(1, 0)]);
  const newer = bridge.saveClip('p', id, 1, [paint(1, 0), paint(1, 1)]);
  assert.throws(() => bridge.undo('p', id, 1), (e: {status?: number}) => e.status === 409);
  assert.deepEqual(bridge.getProjectState('p').clips[id].edits, newer.edits);
  const undone = bridge.undo('p', id, 2);
  assert.throws(() => bridge.redo('p', id, 2), (e: {status?: number}) => e.status === 409);
  assert.equal(bridge.redo('p', id, undone.revision).edits.length, 2);
}));

test('accepting a proposal that adds nothing leaves the revision and the next undo alone', () => withBridge({codex: () => [{type: 'batch', edits: [paint(1, 0)]}, {type: 'done'}]}, async (bridge, _p, hand) => {
  const jobId = await hand({}), target = candidate(bridge, jobId).id;
  bridge.saveClip('p', id, 0, [paint(1, 0)]); // the owner drew the same pixel first
  const seen = bridge.preview('p', target);
  assert.throws(() => bridge.accept('p', target, 1, {take: 'clean'}, seen.planKey), /Không có thay đổi/);
  const clip = bridge.getProjectState('p').clips[id];
  assert.equal(clip.revision, 1); assert.equal(clip.transactions.length, 0);
}));

test('a free fallback sees the earlier frame list, and the preview keeps accepted batches', () => {
  const frames = [{from: 1, ms: 100}, {from: 2, ms: 120}];
  return withBridge({codex: () => [{type: 'batch', edits: [paint(1, 0, gold)]}, {type: 'frames', frames}], antigravity: () => [{type: 'done'}]}, async (bridge, prompts, hand) => {
    const jobId = await hand({structure: 'free', steps: [{agent: 'codex', fallback: ['antigravity'], via: 'direct'}]} as Partial<HandoverInput>);
    assert.deepEqual(find(bridge, jobId).steps[0].attempts.map(a => a.agent), ['codex', 'antigravity']);
    assert.ok(!prompts[0].includes('Frame list accepted so far')); assert.ok(prompts[1].includes(JSON.stringify(frames)));
    const seen = bridge.preview('p', {candidateId: candidate(bridge, jobId).id, pairs: [[1, 1]], regions: [[0, 0, 5, 0]]});
    assert.ok(seen.kind === 'merge' && seen.plan.pixels.some(x => x.frame === 1 && x.index === 0 && x.proposal === gold), 'the painted pixel is part of the variant');
  });
});

test('rejected batches are counted on the attempt', () => withBridge({codex: () => [{type: 'batch', edits: [paint(1, 0, 0x99999999)]}, {type: 'batch', edits: [paint(1, 1)]}, {type: 'done'}]}, async (bridge, _p, hand) => {
  const jobId = await hand({});
  assert.equal(find(bridge, jobId).steps[0].attempts[0].rejectedBatches, 1);
  assert.equal(candidate(bridge, jobId).batches.length, 1);
}));

test('an Auto Merge that cannot be written says so and keeps both drafts', () => withBridge({codex: () => [{type: 'batch', edits: [paint(1, 5)]}, {type: 'done'}]}, async (bridge, _p, hand) => {
  const full = Array.from({length: 2000}, (_, i) => paint(2, i % 5));
  // Snapshot first, then the owner reaches the replay limit while the agent works.
  const original = bridge.saveClip.bind(bridge);
  const jobPromise = hand({receive: 'auto'});
  original('p', id, 0, full);
  const jobId = await jobPromise, job = find(bridge, jobId);
  assert.equal(bridge.getProjectState('p').clips[id].edits.length, 2000);
  assert.equal(job.state, 'waiting-owner'); assert.equal(job.reasonCode, 'auto_merge_error');
}));

test('a restarted bridge takes its last port again, so the page finds its stored strokes', async () => {
  const root = mkdtempSync(join(tmpdir(), 'bridge-port-')), none = async () => ({status: 'failed' as const});
  const links = Object.fromEntries((['claude', 'codex', 'antigravity'] as const).map(name => [name, {name, detect: async () => ({agent: name, installed: false, login: 'none', usable: false}), run: none, sessions: async () => []}])) as unknown as Record<AgentName, AgentLink>;
  try {
    const ports: number[] = [];
    mkdirSync(join(root, 'data'));
    for (let i = 0; i < 2; i++) { const s = await serveBridge({dataDir: join(root, 'data'), workRoot: join(root, 'work'), links, sources: () => ({})}); ports.push(s.port); await s.close(); }
    assert.equal(ports[0], ports[1]);
    const taken = createServer().listen(ports[0], '127.0.0.1'); await once(taken, 'listening');
    const away = await serveBridge({dataDir: join(root, 'data'), workRoot: join(root, 'work'), links, sources: () => ({})});
    assert.notEqual(away.port, ports[0]); await away.close(); taken.close(); await once(taken, 'close');
    const back = await serveBridge({dataDir: join(root, 'data'), workRoot: join(root, 'work'), links, sources: () => ({})});
    assert.equal(back.port, ports[0]); await back.close();
  } finally { await rm(root, {recursive: true, force: true, maxRetries: 5, retryDelay: 50}); }
});

test('an agent that finished its answer and then fails is not run again', () => withBridge({codex: () => [{type: 'batch', edits: [paint(1, 0)]}, {type: 'done'}, {fail: true}], antigravity: () => [{type: 'done'}]}, async (bridge, prompts, hand) => {
  const jobId = await hand({steps: [{agent: 'codex', fallback: ['antigravity'], via: 'direct'}]} as Partial<HandoverInput>), step = find(bridge, jobId).steps[0];
  assert.equal(prompts.length, 1); assert.equal(step.state, 'done'); assert.equal(step.attempts.length, 1);
  assert.equal(candidate(bridge, jobId).state, 'complete');
}));

test('a refused frame list names its reason, the rule is in the request, and an answer with nothing usable goes to the fallback', () => {
  const frames = (ms: number) => [{from: 1, ms}, {from: 2, ms}]; // Claude really sent 64 ms (2026-12-15): nobody had told it about the 10 ms step
  return withBridge({claude: () => [{type: 'frames', frames: frames(64)}, {type: 'done'}], codex: () => [{type: 'frames', frames: frames(60)}, {type: 'done'}]}, async (bridge, prompts, hand) => {
    const jobId = await hand({structure: 'free', steps: [{agent: 'claude', fallback: ['codex'], via: 'direct'}]} as Partial<HandoverInput>), tries = find(bridge, jobId).steps[0].attempts;
    assert.match(prompts[0], /multiple of 10/);
    assert.deepEqual(tries.map(a => [a.agent, a.state]), [['claude', 'failed'], ['codex', 'done']]);
    assert.equal(tries[0].rejectedBatches, 1); assert.match(tries[0].rejection!, /bước 10/);
    assert.equal(candidate(bridge, jobId).frames!.length, 2);
  });
});
test('an agent that proposes nothing and says done has simply changed nothing', () => withBridge({codex: () => [{type: 'done'}]}, async (bridge, _p, hand) => {
  assert.equal(find(bridge, await hand({})).steps[0].state, 'done');
}));

test('refused proposals, then done, then a failing CLI: the fallback still gets the step', () => withBridge({codex: () => [{type: 'batch', edits: [paint(1, 0, 0x99999999)]}, {type: 'done'}, {fail: true}], antigravity: () => [{type: 'batch', edits: [paint(1, 1)]}, {type: 'done'}]}, async (bridge, _p, hand) => {
  const jobId = await hand({steps: [{agent: 'codex', fallback: ['antigravity'], via: 'direct'}]} as Partial<HandoverInput>);
  assert.deepEqual(find(bridge, jobId).steps[0].attempts.map(a => [a.agent, a.state]), [['codex', 'failed'], ['antigravity', 'done']]);
  assert.equal(candidate(bridge, jobId).batches.length, 1);
}));

test('one CLI that breaks or hangs while being checked does not hide the others', async () => {
  const root = mkdtempSync(join(tmpdir(), 'bridge-detect-')), run = async () => ({status: 'failed' as const}), sessions = async () => [];
  const ok = {agent: 'claude' as const, installed: true, login: 'subscription' as const, usable: true};
  let lastAsked = () => {}; // Claude answers only once the last CLI has been asked, so checking one after another fails here
  const all = new Promise<void>(r => { lastAsked = r; });
  const bridge = new Bridge({dataDir: join(root, 'data'), workRoot: join(root, 'work'), sources: () => ({}), detectMs: 200, links: {claude: {name: 'claude', run, sessions, detect: async () => { await all; return ok; }},
    codex: {name: 'codex', run, sessions, detect: async () => { throw Error('app-server hỏng'); }}, antigravity: {name: 'antigravity', run, sessions, detect: () => { lastAsked(); return new Promise(() => {}); }}}});
  try {
    const found = await bridge.detectAgents();
    assert.deepEqual(found.claude, ok);
    assert.equal(found.codex.usable, false); assert.match(found.codex.reason!, /app-server hỏng/);
    assert.equal(found.antigravity.usable, false); assert.match(found.antigravity.reason!, /Quá thời gian/);
  } finally { await bridge.close(); await rm(root, {recursive: true, force: true, maxRetries: 5, retryDelay: 50}); }
});

test('agents work outside the folder that holds the token, and no other site can frame the page', async () => {
  const root = mkdtempSync(join(tmpdir(), 'bridge-apart-')), dataDir = join(root, 'data'), pageFile = join(root, 'index.html');
  mkdirSync(dataDir); writeFileSync(pageFile, '<!doctype html>ok');
  let cwd = '';
  const codex: AgentLink = {name: 'codex', sessions: async () => [], detect: async () => ({agent: 'codex', installed: true, login: 'subscription', usable: true}), run: async o => { cwd = o.cwd; return {status: 'failed'}; }};
  const s = await serveBridge({dataDir, links: {codex}, sources: () => ({[id]: source}), pageFile});
  try {
    s.bridge.createProject('p', 'P');
    await s.bridge.handover('p', {requestId: 'r', clipId: id, expectedRevision: 0, scope: {frames: [1], regions: {}, protect: {}}, structure: 'sync', mode: 'single', receive: 'review', instruction: 'x', steps: [{agent: 'codex', fallback: [], via: 'direct'}]});
    for (let i = 0; i < 100 && !cwd; i++) await new Promise(r => setTimeout(r, 10));
    assert.ok(cwd && relative(dataDir, cwd).startsWith('..'), cwd);
    for (const path of ['', 'index.html']) {
      const {headers} = await fetch(s.url + path);
      assert.equal(headers.get('x-frame-options'), 'DENY'); assert.match(headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
    }
  } finally { await s.close(); await rm(root, {recursive: true, force: true, maxRetries: 5, retryDelay: 50}); }
});
