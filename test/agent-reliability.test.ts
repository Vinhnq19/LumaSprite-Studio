import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises'; // rmSync ignores maxRetries on Windows with Node 22 and 24
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import type { AgentLink, AgentName, RunOptions } from '../src/node/bridge/agents.ts';
import { Bridge, type HandoverInput } from '../src/node/bridge/bridge.ts';
import { serveBridge } from '../src/node/bridge/http.ts';
import type { Job } from '../src/workbench/agent-edit/contract.ts';
import type { Source } from '../src/workbench/animation-edit.ts';

const projectId = 'reliability';
const color = 0x112233ff;
const source: Source = {
  id: 'Synth/Test',
  hash: 'h1',
  palette: [color],
  pixels: [[0, 0, 0, 0, color, 0, 0, 0, 0]],
  motion: {
    version: 1, name: 'Test', source: 'synth', pivot: [1, 2], canvas: [3, 3],
    duration: 100, count: 1, lockFeet: false,
    frames: [{ index: 0, ms: 100, dy: 0, contacts: [], joints: {} }],
  },
};

function fixture(t: TestContext, links: Partial<Record<AgentName, AgentLink>> = {}) {
  const root = mkdtempSync(join(tmpdir(), 'luma-reliability-'));
  const options = {
    dataDir: join(root, 'data'),
    workRoot: join(root, 'work'),
    sources: () => ({ [source.id]: source }),
    links,
  };
  mkdirSync(options.dataDir);
  mkdirSync(options.workRoot);
  const closers: (() => Promise<void>)[] = [];
  t.after(async () => {
    try {
      for (const close of closers.reverse()) await close();
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });
  return {
    open(overrides: Partial<typeof options & { maxRunning: number }> = {}) {
      const bridge = new Bridge({ ...options, ...overrides });
      closers.push(() => bridge.close());
      return bridge;
    },
    async serve() {
      const server = await serveBridge({ ...options, port: 0 });
      closers.push(() => server.close());
      return server;
    },
  };
}

function fakeLink(name: AgentName, run: AgentLink['run']): AgentLink {
  return {
    name,
    async detect() { return { agent: name, installed: true, login: 'subscription', usable: true }; },
    async sessions() { return []; },
    run,
  };
}

function completingLink(name: AgentName, beforeDone: (options: RunOptions) => void | Promise<void> = () => {}) {
  return fakeLink(name, async options => {
    const { prompt, onText } = options;
    await beforeDone(options);
    const jobId = /jobId: (job-[^\s]+)/.exec(prompt)?.[1];
    assert.ok(jobId, 'The direct agent prompt includes its job ID');
    onText?.(JSON.stringify({ jobId, seq: 1, type: 'done' }) + '\n');
    return { status: 'completed' };
  });
}

function handover(
  bridge: Bridge,
  steps: HandoverInput['steps'],
  mode: HandoverInput['mode'] = 'single',
  requestId = 'test-request',
) {
  return bridge.handover(projectId, {
    requestId, clipId: source.id, expectedRevision: 0,
    scope: { frames: [1], regions: {}, protect: {} },
    structure: 'sync', mode, receive: 'review', instruction: 'Test owner fallback', steps,
  });
}

function passToFallback(bridge: Bridge, stepId: string): Job {
  return bridge.passToFallback(projectId, stepId);
}

function done(jobId: string, seq = 1) {
  return { jobId, seq, type: 'done' };
}

function gate() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => { release = resolve; });
  return { promise, release };
}

async function waitFor(predicate: () => boolean) {
  const deadline = Date.now() + 4000;
  while (!predicate()) {
    assert.ok(Date.now() < deadline, 'Timed out waiting for bridge state');
    await sleep(15);
  }
}

