import {
  createServer, request as httpRequest,
  type ClientRequest, type IncomingMessage, type ServerResponse,
} from 'node:http';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentPath } from '../../studio/agent-contract.ts';
import { diagnosticOf } from '../../studio/diagnostic.ts';
import { projectTokenOf, type BridgeInfo } from '../bridge/http.ts';
import { readProjectSources, writeProjectSource } from '../bridge/project-sources.ts';
import type { ClipRecord } from '../bridge/store.ts';
import { draftFor, replay } from '../../workbench/animation-edit.ts';
import { bridgeProjectOf, layerSource, type Crop } from './agent-source.ts';
import { ensureBridge, probeBridge } from '../bridge/launch.ts';
import { StudioAgentApi } from './agent-api.ts';
import { pixelApi } from './pixel-api.ts';
import { PixelStore } from './pixel-store.ts';
import { RenderPool } from './runner.ts';
import { safePath, StudioError } from './store.ts';

export interface AnimationBridgeOption {
  dataDir: string;
  /** Built-in animation clips. May be missing: work on project layers does not need it. */
  sourcesFile: string;
  pageFile: string;
  workRoot?: string;
  idleGraceMs?: number;
}

export interface StudioOptions {
  port?: number;
  uiDir?: string;
  externalEnginePort?: number;
  externalEngineTimeoutMs?: number;
  agentWriteToken?: string;
  animationBridge?: AnimationBridgeOption;
}

async function body(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = []; let size = 0;
  const maxBytes = /^\/api\/pixel\/projects\/[^/]+\/external-engine(?:\/|$)/.test(req.url ?? '') ? 1024 * 1024 :
    req.url?.startsWith('/api/pixel/') ? 192_000_000 : 12_000_000;
  for await (const chunk of req) { size += chunk.length; if (size > maxBytes) throw new StudioError('Yêu cầu vượt giới hạn kích thước.', 413); chunks.push(chunk); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw new StudioError('JSON không hợp lệ.'); }
}

