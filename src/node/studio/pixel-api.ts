import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, statSync, watchFile, unwatchFile } from 'node:fs';
import { join } from 'node:path';
import { composite, playback, wireParse, wireStringify, type PixelDocument } from '../../studio/pixel/model.ts';
import { dataId } from '../../studio/util/data.ts';
import { validateResourceId, validateResourceRef } from '../../studio/resources.ts';
import { ExternalEngineApi } from './external-engine-api.ts';
import { NativeSceneApi } from './native-scene-api.ts';
import { PixelStore } from './pixel-store.ts';
import { productionCatalog, productionExportHistory, productionExportIds, type ProductionRequest } from './production-worker.ts';
import { readExportLedger, recordExport } from './export-ledger.ts';
import type { ExportResult } from './render-result.ts';
import type { RenderPool, RenderTask, WorkerRequest } from './runner.ts';
import { StudioError } from './store.ts';
import { TerrainApi } from './terrain-api.ts';
import { zipFiles } from './zip.ts';
import { DEFAULT_SCULTA_GLB_PATH, DEFAULT_SIDEVIEW_KNIGHT_GLB_PATH } from '../../workbench/sculta-bridge.ts';

export function pixelApi(root: string, pool: RenderPool, emit: (event: unknown) => void, externalEnginePort?: number, externalEngineTimeoutMs?: number) {
  const store = new PixelStore(root);
  const watched = new Map<string, number>();
  const tasks = new Map<string, Set<RenderTask>>();
  const externalEngine = new ExternalEngineApi(store, externalEnginePort, externalEngineTimeoutMs);
  const nativeScenes = new NativeSceneApi(store);
  const terrain = new TerrainApi(store, pool, emit);

  async function run(id: string, request: WorkerRequest): Promise<ExportResult> {
    const task = pool.start(request);
    const pending = tasks.get(id) ?? new Set<RenderTask>();
    tasks.set(id, pending);
    pending.add(task);
    try { return await task.promise; }
    finally {
      pending.delete(task);
      if (!pending.size && tasks.get(id) === pending) tasks.delete(id);
    }
  }

  const json = (res: ServerResponse, data: unknown, status = 200) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(wireStringify(data)); };
  function observe(d: PixelDocument) {
    const path = join(store.dir(d.id), 'pxl.project.json'); const existed = watched.has(path); watched.set(path, d.revision);
    if (existed) return;
    watchFile(path, { interval: 500, persistent: false }, () => {
      try { const next = store.load(d.id); if (next.revision !== watched.get(path)) { watched.set(path, next.revision); emit({ type: 'pixel-external', projectId: d.id, revision: next.revision }); } }
      catch (e) { emit({ type: 'pixel-error', projectId: d.id, message: (e as Error).message }); }
    });
  }
  function revision(d: PixelDocument, value: unknown) { if (value !== d.revision) throw new StudioError('Revision đã thay đổi; giữ bản nháp và tải lại hoặc lưu bản sao.', 409, 'STALE_REVISION'); }
  async function route(req: IncomingMessage, res: ServerResponse, url: URL, b: () => Promise<any>): Promise<boolean> {
    if (!url.pathname.startsWith('/api/pixel/')) return false;
    const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    if (parts[2] === 'hub' && !parts[3]) {
      if (req.method !== 'GET') throw new StudioError('Method không được phép.', 405);
      const scultaReady = existsSync(DEFAULT_SCULTA_GLB_PATH) && existsSync(DEFAULT_SIDEVIEW_KNIGHT_GLB_PATH);
      const blender = {
        ready: scultaReady,
        label: scultaReady ? 'Sculta 3D sẵn sàng' : 'Thiếu rig Sculta 3D',
      };
      const projects = store.list()
        .map(p => {
          let updatedAt = 0;
          try { updatedAt = Math.round(statSync(join(store.dir(p.id), 'pxl.project.json')).mtimeMs); } catch { /* Optional timestamp. */ }
          return { ...p, updatedAt };
        })
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 24)
        .map(p => {
          const d = store.load(p.id, false, false);
          const asset = d.assets[0];
          let primaryAsset: {
            name: string;
            w: number;
            h: number;
            frameCount: number;
            tagCount: number;
            frames: { duration: number; rgba: Uint32Array }[];
          } | undefined;
          if (asset) {
            const previewFrames = asset.frames.slice(0, 4);
            let frames: { duration: number; rgba: Uint32Array }[] = [];
            if (asset.w * asset.h <= 128 * 128 && previewFrames.length) {
              const previewIds = new Set(previewFrames.map(f => f.id));
              store.hydrate(d, (a, frameId) => a.id === asset.id && previewIds.has(frameId));
              frames = previewFrames.map(f => ({ duration: f.duration, rgba: composite(asset, f.id).data }));
            }
            primaryAsset = {
              name: asset.name,
              w: asset.w,
              h: asset.h,
              frameCount: asset.frames.length,
              tagCount: asset.tags.length,
              frames,
            };
          }
          return {
            id: d.id,
            name: d.name,
            revision: d.revision,
            updatedAt: p.updatedAt,
            assetCount: d.assets.length,
            primaryAsset,
          };
        });
      json(res, {
        capabilities: {
          studioCore: true,
          sseLive: true,
          agentHttp: true,
          mcpStatus: 'MCP stdio sẵn sàng (lumasprite mcp)',
          blender,
        },
        projects,
      });
      return true;
    }
    if (parts[2] === 'projects' && !parts[3]) {
      if (req.method === 'GET') json(res, store.list());
      else if (req.method === 'POST') {
        const input = wireParse(JSON.stringify(await b()));
        if (input.backup) { const saved = store.importBackup(input.name, input.backup.document, input.backup.blobs, input.backup.history, input.backup.resourceBlobs, input.backup.exportLedger); observe(saved); json(res, saved, 201); return true; }
        if (input.document && input.sourceProjectId) {
          const copied = store.copy(input.name, input.document, input.sourceProjectId);
          observe(copied);
          json(res, copied, 201);
          return true;
        }
        const d = store.create(input.name, input.w, input.h, input.background, input.document); observe(d); json(res, store.load(d.id), 201);
      }
      else throw new StudioError('Method không được phép.', 405);
      return true;
    }
    if (parts[2] !== 'projects' || !parts[3]) throw new StudioError('Không tìm thấy API pixel.', 404);
    const id = parts[3], action = parts[4];
    // A lazy cel read verifies its requested blob in store.cel; rescanning every asset here stalls playback.
    const celRead = action === 'cel' && req.method === 'GET';
    const operation = url.searchParams.get('operation');
    const exportMetadata = action === 'production' && req.method === 'GET' && (operation === 'exports' || operation === 'export-ids');
    const d = store.load(id, false, action !== 'history' && !celRead && !exportMetadata); observe(d);
    if (action === 'external-engine') {
      const result = await externalEngine.route(d, req.method ?? '', parts.slice(5), b);
      if (result.saved) {
        observe(result.saved);
        emit({ type: 'pixel-saved', projectId: id, revision: result.saved.revision });
      }
      json(res, result.value, result.status);
      return true;
    }
    if (action === 'production') {
      if (req.method !== 'GET' || parts.length > 5) throw new StudioError('Route Production không hợp lệ.', 405);
      if (operation !== 'thumbnail' && (!exportMetadata || url.searchParams.has('revision'))) revision(d, Number(url.searchParams.get('revision')));
      if (operation === 'catalog') { json(res, productionCatalog(d)); return true; }
      const param = (name: string) => dataId(url.searchParams.get(name), name);
      if (operation === 'exports') {
        json(res, productionExportHistory(d, readExportLedger(store.dir(id))));
        return true;
      }
      if (operation === 'export-ids') {
        const kind = url.searchParams.get('kind') ?? 'production';
        if (kind !== 'production' && kind !== 'unity') throw new StudioError('Loại gói xuất không hợp lệ.');
        const sceneId = url.searchParams.has('sceneId') ? param('sceneId') : undefined;
        json(res, productionExportIds(d, param('collectionId'), sceneId, kind, readExportLedger(store.dir(id))));
        return true;
      }
      const base = { mode: 'production' as const, root, projectId: id, revision: d.revision };
      let request: ProductionRequest;
      if (operation === 'thumbnail') {
        const sha256 = url.searchParams.get('sha256');
        if (!sha256 || !/^[a-f0-9]{64}$/.test(sha256)) throw new StudioError('Hash thumbnail không hợp lệ.');
        request = { ...base, operation, assetId: param('assetId'), sha256 };
      }
      else if (operation === 'inspect') request = { ...base, operation, assetId: param('assetId'), ...(url.searchParams.has('collectionId') && { collectionId: param('collectionId') }) };
      else if (operation === 'scene') request = { ...base, operation, sceneId: param('sceneId') };
      else if (operation === 'package' || operation === 'unity-package') request = { ...base, operation, collectionId: param('collectionId'),
        ...(url.searchParams.has('sceneId') && { sceneId: param('sceneId') }), draft: url.searchParams.get('draft') === '1' };
      else throw new StudioError('Thao tác Production không hợp lệ.', 400);
      const out = await run(id, request) as ExportResult;
      if (operation !== 'thumbnail') revision(store.load(id), d.revision);
      if (operation === 'package' || operation === 'unity-package') {
        recordExport(store.dir(id), out, createHash('sha256').update(out.data).digest('hex'), new Date());
      }
      res.writeHead(200, { 'content-type': out.mime, 'cache-control': operation === 'thumbnail' ? 'private, max-age=600' : 'no-store',
        ...((operation === 'package' || operation === 'unity-package') && { 'content-disposition': `attachment; filename="${out.filename}"` }) });
      res.end(Buffer.from(out.data));
      return true;
    }
    if (action === 'native-scenes') {
      if (await nativeScenes.route(req, res, url, parts, d, b, observe, emit)) return true;
    }
    if (await terrain.route(req, res, parts, d, b)) return true;
    if (!action) {
      if (req.method === 'GET') json(res, d);
      else if (req.method === 'PUT') { const input = wireParse(JSON.stringify(await b())); const saved = store.save(id, input.revision, input.document, input.snapshot ? 'Trước khi lưu thủ công' : undefined); if (input.snapshot) store.snapshot(saved, 'Lưu thủ công'); observe(saved); emit({ type: 'pixel-saved', projectId: id, revision: saved.revision }); json(res, saved); }
      else throw new StudioError('Method không được phép.', 405);
      return true;
    }
    if (action === 'cel' && req.method === 'GET') {
      if (url.searchParams.has('blob')) {
        revision(d, Number(url.searchParams.get('revision')));
        const ref = { version: 1 as const, kind: 'rgba' as const, w: Number(url.searchParams.get('w')), h: Number(url.searchParams.get('h')), blob: url.searchParams.get('blob')! };
        validateResourceRef(ref);
        const celId = url.searchParams.get('cel') ?? '', assetId = url.searchParams.get('asset') ?? '';
        if (!/^[\w-]{1,80}$/.test(celId) || !/^[\w-]{1,80}$/.test(assetId)) throw new StudioError('ID cel/asset không hợp lệ.');
        // Undo can reference an older owned blob before its manifest is saved.
        json(res, { id: celId, blob: ref.blob, data: store.cel(id, ref.blob, ref.w * ref.h) }); return true;
      }
      revision(d, Number(url.searchParams.get('revision'))); const asset = d.assets.find(a => a.id === url.searchParams.get('asset')), c = asset?.cels[url.searchParams.get('cel') ?? ''];
      if (!asset || !c) throw new StudioError('Không tìm thấy cel.', 404);
      json(res, { ...c, data: store.cel(id, c.blob!, asset.w * asset.h) }); return true;
    }
    if (action === 'resource' && req.method === 'GET') {
      revision(d, Number(url.searchParams.get('revision')));
      const resId = url.searchParams.get('resource') ?? '';
      try {
        validateResourceId(resId);
      } catch (err) {
        throw new StudioError((err as Error).message, 400);
      }
      if (url.searchParams.has('blob')) {
        const ref = { version: 1 as const, kind: url.searchParams.get('kind'), w: Number(url.searchParams.get('w')), h: Number(url.searchParams.get('h')), blob: url.searchParams.get('blob') };
        validateResourceRef(ref);
        // The store confines this digest to this project's owned resource folder.
        const data = store.resourceStore(id).read(ref);
        json(res, { ...ref, data }); return true;
      }
      if (!d.studio?.resources || !Object.hasOwn(d.studio.resources, resId)) {
        throw new StudioError('Không tìm thấy tài nguyên.', 404);
      }
      const item = store.resource(id, resId);
      revision(store.load(id, false, false), d.revision);
      json(res, item);
      return true;
    }
    if (action === 'sound') {
      if (req.method === 'POST') {
        const { data } = await b();
        if (typeof data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new StudioError('Tệp âm thanh không hợp lệ.');
        json(res, store.putSound(id, Buffer.from(data, 'base64')), 201);
      } else if (req.method === 'GET') {
        // Undo can name an older sound before its document is saved; the folder belongs to this project.
        const wav = store.sound(id, url.searchParams.get('sha256') ?? '');
        res.writeHead(200, { 'content-type': 'audio/wav', 'cache-control': 'private, max-age=600' }); res.end(wav);
      } else throw new StudioError('Method không được phép.', 405);
      return true;
    }
    if (action === 'history') {
      if (req.method === 'GET') json(res, store.history(id));
      else if (req.method === 'POST') { const input = await b(); const saved = store.restore(id, input.revision, input.snapshot); observe(saved); emit({ type: 'pixel-saved', projectId: id, revision: saved.revision }); json(res, saved); }
      else throw new StudioError('Method không được phép.', 405);
      return true;
    }
    if (action === 'backup' && req.method === 'GET') {
      const archive = zipFiles(store.backupFiles(id));
      res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': 'attachment; filename="pixel-project.zip"' });
      res.end(archive); return true;
    }
    if (action === 'export' && req.method === 'POST') {
      const input = await b(); revision(d, input.revision); if (!['png', 'gif', 'strip', 'atlas', 'zip'].includes(input.format)) throw new StudioError('Định dạng không hợp lệ.', 400, 'EXPORT_FAILED');
      const selected = d.assets.find(a => a.id === input.assetId) ?? d.assets[0];
      if (!selected) throw new StudioError('Dự án chưa có asset để xuất.');
      const sequence = new Set(playback(selected, input.tagId).map(s => s.frame.id));
      store.hydrate(d, (a, frame) => ['atlas', 'zip'].includes(input.format) ? !input.selected?.length || input.selected.includes(a.id) : a.id === selected.id && (input.format === 'png' ? frame === (input.frameId ?? a.frames[0].id) : sequence.has(frame)));
      const result = await run(id, { mode: 'pixel-export', document: d, assetId: input.assetId, frameId: input.frameId, tagId: input.tagId, format: input.format, selected: input.selected }) as ExportResult; revision(store.load(id), d.revision);
      res.writeHead(200, { 'content-type': result.mime, 'content-disposition': `attachment; filename="asset.${result.filename.split('.').at(-1)}"; filename*=UTF-8''${encodeURIComponent(result.filename)}` }); res.end(Buffer.from(result.data)); return true;
    }
    if (action === 'close' && req.method === 'POST') {
      await b();
      const path = join(store.dir(id), 'pxl.project.json');
      unwatchFile(path);
      watched.delete(path);
      await terrain.closeProject(id);
      const pending = [...tasks.get(id) ?? []];
      for (const task of pending) task.cancel();
      await Promise.allSettled(pending.map(task => task.promise));
      store.releaseResources(id);
      json(res, { ok: true });
      return true;
    }
    throw new StudioError('Không tìm thấy thao tác pixel.', 404);
  }

  return {
    route,
    agentSaved: (doc: PixelDocument) => {
      observe(doc);
      emit({ type: 'pixel-saved', projectId: doc.id, revision: doc.revision });
    },
    close: async () => {
      for (const path of watched.keys()) unwatchFile(path);
      watched.clear();
      await terrain.close();
      const pending = [...tasks.values()].flatMap(set => [...set]);
      for (const task of pending) task.cancel();
      await Promise.allSettled(pending.map(task => task.promise));
      store.releaseResources();
    },
  };
}
