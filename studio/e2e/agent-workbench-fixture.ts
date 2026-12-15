import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import type { AgentLink, AgentName, Detection, RunOptions, RunResult } from '../../src/node/bridge/agents.ts';
import { serveBridge, type BridgeServer } from '../../src/node/bridge/http.ts';
import type { FreeFrame } from '../../src/workbench/agent-edit/contract.ts';
import type { Source } from '../../src/workbench/animation-edit.ts';

export const C1 = 0x112233ff;
export const C2 = 0x445566ff;
export const C3 = 0x778899ff;
export const C4 = 0xaabbccff;

function makeJoints(hx = 4, hy = 3): Record<string, [number, number]> {
  return {
    hip: [4, 4],
    neck: [4, 2],
    head: [4, 1],
    elbowN: [3, 3],
    handN: [hx, hy],
    kneeN: [4, 5],
    footN: [4, 7],
    elbowF: [5, 3],
    handF: [5, 4],
    kneeF: [4, 6],
    footF: [4, 7],
  };
}

export function makeSyntheticSources(): Record<string, Source> {
  const h = 8;
  const makeClip = (id: string, name: string, count: number, phases?: string[], w = 8): Source => {
    const pixels = Array.from({ length: count }, () => {
      const arr = Array.from({ length: w * h }, () => 0);
      arr[2 * w + 4] = C1;
      arr[3 * w + 4] = C1;
      arr[4 * w + 4] = C1;
      arr[5 * w + 4] = C1;
      return arr;
    });
    return {
      id,
      hash: `hash-${name.toLowerCase()}`,
      palette: [C1, C2, C3, C4],
      pixels,
      motion: {
        version: 1,
        name,
        source: 'synthetic',
        pivot: [4, 7],
        canvas: [w, h],
        duration: count * 100,
        count,
        lockFeet: true,
        frames: Array.from({ length: count }, (_, index) => ({
          index,
          ms: 100,
          dy: 0,
          contacts: ['N'],
          joints: makeJoints(),
          ...(phases?.[index] ? { phase: phases[index] } : {}),
        })),
      },
    };
  };
  return {
    'Synth/Run': makeClip('Synth/Run', 'Run', 6),
    'Synth/Idle': makeClip('Synth/Idle', 'Idle', 4),
    'Synth/Wide': makeClip('Synth/Wide', 'Wide', 3, undefined, 12),
    'Synth/Combo': makeClip('Synth/Combo', 'Combo', 8, [
      'windup', 'windup',
      'swing', 'swing',
      'recover', 'recover',
      'follow', 'follow',
    ]),
  };
}

export type FixtureBehavior = 'default' | 'quota-fallback' | 'unreadable-and-activity' | 'no-valid-output';

export interface WorkbenchFixture {
  bridge: BridgeServer;
  pageFile: string;
  fileUrl: string;
  bridgeUrlWithToken: string;
  sources: Record<string, Source>;
  setUsable(overrides: Partial<Record<AgentName, boolean>>): void;
  setBehavior(mode: FixtureBehavior): void;
  lastModelFor(agent: AgentName): string | undefined;
  holdNextLiveJob(): void;
  releaseLiveJob(): void;
  holdRolesStep2(): void;
  releaseRolesStep2(): void;
  resetRunCounts(): void;
  runCounts(): Record<AgentName, number>;
  close(): Promise<void>;
}

