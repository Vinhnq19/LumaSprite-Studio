import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  closeSync, existsSync, mkdirSync, openSync, readFileSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BridgeInfo } from './http.ts';
import { BridgeError, containPath } from './store.ts';

const EMPTY_LOCK_GRACE_MS = 2500;
const PID_REUSE_TOLERANCE_MS = 2000;

export interface EnsureBridgeOptions {
  sourcesFile?: string;
  workRoot?: string;
  port?: number;
  pageFile?: string;
  idleGraceMs?: number;
  timeoutMs?: number;
  cliScript?: string;
}

export interface LockFileData {
  pid: number;
  nonce: string;
  instance?: string;
  startedAt: number;
}

export interface ExclusiveLockHandle {
  lockPath: string;
  nonce: string;
  release(): void;
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

export function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return code === 'EPERM';
  }
}

export function getProcessStartTimeMs(pid: number): number | undefined {
  if (!Number.isInteger(pid) || pid <= 0) return undefined;
  try {
    if (process.platform === 'win32') {
      const out = execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p) { [int64]($p.StartTime.ToUniversalTime() - [datetime]'1970-01-01T00:00:00Z').TotalMilliseconds }`,
        ],
        { encoding: 'utf8', windowsHide: true, timeout: 2000 },
      ).trim();
      if (!out) return undefined;
      const ms = Number(out);
      return Number.isFinite(ms) ? ms : undefined;
    }
    if (process.platform === 'linux') {
      const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
      const rparen = stat.lastIndexOf(')');
      if (rparen < 0) return undefined;
      const fields = stat.slice(rparen + 2).split(' ');
      const startTicks = Number(fields[19]);
      const procStat = readFileSync('/proc/stat', 'utf8');
      const m = /^btime\s+(\d+)/m.exec(procStat);
      if (!m || !Number.isFinite(startTicks)) return undefined;
      return Number(m[1]) * 1000 + Math.round((startTicks / 100) * 1000);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function isLockStale(
  lockPath: string,
  emptyGraceMs: number,
  checkPidReuse: boolean,
): { stale: boolean; raw?: string; data?: Partial<LockFileData> } {
  if (!existsSync(lockPath)) return { stale: false };
  let raw: string;
  let mtimeMs: number;
  try {
    const st = statSync(lockPath);
    mtimeMs = st.mtimeMs;
    raw = readFileSync(lockPath, 'utf8');
  } catch {
    return { stale: false };
  }

  let data: Partial<LockFileData>;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { stale: Date.now() - mtimeMs >= emptyGraceMs, raw };
    }
    data = parsed as Partial<LockFileData>;
  } catch {
    // Empty or malformed lock file is recovered by its mtime after the grace window.
    return { stale: Date.now() - mtimeMs >= emptyGraceMs, raw };
  }

  if (typeof data.pid !== 'number') {
    return { stale: Date.now() - mtimeMs >= emptyGraceMs, raw, data };
  }

  if (!isPidAlive(data.pid)) {
    return { stale: true, raw, data };
  }

  if (checkPidReuse && typeof data.startedAt === 'number' && data.pid !== process.pid) {
    if (Date.now() - data.startedAt > 500) {
      const osStartMs = getProcessStartTimeMs(data.pid);
      if (osStartMs !== undefined && osStartMs > data.startedAt + PID_REUSE_TOLERANCE_MS) {
        return { stale: true, raw, data };
      }
    }
  }

  return { stale: false, raw, data };
}

function writeLockExclusive(lockPath: string, payload: LockFileData): boolean {
  try {
    const fd = openSync(lockPath, 'wx');
    try {
      writeFileSync(fd, JSON.stringify(payload), 'utf8');
    } finally {
      closeSync(fd);
    }
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'EEXIST') return false;
    throw err;
  }
}

/**
 * Try once to acquire `lockPath`, performing race-free stale takeover via a `.recover` guard
 * so two concurrent callers never unlink a freshly created lock.
 */
export function tryAcquireExclusiveLock(
  lockPath: string,
  opts: { instance?: string; emptyGraceMs?: number; checkPidReuse?: boolean } = {},
): ExclusiveLockHandle | undefined {
  const nonce = randomBytes(12).toString('hex');
  const payload: LockFileData = {
    pid: process.pid,
    nonce,
    ...(opts.instance !== undefined ? { instance: opts.instance } : {}),
    startedAt: Date.now(),
  };

  if (!writeLockExclusive(lockPath, payload)) {
    const emptyGraceMs = opts.emptyGraceMs ?? EMPTY_LOCK_GRACE_MS;
    const checkPidReuse = opts.checkPidReuse ?? true;
    const first = isLockStale(lockPath, emptyGraceMs, checkPidReuse);
    if (!first.stale) return undefined;

    const recoverPath = `${lockPath}.recover`;
    let guardFd: number | undefined;
    try {
      guardFd = openSync(recoverPath, 'wx');
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'EEXIST') {
        try {
          if (Date.now() - statSync(recoverPath).mtimeMs > emptyGraceMs) {
            unlinkSync(recoverPath);
          }
        } catch {
          /* ignore */
        }
        return undefined;
      }
      throw err;
    }

    let acquired = false;
    try {
      const recheck = isLockStale(lockPath, emptyGraceMs, checkPidReuse);
      if (recheck.stale && recheck.raw === first.raw) {
        try {
          unlinkSync(lockPath);
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
        }
        acquired = writeLockExclusive(lockPath, payload);
      }
    } finally {
      try {
        closeSync(guardFd);
      } catch {
        /* ignore */
      }
      try {
        unlinkSync(recoverPath);
      } catch {
        /* ignore */
      }
    }
    if (!acquired) return undefined;
  }

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    try {
      if (!existsSync(lockPath)) return;
      const data = JSON.parse(readFileSync(lockPath, 'utf8')) as Partial<LockFileData>;
      if (data.nonce === nonce) {
        unlinkSync(lockPath);
      }
    } catch {
      /* ignore lock cleanup errors */
    }
  };

  return { lockPath, nonce, release };
}

export function acquireOwnerLock(dataDir: string, instance: string): ExclusiveLockHandle {
  const absDir = resolve(dataDir);
  mkdirSync(absDir, { recursive: true });
  const ownerPath = containPath(absDir, 'bridge.owner.lock');
  const handle = tryAcquireExclusiveLock(ownerPath, { instance, checkPidReuse: true });
  if (!handle) {
    throw new BridgeError('Một máy chủ cầu nối khác đang quản lý thư mục dữ liệu này', 409, 'BRIDGE_ALREADY_RUNNING');
  }
  const onExit = () => handle.release();
  process.once('exit', onExit);
  return {
    lockPath: handle.lockPath,
    nonce: handle.nonce,
    release: () => {
      process.removeListener('exit', onExit);
      handle.release();
    },
  };
}

export function isOwnerLockAlive(dataDir: string): boolean {
  const absDir = resolve(dataDir);
  const ownerPath = containPath(absDir, 'bridge.owner.lock');
  if (!existsSync(ownerPath)) return false;
  return !isLockStale(ownerPath, EMPTY_LOCK_GRACE_MS, true).stale;
}

export async function probeBridge(dataDir: string): Promise<BridgeInfo | undefined> {
  const absDir = resolve(dataDir);
  const infoPath = containPath(absDir, 'bridge.json');
  if (!existsSync(infoPath)) return undefined;

  let info: BridgeInfo;
  try {
    const parsed = JSON.parse(readFileSync(infoPath, 'utf8')) as Partial<BridgeInfo>;
    if (
      typeof parsed.port !== 'number' ||
      typeof parsed.pid !== 'number' ||
      typeof parsed.instance !== 'string' ||
      typeof parsed.token !== 'string'
    ) {
      return undefined;
    }
    info = parsed as BridgeInfo;
  } catch {
    return undefined;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const res = await fetch(`http://127.0.0.1:${info.port}/api/health`, {
        headers: { Authorization: `Bearer ${info.token}` },
        signal: controller.signal,
      });
      if (!res.ok) return undefined;
      const body = (await res.json()) as { ok?: boolean; instance?: string };
      if (body.ok === true && body.instance === info.instance) {
        return info;
      }
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return undefined;
  }
}

