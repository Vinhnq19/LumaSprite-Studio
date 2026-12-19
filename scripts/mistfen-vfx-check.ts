// T16G3: what the Unity effect tests compare against, from the newest T16G draft. Writes effects-expected.json to its unity-in:
// every effect frame as Studio draws it by day and night, and what Studio's rules answer for rows, takes and events. Also small
// packages with one fault each in broken/, named after the error the importer must give, and a sound one named good.zip.
//   node scripts/mistfen-vfx-check.ts [--cache .cache/t16g]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { zipFiles } from '../src/node/studio/zip.ts';
import { pivotPixel } from '../src/studio/actor.ts';
import { composite, playback } from '../src/studio/pixel/model.ts';
import { nightPixels } from '../src/studio/production.ts';
import { findCue, nextTake, readWav } from '../src/studio/sound.ts';
import { unzipTestStored } from '../test/fixtures/image-assertions.ts';

const { values } = parseArgs({ options: { cache: { type: 'string', default: '.cache/t16g' } } });
const root = readdirSync(values.cache).filter(n => n.startsWith('draft-')).map(n => `${values.cache}/${n}`).sort((a, b) => statSync(a).mtimeMs - statSync(b).mtimeMs).at(-1);
assert.ok(root, 'Chạy node scripts/mistfen-vfx.ts trước');
const store = new PixelStore(root), id = readdirSync(root, { withFileTypes: true }).find(e => e.isDirectory())!.name, doc = store.load(id, true), production = doc.studio!.production!;
const exportId = (assetId?: string) => assetId === undefined ? '' : production.assets.find(a => a.assetId === assetId)!.exportId!;
const night = production.profiles.find(p => p.id === 'mistfen')!.nightPalette!, hex = (rgba: Uint32Array) => [...rgba].map(p => (p & 255 ? p : 0).toString(16).padStart(8, '0')).join('');

const effects = production.assets.filter(a => a.kind === 'vfx').map(row => {
  const asset = doc.assets.find(a => a.id === row.assetId)!, frames = playback(asset, asset.tags[0].id).map(step => step.frame);
  return { id: row.exportId, w: asset.w, h: asset.h, pivotX: pivotPixel(asset).x, pivotY: pivotPixel(asset).y,
    frames: frames.map(f => ({ ms: f.duration, day: hex(composite(asset, f.id).data), night: hex(nightPixels(composite(asset, f.id).data, night, asset.name)) })) };
});
const cues = production.cues!, assets = ['', ...new Set(cues.map(c => exportId(c.assetId)).filter(Boolean))], surfaces = ['', 'wood', 'grass', 'mud', 'mixed', 'water'];
const ownId = (name: string) => name ? production.assets.find(a => a.exportId === name)!.assetId : undefined;
const rows = [...new Set(cues.map(c => c.event)), 'nothing'].flatMap(event => surfaces.flatMap(surface => assets.map(asset => ({ event, surface, asset, row: cues.indexOf(findCue(cues, event, surface || undefined, ownId(asset))!) }))));
const takes = [1, 2, 3, 4, 8].flatMap(count => Array.from({ length: count + 1 }, (_, i) => i - 1).flatMap(last => [0, .2, .5, .77, .999].map(roll => ({ count, last, roll, take: nextTake(count, last, roll) }))));
const sounds = production.sounds!.map(s => { const samples = readWav(store.sound(doc.id, s.sha256)); return { id: s.id, samples: samples.length, loop: s.loop, peak: samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0) / 32768 }; });
writeFileSync(`${values.cache}/unity-in/effects-expected.json`, JSON.stringify({ effects, rows, takes, sounds, scene: JSON.parse(readFileSync(`${root}/${id}/pxl.project.json`, 'utf8')).document.revision }));
console.log(`${root}: ${effects.length} hiệu ứng, ${rows.length} câu hỏi bảng nối, ${sounds.length} tiếng`);

const files = unzipTestStored(readFileSync(`${values.cache}/unity-in/house-5.zip`)), whole = JSON.parse(files['unity-package.json'].toString());
const broken = `${values.cache}/unity-in/broken`, wav = 'sounds/step-wood-1.wav';
rmSync(broken, { recursive: true, force: true });
mkdirSync(broken);
type Package = { props: { id: string }[]; sounds: { id: string; file: string; loop: boolean }[]; cues: { event: string; surface?: string; effect?: string; asset?: string; sounds: string[]; gain: number }[]; fileHashes: Record<string, string> };
function broke(name: string, spoil: (m: Package, data: Record<string, Buffer>) => void) {
  const m = structuredClone(whole) as Package & Record<string, unknown>, steps = m.cues.filter(c => c.event === 'step' && !c.asset);
  const data = Object.fromEntries(Object.entries(files).filter(([path]) => path.startsWith('props/mistfen-fx-step') || path.startsWith('sounds/step-') || path === 'sounds/amb-rain.wav').map(([path, bytes]) => [path, Buffer.from(bytes)]));
  Object.assign(m, { packageId: 'broken-draft', map: '', characters: [], structures: [], instances: [], backdrop: [], props: m.props.filter(p => p.id.startsWith('mistfen-fx-step')), sounds: m.sounds.filter(s => data[s.file]), cues: steps });
  spoil(m, data);
  m.fileHashes = Object.fromEntries(Object.entries(data).map(([path, bytes]) => [path, createHash('sha256').update(bytes).digest('hex')]));
  if (name === 'MANIFEST_HASH_MISMATCH') m.fileHashes[wav] = '0'.repeat(64);
  writeFileSync(`${broken}/${name}.zip`, zipFiles([{ path: 'unity-package.json', data: Buffer.from(JSON.stringify(m)) }, ...Object.entries(data).map(([path, bytes]) => ({ path, data: bytes }))]));
}
assert.ok(files[wav], wav);
broke('good', () => {});
broke('MANIFEST_HASH_MISMATCH', () => {});
broke('INVALID_SOUND', (_, data) => data[wav].writeUInt16LE(2, 22)); // says stereo
broke('INVALID_SOUND_FILE', (_, data) => { delete data[wav]; });
broke('CUE_SOUND_MISSING', m => { m.cues[0].sounds[0] = 'nowhere'; });
broke('CUE_EFFECT_MISSING', m => { m.cues[0].effect = 'nowhere'; });
broke('CUE_ASSET_MISSING', m => { m.cues[0].asset = 'nowhere'; });
broke('DUPLICATE_CUE', m => { m.cues.push(m.cues[0]); });
broke('EMPTY_OR_REPEATED_CUE', m => { m.cues[0].sounds[1] = m.cues[0].sounds[0]; });
broke('INVALID_CUE', m => { m.cues[0].gain = 2; });
broke('ZIP_UNSUPPORTED_EXTENSION', (_, data) => { data['props/noise.wav'] = data[wav]; });
broke('CUES_WITHOUT_SOUNDS', m => { delete (m as Partial<Package>).sounds; });
console.log(`${readdirSync(broken).length} gói nhỏ để thử bộ nhập`);
