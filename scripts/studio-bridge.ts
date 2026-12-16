import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { isLayerProject, type Source } from '../src/workbench/animation-edit.ts';
import { agents } from '../src/node/bridge/agents.ts';
import { serveBridge, type BridgeInfo } from '../src/node/bridge/http.ts';
import { readProjectSources } from '../src/node/bridge/project-sources.ts';
import { probeBridge } from '../src/node/bridge/launch.ts';
import { BridgeError, containPath, defaultBridgeDataDir } from '../src/node/bridge/store.ts';

function parseFlags(args: string[]): { positional: string[]; flags: Record<string, string> } {
  const positional: string[] = [];
  const flags: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const val = args[i + 1];
      if (val === undefined || val.startsWith('--')) {
        throw Error(`Thiếu giá trị cho tham số --${key}`);
      }
      flags[key] = val;
      i++;
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function readBridgeInfo(dataDir: string): BridgeInfo {
  const infoPath = containPath(resolve(dataDir), 'bridge.json');
  if (!existsSync(infoPath)) {
    throw Error('Không tìm thấy bridge.json. Cầu nối chưa chạy.');
  }
  return JSON.parse(readFileSync(infoPath, 'utf8')) as BridgeInfo;
}

function readAllStdin(): Promise<string> {
  return new Promise((ok, fail) => {
    const chunks: Buffer[] = [];
    process.stdin.on('data', chunk => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    process.stdin.on('end', () => ok(Buffer.concat(chunks).toString('utf8')));
    process.stdin.on('error', fail);
  });
}

async function cmdServe(flags: Record<string, string>): Promise<void> {
  const dataDir = resolve(flags.data ?? defaultBridgeDataDir());
  const sourcesFile = flags.sources ? resolve(flags.sources) : undefined;
  // Read again when the file changes: the built-in clips may be built while Studio is open.
  let builtIn: { stamp: number; clips: Record<string, Source> } = { stamp: -1, clips: {} };
  const builtInClips = () => {
    const stamp = sourcesFile && existsSync(sourcesFile) ? statSync(sourcesFile).mtimeMs : 0;
    if (stamp !== builtIn.stamp) builtIn = { stamp, clips: stamp ? JSON.parse(readFileSync(sourcesFile!, 'utf8')) as Record<string, Source> : {} };
    return builtIn.clips;
  };

  let server;
  try {
    server = await serveBridge({
      dataDir,
      workRoot: flags['work-root'] ? resolve(flags['work-root']) : undefined,
      port: flags.port !== undefined ? Number(flags.port) : undefined,
      pageFile: flags.page ? resolve(flags.page) : undefined,
      idleGraceMs: flags['idle-ms'] !== undefined ? Number(flags['idle-ms']) : undefined,
      links: agents,
      sources: projectId => readProjectSources(dataDir, projectId) ?? (isLayerProject(projectId) ? {} : builtInClips()),
      onShutdown: () => {
        process.exit(0);
      },
    });
  } catch (err) {
    if (err instanceof BridgeError && err.code === 'BRIDGE_ALREADY_RUNNING') {
      process.stdout.write(JSON.stringify({ ok: true, alreadyRunning: true }) + '\n');
      process.exit(0);
    }
    throw err;
  }

  const shutdown = async () => {
    await server.close();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());

  process.stdout.write(JSON.stringify({ ok: true, port: server.port, pid: process.pid, instance: server.instance }) + '\n');
}

async function cmdFetch(positional: string[], flags: Record<string, string>): Promise<void> {
  const code = positional[0];
  if (!code) throw Error('Thiếu mã yêu cầu');
  const dataDir = resolve(flags.data ?? defaultBridgeDataDir());
  const info = readBridgeInfo(dataDir);
  const res = await fetch(`http://127.0.0.1:${info.port}/api/codes/fetch`, {
    method: 'POST',
    headers: {
      'authorization': `Bearer ${code}`,
      'content-type': 'application/json',
    },
    body: '{}',
  });
  const data = (await res.json()) as { prompt?: string; error?: string };
  if (!res.ok) throw Error(data.error ?? `Lỗi ${res.status}`);
  process.stdout.write((data.prompt ?? '') + '\n');
}

async function cmdSubmit(positional: string[], flags: Record<string, string>): Promise<void> {
  const code = positional[0];
  const fileArg = positional[1];
  if (!code || !fileArg) throw Error('Cần truyền mã yêu cầu và đường dẫn tệp hoặc "-"');
  const dataDir = resolve(flags.data ?? defaultBridgeDataDir());
  const info = readBridgeInfo(dataDir);
  const text = fileArg === '-' ? await readAllStdin() : readFileSync(resolve(fileArg), 'utf8');
  const res = await fetch(`http://127.0.0.1:${info.port}/api/codes/submit`, {
    method: 'POST',
    headers: {
      'authorization': `Bearer ${code}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ text }),
  });
  const data = await res.json();
  if (!res.ok) {
    const errObj = data as { error?: string };
    throw Error(errObj.error ?? `Lỗi ${res.status}`);
  }
  process.stdout.write(JSON.stringify(data) + '\n');
}

async function cmdStatus(flags: Record<string, string>): Promise<void> {
  const dataDir = resolve(flags.data ?? defaultBridgeDataDir());
  const live = await probeBridge(dataDir);
  if (!live) {
    process.stdout.write(JSON.stringify({ running: false }) + '\n');
    process.exitCode = 1;
    return;
  }
  process.stdout.write(JSON.stringify({ running: true, port: live.port, pid: live.pid, instance: live.instance }) + '\n');
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  const { positional, flags } = parseFlags(rest);
  if (command === 'serve') {
    await cmdServe(flags);
    return;
  }
  if (command === 'fetch') {
    await cmdFetch(positional, flags);
    return;
  }
  if (command === 'submit') {
    await cmdSubmit(positional, flags);
    return;
  }
  if (command === 'status') {
    await cmdStatus(flags);
    return;
  }
  throw Error('Lệnh không hợp lệ. Dùng: serve | fetch | submit | status');
}

main().catch(err => {
  process.stderr.write((err instanceof Error ? err.message : String(err)) + '\n');
  process.exit(1);
});