function defaultCliScript(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '../../../scripts/studio-bridge.ts');
}

export async function ensureBridge(
  dataDir: string,
  options: EnsureBridgeOptions = {},
): Promise<BridgeInfo> {
  const absDataDir = resolve(dataDir);
  mkdirSync(absDataDir, { recursive: true });

  const fast = await probeBridge(absDataDir);
  if (fast) return fast;

  const lockPath = containPath(absDataDir, 'bridge.lock');
  const infoPath = containPath(absDataDir, 'bridge.json');
  const timeoutMs = options.timeoutMs ?? 15000;
  const deadline = Date.now() + timeoutMs;

  let startupLock: ExclusiveLockHandle | undefined;
  while (Date.now() < deadline) {
    const live = await probeBridge(absDataDir);
    if (live) return live;

    // A live owner lock means a bridge process is starting up or busy (slow bridge, not dead).
    if (isOwnerLockAlive(absDataDir)) {
      await sleep(40);
      continue;
    }

    startupLock = tryAcquireExclusiveLock(lockPath, { checkPidReuse: true });
    if (startupLock) break;
    await sleep(40);
  }

  if (!startupLock) {
    const live = await probeBridge(absDataDir);
    if (live) return live;
    throw new BridgeError('Hết thời gian chờ khóa khởi động cầu nối', 504, 'BRIDGE_LOCK_TIMEOUT');
  }

  try {
    const already = await probeBridge(absDataDir);
    if (already) return already;

    // If a slow bridge owns the data directory, wait for it instead of spawning another.
    if (!isOwnerLockAlive(absDataDir)) {
      try {
        if (existsSync(infoPath)) unlinkSync(infoPath);
      } catch {
        /* ignore stale removal failure */
      }

      const cliScript = resolve(options.cliScript ?? defaultCliScript());
      const args: string[] = [
        '--experimental-strip-types',
        '--disable-warning=ExperimentalWarning',
        cliScript,
        'serve',
        '--data',
        absDataDir,
      ];
      if (options.sourcesFile) args.push('--sources', resolve(options.sourcesFile));
      if (options.workRoot) args.push('--work-root', resolve(options.workRoot));
      if (options.port !== undefined) args.push('--port', String(options.port));
      if (options.pageFile) args.push('--page', resolve(options.pageFile));
      if (options.idleGraceMs !== undefined) args.push('--idle-ms', String(options.idleGraceMs));

      const child = spawn(process.execPath, args, {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      let exitedEarly = false;
      let exitCode: number | null = null;
      child.once('exit', code => {
        exitedEarly = true;
        exitCode = code;
      });
      child.unref();

      while (Date.now() < deadline) {
        const live = await probeBridge(absDataDir);
        if (live) return live;
        if (exitedEarly && !isOwnerLockAlive(absDataDir)) {
          throw new BridgeError(`Tiến trình cầu nối thoát sớm (${String(exitCode)})`, 500, 'BRIDGE_EXITED');
        }
        await sleep(40);
      }
    } else {
      while (Date.now() < deadline) {
        const live = await probeBridge(absDataDir);
        if (live) return live;
        await sleep(40);
      }
    }

    throw new BridgeError('Hết thời gian chờ cầu nối sẵn sàng', 504, 'BRIDGE_START_TIMEOUT');
  } finally {
    startupLock.release();
  }
}
