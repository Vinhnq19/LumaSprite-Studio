// T16E1: the T16D Mistfen draft with its first actors: the ferryman (NPC) holding a hand lamp, and the bog toad.
// Works on a copy of the T16D draft store, which keeps every asset ID. Clips, points, boxes and distances come from the
// step 3 review the owner approved. Nothing is approved here: the owner approves in Production.
//   node scripts/mistfen-actors.ts [--from .cache/t16d/draft-tMAbWj] [--clips out/review/t16e/step3]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { recordExport } from '../src/node/studio/export-ledger.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { decodePng, encodePng } from '../src/node/studio/png.ts';
import { productionCatalog, productionRequest } from '../src/node/studio/production-worker.ts';
import { zipFiles } from '../src/node/studio/zip.ts';
import { mirrorX } from '../src/studio/actor.ts';
import { celFor, composite, duplicateFrame, newAsset, validateAsset, wireParse, type PixelAsset } from '../src/studio/pixel/model.ts';
import type { ProductionAsset, ScenePlacement } from '../src/studio/production.ts';
import { Img } from '../src/studio/raster.ts';
import { nightScenePreview, renderSceneFrame, sceneFrameIndices, type ScenePreview } from '../src/studio/scene-preview.ts';
import type { ActorAction } from '../src/studio/types.ts';
import { isWarm, nightColour } from './mistfen-night.ts';

const { values } = parseArgs({ options: { from: { type: 'string', default: '.cache/t16d/draft-tMAbWj' }, clips: { type: 'string', default: 'out/review/t16e/step3' } } });
const OUT = 'out/review/t16e/e1/', UNITY = '.cache/t16e/unity-in/';
for (const dir of [OUT, UNITY]) mkdirSync(dir, { recursive: true });
interface Clip {
  id: string; actor: 'npc' | 'toad'; action: ActorAction; loop: boolean; canvas: [number, number]; pivot: [number, number]; travelPx: number;
  frames: { ms: number; stepPx: number; event?: string; points: { name: string; x: number; y: number; front?: boolean; contact?: boolean }[]; boxes?: { kind: 'hurt' | 'hit'; x: number; y: number; w: number; h: number }[] }[];
}
const { clips } = JSON.parse(readFileSync(`${values.clips}/clips.json`, 'utf8')) as { clips: Clip[] };
const load = (path: string) => { const p = decodePng(readFileSync(path)); return new Img(p.w, p.h, p.data); };

/** One asset for an actor: every clip's frames in a row, one tag per action. */
function actorAsset(name: string, actor: Clip['actor']): PixelAsset {
  const own = clips.filter(c => c.actor === actor), [w, h] = own[0].canvas, asset = newAsset(name, w, h);
  const total = own.reduce((sum, c) => sum + c.frames.length, 0);
  while (asset.frames.length < total) duplicateFrame(asset, asset.frames.at(-1)!.id, 'blank');
  const meta = asset.metadata = { pivot: { x: own[0].pivot[0] / w, y: own[0].pivot[1] / h }, events: [], points: [], boxes: [], actions: [] } as Required<Pick<PixelAsset['metadata'], 'pivot' | 'events' | 'points' | 'boxes' | 'actions'>>;
  let start = 0;
  for (const clip of own) {
    assert.deepEqual([clip.canvas, clip.pivot], [own[0].canvas, own[0].pivot], `${clip.id}: canvas và pivot phải chung`);
    const strip = load(`${values.clips}/${clip.id}.png`), frames = asset.frames.slice(start, start + clip.frames.length), tag = { id: crypto.randomUUID(), name: clip.action[0].toUpperCase() + clip.action.slice(1) };
    clip.frames.forEach((source, i) => {
      const frame = frames[i], data = celFor(asset, asset.layers[0].id, frame.id, true)!.data!;
      for (let y = 0; y < h; y++) data.set(strip.data.subarray(y * strip.w + i * w, y * strip.w + (i + 1) * w), y * w);
      frame.duration = source.ms;
      if (source.event) meta.events.push({ frame: start + i, name: source.event });
      meta.points.push(...source.points.map(p => ({ frameId: frame.id, ...p })));
      meta.boxes.push(...(source.boxes ?? []).map(b => ({ frameId: frame.id, ...b })));
    });
    asset.tags.push({ ...tag, from: frames[0].id, to: frames.at(-1)!.id, direction: 'forward', loop: clip.loop });
    const uneven = new Set(clip.frames.map(f => f.stepPx)).size > 1;
    meta.actions.push({ action: clip.action, tagId: tag.id, ...(uneven ? { steps: frames.map((f, i) => ({ frameId: f.id, px: clip.frames[i].stepPx })) } : clip.travelPx ? { travelPx: clip.travelPx } : {}) });
    start += clip.frames.length;
  }
  if (!meta.boxes.length) delete (asset.metadata as PixelAsset['metadata']).boxes;
  asset.palette = [0, ...new Set(asset.frames.flatMap(f => [...composite(asset, f.id).data]).filter(p => p & 255))];
  validateAsset(asset);
  return asset;
}

