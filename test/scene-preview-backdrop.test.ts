import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { nightScenePreview, renderSceneFrame, sceneFrameIndices, type ScenePreview } from '../src/studio/scene-preview.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import * as worker from '../src/node/studio/production-worker.ts';
import { celFor, duplicateFrame, wireParse } from '../src/studio/pixel/model.ts';
import { mapTileAnimation, renderMapCells } from '../src/studio/tilemap-render.ts';
import { productionRpgFixture, rpgIds, setupRpgProduction } from './fixtures/production-rpg.ts';

const A = 0xaa0000ff, B = 0x00bb00ff, C = 0x0000ccff, D = 0xddddddff, T = 0;
// 4×2 map: top row transparent sky, bottom row ground.
function preview(extra: Partial<ScenePreview> = {}): ScenePreview {
  return {
    width: 4, height: 2, tileSize: 1, terrain: new Uint32Array([T, T, T, T, D, D, D, D]), sprites: [],
    tracks: [
      // Layer image 2×1: A then B.
      { w: 2, h: 1, loop: true, frames: [{ id: 'l', durationMs: 100, rgba: new Uint32Array([A, B]) }] },
      // A 1×1 sprite.
      { w: 1, h: 1, loop: true, frames: [{ id: 's', durationMs: 100, rgba: new Uint32Array([C]) }] },
    ],
    ...extra,
  };
}
const top = (img: { data: Uint32Array }) => [...img.data.slice(0, 4)];

test('T16D1b: a preview without backdrop renders exactly as before, with or without view options', () => {
  const p = preview({ sprites: [{ id: 's', assetId: 'x', name: 's', x: 1, y: 1, pivot: { x: 0, y: 0 }, track: 1 }] });
  const plain = renderSceneFrame(p, [0, 0]);
  assert.deepEqual([...plain.data], [T, T, T, T, D, C, D, D]);
  assert.deepEqual([...renderSceneFrame(p, [0, 0], { cameraX: 3, elapsedMs: 900, night: false, rain: true }).data], [...plain.data]);
});

test('T16D1b: backdrop sits behind terrain, tiles across the map and scrolls with camera and drift', () => {
  const p = preview({ backdrop: [{ track: 0, factor: 0.5, y: 0 }] });
  assert.deepEqual(top(renderSceneFrame(p, [0, 0])), [A, B, A, B]);
  assert.deepEqual([...renderSceneFrame(p, [0, 0]).data.slice(4)], [D, D, D, D], 'opaque terrain covers the layer');
  // Camera 2 with factor 0.5 moves the layer 1 px right on the map.
  assert.deepEqual(top(renderSceneFrame(p, [0, 0], { cameraX: 2 })), [B, A, B, A]);
  // Unity's MeasureView puts a layer round(camera × factor) px left on screen: camera 10, factor 0.45 → 5 px, map shift 5.
  const wide = { ...p, width: 1, height: 1, terrain: new Uint32Array([T]), tracks: [{ w: 7, h: 1, loop: true, frames: [{ id: 'l', durationMs: 1, rgba: new Uint32Array([1, 2, 3, 4, 5, 6, 7].map(v => v * 0x1000000 + 255)) }] }],
    backdrop: [{ track: 0, factor: 0.45, y: 0 }] };
  assert.equal(renderSceneFrame(wide, [0], { cameraX: 10 }).data[0], ((0 - 5) % 7 + 7) % 7 * 0x1000000 + 0x10000ff);
  // Factor 1 moves with the map: the camera does not shift it.
  assert.deepEqual(top(renderSceneFrame(preview({ backdrop: [{ track: 0, factor: 1, y: 0 }] }), [0, 0], { cameraX: 2 })), [A, B, A, B]);
  // Drift 1 px/s for 1 s shifts it like one camera step at factor 0.
  assert.deepEqual(top(renderSceneFrame(preview({ backdrop: [{ track: 0, factor: 1, y: 0, drift: 1 }] }), [0, 0], { elapsedMs: 1000 })), [B, A, B, A]);
});

