// T16G2: the T16F Mistfen draft with its effects, sounds and the table that joins them to events.
// Works on a copy of the newest T16F draft store, which keeps every asset ID. Look and sounds are the ones in picks.json.
// Nothing is approved here: the owner approves in Production.
//   node scripts/mistfen-vfx.ts [--from .cache/t16f/draft-Fto4my] [--art .cache/t16g]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { recordExport } from '../src/node/studio/export-ledger.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { productionCatalog, productionRequest } from '../src/node/studio/production-worker.ts';
import { zipFiles } from '../src/node/studio/zip.ts';
import { housePalette } from '../src/studio/mistfen-props.ts';
import { celFor, composite, duplicateFrame, newAsset, validateAsset, type PixelAsset } from '../src/studio/pixel/model.ts';
import { type ProductionAsset, type ProductionSound } from '../src/studio/production.ts';
import type { Cue } from '../src/studio/sound.ts';
import { nightColour } from './mistfen-night.ts';

const { values } = parseArgs({ options: { from: { type: 'string', default: '.cache/t16f/draft-Fto4my' }, art: { type: 'string', default: '.cache/t16g' } } });
const OUT = 'out/review/t16g/', UNITY = `${values.art}/unity-in/`;
for (const dir of [OUT, UNITY]) mkdirSync(dir, { recursive: true });
const picks = JSON.parse(readFileSync(`${values.art}/picks.json`, 'utf8')) as { look: 'A' | 'B'; sounds: Record<string, 'A' | 'B' | 'C'> };

// 1. Effects: text grids, one letter per Mistfen colour.
const effects = { 'step-wood': 'Bụi bước gỗ', 'step-grass': 'Bụi bước cỏ', jump: 'Bụi nhảy', land: 'Bụi đáp', dash: 'Bụi lướt', splash: 'Nước bắn', hit: 'Tia trúng đòn', mud: 'Cụm bùn', sparkle: 'Lấp lánh' };
const made = (Object.entries(effects) as [keyof typeof effects, string][]).map(([key, name]) => {
  const [head, ...rest] = readFileSync(`${values.art}/fix/${picks.look}-${key}.txt`, 'utf8').trimEnd().split('\n');
  const { w, h, px, py, ms } = JSON.parse(head) as { w: number; h: number; px: number; py: number; ms: number[] };
  const frames = rest.join('\n').split('\n\n').map(grid => Uint32Array.from([...grid.replaceAll('\n', '')], ink => {
    if (ink !== '.' && housePalette[ink] === undefined) throw Error(`${key}: không có màu ${ink}`);
    return ink === '.' ? 0 : housePalette[ink];
  }));
  assert.equal(frames.length, ms.length, key); assert.ok(frames.every(f => f.length === w * h), key);
  const asset: PixelAsset = newAsset(name, w, h);
  while (asset.frames.length < frames.length) duplicateFrame(asset, asset.frames.at(-1)!.id, 'blank');
  frames.forEach((data, i) => { asset.frames[i].duration = ms[i]; celFor(asset, asset.layers[0].id, asset.frames[i].id, true)!.data!.set(data); });
  asset.tags = [{ id: crypto.randomUUID(), name: 'Play', from: asset.frames[0].id, to: asset.frames.at(-1)!.id, direction: 'forward', loop: false }];
  asset.metadata = { pivot: { x: px / w, y: py / h } };
  asset.palette = [0, ...new Set(frames.flatMap(f => [...f]).filter(p => p & 255))];
  validateAsset(asset);
  return { key, asset, frames };
});