const root = mkdtempSync('.cache/t16e/draft-');
cpSync(values.from, root, { recursive: true });
const store = new PixelStore(root), id = readdirSync(root, { withFileTypes: true }).find(e => e.isDirectory())!.name;
const doc = store.load(id, true), oldIds = doc.assets.map(a => a.id);
for (const res of Object.values(doc.studio!.resources!)) if (res.blob) res.data = store.resourceStore(doc.id).read({ ...res, blob: res.blob });

// 1. Assets.
const npc = actorAsset('Ông lái đò', 'npc'), toad = actorAsset('Cóc đầm', 'toad');
const lampImage = load(`${values.clips}/lamp.png`), lamp = newAsset('Đèn cầm tay', lampImage.w, lampImage.h);
celFor(lamp, lamp.layers[0].id, lamp.frames[0].id, true)!.data!.set(lampImage.data);
lamp.metadata = { pivot: { x: .5, y: 0 } };                                 // the ring the hand holds
const production = doc.studio!.production!, profile = production.profiles.find(p => p.id === 'mistfen')!;
const used = (assets: PixelAsset[]) => new Set(assets.flatMap(a => a.frames.flatMap(f => [...composite(a, f.id).data])).filter(p => p & 255));

// 2. Night colours: new ones join the palette, the saved ones stay as they are.
const known = new Map(profile.nightPalette), glow = [...used([lamp])].filter(isWarm);
for (const [label, colours] of [['tài sản cũ', used(doc.assets)], ['NPC và cóc', used([npc, toad])]] as const)
  for (const c of glow) assert.ok(!colours.has(c), `Màu kính đèn #${c.toString(16)} đang dùng ở ${label}, nên sẽ sáng cả ban đêm`);
const fresh = [...used([npc, toad, lamp])].filter(c => !known.has(c)).sort((a, b) => a - b);
profile.nightPalette = [...profile.nightPalette!, ...fresh.map(c => [c, nightColour(c)] as [number, number])];

// 3. Rows and collection. Unapproved, licence unknown until the owner decides.
const drawn = { source: 'Antigravity (concept), Codex image_gen (key pose), Claude sửa trên lưới', author: '', license: 'unknown' as const, note: 'Mistfen T16E' };
doc.assets.push(npc, toad, lamp);
const rows: ProductionAsset[] = ([[npc, 'character', 'mistfen-ferryman', drawn], [toad, 'character', 'mistfen-bog-toad', drawn], [lamp, 'prop', 'mistfen-hand-lamp', { ...drawn, source: 'Claude vẽ trên lưới' }]] as const)
  .map(([asset, kind, exportId, origin]) => ({ assetId: asset.id, kind, profileId: null, approved: null, exportId, ppu: 32, origin }));
production.assets.push(...rows);
production.collections.find(c => c.id === 'village')!.assets.push(...rows.map(r => r.assetId));

// 4. Scenes. A frame's floor edge is its pivot row + 1: deck 160, grass 176.
const unsaved = { version: 1, sha256: '0'.repeat(64) };
const actorsOf: Record<string, ScenePlacement[]> = {};
for (const [scene, npcX, toadX] of [['house-5', 150, 272], ['house-6', 170, 48]] as const) actorsOf[scene] = [
  { id: 'ferryman', assetId: npc.id, stamp: unsaved, tagId: null, x: npcX, y: 159, role: 'npc', range: 40, accessories: [{ assetId: lamp.id, stamp: unsaved, tagId: null, point: 'hand' }] },
  { id: 'toad', assetId: toad.id, stamp: unsaved, tagId: null, x: toadX, y: 175, role: 'creature', range: 24 }];
