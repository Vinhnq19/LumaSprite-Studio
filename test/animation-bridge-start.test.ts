import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { isPidAlive, probeBridge } from '../src/node/bridge/launch.ts';
import { serveStudio } from '../src/node/studio/server.ts';
import type { Source } from '../src/workbench/animation-edit.ts';

function makeFakeSource(): Record<string, Source> {
  const w = 4;
  const h = 4;
  const ink = 0x112233ff;
  const joints: Record<string, [number, number]> = {
    hip: [2, 2], neck: [2, 1], head: [2, 0],
    elbowN: [1, 1], handN: [1, 2], kneeN: [2, 3], footN: [2, 3],
    elbowF: [3, 1], handF: [3, 2], kneeF: [2, 3], footF: [2, 3],
  };
  return {
    'Synth/Idle': {
      id: 'Synth/Idle',
      hash: 'h-start',
      palette: [ink],
      pixels: [Array.from({ length: w * h }, (_, i) => (i === 5 ? ink : 0))],
      motion: {
        version: 1,
        name: 'Idle',
        source: 'synth',
        pivot: [2, 3],
        canvas: [w, h],
        duration: 100,
        count: 1,
        lockFeet: true,
        frames: [{ index: 0, ms: 100, dy: 0, contacts: ['N'], joints }],
      },
    },
  };
}

function makeTempEnv(prefix: string) {
  const root = mkdtempSync(join(tmpdir(), prefix));
  const projectRoot = join(root, 'projects');
  const uiDir = join(root, 'ui');
  const dataDir = join(root, 'bridge-data');
  const workRoot = join(root, 'bridge-work');
  mkdirSync(projectRoot, { recursive: true });
  mkdirSync(uiDir, { recursive: true });
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(workRoot, { recursive: true });
  writeFileSync(join(uiDir, 'index.html'), '<!doctype html><html lang="vi"><body>Studio</body></html>', 'utf8');
  return {
    root,
    projectRoot,
    uiDir,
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

/** The real bridge runs in its own process. It must not give up before a busy machine has attached Studio to it. */
const IDLE_MS = 2000;

async function waitFor(predicate: () => boolean | Promise<boolean>, timeoutMs = 20_000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await predicate()) return;
    await new Promise(r => setTimeout(r, 40));
  }
  throw Error(`Timed out after ${timeoutMs} ms`);
}

test('serveStudio starts without bridge when the page is missing and /animation explains the build command', async () => {
  const env = makeTempEnv('luma-studio-missing-');
  try {
    const sourcesFile = join(env.root, 'missing-sources.json');
    const pageFile = join(env.root, 'missing-index.html');
    const studio = await serveStudio(env.projectRoot, {
      port: 0,
      uiDir: env.uiDir,
      animationBridge: {
        dataDir: env.dataDir,
        sourcesFile,
        pageFile,
        workRoot: env.workRoot,
      },
    });
    try {
      assert.equal(await probeBridge(env.dataDir), undefined);
      assert.equal(existsSync(join(env.dataDir, 'bridge.json')), false);

      const res = await fetch(`${studio.url}animation`, { redirect: 'manual' });
      assert.equal(res.status, 503);
      const html = await res.text();
      assert.match(html, /npm run build/);
    } finally {
      await studio.close();
    }
  } finally {
    env.cleanup();
  }
});

test('serveStudio without animationBridge does not start bridge and /animation returns 503', async () => {
  const env = makeTempEnv('luma-studio-nobridge-');
  try {
    const studio = await serveStudio(env.projectRoot, {
      port: 0,
      uiDir: env.uiDir,
    });
    try {
      const res = await fetch(`${studio.url}animation`, { redirect: 'manual' });
      assert.equal(res.status, 503);
      const html = await res.text();
      assert.match(html, /npm run build/);
    } finally {
      await studio.close();
    }
  } finally {
    env.cleanup();
  }
});

test('serveStudio holds studio attachment past idleGraceMs, redirects /animation, and bridge exits after studio.close()', async () => {
  const env = makeTempEnv('luma-studio-bridge-');
  try {
    const sourcesFile = join(env.root, 'sources.json');
    const pageFile = join(env.root, 'workbench.html');
    writeFileSync(sourcesFile, JSON.stringify(makeFakeSource()), 'utf8');
    writeFileSync(pageFile, '<!doctype html><html lang="vi"><body>Workbench OK</body></html>', 'utf8');

    const studio = await serveStudio(env.projectRoot, {
      port: 0,
      uiDir: env.uiDir,
      animationBridge: {
        dataDir: env.dataDir,
        sourcesFile,
        pageFile,
        workRoot: env.workRoot,
        idleGraceMs: IDLE_MS,
      },
    });
    let pid = 0;
    try {
      // Wait for background bridge startup + studio attach
      await waitFor(async () => (await probeBridge(env.dataDir)) !== undefined);
      const info = (await probeBridge(env.dataDir))!;
      pid = info.pid;

      // With Studio open and NO window attached, bridge stays alive well past idleGraceMs
      await new Promise(r => setTimeout(r, IDLE_MS + 500));
      const stillAlive = await probeBridge(env.dataDir);
      assert.equal(stillAlive?.pid, pid);
      assert.equal(isPidAlive(pid), true);

      const res = await fetch(`${studio.url}animation`, { redirect: 'manual' });
      assert.equal(res.status, 302);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.equal(res.headers.get('location'), `http://127.0.0.1:${info.port}/#token=${encodeURIComponent(info.token)}`);

      const pageRes = await fetch(`http://127.0.0.1:${info.port}/`);
      assert.equal(pageRes.status, 200);
      assert.match(await pageRes.text(), /Workbench OK/);

      const projRes = await fetch(`http://127.0.0.1:${info.port}/api/projects`, {
        headers: { Authorization: `Bearer ${info.token}` },
      });
      assert.equal(projRes.status, 200);
      const projBody = (await projRes.json()) as { projects: unknown[] };
      assert.deepEqual(projBody.projects, []);
    } finally {
      await studio.close();
    }

    // After studio.close(), studio attach closes and bridge exits on its own
    await waitFor(() => !existsSync(join(env.dataDir, 'bridge.json')) && !isPidAlive(pid));
  } finally {
    env.cleanup();
  }
});

