import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { lintPixelCraft } from '../src/studio/pixel/craft-linter.ts';
import {
  STARTER_KITS,
  buildStarterDocument,
  tilesetPreview,
} from '../src/studio/pixel/starter-kits.ts';
import { RANGER_PALETTE, RANGER_SHA256 } from '../src/studio/pixel/ranger-sample.ts';
import { SMITH_SHA256 } from '../src/studio/pixel/smith-sample.ts';
import { celFor, composite, validateDocument, wireParse, type PixelAsset } from '../src/studio/pixel/model.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { serveStudio } from '../src/node/studio/server.ts';
import { WorkbenchEngine } from '../src/workbench/session.ts';

// Composited frames of the ferryman with his lamp and of the bog toad, as approved by the owner in T16E.
const MISTFEN_SHA256 = ['bed757a04f13fa894fff022a7705fd94c85c7bba2e1677b2b35fd26a6125bc58', 'fcc6f39cc2af6abf87b469a921531c02814924ed792375b7f356014348868ff9'];

const roots: string[] = [];
const temporary = () => {
  const p = mkdtempSync(join(tmpdir(), 'pxl-phase2-test-'));
  roots.push(p);
  return p;
};
afterEach(() => {
  for (const root of roots.splice(0)) {
    assert.equal(resolve(dirname(root)), resolve(tmpdir()));
    rmSync(root, { recursive: true, force: true });
  }
});

test('Craft Linter: detects jaggies, banding, orphans, night-contrast without mutating source buffer', () => {
  // 1. Clean 1px diagonal has 0 jaggies, 0 banding, 0 orphans
  const cleanDiag = new Uint32Array(8 * 8);
  for (let i = 1; i <= 5; i++) cleanDiag[i * 8 + i] = 0x80c99bff;
  const cleanSnap = cleanDiag.slice();
  const cleanRes = lintPixelCraft(cleanDiag, 8, 8);
  assert.equal(cleanRes.counts.jaggy, 0);
  assert.equal(cleanRes.counts.orphan, 0);
  assert.equal(cleanRes.counts.banding, 0);
  assert.deepEqual(cleanDiag, cleanSnap);

  // 2. Solid filled 4x4 rectangle must NOT trigger false-positive jaggies or banding
  const solidRect = new Uint32Array(8 * 8);
  for (let y = 2; y < 6; y++) {
    for (let x = 2; x < 6; x++) solidRect[y * 8 + x] = 0x6ee7b7ff;
  }
  const rectRes = lintPixelCraft(solidRect, 8, 8);
  assert.equal(rectRes.counts.jaggy, 0);
  assert.equal(rectRes.counts.banding, 0);

  // 3. Classic L-corner jaggy inside diagonal stroke: (1,1), (2,1), (2,2), (3,3)
  const jaggyBuf = new Uint32Array(8 * 8);
  jaggyBuf[1 * 8 + 1] = 0x6ee7b7ff;
  jaggyBuf[1 * 8 + 2] = 0x6ee7b7ff;
  jaggyBuf[2 * 8 + 2] = 0x6ee7b7ff;
  jaggyBuf[3 * 8 + 3] = 0x6ee7b7ff;
  jaggyBuf[4 * 8 + 4] = 0x6ee7b7ff;
  const jaggyRes = lintPixelCraft(jaggyBuf, 8, 8);
  assert.ok(jaggyRes.counts.jaggy >= 1);
  assert.ok(jaggyRes.issues.some(i => i.kind === 'jaggy' && i.x === 2 && i.y === 1));

  // 4. Parallel aligned horizontal strips trigger banding
  const bandBuf = new Uint32Array(8 * 8);
  for (let x = 1; x <= 4; x++) {
    bandBuf[2 * 8 + x] = 0x94a3b8ff;
    bandBuf[3 * 8 + x] = 0xcbd5e1ff;
  }
  const bandRes = lintPixelCraft(bandBuf, 8, 8);
  assert.ok(bandRes.counts.banding >= 4);

  // 5. Stray isolated pixel alongside >= 5 opaque cluster triggers orphan
  const orphanBuf = solidRect.slice();
  orphanBuf[0] = 0xfbbf24ff;
  const orphanRes = lintPixelCraft(orphanBuf, 8, 8);
  assert.equal(orphanRes.counts.orphan, 1);
  assert.ok(orphanRes.issues.some(i => i.kind === 'orphan' && i.x === 0 && i.y === 0));

  // 6. Dark edge vanishing on #182028 night backdrop triggers night-contrast
  const nightBuf = new Uint32Array(6 * 6);
  for (let y = 1; y <= 3; y++) {
    for (let x = 1; x <= 3; x++) nightBuf[y * 6 + x] = 0x182028ff;
  }
  const nightSnap = nightBuf.slice();
  const nightRes = lintPixelCraft(nightBuf, 6, 6);
  assert.ok(nightRes.counts['night-contrast'] >= 1);
  assert.deepEqual(nightBuf, nightSnap);
});

