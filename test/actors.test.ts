// T16E1: per-frame points, boxes and actions; actors and accessories in scenes, previews and Unity packages.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { emptyExportLedger } from '../src/node/studio/export-ledger.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import * as worker from '../src/node/studio/production-worker.ts';
import { serveStudio } from '../src/node/studio/server.ts';
import { actionTravel, mirrorX, startAction } from '../src/studio/actor.ts';
import { agentPath } from '../src/studio/agent-contract.ts';
import { removeAssetLibraryAndReferences } from '../src/studio/asset-library.ts';
import { celFor, composite, deleteFrames, duplicateFrame, newAsset, removeTag, resizeAsset, validateAsset, wireParse, type PixelAsset } from '../src/studio/pixel/model.ts';
import * as production from '../src/studio/production.ts';
import { renderSceneFrame, type ScenePreview } from '../src/studio/scene-preview.ts';
import type { AssetMetadata } from '../src/studio/types.ts';
import { decodeTestPng, unzipTestStored } from './fixtures/image-assertions.ts';
import { productionRpgFixture, rpgAgentToken, rpgIds, setupRpgProduction } from './fixtures/production-rpg.ts';

function actor(): PixelAsset {
  const a = newAsset('Người', 20, 10), first = a.frames[0].id, second = duplicateFrame(a, first, 'blank'), third = duplicateFrame(a, second, 'blank');
  a.tags = [{ id: 'rest', name: 'Đứng', from: first, to: first, direction: 'forward', loop: true }, { id: 'hop', name: 'Nhảy', from: second, to: third, direction: 'forward', loop: true }];
  a.metadata = { pivot: { x: .5, y: .9 },
    points: [{ frameId: first, name: 'hand', x: 4, y: 5, front: true }, { frameId: second, name: 'hand', x: 5, y: 5, front: false }, { frameId: second, name: 'footN', x: 6, y: 9, contact: true }],
    boxes: [{ frameId: second, kind: 'hurt', x: 2, y: 2, w: 10, h: 7 }],
    actions: [{ action: 'idle', tagId: 'rest' }, { action: 'move', tagId: 'hop', steps: [{ frameId: second, px: 5 }, { frameId: third, px: 6 }] }] };
  validateAsset(a);
  return a;
}

test('T16E1: points, boxes and actions reject bad shapes, duplicates and dangling references', () => {
  const bad: [string, (m: AssetMetadata, a: PixelAsset) => void][] = [
    ['fractional point', m => { m.points![0].x = 1.5; }], ['point name', m => { m.points![0].name = '1 tay'; }],
    ['same point twice in a frame', m => { m.points!.push({ ...m.points![0] }); }], ['unknown point key', m => { Object.assign(m.points![0], { z: 1 }); }],
    ['missing frame', m => { m.points![0].frameId = 'gone'; }], ['empty list', m => { m.points = []; }],
    ['flat box', m => { m.boxes![0].h = 0; }], ['box kind', m => { (m.boxes![0] as { kind: string }).kind = 'body'; }], ['two hurt boxes', m => { m.boxes!.push({ ...m.boxes![0] }); }],
    ['action name', m => { (m.actions![0] as { action: string }).action = 'fly'; }], ['action twice', m => { m.actions!.push({ action: 'idle', tagId: 'hop' }); }],
    ['missing tag', m => { m.actions![0].tagId = 'gone'; }], ['negative travel', m => { m.actions![0].travelPx = -1; }],
    ['travel and steps', m => { m.actions![1].travelPx = 11; }], ['step of a missing frame', m => { m.actions![1].steps![0].frameId = 'gone'; }],
  ];
  for (const [label, edit] of bad) { const a = actor(); edit(a.metadata, a); assert.throws(() => validateAsset(a), Error, label); }
});

