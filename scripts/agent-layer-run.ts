// T16A2 acceptance: hands one layer of a real project to an agent through Studio and the bridge, then brings the draft back.
// Run: node scripts/agent-layer-run.ts <chest|tile> <dry|claude|codex|antigravity>
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { productionCatalog } from '../src/node/studio/production-worker.ts';
import { serveStudio } from '../src/node/studio/server.ts';
import { encodePng } from '../src/node/studio/png.ts';
import { emptyProduction } from '../src/studio/production.ts';
import { applyReturn, planReturn } from '../src/studio/agent-return.ts';
import { celFor, composite, newDocument, type PixelAsset, type PixelDocument } from '../src/studio/pixel/model.ts';
import { buildRpgPropAsset } from '../src/studio/rpg-props.ts';
import { Img } from '../src/studio/raster.ts';
import type { SourceOrigin } from '../src/workbench/animation-edit.ts';
import type { AgentName } from '../src/workbench/agent-edit/contract.ts';
import type { Rect } from '../src/workbench/layer-shift.ts';
import { mistfenProject } from './mistfen-terrain.ts';

export interface LayerRun { projectId: string; assetId: string; layerId: string; crop?: { x: number; y: number; w: number; h: number }; frame: number; regions?: Rect[]; instruction: string }

/** One Studio with its own bridge folder. */
export async function studioWithBridge(root: string, pageFile = resolve('dist/studio/animation.html')) {
  for (const d of ['projects', 'bridge', 'work']) mkdirSync(join(root, d), { recursive: true });
  const app = await serveStudio(join(root, 'projects'), { port: 0, animationBridge: { dataDir: join(root, 'bridge'), workRoot: join(root, 'work'), sourcesFile: join(root, 'none.json'), pageFile, idleGraceMs: 1500 } });
  const origin = new URL(app.url).origin, headers = { origin, 'content-type': 'application/json' };
  const studio = async <T>(path: string, body?: object): Promise<T> => {
    const res = await fetch(origin + path, body ? { method: 'POST', headers, body: JSON.stringify(body) } : {});
    const value = await res.json() as T & { error?: string };
    if (!res.ok) throw Object.assign(Error(value.error ?? String(res.status)), { status: res.status });
    return value;
  };
  return { app, studio, store: new PixelStore(join(root, 'projects')) };
}
export type StudioRun = Awaited<ReturnType<typeof studioWithBridge>>;

/** Opens the work page the way the button does and returns a client for its bridge project. */
export async function handOver(s: StudioRun, run: LayerRun) {
  const { url, clipId } = await s.studio<{ url: string; clipId: string }>('/api/studio/agent-source',
    { projectId: run.projectId, assetId: run.assetId, layerId: run.layerId, revision: s.store.load(run.projectId).revision, ...(run.crop && { crop: run.crop }) });
  const page = new URL(url), hash = new URLSearchParams(page.hash.slice(1)), project = hash.get('project')!, token = hash.get('token')!;
  const call = async <T>(route: string, body?: object): Promise<T> => {
    const res = await fetch(page.origin + '/api' + route, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) });
    const value = await res.json() as T & { error?: string };
    if (!res.ok) throw Error(`${res.status} ${JSON.stringify(value)}`);
    return value;
  };
  if (!(await call<{ projects: { id: string }[] }>('/projects')).projects.some(p => p.id === project)) await call('/projects', { id: project, name: 'Studio' });
  return { url, clipId, project, call, path: '/projects/' + project };
}

