// T16F2: nine-slice frames, pixel fonts and item icons, in the asset model, in production and in Unity packages.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { emptyExportLedger, recordExport } from '../src/node/studio/export-ledger.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import * as worker from '../src/node/studio/production-worker.ts';
import { generateRigCycle } from '../src/rig/animator.ts';
import { removeAssetLibraryAndReferences } from '../src/studio/asset-library.ts';
import { celFor, composite, deleteFrames, duplicateFrame, newAsset, resizeAsset, validateAsset, type PixelAsset } from '../src/studio/pixel/model.ts';
import * as production from '../src/studio/production.ts';
import { Img } from '../src/studio/raster.ts';
import type { AssetMetadata, PixelFont, SliceBorders } from '../src/studio/types.ts';
import { layoutText, nineSlice } from '../src/studio/ui-assets.ts';
import { unzipTestStored } from './fixtures/image-assertions.ts';
import { productionRpgFixture, setupRpgProduction } from './fixtures/production-rpg.ts';

/** Every pixel a different colour, so a wrong source pixel always shows. */
const numbered = (w: number, h: number) => new Img(w, h, Uint32Array.from({ length: w * h }, (_, i) => ((i + 1) << 8 | 255) >>> 0));
const frameOf = (slice: SliceBorders, w = 9, h = 8): PixelAsset => { const a = newAsset('Khung', w, h); celFor(a, a.layers[0].id, a.frames[0].id, true)!.data!.set(numbered(w, h).data); a.metadata = { slice }; validateAsset(a); return a; };
function fontAsset(): PixelAsset {
  const a = newAsset('Phông', 6, 9);
  for (let i = 1; i < 5; i++) duplicateFrame(a, a.frames.at(-1)!.id, 'blank');
  a.metadata = { font: { lineHeight: 10, baseline: 7, glyphs: ([[' ', 3], ['a', 5], ['ế', 6], ['i', 2], ['.', 2]] as const).map(([char, advance], i) => ({ frameId: a.frames[i].id, char, advance })) } };
  validateAsset(a); return a;
}

test('T16F2: a frame keeps its corners at every size and repeats edges and centre from the left and the top', () => {
  const img = numbered(9, 8), slice = { left: 2, right: 3, top: 1, bottom: 2 };
  for (const [w, h] of [[5, 3], [6, 4], [9, 8], [17, 8], [40, 33], [320, 208]]) {
    const out = nineSlice(img, slice, w, h);
    assert.deepEqual([out.w, out.h], [w, h]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sx = x < 2 ? x : x >= w - 3 ? 9 - (w - x) : 2 + (x - 2) % 4, sy = y < 1 ? y : y >= h - 2 ? 8 - (h - y) : 1 + (y - 1) % 5;
      assert.equal(out.get(x, y), img.get(sx, sy), `${w}x${h} ở ${x},${y}`);
    }
  }
  assert.deepEqual([...nineSlice(img, slice, 9, 8).data], [...img.data], 'cỡ gốc giữ nguyên hình');
  assert.deepEqual([...nineSlice(img, { left: 0, right: 0, top: 3, bottom: 0 }, 9, 8).data], [...img.data], 'một lề cũng được');
  assert.throws(() => nineSlice(img, slice, 4, 8), /nhỏ nhất là 5×3/);
});

test('T16F2: text breaks at spaces and line ends, composes its letters and reports what the font lacks', () => {
  const { font } = fontAsset().metadata, at = (text: string, width?: number) => layoutText(font!, text, width);
  assert.deepEqual(at('ai a').glyphs.map(g => [g.char, g.x, g.y]), [['a', 0, 0], ['i', 5, 0], [' ', 7, 0], ['a', 10, 0]]);
  assert.deepEqual([at('ai a').width, at('ai a').height, at('ai a').lines], [15, 10, 1]);
  assert.equal(at('ai a', 15).lines, 1); assert.equal(at('ai a', 14).lines, 2);
  assert.deepEqual(at('ai a', 14).glyphs.map(g => [g.char, g.x, g.y]), [['a', 0, 0], ['i', 5, 0], ['a', 0, 10]]);
  assert.deepEqual([at('aaaa a', 8).lines, at('aaaa a', 8).width], [2, 20], 'từ quá dài đứng riêng một dòng');
  assert.equal(at('a\n\r\na').lines, 3); assert.equal(at('').lines, 1);
  assert.deepEqual(at('e\u0302\u0301').glyphs.map(g => g.char), ['ế'], 'dấu gõ rời vẫn ra đúng chữ');
  assert.deepEqual([at('aXbX').missing, at('aXbX').width], [['X', 'b'], 5]);
});