test('T16D1b: day/night-only and rain layers show only when asked; front layers cover sprites', () => {
  const sprite = { id: 's', assetId: 'x', name: 's', x: 1, y: 0, pivot: { x: 0, y: 0 }, track: 1 };
  const night = preview({ backdrop: [{ track: 0, factor: 1, y: 0, only: 'night' }] });
  assert.deepEqual(top(renderSceneFrame(night, [0, 0])), [T, T, T, T]);
  assert.deepEqual(top(renderSceneFrame(night, [0, 0], { night: true })), [A, B, A, B]);
  const day = preview({ backdrop: [{ track: 0, factor: 1, y: 0, only: 'day' }] });
  assert.deepEqual(top(renderSceneFrame(day, [0, 0], { night: true })), [T, T, T, T]);
  const rain = preview({ backdrop: [{ track: 0, factor: 1, y: 0, weather: 'rain', front: true }], sprites: [sprite] });
  assert.deepEqual(top(renderSceneFrame(rain, [0, 0])), [T, C, T, T]);
  assert.deepEqual(top(renderSceneFrame(rain, [0, 0], { rain: true })), [A, B, A, B], 'front layer over the sprite');
});

test('T16D1b: animated terrain frames follow time; the first frame is the static terrain', () => {
  const second = new Uint32Array([T, T, T, T, A, A, A, A]);
  const p = preview({ terrainFrames: { durationMs: 250, frames: [preview().terrain, second] } });
  assert.deepEqual([...renderSceneFrame(p, [0, 0], { elapsedMs: 0 }).data.slice(4)], [D, D, D, D]);
  assert.deepEqual([...renderSceneFrame(p, [0, 0], { elapsedMs: 260 }).data.slice(4)], [A, A, A, A]);
  assert.deepEqual([...renderSceneFrame(p, [0, 0], { elapsedMs: 510 }).data.slice(4)], [D, D, D, D]);
});