for (const scene of production.scenes) {
  // Behind the foreground bushes, which are drawn later anyway (front).
  scene.placements.push(...actorsOf[scene.id]);
}
// Stamps read the stored blobs, which exist only after a save.
const first = store.save(doc.id, doc.revision, doc, 'T16E1: ông lái đò, cóc đầm, đèn cầm tay');
const after = productionCatalog(first);
for (const scene of first.studio!.production!.scenes) {
  assert.equal(scene.mapSha256, after.maps[scene.mapId], `${scene.id}: bản đồ không được đổi`);
  for (const p of scene.placements) if (p.role) { p.stamp = after.assets[p.assetId].stamp; for (const held of p.accessories ?? []) held.stamp = after.assets[held.assetId].stamp; }
}
const saved = store.save(first.id, first.revision, first, 'T16E1: ghim nhân vật của cảnh');
assert.deepEqual(saved.assets.slice(0, oldIds.length).map(a => a.id), oldIds, 'ID tài sản cũ phải giữ nguyên');
// Packages are recorded before the backup, so clip and frame names survive a restore.
for (const scene of saved.studio!.production!.scenes) {
  const result = productionRequest({ mode: 'production', operation: 'unity-package', root, projectId: saved.id, revision: saved.revision, collectionId: 'village', sceneId: scene.id, draft: true });
  writeFileSync(`${UNITY}${scene.id}.zip`, result.data);
  recordExport(store.dir(saved.id), result, createHash('sha256').update(result.data).digest('hex'), new Date());
}
writeFileSync(OUT + 'studio.zip', zipFiles(store.backupFiles(saved.id)));
// Studio's own mirror of every point and box, for the Unity test of T16E2.
const mirror = rows.slice(0, 2).map(row => {
  const asset = saved.assets.find(a => a.id === row.assetId)!, pivotX = Math.round(asset.metadata.pivot!.x * asset.w), index = new Map(asset.frames.map((f, i) => [f.id, i]));
  return { id: row.exportId, pivotX, points: (asset.metadata.points ?? []).map(p => ({ frame: `${row.exportId}_${index.get(p.frameId)}`, name: p.name, x: mirrorX(pivotX, p.x), y: p.y })),
    boxes: (asset.metadata.boxes ?? []).map(b => ({ frame: `${row.exportId}_${index.get(b.frameId)}`, kind: b.kind, x: mirrorX(pivotX, b.x, b.w), y: b.y, w: b.w, h: b.h })) };
});
writeFileSync(UNITY + 'actors-expected.json', JSON.stringify({ actors: mirror }));

// 5. Review images: an approved copy renders the real scene preview, each actor playing each of its actions.
const reviewRoot = mkdtempSync('.cache/t16e/review-');
cpSync(root, reviewRoot, { recursive: true });
const review = new PixelStore(reviewRoot), copy = review.load(id, true), approvals = productionCatalog(copy);
for (const row of copy.studio!.production!.assets) row.approved = approvals.assets[row.assetId].stamp;
let approved = review.save(copy.id, copy.revision, copy);
const zoom = (src: Img, k: number) => { const out = new Img(src.w * k, src.h * k); for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) out.data[y * out.w + x] = src.get(Math.floor(x / k), Math.floor(y / k)); return out; };
const report = [`dự án: ${root}`, `màu đêm mới: ${fresh.length}, tổng ${profile.nightPalette.length}`];
for (const pair of [['idle', 'move'], ['walk', 'react'], ['talk', 'defeat']] as const) {
  for (const scene of approved.studio!.production!.scenes) for (const p of scene.placements) if (p.role)
    p.tagId = approved.assets.find(a => a.id === p.assetId)!.metadata.actions!.find(a => a.action === pair[p.role === 'npc' ? 0 : 1])!.tagId;
  approved = review.save(approved.id, approved.revision, approved);
  for (const scene of approved.studio!.production!.scenes) {
    const preview = wireParse(Buffer.from(productionRequest({ mode: 'production', root: reviewRoot, projectId: approved.id, revision: approved.revision, operation: 'scene', sceneId: scene.id }).data).toString()) as ScenePreview;
    const night = nightScenePreview(preview), at = 350;
    for (const [label, source] of [['day', preview], ['night', night]] as const)
      writeFileSync(`${OUT}${scene.id}-${pair.join('-')}-${label}.png`, encodePng(zoom(renderSceneFrame(source, sceneFrameIndices(source, at), { night: source === night, elapsedMs: at }), 3)));
    report.push(`${scene.id} ${pair.join('/')}: ${preview.sprites.length} sprite, ${preview.sprites.filter(s => s.accessories).length} có phụ kiện, ${preview.night?.length} màu đêm`);
  }
}
writeFileSync(OUT + 'report.txt', report.join('\n') + '\n');
console.log(report.join('\n'));