test('T16E1: copying, deleting and reordering frames keeps every point, box and step on its picture', () => {
  const a = actor(), [first, second] = a.frames.map(f => f.id);
  for (const mode of ['copy', 'linked'] as const) {
    const b = structuredClone(a), copy = duplicateFrame(b, second, mode);
    assert.deepEqual(b.metadata.points!.filter(p => p.frameId === copy).map(p => [p.name, p.x]), [['hand', 5], ['footN', 6]]);
    assert.equal(b.metadata.boxes!.filter(p => p.frameId === copy).length, 1);
    assert.deepEqual(actionTravel(b, b.metadata.actions![1]), { travelPx: 16, stepPx: [5, 5, 6] });
  }
  const blank = structuredClone(a); duplicateFrame(blank, second, 'blank');
  assert.deepEqual(blank.metadata, a.metadata);

  const moved = structuredClone(a); moved.frames.reverse(); validateAsset(moved);
  assert.deepEqual(moved.metadata, a.metadata, 'data follows the frame ID');

  deleteFrames(a, [second]);
  assert.deepEqual(a.metadata.points!.map(p => p.frameId), [first]);
  assert.equal(Object.hasOwn(a.metadata, 'boxes'), false, 'an emptied list leaves no key');
  assert.deepEqual(actionTravel(a, a.metadata.actions![1]), { travelPx: 6, stepPx: [6] });
  validateAsset(a);
});

test('T16E1: deleting a tag removes its action, with no prop states present', () => {
  const a = actor();
  removeTag(a, 'hop');
  assert.deepEqual(a.metadata.actions, [{ action: 'idle', tagId: 'rest' }]);
  removeTag(a, 'rest');
  assert.equal(Object.hasOwn(a.metadata, 'actions'), false);
  validateAsset(a);
});

test('T16E1: canvas resize shifts points and boxes; scaling multiplies them and the distance', () => {
  const canvas = actor(); resizeAsset(canvas, 30, 14, 'canvas', .5, 1);
  assert.deepEqual([canvas.metadata.points![0].x, canvas.metadata.points![0].y], [9, 9]);
  assert.deepEqual(canvas.metadata.boxes![0], { ...actor().metadata.boxes![0], frameId: canvas.frames[1].id, x: 7, y: 6 });
  assert.equal(actionTravel(canvas, canvas.metadata.actions![1]).travelPx, 11);

  const big = actor(); resizeAsset(big, 40, 20, 'scale');
  const { x, y, w, h } = big.metadata.boxes![0];
  assert.deepEqual([x, y, w, h], [4, 4, 20, 14]);
  assert.deepEqual(actionTravel(big, big.metadata.actions![1]), { travelPx: 22, stepPx: [10, 12] });
  const small = actor(); resizeAsset(small, 10, 5, 'scale');
  assert.equal(actionTravel(small, small.metadata.actions![1]).travelPx, 6, 'half of 11, rounded once for the whole pass');
  // A point stays on the picture it marked.
  const marked = actor(), ink = 0xff0000ff; celFor(marked, marked.layers[0].id, marked.frames[0].id, true)!.data![5 * 20 + 4] = ink;
  resizeAsset(marked, 50, 30, 'scale');
  const p = marked.metadata.points![0]; assert.equal(composite(marked, marked.frames[0].id).data[p.y * 50 + p.x], ink);
  const slight = actor(); celFor(slight, slight.layers[0].id, slight.frames[0].id, true)!.data![5 * 20 + 4] = ink;
  resizeAsset(slight, 22, 11, 'scale');
  const q = slight.metadata.points![0]; assert.equal(composite(slight, slight.frames[0].id).data[q.y * 22 + q.x], ink, 'also at an uneven factor');
  // Ping-pong plays the middle frame twice: 1 + 1 + 0 + 1 = 3, half of it 1.5.
  const swing = actor(), [a0, a1, a2] = swing.frames.map(f => f.id);
  swing.tags[1] = { ...swing.tags[1], from: a0, to: a2, direction: 'ping-pong' };
  swing.metadata.actions![1].steps = [{ frameId: a0, px: 1 }, { frameId: a1, px: 1 }, { frameId: a2, px: 0 }];
  assert.equal(actionTravel(swing, swing.metadata.actions![1]).travelPx, 3);
  resizeAsset(swing, 10, 5, 'scale');
  assert.equal(actionTravel(swing, swing.metadata.actions![1]).travelPx, 2);
  const scaled = (px: number[], direction: 'forward' | 'ping-pong', from: number, to: number) => {
    const a = actor(); resizeAsset(a, from, 10, 'canvas');
    a.tags[1] = { ...a.tags[1], from: a.frames[0].id, direction }; a.metadata.actions![1].steps = a.frames.map((f, i) => ({ frameId: f.id, px: px[i] }));
    resizeAsset(a, to, 10, 'scale'); return actionTravel(a, a.metadata.actions![1]).travelPx;
  };
  assert.equal(scaled([1, 2, 0], 'ping-pong', 20, 5), 1);
  assert.equal(scaled([0, 1, 0], 'ping-pong', 20, 16), 2, 'only a frame played twice travels: 1.6 becomes 2, not 0');
  const cut = actor(), extra = duplicateFrame(cut, cut.frames[2].id, 'blank');
  cut.tags[1] = { ...cut.tags[1], from: cut.frames[0].id, direction: 'ping-pong' };
  cut.metadata.actions![1].steps = [{ frameId: cut.frames[1].id, px: 1 }, { frameId: extra, px: 1 }];
  resizeAsset(cut, 16, 10, 'scale');
  assert.equal(actionTravel(cut, cut.metadata.actions![1]).travelPx, 2, 'a step outside the tag does not take part in the rounding');
  assert.equal(scaled([2, 17, 6], 'forward', 10, 3), 8, '25 × 0.3 = 7.5, with no floating-point drift');
  for (const a of [canvas, big, small, marked]) validateAsset(a);
});