/** Gives out the job. In a dry run `paint` stands in for the agent and answers through a request code. */
export async function propose(h: Awaited<ReturnType<typeof handOver>>, run: LayerRun, agent: AgentName, paint?: { color: number; points: [number, number][] }[]) {
  const before = (await h.call<{ clips: Record<string, { revision: number }> }>(h.path)).clips[h.clipId];
  const { job } = await h.call<{ job: { id: string; steps: { id: string; candidateId: string }[] } }>(h.path + '/jobs', {
    requestId: 'r-' + crypto.randomUUID(), clipId: h.clipId, expectedRevision: before?.revision ?? 0, structure: 'sync', mode: 'single', receive: 'review', instruction: run.instruction,
    scope: { frames: [run.frame], regions: run.regions ? { [run.frame]: run.regions } : {}, protect: {} }, steps: [{ agent, fallback: [], via: paint ? 'code' : 'direct', ...(!paint && agent === 'antigravity' && { model: 'gemini-4-neon-low' }) }],
  });
  if (paint) {
    const { code } = await h.call<{ code: string }>(`${h.path}/steps/${job.steps[0].id}/code`, {});
    await h.call('/codes/fetch', { code });
    await h.call('/codes/submit', { code, lines: [{ jobId: job.id, seq: 1, type: 'batch', edits: paint.map(p => ({ frame: run.frame, op: 'paint', ...p })) }, { jobId: job.id, seq: 2, type: 'done' }] });
  }
  for (const end = Date.now() + 12 * 60_000; ;) {
    const state = await h.call<{ jobs: { id: string; state: string; steps: { attempts: { error?: string; rejection?: string }[] }[] }[]; candidates: { id: string; batches: unknown[] }[] }>(h.path);
    const now = state.jobs.find(j => j.id === job.id)!, candidate = state.candidates.find(c => c.id === job.steps[0].candidateId);
    if (!['waiting', 'running'].includes(now.state) || paint && candidate?.batches.length) {
      assert(candidate?.batches.length, JSON.stringify(now.steps[0].attempts.at(-1)));
      break;
    }
    assert(Date.now() < end, 'Hết thời gian chờ agent');
    await delay(paint ? 50 : 1000);
  }
  const { planKey } = await h.call<{ planKey: string }>(h.path + '/merge/preview', { candidateId: job.steps[0].candidateId });
  await h.call(h.path + '/merge/accept', { candidateId: job.steps[0].candidateId, revision: before?.revision ?? 0, planKey, decision: { take: 'clean' } });
}
export const draftOf = (s: StudioRun, run: LayerRun, clipId: string) =>
  s.studio<{ origin: SourceOrigin; before: number[][]; after: number[][]; ms: { before: number[]; after: number[] } }>(`/api/studio/agent-draft?${new URLSearchParams({ project: run.projectId, clip: clipId })}`);
export const snapshotOf = (a: PixelAsset) => JSON.stringify({ ...a, cels: undefined, layers: a.layers.map(l => ({ ...l, cels: a.frames.map(f => l.cels[f.id] ? Array.from(celFor(a, l.id, f.id)!.data!) : null) })) });