// 2. The draft: assets, night colours, sounds.
const root = mkdtempSync(`${values.art}/draft-`);
cpSync(values.from, root, { recursive: true });
const store = new PixelStore(root), id = readdirSync(root, { withFileTypes: true }).find(e => e.isDirectory())!.name;
const before = productionCatalog(store.load(id)), doc = store.load(id, true), oldIds = doc.assets.map(a => a.id);
for (const res of Object.values(doc.studio!.resources!)) if (res.blob) res.data = store.resourceStore(doc.id).read({ ...res, blob: res.blob });
const production = doc.studio!.production!, village = production.collections.find(c => c.id === 'village')!, profile = production.profiles.find(p => p.id === 'mistfen')!;
const known = new Map(profile.nightPalette), fresh = [...new Set(made.flatMap(({ frames }) => frames.flatMap(f => [...f])).filter(p => p & 255))].filter(c => !known.has(c)).sort((a, b) => a - b);
profile.nightPalette = [...profile.nightPalette!, ...fresh.map(c => [c, nightColour(c)] as [number, number])];
doc.assets.push(...made.map(({ asset }) => asset));
production.assets.push(...made.map(({ key, asset }): ProductionAsset => ({ assetId: asset.id, kind: 'vfx', profileId: null, approved: null, exportId: `mistfen-fx-${key}`, ppu: 32,
  origin: { source: 'Claude dựng bằng lõi pixelfx (MIT), sửa trên lưới', author: '', license: 'unknown', note: 'Mistfen T16G' } })));
village.assets.push(...made.map(({ asset }) => asset.id));
village.cues = true;

const list = ['short', 'amb-day', 'amb-night', 'amb-rain'].flatMap(part => JSON.parse(readFileSync(`${values.art}/wav/${part}.json`, 'utf8')) as
  { id: string; label: string; group: string; loop: boolean; variants: Record<string, { desc: string; files: string[] }> }[]);
const takes = new Map<string, string[]>();
production.sounds = list.flatMap(({ id: key, label, group, loop, variants }): ProductionSound[] => {
  const pick = picks.sounds[key], { desc, files } = variants[pick];
  return files.map((file, i) => {
    const soundId = files.length > 1 ? `${key}-${i + 1}` : key;
    takes.set(key, [...takes.get(key) ?? [], soundId]);
    return { id: soundId, name: `${group} · ${label}${files.length > 1 ? ` ${i + 1}` : ''}`, ...store.putSound(doc.id, readFileSync(`${values.art}/wav/${file}`)), loop, approved: null,
      origin: { source: 'Claude tổng hợp bằng mã', author: '', license: 'unknown', note: `Mistfen T16G, bản ${pick}: ${desc}` } };
  });
});

// 3. Events to effects and sounds. Names without an asset are raised by the game (MarshBoot and MeasureSim).
const byName = (exportId: string) => { const row = production.assets.find(a => a.exportId === exportId); assert.ok(row, exportId); return doc.assets.find(a => a.id === row.assetId)!; };
const ferryman = byName('mistfen-ferryman'), toad = byName('mistfen-bog-toad'), used = new Set<string>();
const cue = (event: string, sound?: string, effect?: keyof typeof effects, extra: Partial<Cue> = {}): Cue => {
  if (sound) used.add(sound);
  return { event, sounds: sound ? takes.get(sound)! : [], ...(effect && { effectId: made.find(m => m.key === effect)!.asset.id }), gain: 1, pitch: 0, ...extra };
};
production.cues = [
  cue('step', 'step-wood', 'step-wood', { surface: 'wood', pitch: .04 }), cue('step', 'step-grass', 'step-grass', { surface: 'grass', pitch: .04 }),
  // Mud and mixed ground have no sound of their own: wet grass stands in.
  cue('step', 'step-grass', 'step-grass', { pitch: .04 }), cue('land', 'land-grass', 'land', { pitch: .04 }),
  cue('step', 'step-wood', undefined, { surface: 'wood', assetId: ferryman.id, gain: .6, pitch: .04 }), cue('step', 'step-grass', undefined, { surface: 'grass', assetId: ferryman.id, gain: .6, pitch: .04 }),
  cue('cane', 'cane', undefined, { assetId: ferryman.id, pitch: .04 }),
  cue('jump', 'jump', 'jump', { pitch: .04 }), cue('land', 'land-wood', 'land', { surface: 'wood', pitch: .04 }), cue('land', 'land-grass', 'land', { surface: 'grass', pitch: .04 }),
  cue('dash', 'dash', 'dash', { pitch: .04 }), cue('slide', 'dash', 'dash', { gain: .8, pitch: .04 }), cue('swing', 'swing', undefined, { pitch: .05 }), cue('splash', 'splash', 'splash'), cue('hurt', 'hurt', undefined, { pitch: .04 }),
  cue('step', 'toad-hop', undefined, { assetId: toad.id, pitch: .06 }), cue('croak', 'toad-croak', undefined, { assetId: toad.id, pitch: .06 }), cue('strike', 'toad-hit', 'hit', { assetId: toad.id, pitch: .05 }), cue('defeated', 'toad-defeat', 'mud', { assetId: toad.id }),
  cue('door-open', 'door-open'), cue('door-close', 'door-close'), cue('chest-open', 'chest-open'), cue('chest-full', undefined, 'sparkle'), cue('lamp-on', 'lamp-on'), cue('lamp-off', 'lamp-off'),
  cue('pickup-coin', 'coin', 'sparkle', { pitch: .03 }), cue('pickup', 'item', 'sparkle'), cue('potion', 'potion'), cue('bag-open', 'bag-open'), cue('slot', 'slot'), cue('talk-letter', 'talk', undefined, { pitch: .05 }),
  cue('ambient-day', 'amb-day'), cue('ambient-night', 'amb-night'), cue('ambient-rain', 'amb-rain'),
];
assert.deepEqual(list.map(s => s.id).filter(key => !used.has(key)), [], 'mọi tiếng phải có sự kiện');
// The cane touches the ground with the first step of the walk.
const stepAt = ferryman.metadata.events!.find(e => e.name === 'step')!;
ferryman.metadata.events!.push({ frame: stepAt.frame, name: 'cane' });

