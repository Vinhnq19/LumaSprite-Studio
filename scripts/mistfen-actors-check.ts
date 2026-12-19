// T16E2: what the Unity tests compare against, from the newest T16E draft. Writes to .cache/t16e/unity-in:
//   house-5.zip           the package, exported again by today's code
//   house-5-again.zip     the same scene after renaming every actor and clip and repainting one pixel of each actor
//   actors-expected.json  every point and box as Studio mirrors it, and the order of the pictures below
//   actor-<id>.png        each clip frame with its accessories, drawn by Studio's scene preview: one column per frame,
//                         rows day right, day left, night right, night left
//   node scripts/mistfen-actors-check.ts [--draft .cache/t16e/draft-…]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { recordExport } from '../src/node/studio/export-ledger.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { encodePng } from '../src/node/studio/png.ts';
import { productionCatalog, productionRequest } from '../src/node/studio/production-worker.ts';
import { mirrorX, pivotPixel } from '../src/studio/actor.ts';
import { celFor, playback, wireParse } from '../src/studio/pixel/model.ts';
import { Img } from '../src/studio/raster.ts';
import { nightScenePreview, renderSceneFrame, type ScenePreview } from '../src/studio/scene-preview.ts';

const UNITY = '.cache/t16e/unity-in/', CELL = 96, AT = { x: 48, y: 72 };
mkdirSync(UNITY, { recursive: true });
const newest = () => readdirSync('.cache/t16e').filter(n => n.startsWith('draft-')).map(n => `.cache/t16e/${n}`).sort((a, b) => statSync(a).mtimeMs - statSync(b).mtimeMs).at(-1);
const draft = parseArgs({ options: { draft: { type: 'string' } } }).values.draft ?? newest();
assert.ok(draft, 'Chạy node scripts/mistfen-actors.ts trước');

// Everything below happens on a throwaway copy; the draft the owner reviews never changes.
const root = mkdtempSync('.cache/t16e/check-');
try {
  cpSync(draft, root, { recursive: true });
  const store = new PixelStore(root), id = readdirSync(root, { withFileTypes: true }).find(e => e.isDirectory())!.name;
  let doc = store.load(id, true);
  const production = () => doc.studio!.production!, scene = () => production().scenes.find(s => s.id === 'house-5')!;
  const pack = (file: string) => {
    const result = productionRequest({ mode: 'production', operation: 'unity-package', root, projectId: doc.id, revision: doc.revision, collectionId: 'village', sceneId: 'house-5', draft: true });
    writeFileSync(UNITY + file, result.data);
    recordExport(store.dir(doc.id), result, createHash('sha256').update(result.data).digest('hex'), new Date());
  };
  const restamp = () => {
    const { assets } = productionCatalog(doc);
    for (const p of scene().placements) if (p.role) { p.stamp = assets[p.assetId].stamp; for (const held of p.accessories ?? []) held.stamp = assets[held.assetId].stamp; }
    for (const row of production().assets) row.approved = assets[row.assetId].stamp;
  };
  pack('house-5.zip');

  // Studio's own drawing: the real scene preview, moved onto an empty cell.
  const save = () => { doc = store.save(doc.id, doc.revision, doc); };
  restamp(); save();
  const actors = scene().placements.filter(p => p.role).map(placed => {
    const asset = doc.assets.find(a => a.id === placed.assetId)!, exportId = production().assets.find(r => r.assetId === asset.id)!.exportId!;
    const pivotX = pivotPixel(asset).x, index = new Map(asset.frames.map((f, i) => [f.id, i])), name = (frameId: string) => `${exportId}_${index.get(frameId)}`;
    const order: { action: string; frame: number; name: string }[] = [], columns: Img[][] = [];
    for (const action of asset.metadata.actions!) {
      scene().placements.find(p => p.id === placed.id)!.tagId = action.tagId;
      save();
      const preview = wireParse(Buffer.from(productionRequest({ mode: 'production', root, projectId: doc.id, revision: doc.revision, operation: 'scene', sceneId: 'house-5' }).data).toString()) as ScenePreview;
      const sprite = preview.sprites.find(s => s.id === placed.id)!, alone = (p: ScenePreview): ScenePreview =>
        ({ width: CELL, height: CELL, tileSize: p.tileSize, terrain: new Uint32Array(CELL * CELL), sprites: [{ ...sprite, ...AT }], tracks: p.tracks });
      const views = [alone(preview), alone(nightScenePreview(preview))];
      playback(asset, action.tagId).forEach(({ frame }, i) => {
        const frames = preview.tracks.map((_, t) => t === sprite.track ? i : 0);
        order.push({ action: action.action, frame: i, name: name(frame.id) });
        columns.push(views.flatMap(view => {
          const right = renderSceneFrame(view, frames), left = new Img(CELL, CELL);
          for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) { const to = mirrorX(AT.x, x); if (to >= 0 && to < CELL) left.set(to, y, right.get(x, y)); }
          return [right, left];
        }));
      });
    }
    const sheet = new Img(CELL * columns.length, CELL * 4);
    columns.forEach((rows, c) => rows.forEach((cell, r) => { for (let y = 0; y < CELL; y++) sheet.data.set(cell.data.subarray(y * CELL, (y + 1) * CELL), (r * CELL + y) * sheet.w + c * CELL); }));
    writeFileSync(`${UNITY}actor-${exportId}.png`, encodePng(sheet));
    return { id: exportId, placement: placed.id, pivotX, order,
      points: (asset.metadata.points ?? []).map(p => ({ frame: name(p.frameId), name: p.name, x: mirrorX(pivotX, p.x), y: p.y })),
      boxes: (asset.metadata.boxes ?? []).map(b => ({ frame: name(b.frameId), kind: b.kind, x: mirrorX(pivotX, b.x, b.w), y: b.y, w: b.w, h: b.h })) };
  });
  writeFileSync(UNITY + 'actors-expected.json', JSON.stringify({ cell: CELL, atX: AT.x, atY: AT.y, actors }));

  // The same assets a month later: new names, one new pixel each.
  doc = store.load(id, true); // a saved document keeps its pixels in files
  for (const placed of scene().placements.filter(p => p.role)) {
    const asset = doc.assets.find(a => a.id === placed.assetId)!, data = celFor(asset, asset.layers[0].id, asset.frames[0].id)!.data!;
    const inks = [...new Set(data)].filter(p => p & 255), at = data.findIndex(p => p & 255);
    asset.name += ' (đổi tên)';
    for (const tag of asset.tags) tag.name += ' mới';
    data[at] = inks.find(p => p !== data[at])!;
  }
  save(); restamp(); save();
  pack('house-5-again.zip');
  console.log(`${draft}: ${actors.map(a => `${a.id} ${a.order.length} khung`).join(', ')}`);
} finally { rmSync(root, { recursive: true, force: true }); }
