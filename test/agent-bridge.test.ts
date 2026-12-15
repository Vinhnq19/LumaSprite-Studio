import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync,
} from 'node:fs';
import { request as httpRequest } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import type { AgentLink, AgentName, Detection, RunOptions, RunResult } from '../src/node/bridge/agents.ts';
import { Bridge } from '../src/node/bridge/bridge.ts';
import { serveBridge } from '../src/node/bridge/http.ts';
import { ensureBridge, probeBridge, tryAcquireExclusiveLock } from '../src/node/bridge/launch.ts';
import { buildPrompt } from '../src/node/bridge/prompt.ts';
import {
  assertProjectId, BridgeError, BridgeStore, containPath, defaultBridgeDataDir,
} from '../src/node/bridge/store.ts';
import type { Candidate, Composition, Job, Lesson, Scope, Snapshot } from '../src/workbench/agent-edit/contract.ts';
import { draftFor, replay, type Source } from '../src/workbench/animation-edit.ts';

const C1 = 0x112233ff;
const C2 = 0x445566ff;
const C3 = 0x778899ff;
const C4 = 0xaabbccff;

function makeSource(count = 4, id = 'Synth/Test'): Source {
  const w = 6;
  const h = 6;
  const pixels = Array.from({ length: count }, () => {
    const row = Array.from({ length: w * h }, () => 0);
    row[2 * w + 1] = C1;
    row[2 * w + 2] = C2;
    row[3 * w + 2] = C2;
    return row;
  });
  return {
    id,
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

function makeTempDirs(prefix = 'luma-bridge-test-') {
  const root = mkdtempSync(join(tmpdir(), prefix));
  const dataDir = join(root, 'data');
  const workRoot = join(root, 'work');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(workRoot, { recursive: true });
  return {
    root,
    dataDir,
    workRoot,
    cleanup: () => {
      try {
        rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      } catch {
        /* ignore Windows temp cleanup lock */
      }
    },
  };
}

interface FakeAgentCall {
  options: RunOptions;
}

function makeFakeLink(
  name: AgentName,
  handler: (options: RunOptions, callIndex: number) => Promise<RunResult>,
  opts: { sessions?: string[] | (() => Promise<string[]>); usable?: boolean } = {},
) {
  let detectCalls = 0;
  let runCalls = 0;
  let sessionCalls = 0;
  const calls: FakeAgentCall[] = [];
  const link: AgentLink = {
    name,
    async detect(): Promise<Detection> {
      detectCalls++;
      return {
        agent: name,
        installed: true,
        version: '1.0.0-test',
        login: opts.usable === false ? 'none' : 'subscription',
        usable: opts.usable !== false,
      };
    },
    async run(options: RunOptions): Promise<RunResult> {
      const idx = runCalls++;
      calls.push({ options });
      return handler(options, idx);
    },
    async sessions(): Promise<string[]> {
      sessionCalls++;
      if (typeof opts.sessions === 'function') return opts.sessions();
      return opts.sessions ?? [];
    },
  };
  return {
    link,
    calls,
    counts: () => ({ detectCalls, runCalls, sessionCalls }),
  };
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function waitFor(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await sleep(15);
  }
  throw Error('Hết thời gian chờ điều kiện kiểm thử');
}

function fullScope(frames: number[]): Scope {
  return { frames, regions: {}, protect: {} };
}

function rawHttpGet(
  port: number,
  path: string,
  headers: Record<string, string>,
): Promise<{ status: number; body: string }> {
  return new Promise((ok, fail) => {
    const req = httpRequest(
      { host: '127.0.0.1', port, path, method: 'GET', headers },
      res => {
        const chunks: Buffer[] = [];
        res.on('data', c => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on('end', () => ok({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
      },
    );
    req.on('error', fail);
    req.end();
  });
}

function runCli(args: string[]): Promise<string> {
  return new Promise((ok, fail) => {
    execFile(
      process.execPath,
      ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', ...args],
      { encoding: 'utf8', windowsHide: true },
      (err, stdout, stderr) => {
        if (err) {
          fail(Error(`${err.message}\n${stderr}`));
        } else {
          ok(stdout);
        }
      },
    );
  });
}

test('no agent called on start or open (all 3 links + detect); detect runs on request only; two projects isolated', async () => {
  const dirs = makeTempDirs();
  try {
    const srcA = makeSource(4, 'Clip/A');
    const srcB = makeSource(4, 'Clip/B');
    const fakeClaude = makeFakeLink('claude', async () => ({ status: 'completed' }));
    const fakeCodex = makeFakeLink('codex', async () => ({ status: 'completed' }));
    const fakeAgy = makeFakeLink('antigravity', async () => ({ status: 'completed' }));

    const srv = await serveBridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      links: { claude: fakeClaude.link, codex: fakeCodex.link, antigravity: fakeAgy.link },
      sources: (projectId): Record<string, Source> => (projectId === 'proj-a' ? { 'Clip/A': srcA } : { 'Clip/B': srcB }),
    });

    try {
      assert.deepEqual(fakeClaude.counts(), { detectCalls: 0, runCalls: 0, sessionCalls: 0 });
      assert.deepEqual(fakeCodex.counts(), { detectCalls: 0, runCalls: 0, sessionCalls: 0 });
      assert.deepEqual(fakeAgy.counts(), { detectCalls: 0, runCalls: 0, sessionCalls: 0 });

      srv.bridge.createProject('proj-a', 'Dự án A');
      srv.bridge.createProject('proj-b', 'Dự án B');
      srv.bridge.saveClip('proj-a', 'Clip/A', 0, [{ frame: 1, op: 'paint', color: C4, points: [[0, 0]] }]);
      srv.bridge.addLesson('proj-a', 'Giữ viền tối');

      // Opening both projects via HTTP and Bridge calls zero methods on any of the three links.
      const openA = await fetch(`${srv.url}api/projects/proj-a`, {
        headers: { Authorization: `Bearer ${srv.token}` },
      });
      assert.equal(openA.status, 200);
      const stateA = srv.bridge.getProjectState('proj-a');
      const stateB = srv.bridge.getProjectState('proj-b');
      assert.equal(stateA.clips['Clip/A'].revision, 1);
      assert.equal(Object.keys(stateB.clips).length, 0);
      assert.equal(stateB.lessons.length, 0);
      assert.deepEqual(fakeClaude.counts(), { detectCalls: 0, runCalls: 0, sessionCalls: 0 });
      assert.deepEqual(fakeCodex.counts(), { detectCalls: 0, runCalls: 0, sessionCalls: 0 });
      assert.deepEqual(fakeAgy.counts(), { detectCalls: 0, runCalls: 0, sessionCalls: 0 });

      // /api/agents calls detect() on request only.
      const agentsRes = await fetch(`${srv.url}api/agents`, {
        headers: { Authorization: `Bearer ${srv.token}` },
      });
      assert.equal(agentsRes.status, 200);
      assert.equal(fakeClaude.counts().detectCalls, 1);
      assert.equal(fakeCodex.counts().detectCalls, 1);
      assert.equal(fakeAgy.counts().detectCalls, 1);
    } finally {
      await srv.close();
    }
  } finally {
    dirs.cleanup();
  }
});

test('Fixes 4 & 5: two windows stale save, preview planKey catches unseen batches, accept/reject eligibility, undo/redo, approveArt', async () => {
  const dirs = makeTempDirs();
  try {
    const src = makeSource(3);
    let releaseAgent!: () => void;
    const gate = new Promise<void>(r => { releaseAgent = r; });

    const fakeClaude = makeFakeLink('claude', async ({ prompt, onText }) => {
      const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
      onText?.(JSON.stringify({
        jobId: m[1],
        seq: 1,
        type: 'batch',
        edits: [{ frame: 1, op: 'paint', color: C4, points: [[5, 5]] }],
      }) + '\n');
      await gate;
      onText?.(JSON.stringify({
        jobId: m[1],
        seq: 2,
        type: 'batch',
        edits: [{ frame: 1, op: 'paint', color: C4, points: [[5, 4]] }],
      }) + '\n');
      onText?.(JSON.stringify({ jobId: m[1], seq: 3, type: 'done' }) + '\n');
      return { status: 'completed', sessionId: 'sess-1' };
    });

    const bridge = new Bridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      links: { claude: fakeClaude.link },
      sources: () => ({ [src.id]: src }),
    });

    bridge.createProject('proj-1', 'Dự án 1');
    const c1 = bridge.saveClip('proj-1', src.id, 0, [{ frame: 1, op: 'paint', color: C3, points: [[0, 0]] }]);
    assert.equal(c1.revision, 1);

    assert.throws(
      () => bridge.saveClip('proj-1', src.id, 0, [{ frame: 1, op: 'paint', color: C4, points: [[0, 1]] }]),
      (err: unknown) => err instanceof BridgeError && err.status === 409,
    );

    const job = await bridge.handover('proj-1', {
      requestId: 'req-1',
      clipId: src.id,
      expectedRevision: 1,
      scope: fullScope([1, 2]),
      structure: 'sync',
      mode: 'single',
      receive: 'live',
      instruction: 'Vẽ thêm điểm nhấn',
      steps: [{ agent: 'claude', fallback: [], via: 'direct' }],
    });

    const candId = job.steps[0].candidateId;
    await waitFor(() => (bridge.store.getCandidate('proj-1', candId)?.batches.length ?? 0) === 1);

    // Fix 4: Preview while batch 1 arrived, before batch 2 arrives.
    const livePreview = bridge.preview('proj-1', candId);
    assert.equal(livePreview.kind, 'merge');

    // Fix 5: Live receiving candidate CANNOT be accepted or rejected until stopped.
    assert.throws(
      () => bridge.accept('proj-1', candId, 1, { take: 'clean' }, livePreview.planKey),
      (err: unknown) => err instanceof BridgeError && err.status === 409,
    );
    assert.throws(
      () => bridge.reject('proj-1', candId),
      (err: unknown) => err instanceof BridgeError && err.status === 409,
    );

    // Release batch 2 and complete job.
    releaseAgent();
    await waitFor(() => bridge.store.getJob('proj-1', job.id)?.state === 'waiting-owner');

    // Fix 4: Accepting with old planKey (from before batch 2 arrived) MUST fail with 409 and return a fresh plan!
    assert.throws(
      () => bridge.accept('proj-1', candId, 1, { take: 'clean' }, livePreview.planKey),
      (err: unknown) =>
        err instanceof BridgeError &&
        err.status === 409 &&
        err.code === 'STALE_PLAN' &&
        typeof (err.details as { planKey: string }).planKey === 'string' &&
        (err.details as { planKey: string }).planKey !== livePreview.planKey,
    );

    const plan1 = bridge.preview('proj-1', candId);
    assert.equal(plan1.kind, 'merge');
    assert.equal(plan1.plan.revision, 1);

    // Owner draws while preview is open -> revision becomes 2.
    bridge.saveClip('proj-1', src.id, 1, [
      { frame: 1, op: 'paint', color: C3, points: [[0, 0]] },
      { frame: 1, op: 'paint', color: C3, points: [[1, 0]] },
    ]);

    assert.throws(
      () => bridge.accept('proj-1', candId, 1, { take: 'clean' }, plan1.planKey),
      (err: unknown) => err instanceof BridgeError && err.status === 409,
    );

    const plan2 = bridge.preview('proj-1', candId);
    assert.equal(plan2.kind, 'merge');
    assert.equal(plan2.plan.revision, 2);

    const accepted = bridge.accept('proj-1', candId, 2, { take: 'clean' }, plan2.planKey);
    assert.equal(accepted.kind, 'merge');
    assert.equal(accepted.clip.revision, 3);
    assert.equal(replay(src, draftFor(src, accepted.clip.edits)).pixels[0][5 * 6 + 5], C4);
    assert.equal(replay(src, draftFor(src, accepted.clip.edits)).pixels[0][4 * 6 + 5], C4);

    // Fix 5: Already accepted candidate cannot be accepted or rejected again.
    assert.throws(
      () => bridge.accept('proj-1', candId, 3, { take: 'clean' }, plan2.planKey),
      (err: unknown) => err instanceof BridgeError && err.status === 409,
    );
    assert.throws(
      () => bridge.reject('proj-1', candId),
      (err: unknown) => err instanceof BridgeError && err.status === 409,
    );

    const approved = bridge.approveArt('proj-1', src.id, 3, 'Đạt');
    assert.equal(approved.artApproval?.revision, 3);

    const undone = bridge.undo('proj-1', src.id, bridge.getProjectState('proj-1').clips[src.id].revision);
    assert.equal(undone.revision, 4);
    assert.equal(undone.artApproval, undefined);
    assert.equal(replay(src, draftFor(src, undone.edits)).pixels[0][5 * 6 + 5], 0);

    const redone = bridge.redo('proj-1', src.id, bridge.getProjectState('proj-1').clips[src.id].revision);
    assert.equal(redone.revision, 5);
    assert.equal(replay(src, draftFor(src, redone.edits)).pixels[0][5 * 6 + 5], C4);
  } finally {
    dirs.cleanup();
  }
});

test('Fixes 1, 2, 3: listSessions preserves concurrent saves; handover re-checks revision after async sessions; requestId survives crash', async () => {
  const dirs = makeTempDirs();
  try {
    const src = makeSource(3);
    let releaseSessions!: () => void;
    let sessionsGate = new Promise<void>(r => { releaseSessions = r; });

    const fakeClaude = makeFakeLink(
      'claude',
      async ({ prompt, onText }) => {
        const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
        onText?.(JSON.stringify({ jobId: m[1], seq: 1, type: 'done' }) + '\n');
        return { status: 'completed', sessionId: 'sess-live' };
      },
      {
        sessions: async () => {
          await sessionsGate;
          return ['sess-from-link'];
        },
      },
    );

    const bridge = new Bridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      links: { claude: fakeClaude.link },
      sources: () => ({ [src.id]: src }),
    });

    const proj = bridge.createProject('proj-sync', 'Sync');

    // Fix 1: Concurrent save to project.json while listSessions is awaiting link.sessions().
    const listPromise = bridge.listSessions('proj-sync', 'claude');
    const mutated = bridge.store.requireProject('proj-sync');
    mutated.sessions.codex = 'codex-concurrent-sess';
    bridge.store.saveProject(mutated);
    releaseSessions();

    const listed = await listPromise;
    assert.equal(listed.includes('sess-from-link'), true);
    assert.equal(bridge.store.requireProject('proj-sync').sessions.codex, 'codex-concurrent-sess');

    // Fix 3: Clip revision bumps during async link.sessions() inside handover -> must reject 409!
    const fakeClaudeAsync = makeFakeLink(
      'claude',
      async ({ prompt, onText }) => {
        const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
        onText?.(JSON.stringify({ jobId: m[1], seq: 1, type: 'done' }) + '\n');
        return { status: 'completed', sessionId: 'sess-live' };
      },
      {
        sessions: async () => {
          await sessionsGate;
          return ['sess-async-only'];
        },
      },
    );
    const bridgeAsync = new Bridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      links: { claude: fakeClaudeAsync.link },
      sources: () => ({ [src.id]: src }),
    });
    sessionsGate = new Promise<void>(r => { releaseSessions = r; });
    const handoverPromise = bridgeAsync.handover('proj-sync', {
      requestId: 'req-stale-during-async',
      clipId: src.id,
      expectedRevision: 0,
      scope: fullScope([1]),
      structure: 'sync',
      mode: 'single',
      receive: 'review',
      instruction: 'Kiểm phiên bản sau await',
      steps: [{ agent: 'claude', sessionId: 'sess-async-only', fallback: [], via: 'direct' }],
    });
    // Owner saves clip while handover is waiting on link.sessions().
    bridgeAsync.saveClip('proj-sync', src.id, 0, [{ frame: 1, op: 'paint', color: C4, points: [[0, 0]] }]);
    releaseSessions();
    await assert.rejects(
      () => handoverPromise,
      (err: unknown) => err instanceof BridgeError && err.status === 409,
    );
    await bridgeAsync.close();

    // Fix 2: Crash after saveJob before project.requestJobs was updated -> requestId in job file preserves deduplication across restart.
    sessionsGate = Promise.resolve();
    const job = await bridge.handover('proj-sync', {
      requestId: 'req-crash-dedup',
      clipId: src.id,
      expectedRevision: 1,
      scope: fullScope([1]),
      structure: 'sync',
      mode: 'single',
      receive: 'review',
      instruction: 'Giữ chống trùng qua crash',
      steps: [{ agent: 'claude', fallback: [], via: 'direct' }],
    });
    await waitFor(() => bridge.store.getJob('proj-sync', job.id)?.state === 'waiting-owner');

    // Simulate crash that wiped project.requestJobs before project.json was flushed.
    const wipeProj = bridge.store.requireProject('proj-sync');
    delete wipeProj.requestJobs['req-crash-dedup'];
    bridge.store.saveProject(wipeProj);

    const restarted = new Bridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      links: { claude: fakeClaude.link },
      sources: () => ({ [src.id]: src }),
    });
    const dedupJob = await restarted.handover('proj-sync', {
      requestId: 'req-crash-dedup',
      clipId: src.id,
      expectedRevision: 1,
      scope: fullScope([1]),
      structure: 'sync',
      mode: 'single',
      receive: 'review',
      instruction: 'Giữ chống trùng qua crash',
      steps: [{ agent: 'claude', fallback: [], via: 'direct' }],
    });
    assert.equal(dedupJob.id, job.id);
    assert.equal(fakeClaude.counts().runCalls, 1);
    assert.ok(proj);
  } finally {
    dirs.cleanup();
  }
});