test('owner fallback revokes the code and finishes the same candidate with its original batch', async t => {
  const calls: AgentName[] = [];
  let fallbackModel: string | undefined;
  const bridge = fixture(t, {
    claude: completingLink('claude', ({ model }) => {
      calls.push('claude');
      fallbackModel = model;
    }),
    antigravity: completingLink('antigravity', () => { calls.push('antigravity'); }),
  }).open();
  bridge.createProject(projectId, 'Reliability');
  const job = await handover(bridge, [
    { agent: 'codex', model: 'primary-model', via: 'code', fallback: ['claude', 'antigravity'] },
  ]);
  const step = job.steps[0];
  const issued = bridge.codeFor(projectId, step.id);
  const edits = [{ frame: 1, op: 'paint', color, points: [[0, 0]] }];
  assert.equal(bridge.submitCode(issued.code, [{ jobId: job.id, seq: 1, type: 'batch', edits }]).acceptedLines, 1);
  assert.equal(bridge.submitCode(issued.code, [done(job.id, 3)]).held, 1);
  assert.equal(bridge.store.getHeldLines(projectId, issued.attemptId).size, 1);
  const originalBatches = bridge.store.getCandidate(projectId, step.candidateId)!.batches;
  assert.equal(originalBatches.length, 1);

  assert.equal(passToFallback(bridge, step.id).id, job.id);
  assert.throws(() => passToFallback(bridge, step.id), { status: 400, code: 'NOT_CODE_STEP' });
  assert.throws(() => bridge.submitCode(issued.code, [done(job.id, 2)]), { code: 'STALE_CODE' });
  assert.equal(bridge.store.getHeldLines(projectId, issued.attemptId).size, 0);
  assert.equal(bridge.store.getCandidate(projectId, step.candidateId)?.state, 'receiving');
  await waitFor(() => bridge.store.getJob(projectId, job.id)?.steps[0].state === 'done');

  const finished = bridge.store.getJob(projectId, job.id)!;
  assert.equal(finished.state, 'waiting-owner');
  assert.equal(finished.steps[0].candidateId, step.candidateId);
  const [manual, fallback] = finished.steps[0].attempts;
  assert.equal(manual.id, issued.attemptId);
  assert.equal(manual.state, 'failed');
  assert.equal(manual.reasonCode, 'owner_fallback');
  assert.equal(fallback.agent, 'claude');
  assert.equal(fallback.state, 'done');
  assert.deepEqual(calls, ['claude']);
  assert.equal(fallbackModel, undefined);
  const candidate = bridge.store.getCandidate(projectId, step.candidateId)!;
  assert.equal(candidate.state, 'complete');
  assert.deepEqual(candidate.batches, originalBatches);
});

test('no fallback leaves the job, attempt and issued code usable', async t => {
  const bridge = fixture(t).open();
  bridge.createProject(projectId, 'Reliability');
  const job = await handover(bridge, [{ agent: 'codex', via: 'code', fallback: [] }]);
  const step = job.steps[0];
  const issued = bridge.codeFor(projectId, step.id);
  const before = bridge.store.getJob(projectId, job.id);

  assert.throws(() => passToFallback(bridge, step.id), { status: 409, code: 'NO_FALLBACK' });
  assert.deepEqual(bridge.store.getJob(projectId, job.id), before);
  assert.equal(bridge.fetchCode(issued.code).attemptId, issued.attemptId);
  assert.equal(bridge.submitCode(issued.code, [done(job.id)]).acceptedLines, 1);
});

test('owner fallback events carry the owner_fallback reason', async t => {
  const bridge = fixture(t).open();
  bridge.createProject(projectId, 'Reliability');
  const job = await handover(bridge, [{ agent: 'codex', via: 'code', fallback: ['claude'] }]);
  const step = job.steps[0];
  bridge.codeFor(projectId, step.id);
  passToFallback(bridge, step.id);

  const events = bridge.store.readEvents(projectId).filter(event =>
    event.stepId === step.id && ['attempt.failed', 'step.fallback'].includes(event.type),
  );
  assert.deepEqual(events.map(({ type, reasonCode }) => [type, reasonCode]), [
    ['attempt.failed', 'owner_fallback'],
    ['step.fallback', 'owner_fallback'],
  ]);
});

function submitRefusedEdits(bridge: Bridge, code: string, jobId: string) {
  const edits = [{ frame: 1, op: 'paint', color: 0xdeadbeff, points: [[0, 0]] }];
  const result = bridge.submitCode(code, [{ jobId, seq: 1, type: 'batch', edits }, done(jobId, 2)]);
  assert.equal(result.rejected, 1);
  assert.equal(result.acceptedLines, 1);
}

