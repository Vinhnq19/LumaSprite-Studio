// Puts the sheets of `scripts/topdown8.py build` into a new Studio project: one asset, one tag per clip and direction
// ("walk-SE"), and a Production collection. Then writes the Unity package. Pixels are copied, nothing is scaled.
// The asset stays unapproved, so the package is a draft until the owner approves it in Production.
// With --into <project id> it replaces the pictures and clips of that character in its project instead; the old revision stays in the history.
//   node scripts/topdown8-studio.ts <build folder> --name Courier --id courier [--root projects] [--zip <file>] [--source <text>]
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { recordExport } from '../src/node/studio/export-ledger.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { decodePng } from '../src/node/studio/png.ts';
import { productionRequest } from '../src/node/studio/production-worker.ts';
import { celFor, composite, duplicateFrame, newAsset, newDocument, uid, validateAsset, type PixelAsset, type PixelDocument } from '../src/studio/pixel/model.ts';
import { emptyProduction } from '../src/studio/production.ts';

interface Clip { sheet: string; ms: number[]; loop: boolean; rows: string[]; worldPxPerFrame?: number; hit?: number }
interface Build { cell: [number, number]; pivot: [number, number]; directions: string[]; clips: Record<string, Clip> }

export function topdownAsset(folder: string, name: string): PixelAsset {
  const build = JSON.parse(readFileSync(join(folder, 'topdown8.json'), 'utf8')) as Build, [w, h] = build.cell;
  const asset = newAsset(name, w, h), total = Object.values(build.clips).reduce((n, c) => n + c.ms.length * c.rows.length, 0);
  while (asset.frames.length < total) duplicateFrame(asset, asset.frames.at(-1)!.id, 'blank');
  const layer = asset.layers[0].id;
  let at = 0;
  asset.metadata = { pivot: { x: build.pivot[0] / w, y: build.pivot[1] / h }, actions: [], events: [] };
  for (const [id, clip] of Object.entries(build.clips)) {
    const sheet = decodePng(readFileSync(join(folder, clip.sheet)));
    if (sheet.w !== w * clip.ms.length || sheet.h !== h * clip.rows.length) throw Error(`${clip.sheet}: kích thước không khớp topdown8.json`);
    clip.rows.forEach((direction, row) => {
      if (clip.hit !== undefined) asset.metadata.events!.push({ frame: at + clip.hit, name: 'hit' });
      const frames = asset.frames.slice(at, at += clip.ms.length), tag = { id: uid(), name: `${id}-${direction}` };
      frames.forEach((frame, i) => {
        const data = celFor(asset, layer, frame.id, true)!.data!;
        for (let y = 0; y < h; y++) data.set(sheet.data.subarray((row * h + y) * sheet.w + i * w, (row * h + y) * sheet.w + (i + 1) * w), y * w);
        frame.duration = clip.ms[i];
      });
      asset.tags.push({ ...tag, from: frames[0].id, to: frames.at(-1)!.id, direction: 'forward', loop: clip.loop });
      // One row per action: "walk" is the walk to the east, and its travel is the ground covered in one pass. "move" is the run,
      // since Studio's list of actions has no run.
      if (id === 'idle' && direction === 'S') asset.metadata.actions!.push({ action: 'idle', tagId: tag.id });
      if ((id === 'walk' || id === 'run') && direction === 'E') asset.metadata.actions!.push({ action: id === 'run' ? 'move' : 'walk', tagId: tag.id, travelPx: Math.round((clip.worldPxPerFrame ?? 0) * clip.ms.length) });
    });
  }
  asset.palette = [0, ...new Set(asset.frames.flatMap(f => [...composite(asset, f.id).data]).filter(p => p & 255))];
  validateAsset(asset);
  return asset;
}

export function topdownDocument(asset: PixelAsset, exportId: string, source: string): PixelDocument {
  const doc = newDocument(asset.name, asset.w, asset.h), production = emptyProduction();
  doc.assets = [asset];
  production.assets.push({ assetId: asset.id, kind: 'character', profileId: null, approved: null, exportId, ppu: 32, origin: { source, author: '', license: 'unknown', note: 'Top-down 8 hướng, scripts/topdown8.py' } });
  production.collections.push({ id: 'topdown', name: 'Nhân vật top-down', profileId: null, assets: [asset.id], exportId: `${exportId}-topdown` });
  doc.studio = { version: 1, production, library: { [asset.id]: { kind: 'character', groupId: asset.id, version: 1 } } };
  return doc;
}

/** The same asset (ID, export ID, place in the library) with new frames and clips. An approval no longer matches the new pictures. */
export function replaceTopdown(store: PixelStore, projectId: string, exportId: string, folder: string): PixelDocument {
  const doc = store.load(projectId, true), row = doc.studio?.production?.assets.find(a => a.exportId === exportId);
  const at = doc.assets.findIndex(a => a.id === row?.assetId);
  if (at < 0) throw Error(`Dự án ${projectId} không có nhân vật với mã xuất “${exportId}”.`);
  const fresh = topdownAsset(folder, doc.assets[at].name);
  fresh.id = doc.assets[at].id;
  doc.assets[at] = fresh;
  return store.save(doc.id, doc.revision, doc, 'Cập nhật nhân vật top-down');
}

export function exportTopdown(store: PixelStore, doc: PixelDocument): Buffer {
  const result = productionRequest({ mode: 'production', operation: 'unity-package', root: store.root, projectId: doc.id, revision: doc.revision, collectionId: 'topdown', draft: true });
  recordExport(store.dir(doc.id), result, createHash('sha256').update(result.data).digest('hex'), new Date());
  return Buffer.from(result.data);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { positionals: [folder], values } = parseArgs({ allowPositionals: true, options: { name: { type: 'string' }, into: { type: 'string' }, id: { type: 'string' }, root: { type: 'string', default: 'projects' }, zip: { type: 'string' }, source: { type: 'string', default: 'Chưa rõ' } } });
  if (!folder || !values.id || !values.name === !values.into) throw Error('Cần: <thư mục build> --id <mã xuất>, và --name <tên dự án mới> hoặc --into <mã dự án>');
  mkdirSync(values.root, { recursive: true });
  const store = new PixelStore(values.root), same = values.into ? undefined : store.list().find(p => p.name === values.name);
  if (same) throw Error(`Đã có dự án “${same.name}” (${same.id}). Đổi --name, script này không ghi đè.`);
  const doc = values.into ? replaceTopdown(store, values.into, values.id, folder)
    : store.create(values.name!, 1, 1, 0, topdownDocument(topdownAsset(folder, values.name!), values.id, values.source));
  console.log(`dự án ${doc.id}: ${doc.assets[0].frames.length} khung, ${doc.assets[0].tags.length} tag, ${doc.assets[0].palette.length - 1} màu`);
  if (values.zip) {
    mkdirSync(dirname(values.zip), { recursive: true });
    writeFileSync(values.zip, exportTopdown(store, doc));
    console.log(`gói Unity (bản nháp): ${values.zip}`);
  }
}