test('serveStudio starts immediately with broken dataDir and /animation reports Vietnamese error', async () => {
  const env = makeTempEnv('luma-studio-broken-');
  try {
    const sourcesFile = join(env.root, 'sources.json');
    const pageFile = join(env.root, 'workbench.html');
    const brokenDataDir = join(env.root, 'file-not-dir');
    writeFileSync(sourcesFile, JSON.stringify(makeFakeSource()), 'utf8');
    writeFileSync(pageFile, '<!doctype html><html lang="vi"><body>Workbench OK</body></html>', 'utf8');
    writeFileSync(brokenDataDir, 'not a directory', 'utf8');

    const t0 = Date.now();
    const studio = await serveStudio(env.projectRoot, {
      port: 0,
      uiDir: env.uiDir,
      animationBridge: {
        dataDir: brokenDataDir,
        sourcesFile,
        pageFile,
        workRoot: env.workRoot,
      },
    });
    const startMs = Date.now() - t0;
    assert.ok(startMs < 2000, `serveStudio took too long: ${startMs}ms`);

    try {
      const homeRes = await fetch(studio.url);
      assert.equal(homeRes.status, 200);

      const animRes = await fetch(`${studio.url}animation`, { redirect: 'manual' });
      assert.equal(animRes.status, 503);
      const html = await animRes.text();
      assert.match(html, /Không khởi động được cầu nối Animation Workbench/);
    } finally {
      await studio.close();
    }
  } finally {
    env.cleanup();
  }
});

test('if bridge dies later, /animation restarts it and re-attaches studio', async () => {
  const env = makeTempEnv('luma-studio-restart-');
  try {
    const sourcesFile = join(env.root, 'sources.json');
    const pageFile = join(env.root, 'workbench.html');
    writeFileSync(sourcesFile, JSON.stringify(makeFakeSource()), 'utf8');
    writeFileSync(pageFile, '<!doctype html><html lang="vi"><body>Workbench OK</body></html>', 'utf8');

    const studio = await serveStudio(env.projectRoot, {
      port: 0,
      uiDir: env.uiDir,
      animationBridge: {
        dataDir: env.dataDir,
        sourcesFile,
        pageFile,
        workRoot: env.workRoot,
        idleGraceMs: IDLE_MS,
      },
    });
    let pid2 = 0;
    try {
      await waitFor(async () => (await probeBridge(env.dataDir)) !== undefined);
      const info1 = (await probeBridge(env.dataDir))!;
      process.kill(info1.pid);
      await waitFor(() => !isPidAlive(info1.pid));

      const res = await fetch(`${studio.url}animation`, { redirect: 'manual' });
      assert.equal(res.status, 302);
      const info2 = (await probeBridge(env.dataDir))!;
      assert.ok(info2);
      assert.notEqual(info2.pid, info1.pid);
      pid2 = info2.pid;
      assert.equal(res.headers.get('location'), `http://127.0.0.1:${info2.port}/#token=${encodeURIComponent(info2.token)}`);

      // Re-attached studio keeps the restarted bridge alive past idleGraceMs
      await new Promise(r => setTimeout(r, IDLE_MS + 500));
      assert.equal((await probeBridge(env.dataDir))?.pid, pid2);
      assert.equal(isPidAlive(pid2), true);
    } finally {
      await studio.close();
    }
    await waitFor(() => !existsSync(join(env.dataDir, 'bridge.json')) && !isPidAlive(pid2));
  } finally {
    env.cleanup();
  }
});

// `npm run studio` runs dist/, not src/. The build once rewrote the bridge script's path to a file that does not exist,
// and every test above still passed. Needs a current `npm run build`.
test('the built Studio opens /animation', async () => {
  const env = makeTempEnv('luma-studio-built-');
  try {
    const sourcesFile = join(env.root, 'sources.json');
    const pageFile = join(env.root, 'workbench.html');
    writeFileSync(sourcesFile, JSON.stringify(makeFakeSource()), 'utf8');
    writeFileSync(pageFile, '<!doctype html><html lang="vi"><body>Workbench OK</body></html>', 'utf8');
    const built = await import(new URL('../dist/node/studio/server.js', import.meta.url).href) as { serveStudio: typeof serveStudio };
    const studio = await built.serveStudio(env.projectRoot, {
      port: 0,
      uiDir: env.uiDir,
      animationBridge: { dataDir: env.dataDir, sourcesFile, pageFile, workRoot: env.workRoot, idleGraceMs: IDLE_MS },
    });
    let pid = 0;
    try {
      const res = await fetch(`${studio.url}animation`, { redirect: 'manual' });
      assert.equal(res.status, 302, await res.text());
      pid = (await probeBridge(env.dataDir))!.pid;
    } finally {
      await studio.close();
    }
    await waitFor(() => !isPidAlive(pid));
  } finally {
    env.cleanup();
  }
});