for (const mode of ['single', 'roles', 'parallel'] as const) {
  test(`a refused code submission in ${mode} mode waits for the owner's next action`, async t => {
    const calls: AgentName[] = [];
    const files = fixture(t, {
      claude: completingLink('claude', () => { calls.push('claude'); }),
      antigravity: completingLink('antigravity', () => { calls.push('antigravity'); }),
    });
    let bridge = files.open();
    bridge.createProject(projectId, 'Reliability');
    const steps: HandoverInput['steps'] = [{ agent: 'codex', via: 'code', fallback: ['claude'] }];
    if (mode !== 'single') {
      steps.push({ agent: 'antigravity', via: mode === 'roles' ? 'direct' : 'code', fallback: [] });
    }
    const job = await handover(bridge, steps, mode);
    const [step, sibling] = job.steps;
    const issued = bridge.codeFor(projectId, step.id);
    const siblingCode = mode === 'parallel' ? bridge.codeFor(projectId, sibling.id) : undefined;
    submitRefusedEdits(bridge, issued.code, job.id);
    if (mode === 'parallel') {
      await bridge.close();
      bridge = files.open();
    }

    const waiting = bridge.store.getJob(projectId, job.id)!;
    assert.equal(waiting.state, 'waiting-owner');
    assert.equal(waiting.steps[0].state, 'waiting-owner');
    const [refused] = waiting.steps[0].attempts;
    assert.equal(refused.state, 'failed');
    assert.equal(refused.reasonCode, 'no_valid_output');
    assert.ok(refused.rejection);
    assert.deepEqual(calls, []);
    assert.equal(bridge.store.readEvents(projectId).some(event => event.type === 'step.fallback'), false);
    assert.throws(() => bridge.fetchCode(issued.code), { code: 'STALE_CODE' });

    if (mode === 'single') {
      const retry = bridge.codeFor(projectId, step.id);
      assert.equal(bridge.submitCode(retry.code, [done(job.id)]).acceptedLines, 1);
    } else {
      passToFallback(bridge, step.id);
      if (siblingCode) {
        assert.equal(bridge.submitCode(siblingCode.code, [done(job.id)]).acceptedLines, 1);
      }
    }
    await waitFor(() => bridge.store.getJob(projectId, job.id)!.steps.every(s => s.state === 'done'));
    assert.equal(bridge.store.getJob(projectId, job.id)!.steps[0].attempts[0].reasonCode, 'no_valid_output');
    assert.equal(bridge.store.readEvents(projectId).filter(e => e.type === 'attempt.failed' && e.attemptId === refused.id).length, 1);
    assert.deepEqual(calls, mode === 'single' ? [] : mode === 'roles' ? ['claude', 'antigravity'] : ['claude']);
    assert.equal(bridge.store.getCandidate(projectId, step.candidateId)?.state, 'complete');
  });
}

test('restart restores an older stranded code step to waiting-owner', async t => {
  const files = fixture(t, { claude: completingLink('claude') });
  const first = files.open();
  first.createProject(projectId, 'Reliability');
  const job = await handover(first, [{ agent: 'codex', via: 'code', fallback: ['claude'] }]);
  const step = job.steps[0];
  const issued = first.codeFor(projectId, step.id);
  submitRefusedEdits(first, issued.code, job.id);
  const stranded = first.store.getJob(projectId, job.id)!;
  stranded.steps[0].state = 'waiting';
  first.store.saveJob(projectId, stranded);
  await first.close();

  const restarted = files.open();
  assert.equal(restarted.store.getJob(projectId, job.id)?.steps[0].state, 'waiting-owner');
  passToFallback(restarted, step.id);
  await waitFor(() => restarted.store.getJob(projectId, job.id)?.steps[0].state === 'done');
});

test('a refused code submission without a fallback still fails the job', async t => {
  const bridge = fixture(t).open();
  bridge.createProject(projectId, 'Reliability');
  const job = await handover(bridge, [{ agent: 'codex', via: 'code', fallback: [] }]);
  const step = job.steps[0];
  const issued = bridge.codeFor(projectId, step.id);
  submitRefusedEdits(bridge, issued.code, job.id);
  const failed = bridge.store.getJob(projectId, job.id)!;
  assert.equal(failed.state, 'failed');
  assert.equal(failed.steps[0].state, 'failed');
  assert.equal(failed.steps[0].attempts[0].reasonCode, 'no_valid_output');
});

test('a running direct step rejects owner fallback', async t => {
  const hold = gate();
  const bridge = fixture(t, { codex: completingLink('codex', () => hold.promise) }).open();
  bridge.createProject(projectId, 'Reliability');
  try {
    const job = await handover(bridge, [{ agent: 'codex', via: 'direct', fallback: ['claude'] }]);
    assert.equal(bridge.store.getJob(projectId, job.id)?.steps[0].state, 'running');
    assert.throws(() => passToFallback(bridge, job.steps[0].id), { status: 400, code: 'NOT_CODE_STEP' });
  } finally {
    hold.release();
  }
});

test('a finished code step rejects owner fallback', async t => {
  const bridge = fixture(t).open();
  bridge.createProject(projectId, 'Reliability');
  const job = await handover(bridge, [{ agent: 'codex', via: 'code', fallback: ['claude'] }]);
  const step = job.steps[0];
  const issued = bridge.codeFor(projectId, step.id);
  assert.equal(bridge.submitCode(issued.code, [done(job.id)]).acceptedLines, 1);
  assert.equal(bridge.store.getJob(projectId, job.id)?.steps[0].state, 'done');
  assert.throws(() => passToFallback(bridge, step.id), { status: 409, code: 'STEP_FINISHED' });
});