test('T16E1: mirroring keeps the pivot column and flips a box over its whole width', () => {
  assert.equal(mirrorX(32, 32), 32);
  assert.equal(mirrorX(32, 24), 40);
  const box = { x: 10, w: 7 }, left = mirrorX(32, box.x, box.w);
  assert.deepEqual([left, left + box.w - 1], [mirrorX(32, 16), mirrorX(32, 10)]);
  assert.equal(mirrorX(32, left, box.w), box.x);
});

// ---- scenes

const inks = (a: PixelAsset) => a.frames.flatMap(f => [...composite(a, f.id).data]).filter(p => p & 255);
/** The shared RPG scene plus a role: the same hero is the player's spawn, an NPC holding the shield, and a creature. */
function actorFixture(t: TestContext, edit?: (hero: PixelAsset) => void) {
  const root = mkdtempSync(join(tmpdir(), 'pxl-actors-')), store = new PixelStore(root);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const raw = productionRpgFixture(), hero = raw.assets.find(a => a.id === rpgIds.hero)!, [first, second] = hero.frames.map(f => f.id);
  hero.metadata = { ...hero.metadata, points: [{ frameId: first, name: 'hand', x: 4, y: 18, front: true }, { frameId: second, name: 'hand', x: 4, y: 19, front: false }],
    boxes: [{ frameId: second, kind: 'hurt', x: 4, y: 2, w: 16, h: 28 }],
    actions: [{ action: 'idle', tagId: rpgIds.idle }, { action: 'walk', tagId: 'walk', travelPx: 12 }] };
  hero.tags.push({ id: 'walk', name: 'walk', from: first, to: second, direction: 'forward', loop: true });
  raw.assets.find(a => a.id === rpgIds.sword)!.metadata.pivot = { x: .5, y: 0 };
  edit?.(hero);
  let doc = store.load(store.create(raw.name, 32, 32, 0, raw).id);
  setupRpgProduction(doc);
  const data = doc.studio!.production!, scene = data.scenes[0], catalog = worker.productionCatalog(doc);
  const held = { assetId: rpgIds.sword, stamp: catalog.assets[rpgIds.sword].stamp, tagId: null, point: 'hand' };
  scene.placements = [...scene.placements.filter(p => p.assetId === rpgIds.hero),
    { id: 'npc', assetId: rpgIds.hero, stamp: catalog.assets[rpgIds.hero].stamp, tagId: null, x: 60, y: 80, role: 'npc', range: 24, accessories: [held] },
    { id: 'beast', assetId: rpgIds.hero, stamp: catalog.assets[rpgIds.hero].stamp, tagId: 'walk', x: 150, y: 80, role: 'creature' }];
  const save = () => (doc = store.load(store.save(doc.id, doc.revision, doc).id, true));
  save();
  const request = (operation: 'unity-package' | 'package', draft = false) => worker.productionRequest({ mode: 'production', operation, root, projectId: doc.id, revision: doc.revision,
    collectionId: 'release-pack', sceneId: 'village', draft });
  const unity = (draft = false) => { const files = unzipTestStored(Buffer.from(request('unity-package', draft).data)); return { files, manifest: JSON.parse(files['unity-package.json'].toString('utf8')) }; };
  return { root, store, save, request, unity, get doc() { return doc; }, get data() { return doc.studio!.production!; }, get scene() { return doc.studio!.production!.scenes[0]; } };
}
type Fixture = ReturnType<typeof actorFixture>;
const setNight = (f: Fixture, colours: Iterable<number>) => { f.data.profiles[0].nightPalette = [...new Set(colours)].map(c => [c, ((c >>> 9 << 8) | 255) >>> 0]); f.save(); };