test('same requestId twice, wrong inputs, path tricks, junction escape, HTTP auth & host/origin/size checks', async () => {
  const dirs = makeTempDirs();
  try {
    const src = makeSource(3);
    const outsideDir = join(dirs.root, 'outside');
    mkdirSync(outsideDir, { recursive: true });
    writeFileSync(join(outsideDir, 'secret.txt'), 'nope', 'utf8');

    const fakeClaude = makeFakeLink(
      'claude',
      async ({ prompt, onText }) => {
        const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
        onText?.(JSON.stringify({ jobId: m[1], seq: 1, type: 'done' }) + '\n');
        return { status: 'completed', sessionId: 'known-link-sess' };
      },
      { sessions: ['known-link-sess'] },
    );

    const pageFile = join(dirs.root, 'index.html');
    writeFileSync(pageFile, '<!doctype html><html><body>Bridge UI</body></html>', 'utf8');

    const srv = await serveBridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      links: { claude: fakeClaude.link },
      sources: () => ({ [src.id]: src }),
      pageFile,
    });

    try {
      srv.bridge.createProject('proj-a', 'A');
      srv.bridge.createProject('proj-b', 'B');

      for (const badId of ['../etc', 'A', 'proj/a', 'proj\\a', 'a'.repeat(65), '']) {
        assert.throws(() => assertProjectId(badId), (err: unknown) => err instanceof BridgeError);
      }

      const linkPath = join(dirs.dataDir, 'proj-a', 'escape');
      symlinkSync(outsideDir, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
      assert.throws(
        () => containPath(dirs.dataDir, 'proj-a', 'escape', 'secret.txt'),
        (err: unknown) => err instanceof BridgeError && err.status === 403,
      );

      const handoverBody = {
        requestId: 'req-dup-1',
        clipId: src.id,
        expectedRevision: 0,
        scope: fullScope([1]),
        structure: 'sync' as const,
        mode: 'single' as const,
        receive: 'review' as const,
        instruction: 'Sửa khung 1',
        steps: [{ agent: 'claude' as const, sessionId: 'known-link-sess', fallback: [], via: 'direct' as const }],
      };
      const [j1, j2] = await Promise.all([
        srv.bridge.handover('proj-a', handoverBody),
        srv.bridge.handover('proj-a', handoverBody),
      ]);
      assert.equal(j1.id, j2.id);
      const j3 = await srv.bridge.handover('proj-a', handoverBody);
      assert.equal(j3.id, j1.id);
      await waitFor(() => srv.bridge.store.getJob('proj-a', j1.id)?.state === 'waiting-owner');
      assert.equal(fakeClaude.counts().runCalls, 1);

      await assert.rejects(() => srv.bridge.handover('proj-a', {
        ...handoverBody,
        requestId: 'req-bad-clip',
        clipId: 'No/Clip',
      }), /clip/);
      await assert.rejects(() => srv.bridge.handover('proj-a', {
        ...handoverBody,
        requestId: 'req-bad-rev',
        expectedRevision: 99,
      }), /phiên bản/i);
      await assert.rejects(() => srv.bridge.handover('proj-a', {
        ...handoverBody,
        requestId: 'req-empty-scope',
        scope: fullScope([]),
      }), /rỗng/);
      await assert.rejects(() => srv.bridge.handover('proj-a', {
        ...handoverBody,
        requestId: 'req-big-instr',
        instruction: 'x'.repeat(65 * 1024),
      }), /64 KB/);
      await assert.rejects(() => srv.bridge.handover('proj-a', {
        ...handoverBody,
        requestId: 'req-big-chat',
        sharedChat: 'y'.repeat(65 * 1024),
      }), /64 KB/);
      await assert.rejects(() => srv.bridge.handover('proj-a', {
        ...handoverBody,
        requestId: 'req-dup-fb',
        steps: [{ agent: 'claude', fallback: ['codex', 'codex'], via: 'direct' }],
      }), /lặp/);
      await assert.rejects(() => srv.bridge.handover('proj-a', {
        ...handoverBody,
        requestId: 'req-bad-sess',
        steps: [{ agent: 'claude', sessionId: 'unknown-sess', fallback: [], via: 'direct' }],
      }), /Phiên/);

      const pageRes = await fetch(srv.url);
      assert.equal(pageRes.status, 200);
      assert.match(await pageRes.text(), /Bridge UI/);

      const unauth = await fetch(`${srv.url}api/projects/proj-a`);
      assert.equal(unauth.status, 401);

      const tokA = srv.projectToken('proj-a');
      const okA = await fetch(`${srv.url}api/projects/proj-a`, {
        headers: { Authorization: `Bearer ${tokA}` },
      });
      assert.equal(okA.status, 200);

      const crossB = await fetch(`${srv.url}api/projects/proj-b`, {
        headers: { Authorization: `Bearer ${tokA}` },
      });
      assert.equal(crossB.status, 403);

      const mainOnly = await fetch(`${srv.url}api/projects`, {
        headers: { Authorization: `Bearer ${tokA}` },
      });
      assert.equal(mainOnly.status, 403);

      const badHost = await rawHttpGet(srv.port, '/api/health', {
        Host: 'evil.example:80',
        Authorization: `Bearer ${srv.token}`,
      });
      assert.equal(badHost.status, 403);

      const badOrigin = await fetch(`${srv.url}api/health`, {
        headers: {
          Authorization: `Bearer ${srv.token}`,
          Origin: 'http://evil.example',
        },
      });
      assert.equal(badOrigin.status, 403);

      const bigBody = await fetch(`${srv.url}api/projects/proj-a/lessons`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokA}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: 'z'.repeat(1024 * 1024 + 100) }),
      });
      assert.equal(bigBody.status, 413);
    } finally {
      await srv.close();
    }
  } finally {
    dirs.cleanup();
  }
});

