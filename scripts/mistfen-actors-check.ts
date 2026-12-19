// T16E2: what the Unity tests compare against, from the newest T16E draft. Writes to .cache/t16e/unity-in:
//   house-5.zip           the package, exported again by today's code
//   house-5-again.zip     the same scene after renaming every actor and clip and repainting one pixel of each actor
//   actors-expected.json  every point and box as Studio mirrors it, and the order of the pictures below
//   actor-<id>.png        each clip frame with its accessories, drawn by Studio's scene preview: one column per frame,
//                         rows day right, day left, night right, night left
// A draft with the T16F interface is changed the same way: frames, font, items and icons get new names and a new pixel, the
// font gets its frames turned round and a new letter, and the key gets a new version of its icon.
//   interface-expected.json, frame-<id>-<w>x<h>.png and text-<n>.png  frames and lines as Studio draws them
//   node scripts/mistfen-actors-check.ts [--cache .cache/t16e] [--draft .cache/t16e/draft-…]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { recordExport } from '../src/node/studio/export-ledger.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { encodePng } from '../src/node/studio/png.ts';
import { productionCatalog, productionRequest } from '../src/node/studio/production-worker.ts';
import { mirrorX, pivotPixel } from '../src/studio/actor.ts';
import { applyLibraryVersion } from '../src/studio/asset-library.ts';
import { celFor, composite, duplicateFrame, playback, wireParse } from '../src/studio/pixel/model.ts';
import { Img } from '../src/studio/raster.ts';
import { nightScenePreview, renderSceneFrame, type ScenePreview } from '../src/studio/scene-preview.ts';
import { layoutText, nineSlice } from '../src/studio/ui-assets.ts';

const { values } = parseArgs({ options: { cache: { type: 'string', default: '.cache/t16e' }, draft: { type: 'string' } } });
const UNITY = `${values.cache}/unity-in/`, CELL = 96, AT = { x: 48, y: 72 };
mkdirSync(UNITY, { recursive: true });
const newest = () => readdirSync(values.cache).filter(n => n.startsWith('draft-')).map(n => `${values.cache}/${n}`).sort((a, b) => statSync(a).mtimeMs - statSync(b).mtimeMs).at(-1);
const draft = values.draft ?? newest();
assert.ok(draft, 'Chạy node scripts/mistfen-actors.ts trước');

// Everything below happens on a throwaway copy; the draft the owner reviews never changes.
const root = mkdtempSync(`${values.cache}/check-`);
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
    for (const p of scene().placements) { p.stamp = assets[p.assetId].stamp; for (const held of p.accessories ?? []) held.stamp = assets[held.assetId].stamp; }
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

  // Interface: Studio's own frames and lines, for the Unity canvas.
  doc = store.load(id, true); // a saved document keeps its pixels in files
  const kindOf = (kind: string) => production().assets.filter(r => r.kind === kind).map(r => ({ row: r, asset: doc.assets.find(a => a.id === r.assetId)! }));
  const ui = kindOf('ui'), font = ui.find(u => u.asset.metadata.font);
  if (font) {
    for (const item of ['mistfen-potion', 'mistfen-coin']) assert.ok(scene().placements.some(p => p.assetId === production().assets.find(r => r.exportId === item)?.assetId), `${draft} chưa đặt ${item} trong cảnh. Chạy lại node scripts/mistfen-ui.ts`);
    assert.ok(composite(font.asset, font.asset.frames[1].id).data.some(p => p & 255), 'Phông chưa được tải pixel');
    const frames: { id: string; w: number; h: number }[] = [];
    for (const { row, asset } of ui) {
      const slice = asset.metadata.slice;
      if (!slice) continue;
      const least = [slice.left + slice.right, slice.top + slice.bottom];
      for (const [w, h] of [least, [least[0] + 1, least[1] + 1], [47, 50], [100, 33], [131, 77], [320, 208]].filter(([w, h]) => w >= least[0] && h >= least[1])) {
        frames.push({ id: row.exportId!, w, h });
        writeFileSync(`${UNITY}frame-${row.exportId}-${w}x${h}.png`, encodePng(nineSlice(composite(asset, asset.frames[0].id), slice, w, h)));
      }
    }
    const lines = [...['ngày', 'đêm'].map(when => `Sương xuống ${when} nào cũng vậy, cậu ạ.`), 'a\nb  c\n\nd', 'Từdàikhôngcódấucáchnàocả đấy', 'Nguye\u0302\u0303n ơi', 'Chữ lạ: Ω', [...font.asset.metadata.font!.glyphs].map(g => g.char).join('')];
    const texts = lines.map((text, n) => {
      const limit = [100, 231, 30, 60, 500, 500, 300][n], set = layoutText(font.asset.metadata.font!, text, limit), out = new Img(320, 208);
      for (const g of set.glyphs) { const cell = composite(font.asset, g.frameId); for (let y = 0; y < cell.h; y++) for (let x = 0; x < cell.w; x++) if (cell.get(x, y) & 255 && g.x + x < 320 && g.y + y < 208) out.set(g.x + x, g.y + y, cell.get(x, y)); }
      writeFileSync(`${UNITY}text-${n}.png`, encodePng(out));
      return { text, limit, lines: set.lines, width: set.width, missing: set.missing.join('') };
    });
    writeFileSync(UNITY + 'interface-expected.json', JSON.stringify({ frames, texts }));
  }

  // The same assets a month later: new names, one new pixel each.
  doc = store.load(id, true); // a saved document keeps its pixels in files
  for (const placed of scene().placements.filter(p => p.role)) {
    const asset = doc.assets.find(a => a.id === placed.assetId)!, data = celFor(asset, asset.layers[0].id, asset.frames[0].id)!.data!;
    const inks = [...new Set(data)].filter(p => p & 255), at = data.findIndex(p => p & 255);
    asset.name += ' (đổi tên)';
    for (const tag of asset.tags) tag.name += ' mới';
    data[at] = inks.find(p => p !== data[at])!;
  }
  for (const { row, asset } of [...kindOf('ui'), ...kindOf('item')]) {
    const data = celFor(asset, asset.layers[0].id, asset.frames.at(-1)!.id)!.data!, inks = [...new Set(data)].filter(p => p & 255), at = data.findIndex(p => p & 255);
    asset.name += ' (đổi tên)';
    if (asset.metadata.font) {
      const extra = duplicateFrame(asset, asset.frames[0].id, 'blank');
      asset.metadata.font.glyphs.push({ frameId: extra, char: 'Ω', advance: 5 });
      asset.frames.reverse(); asset.metadata.font.glyphs.reverse();
    } else if (inks.length > 1) data[at] = inks.find(p => p !== data[at])!;
    if (asset.metadata.slice) asset.metadata.slice.left = Math.max(1, asset.metadata.slice.left - 1);
    if (row.exportId !== 'mistfen-icon-key') continue;
    const next = applyLibraryVersion(doc, { ...structuredClone(asset), id: crypto.randomUUID() }, { versionOf: asset.id, kind: 'object' });
    doc.assets = next.assets; doc.studio = next.studio;
    const newer = doc.assets.at(-1)!.id;
    for (const r of production().assets) if (r.iconId === asset.id) r.iconId = newer;
    for (const c of production().collections) c.assets = c.assets.map(a => a === asset.id ? newer : a);
  }
  save(); restamp(); save();
  pack('house-5-again.zip');
  console.log(`${draft}: ${actors.map(a => `${a.id} ${a.order.length} khung`).join(', ')}`);
} finally { rmSync(root, { recursive: true, force: true }); }