test('T16E1: role, range and accessories are kept exactly, and refused when they make no sense', t => {
  const f = actorFixture(t);
  assert.deepEqual(production.validateProduction(structuredClone(f.data), f.doc), f.data);
  const plain = f.scene.placements[0];
  for (const key of ['role', 'range', 'accessories']) assert.equal(Object.hasOwn(plain, key), false);
  const bad: [string, (p: production.ScenePlacement) => void][] = [
    ['role', p => { (p as { role: string }).role = 'boss'; }], ['range', p => { p.range = -1; }], ['range without role', p => { delete p.role; }],
    ['no accessories', p => { p.accessories = []; }], ['too many', p => { p.accessories = Array(production.productionLimits.accessories + 1).fill(p.accessories![0]); }],
    ['missing asset', p => { p.accessories![0].assetId = 'nope'; }], ['point', p => { p.accessories![0].point = ''; }], ['extra key', p => { Object.assign(p.accessories![0], { x: 1 }); }],
  ];
  for (const [label, edit] of bad) { const copy = structuredClone(f.data); edit(copy.scenes[0].placements[1]); assert.throws(() => production.validateProduction(copy, f.doc), Error, label); }
});

test('T16E1: an accessory is a dependency of its scene everywhere a placement is', t => {
  const f = actorFixture(t), catalog = worker.productionCatalog(f.doc);
  assert.equal(catalog.assets[rpgIds.sword].used, true);
  assert.ok(production.assetDependencies(f.doc, rpgIds.sword).usedBy.some(u => u.kind === 'scene'));
  f.data.profiles[0].direction.references = [];                  // the shield is a style reference too, which blocks deletion by itself
  assert.throws(() => removeAssetLibraryAndReferences(f.doc, [rpgIds.sword]), /đang được cảnh/);
  const bare = structuredClone(f.doc); delete bare.studio!.production!.scenes[0].placements[1].accessories;
  assert.doesNotThrow(() => removeAssetLibraryAndReferences(bare, [rpgIds.sword]));
  assert.deepEqual(production.sceneSourceIssues(f.scene, catalog), []);
  f.scene.placements[1].accessories![0].stamp = { version: 9, sha256: 'c'.repeat(64) };
  assert.deepEqual(production.sceneSourceIssues(f.scene, catalog).map(i => i.kind === 'asset' && [i.placementId, i.assetId]), [['accessory:0:npc', rpgIds.sword]]);
  assert.throws(() => worker.productionPackagePlan(f.doc, 'release-pack', 'village', { kind: 'unity' }), /chưa duyệt hoặc đã đổi/);
  assert.doesNotThrow(() => worker.productionPackagePlan(f.doc, 'release-pack', 'village', { kind: 'unity', draft: true }));
});