test('T16D1b: the night preview maps every source through one palette and names a missing colour', () => {
  const p = preview({ backdrop: [{ track: 0, factor: 1, y: 0 }], night: [[A, 0x010101ff], [B, 0x020202ff], [C, 0x030303ff], [D, 0x040404ff]] });
  const n = nightScenePreview(p);
  assert.deepEqual([...renderSceneFrame(n, [0, 0], { night: true }).data], [0x010101ff, 0x020202ff, 0x010101ff, 0x020202ff, 0x040404ff, 0x040404ff, 0x040404ff, 0x040404ff]);
  assert.deepEqual([...p.terrain], [T, T, T, T, D, D, D, D], 'day data untouched');
  assert.throws(() => nightScenePreview({ ...p, night: [[A, 1], [C, 3], [D, 4]] }), /Track 1 khung l: màu #00bb00ff/);
  assert.throws(() => nightScenePreview(preview()), /bảng màu đêm/);
});

test('T16D1b: the scene preview sends backdrop tracks, animated terrain frames and the night palette', t => {
  const root = mkdtempSync(join(tmpdir(), 'pxl-t16d1b-')), store = new PixelStore(root);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const base = productionRpgFixture();
  const atlas = base.assets.find(a => a.id === rpgIds.atlas)!;
  const second = duplicateFrame(atlas, atlas.frames[0].id, 'copy');
  // Frame two must differ, or a frozen animation would pass.
  celFor(atlas, atlas.layers[0].id, second)!.data!.fill(0x336699ff);
  base.studio!.tilesets![rpgIds.set].frameDurationMs = 150;
  const expected = [0, 150].map(t => [...renderMapCells(base, rpgIds.map, undefined, undefined, { frameTimeMs: t }).data]);
  assert.notDeepEqual(expected[0], expected[1]);
  let doc = store.load(store.create(base.name, 32, 32, 0, base).id);
  setupRpgProduction(doc);
  const data = doc.studio!.production!, catalog = worker.productionCatalog(doc), scene = data.scenes[0];
  scene.backdrop = [{ assetId: rpgIds.potion, stamp: catalog.assets[rpgIds.potion].stamp, tagId: null, factor: 0.2, y: 4, drift: 2 }];
  data.profiles[0].nightPalette = [[0x112233ff, 0x010203ff]];
  doc = store.save(doc.id, doc.revision, doc);
  const read = () => wireParse(Buffer.from(worker.productionRequest({ mode: 'production', root, projectId: doc.id, revision: doc.revision,
    operation: 'scene', sceneId: scene.id }).data).toString()) as ScenePreview;
  const p = read();
  assert.equal(p.backdrop?.length, 1);
  const { track, ...rest } = p.backdrop![0];
  assert.deepEqual(rest, { factor: 0.2, y: 4, drift: 2 });
  const potion = doc.assets.find(a => a.id === rpgIds.potion)!;
  assert.deepEqual([p.tracks[track].w, p.tracks[track].h], [potion.w, potion.h]);
  assert.equal(p.terrainFrames?.durationMs, 150);
  assert.deepEqual(p.terrainFrames!.frames.map(f => [...f]), expected);
  assert.deepEqual(p.night, [[0x112233ff, 0x010203ff]]);
  // A profile no scene asset uses neither adds colours nor blocks the preview with a conflict.
  doc = store.load(doc.id);
  doc.studio!.production!.profiles.push({ ...structuredClone(doc.studio!.production!.profiles[0]), id: 'other', nightPalette: [[0x112233ff, 0x99]] });
  doc = store.save(doc.id, doc.revision, doc);
  assert.deepEqual(read().night, [[0x112233ff, 0x010203ff]]);
  // Two animated tilesets with different frame durations are refused, not played wrongly.
  const mixed = structuredClone(base), map = mixed.studio!.mapIndex![rpgIds.map];
  mixed.studio!.tilesets!.extra = { ...mixed.studio!.tilesets![rpgIds.set], id: 'extra', frameDurationMs: 90 };
  map.layers.push({ ...map.layers[0], id: 'extra-layer', tilesetId: 'extra' });
  assert.throws(() => mapTileAnimation(mixed, rpgIds.map), /cùng thời lượng/);
  assert.equal(mapTileAnimation(base, rpgIds.map)?.frames, 2);
  // Tiles with their own frameIds animate at the renderer's 200 ms even when the set has no duration.
  const perTile = structuredClone(base), set = perTile.studio!.tilesets![rpgIds.set], frames = perTile.assets.find(x => x.id === rpgIds.atlas)!.frames;
  delete set.frameDurationMs;
  assert.equal(mapTileAnimation(perTile, rpgIds.map), undefined);
  set.tiles[0].frameIds = [frames[1].id];
  assert.deepEqual(mapTileAnimation(perTile, rpgIds.map), { durationMs: 200, frames: 1 }, 'one non-base frame is still sampled');
  // A static override beside 250 ms water takes the water's duration, it does not conflict with it.
  const withWater = structuredClone(perTile), water = withWater.studio!.mapIndex![rpgIds.map];
  withWater.studio!.tilesets!.water = { ...withWater.studio!.tilesets![rpgIds.set], id: 'water', frameDurationMs: 250, tiles: withWater.studio!.tilesets![rpgIds.set].tiles.map(t => ({ ...t, frameIds: undefined })) };
  water.layers.push({ ...water.layers[0], id: 'water-layer', tilesetId: 'water' });
  assert.deepEqual(mapTileAnimation(withWater, rpgIds.map), { durationMs: 250, frames: 2 });
  set.tiles[0].frameIds = [frames[0].id, frames[1].id];
  assert.deepEqual(mapTileAnimation(perTile, rpgIds.map), { durationMs: 200, frames: 2 });
  assert.equal(sceneFrameIndices(p, 0).length, p.tracks.length);
});