export async function serveStudio(projectRoot: string, options: StudioOptions = {}) {
  const root = resolve(projectRoot);
  mkdirSync(root, { recursive: true });
  const clients = new Set<ServerResponse>();
  const pool = new RenderPool(2);
  let ownOrigin = '';
  const uiDir = options.uiDir ?? resolve(dirname(fileURLToPath(import.meta.url)), '../../../dist/studio');
  if (!existsSync(resolve(uiDir, 'index.html'))) throw new StudioError('Giao diện Studio chưa được build. Chạy npm run build trước khi mở app.');
  const emit = (event: unknown) => {
    for (const client of clients) client.write('data: ' + JSON.stringify(event) + '\n\n');
  };
  const externalPort = options.externalEnginePort ?? (process.env.LUMASPRITE_ENGINE_PORT ? Number(process.env.LUMASPRITE_ENGINE_PORT)
    : process.env.PXL_EXTERNAL_ENGINE_PORT ? Number(process.env.PXL_EXTERNAL_ENGINE_PORT) : undefined);
  const pixel = pixelApi(root, pool, emit, externalPort, options.externalEngineTimeoutMs);
  const store = new PixelStore(root, true);
  const agent = new StudioAgentApi(store, pool, pixel.agentSaved, externalPort,
    options.agentWriteToken ?? process.env.LUMASPRITE_AGENT_WRITE_TOKEN ?? process.env.PXL_AGENT_WRITE_TOKEN);

  const escapeHtml = (s: string): string =>
    s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

  const bridgeCfg = options.animationBridge;
  const bridgeReady = () => Boolean(bridgeCfg && existsSync(bridgeCfg.pageFile));
  let studioClosed = false;
  let bridgeError: string | undefined;
  let attachReq: ClientRequest | undefined;
  let attachAlive = false;
  let starting: Promise<BridgeInfo | undefined> | undefined;

  const attachStudio = (info: BridgeInfo): Promise<boolean> => new Promise(resolveAttach => {
    if (studioClosed) {
      resolveAttach(false);
      return;
    }
    attachReq?.destroy();
    attachReq = undefined;
    attachAlive = false;
    let settled = false;
    const settle = (ok: boolean) => {
      if (!settled) {
        settled = true;
        resolveAttach(ok);
      }
    };
    const req = httpRequest(
      {
        host: '127.0.0.1',
        port: info.port,
        path: '/api/attach?kind=studio',
        method: 'GET',
        headers: { Authorization: `Bearer ${info.token}` },
        agent: false,
      },
      attachRes => {
        if (attachRes.statusCode !== 200) {
          attachRes.resume();
          if (attachReq === req) attachReq = undefined;
          settle(false);
          return;
        }
        attachAlive = true;
        attachRes.resume();
        attachRes.on('end', () => {
          attachAlive = false;
          if (attachReq === req) attachReq = undefined;
          settle(false);
        });
        attachRes.on('close', () => {
          attachAlive = false;
          if (attachReq === req) attachReq = undefined;
          settle(false);
        });
        attachRes.on('error', () => {
          attachAlive = false;
          if (attachReq === req) attachReq = undefined;
          settle(false);
        });
        settle(true);
      },
    );
    attachReq = req;
    req.on('error', () => {
      attachAlive = false;
      if (attachReq === req) attachReq = undefined;
      settle(false);
    });
    req.end();
  });

  const startOrRestartBridge = (): Promise<BridgeInfo | undefined> => {
    if (studioClosed || !bridgeReady()) return Promise.resolve(undefined);
    if (starting) return starting;
    starting = (async () => {
      // The bridge can die between answering its health check and the attach, so one fresh start follows a failed one.
      for (let attempt = 0; attempt < 2 && !studioClosed; attempt++) try {
        const info = await ensureBridge(bridgeCfg!.dataDir, {
          sourcesFile: bridgeCfg!.sourcesFile,
          pageFile: bridgeCfg!.pageFile,
          ...(bridgeCfg!.workRoot ? { workRoot: bridgeCfg!.workRoot } : {}),
          ...(bridgeCfg!.idleGraceMs !== undefined ? { idleGraceMs: bridgeCfg!.idleGraceMs } : {}),
        });
        if (studioClosed) return undefined;
        if (!await attachStudio(info)) throw Error('Cầu nối dừng ngay sau khi khởi động');
        bridgeError = undefined;
        return info;
      } catch (err) {
        bridgeError = err instanceof Error ? err.message : String(err);
      }
      return undefined;
    })().finally(() => { starting = undefined; });
    return starting;
  };

  const liveBridge = async (): Promise<BridgeInfo> => {
    if (!bridgeReady()) throw new StudioError('Trang giao việc chưa được build. Chạy npm run build rồi mở lại Studio.', 503);
    const info = (attachAlive ? await probeBridge(bridgeCfg!.dataDir) : undefined) ?? await startOrRestartBridge();
    if (!info) throw new StudioError(`Không khởi động được cầu nối agent. ${bridgeError ?? ''}`.trim(), 503);
    return info;
  };
  /** Copies a layer for agents and returns the page where the work is given out. */
  const handLayerToAgents = async (input: { projectId?: unknown; assetId?: unknown; layerId?: unknown; revision?: unknown; crop?: unknown; selected?: unknown; tagId?: unknown }): Promise<{ url: string; clipId: string }> => {
    const doc = store.load(String(input.projectId ?? ''), true);
    if (doc.revision !== input.revision) throw new StudioError('Dự án vừa đổi ở nơi khác. Tải lại rồi giao lại.', 409);
    if (input.selected !== undefined && !(Array.isArray(input.selected) && input.selected.length <= 1_000_000 && input.selected.every(i => Number.isInteger(i) && i >= 0))) throw new StudioError('Vùng chọn không hợp lệ.');
    if (input.tagId !== undefined && typeof input.tagId !== 'string') throw new StudioError('Tag không hợp lệ.');
    const source = layerSource(doc, String(input.assetId ?? ''), String(input.layerId ?? ''), ownOrigin, input.crop as Crop | undefined, input.selected as number[] | undefined, input.tagId);
    const info = await liveBridge(), project = bridgeProjectOf(doc.id);
    writeProjectSource(bridgeCfg!.dataDir, project, source);
    const key = projectTokenOf(info.token, project), shown = new URLSearchParams({ project, key, clip: source.id });
    return { clipId: source.id, url: `http://127.0.0.1:${info.port}/?${shown}#${new URLSearchParams({ token: info.token, project, clip: source.id })}` };
  };
  /** The saved draft of a handed-over layer, replayed on the copy it started from. */
  const readAgentDraft = async (projectId: string, clipId: string) => {
    if (!bridgeCfg) throw new StudioError('Studio này không có cầu nối agent.', 503);
    const project = bridgeProjectOf(projectId), source = readProjectSources(bridgeCfg.dataDir, project)?.[clipId];
    if (!source?.origin || source.origin.projectId !== projectId) throw new StudioError('Không tìm thấy bản giao này.', 404);
    const info = await liveBridge();
    const response = await fetch(`http://127.0.0.1:${info.port}/api/projects/${project}`, { headers: { authorization: `Bearer ${info.token}` } });
    if (!response.ok) throw new StudioError('Không đọc được bản nháp từ cầu nối.', 502);
    const clips = (await response.json() as { clips: Record<string, ClipRecord> }).clips;
    const edits = (Object.hasOwn(clips, clipId) ? clips[clipId].edits : []);
    const draft = replay(source, draftFor(source, edits)), ms = (s: typeof source) => s.motion.frames.map(f => f.ms);
    return { origin: source.origin, before: source.pixels, after: draft.pixels, ms: { before: ms(source), after: ms(draft) } };
  };

  if (bridgeReady() && existsSync(bridgeCfg!.sourcesFile)) {
    void startOrRestartBridge();
  }

  function json(res: ServerResponse, value: unknown, status = 200) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(value));
  }
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const host = req.headers.host ?? '';
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) throw new StudioError('Host không được phép.', 403);
      if (url.pathname === agentPath) { await agent.handle(req, res, ownOrigin); return; }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const origin = req.headers.origin;
        if (origin !== ownOrigin && origin !== ownOrigin.replace('127.0.0.1', 'localhost')) throw new StudioError('Origin không được phép.', 403);
        if (!req.headers['content-type']?.startsWith('application/json')) throw new StudioError('Yêu cầu cần application/json.', 415);
      }
      if (url.pathname === '/animation') {
        if (req.method !== 'GET' && req.method !== 'HEAD') throw new StudioError('Method không được phép.', 405);
        if (!bridgeReady()) {
          const html = '<!doctype html><html lang="vi"><meta charset="utf-8"><title>Chưa build Animation Workbench</title><body><p>Trang Animation Workbench chưa sẵn sàng (thiếu trang). Chạy lệnh: <code>npm run build</code></p></body></html>';
          res.writeHead(503, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
          res.end(req.method === 'HEAD' ? undefined : html);
          return;
        }
        const live = attachAlive ? await probeBridge(bridgeCfg!.dataDir) : undefined;
        const target = live ?? (await startOrRestartBridge());
        if (!target) {
          const detail = escapeHtml(bridgeError ?? 'Không rõ nguyên nhân');
          const html = `<!doctype html><html lang="vi"><meta charset="utf-8"><title>Lỗi cầu nối Animation Workbench</title><body><p>Không khởi động được cầu nối Animation Workbench.</p><p>Chi tiết: <code>${detail}</code></p></body></html>`;
          res.writeHead(503, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
          res.end(req.method === 'HEAD' ? undefined : html);
          return;
        }
        res.writeHead(302, {
          location: `http://127.0.0.1:${target.port}/#token=${encodeURIComponent(target.token)}`,
          'cache-control': 'no-store',
        });
        res.end();
        return;
      }
      if (url.pathname === '/api/studio/agent-source') {
        if (req.method !== 'POST') throw new StudioError('Method không được phép.', 405);
        json(res, await handLayerToAgents(await body(req)));
        return;
      }
      if (url.pathname === '/api/studio/agent-draft') {
        if (req.method !== 'GET') throw new StudioError('Method không được phép.', 405);
        json(res, await readAgentDraft(url.searchParams.get('project') ?? '', url.searchParams.get('clip') ?? ''));
        return;
      }
      if (await pixel.route(req, res, url, () => body(req))) return;
      if (url.pathname === '/api/studio/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' }); res.write('data: {"type":"connected"}\n\n'); clients.add(res); req.on('close', () => clients.delete(res)); return;
      }
      if (url.pathname === '/api/studio/workbench-event') {
        if (req.method !== 'POST') throw new StudioError('Method không được phép.', 405);
        const payload = await body(req);
        if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
            (payload.type !== 'pixel-saved' && payload.type !== 'workbench-op')) {
          throw new StudioError('Sự kiện workbench không hợp lệ.', 400);
        }
        emit(payload);
        json(res, { ok: true, clients: clients.size });
        return;
      }
      if (url.pathname.startsWith('/api/')) throw new StudioError('Không tìm thấy API.', 404);
      const path = safePath(uiDir, decodeURIComponent(url.pathname === '/' ? 'index.html' : '.' + url.pathname));
      if (!existsSync(path)) throw new StudioError('Giao diện chưa được build. Chạy npm run build.', 404);
      const types: Record<string, string> = {
        '.html': 'text/html; charset=utf-8',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.svg': 'image/svg+xml',
        '.png': 'image/png',
        '.woff2': 'font/woff2',
        '.json': 'application/json; charset=utf-8',
      };
      res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }); res.end(readFileSync(path));
    } catch (e) {
      if (res.headersSent) { res.end(); return; }
      const error = (e as Error).message;
      json(res, { error, diagnostic: diagnosticOf(e) }, e instanceof StudioError ? e.status : 400);
    }
  });
  const ping = setInterval(() => { for (const c of clients) c.write(': ping\n\n'); }, 15000); ping.unref();
  await new Promise<void>((ok, fail) => { server.once('error', fail); server.listen(options.port ?? 4321, '127.0.0.1', ok); });
  const address = server.address() as { port: number }; ownOrigin = `http://127.0.0.1:${address.port}`;
  return { url: ownOrigin + '/', store, close: async () => {
    clearInterval(ping);
    studioClosed = true;
    attachAlive = false;
    attachReq?.destroy();
    attachReq = undefined;
    for (const client of clients) client.end();
    clients.clear();
    pool.close();
    await pixel.close();
    await new Promise<void>(done => { server.close(() => done()); server.closeAllConnections(); });
  } };
}