test('Starter Kits: all kits pass validateDocument with non-empty frames and metadata', () => {
  assert.equal(STARTER_KITS.filter(kit => !kit.hidden).length, 6);
  for (const meta of STARTER_KITS) {
    const doc = buildStarterDocument(meta.id);
    validateDocument(doc);
    assert.equal(doc.assets.length, 1);
    const asset = doc.assets[0];
    assert.equal(asset.w, meta.w);
    assert.equal(asset.h, meta.h);
    assert.equal(asset.frames.length, meta.frameCount);
    assert.equal(asset.layers.length, meta.layerCount);
    for (const frame of asset.frames) {
      const comp = composite(asset, frame.id);
      assert.ok(comp.data.some(px => (px & 255) > 0), `Kit ${meta.id} frame should have visible pixels`);
    }
  }
});

test('Mistfen samples carry what the owner approved and what Unity needs', () => {
  const digest = (asset: PixelAsset) => {
    const hash = createHash('sha256');
    for (const frame of asset.frames) hash.update(new Uint8Array(composite(asset, frame.id).data.slice().buffer));
    return hash.digest('hex');
  };
  const ferryman = buildStarterDocument('ferryman-64-side'), toad = buildStarterDocument('bog-toad-48-side');
  assert.deepEqual([ferryman, toad].map(doc => digest(doc.assets[0])), MISTFEN_SHA256);
  for (const [doc, clips, boxes] of [[ferryman, 'Idle Walk Talk', undefined], [toad, 'Move React Defeat', 21]] as const) {
    const [asset] = doc.assets, { points, actions } = asset.metadata;
    assert.equal(asset.tags.map(t => t.name).join(' '), clips);
    assert.deepEqual(actions!.map(a => a.tagId), asset.tags.map(t => t.id));
    assert.ok(points!.some(p => p.contact));
    assert.equal(asset.metadata.boxes?.length, boxes);
    assert.equal(doc.studio!.library![asset.id].kind, 'character');
  }
  // The lamp hangs in front while he stands and behind him while he talks.
  const [npc] = ferryman.assets, talk = npc.frames.findIndex(f => f.id === npc.tags[2].from);
  npc.frames.forEach((f, i) => assert.deepEqual(npc.layers.map(l => !!l.cels[f.id]), [i >= talk, true, i < talk], `khung ${i + 1}`));

  const grass = buildStarterDocument('mistfen-grass-16'), [set] = Object.values(grass.studio!.tilesets!);
  assert.equal(set.tiles.length, 48);
  assert.equal(grass.studio!.library![set.assetId].kind, 'tileset');
  const { w, h, data } = tilesetPreview(grass.assets[0]);
  assert.deepEqual([w, h, data.length], [112, 80, 112 * 80]);
});

test('An agent adds samples the way the shelf does', async () => {
  const root = temporary(), engine = new WorkbenchEngine(root, { studioPort: 65529 });
  const created = await engine.execute('create_project', { name: 'Đầm', w: 16, h: 16 }), projectId = String(created.data.projectId);
  for (const kitId of ['mistfen-grass-16', 'mistfen-grass-16', 'bog-toad-48-side']) await engine.execute('manage_asset', { projectId, action: 'add', name: kitId, kitId });
  const doc = new PixelStore(root).load(projectId, true);
  validateDocument(doc);
  assert.deepEqual(Object.values(doc.studio!.tilesets!).map(set => set.assetId), doc.assets.slice(1, 3).map(a => a.id));
  assert.deepEqual(doc.assets.slice(1).map(a => doc.studio!.library![a.id].kind), ['tileset', 'tileset', 'character']);
  // Deleting one takes its library entry along; a tileset in use is refused, as in the app.
  await engine.execute('manage_asset', { projectId, action: 'delete', asset: doc.assets[3].id });
  const left = new PixelStore(root).load(projectId, true);
  validateDocument(left);
  assert.deepEqual([left.assets.length, left.studio!.library![doc.assets[3].id]], [3, undefined]);
  await assert.rejects(async () => engine.execute('manage_asset', { projectId, action: 'delete', asset: doc.assets[1].id }), /đang được tileset/);
  await assert.rejects(async () => engine.execute('manage_asset', { projectId, action: 'add', name: 'cũ', kitId: 'hero-48-4dir' }), /Không tìm thấy mẫu/);
});