test('parallel owner fallback works before code issuance and leaves the sibling code active', async t => {
  const bridge = fixture(t, { claude: completingLink('claude') }).open();
  bridge.createProject(projectId, 'Reliability');
  const job = await handover(bridge, [
    { agent: 'codex', via: 'code', fallback: ['claude'] },
    { agent: 'antigravity', via: 'code', fallback: ['claude'] },
  ], 'parallel');
  const [step, sibling] = job.steps;
  const issued = bridge.codeFor(projectId, sibling.id);
  const switched = passToFallback(bridge, step.id);
  assert.equal(switched.state, 'running');
  assert.equal(switched.steps[1].state, 'waiting-owner');
  await waitFor(() => bridge.store.getJob(projectId, job.id)?.steps[0].state === 'done');
  assert.equal(bridge.fetchCode(issued.code).attemptId, issued.attemptId);
  assert.equal(bridge.store.getCandidate(projectId, sibling.candidateId)?.state, 'receiving');

  bridge.cancelJob(projectId, job.id);
  assert.throws(() => passToFallback(bridge, sibling.id), { status: 409, code: 'STEP_FINISHED' });
  assert.equal(bridge.store.getJob(projectId, job.id)?.state, 'cancelled');
});

test('roles restart after owner fallback preserves ordering and runs each direct role once', async t => {
  const occupySlot = fakeLink('codex', async ({ signal }) => {
    if (!signal?.aborted) {
      await new Promise<void>(resolve => signal!.addEventListener('abort', () => resolve(), { once: true }));
    }
    return { status: 'cancelled' };
  });
  const calls: AgentName[] = [];
  const finishFallback = gate();
  const files = fixture(t, {
    codex: occupySlot,
    claude: completingLink('claude', async () => {
      calls.push('claude');
      await finishFallback.promise;
    }),
    antigravity: completingLink('antigravity', () => { calls.push('antigravity'); }),
  });
  const first = files.open({ maxRunning: 1 });
  first.createProject(projectId, 'Reliability');
  try {
    // Keep the fallback queued so the restart happens before its first direct run.
    const blocker = await handover(first, [{ agent: 'codex', via: 'direct', fallback: [] }], 'single', 'block-slot');
    assert.equal(first.store.getJob(projectId, blocker.id)?.steps[0].state, 'running');
    const job = await handover(first, [
      { agent: 'codex', via: 'code', fallback: ['claude'] },
      { agent: 'antigravity', via: 'direct', fallback: [] },
    ], 'roles');
    const issued = first.codeFor(projectId, job.steps[0].id);
    passToFallback(first, job.steps[0].id);
    await first.close();
    assert.equal(calls.length, 0);

    const restarted = files.open({ maxRunning: 2 });
    assert.throws(() => restarted.fetchCode(issued.code), { code: 'STALE_CODE' });
    assert.throws(() => restarted.submitCode(issued.code, [done(job.id)]), { code: 'STALE_CODE' });
    await waitFor(() => calls.includes('claude'));
    assert.deepEqual(calls, ['claude']);
    const active = restarted.store.getJob(projectId, job.id)!;
    assert.equal(active.steps[0].state, 'running');
    assert.equal(active.steps[1].state, 'waiting');
    assert.equal(active.steps[1].attempts.length, 0);

    finishFallback.release();
    await waitFor(() => restarted.store.getJob(projectId, job.id)?.steps[1].state === 'done');
    const finished = restarted.store.getJob(projectId, job.id)!;
    assert.deepEqual(calls, ['claude', 'antigravity']);
    assert.deepEqual(finished.steps.map(s => s.state), ['done', 'done']);
    assert.deepEqual(finished.steps.map(s => s.attempts.map(a => a.agent)), [['codex', 'claude'], ['antigravity']]);
    assert.equal(finished.state, 'waiting-owner');
  } finally {
    finishFallback.release();
  }
});

test('POST fallback uses the neighbouring code route auth and returns { job }', async t => {
  const server = await fixture(t, { claude: completingLink('claude') }).serve();
  const { bridge } = server;
  bridge.createProject(projectId, 'Reliability');
  const job = await handover(bridge, [{ agent: 'codex', via: 'code', fallback: ['claude'] }]);
  const step = job.steps[0];
  const issued = bridge.codeFor(projectId, step.id);
  const post = (action: string, token?: string) => fetch(
    `${server.url}api/projects/${projectId}/steps/${step.id}/${action}`,
    { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {} },
  );
  for (const [token, status] of [
    [undefined, 401], [server.projectToken('other-project'), 403], [issued.code, 403],
  ] as const) {
    for (const action of ['code', 'fallback']) {
      const response = await post(action, token);
      assert.equal(response.status, status);
      await response.arrayBuffer();
    }
  }

  const response = await post('fallback', server.projectToken(projectId));
  const body = await response.json() as { job: Job };
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(Object.keys(body), ['job']);
  assert.equal(body.job.id, job.id);
  assert.equal(body.job.steps[0].id, step.id);
  assert.equal(body.job.steps[0].attempts[0].reasonCode, 'owner_fallback');
});