test('T16F2: borders and fonts reject bad shapes, duplicates and dangling frames', () => {
  const slice = { left: 2, right: 2, top: 2, bottom: 2 };
  for (const [label, bad] of [['fraction', { ...slice, left: 1.5 }], ['negative', { ...slice, top: -1 }], ['missing side', { left: 1, right: 1, top: 1 }], ['extra key', { ...slice, mode: 'stretch' }],
    ['all zero', { left: 0, right: 0, top: 0, bottom: 0 }], ['no middle column', { ...slice, left: 7 }], ['no middle row', { ...slice, bottom: 6 }]] as [string, SliceBorders][]) {
    const a = frameOf(slice); a.metadata.slice = bad; assert.throws(() => validateAsset(a), Error, label);
  }
  const bad: [string, (f: PixelFont, m: AssetMetadata) => void][] = [
    ['two letters', f => { f.glyphs[1].char = 'ab'; }], ['empty', f => { f.glyphs[1].char = ''; }], ['not composed', f => { f.glyphs[2].char = 'e\u0302'; }], ['lone mark', f => { f.glyphs[1].char = '\u0301'; }],
    ['control character', f => { f.glyphs[1].char = '\n'; }], ['same letter twice', f => { f.glyphs[1].char = 'i'; }], ['same frame twice', f => { f.glyphs[1].frameId = f.glyphs[2].frameId; }],
    ['missing frame', f => { f.glyphs[1].frameId = 'gone'; }], ['fractional advance', f => { f.glyphs[1].advance = 1.5; }], ['no letters', f => { f.glyphs = []; }],
    ['line height', f => { f.lineHeight = 0; }], ['baseline outside', f => { f.baseline = 9; }], ['extra key', f => { Object.assign(f, { size: 9 }); }]];
  for (const [label, edit] of bad) { const a = fontAsset(); edit(a.metadata.font!, a.metadata); assert.throws(() => validateAsset(a), Error, label); }
});

test('T16F2: copying, deleting and resizing keeps letters on their frames and borders on their pixels', () => {
  const a = fontAsset(), [space, first] = a.frames.map(f => f.id), before = structuredClone(a.metadata.font!);
  duplicateFrame(a, first, 'copy'); assert.deepEqual(a.metadata.font, before, 'khung chép chưa có chữ');
  deleteFrames(a, [first]); assert.deepEqual(a.metadata.font!.glyphs.map(g => g.char), [' ', 'ế', 'i', '.']); validateAsset(a);
  for (const frame of a.frames) for (const layer of a.layers) celFor(a, layer.id, frame.id, true);
  resizeAsset(a, 12, 18, 'scale'); validateAsset(a);
  assert.deepEqual([a.metadata.font!.lineHeight, a.metadata.font!.glyphs[0].advance], [20, 6]);
  assert.ok(a.metadata.font!.baseline >= 14 && a.metadata.font!.baseline <= 15);
  deleteFrames(a, [space, ...a.metadata.font!.glyphs.map(g => g.frameId)]); assert.equal(a.metadata.font, undefined); validateAsset(a);

  const slice = { left: 2, right: 3, top: 1, bottom: 2 }, big = frameOf({ ...slice }), old = composite(big, big.frames[0].id);
  resizeAsset(big, 13, 10, 'canvas', .5, .5); validateAsset(big);
  assert.deepEqual(big.metadata.slice, { left: 4, right: 5, top: 2, bottom: 3 });
  const grown = nineSlice(composite(big, big.frames[0].id), big.metadata.slice!, 30, 20), plain = nineSlice(old, slice, 26, 18);
  for (let y = 0; y < 18; y++) for (let x = 0; x < 26; x++) assert.equal(grown.get(x + 2, y + 1), plain.get(x, y), 'nới canvas không đổi khung');
  const twice = frameOf({ ...slice }); resizeAsset(twice, 18, 16, 'scale'); assert.deepEqual(twice.metadata.slice, { left: 4, right: 6, top: 2, bottom: 4 });
  const odd = frameOf({ ...slice }), wasOdd = composite(odd, odd.frames[0].id); resizeAsset(odd, 10, 11, 'scale');
  const nowOdd = composite(odd, odd.frames[0].id), at = odd.metadata.slice!;                        // 9 to 10 px: the left border grows to 3 columns
  assert.ok(nowOdd.get(at.left - 1, 0) === wasOdd.get(1, 0) && nowOdd.get(at.left, 0) === wasOdd.get(2, 0), 'mép trái đúng chỗ pixel đổi');
  assert.ok(nowOdd.get(10 - at.right, 0) === wasOdd.get(6, 0) && nowOdd.get(9 - at.right, 0) === wasOdd.get(5, 0), 'mép phải đúng chỗ pixel đổi');
  const tiny = frameOf({ ...slice }); resizeAsset(tiny, 2, 2, 'scale'); validateAsset(tiny);
  const cut = frameOf({ ...slice }); resizeAsset(cut, 3, 2, 'canvas', 0, 0); validateAsset(cut);
});