test('T16E1: every actor setting makes an earlier package stale', t => {
  const f = actorFixture(t), inputs = () => worker.buildExportInputs(f.doc, 'release-pack', 'village', 'unity', emptyExportLedger());
  const scene = (): string => inputs().find(i => i.key === 'scene:village')!.sha256, hero = (): string => inputs().find(i => i.key === `asset:${rpgIds.hero}`)!.sha256;
  const before = scene(), npc = f.scene.placements[1];
  for (const edit of [() => { npc.role = 'creature'; }, () => { npc.role = 'npc'; npc.range = 25; }, () => { npc.range = 24; npc.accessories![0].point = 'footN'; }]) { edit(); assert.notEqual(scene(), before); }
  npc.accessories![0].point = 'hand'; assert.equal(scene(), before);
  const start = hero(), m = f.doc.assets.find(a => a.id === rpgIds.hero)!.metadata;
  for (const edit of [() => { m.points![0].x++; }, () => { m.points![0].x--; m.boxes![0].w++; }, () => { m.boxes![0].w--; m.actions![1].travelPx = 13; }]) { edit(); assert.notEqual(hero(), start); }
});

test('T16E1: a Unity package carries actors, points, boxes and actions; a character without a role stays the spawn', t => {
  const f = actorFixture(t), { manifest, files } = f.unity(), [hero] = manifest.characters;
  assert.deepEqual(manifest.spawnPx, { x: 92, y: 95 });
  assert.deepEqual(manifest.skippedPlacements, []);
  const [npc, beast] = manifest.instances;
  assert.deepEqual([npc.kind, npc.role, npc.action, npc.range, npc.x, npc.y], ['actor', 'npc', 'idle', 24, 60, 80]);
  assert.deepEqual(npc.accessories, [{ refId: manifest.props.find((x: { name: string }) => x.name === 'Khiên làng').id, point: 'hand' }]);
  assert.deepEqual([beast.role, beast.action, beast.range, beast.accessories], ['creature', 'walk', 0, undefined]);
  const names = hero.frames.map((x: { name: string }) => x.name);
  assert.deepEqual(hero.points, [{ frame: names[0], name: 'hand', x: 4, y: 18, front: true }, { frame: names[1], name: 'hand', x: 4, y: 19, front: false }]);
  assert.deepEqual(hero.boxes, [{ frame: names[1], kind: 'hurt', x: 4, y: 2, w: 16, h: 28 }]);
  assert.deepEqual(hero.actions, [{ action: 'idle', clip: 'idle', travelPx: 0 }, { action: 'walk', clip: 'walk', travelPx: 12 }]);
  assert.equal(Object.keys(files).some(path => path.includes('_night')), false);
});

test('T16E1: only characters placed as actors get a night sheet; a missing colour names asset, frame and colour', t => {
  const f = actorFixture(t), all = f.doc.assets.flatMap(inks), odd = inks(f.doc.assets.find(a => a.id === rpgIds.hero)!)[0];
  setNight(f, all);
  const { manifest, files } = f.unity(), [hero] = manifest.characters, night = files[hero.sheet.replace('.png', '_night.png')];
  assert.equal(hero.night, true);
  const day = decodeTestPng(files[hero.sheet]), dark = decodeTestPng(night), palette = new Map(f.data.profiles[0].nightPalette);
  assert.deepEqual([...dark.data], [...day.data].map(p => p & 255 ? palette.get(p) : p));

  f.scene.placements = f.scene.placements.filter(p => !p.role); f.save();
  const spawnOnly = f.unity();
  assert.equal(spawnOnly.manifest.characters[0].night, undefined);
  assert.equal(Object.keys(spawnOnly.files).some(path => path.startsWith('characters/') && path.includes('_night')), false);

  const g = actorFixture(t); setNight(g, all.filter(c => c !== odd));
  assert.throws(() => g.unity(), (e: Error) => /“Lữ khách” khung 1/.test(e.message) && e.message.includes(odd.toString(16).padStart(8, '0')));
});