test('Fix 17: via code SHA-256 only, submit quarantines lines beyond done & reports exact counts', async () => {
  const dirs = makeTempDirs();
  try {
    const src = makeSource(3);
    const srv = await serveBridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      links: {},
      sources: () => ({ [src.id]: src }),
    });

    try {
      srv.bridge.createProject('proj-c', 'Code Project');

      const job = await srv.bridge.handover('proj-c', {
        requestId: 'req-code-1',
        clipId: src.id,
        expectedRevision: 0,
        scope: fullScope([1]),
        structure: 'sync',
        mode: 'single',
        receive: 'review',
        instruction: 'Sửa bằng mã',
        steps: [{ agent: 'codex', fallback: [], via: 'code' }],
      });

      const step = job.steps[0];
      const issued = srv.bridge.codeFor('proj-c', step.id);

      const codesDisk = readFileSync(join(dirs.dataDir, 'proj-c', 'codes.json'), 'utf8');
      assert.equal(codesDisk.includes(issued.code), false);

      const forbiddenProj = await fetch(`${srv.url}api/projects/proj-c`, {
        headers: { Authorization: `Bearer ${issued.code}` },
      });
      assert.equal(forbiddenProj.status, 403);

      const fetchRes = await fetch(`${srv.url}api/codes/fetch`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${issued.code}`,
          'Content-Type': 'application/json',
        },
        body: '{}',
      });
      assert.equal(fetchRes.status, 200);
      const fetched = (await fetchRes.json()) as { prompt: string; attemptId: string };
      assert.equal(fetched.attemptId, issued.attemptId);

      // Issue a second code -> first code is revoked.
      const issued2 = srv.bridge.codeFor('proj-c', step.id);
      const staleSubmit = await fetch(`${srv.url}api/codes/submit`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${issued.code}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: JSON.stringify({ jobId: job.id, seq: 1, type: 'done' }) }),
      });
      assert.equal(staleSubmit.status, 403);

      const wrongTarget = await fetch(`${srv.url}api/codes/submit`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${issued2.code}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attemptId: issued.attemptId,
          text: JSON.stringify({ jobId: job.id, seq: 1, type: 'done' }),
        }),
      });
      assert.equal(wrongTarget.status, 403);

      // Submit batch seq 1, duplicate seq 1, bad batch seq 2 (rejected), held seq 5 (beyond done), done seq 3, trailing seq 4 (quarantined).
      const okSubmit = await fetch(`${srv.url}api/codes/submit`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${issued2.code}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: [
            JSON.stringify({ jobId: job.id, seq: 1, type: 'batch', edits: [{ frame: 1, op: 'paint', color: C4, points: [[0, 0]] }] }),
            JSON.stringify({ jobId: job.id, seq: 1, type: 'batch', edits: [{ frame: 1, op: 'paint', color: C3, points: [[0, 0]] }] }),
            JSON.stringify({ jobId: job.id, seq: 2, type: 'batch', edits: [{ frame: 1, op: 'paint', color: 0xdeadbeff, points: [[1, 1]] }] }),
            JSON.stringify({ jobId: job.id, seq: 5, type: 'batch', edits: [{ frame: 1, op: 'paint', color: C3, points: [[5, 5]] }] }),
            JSON.stringify({ jobId: job.id, seq: 3, type: 'done' }),
            JSON.stringify({ jobId: job.id, seq: 4, type: 'batch', edits: [{ frame: 1, op: 'paint', color: C3, points: [[4, 4]] }] }),
          ].join('\n'),
        }),
      });
      assert.equal(okSubmit.status, 200);
      const submitBody = (await okSubmit.json()) as {
        acceptedLines: number;
        held: number;
        duplicate: number;
        rejected: number;
        quarantined: number;
        candidateState: string;
        jobState: string;
      };
      // Accepted: seq 1 (batch) + seq 3 (done) = 2. seq 2 rejected, seq 1 dup, seq 5 held then quarantined on done, seq 4 quarantined after done.
      assert.equal(submitBody.acceptedLines, 2);
      assert.equal(submitBody.duplicate, 1);
      assert.equal(submitBody.rejected, 1);
      assert.equal(submitBody.held, 1);
      assert.equal(submitBody.quarantined, 2);
      assert.equal(submitBody.candidateState, 'complete');
      assert.equal(submitBody.jobState, 'waiting-owner');

      const cand = srv.bridge.store.getCandidate('proj-c', step.candidateId)!;
      assert.equal(cand.batches.length, 1);
      assert.deepEqual(cand.batches[0].edits, [{ frame: 1, op: 'paint', color: C4, points: [[0, 0]] }]);

      // Reuse after finalization -> 403.
      const reuse = await fetch(`${srv.url}api/codes/submit`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${issued2.code}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: JSON.stringify({ jobId: job.id, seq: 6, type: 'done' }) }),
      });
      assert.equal(reuse.status, 403);
    } finally {
      await srv.close();
    }
  } finally {
    dirs.cleanup();
  }
});

test('Fixes 7 & 8: restart from real persisted states (running->fallback, done-before-exit->finalized, outstanding code stays valid, queued role continues)', async () => {
  const dirs = makeTempDirs();
  try {
    const src = makeSource(3);

    // Phase 1: Run real bridge instances up to real persisted states, then simulate abrupt crash (no clean finish).
    let step1DoneGate!: () => void;
    const step1Started = new Promise<void>(r => { step1DoneGate = r; });

    const b1 = new Bridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      links: {
        claude: makeFakeLink('claude', async ({ prompt }) => {
          if (prompt.includes('Crash mid-run')) {
            step1DoneGate();
            await new Promise(() => {}); // Never returns (simulates process dying mid-run)
          }
          return { status: 'completed' };
        }).link,
      },
      sources: () => ({ [src.id]: src }),
    });

    b1.createProject('proj-r', 'Restart');

    // Job A: real running direct attempt crashed mid-run.
    const jobRunning = await b1.handover('proj-r', {
      requestId: 'req-crash-running',
      clipId: src.id,
      expectedRevision: 0,
      scope: fullScope([1]),
      structure: 'sync',
      mode: 'single',
      receive: 'review',
      instruction: 'Crash mid-run',
      steps: [{ agent: 'claude', fallback: ['codex'], via: 'direct' }],
    });
    await step1Started;
    // Persist a batch from the running attempt before crash.
    const runningAttId = b1.store.getJob('proj-r', jobRunning.id)!.steps[0].attempts[0].id;
    b1.receive(runningAttId, {
      jobId: jobRunning.id,
      seq: 1,
      type: 'batch',
      edits: [{ frame: 1, op: 'paint', color: C3, points: [[0, 0]] }],
    });

    // Job B: roles job where step 1 persisted attempt.state='done' while step.state was still 'running', and step 2 is queued 'waiting'.
    const store = b1.store;
    const snapB: Snapshot = {
      version: 1,
      id: 'snap-b',
      projectId: 'proj-r',
      clipId: src.id,
      draft: draftFor(src, []),
      revision: 0,
      stateHash: 'hb',
      scope: fullScope([1, 2]),
      structure: 'sync',
    };
    const candB: Candidate = {
      id: 'cand-b',
      jobId: 'job-b',
      snapshotId: 'snap-b',
      batches: [{
        attemptId: 'att-b1',
        seq: 1,
        by: 'claude',
        edits: [{ frame: 1, op: 'paint', color: C3, points: [[3, 3]] }],
      }],
      state: 'receiving',
    };
    const jobB: Job = {
      id: 'job-b',
      projectId: 'proj-r',
      snapshotId: 'snap-b',
      mode: 'roles',
      receive: 'review',
      instruction: 'Done before exit + queued role',
      steps: [
        {
          via: 'direct',
          id: 'step-b1',
          agent: 'claude',
          fallback: [],
          candidateId: 'cand-b',
          attempts: [{ id: 'att-b1', agent: 'claude', state: 'done', nextSeq: 3 }],
          state: 'running',
        },
        {
          via: 'direct',
          id: 'step-b2',
          agent: 'codex',
          fallback: [],
          candidateId: 'cand-b',
          attempts: [],
          state: 'waiting',
        },
      ],
      state: 'running',
      createdAt: new Date().toISOString(),
    };
    store.saveSnapshot('proj-r', snapB);
    store.saveCandidate('proj-r', candB);
    store.saveJob('proj-r', jobB);

    // Job C: real via:'code' attempt with issued code and out-of-order seq 2 persisted before restart!
    const jobCode = await b1.handover('proj-r', {
      requestId: 'req-code-restart',
      clipId: src.id,
      expectedRevision: 0,
      scope: fullScope([1]),
      structure: 'sync',
      mode: 'single',
      receive: 'review',
      instruction: 'Manual code across restart',
      steps: [{ agent: 'antigravity', fallback: [], via: 'code' }],
    });
    const issued = b1.codeFor('proj-r', jobCode.steps[0].id);
    b1.receive(issued.attemptId, {
      jobId: jobCode.id,
      seq: 2,
      type: 'batch',
      edits: [{ frame: 1, op: 'paint', color: C4, points: [[5, 5]] }],
    });

    // Phase 2: Start fresh Bridge on the persisted dataDir!
    const fakeClaude2 = makeFakeLink('claude', async () => ({ status: 'completed' }));
    let codexPrompts: string[] = [];
    const fakeCodex2 = makeFakeLink('codex', async ({ prompt, onText }) => {
      codexPrompts.push(prompt);
      const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
      onText?.(JSON.stringify({
        jobId: m[1],
        seq: 1,
        type: 'batch',
        edits: [{ frame: 1, op: 'paint', color: C4, points: [[1, 0]] }],
      }) + '\n');
      onText?.(JSON.stringify({ jobId: m[1], seq: 2, type: 'done' }) + '\n');
      return { status: 'completed', sessionId: 'codex-s1' };
    });

    const b2 = new Bridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      links: { claude: fakeClaude2.link, codex: fakeCodex2.link },
      sources: () => ({ [src.id]: src }),
    });

    await waitFor(() =>
      b2.store.getJob('proj-r', jobRunning.id)?.state === 'waiting-owner' &&
      b2.store.getJob('proj-r', 'job-b')?.state === 'waiting-owner',
    );

    // Fix 8: Claude was NEVER rerun for job-b (step-b1 finalized as done), and queued step-b2 ran on Codex!
    assert.equal(fakeClaude2.counts().runCalls, 0);
    assert.equal(fakeCodex2.counts().runCalls, 2); // 1 for jobRunning fallback, 1 for job-b step 2
    const recB = b2.store.getJob('proj-r', 'job-b')!;
    assert.equal(recB.steps[0].state, 'done');
    assert.equal(recB.steps[0].attempts.length, 1);
    assert.equal(recB.steps[1].state, 'done');
    const candBAfter = b2.store.getCandidate('proj-r', 'cand-b')!;
    assert.equal(candBAfter.batches.length, 2);

    const recRun = b2.store.getJob('proj-r', jobRunning.id)!;
    assert.equal(recRun.steps[0].attempts[0].state, 'failed');
    assert.equal(recRun.steps[0].attempts[0].error, 'Mất tiến trình');
    assert.equal(recRun.steps[0].attempts[1].agent, 'codex');

    // Fix 7: Job C manual attempt stays waiting-owner, code stays valid, held seq 2 drains when seq 1 + done submitted!
    const recCode = b2.store.getJob('proj-r', jobCode.id)!;
    assert.equal(recCode.state, 'waiting-owner');
    assert.equal(recCode.steps[0].attempts[0].state, 'waiting-owner');
    assert.equal(recCode.steps[0].attempts[0].nextSeq, 1);
    const submitRes = b2.submitCode(issued.code, [
      { jobId: jobCode.id, seq: 1, type: 'batch', edits: [{ frame: 1, op: 'paint', color: C3, points: [[4, 4]] }] },
      { jobId: jobCode.id, seq: 3, type: 'done' },
    ]);
    assert.equal(submitRes.acceptedLines, 3); // seq 1 + drained seq 2 + seq 3 done
    assert.equal(submitRes.candidateState, 'complete');
    assert.equal(b2.store.getCandidate('proj-r', jobCode.steps[0].candidateId)!.batches.length, 2);
  } finally {
    dirs.cleanup();
  }
});

test('Fix 20 & strengthened roles: close windows during 3-step roles job; step 2 prompt holds step 1 pixels; auto-idle fires without armIdle', async () => {
  const dirs = makeTempDirs();
  try {
    const src = makeSource(3);
    let releaseStep1!: () => void;
    const step1Gate = new Promise<void>(r => { releaseStep1 = r; });

    const seenPrompts: string[] = [];
    const fakeClaude = makeFakeLink('claude', async ({ prompt, onText }) => {
      seenPrompts.push(prompt);
      const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
      await step1Gate;
      // Paint (0,0) with C4 on frame 1 -> must appear in step 2's character grid!
      onText?.(JSON.stringify({
        jobId: m[1],
        seq: 1,
        type: 'batch',
        edits: [{ frame: 1, op: 'paint', color: C4, points: [[0, 0]] }],
      }) + '\n');
      onText?.(JSON.stringify({ jobId: m[1], seq: 2, type: 'done' }) + '\n');
      return { status: 'completed', sessionId: 'c1' };
    });
    const fakeCodex = makeFakeLink('codex', async ({ prompt, onText }) => {
      seenPrompts.push(prompt);
      const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
      onText?.(JSON.stringify({
        jobId: m[1],
        seq: 1,
        type: 'batch',
        edits: [{ frame: 1, op: 'paint', color: C3, points: [[1, 0]] }],
      }) + '\n');
      onText?.(JSON.stringify({ jobId: m[1], seq: 2, type: 'done' }) + '\n');
      return { status: 'completed', sessionId: 'x1' };
    });
    const fakeAgy = makeFakeLink('antigravity', async ({ prompt, onText }) => {
      seenPrompts.push(prompt);
      const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
      onText?.(JSON.stringify({
        jobId: m[1],
        seq: 1,
        type: 'batch',
        edits: [{ frame: 2, op: 'paint', color: C4, points: [[0, 1]] }],
      }) + '\n');
      onText?.(JSON.stringify({ jobId: m[1], seq: 2, type: 'done' }) + '\n');
      return { status: 'completed', sessionId: 'a1' };
    });

    let shutdownCalled = false;
    const srv = await serveBridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      links: { claude: fakeClaude.link, codex: fakeCodex.link, antigravity: fakeAgy.link },
      sources: () => ({ [src.id]: src }),
      idleGraceMs: 60,
      onShutdown: () => { shutdownCalled = true; },
    });

    try {
      srv.bridge.createProject('proj-idle', 'Idle');

      const streamCtrl = new AbortController();
      const evRes = await fetch(`${srv.url}api/projects/proj-idle/events`, {
        headers: { Authorization: `Bearer ${srv.token}` },
        signal: streamCtrl.signal,
      });
      assert.equal(evRes.status, 200);
      const reader = evRes.body!.getReader();
      const firstChunk = await reader.read();
      assert.match(new TextDecoder().decode(firstChunk.value), /"type":"connected"/);

      const job = await srv.bridge.handover('proj-idle', {
        requestId: 'req-roles-1',
        clipId: src.id,
        expectedRevision: 0,
        scope: fullScope([1, 2]),
        structure: 'sync',
        mode: 'roles',
        receive: 'auto',
        instruction: 'Phân vai 3 bước',
        steps: [
          { agent: 'claude', role: 'phác thảo', fallback: [], via: 'direct' },
          { agent: 'codex', role: 'tô bóng', fallback: [], via: 'direct' },
          { agent: 'antigravity', role: 'viền', fallback: [], via: 'direct' },
        ],
      });

      await waitFor(() => fakeClaude.counts().runCalls === 1);
      streamCtrl.abort();
      await sleep(100);
      assert.equal(shutdownCalled, false);

      releaseStep1();
      // Idle triggers automatically without calling armIdle()!
      await waitFor(() => shutdownCalled, 4000);

      const diskStore = new BridgeStore(dirs.dataDir);
      const doneJob = diskStore.getJob('proj-idle', job.id)!;
      assert.equal(doneJob.state, 'done');
      assert.equal(doneJob.steps.every(s => s.state === 'done'), true);

      // Step 2 prompt must contain step 1's actual pixel at (0,0) for C4 in Frame 1 grid row 0.
      const c4KeyMatch = new RegExp(`([^\\s])=${C4}`).exec(seenPrompts[1]);
      assert.ok(c4KeyMatch);
      const f1Section = seenPrompts[1].split('### Frame 1 [EDITABLE]')[1].split('### Frame 2')[0];
      const gridLines = f1Section.trim().split('\n').slice(2); // skip frame header & `joints: ...`
      assert.equal(gridLines[0][0], c4KeyMatch[1]);
      assert.match(seenPrompts[1], /acceptedBatchesSoFar: 1/);
      assert.match(seenPrompts[2], /acceptedBatchesSoFar: 2/);
    } finally {
      await srv.close();
    }
  } finally {
    dirs.cleanup();
  }
});

test('Fixes 10, 11, 14 & strengthened: fallback model/prompt, late msg during active fallback, gap vs missing done apart, unexpected cancel fallback, cancel ordering', async () => {
  const dirs = makeTempDirs();
  try {
    const src = makeSource(3);
    let agyStartedGate!: () => void;
    const agyStarted = new Promise<void>(r => { agyStartedGate = r; });
    let releaseAgy!: () => void;
    const agyHold = new Promise<void>(r => { releaseAgy = r; });

    let bridge!: Bridge;
    let cancelSignalAbortedDuringSave = false;
    let cancelPersistedWhenAborted = false;
    let cancelEventsPublishedWhenAborted = false;

    const fakeClaude = makeFakeLink('claude', async ({ prompt, onText }) => {
      const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
      onText?.(JSON.stringify({
        jobId: m[1],
        seq: 1,
        type: 'batch',
        edits: [{ frame: 1, op: 'paint', color: C3, points: [[0, 0]] }],
      }) + '\n');
      onText?.(JSON.stringify({ jobId: m[1], seq: 2, type: 'done' }) + '\n');
      return { status: 'completed', sessionId: 'c-s1' };
    });

    const fakeCodex = makeFakeLink('codex', async ({ prompt, signal, onText }) => {
      const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
      if (prompt.includes('Phân vai lỗi bước 2')) {
        onText?.(JSON.stringify({
          jobId: m[1],
          seq: 1,
          type: 'batch',
          edits: [{ frame: 1, op: 'paint', color: C3, points: [[2, 0]] }],
        }) + '\n');
        return { status: 'failed', error: 'Codex crashed' };
      }
      if (prompt.includes('Agent tự hủy')) {
        return { status: 'cancelled', error: 'unexpected cancel' };
      }
      if (prompt.includes('Thiếu done riêng')) {
        // Sequential seq 1, seq 2, NO done.
        onText?.(JSON.stringify({ jobId: m[1], seq: 1, type: 'batch', edits: [{ frame: 1, op: 'paint', color: C4, points: [[4, 4]] }] }) + '\n');
        onText?.(JSON.stringify({ jobId: m[1], seq: 2, type: 'batch', edits: [{ frame: 1, op: 'paint', color: C4, points: [[4, 5]] }] }) + '\n');
        return { status: 'completed' };
      }
      if (prompt.includes('Kẹt khoảng trống riêng')) {
        // Out-of-order seq 1, seq 3 (gap at seq 2), plus done at seq 4 -> unclosed gap!
        onText?.(JSON.stringify({ jobId: m[1], seq: 1, type: 'batch', edits: [{ frame: 1, op: 'paint', color: C4, points: [[4, 4]] }] }) + '\n');
        onText?.(JSON.stringify({ jobId: m[1], seq: 3, type: 'batch', edits: [{ frame: 1, op: 'paint', color: C4, points: [[5, 5]] }] }) + '\n');
        onText?.(JSON.stringify({ jobId: m[1], seq: 4, type: 'done' }) + '\n');
        return { status: 'completed' };
      }
      if (prompt.includes('Hết hạn mức')) {
        onText?.(JSON.stringify({ jobId: m[1], seq: 1, type: 'batch', edits: [{ frame: 1, op: 'paint', color: C4, points: [[0, 0]] }] }) + '\n');
        return { status: 'quota', error: '429' };
      }
      if (prompt.includes('Hủy chủ động')) {
        await new Promise<void>(resolve => {
          signal?.addEventListener('abort', () => {
            cancelSignalAbortedDuringSave = true;
            const diskJob = bridge.store.getJob('proj-f', m[1]);
            cancelPersistedWhenAborted = diskJob?.state === 'cancelled';
            cancelEventsPublishedWhenAborted = bridge.store.readEvents('proj-f').some(
              e => e.jobId === m[1] && e.type === 'job.cancelled',
            );
            resolve();
          }, { once: true });
        });
        return { status: 'cancelled' };
      }
      return { status: 'completed' };
    });

    const fakeAgy = makeFakeLink('antigravity', async ({ prompt, onText }) => {
      const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
      if (prompt.includes('Phân vai lỗi bước 2')) {
        agyStartedGate();
        await agyHold;
      }
      onText?.(JSON.stringify({
        jobId: m[1],
        seq: 1,
        type: 'batch',
        edits: [{ frame: 1, op: 'paint', color: C4, points: [[5, 0]] }],
      }) + '\n');
      onText?.(JSON.stringify({ jobId: m[1], seq: 2, type: 'done' }) + '\n');
      return { status: 'completed', sessionId: 'a-s1' };
    });

    bridge = new Bridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      links: { claude: fakeClaude.link, codex: fakeCodex.link, antigravity: fakeAgy.link },
      sources: () => ({ [src.id]: src }),
    });

    bridge.createProject('proj-f', 'Fallback');

    // 1. Error at step 2 falls back; Fix 14: fallback gets no primary model & prompt names active agent; late msg DURING active fallback is quarantined!
    const jFb = await bridge.handover('proj-f', {
      requestId: 'req-fb-step2',
      clipId: src.id,
      expectedRevision: 0,
      scope: fullScope([1]),
      structure: 'sync',
      mode: 'roles',
      receive: 'review',
      instruction: 'Phân vai lỗi bước 2',
      steps: [
        { agent: 'claude', fallback: [], via: 'direct' },
        { agent: 'codex', model: 'codex-only-model', fallback: ['antigravity'], via: 'direct' },
        { agent: 'claude', fallback: [], via: 'direct' },
      ],
    });

    await agyStarted;
    // Late message from failed attempt 1 sent WHILE fallback attempt 2 is actively running!
    const midJob = bridge.store.getJob('proj-f', jFb.id)!;
    const oldAttemptId = midJob.steps[1].attempts[0].id;
    const lateRes = bridge.receive(oldAttemptId, {
      jobId: jFb.id,
      seq: 2,
      type: 'batch',
      edits: [{ frame: 1, op: 'paint', color: C4, points: [[5, 5]] }],
    });
    assert.equal(lateRes.outcome, 'quarantined');
    releaseAgy();

    await waitFor(() => bridge.store.getJob('proj-f', jFb.id)?.state === 'waiting-owner');
    const doneFb = bridge.store.getJob('proj-f', jFb.id)!;

    // Fix 14 assertions: primary got 'codex-only-model', fallback got undefined, fallback prompt said 'agent: antigravity'.
    const codexPrimaryCall = fakeCodex.calls.find(c => c.options.prompt.includes('Phân vai lỗi bước 2'))!;
    assert.equal(codexPrimaryCall.options.model, 'codex-only-model');
    assert.equal(fakeAgy.calls[0].options.model, undefined);
    assert.match(fakeAgy.calls[0].options.prompt, /^agent: antigravity$/m);

    // Strengthened fallback assertion: exact batches and replayed pixels (never (5,5) from quarantined late msg!).
    const candFb = bridge.store.getCandidate('proj-f', doneFb.steps[0].candidateId)!;
    assert.equal(candFb.batches.length, 4); // step1 + codex partial batch + agy fallback + step3
    assert.equal(candFb.batches[1].by, 'codex');
    assert.equal(candFb.batches[2].by, 'antigravity');
    const planFb = bridge.preview('proj-f', candFb.id);
    assert.equal(planFb.kind, 'merge');
    const mergedFb = bridge.accept('proj-f', candFb.id, 0, { take: 'clean' }, planFb.planKey);
    assert.equal(mergedFb.kind, 'merge');
    const replayedFb = replay(src, draftFor(src, mergedFb.clip.edits));
    assert.equal(replayedFb.pixels[0][0], C3);
    assert.equal(replayedFb.pixels[0][2], C3);
    assert.equal(replayedFb.pixels[0][5], C4);
    assert.equal(replayedFb.pixels[0][5 * 6 + 5], 0);

    // 2. Missing `done` tested apart from gap.
    const jMissDone = await bridge.handover('proj-f', {
      requestId: 'req-miss-done',
      clipId: src.id,
      expectedRevision: 1,
      scope: fullScope([1]),
      structure: 'sync',
      mode: 'single',
      receive: 'auto',
      instruction: 'Thiếu done riêng',
      steps: [{ agent: 'codex', fallback: [], via: 'direct' }],
    });
    await waitFor(() => bridge.store.getJob('proj-f', jMissDone.id)?.state === 'waiting-owner');
    assert.equal(bridge.store.getCandidate('proj-f', jMissDone.steps[0].candidateId)!.state, 'partial');
    assert.equal(
      bridge.store.readEvents('proj-f').some(e => e.jobId === jMissDone.id && e.reasonCode === 'missing_done'),
      true,
    );

    // 3. Unclosed gap tested apart from missing done.
    const jGap = await bridge.handover('proj-f', {
      requestId: 'req-gap',
      clipId: src.id,
      expectedRevision: 1,
      scope: fullScope([1]),
      structure: 'sync',
      mode: 'single',
      receive: 'auto',
      instruction: 'Kẹt khoảng trống riêng',
      steps: [{ agent: 'codex', fallback: [], via: 'direct' }],
    });
    await waitFor(() => bridge.store.getJob('proj-f', jGap.id)?.state === 'waiting-owner');
    const gapCand = bridge.store.getCandidate('proj-f', jGap.steps[0].candidateId)!;
    assert.equal(gapCand.state, 'partial');
    assert.equal(gapCand.batches.length, 1);
    assert.equal(
      bridge.store.readEvents('proj-f').some(e => e.jobId === jGap.id && e.reasonCode === 'unclosed_gap'),
      true,
    );

    // 4. Fix 11: Link returning 'cancelled' without owner cancel -> treated as failure with fallback (and stops role chain if no fallback).
    const jUnexpectedCancel = await bridge.handover('proj-f', {
      requestId: 'req-unexp-cancel',
      clipId: src.id,
      expectedRevision: 1,
      scope: fullScope([1]),
      structure: 'sync',
      mode: 'roles',
      receive: 'review',
      instruction: 'Agent tự hủy',
      steps: [
        { agent: 'codex', fallback: [], via: 'direct' },
        { agent: 'claude', fallback: [], via: 'direct' },
      ],
    });
    await waitFor(() => bridge.store.getJob('proj-f', jUnexpectedCancel.id)?.state === 'failed');
    const unexpJob = bridge.store.getJob('proj-f', jUnexpectedCancel.id)!;
    assert.equal(unexpJob.steps[0].state, 'failed');
    assert.equal(unexpJob.steps[1].attempts.length, 0);

    // 5. Fix 10: Owner cancel persists BEFORE aborting and emits event BEFORE aborting; receive ignores cancelled steps.
    const jCancel = await bridge.handover('proj-f', {
      requestId: 'req-cancel',
      clipId: src.id,
      expectedRevision: 1,
      scope: fullScope([1]),
      structure: 'sync',
      mode: 'single',
      receive: 'review',
      instruction: 'Hủy chủ động',
      steps: [{ agent: 'codex', fallback: ['claude'], via: 'direct' }],
    });
    await waitFor(() => (bridge.store.getJob('proj-f', jCancel.id)?.steps[0].attempts.length ?? 0) === 1);
    const cancelAttId = bridge.store.getJob('proj-f', jCancel.id)!.steps[0].attempts[0].id;
    bridge.cancelJob('proj-f', jCancel.id);
    await waitFor(() => cancelSignalAbortedDuringSave);
    assert.equal(cancelPersistedWhenAborted, true);
    assert.equal(cancelEventsPublishedWhenAborted, true);
    const afterCancelReceive = bridge.receive(cancelAttId, {
      jobId: jCancel.id,
      seq: 1,
      type: 'batch',
      edits: [{ frame: 1, op: 'paint', color: C4, points: [[0, 0]] }],
    });
    assert.equal(afterCancelReceive.outcome, 'quarantined');
    await bridge.close();
  } finally {
    dirs.cleanup();
  }
});

test('Fixes 6, 9, 15 & strengthened: parallel gate-controlled completion order, synchronous launch reload, session key cleanup, close drains safely', async () => {
  const dirs = makeTempDirs();
  try {
    const src = makeSource(4);

    async function runParallelWithGates(finishFirst: 'claude' | 'codex') {
      const subDir = join(dirs.root, finishFirst);
      const dataDir = join(subDir, 'data');
      const workRoot = join(subDir, 'work');
      const seenSessions: (string | undefined)[] = [];

      let releaseClaude!: () => void;
      let releaseCodex!: () => void;
      const claudeGate = new Promise<void>(r => { releaseClaude = r; });
      const codexGate = new Promise<void>(r => { releaseCodex = r; });
      let claudeStarted!: () => void;
      let codexStarted!: () => void;
      const claudeReady = new Promise<void>(r => { claudeStarted = r; });
      const codexReady = new Promise<void>(r => { codexStarted = r; });

      const bridge = new Bridge({
        dataDir,
        workRoot,
        links: {
          claude: makeFakeLink('claude', async ({ prompt, sessionId, onSession, onText }) => {
            seenSessions.push(sessionId);
            // Synchronous onSession during launch tests Fix 6 (next parallel step launch reloads job)!
            onSession?.('p-claude');
            claudeStarted();
            await claudeGate;
            const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
            onText?.(JSON.stringify({
              jobId: m[1],
              seq: 1,
              type: 'batch',
              edits: [{ frame: 1, op: 'paint', color: C3, points: [[0, 0]] }],
            }) + '\n');
            onText?.(JSON.stringify({ jobId: m[1], seq: 2, type: 'done' }) + '\n');
            return { status: 'completed', sessionId: 'p-claude' };
          }).link,
          codex: makeFakeLink('codex', async ({ prompt, sessionId, onSession, onText }) => {
            seenSessions.push(sessionId);
            onSession?.('p-codex');
            codexStarted();
            await codexGate;
            const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
            onText?.(JSON.stringify({
              jobId: m[1],
              seq: 1,
              type: 'batch',
              edits: [{ frame: 3, op: 'paint', color: C4, points: [[4, 4]] }],
            }) + '\n');
            onText?.(JSON.stringify({ jobId: m[1], seq: 2, type: 'done' }) + '\n');
            return { status: 'completed', sessionId: 'p-codex' };
          }).link,
        },
        sources: () => ({ [src.id]: src }),
      });

      const proj = bridge.createProject('proj-p', 'Parallel');
      proj.sessions.claude = 'stored-c';
      proj.knownSessions.claude = ['stored-c'];
      bridge.store.saveProject(proj);

      const job = await bridge.handover('proj-p', {
        requestId: 'req-par',
        clipId: src.id,
        expectedRevision: 0,
        scope: fullScope([1, 3]),
        structure: 'sync',
        mode: 'parallel',
        receive: 'auto',
        instruction: 'Song song',
        steps: [
          { agent: 'claude', fallback: [], via: 'direct' },
          { agent: 'codex', fallback: [], via: 'direct' },
        ],
      });

      await Promise.all([claudeReady, codexReady]);
      // Fix 6: Step 0's synchronous onSession('p-claude') was NOT overwritten by step 1's launch!
      const liveJob = bridge.store.getJob('proj-p', job.id)!;
      assert.equal(liveJob.steps[0].attempts[0].sessionId, 'p-claude');
      assert.equal(liveJob.steps[1].attempts[0].sessionId, 'p-codex');

      if (finishFirst === 'claude') {
        releaseClaude();
        await waitFor(() => bridge.store.getJob('proj-p', job.id)!.steps[0].state === 'done');
        releaseCodex();
      } else {
        releaseCodex();
        await waitFor(() => bridge.store.getJob('proj-p', job.id)!.steps[1].state === 'done');
        releaseClaude();
      }

      await waitFor(() => bridge.store.getJob('proj-p', job.id)?.state === 'waiting-owner');
      assert.deepEqual(seenSessions, [undefined, undefined]);
      assert.equal(bridge.store.getClip('proj-p', src.id).revision, 0);

      const comp: Composition = {
        base: job.steps[0].candidateId,
        pieces: [{ candidateId: job.steps[1].candidateId, frames: [3], regions: [[4, 4, 5, 5]] }],
      };
      const prev = bridge.preview('proj-p', comp);
      assert.equal(prev.kind, 'merge');
      const accepted = bridge.accept('proj-p', comp, 0, { take: 'clean' }, prev.planKey);
      assert.equal(accepted.kind, 'merge');
      return replay(src, draftFor(src, accepted.clip.edits)).pixels;
    }

    const fwdPixels = await runParallelWithGates('claude');
    const revPixels = await runParallelWithGates('codex');
    assert.deepEqual(fwdPixels, revPixels);
    assert.equal(fwdPixels[0][0], C3);
    assert.equal(fwdPixels[2][4 * 6 + 4], C4);

    // Fix 9 & 15: close() drains in-flight callbacks without letting them overwrite finished states, and session keys are released.
    const closeDir = join(dirs.root, 'close-drain');
    let settledAfterAbort = false;
    const drainBridge = new Bridge({
      dataDir: join(closeDir, 'data'),
      workRoot: join(closeDir, 'work'),
      links: {
        claude: makeFakeLink('claude', async ({ onSession, signal }) => {
          onSession?.('dyn-sess-1');
          await new Promise<void>(resolve => {
            signal?.addEventListener('abort', () => {
              setTimeout(() => {
                settledAfterAbort = true;
                resolve();
              }, 30);
            }, { once: true });
          });
          return { status: 'failed', error: 'late fail after close' };
        }).link,
      },
      sources: () => ({ [src.id]: src }),
    });
    drainBridge.createProject('proj-d', 'Drain');
    const jClose = await drainBridge.handover('proj-d', {
      requestId: 'req-close-drain',
      clipId: src.id,
      expectedRevision: 0,
      scope: fullScope([1]),
      structure: 'sync',
      mode: 'single',
      receive: 'review',
      instruction: 'Đợi đóng',
      steps: [{ agent: 'claude', fallback: [], via: 'direct' }],
    });
    await waitFor(() => (drainBridge.store.getJob('proj-d', jClose.id)?.steps[0].attempts.length ?? 0) === 1);
    await drainBridge.close();
    assert.equal(settledAfterAbort, true);
    // Step was NOT turned into failed after close() aborted it.
    assert.equal(drainBridge.store.getJob('proj-d', jClose.id)!.steps[0].state, 'running');
  } finally {
    dirs.cleanup();
  }
});

test('Fix 13: free structure variant preview, region take via pairs/takeRegion, and whole variant accept leaving T14 draft unchanged', async () => {
  const dirs = makeTempDirs();
  try {
    const src = makeSource(3);
    const srv = await serveBridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      links: {
        claude: makeFakeLink('claude', async ({ prompt, onText }) => {
          const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
          onText?.(JSON.stringify({
            jobId: m[1],
            seq: 1,
            type: 'frames',
            frames: [
              { from: 1, ms: 80, phase: 'windup', paint: [{ color: C4, points: [[0, 0]] }] },
              { from: 2, ms: 120, phase: 'swing', paint: [{ color: C3, points: [[5, 5]] }] },
            ],
          }) + '\n');
          onText?.(JSON.stringify({ jobId: m[1], seq: 2, type: 'done' }) + '\n');
          return { status: 'completed', sessionId: 'free-s1' };
        }).link,
      },
      sources: () => ({ [src.id]: src }),
    });

    try {
      srv.bridge.createProject('proj-free', 'Free');
      const tok = srv.projectToken('proj-free');

      const job = await srv.bridge.handover('proj-free', {
        requestId: 'req-free-1',
        clipId: src.id,
        expectedRevision: 0,
        scope: fullScope([1, 2]),
        structure: 'free',
        mode: 'single',
        receive: 'review',
        instruction: 'Cấu trúc tự do',
        steps: [{ agent: 'claude', fallback: [], via: 'direct' }],
      });
      await waitFor(() => srv.bridge.store.getJob('proj-free', job.id)?.state === 'waiting-owner');
      const candId = job.steps[0].candidateId;

      // 1. Whole free variant preview via HTTP returns frames and phases.
      const prevWholeRes = await fetch(`${srv.url}api/projects/proj-free/merge/preview`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ candidateId: candId }),
      });
      assert.equal(prevWholeRes.status, 200);
      const prevWhole = (await prevWholeRes.json()) as {
        kind: string;
        planKey: string;
        variant: { frames: unknown[]; phases: string[]; motion: { count: number; duration: number } };
      };
      assert.equal(prevWhole.kind, 'free');
      assert.equal(prevWhole.variant.frames.length, 2);
      assert.deepEqual(prevWhole.variant.phases, ['windup', 'swing']);
      assert.equal(prevWhole.variant.motion.duration, 200);

      // 2. Region take with explicit pairs merges pixels-only through normal MergePlan!
      const regionRes = await fetch(`${srv.url}api/projects/proj-free/merge/preview`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidateId: candId,
          pairs: [[1, 1]],
          regions: [[0, 0, 1, 1]],
        }),
      });
      assert.equal(regionRes.status, 200);
      const regionPrev = (await regionRes.json()) as {
        kind: string;
        planKey: string;
        plan: { pixels: { frame: number; index: number; proposal: number }[]; joints: unknown[]; times: unknown[] };
      };
      assert.equal(regionPrev.kind, 'merge');
      assert.equal(regionPrev.plan.joints.length, 0);
      assert.equal(regionPrev.plan.times.length, 0);
      assert.equal(regionPrev.plan.pixels.some(p => p.frame === 1 && p.index === 0 && p.proposal === C4), true);

      // 3. Accepting the whole free variant stores it in variants & leaves T14 draft unchanged!
      const acceptRes = await fetch(`${srv.url}api/projects/proj-free/merge/accept`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidateId: candId,
          revision: 0,
          planKey: prevWhole.planKey,
          decision: { take: 'clean' },
        }),
      });
      assert.equal(acceptRes.status, 200);
      const acceptBody = (await acceptRes.json()) as { kind: string; variant: { id: string } };
      assert.equal(acceptBody.kind, 'free');

      const variantsRes = await fetch(`${srv.url}api/projects/proj-free/variants`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
      assert.equal(variantsRes.status, 200);
      const variantsBody = (await variantsRes.json()) as { variants: { id: string }[] };
      assert.equal(variantsBody.variants.length, 1);
      assert.equal(variantsBody.variants[0].id, acceptBody.variant.id);

      const clip = srv.bridge.store.getClip('proj-free', src.id);
      assert.equal(clip.revision, 0);
      assert.equal(clip.edits.length, 0);
    } finally {
      await srv.close();
    }
  } finally {
    dirs.cleanup();
  }
});

test('Fix 12: auto-merge exception leaves job waiting-owner, candidate complete, and owner draft intact', async () => {
  const dirs = makeTempDirs();
  try {
    const src = makeSource(3);
    let bridge!: Bridge;

    bridge = new Bridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      links: {
        claude: makeFakeLink('claude', async ({ prompt, onText }) => {
          const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
          onText?.(JSON.stringify({
            jobId: m[1],
            seq: 1,
            type: 'batch',
            edits: [{ frame: 1, op: 'paint', color: C4, points: [[0, 0]] }],
          }) + '\n');
          onText?.(JSON.stringify({ jobId: m[1], seq: 2, type: 'done' }) + '\n');
          // Corrupt owner's persisted clip edit to an invalid frame so auto-merge replay throws!
          const clip = bridge.store.getClip('proj-err', src.id);
          clip.edits = [{ frame: 99, op: 'paint', color: C3, points: [[0, 0]] }];
          clip.revision = 1;
          bridge.store.saveClip('proj-err', clip);
          return { status: 'completed' };
        }).link,
      },
      sources: () => ({ [src.id]: src }),
    });

    bridge.createProject('proj-err', 'AutoErr');
    const job = await bridge.handover('proj-err', {
      requestId: 'req-auto-err',
      clipId: src.id,
      expectedRevision: 0,
      scope: fullScope([1]),
      structure: 'sync',
      mode: 'single',
      receive: 'auto',
      instruction: 'Auto lỗi',
      steps: [{ agent: 'claude', fallback: [], via: 'direct' }],
    });

    await waitFor(() => bridge.store.getJob('proj-err', job.id)?.state === 'waiting-owner');
    assert.equal(bridge.store.getCandidate('proj-err', job.steps[0].candidateId)!.state, 'complete');
    assert.equal(bridge.store.getClip('proj-err', src.id).revision, 1);
    assert.equal(
      bridge.store.readEvents('proj-err').some(e => e.type === 'merge.auto_failed' && e.reasonCode === 'auto_merge_error'),
      true,
    );
  } finally {
    dirs.cleanup();
  }
});

test('Fixes 16 & 18: 256KB line limit, 64 held limit, 8MB output limit, zero agent text in events.ndjson (progress stays in jobs.json)', async () => {
  const dirs = makeTempDirs();
  try {
    const src = makeSource(3);
    const sharedMarker = 'SECRET-SHARED-MARKER-XYZ';

    const bridge = new Bridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      links: {
        claude: makeFakeLink('claude', async ({ prompt, onText }) => {
          const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
          if (prompt.includes('MARKER-TEST')) {
            onText?.(JSON.stringify({ jobId: m[1], seq: 1, type: 'progress', text: `Doing ${sharedMarker}` }) + '\n');
            onText?.(JSON.stringify({
              jobId: m[1],
              seq: 2,
              type: 'batch',
              edits: [{ frame: 1, op: 'paint', color: 0xdeadbeff, points: [[0, 0]] }],
            }) + '\n');
            return { status: 'failed', error: `Boom ${sharedMarker}` };
          }
          if (prompt.includes('LINE-256K')) {
            const huge = JSON.stringify({
              jobId: m[1],
              seq: 1,
              type: 'progress',
              text: 'A'.repeat(260 * 1024),
            });
            // Send oversized line in two chunks, followed by valid seq 1 line!
            onText?.(huge.slice(0, 150000));
            onText?.(huge.slice(150000) + '\n');
            onText?.(JSON.stringify({
              jobId: m[1],
              seq: 1,
              type: 'batch',
              edits: [{ frame: 1, op: 'paint', color: C4, points: [[0, 0]] }],
            }) + '\n');
            onText?.(JSON.stringify({ jobId: m[1], seq: 2, type: 'done' }) + '\n');
            return { status: 'completed' };
          }
          if (prompt.includes('OUTPUT-8MB')) {
            const chunk = 'X'.repeat(1024 * 1024) + '\n';
            for (let i = 0; i < 9; i++) onText?.(chunk);
            onText?.(JSON.stringify({ jobId: m[1], seq: 1, type: 'done' }) + '\n');
            return { status: 'completed' };
          }
          return { status: 'completed' };
        }).link,
      },
      sources: () => ({ [src.id]: src }),
    });

    bridge.createProject('proj-lim', 'Limits');

    // Fix 18: Marker echoed in progress, rejected batch, and link error must NEVER enter events.ndjson!
    const jMarker = await bridge.handover('proj-lim', {
      requestId: 'req-marker',
      clipId: src.id,
      expectedRevision: 0,
      scope: fullScope([1]),
      structure: 'sync',
      mode: 'single',
      receive: 'review',
      instruction: 'MARKER-TEST',
      sharedChat: `Context: ${sharedMarker}`,
      steps: [{ agent: 'claude', fallback: [], via: 'direct' }],
    });
    await waitFor(() => bridge.store.getJob('proj-lim', jMarker.id)?.state === 'failed');
    const savedJob = bridge.store.getJob('proj-lim', jMarker.id)!;
    assert.equal(savedJob.steps[0].attempts[0].progress, `Doing ${sharedMarker}`);
    const ndjson = readFileSync(join(dirs.dataDir, 'proj-lim', 'events.ndjson'), 'utf8');
    assert.equal(ndjson.includes(sharedMarker), false);
    assert.equal(ndjson.includes('Doing '), false);
    assert.equal(ndjson.includes('Boom '), false);

    // Fix 16a: >256KB line discarded up to newline, subsequent line accepted.
    const j256 = await bridge.handover('proj-lim', {
      requestId: 'req-256',
      clipId: src.id,
      expectedRevision: 0,
      scope: fullScope([1]),
      structure: 'sync',
      mode: 'single',
      receive: 'review',
      instruction: 'LINE-256K',
      steps: [{ agent: 'claude', fallback: [], via: 'direct' }],
    });
    await waitFor(() => bridge.store.getJob('proj-lim', j256.id)?.state === 'waiting-owner');
    assert.equal(bridge.store.getCandidate('proj-lim', j256.steps[0].candidateId)!.batches.length, 1);
    assert.equal(
      bridge.store.readEvents('proj-lim').some(e => e.jobId === j256.id && e.reasonCode === 'line_too_large'),
      true,
    );

    // Fix 16b: >8MB output capped and reported; Item 2: no valid output triggers failure 'no_valid_output'.
    const j8m = await bridge.handover('proj-lim', {
      requestId: 'req-8m',
      clipId: src.id,
      expectedRevision: 0,
      scope: fullScope([1]),
      structure: 'sync',
      mode: 'single',
      receive: 'review',
      instruction: 'OUTPUT-8MB',
      steps: [{ agent: 'claude', fallback: [], via: 'direct' }],
    });
    await waitFor(() => bridge.store.getJob('proj-lim', j8m.id)?.state === 'failed');
    assert.equal(
      bridge.store.readEvents('proj-lim').some(e => e.jobId === j8m.id && e.reasonCode === 'output_limit_exceeded'),
      true,
    );
    assert.equal(
      bridge.store.readEvents('proj-lim').some(e => e.jobId === j8m.id && e.reasonCode === 'no_valid_output'),
      true,
    );

    // Fix 16c: Held lines capped at 64.
    const jHeld = await bridge.handover('proj-lim', {
      requestId: 'req-held64',
      clipId: src.id,
      expectedRevision: 0,
      scope: fullScope([1]),
      structure: 'sync',
      mode: 'single',
      receive: 'review',
      instruction: 'HELD-64',
      steps: [{ agent: 'codex', fallback: [], via: 'code' }],
    });
    const issued = bridge.codeFor('proj-lim', jHeld.steps[0].id);
    const excessLines = Array.from({ length: 66 }, (_, i) => ({
      jobId: jHeld.id,
      seq: i + 2, // seq 1 missing -> all held!
      type: 'progress',
      text: `p${i}`,
    }));
    const submitHeld = bridge.submitCode(issued.code, excessLines);
    assert.equal(submitHeld.held, 64);
    assert.equal(submitHeld.rejected, 2);
  } finally {
    dirs.cleanup();
  }
});

test('Fixes 19, 20, 21: default data dir, second server exits, empty lock mtime, slow bridge not killed, two separate OS processes start 1 server', async () => {
  assert.equal(defaultBridgeDataDir(), join(homedir(), '.lumasprite', 'bridge'));

  const dirs = makeTempDirs('luma-proc-');
  try {
    // 1. Empty lock recovery by mtime (fresh empty lock NOT taken, aged empty lock IS taken).
    const testLock = join(dirs.root, 'empty.lock');
    writeFileSync(testLock, '', 'utf8');
    assert.equal(tryAcquireExclusiveLock(testLock, { emptyGraceMs: 200 }), undefined);
    const past = new Date(Date.now() - 1000);
    utimesSync(testLock, past, past);
    const acquiredAged = tryAcquireExclusiveLock(testLock, { emptyGraceMs: 200 });
    assert.ok(acquiredAged);
    acquiredAged.release();

    // 2. Second serveBridge on same dataDir fails with BRIDGE_ALREADY_RUNNING without touching running bridge.
    const srv1 = await serveBridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      links: {},
      sources: () => ({}),
    });
    try {
      await assert.rejects(
        () => serveBridge({
          dataDir: dirs.dataDir,
          workRoot: dirs.workRoot,
          links: {},
          sources: () => ({}),
        }),
        (err: unknown) => err instanceof BridgeError && err.code === 'BRIDGE_ALREADY_RUNNING',
      );
    } finally {
      await srv1.close();
    }

    // 3. Two separate OS processes call ensureBridge concurrently against a instrumented server script
    // that simulates a slow startup (300ms delay before listen) and records exact start count.
    const sepDir = join(dirs.root, 'two-procs');
    mkdirSync(sepDir, { recursive: true });
    const counterFile = join(dirs.root, 'server-starts.txt');
    const customCli = join(dirs.root, 'slow-bridge-cli.ts');
    const repoServeUrl = pathToFileURL(resolve('src/node/bridge/http.ts')).href;
    const repoLaunchUrl = pathToFileURL(resolve('src/node/bridge/launch.ts')).href;
    const repoStoreUrl = pathToFileURL(resolve('src/node/bridge/store.ts')).href;

    writeFileSync(customCli, `
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { serveBridge } from '${repoServeUrl}';
import { BridgeError } from '${repoStoreUrl}';

const args = process.argv.slice(2);
const idxData = args.indexOf('--data');
const idxIdle = args.indexOf('--idle-ms');
const dataDir = resolve(args[idxData + 1]);
const idleGraceMs = idxIdle >= 0 ? Number(args[idxIdle + 1]) : 300;

await new Promise(r => setTimeout(r, 300));
try {
  await serveBridge({
    dataDir,
    links: {},
    sources: () => ({}),
    idleGraceMs,
    onShutdown: () => process.exit(0),
  });
  appendFileSync('${counterFile.replace(/\\/g, '/')}', String(process.pid) + '\\n', 'utf8');
} catch (err) {
  if (err instanceof BridgeError && err.code === 'BRIDGE_ALREADY_RUNNING') {
    process.exit(0);
  }
  throw err;
}
`, 'utf8');

    const callerScript = join(dirs.root, 'caller.ts');
    writeFileSync(callerScript, `
import { ensureBridge } from '${repoLaunchUrl}';
const info = await ensureBridge(process.argv[2], {
  cliScript: process.argv[3],
  idleGraceMs: 5000, // longer than a slow second launcher needs, so one after another is not mistaken for two at once
  timeoutMs: 20000,
});
process.stdout.write(JSON.stringify({ pid: info.pid, port: info.port, instance: info.instance }));
`, 'utf8');

    // Also plant a stale dead-pid lock to verify race-free takeover across 2 OS processes.
    const dead = spawnSync(process.execPath, ['-e', ''], { windowsHide: true });
    assert.ok(dead.pid && dead.pid > 0);
    writeFileSync(
      join(sepDir, 'bridge.lock'),
      JSON.stringify({ pid: dead.pid, nonce: 'dead', startedAt: Date.now() - 10000 }),
      'utf8',
    );

    const [outA, outB] = await Promise.all([
      runCli([callerScript, sepDir, customCli]),
      runCli([callerScript, sepDir, customCli]),
    ]);
    const infoA = JSON.parse(outA) as { pid: number; port: number; instance: string };
    const infoB = JSON.parse(outB) as { pid: number; port: number; instance: string };
    assert.equal(infoA.pid, infoB.pid);
    assert.equal(infoA.port, infoB.port);
    assert.equal(infoA.instance, infoB.instance);

    const startedPids = readFileSync(counterFile, 'utf8').trim().split(/\r?\n/).filter(Boolean);
    assert.equal(startedPids.length, 1);

    // Exits automatically on idle without calling armIdle().
    await waitFor(() => !existsSync(join(sepDir, 'bridge.json')), 12000);
    const probeAfter = await probeBridge(sepDir);
    assert.equal(probeAfter, undefined);
    await waitFor(() => {
      try {
        process.kill(infoA.pid, 0);
        return false;
      } catch {
        return true;
      }
    }, 3000);
  } finally {
    dirs.cleanup();
  }
});

test('Real-runs Item 1: onActivity throttled to 1/5s off-disk, lastActivityAt in getProjectState, stall abort -> stalled fallback (not owner cancel)', async () => {
  const dirs = makeTempDirs('luma-stall-');
  try {
    const src = makeSource(3);
    const seenEvents: { type: string; attemptId?: string; reasonCode?: string }[] = [];
    let claudeAttemptAbortReason = false;
    let releaseFirstCheck!: () => void;
    const firstCheckReady = new Promise<void>(r => { releaseFirstCheck = r; });

    const fakeClaude = makeFakeLink('claude', async ({ onActivity, signal }) => {
      for (let i = 0; i < 6; i++) {
        onActivity?.();
      }
      releaseFirstCheck();
      await new Promise<void>(resolve => {
        if (signal?.aborted) {
          claudeAttemptAbortReason = true;
          resolve();
          return;
        }
        signal?.addEventListener('abort', () => {
          claudeAttemptAbortReason = true;
          resolve();
        }, { once: true });
      });
      return { status: 'cancelled', error: 'aborted by stall' };
    });

    const fakeCodex = makeFakeLink('codex', async ({ prompt, onText }) => {
      const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
      onText?.(JSON.stringify({
        jobId: m[1],
        seq: 1,
        type: 'batch',
        edits: [{ frame: 1, op: 'paint', color: C4, points: [[1, 1]] }],
      }) + '\n');
      onText?.(JSON.stringify({ jobId: m[1], seq: 2, type: 'done' }) + '\n');
      return { status: 'completed', sessionId: 'codex-fb-s1' };
    });

    const srv = await serveBridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      stallMs: 180,
      links: { claude: fakeClaude.link, codex: fakeCodex.link },
      sources: () => ({ [src.id]: src }),
    });

    const unsub = srv.bridge.subscribe(ev => {
      seenEvents.push({ type: ev.type, attemptId: ev.attemptId, reasonCode: ev.reasonCode });
    });

    try {
      srv.bridge.createProject('proj-s', 'Stall');
      const job = await srv.bridge.handover('proj-s', {
        requestId: 'req-stall-1',
        clipId: src.id,
        expectedRevision: 0,
        scope: fullScope([1]),
        structure: 'sync',
        mode: 'single',
        receive: 'review',
        instruction: 'Kiểm tra stall',
        steps: [{ agent: 'claude', fallback: ['codex'], via: 'direct' }],
      });

      await firstCheckReady;
      const midState = srv.bridge.getProjectState('proj-s');
      const midAtt = midState.jobs.find(j => j.id === job.id)!.steps[0].attempts[0];
      assert.ok(typeof midAtt.lastActivityAt === 'string' && midAtt.lastActivityAt.length > 0);
      assert.equal(midState.attemptActivity?.[midAtt.id], midAtt.lastActivityAt);

      // Throttled: 6 rapid onActivity() calls publish at most 1 attempt.activity event within 5 s.
      const actEvents = seenEvents.filter(e => e.type === 'attempt.activity' && e.attemptId === midAtt.id);
      assert.equal(actEvents.length, 1);

      // Must NOT be persisted in events.ndjson.
      const diskEvents = srv.bridge.store.readEvents('proj-s');
      assert.equal(diskEvents.some(e => e.type === 'attempt.activity'), false);

      // Stall timer aborts claude after 180ms and falls back to codex cleanly.
      await waitFor(() => srv.bridge.store.getJob('proj-s', job.id)?.state === 'waiting-owner');
      assert.equal(claudeAttemptAbortReason, true);
      const finalJob = srv.bridge.store.getJob('proj-s', job.id)!;
      assert.equal(finalJob.steps[0].attempts.length, 2);
      assert.equal(finalJob.steps[0].attempts[0].state, 'failed');
      assert.equal(finalJob.steps[0].attempts[0].reasonCode, 'stalled');
      assert.equal(finalJob.steps[0].attempts[1].agent, 'codex');
      assert.equal(finalJob.steps[0].attempts[1].state, 'done');
      assert.equal(
        srv.bridge.store.readEvents('proj-s').some(e => e.type === 'step.fallback' && e.reasonCode === 'stalled'),
        true,
      );
      assert.equal(
        srv.bridge.store.readEvents('proj-s').some(e => e.type === 'job.cancelled' || e.reasonCode === 'owner_cancel'),
        false,
      );
    } finally {
      unsub();
      await srv.close();
    }
  } finally {
    dirs.cleanup();
  }
});

test('Real-runs Item 2: completed without batch/frames/held fails with no_valid_output -> fallback; valid done with 0 edits succeeds', async () => {
  const dirs = makeTempDirs('luma-novalid-');
  try {
    const src = makeSource(3);
    const fakeClaude = makeFakeLink('claude', async ({ prompt, onText }) => {
      const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
      if (prompt.includes('NO-VALID-OUT')) {
        onText?.('Plain chatter without commands\n');
        onText?.(JSON.stringify({ jobId: m[1], seq: 1, type: 'progress', text: 'Only progress' }) + '\n');
        return { status: 'completed' };
      }
      // Valid `done` with zero edits: agent intentionally made no changes.
      onText?.(JSON.stringify({ jobId: m[1], seq: 1, type: 'done' }) + '\n');
      return { status: 'completed' };
    });

    const fakeCodex = makeFakeLink('codex', async ({ prompt, onText }) => {
      const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
      onText?.(JSON.stringify({
        jobId: m[1],
        seq: 1,
        type: 'batch',
        edits: [{ frame: 1, op: 'paint', color: C3, points: [[2, 2]] }],
      }) + '\n');
      onText?.(JSON.stringify({ jobId: m[1], seq: 2, type: 'done' }) + '\n');
      return { status: 'completed' };
    });

    const bridge = new Bridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      links: { claude: fakeClaude.link, codex: fakeCodex.link },
      sources: () => ({ [src.id]: src }),
    });

    try {
      bridge.createProject('proj-nv', 'NoValid');

      // Case A: completed with only chatter/progress and no batch/frames/held/done -> failure 'no_valid_output' -> fallback to codex.
      const jA = await bridge.handover('proj-nv', {
        requestId: 'req-nv-a',
        clipId: src.id,
        expectedRevision: 0,
        scope: fullScope([1]),
        structure: 'sync',
        mode: 'single',
        receive: 'review',
        instruction: 'NO-VALID-OUT',
        steps: [{ agent: 'claude', fallback: ['codex'], via: 'direct' }],
      });
      await waitFor(() => bridge.store.getJob('proj-nv', jA.id)?.state === 'waiting-owner');
      const recA = bridge.store.getJob('proj-nv', jA.id)!;
      assert.equal(recA.steps[0].attempts.length, 2);
      assert.equal(recA.steps[0].attempts[0].state, 'failed');
      assert.equal(recA.steps[0].attempts[0].reasonCode, 'no_valid_output');
      assert.equal(recA.steps[0].attempts[1].agent, 'codex');
      assert.equal(recA.steps[0].attempts[1].state, 'done');
      assert.equal(
        bridge.store.readEvents('proj-nv').some(e => e.jobId === jA.id && e.type === 'step.fallback' && e.reasonCode === 'no_valid_output'),
        true,
      );

      // Case B: completed with valid `done` and 0 edits -> succeeds without fallback.
      const codexBefore = fakeCodex.counts().runCalls;
      const jB = await bridge.handover('proj-nv', {
        requestId: 'req-nv-b',
        clipId: src.id,
        expectedRevision: 0,
        scope: fullScope([1]),
        structure: 'sync',
        mode: 'single',
        receive: 'review',
        instruction: 'Valid done zero edits',
        steps: [{ agent: 'claude', fallback: ['codex'], via: 'direct' }],
      });
      await waitFor(() => bridge.store.getJob('proj-nv', jB.id)?.state === 'waiting-owner');
      const recB = bridge.store.getJob('proj-nv', jB.id)!;
      assert.equal(recB.steps[0].attempts.length, 1);
      assert.equal(recB.steps[0].attempts[0].state, 'done');
      assert.equal(bridge.store.getCandidate('proj-nv', recB.steps[0].candidateId)!.state, 'complete');
      assert.equal(fakeCodex.counts().runCalls, codexBefore);
    } finally {
      await bridge.close();
    }
  } finally {
    dirs.cleanup();
  }
});

test('Real-runs Item 3: unreadable lines counted on attempt & event (direct and code) with zero raw text leaked', async () => {
  const dirs = makeTempDirs('luma-unreadable-');
  try {
    const src = makeSource(3);
    const secretJunk = 'UNREADABLE_SECRET_LINE_ABC';

    const fakeClaude = makeFakeLink('claude', async ({ prompt, onText }) => {
      const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
      onText?.(`not json ${secretJunk}\n`);
      onText?.(`{broken json ${secretJunk}\n`);
      onText?.(JSON.stringify({ jobId: 'wrong-job-id', seq: 1, type: 'done' }) + '\n');
      onText?.(JSON.stringify({
        jobId: m[1],
        seq: 1,
        type: 'batch',
        edits: [{ frame: 1, op: 'paint', color: C4, points: [[0, 0]] }],
      }) + '\n');
      onText?.(JSON.stringify({ jobId: m[1], seq: 2, type: 'done' }) + '\n');
      return { status: 'completed' };
    });

    const bridge = new Bridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      links: { claude: fakeClaude.link },
      sources: () => ({ [src.id]: src }),
    });

    try {
      bridge.createProject('proj-u', 'Unreadable');
      const jDirect = await bridge.handover('proj-u', {
        requestId: 'req-unread-direct',
        clipId: src.id,
        expectedRevision: 0,
        scope: fullScope([1]),
        structure: 'sync',
        mode: 'single',
        receive: 'review',
        instruction: 'Direct unreadable',
        steps: [{ agent: 'claude', fallback: [], via: 'direct' }],
      });
      await waitFor(() => bridge.store.getJob('proj-u', jDirect.id)?.state === 'waiting-owner');
      const directJob = bridge.store.getJob('proj-u', jDirect.id)!;
      assert.equal(directJob.steps[0].attempts[0].unreadableLines, 3);
      const evDirect = bridge.store.readEvents('proj-u').filter(e => e.jobId === jDirect.id && e.type === 'line.unreadable');
      assert.ok(evDirect.length >= 1);
      assert.equal(evDirect.at(-1)!.count, 3);

      // Manual code submission with 2 unreadable lines.
      const jCode = await bridge.handover('proj-u', {
        requestId: 'req-unread-code',
        clipId: src.id,
        expectedRevision: 0,
        scope: fullScope([1]),
        structure: 'sync',
        mode: 'single',
        receive: 'review',
        instruction: 'Code unreadable',
        steps: [{ agent: 'codex', fallback: [], via: 'code' }],
      });
      const issued = bridge.codeFor('proj-u', jCode.steps[0].id);
      const submit = bridge.submitCode(issued.code, [
        `plain junk ${secretJunk}`,
        JSON.stringify({ jobId: 'other-job', seq: 1, type: 'done' }),
        JSON.stringify({ jobId: jCode.id, seq: 1, type: 'batch', edits: [{ frame: 1, op: 'paint', color: C3, points: [[1, 1]] }] }),
        JSON.stringify({ jobId: jCode.id, seq: 2, type: 'done' }),
      ].join('\n'));
      assert.equal(submit.unreadable, 2);
      const codeJob = bridge.store.getJob('proj-u', jCode.id)!;
      assert.equal(codeJob.steps[0].attempts[0].unreadableLines, 2);
      const evCode = bridge.store.readEvents('proj-u').find(e => e.jobId === jCode.id && e.type === 'line.unreadable');
      assert.equal(evCode?.count, 2);

      const ndjson = readFileSync(join(dirs.dataDir, 'proj-u', 'events.ndjson'), 'utf8');
      assert.equal(ndjson.includes(secretJunk), false);
      assert.equal(ndjson.includes('wrong-job-id'), false);
    } finally {
      await bridge.close();
    }
  } finally {
    dirs.cleanup();
  }
});

test('Real-runs Item 4: parallel step completion sets candidate complete/partial immediately while siblings run, submitCode reflects it, merge waits for job end', async () => {
  const dirs = makeTempDirs('luma-par-cand-');
  try {
    const src = makeSource(4);
    let releaseDirect!: () => void;
    const directGate = new Promise<void>(r => { releaseDirect = r; });

    const fakeClaude = makeFakeLink('claude', async ({ prompt, onText }) => {
      const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
      await directGate;
      onText?.(JSON.stringify({
        jobId: m[1],
        seq: 1,
        type: 'batch',
        edits: [{ frame: 2, op: 'paint', color: C4, points: [[1, 1]] }],
      }) + '\n');
      onText?.(JSON.stringify({ jobId: m[1], seq: 2, type: 'done' }) + '\n');
      return { status: 'completed' };
    });

    const fakeCodex = makeFakeLink('codex', async ({ prompt, onText }) => {
      const m = /jobId: (job-[^\s]+)/.exec(prompt)!;
      onText?.(JSON.stringify({
        jobId: m[1],
        seq: 1,
        type: 'batch',
        edits: [{ frame: 3, op: 'paint', color: C2, points: [[2, 2]] }],
      }) + '\n');
      // Missing `done` -> ends partial while Claude is still gated!
      return { status: 'completed' };
    });

    const bridge = new Bridge({
      dataDir: dirs.dataDir,
      workRoot: dirs.workRoot,
      links: { claude: fakeClaude.link, codex: fakeCodex.link },
      sources: () => ({ [src.id]: src }),
    });

    try {
      bridge.createProject('proj-pc', 'ParallelCand');
      const job = await bridge.handover('proj-pc', {
        requestId: 'req-pc-1',
        clipId: src.id,
        expectedRevision: 0,
        scope: fullScope([1, 2, 3]),
        structure: 'sync',
        mode: 'parallel',
        receive: 'review',
        instruction: 'Parallel immediate state',
        steps: [
          { agent: 'codex', fallback: [], via: 'code' },
          { agent: 'codex', fallback: [], via: 'direct' },
          { agent: 'claude', fallback: [], via: 'direct' },
        ],
      });

      // Step 1 (direct codex without done) finishes partial immediately while step 2 (claude) is still running.
      await waitFor(() => bridge.store.getJob('proj-pc', job.id)?.steps[1].state === 'done');
      assert.equal(bridge.store.getCandidate('proj-pc', job.steps[1].candidateId)!.state, 'partial');
      assert.equal(bridge.store.getJob('proj-pc', job.id)!.steps[2].state, 'running');

      // Step 0 (manual code) submits batch + done while step 2 is still running -> submitCode returns 'complete' immediately!
      const issued = bridge.codeFor('proj-pc', job.steps[0].id);
      const subRes = bridge.submitCode(issued.code, [
        { jobId: job.id, seq: 1, type: 'batch', edits: [{ frame: 1, op: 'paint', color: C3, points: [[0, 0]] }] },
        { jobId: job.id, seq: 2, type: 'done' },
      ]);
      assert.equal(subRes.candidateState, 'complete');
      assert.equal(bridge.store.getCandidate('proj-pc', job.steps[0].candidateId)!.state, 'complete');
      assert.equal(bridge.store.getJob('proj-pc', job.id)!.steps[2].state, 'running');

      // Accepting step 0's complete candidate is still refused while step 2 is running.
      const midPrev = bridge.preview('proj-pc', job.steps[0].candidateId);
      assert.equal(midPrev.kind, 'merge');
      assert.throws(
        () => bridge.accept('proj-pc', job.steps[0].candidateId, 0, { take: 'clean' }, midPrev.planKey),
        (err: unknown) => err instanceof BridgeError && err.status === 409 && err.code === 'JOB_LIVE',
      );

      // Finish step 2 -> job reaches waiting-owner -> now accept works.
      releaseDirect();
      await waitFor(() => bridge.store.getJob('proj-pc', job.id)?.state === 'waiting-owner');
      assert.equal(bridge.store.getCandidate('proj-pc', job.steps[2].candidateId)!.state, 'complete');
      const finalPrev = bridge.preview('proj-pc', job.steps[0].candidateId);
      assert.equal(finalPrev.kind, 'merge');
      const accepted = bridge.accept('proj-pc', job.steps[0].candidateId, 0, { take: 'clean' }, finalPrev.planKey);
      assert.equal(accepted.kind, 'merge');
      assert.equal(accepted.clip.revision, 1);
    } finally {
      await bridge.close();
    }
  } finally {
    dirs.cleanup();
  }
});