// ---- production

/** The shared RPG project with an item, its icon, a frame and a font in the collection. */
function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'pxl-ui-')), store = new PixelStore(root);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const raw = productionRpgFixture(), odd = (name: string, ink: number) => { const a = newAsset(name, 4, 4); celFor(a, a.layers[0].id, a.frames[0].id, true)!.data!.fill(ink); return a; };
  const key = odd('Chìa khóa', 0x11aa22ff), icon = odd('Icon chìa khóa', 0x33bb44ff), panel = frameOf({ left: 2, right: 2, top: 2, bottom: 2 }), font = fontAsset();
  raw.assets.push(key, icon, panel, font);
  let doc = store.load(store.create(raw.name, 32, 32, 0, raw).id);
  setupRpgProduction(doc);
  const data = () => doc.studio!.production!, catalog = worker.productionCatalog(doc);
  const row = (a: PixelAsset, kind: production.ProductionKind, exportId: string, iconId?: string): production.ProductionAsset => ({ assetId: a.id, kind, profileId: null, approved: catalog.assets[a.id].stamp, exportId, ...(iconId && { iconId }) });
  const own = new Set([key, icon, panel, font].map(a => a.id)); data().assets = data().assets.filter(r => !own.has(r.assetId));
  data().assets.push(row(key, 'item', 'key', icon.id), row(icon, 'ui', 'key-icon'), row(panel, 'ui', 'panel'), row(font, 'ui', 'font'));
  data().collections.find(c => c.id === 'release-pack')!.assets.push(key.id, panel.id, font.id);   // the icon comes along by itself
  const save = () => (doc = store.load(store.save(doc.id, doc.revision, doc).id, true));
  save();
  const request = (sceneId?: string, operation: 'unity-package' | 'package' = 'unity-package') => worker.productionRequest({ mode: 'production', operation, root, projectId: doc.id, revision: doc.revision, collectionId: 'release-pack', sceneId });
  const unity = (sceneId?: string, record = false) => { const result = request(sceneId); if (record) recordExport(store.dir(doc.id), result, 'a'.repeat(64), new Date()); const files = unzipTestStored(Buffer.from(result.data)), manifest = JSON.parse(files['unity-package.json'].toString('utf8')); return { files, manifest, prop: (id: string) => manifest.props.find((p: { id: string }) => p.id === id) }; };
  return { key: key.id, icon: icon.id, panel: panel.id, font: font.id, save, request, unity, get doc() { return doc; }, get data() { return data(); } };
}

test('T16F2: only an item takes an icon, and only an interface asset is one', t => {
  const f = fixture(t), check = (edit: (rows: production.ProductionAsset[]) => void) => { const copy = structuredClone(f.data); edit(copy.assets); return production.validateProduction(copy, f.doc); };
  assert.deepEqual(check(() => {}), f.data);
  const find = (rows: production.ProductionAsset[], id: string) => rows.find(r => r.assetId === id)!;
  for (const [label, edit] of [['missing icon', rows => { find(rows, f.key).iconId = 'gone'; }], ['icon of a frame', rows => { find(rows, f.panel).iconId = f.icon; }], ['itself', rows => { find(rows, f.key).iconId = f.key; }],
    ['icon stops being interface', rows => { find(rows, f.icon).kind = 'prop'; }], ['item stops being an item', rows => { find(rows, f.key).kind = 'prop'; }]] as [string, (rows: production.ProductionAsset[]) => void][])
    assert.throws(() => check(edit), Error, label);
});