async function main(kind: string, agent: string) {
  const base = resolve('.cache/t16a2'); mkdirSync(base, { recursive: true });
  const root = mkdtempSync(join(base, `${kind}-${agent}-`)), s = await studioWithBridge(root);
  let failed = false;
  const check = (name: string, ok: boolean, note = '') => { failed ||= !ok; console.log(ok ? 'PASS' : 'FAIL', '·', name, note && '· ' + note); };
  const png = (name: string, img: Img) => writeFileSync(join(root, name + '.png'), encodePng(img));
  try {
    let doc: PixelDocument = kind === 'chest' ? newDocument('Rương', 32, 32) : mistfenProject();
    if (kind === 'chest') doc.assets = [buildRpgPropAsset('treasure-chest', { name: 'Rương báu' })];
    doc = s.store.load(s.store.create(doc.name, 32, 32, 0, doc).id, true);
    const target = doc.assets[kind === 'chest' ? 0 : 2].id;
    const status = (d: PixelDocument) => productionCatalog(d).assets[target].status;
    const production = { ...emptyProduction(), assets: [{ assetId: target, kind: kind === 'chest' ? 'prop' as const : 'tileset' as const, profileId: null, approved: productionCatalog(doc).assets[target].stamp, exportId: 'kept-id' }] };
    (doc.studio ??= { version: 1 }).production = production;
    doc = s.store.save(doc.id, doc.revision, doc, 'Duyệt'); doc = s.store.load(doc.id, true);
    assert.equal(status(doc), 'approved');
    const asset = doc.assets.find(a => a.id === target)!;
    const layer = kind === 'chest' ? asset.layers.find(l => l.name === 'trim')! : asset.layers[0];
    // Tile 44 is the small bush. It stands at the bottom of its cell.
    const slot = 41, run: LayerRun = { projectId: doc.id, assetId: asset.id, layerId: layer.id, frame: kind === 'chest' ? 2 : 1,
      ...(kind === 'tile' && { crop: { x: slot % 8 * 16, y: Math.floor(slot / 8) * 16, w: 16, h: 16 } }),
      ...(kind === 'chest' && { regions: [[4, 2, 27, 14] as Rect] }),
      instruction: kind === 'chest' ? 'On the open chest, add a thin metal band along the front edge of the lid. Use metal colours already in the palette. Change 8 to 30 pixels, inside the allowed region only.'
        : 'This cell is a grass tuft standing on the bottom edge. Make it a little fuller: add two or three more blades of different heights. Keep the bottom row on the cell edge and use the greens already there. Change 8 to 40 pixels.' };
    const h = await handOver(s, run);
    const palette = asset.palette, dry = agent === 'dry' ? [{ color: palette[8], points: Array.from({ length: 10 }, (_, i): [number, number] => kind === 'chest' ? [10 + i, 8] : [2 + i, 9]) }] : undefined;
    await propose(h, run, (agent === 'dry' ? 'claude' : agent) as AgentName, dry);
    const draft = await draftOf(s, run, h.clipId);
    png('before', composite(asset, asset.frames[run.frame - 1].id));
    // The owner keeps drawing on the same layer meanwhile: one pixel the agent also changed, and one erased beside it.
    const first = planReturn(doc, draft.origin, draft.before, draft.after), cel = celFor(asset, layer.id, asset.frames[run.frame - 1].id, true)!;
    cel.data = cel.data!.slice(); delete cel.blob;
    const erased = cel.data.findIndex((v, i) => v !== 0 && !first.changes.some(c => c.index === i));
    assert(erased >= 0, 'Layer cần có pixel để tẩy');
    const strokes = [[first.changes[0].index, 0xff00ffff], [erased, 0]] as const;
    for (const [i, v] of strokes) cel.data[i] = v;
    doc = s.store.save(doc.id, doc.revision, doc, 'Nét của Owner'); doc = s.store.load(doc.id, true);
    const now = doc.assets.find(a => a.id === asset.id)!, plan = planReturn(doc, draft.origin, draft.before, draft.after);
    const count = applyReturn(doc, plan); s.store.save(doc.id, doc.revision, doc, 'Nhận bản nháp agent');
    const saved = s.store.load(doc.id, true), result = saved.assets.find(a => a.id === asset.id)!;
    png('after', composite(result, result.frames[run.frame - 1].id));
    const at = (a: PixelAsset, f: number, l = layer.id) => celFor(a, l, a.frames[f].id)?.data ?? new Uint32Array(a.w * a.h);
    check('Agent có sửa', count > 0, `${count} px vào layer “${layer.name}”`);
    check('Nét của Owner còn nguyên', strokes.every(([i, v]) => at(result, run.frame - 1)[i] === v) && plan.conflicts === 1, `1 nét vẽ, 1 nét tẩy, ${plan.conflicts} chỗ trùng được giữ`);
    const other = result.layers.every(l => result.frames.every((_, f) => l.id === layer.id && f === run.frame - 1 || at(result, f, l.id).every((v, i) => v === at(now, f, l.id)[i])));
    check('Khung và layer khác giữ nguyên', other);
    const { x, y, w, h: height } = draft.origin.crop;
    check('Ngoài vùng giao giữ nguyên', at(result, run.frame - 1).every((v, i) => v === at(now, run.frame - 1)[i] || i % result.w >= x && i % result.w < x + w && Math.floor(i / result.w) >= y && Math.floor(i / result.w) < y + height));
    check('Pivot, va chạm, nhịp, tag, tileset giữ nguyên', JSON.stringify([result.metadata, result.frames, result.tags, saved.studio?.tilesets]) === JSON.stringify([now.metadata, now.frames, now.tags, doc.studio?.tilesets]));
    check('Đưa về lần hai không đổi gì thêm', planReturn(saved, draft.origin, draft.before, draft.after).changes.every(c => c.conflict));
    check('Asset đã duyệt thành “đã đổi”, giữ mã xuất', status(saved) === 'stale' && saved.studio!.production!.assets[0].exportId === 'kept-id');
    console.log('Ảnh:', root);
  } finally { await s.app.close(); }
  if (failed) process.exitCode = 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv[2] ?? 'chest', process.argv[3] ?? 'dry');