export async function startWorkbenchFixture(): Promise<WorkbenchFixture> {
  const root = mkdtempSync(join(tmpdir(), 'luma-e2e-wb-'));
  const dataDir = join(root, 'data');
  const workRoot = join(root, 'work');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(workRoot, { recursive: true });

  const sources = makeSyntheticSources();
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      lib: {
        entry: 'studio/animation/editor.ts',
        name: 'MotionDesk',
        formats: ['iife'],
      },
    },
  });
  const first = Array.isArray(result) ? result[0] : result;
  if (!('output' in first)) throw Error('Unexpected Vite output');
  const bundle = first.output[0].code;
  const html = readFileSync('studio/animation/index.html', 'utf8')
    .replace('<!--data-->', () => JSON.stringify(sources).replaceAll('<', '\\u003c'))
    .replace('<!--code-->', () => bundle.replaceAll('</script', '<\\/script'));
  const pageFile = join(root, 'workbench.html');
  writeFileSync(pageFile, html, 'utf8');

  let holdLive = false;
  let releaseWaiter: (() => void) | undefined;
  let holdStep2 = false;
  let releaseStep2Waiter: (() => void) | undefined;
  const counts: Record<AgentName, number> = { claude: 0, codex: 0, antigravity: 0 };
  const usableMap: Record<AgentName, boolean> = { claude: true, codex: true, antigravity: true };
  const modelsMap: Record<AgentName, string[] | undefined> = {
    claude: undefined,
    codex: ['gpt-5.4', 'gpt-5.4-mini'],
    antigravity: ['gemini-2.5-pro'],
  };
  const lastModels: Partial<Record<AgentName, string | undefined>> = {};
  let behaviorMode: FixtureBehavior = 'default';
  let quotaPending = false;

  const waitIfHeld = async () => {
    if (!holdLive) return;
    await new Promise<void>(resolve => {
      releaseWaiter = resolve;
    });
  };

  const waitIfStep2Held = async () => {
    if (!holdStep2) return;
    await new Promise<void>(resolve => {
      releaseStep2Waiter = resolve;
    });
  };

  const makeLink = (name: AgentName): AgentLink => ({
    name,
    async detect(): Promise<Detection> {
      const usable = usableMap[name];
      const models = modelsMap[name];
      return {
        agent: name,
        installed: true,
        version: `fake-${name}-1.0`,
        login: usable ? 'subscription' : 'none',
        usable,
        ...(!usable ? { reason: `${name} chưa đăng nhập` } : {}),
        ...(models ? { models } : {}),
      };
    },
    async sessions(): Promise<string[]> {
      return [`sess-${name}-1`];
    },
    async run(options: RunOptions): Promise<RunResult> {
      counts[name] += 1;
      lastModels[name] = options.model;
      const m = /jobId:\s*(job-[^\s]+)/.exec(options.prompt);
      const jobId = m?.[1] ?? 'job-unknown';
      const isParallel = /mode:\s*parallel|Chế độ:\s*parallel/i.test(options.prompt);
      const isRoles = /mode:\s*roles|Chế độ:\s*roles/i.test(options.prompt);
      const isFree = /structure:\s*free|Cấu trúc:\s*free/i.test(options.prompt);
      options.onSession?.(`sess-${name}-1`);

      if (behaviorMode === 'no-valid-output') {
        options.onActivity?.();
        options.onText?.('Đây là câu trả lời bình thường không có lệnh JSON\n');
        return { status: 'completed', sessionId: `sess-${name}-1` };
      }

      if (behaviorMode === 'quota-fallback' && quotaPending) {
        quotaPending = false;
        options.onActivity?.();
        return { status: 'quota', error: '429', sessionId: `sess-${name}-1` };
      }

      if (behaviorMode === 'unreadable-and-activity') {
        options.onActivity?.();
        options.onText?.('Không phải JSON dòng 1\n');
        options.onText?.('{"jobId":"wrong-job","seq":1,"type":"done"}\n');
        options.onText?.(JSON.stringify({
          jobId,
          seq: 1,
          type: 'batch',
          edits: [{ frame: 1, op: 'paint', color: C2, points: [[1, 1]] }],
        }) + '\n');
        await waitIfHeld();
        if (options.signal?.aborted) {
          return { status: 'cancelled', sessionId: `sess-${name}-1` };
        }
        options.onText?.(JSON.stringify({ jobId, seq: 2, type: 'done' }) + '\n');
        return { status: 'completed', sessionId: `sess-${name}-1` };
      }

      if (isFree) {
        const freeFrames: FreeFrame[] = [
          { from: 1, ms: 70, phase: 'windup', paint: [{ color: C4, points: [[1, 1]] }] },
          { from: 1, ms: 70, phase: 'windup' },
          { from: 2, ms: 60, phase: 'windup' },
          { from: 3, ms: 50, phase: 'swing' },
          { from: 3, ms: 50, phase: 'swing' },
          { from: 4, ms: 50, phase: 'swing' },
          { from: 4, ms: 50, phase: 'swing' },
          { from: 5, ms: 90, phase: 'recover' },
          { from: 6, ms: 90, phase: 'recover' },
          { from: 7, ms: 120, phase: 'flourish', paint: [{ color: C3, points: [[2, 2]] }] },
        ];
        options.onText?.(JSON.stringify({
          jobId,
          seq: 1,
          type: 'progress',
          text: 'Dựng 10 khung tự do\nHoàn tất pha flourish',
        }) + '\n');
        options.onText?.(JSON.stringify({
          jobId,
          seq: 2,
          type: 'frames',
          frames: freeFrames,
        }) + '\n');
        options.onText?.(JSON.stringify({ jobId, seq: 3, type: 'done' }) + '\n');
        return { status: 'completed', sessionId: `sess-${name}-1` };
      }

      if (isRoles) {
        if (name === 'claude') {
          options.onText?.(JSON.stringify({
            jobId,
            seq: 1,
            type: 'batch',
            edits: [{ frame: 1, op: 'paint', color: C2, points: [[1, 0]] }],
          }) + '\n');
          options.onText?.(JSON.stringify({ jobId, seq: 2, type: 'done' }) + '\n');
        } else if (name === 'codex') {
          options.onText?.(JSON.stringify({
            jobId,
            seq: 1,
            type: 'progress',
            text: 'Bước 2 đang chạy nền',
          }) + '\n');
          await waitIfStep2Held();
          if (options.signal?.aborted) {
            return { status: 'cancelled', sessionId: `sess-${name}-1` };
          }
          options.onText?.(JSON.stringify({
            jobId,
            seq: 2,
            type: 'batch',
            edits: [{ frame: 1, op: 'paint', color: C3, points: [[1, 1]] }],
          }) + '\n');
          options.onText?.(JSON.stringify({ jobId, seq: 3, type: 'done' }) + '\n');
        } else {
          options.onText?.(JSON.stringify({
            jobId,
            seq: 1,
            type: 'batch',
            edits: [{ frame: 1, op: 'paint', color: C4, points: [[1, 2]] }],
          }) + '\n');
          options.onText?.(JSON.stringify({ jobId, seq: 2, type: 'done' }) + '\n');
        }
        return { status: 'completed', sessionId: `sess-${name}-1` };
      }

      if (isParallel) {
        if (name === 'claude') {
          options.onText?.(JSON.stringify({
            jobId,
            seq: 1,
            type: 'batch',
            edits: [
              { frame: 1, op: 'paint', color: C2, points: [[0, 0]] },
              { frame: 2, op: 'paint', color: C2, points: [[0, 0]] },
            ],
          }) + '\n');
          options.onText?.(JSON.stringify({ jobId, seq: 2, type: 'done' }) + '\n');
        } else if (name === 'codex') {
          options.onText?.(JSON.stringify({
            jobId,
            seq: 1,
            type: 'batch',
            edits: [
              { frame: 3, op: 'paint', color: C3, points: [[3, 3]] },
              { frame: 4, op: 'paint', color: C3, points: [[3, 3]] },
              { frame: 5, op: 'paint', color: C3, points: [[3, 4]] },
            ],
          }) + '\n');
          options.onText?.(JSON.stringify({ jobId, seq: 2, type: 'done' }) + '\n');
        } else {
          options.onText?.(JSON.stringify({
            jobId,
            seq: 1,
            type: 'batch',
            edits: [
              { frame: 3, op: 'paint', color: C4, points: [[4, 3]] },
              { frame: 5, op: 'paint', color: C4, points: [[4, 4]] },
            ],
          }) + '\n');
          options.onText?.(JSON.stringify({ jobId, seq: 2, type: 'done' }) + '\n');
        }
        return { status: 'completed', sessionId: `sess-${name}-1` };
      }

      // Single / live streaming job with multi-line HTML-like progress text (Item 7)
      options.onText?.(JSON.stringify({
        jobId,
        seq: 1,
        type: 'progress',
        text: 'Dòng 1: Đang xử lý lô đầu tiên\n<img src=x onerror=window.__xss=1><b>Dòng 2</b>',
      }) + '\n');
      options.onText?.(JSON.stringify({
        jobId,
        seq: 2,
        type: 'batch',
        edits: [{ frame: 1, op: 'paint', color: C3, points: [[0, 0], [0, 1]] }],
      }) + '\n');

      await waitIfHeld();
      if (options.signal?.aborted) {
        return { status: 'cancelled', sessionId: `sess-${name}-1` };
      }

      options.onText?.(JSON.stringify({
        jobId,
        seq: 3,
        type: 'batch',
        edits: [{ frame: 1, op: 'paint', color: C3, points: [[0, 2]] }],
      }) + '\n');
      options.onText?.(JSON.stringify({
        jobId,
        seq: 4,
        type: 'done',
      }) + '\n');
      return { status: 'completed', sessionId: `sess-${name}-1` };
    },
  });

  const bridge = await serveBridge({
    dataDir,
    workRoot,
    pageFile,
    links: {
      claude: makeLink('claude'),
      codex: makeLink('codex'),
      antigravity: makeLink('antigravity'),
    },
    sources: () => sources,
  });

  return {
    bridge,
    pageFile,
    fileUrl: pathToFileURL(pageFile).href,
    bridgeUrlWithToken: `${bridge.url}#token=${encodeURIComponent(bridge.token)}`,
    sources,
    setUsable(overrides: Partial<Record<AgentName, boolean>>) {
      usableMap.claude = overrides.claude ?? true;
      usableMap.codex = overrides.codex ?? true;
      usableMap.antigravity = overrides.antigravity ?? true;
    },
    setBehavior(mode: FixtureBehavior) {
      behaviorMode = mode;
      quotaPending = mode === 'quota-fallback';
    },
    lastModelFor(agent: AgentName) {
      return lastModels[agent];
    },
    holdNextLiveJob() {
      holdLive = true;
    },
    releaseLiveJob() {
      holdLive = false;
      const r = releaseWaiter;
      releaseWaiter = undefined;
      r?.();
    },
    holdRolesStep2() {
      holdStep2 = true;
    },
    releaseRolesStep2() {
      holdStep2 = false;
      const r = releaseStep2Waiter;
      releaseStep2Waiter = undefined;
      r?.();
    },
    resetRunCounts() {
      counts.claude = 0;
      counts.codex = 0;
      counts.antigravity = 0;
    },
    runCounts() {
      return { ...counts };
    },
    async close() {
      releaseWaiter?.();
      releaseStep2Waiter?.();
      await bridge.close();
      try {
        rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      } catch {
        /* ignore Windows temp cleanup lock */
      }
    },
  };
}