test('T16E1: an actor that cannot work in Unity stops the export with its name', t => {
  for (const [label, edit, message] of [
    ['no actions', (f: Fixture) => { delete f.doc.assets.find(a => a.id === rpgIds.hero)!.metadata.actions; }, /Lữ khách.*chưa gắn hành động/],
    ['no such point', (f: Fixture) => { f.scene.placements[1].accessories![0].point = 'mouth'; }, /không có điểm “mouth”/],
    ['accessory without pivot', (f: Fixture) => { delete f.doc.assets.find(a => a.id === rpgIds.sword)!.metadata.pivot; }, /cần pivot/],
    ['a UI element as accessory', (f: Fixture) => { f.data.assets.find(a => a.assetId === rpgIds.sword)!.kind = 'ui'; }, /cần là đạo cụ/],
    ['a prop with a role', (f: Fixture) => { f.scene.placements[1].assetId = rpgIds.potion; }, /cần là nhân vật/],
  ] as const) { const f = actorFixture(t); edit(f); f.save(); assert.throws(() => f.unity(true), message, label); }
});

test('T16E1: a new version with new tag IDs and names keeps the clip name of each action', () => {
  const a = actor(), tagged = { ...a, tags: a.tags.map((tag, i) => ({ ...tag, name: ['stand', 'hop'][i] })) };
  const names = production.resolveExportNames(tagged), clips = production.exportClipClaims(tagged, names.clips);
  assert.deepEqual(clips, { clips: { rest: 'stand', hop: 'hop' }, actions: { idle: 'stand', move: 'hop' } });
  const next = structuredClone(tagged);
  next.id = 'v2'; next.tags[0].id = 'rest2'; next.tags[0].name = 'Đứng yên'; next.tags[1].id = 'hop2'; next.tags[1].name = 'leap';
  next.metadata.actions!.forEach((row, i) => { row.tagId = next.tags[i].id; });
  validateAsset(next);
  const claim = { exportId: 'toad', owners: [a.id], ...clips };
  assert.deepEqual([...production.resolveExportNames(next, claim).clips], [['rest2', 'stand'], ['hop2', 'hop']]);
  assert.deepEqual(production.exportClipClaims(productionRpgFixture().assets[0], new Map([['x', 'y']])), { clips: { x: 'y' } }, 'no actions, no extra key');
});

// ---- preview

test('T16E1: the scene preview hangs an accessory on the point of the shown frame, behind or in front', () => {
  const B = 0x0000ffff, L = 0xffff00ff, T = 0;
  const p: ScenePreview = { width: 5, height: 1, tileSize: 1, terrain: new Uint32Array(5),
    sprites: [{ id: 'npc', assetId: 'a', name: 'a', x: 2, y: 0, pivot: { x: 1, y: 0 }, track: 0, accessories: [{ track: 1, pivot: { x: 1, y: 0 },
      at: [{ x: 1, y: 0, front: true }, { x: 3, y: 0, front: false }, null] }] }],
    tracks: [{ w: 3, h: 1, loop: true, frames: ['a', 'b', 'c'].map(id => ({ id, durationMs: 10, rgba: new Uint32Array([T, B, B]) })) },
      { w: 2, h: 1, loop: true, frames: [{ id: 'l', durationMs: 10, rgba: new Uint32Array([L, L]) }] }] };
  assert.deepEqual([...renderSceneFrame(p, [0, 0]).data], [T, L, L, B, T]);
  assert.deepEqual([...renderSceneFrame(p, [1, 0]).data], [T, T, B, B, L], 'behind: the body covers one pixel, the other shows');
  assert.deepEqual([...renderSceneFrame(p, [2, 0]).data], [T, T, B, B, T], 'no point, no accessory');
});

