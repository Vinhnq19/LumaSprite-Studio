import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { dirname, extname, resolve } from 'node:path';
import type { Source } from '../../workbench/animation-edit.ts';
import type { Composition, Decision, PerFrame, TrackedEdit } from '../../workbench/agent-edit/contract.ts';
import type { Rect } from '../../workbench/layer-shift.ts';
import type { AgentLink, AgentName } from './agents.ts';
import { Bridge, type HandoverInput, type PreviewTarget } from './bridge.ts';
import { acquireOwnerLock } from './launch.ts';
import { assertProjectId, BridgeError, containPath, writeJsonAtomic } from './store.ts';

const MAX_BODY_BYTES = 1024 * 1024;

/** The page arrives with its token, so another site must not be able to show it and steer the owner's clicks. */
const NO_FRAMING = { 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" };

const STATIC_MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

export interface BridgeInfo {
  port: number;
  pid: number;
  instance: string;
  token: string;
}

export interface ServeBridgeOptions {
  dataDir: string;
  workRoot?: string;
  links: Partial<Record<AgentName, AgentLink>>;
  sources: (projectId: string) => Record<string, Source>;
  port?: number;
  token?: string;
  maxRunning?: number;
  idleGraceMs?: number;
  stallMs?: number;
  pageFile?: string;
  staticDir?: string;
  onShutdown?: () => void;
}

export interface BridgeServer {
  port: number;
  host: '127.0.0.1';
  url: string;
  instance: string;
  token: string;
  infoPath: string;
  bridge: Bridge;
  projectToken(projectId: string): string;
  close(): Promise<void>;
}

export function projectTokenOf(mainToken: string, projectId: string): string {
  const id = assertProjectId(projectId);
  return createHmac('sha256', mainToken).update(id, 'utf8').digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  let diff = 0;
  for (let i = 0; i < bufA.length; i++) {
    diff |= bufA[i] ^ bufB[i];
  }
  return diff === 0;
}

function extractBearer(req: IncomingMessage): string | undefined {
  const auth = req.headers.authorization;
  if (typeof auth !== 'string') return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match ? match[1].trim() : undefined;
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new BridgeError('Nội dung yêu cầu vượt giới hạn 1 MB', 413, 'BODY_TOO_LARGE');
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new BridgeError('JSON không hợp lệ', 400, 'INVALID_JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new BridgeError('Dữ liệu JSON phải là một đối tượng', 400, 'INVALID_JSON_OBJECT');
  }
  return parsed as Record<string, unknown>;
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

function isAllowedOrigin(origin: string | undefined, port: number): boolean {
  if (origin === undefined) return true;
  return origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`;
}

function isAllowedHost(host: string | undefined): boolean {
  if (typeof host !== 'string') return false;
  return /^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(host);
}

function parsePreviewTarget(body: Record<string, unknown>): PreviewTarget {
  if (body.composition !== undefined) {
    return body.composition as Composition;
  }
  if (body.candidateId !== undefined && body.pairs !== undefined) {
    return {
      candidateId: String(body.candidateId),
      pairs: body.pairs as [number, number][],
      regions: (body.regions ?? []) as Rect[] | PerFrame<Rect[]>,
    };
  }
  return String(body.candidateId ?? '');
}

const DATA_SLOT = '<!--data-->';
const emptyPage = (text: string) => `<!doctype html><html lang="vi"><meta charset="utf-8"><title>Giao việc cho agent</title><body><p>${text}</p></body></html>`;

export async function serveBridge(options: ServeBridgeOptions): Promise<BridgeServer> {
  const dataDir = resolve(options.dataDir);
  // Beside the data folder, not in it: bridge.json there holds the token that can do everything, approving included.
  const workRoot = resolve(options.workRoot ?? dataDir + '-work');
  const token = options.token ?? randomBytes(24).toString('hex');
  const instance = randomBytes(12).toString('hex');
  const infoPath = containPath(dataDir, 'bridge.json');

  // Item 19: Acquire exclusive lifetime ownership of the data folder BEFORE recovery or bridge start.
  const ownerLock = acquireOwnerLock(dataDir, instance);

  const pageFile = options.pageFile ? resolve(options.pageFile) : undefined;
  const staticDir = options.staticDir
    ? resolve(options.staticDir)
    : (pageFile ? dirname(pageFile) : undefined);

  const streams = new Set<{ res: ServerResponse; cleanup: () => void }>();
  let serverPort = 0;
  let closed = false;

  let closeImpl: () => Promise<void> = async () => {};

  let bridge: Bridge;
  try {
    bridge = new Bridge({
      dataDir,
      workRoot,
      links: options.links,
      sources: options.sources,
      maxRunning: options.maxRunning,
      idleGraceMs: options.idleGraceMs,
      stallMs: options.stallMs,
      onIdle: () => {
        void closeImpl().then(() => {
          options.onShutdown?.();
        });
      },
    });
  } catch (err) {
    ownerLock.release();
    throw err;
  }

  const requireMainToken = (req: IncomingMessage): string => {
    const bearer = extractBearer(req);
    if (!bearer) throw new BridgeError('Thiếu mã xác thực Bearer', 401, 'UNAUTHORIZED');
    if (!safeEqual(bearer, token)) throw new BridgeError('Không có quyền truy cập', 403, 'FORBIDDEN');
    return bearer;
  };

  const requireProjectOrMainToken = (req: IncomingMessage, rawProjectId: string): string => {
    const bearer = extractBearer(req);
    if (!bearer) throw new BridgeError('Thiếu mã xác thực Bearer', 401, 'UNAUTHORIZED');
    const projectId = assertProjectId(rawProjectId);
    if (safeEqual(bearer, token) || safeEqual(bearer, projectTokenOf(token, projectId))) {
      return projectId;
    }
    throw new BridgeError('Không có quyền truy cập dự án này', 403, 'FORBIDDEN');
  };

  const server = createServer(async (req, res) => {
    try {
      if (!isAllowedHost(req.headers.host)) {
        throw new BridgeError('Host không được phép', 403, 'FORBIDDEN_HOST');
      }
      if (!isAllowedOrigin(req.headers.origin, serverPort)) {
        throw new BridgeError('Origin không được phép', 403, 'FORBIDDEN_ORIGIN');
      }

      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const pathname = url.pathname;
      const method = req.method ?? 'GET';

      if (!pathname.startsWith('/api/')) {
        if (method !== 'GET' && method !== 'HEAD') {
          throw new BridgeError('Phương thức không được phép', 405, 'METHOD_NOT_ALLOWED');
        }
        if (pathname === '/' && pageFile && existsSync(pageFile)) {
          const projectId = assertProjectId(url.searchParams.get('project') ?? 'default');
          let page = readFileSync(pageFile, 'utf8');
          // A page without built-in clips gets the clips of one project. Pictures of a Studio project need that project's key.
          if (page.includes(DATA_SLOT)) {
            if (projectId !== 'default' && !safeEqual(url.searchParams.get('key') ?? '', projectTokenOf(token, projectId))) {
              page = emptyPage('Liên kết này đã hết hạn. Quay lại Xưởng Vẽ rồi bấm “Nhờ agent sửa” lần nữa.');
            } else {
              // A Studio page shows the one layer it was opened for. Its project may hold many large ones.
              const all = options.sources(projectId), clip = url.searchParams.get('clip') ?? '', one = projectId !== 'default' && Object.hasOwn(all, clip) ? all[clip] : undefined;
              const data = projectId === 'default' ? all : one ? { [clip]: one } : {};
              page = Object.keys(data).length ? page.replace(DATA_SLOT, () => JSON.stringify(data).replaceAll('<', '\\u003c'))
                : emptyPage(projectId !== 'default' ? 'Bản giao này không còn trên máy. Quay lại Xưởng Vẽ rồi bấm “Nhờ agent sửa” lần nữa.' : 'Máy này chưa có clip animation mẫu. Trong Xưởng Vẽ, chọn một layer rồi bấm “Nhờ agent sửa”.');
            }
          }
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...NO_FRAMING });
          res.end(method === 'HEAD' ? undefined : page);
          return;
        }
        if (staticDir && pathname !== '/') {
          const rel = decodeURIComponent(pathname.slice(1));
          const assetPath = containPath(staticDir, rel);
          if (existsSync(assetPath)) {
            const mime = STATIC_MIME[extname(assetPath).toLowerCase()] ?? 'application/octet-stream';
            res.writeHead(200, { 'content-type': mime, 'cache-control': 'no-cache', ...NO_FRAMING });
            res.end(method === 'HEAD' ? undefined : readFileSync(assetPath));
            return;
          }
        }
        throw new BridgeError('Không tìm thấy trang', 404, 'NOT_FOUND');
      }

      if (pathname === '/api/health' && method === 'GET') {
        requireMainToken(req);
        sendJson(res, 200, { ok: true, instance, pid: process.pid, port: serverPort });
        return;
      }

      if (pathname === '/api/attach' && method === 'GET') {
        requireMainToken(req);
        const kindParam = url.searchParams.get('kind') ?? 'studio';
        if (kindParam !== 'studio' && kindParam !== 'window') {
          throw new BridgeError('Loại kết nối attach không hợp lệ', 400, 'INVALID_ATTACH_KIND');
        }
        const release = bridge.attach(kindParam);
        res.writeHead(200, {
          'content-type': 'application/x-ndjson; charset=utf-8',
          'cache-control': 'no-cache',
          'connection': 'keep-alive',
        });
        res.write(JSON.stringify({ type: 'attached', kind: kindParam, instance }) + '\n');

        let cleaned = false;
        const entry = { res, cleanup: () => {} };
        const cleanup = () => {
          if (cleaned) return;
          cleaned = true;
          streams.delete(entry);
          release();
          if (!res.writableEnded) res.end();
        };
        entry.cleanup = cleanup;
        streams.add(entry);
        req.on('close', cleanup);
        res.on('close', cleanup);
        return;
      }

      if (pathname === '/api/agents' && method === 'GET') {
        requireMainToken(req);
        bridge.touchActivity();
        const agents = await bridge.detectAgents();
        sendJson(res, 200, { agents });
        return;
      }

      if (pathname === '/api/projects') {
        requireMainToken(req);
        bridge.touchActivity();
        if (method === 'GET') {
          sendJson(res, 200, { projects: bridge.listProjects() });
          return;
        }
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const project = bridge.createProject(String(body.id ?? ''), String(body.name ?? ''));
          sendJson(res, 201, { project });
          return;
        }
        throw new BridgeError('Phương thức không được phép', 405, 'METHOD_NOT_ALLOWED');
      }

      if (pathname === '/api/codes/fetch' && method === 'POST') {
        const bearer = extractBearer(req);
        if (!bearer) throw new BridgeError('Thiếu mã xác thực Bearer', 401, 'UNAUTHORIZED');
        const body = await readJsonBody(req);
        const code = safeEqual(bearer, token)
          ? String(body.code ?? '')
          : (() => {
              if (body.code !== undefined && !safeEqual(String(body.code), bearer)) {
                throw new BridgeError('Mã yêu cầu không khớp', 403, 'CODE_MISMATCH');
              }
              return bearer;
            })();
        const result = bridge.fetchCode(code);
        sendJson(res, 200, result);
        return;
      }

      if (pathname === '/api/codes/submit' && method === 'POST') {
        const bearer = extractBearer(req);
        if (!bearer) throw new BridgeError('Thiếu mã xác thực Bearer', 401, 'UNAUTHORIZED');
        const body = await readJsonBody(req);
        const code = safeEqual(bearer, token)
          ? String(body.code ?? '')
          : (() => {
              if (body.code !== undefined && !safeEqual(String(body.code), bearer)) {
                throw new BridgeError('Mã yêu cầu không khớp', 403, 'CODE_MISMATCH');
              }
              return bearer;
            })();
        const lines = body.text !== undefined ? String(body.text) : (body.lines as readonly unknown[]);
        const target = {
          ...(body.attemptId !== undefined ? { attemptId: String(body.attemptId) } : {}),
          ...(body.stepId !== undefined ? { stepId: String(body.stepId) } : {}),
          ...(body.jobId !== undefined ? { jobId: String(body.jobId) } : {}),
        };
        const result = bridge.submitCode(code, lines, target);
        sendJson(res, 200, result);
        return;
      }

      const projMatch = /^\/api\/projects\/([^/]+)(\/.*)?$/.exec(pathname);
      if (projMatch) {
        const rawProj = decodeURIComponent(projMatch[1]);
        const projectId = requireProjectOrMainToken(req, rawProj);
        const sub = projMatch[2] ?? '';

        if (sub !== '/events') {
          bridge.touchActivity();
        }

        if (sub === '' && method === 'GET') {
          sendJson(res, 200, bridge.getProjectState(projectId));
          return;
        }

        if (sub === '/sessions' && method === 'GET') {
          const agent = url.searchParams.get('agent') as AgentName;
          const sessions = await bridge.listSessions(projectId, agent);
          sendJson(res, 200, { agent, sessions });
          return;
        }

        if (sub === '/variants' && method === 'GET') {
          sendJson(res, 200, { variants: bridge.listVariants(projectId) });
          return;
        }

        if (sub === '/clips/save' && method === 'POST') {
          const body = await readJsonBody(req);
          const clip = bridge.saveClip(
            projectId,
            String(body.clipId ?? ''),
            Number(body.expectedRevision),
            body.edits as TrackedEdit[],
          );
          sendJson(res, 200, { clip });
          return;
        }

        if (sub === '/clips/undo' && method === 'POST') {
          const body = await readJsonBody(req);
          const clip = bridge.undo(projectId, String(body.clipId ?? ''), Number(body.expectedRevision));
          sendJson(res, 200, { clip });
          return;
        }

        if (sub === '/clips/redo' && method === 'POST') {
          const body = await readJsonBody(req);
          const clip = bridge.redo(projectId, String(body.clipId ?? ''), Number(body.expectedRevision));
          sendJson(res, 200, { clip });
          return;
        }

        if (sub === '/clips/approve' && method === 'POST') {
          const body = await readJsonBody(req);
          const clip = bridge.approveArt(
            projectId,
            String(body.clipId ?? ''),
            Number(body.expectedRevision),
            body.note !== undefined ? String(body.note) : undefined,
          );
          sendJson(res, 200, { clip });
          return;
        }

        if (sub === '/jobs' && method === 'POST') {
          const body = await readJsonBody(req);
          const job = await bridge.handover(projectId, body as unknown as HandoverInput);
          sendJson(res, 201, { job });
          return;
        }

        const cancelMatch = /^\/jobs\/([^/]+)\/cancel$/.exec(sub);
        if (cancelMatch && method === 'POST') {
          const job = bridge.cancelJob(projectId, decodeURIComponent(cancelMatch[1]));
          sendJson(res, 200, { job });
          return;
        }

        const codeMatch = /^\/steps\/([^/]+)\/code$/.exec(sub);
        if (codeMatch && method === 'POST') {
          const issued = bridge.codeFor(projectId, decodeURIComponent(codeMatch[1]));
          sendJson(res, 200, issued);
          return;
        }

        const fallbackMatch = /^\/steps\/([^/]+)\/fallback$/.exec(sub);
        if (fallbackMatch && method === 'POST') {
          const job = bridge.passToFallback(projectId, decodeURIComponent(fallbackMatch[1]));
          sendJson(res, 200, { job });
          return;
        }

        if (sub === '/merge/preview' && method === 'POST') {
          const body = await readJsonBody(req);
          const target = parsePreviewTarget(body);
          const preview = bridge.preview(projectId, target);
          sendJson(res, 200, preview);
          return;
        }

        if (sub === '/merge/accept' && method === 'POST') {
          const body = await readJsonBody(req);
          const target = parsePreviewTarget(body);
          const result = bridge.accept(
            projectId,
            target,
            Number(body.revision),
            (body.decision ?? { take: 'clean' }) as Decision,
            String(body.planKey ?? ''),
          );
          sendJson(res, 200, result);
          return;
        }

        const rejectMatch = /^\/candidates\/([^/]+)\/reject$/.exec(sub);
        if (rejectMatch && method === 'POST') {
          const candidate = bridge.reject(projectId, decodeURIComponent(rejectMatch[1]));
          sendJson(res, 200, { candidate });
          return;
        }

        if (sub === '/lessons') {
          if (method === 'GET') {
            sendJson(res, 200, { lessons: bridge.listLessons(projectId) });
            return;
          }
          if (method === 'POST') {
            const body = await readJsonBody(req);
            const lessons = bridge.addLesson(
              projectId,
              String(body.text ?? ''),
              body.jobId !== undefined ? String(body.jobId) : undefined,
            );
            sendJson(res, 201, { lessons });
            return;
          }
        }

        if (sub === '/events' && method === 'GET') {
          bridge.store.requireProject(projectId);
          const release = bridge.attach('window');
          res.writeHead(200, {
            'content-type': 'application/x-ndjson; charset=utf-8',
            'cache-control': 'no-cache',
            'connection': 'keep-alive',
          });
          res.write(JSON.stringify({ type: 'connected', projectId }) + '\n');

          let cleaned = false;
          let unsub = () => {};
          const entry = { res, cleanup: () => {} };
          const cleanup = () => {
            if (cleaned) return;
            cleaned = true;
            unsub();
            streams.delete(entry);
            release();
            if (!res.writableEnded) res.end();
          };
          entry.cleanup = cleanup;
          unsub = bridge.subscribe(ev => {
            if (ev.projectId === projectId && !res.writableEnded) {
              res.write(JSON.stringify(ev) + '\n');
            }
          });
          streams.add(entry);
          req.on('close', cleanup);
          res.on('close', cleanup);
          return;
        }
      }

      throw new BridgeError('Không tìm thấy API', 404, 'NOT_FOUND');
    } catch (err) {
      if (res.headersSent) {
        res.end();
        return;
      }
      if (err instanceof BridgeError) {
        sendJson(res, err.status, {
          error: err.message,
          code: err.code,
          ...(err.details !== undefined ? { details: err.details } : {}),
        });
        return;
      }
      const message = err instanceof Error ? err.message : String(err);
      sendJson(res, 400, { error: message });
    }
  });

  try {
    const listen = (port: number) => new Promise<void>((ok, fail) => {
      server.once('error', fail);
      server.listen(port, '127.0.0.1', () => { server.off('error', fail); ok(); });
    });
    // The page keeps unsaved strokes in browser storage, which belongs to one port. Reuse the last port while it is free.
    const portFile = containPath(dataDir, 'bridge.port');
    const last = existsSync(portFile) ? Number(readFileSync(portFile, 'utf8')) : 0;
    if (options.port !== undefined || !Number.isInteger(last) || last < 1024 || last > 65535) await listen(options.port ?? 0);
    else await listen(last).catch(() => listen(0)); // busy for now: keep the recorded port, strokes may be waiting there
    if (!existsSync(portFile)) writeFileSync(portFile, String((server.address() as { port: number }).port), 'utf8');
  } catch (err) {
    await bridge.close();
    ownerLock.release();
    throw err;
  }

  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    await bridge.close();
    ownerLock.release();
    throw new BridgeError('Không lấy được cổng máy chủ cầu nối', 500, 'LISTEN_FAILED');
  }
  serverPort = addr.port;
  const info: BridgeInfo = {
    port: serverPort,
    pid: process.pid,
    instance,
    token,
  };
  writeJsonAtomic(infoPath, info);

  closeImpl = async () => {
    if (closed) return;
    closed = true;
    for (const s of [...streams]) s.cleanup();
    streams.clear();
    await bridge.close();
    try {
      if (existsSync(infoPath)) {
        const current = JSON.parse(readFileSync(infoPath, 'utf8')) as Partial<BridgeInfo>;
        if (current.instance === instance) {
          unlinkSync(infoPath);
        }
      }
    } catch {
      /* ignore cleanup */
    }
    await new Promise<void>(done => {
      server.close(() => done());
      server.closeAllConnections();
    });
    ownerLock.release();
  };

  return {
    port: serverPort,
    host: '127.0.0.1',
    url: `http://127.0.0.1:${serverPort}/`,
    instance,
    token,
    infoPath,
    bridge,
    projectToken: (projectId: string) => projectTokenOf(token, projectId),
    close: closeImpl,
  };
}