test('T16F2: an icon is a dependency of its item: shown, kept from deletion, approved and licensed with it', t => {
  const f = fixture(t), kinds = (list: production.AssetDependency[]) => list.filter(d => d.kind === 'asset').map(d => d.id);
  assert.deepEqual(kinds(production.assetDependencies(f.doc, f.key).uses), [f.icon]);
  assert.deepEqual(kinds(production.assetDependencies(f.doc, f.icon).usedBy), [f.key]);
  assert.throws(() => removeAssetLibraryAndReferences(f.doc, [f.icon]), /icon của một vật phẩm/);
  assert.doesNotThrow(() => removeAssetLibraryAndReferences(f.doc, [f.icon, f.key]));
  assert.doesNotThrow(() => removeAssetLibraryAndReferences(f.doc, [f.key]));
  const open = { source: '', author: '', license: 'cc0' as const, note: '' }, rows = f.data.assets;
  for (const r of rows) r.origin = { ...open };
  const reasons = (icon: 'draft' | 'approved') => production.publishable(f.doc, f.key, Object.fromEntries(f.doc.assets.map(a => [a.id, a.id === f.icon ? icon : 'approved' as const]))).reasons;
  assert.deepEqual(reasons('approved'), []); assert.deepEqual(reasons('draft'), ['“Icon chìa khóa” chưa được duyệt.']);
  rows.find(r => r.assetId === f.icon)!.origin!.license = 'private'; assert.deepEqual(reasons('approved'), ['“Icon chìa khóa” có giấy phép riêng tư.']);
  f.data.assets.find(r => r.assetId === f.icon)!.approved = null; f.save();
  assert.throws(() => f.request(), /chưa duyệt hoặc đã đổi: “Icon chìa khóa”/);
});

test('T16F2: a Unity package carries borders, font and icon; changing any of them makes it stale', t => {
  const f = fixture(t), { prop, manifest } = f.unity();
  assert.deepEqual(prop('panel').slice, { left: 2, right: 2, top: 2, bottom: 2 });
  assert.equal(prop('key').icon, 'key-icon'); assert.ok(prop('key-icon'), 'icon đi theo vật phẩm dù không nằm trong collection');
  const font = prop('font').font, names = prop('font').frames.map((x: { name: string }) => x.name);
  assert.deepEqual([font.lineHeight, font.baseline, font.glyphs], [10, 7, [[' ', 3], ['a', 5], ['ế', 6], ['i', 2], ['.', 2]].map(([char, advance], i) => ({ frame: names[i], char, advance }))]);
  assert.equal(manifest.source.assets.find((x: { exportId: string }) => x.exportId === 'key').iconId, f.icon);
  for (const p of manifest.props) if (!['panel', 'font', 'key'].includes(p.id)) for (const field of ['slice', 'font', 'icon', 'unlit']) assert.equal(Object.hasOwn(p, field), false, `${p.id}.${field}`);

  const inputs = (): string[] => worker.buildExportInputs(f.doc, 'release-pack', undefined, 'unity', emptyExportLedger()).map(i => `${i.key} ${i.sha256}`), start = inputs();
  const meta = (id: string) => f.doc.assets.find(a => a.id === id)!.metadata, row = f.data.assets.find(r => r.assetId === f.key)!;
  for (const [id, edit, back] of [[f.panel, () => { meta(f.panel).slice!.left = 3; }, () => { meta(f.panel).slice!.left = 2; }], [f.font, () => { meta(f.font).font!.glyphs[1].advance = 4; }, () => { meta(f.font).font!.glyphs[1].advance = 5; }],
    [f.key, () => { row.iconId = f.panel; }, () => { row.iconId = f.icon; }]] as [string, () => void, () => void][]) {
    edit(); assert.ok(inputs().filter(line => !start.includes(line)).some(line => line.startsWith(`asset:${id} `)), id); back(); assert.deepEqual(inputs(), start);
  }
});

test('T16F2: letters keep their exported frame names when frames are reordered and added between packages', t => {
  const f = fixture(t), names = () => { const p = f.unity(undefined, true).prop('font'); return { byChar: Object.fromEntries(p.font.glyphs.map((g: { char: string; frame: string }) => [g.char, g.frame])), order: p.frames.map((x: { name: string }) => x.name) }; };
  const was = names(), asset = f.doc.assets.find(a => a.id === f.font)!;
  asset.frames.reverse(); const fresh = duplicateFrame(asset, asset.frames[0].id, 'blank'); asset.metadata.font!.glyphs.push({ frameId: fresh, char: 'o', advance: 5 }); f.save();
  f.data.assets.find(r => r.assetId === f.font)!.approved = worker.productionCatalog(f.doc).assets[f.font].stamp; f.save();
  const { byChar: { o, ...kept }, order } = names();
  assert.deepEqual(kept, was.byChar); assert.ok(!was.order.includes(o)); assert.deepEqual(order.filter((n: string) => n !== o), [...was.order].reverse());
});