test('T16E1: the stored scene previews with accessories, and the Studio budget counts their frames', async t => {
  const f = actorFixture(t), app = await serveStudio(f.root, { port: 0, agentWriteToken: rpgAgentToken });
  t.after(() => app.close());
  const preview = wireParse(Buffer.from(worker.productionRequest({ mode: 'production', operation: 'scene', root: f.root, projectId: f.doc.id, revision: f.doc.revision, sceneId: 'village' } as never).data).toString('utf8')) as ScenePreview;
  const npc = preview.sprites.find(s => s.id === 'npc')!;
  assert.deepEqual(npc.accessories![0].at, [{ x: 4, y: 18, front: true }, { x: 4, y: 19, front: false }], 'no tag: the resting action plays');
  assert.equal(preview.tracks[npc.track].frames.length, 2);
  const call = async (operation: string, input: object, revision?: number) => {
    const origin = new URL(app.url).origin, r = await fetch(origin + agentPath, { method: 'POST', headers: { connection: 'close', origin, 'content-type': 'application/json', authorization: `Bearer ${rpgAgentToken}` },
      body: JSON.stringify({ version: 1, operation, projectId: f.doc.id, input, ...(revision !== undefined && { expectedRevision: revision }) }) });
    return await r.json();
  };
  const listed = (await call('scenes.list', {})).data.scenes[0], pixels = preview.tracks.reduce((sum, track) => sum + track.w * track.h * track.frames.length, preview.width * preview.height);
  assert.equal(listed.pixelFrames, pixels);

  // scene.place keeps what it is not given, replaces what it is, and removes on null.
  const place = { sceneId: 'village', placementId: 'npc', assetId: rpgIds.hero, tagId: 'walk', x: 70, y: 81 };
  const saved = () => f.store.load(f.doc.id).studio!.production!.scenes[0].placements.find(p => p.id === 'npc')!;
  const before = saved();
  let { revision, error } = await call('scene.place', place, f.doc.revision); assert.equal(error, undefined);
  assert.deepEqual(saved(), { ...before, x: 70, y: 81, tagId: 'walk' });
  ({ revision } = await call('scene.place', { ...place, range: 40, accessories: [{ assetId: rpgIds.potion, tagId: null, point: 'hand' }] }, revision));
  assert.deepEqual([saved().range, saved().accessories!.map(a => a.assetId)], [40, [rpgIds.potion]]);
  assert.equal((await call('scene.place', { ...place, accessories: [{ assetId: rpgIds.potion, tagId: null, point: 'mouth' }] }, revision)).error.code, 'NOT_FOUND');
  assert.equal((await call('scene.place', { ...place, accessories: [{ assetId: rpgIds.potion, tagId: null, point: { toString: null } }] }, revision)).error.code, 'INVALID_REQUEST');
  assert.equal((await call('scene.place', { ...place, role: 'boss' }, revision)).error.code, 'INVALID_REQUEST');
  assert.equal((await call('scene.place', { ...place, role: null }, revision)).error.code, 'INVALID_REQUEST', 'range needs a role');
  await call('scene.place', { ...place, role: null, range: null, accessories: null }, revision);
  assert.deepEqual(Object.keys(saved()).sort(), ['assetId', 'id', 'stamp', 'tagId', 'x', 'y']);
});

test('T16E1: startAction takes the placed tag, then the resting action of the role', () => {
  const a = actor();
  assert.equal(startAction(a, 'npc', 'hop'), 'move');
  assert.equal(startAction(a, 'npc', null), 'idle');
  assert.equal(startAction(a, 'creature', null), 'move');
});