// The soil tiles and the deck never said what they are made of, so a step on them could not choose its sound. No pixel changes.
const before3 = JSON.stringify(doc.studio!.tilesets);
for (const [set, surface] of [['mistfen-grass', 'grass'], ['mistfen-mud', 'mud'], ['mistfen-house', 'wood']] as const) {
  for (const tile of doc.studio!.tilesets![set].tiles) if (tile.collision !== 'empty' && !tile.attributes?.surface) tile.attributes = { ...tile.attributes, surface };
}
const bare = (json: string) => JSON.stringify(JSON.parse(json), (key, value) => key === 'attributes' ? undefined : value);
assert.equal(bare(JSON.stringify(doc.studio!.tilesets)), bare(before3), 'chỉ thuộc tính của ô được đổi');

const first = store.save(doc.id, doc.revision, doc, 'T16G2: hiệu ứng, tiếng và bảng nối');
// The walk has a new event and the tiles say what they are, so the scenes take the new stamps.
const now = productionCatalog(first);
for (const scene of first.studio!.production!.scenes) {
  scene.mapSha256 = now.maps[scene.mapId];
  for (const p of scene.placements) if (p.assetId === ferryman.id) p.stamp = now.assets[ferryman.id].stamp;
}
const saved = store.save(first.id, first.revision, first, 'T16G: cảnh nhận ông lái đò có sự kiện gậy và ô đất có mặt đất');

// 4. Nothing else moved, and the stored effects are the grids.
const after = productionCatalog(saved), full = store.load(saved.id, true);
assert.deepEqual(saved.assets.slice(0, oldIds.length).map(a => a.id), oldIds, 'ID tài sản cũ phải giữ nguyên');
for (const old of oldIds) if (old !== ferryman.id) assert.equal(after.assets[old].stamp.sha256, before.assets[old].stamp.sha256, `${old}: nội dung đổi`);
for (const { asset, frames } of made) { const stored = full.assets.find(a => a.id === asset.id)!; stored.frames.forEach((f, i) => assert.deepEqual(composite(stored, f.id).data, frames[i], `${asset.name} khung ${i + 1}`)); }
for (const scene of saved.studio!.production!.scenes) {
  const result = productionRequest({ mode: 'production', operation: 'unity-package', root, projectId: saved.id, revision: saved.revision, collectionId: 'village', sceneId: scene.id, draft: true });
  writeFileSync(`${UNITY}${scene.id}.zip`, result.data);
  recordExport(store.dir(saved.id), result, createHash('sha256').update(result.data).digest('hex'), new Date());
}
writeFileSync(OUT + 'studio.zip', zipFiles(store.backupFiles(saved.id)));
console.log(`dự án: ${root}\nkiểu ${picks.look}, hiệu ứng: ${made.length}, tiếng: ${production.sounds.length}, dòng nối: ${production.cues.length}\nmàu đêm mới: ${fresh.length}, tổng ${profile.nightPalette.length}\ntài sản trong collection: ${village.assets.length}`);