test('The marsh blacksmith on the shelf is the one the owner approved in T17C', () => {
  const asset = buildStarterDocument('smith-64-side').assets[0], digest = createHash('sha256');
  for (const frame of asset.frames) digest.update(new Uint8Array(composite(asset, frame.id).data.slice().buffer));
  assert.equal(digest.digest('hex'), SMITH_SHA256);
  assert.equal(SMITH_SHA256, '1eb642f646b4bc83ebde5287e3ad9321ee9f9601885182af2e162e56dfc6e597');
  assert.deepEqual(asset.tags.map(t => [t.name, t.loop]), [['Idle', true], ['Run', true], ['Jump', false]]);
});

test('Forest Ranger replaces the knight on the shelf with the approved frames, clip for clip', () => {
  assert.equal(STARTER_KITS.find(kit => !kit.hidden)!.id, 'ranger-96-side');
  assert.equal(STARTER_KITS.find(kit => kit.id === 'mannequin-64-4dir')!.hidden, true);
  const asset = buildStarterDocument('ranger-96-side').assets[0], digest = createHash('sha256');
  for (const frame of asset.frames) digest.update(new Uint8Array(composite(asset, frame.id).data.slice().buffer));
  assert.equal(digest.digest('hex'), RANGER_SHA256);
  assert.equal(RANGER_PALETTE.length, 16);
  const at = (id: string) => asset.frames.findIndex(frame => frame.id === id);
  assert.deepEqual(asset.tags.map(tag => [tag.name, at(tag.to) - at(tag.from) + 1, tag.loop]), [['idle', 16, true], ['run', 8, true], ['jump', 14, false], ['attack', 9, false],
    ['hurt', 4, false], ['death', 11, false], ['crouch', 6, false], ['dash', 10, false], ['slide', 8, false]]);
  assert.equal(asset.frames.slice(16, 24).reduce((ms, frame) => ms + frame.duration, 0), 640);
});

test('Server MIME & Hub API: serves .woff2/.png headers and returns hydrated Hub summaries', async () => {
  const root = temporary();
  const uiDir = temporary();
  writeFileSync(join(uiDir, 'index.html'), '<!doctype html><html></html>');
  mkdirSync(join(uiDir, 'assets'), { recursive: true });
  writeFileSync(join(uiDir, 'assets', 'test.woff2'), Buffer.from('wOF2'));
  writeFileSync(join(uiDir, 'assets', 'test.png'), Buffer.from([137, 80, 78, 71]));

  const app = await serveStudio(root, { port: 0, uiDir });
  try {
    const woffRes = await fetch(app.url + 'assets/test.woff2');
    assert.equal(woffRes.status, 200);
    assert.equal(woffRes.headers.get('content-type'), 'font/woff2');

    const pngRes = await fetch(app.url + 'assets/test.png');
    assert.equal(pngRes.status, 200);
    assert.equal(pngRes.headers.get('content-type'), 'image/png');

    const kitDoc = buildStarterDocument('mannequin-64-4dir', 'Hub Test Hero');
    const saved = app.store.create(kitDoc.name, 64, 64, 0, kitDoc);
    assert.ok(saved.id);

    const hubRes = await fetch(app.url + 'api/pixel/hub');
    assert.equal(hubRes.status, 200);
    const hub = wireParse(await hubRes.text());
    assert.equal(hub.capabilities.studioCore, true);
    assert.equal(hub.capabilities.sseLive, true);
    assert.equal(typeof hub.capabilities.blender.ready, 'boolean');
    assert.equal(hub.projects.length, 1);
    assert.equal(hub.projects[0].name, 'Hub Test Hero');
    assert.equal(hub.projects[0].primaryAsset.w, 64);
    assert.equal(hub.projects[0].primaryAsset.frames.length, 4);
    assert.ok(hub.projects[0].primaryAsset.frames[0].rgba instanceof Uint32Array);
    assert.ok(celFor(saved.assets[0], saved.assets[0].layers[0].id, saved.assets[0].frames[0].id));
  } finally {
    await app.close();
  }
});