test('T16F2: a frame stays a frame as a backdrop, an icon follows a style reference, and unlit colours never clash', t => {
  const f = fixture(t), catalog = worker.productionCatalog(f.doc), scene = f.data.scenes[0];
  scene.backdrop = [{ assetId: f.panel, stamp: catalog.assets[f.panel].stamp, tagId: null, factor: 0, y: 0 }]; f.save();
  assert.deepEqual(f.unity('village').prop('panel').slice, { left: 2, right: 2, top: 2, bottom: 2 });

  f.data.collections.find(c => c.id === 'release-pack')!.assets = f.data.collections.find(c => c.id === 'release-pack')!.assets.filter(id => id !== f.key);
  const key = f.doc.assets.find(a => a.id === f.key)!; f.data.profiles[0].direction.references = [{ assetId: f.key, frameId: key.frames[0].id }]; f.save();
  assert.ok(worker.productionPackagePlan(f.doc, 'release-pack').allAssets.some(a => a.id === f.icon));
});

test('T16F2: an asset is a frame or a font, and generating new frames drops letters of the old ones', () => {
  const both = fontAsset(); both.metadata.slice = { left: 1, right: 1, top: 1, bottom: 1 }; assert.throws(() => validateAsset(both), /không thể là cả hai/);
  const a = newAsset('Người', 64, 64); a.metadata.font = { lineHeight: 10, baseline: 7, glyphs: [{ frameId: a.frames[0].id, char: 'a', advance: 5 }] }; validateAsset(a);
  generateRigCycle(a, { cycle: 'idle', directions: ['down'], replaceFrames: true }); assert.equal(a.metadata.font, undefined); validateAsset(a);
});

test('T16F2: at night the world darkens and the interface keeps its colours; interface placed in the scene is scenery', t => {
  const f = fixture(t), inks = (id: string) => [...composite(f.doc.assets.find(a => a.id === id)!, f.doc.assets.find(a => a.id === id)!.frames[0].id).data].filter(p => p & 255);
  const ui = new Set([f.icon, f.panel, f.font]), all = new Set(f.doc.assets.filter(a => !ui.has(a.id)).flatMap(a => a.frames.flatMap(fr => [...composite(a, fr.id).data])).filter(p => p & 255));
  f.data.profiles[0].nightPalette = [...all].map(c => [c, ((c >>> 9 << 8) | 255) >>> 0]); f.save();
  const { files, prop, manifest } = f.unity('village');
  assert.equal(manifest.night, true);
  for (const id of ['key-icon', 'panel', 'font']) { assert.equal(prop(id).unlit, true); assert.equal(Object.hasOwn(files, `props/${id}/sheet_night.png`), false); }
  assert.equal(prop('key').unlit, undefined); assert.ok(files['props/key/sheet_night.png']);

  // A profile that only the icon uses may disagree: the icon has no night.
  const shared = f.data.profiles[0].nightPalette![0][0], iconRow = () => f.data.assets.find(r => r.assetId === f.icon)!;
  f.data.profiles.push({ ...structuredClone(f.data.profiles[0]), id: 'hud', name: 'HUD', nightPalette: [[shared, 0x01fe01ff]] }); iconRow().profileId = 'hud'; f.save();
  assert.doesNotThrow(() => f.unity('village'));
  const inputs = () => worker.buildExportInputs(f.doc, 'release-pack', 'village', 'unity', emptyExportLedger()), before = inputs();
  f.data.profiles.at(-1)!.nightPalette![0][1] = 0x02fe02ff; assert.deepEqual(inputs(), before, 'bảng đêm không dùng tới không làm gói cũ đi');
  iconRow().profileId = null; f.data.profiles.pop(); f.save();

  const catalog = worker.productionCatalog(f.doc);
  f.data.scenes[0].placements.push({ id: 'sign', assetId: f.icon, stamp: catalog.assets[f.icon].stamp, tagId: null, x: 40, y: 40 }); f.save();
  assert.throws(() => f.unity('village'), /Icon chìa khóa.*bảng màu đêm/s);
  f.data.profiles[0].nightPalette!.push(...[...new Set(inks(f.icon))].map(c => [c, 0x010203ff] as [number, number])); f.save();
  const placed = f.unity('village'); assert.equal(placed.prop('key-icon').unlit, undefined); assert.ok(placed.files['props/key-icon/sheet_night.png']);
});
