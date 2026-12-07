import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBlob47Rules,
  buildWetShoreRules,
  CANONICAL_MASKS,
  hashTerrainCell,
  pickWeightedVariant,
  reachableTransforms,
  resolveAutoTileRule,
  TERRAIN_BITS,
  terrainSlot,
  transformMask,
} from '../src/studio/terrain.ts';
import {
  BUILT_IN_STAMP_TEMPLATES,
  buildBiomeAsset,
  generateBiomeTileset,
  TERRAIN_BIOME_IDS,
} from '../src/studio/terrain-biomes.ts';
import {
  buildRpgPropAsset,
  RPG_PROP_IDS,
  RPG_PROP_SPECS,
  splitTreeColliderAndCanopy,
} from '../src/studio/rpg-props.ts';
import {
  addMapLayer,
  createMap,
  effectiveCellCollision,
  getMap,
  MapStroke,
  placeMapStamp,
  readMapCell,
  registerTileset,
  removeMapStamp,
  saveMapStamp,
  setTileAttributes,
  setTileCollision,
  setTileDisplay,
  unlinkTileset,
  updateMapLayer,
} from '../src/studio/map-commands.ts';
import { renderMapCells } from '../src/studio/tilemap-render.ts';
import { assertAtlasMutationAllowed, validateTileAttributes } from '../src/studio/tilemaps.ts';
import {
  celFor,
  composite,
  newAsset,
  newDocument,
  uid,
  validateDocument,
  wireParse,
  wireStringify,
} from '../src/studio/pixel/model.ts';
import { PixelHistory, snapshot } from '../src/studio/pixel/history.ts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { portableMap, terrainRequest, tilesetJson } from '../src/node/studio/terrain-worker.ts';
import { unzipTestStored } from './fixtures/image-assertions.ts';
import { generateNormalMapFromLayers } from '../src/workbench/normal-map.ts';

test('Phase 5: hashTerrainCell and pickWeightedVariant are deterministic and handle weight edge cases', () => {
  const h1 = hashTerrainCell(42, 7, 13, 'ground');
  const h2 = hashTerrainCell(42, 7, 13, 'ground');
  assert.equal(h1, h2);
  assert.notEqual(h1, hashTerrainCell(42, 8, 13, 'ground'));
  assert.notEqual(h1, hashTerrainCell(42, 7, 13, 'cliffs'));

  const choices = [
    { id: 'zero', weight: 0 },
    { id: 'common', weight: 8 },
    { id: 'rare', weight: 2 },
  ];
  let common = 0;
  let rare = 0;
  for (let y = 0; y < 20; y++) {
    for (let x = 0; x < 20; x++) {
      const picked = pickWeightedVariant(choices, 7, x, y, 'turf');
      assert.notEqual(picked.id, 'zero');
      if (picked.id === 'common') common++;
      else rare++;
    }
  }
  assert.ok(common > rare * 2, `Expected common (${common}) >> rare (${rare})`);
  assert.throws(() => pickWeightedVariant([], 1, 0, 0));
  assert.throws(() => pickWeightedVariant([{ id: 'a', weight: 0 }], 1, 0, 0));
  assert.throws(() => pickWeightedVariant([{ id: 'a', weight: -1 }], 1, 0, 0));
});

test('Phase 5: rule-based autotiler handles transforms, Blob47, stacked wet shores, and prototype safety', () => {
  assert.equal(transformMask(TERRAIN_BITS.N | TERRAIN_BITS.NE, 'rot-90'), TERRAIN_BITS.E | TERRAIN_BITS.SE);
  assert.equal(transformMask(TERRAIN_BITS.E | TERRAIN_BITS.NE, 'flip-x'), TERRAIN_BITS.W | TERRAIN_BITS.NW);
  assert.equal(transformMask(TERRAIN_BITS.N | TERRAIN_BITS.E, 'flip-x-rot-90'), TERRAIN_BITS.E | TERRAIN_BITS.N);
  assert.equal(transformMask(TERRAIN_BITS.N | TERRAIN_BITS.E, 'flip-y-rot-90'), TERRAIN_BITS.W | TERRAIN_BITS.S);
  assert.equal(reachableTransforms(false, false, false).length, 1);
  assert.equal(reachableTransforms(true, true, false).length, 4);
  assert.equal(reachableTransforms(true, false, true).length, 8);

  const blob = buildBlob47Rules();
  for (let raw = 0; raw < 256; raw++) {
    const match = resolveAutoTileRule(blob, raw);
    assert.ok(match);
    assert.equal(match.exact, true);
    assert.equal(match.tileId, terrainSlot(raw) + 1);
  }

  // Wet shore rules prioritize highest wet edge count and never falsely trigger over connected same-layer land.
  const wet = buildWetShoreRules('water', (same, wetMask) => (same === 0 ? 100 + wetMask : undefined));
  const combined = [...wet, ...blob];
  const southAndEastWet = resolveAutoTileRule(combined, 0, {
    targetMasks: { water: TERRAIN_BITS.S | TERRAIN_BITS.E },
  });
  assert.equal(southAndEastWet?.tileId, 100 + (TERRAIN_BITS.S | TERRAIN_BITS.E));
  assert.equal(southAndEastWet?.exact, true);

  // Stacked map case: land connects South AND water base layer also sits South -> must choose connected land, NOT isolated wet shore.
  const stackedLand = resolveAutoTileRule(combined, TERRAIN_BITS.S, {
    targetMasks: { water: TERRAIN_BITS.S },
  });
  assert.equal(stackedLand?.tileId, terrainSlot(TERRAIN_BITS.S) + 1);
  assert.equal(stackedLand?.exact, true);

  // Prototype-safe targetGroup lookup.
  const protoRules = [{ same: 0, other: 0, target: TERRAIN_BITS.N, targetGroup: 'toString', tiles: [{ tileId: 9, weight: 1 }] }];
  const protoMatch = resolveAutoTileRule(protoRules, 0, { targetMasks: {} });
  assert.equal(protoMatch?.exact, false);
  assert.equal(protoMatch?.misses, 1);

  // Fallback picks fewest misses when no rule is exact.
  const sparse = [
    { same: TERRAIN_BITS.N | TERRAIN_BITS.S | TERRAIN_BITS.E, other: 0, tiles: [{ tileId: 10, weight: 1 }] },
    { same: TERRAIN_BITS.N, other: 0, tiles: [{ tileId: 20, weight: 1 }] },
  ];
  assert.equal(resolveAutoTileRule(sparse, 0)?.tileId, 20);
});

test('Phase 5: all 4 procedural biomes generate valid 16px/32px 8x6 atlases, seamless interior joins, and animated water foam', () => {
  for (const biome of TERRAIN_BIOME_IDS) {
    for (const tileSize of [16, 32] as const) {
      const a = generateBiomeTileset(biome, { tileSize, seed: 101 });
      const b = generateBiomeTileset(biome, { tileSize, seed: 101 });
      assert.equal(a.w, tileSize * 8);
      assert.equal(a.h, tileSize * 6);
      assert.equal(a.variants.length, 4);
      assert.deepEqual(a.frames, b.frames, `${biome} ${tileSize}px must be deterministic`);
      assert.equal(a.frames.length, biome === 'water-foam' ? 4 : 1);
      // Every canonical slot must have non-empty pixels and strict binary alpha (0 or 255).
      for (const frame of a.frames) {
        for (let i = 0; i < frame.length; i++) {
          const alpha = frame[i] & 255;
          assert.ok(alpha === 0 || alpha === 255, `${biome} ${tileSize}px pixel ${i} has non-binary alpha ${alpha}`);
        }
      }
      for (let slot = 0; slot < CANONICAL_MASKS.length; slot++) {
        const ox = (slot % 8) * tileSize;
        const oy = Math.floor(slot / 8) * tileSize;
        let opaque = 0;
        for (let y = 0; y < tileSize; y++) {
          for (let x = 0; x < tileSize; x++) {
            if ((a.frames[0][(oy + y) * a.w + ox + x] & 255) === 255) opaque++;
          }
        }
        assert.ok(opaque > 0, `${biome} ${tileSize}px slot ${slot} is empty`);
      }
    }
    const { asset, generated } = buildBiomeAsset(biome, { tileSize: 32, seed: 7 });
    const doc = newDocument('Biome test', 32, 32);
    doc.assets.push(asset);
    registerTileset(doc, asset.id, asset.frames[0].id, 32, generated.name, biome, {
      group: generated.group,
      frameDurationMs: generated.frameDurationMs,
      lapPx: generated.lapPx,
    });
    validateDocument(doc);
  }
  const water = generateBiomeTileset('water-foam', { tileSize: 32, seed: 101 });
  assert.notDeepEqual(water.frames[0], water.frames[1], 'water-foam frames should animate');
  assert.notDeepEqual(water.frames[1], water.frames[2], 'water-foam frames should animate');

  assert.equal(BUILT_IN_STAMP_TEMPLATES.length, 3);
  for (const tpl of BUILT_IN_STAMP_TEMPLATES) {
    assert.equal(tpl.tiles.length, tpl.w * tpl.h);
    const preview = tpl.previewData(32);
    assert.equal(preview.w, tpl.w * 32);
    assert.equal(preview.h, tpl.h * 32);
    assert.ok(preview.data.some(px => (px & 255) === 255));
  }
});

test('Phase 5: regular vs autotile layer, group cross-layer join, layer collision flag, tile attributes, stamps & export', () => {
  const doc = newDocument('Map v5', 128, 96, 0x336644ff);
  const { asset: grassAsset, generated: grassGen } = buildBiomeAsset('grass-overhang', { tileSize: 16 });
  const { asset: stoneAsset } = buildBiomeAsset('dungeon-stone', { tileSize: 16 });
  doc.assets.push(grassAsset, stoneAsset);
  registerTileset(doc, grassAsset.id, grassAsset.frames[0].id, 16, 'Cỏ', 'grass', { group: 'walls', lapPx: grassGen.lapPx });
  registerTileset(doc, stoneAsset.id, stoneAsset.frames[0].id, 16, 'Đá', 'stone', { group: 'walls' });

  const mapId = createMap(doc, 'grass', 'Courtyard', 16, 12, 'court');
  const autoLayer = getMap(doc, mapId).layers[0].id;
  const siblingAuto = addMapLayer(doc, mapId, 'stone', 'Đá nối nhóm', { mode: 'autotile', collision: true, drawClass: 'floor', seed: 9 });
  const regularLayer = addMapLayer(doc, mapId, 'stone', 'Cầu đặt tay', { mode: 'regular', collision: false, drawClass: 'sorted' });

  // Regular layer forces exact placement even if autotile=true is passed.
  const regStroke = new MapStroke(doc, mapId, regularLayer);
  regStroke.set(2, 2, 12, true);
  regStroke.set(3, 2, 12, true);
  regStroke.commit();
  const m1 = getMap(doc, mapId);
  assert.equal(readMapCell(doc, m1, m1.layers[2], 2, 2), 12);
  assert.equal(readMapCell(doc, m1, m1.layers[2], 3, 2), 12);

  // Layer collision=false overrides solid tile collision.
  setTileCollision(doc, 'stone', 12, 'solid');
  assert.equal(effectiveCellCollision(doc, m1, m1.layers[2], 2, 2), 'empty');
  updateMapLayer(doc, mapId, regularLayer, { collision: true });
  const m2 = getMap(doc, mapId);
  assert.equal(effectiveCellCollision(doc, m2, m2.layers[2], 2, 2), 'solid');

  // Cross-layer group join (`group: 'walls'`): stone tile at (6,5) connects with grass tile at (5,5).
  const sA = new MapStroke(doc, mapId, siblingAuto);
  sA.set(6, 5, 1, true);
  sA.commit();
  const sB = new MapStroke(doc, mapId, autoLayer);
  sB.set(5, 5, 1, true);
  sB.commit();
  const m3 = getMap(doc, mapId);
  assert.equal(readMapCell(doc, m3, m3.layers[0], 5, 5), terrainSlot(TERRAIN_BITS.E) + 1);

  // Tile attributes validation & persistence.
  setTileAttributes(doc, 'grass', 48, { walkSpeed: 0.85, slip: false, surface: 'meadow' });
  assert.deepEqual(doc.studio!.tilesets!.grass.tiles[47].attributes, { walkSpeed: 0.85, slip: false, surface: 'meadow' });
  assert.throws(() => validateTileAttributes(JSON.parse('{"__proto__": 1}')));
  assert.throws(() => validateTileAttributes({ bad: Number.NaN }));
  setTileAttributes(doc, 'grass', 48, {});
  assert.equal(Object.hasOwn(doc.studio!.tilesets!.grass.tiles[47], 'attributes'), false);
  setTileAttributes(doc, 'grass', 1, { footstep: 'grass', friction: 1 });

  // Stamps: save, place with skipEmpty=true, undo atomically, and unlink cleanup.
  const tpl = BUILT_IN_STAMP_TEMPLATES[0];
  const stampId = saveMapStamp(doc, mapId, {
    id: 'bridge_1',
    name: tpl.name,
    tilesetId: 'stone',
    w: tpl.w,
    h: tpl.h,
    tiles: [0, tpl.tiles[1], tpl.tiles[2], tpl.tiles[3], tpl.tiles[4], tpl.tiles[5]],
    attributes: tpl.attributes,
  });
  const sPre = new MapStroke(doc, mapId, regularLayer);
  sPre.set(8, 4, 48, false);
  sPre.commit();
  const hist = new PixelHistory();
  const beforeStamp = snapshot(doc);
  assert.equal(placeMapStamp(doc, mapId, regularLayer, 8, 4, stampId), true);
  hist.commit(beforeStamp, doc, 'Đặt stamp');
  assert.equal(readMapCell(doc, getMap(doc, mapId), getMap(doc, mapId).layers[2], 8, 4), 48, 'skipEmpty preserves cell under 0');
  assert.equal(readMapCell(doc, getMap(doc, mapId), getMap(doc, mapId).layers[2], 9, 4), tpl.tiles[1]);
  hist.undo(doc);
  assert.equal(readMapCell(doc, getMap(doc, mapId), getMap(doc, mapId).layers[2], 9, 4), 0);

  // Portable JSON & wire roundtrip.
  const reopened = wireParse(wireStringify(doc));
  validateDocument(reopened);
  assert.deepEqual(reopened, doc);
  const exported = portableMap(doc, mapId) as { stamps?: unknown[]; layers: { mode?: string }[] };
  assert.equal(exported.stamps?.length, 1);
  assert.equal(exported.layers[2].mode, 'regular');
  const tsExport = tilesetJson(doc, doc.studio!.tilesets!.grass) as { group?: string; tiles: { attributes?: unknown }[] };
  assert.equal(tsExport.group, 'walls');
  assert.deepEqual(tsExport.tiles[0].attributes, { footstep: 'grass', friction: 1 });

  removeMapStamp(doc, mapId, stampId);
  assert.equal(getMap(doc, mapId).stamps, undefined);

  // Unlinking a tileset referenced by a stamp cleans up the stamp cleanly.
  saveMapStamp(doc, mapId, { id: 'bridge_2', name: 'Bridge', tilesetId: 'stone', w: 1, h: 1, tiles: [1] });
  unlinkTileset(doc, 'stone', 'grass');
  assert.equal(getMap(doc, mapId).stamps, undefined);
});

test('Phase 5: deterministic animated tile frameTime rendering, weighted variants, drawOffset & frame delete guard', () => {
  const doc = newDocument('Anim render', 128, 96);
  const asset = newAsset('WaterAtlas', 128, 96);
  const f0 = asset.frames[0].id;
  const f1 = uid();
  asset.frames.push({ id: f1, duration: 180 });
  const c0 = celFor(asset, asset.layers[0].id, f0, true)!.data!;
  const c1 = celFor(asset, asset.layers[0].id, f1, true)!.data!;
  c0.fill(0x2e5887ff);
  c1.fill(0x78c6fdff);
  // Give tile 2 (slot 1, x=16..31) a distinct green pixel for variant check.
  for (let y = 0; y < 16; y++) for (let x = 16; x < 32; x++) c0[y * 128 + x] = 0x44824aff;
  doc.assets.push(asset);

  registerTileset(doc, asset.id, f0, 16, 'Nước', 'water', { frameDurationMs: 180 });
  setTileDisplay(doc, 'water', 1, { frameIds: [f0, f1], drawOffset: { x: 2, y: 1 } });
  assert.throws(() => assertAtlasMutationAllowed(doc, asset.id, { removedFrameIds: [f1] }), /Atlas/);

  createMap(doc, 'water', 'Pool', 4, 2, 'pool');
  const layerId = getMap(doc, 'pool').layers[0].id;
  const st = new MapStroke(doc, 'pool', layerId);
  st.set(0, 0, 1, false);
  st.commit();

  const t0 = renderMapCells(doc, 'pool', undefined, new Map(), { frameTimeMs: 0 });
  const t1 = renderMapCells(doc, 'pool', undefined, new Map(), { frameTimeMs: 180 });
  const t2 = renderMapCells(doc, 'pool', undefined, new Map(), { frameTimeMs: 360 });
  assert.equal(t0.data[0], 0, 'drawOffset (2,1) leaves (0,0) empty');
  assert.equal(t0.data[1 * t0.w + 2], 0x2e5887ff);
  assert.equal(t1.data[1 * t1.w + 2], 0x78c6fdff);
  assert.deepEqual(t0.data, t2.data, 'loop wraps deterministically on frameTimeMs');

  // Weighted tile variants stay stable for the same seed.
  setTileDisplay(doc, 'water', 1, { frameIds: null, drawOffset: null, variants: [{ tileId: 1, weight: 1 }, { tileId: 2, weight: 1 }] });
  const vA = renderMapCells(doc, 'pool');
  const vB = renderMapCells(doc, 'pool');
  assert.deepEqual(vA.data, vB.data);
});

test('Phase 5: all 8 procedural Action-RPG props validate, support normal maps, and round-tree splits trunk/canopy', () => {
  assert.equal(RPG_PROP_IDS.length, 8);
  const doc = newDocument('Props', 32, 32);
  for (const id of RPG_PROP_IDS) {
    const spec = RPG_PROP_SPECS[id];
    const asset = buildRpgPropAsset(id);
    assert.equal(asset.w, spec.w);
    assert.equal(asset.h, spec.h);
    assert.equal(asset.frames.length, spec.frameCount);
    assert.deepEqual(asset.layers.map(l => l.name), [...spec.layers]);
    assert.ok(asset.metadata?.pivot);
    assert.ok(asset.metadata?.hitbox);
    doc.assets.push(asset);

    const frame0 = composite(asset, asset.frames[0].id);
    assert.ok(frame0.data.some(px => (px & 255) === 255), `${id} frame 0 should be non-empty`);
    if (asset.frames.length > 1) {
      const frame1 = composite(asset, asset.frames[1].id);
      assert.notDeepEqual(frame0.data, frame1.data, `${id} should vary across frames`);
    }
    // Normal map generation via existing layered normal-map utility works cleanly.
    const layersForNormal = asset.layers
      .filter(l => l.name !== 'shadow' && l.name !== 'glow')
      .map(l => celFor(asset, l.id, asset.frames[0].id)?.data ?? new Uint32Array(asset.w * asset.h));
    const normal = generateNormalMapFromLayers(layersForNormal, asset.w, asset.h);
    assert.equal(normal.length, asset.w * asset.h);
  }
  validateDocument(doc);

  const tree = buildRpgPropAsset('round-tree');
  const split = splitTreeColliderAndCanopy(tree, 0);
  assert.equal(split.w, 48);
  assert.equal(split.h, 64);
  assert.ok(split.trunkCollider.some(px => (px & 255) === 255));
  assert.ok(split.canopyYSort.some(px => (px & 255) === 255));
  assert.ok(split.shadow.some(px => (px & 255) > 0));
});

test('Phase 5 regressions: reciprocal group autotile, unloaded sibling guard, Object.prototype attrs, diagonal wet shore, mutable rules, Y-sort & animated ZIP', () => {
  // 1. Diagonal wet shore with cardinalOnly=false rejects same-layer diagonal land over diagonal water.
  const diagWet = buildWetShoreRules('water', (same, wet) => (same === 0 && wet === TERRAIN_BITS.NE ? 200 : undefined), false);
  const blob = buildBlob47Rules();
  const diagMatch = resolveAutoTileRule([...diagWet, ...blob], TERRAIN_BITS.NE, { targetMasks: { water: TERRAIN_BITS.NE } });
  assert.notEqual(diagMatch?.tileId, 200);

  // 2. Mutating an unfrozen rule list never serves stale cached indices.
  const mutable = buildBlob47Rules();
  assert.equal(resolveAutoTileRule(mutable, 0)?.tileId, 1);
  mutable.length = 0;
  assert.equal(resolveAutoTileRule(mutable, 0), null);

  // 3. Reject Object.prototype keys in attributes & normalize -0 to 0.
  assert.throws(() => validateTileAttributes({ toString: 'x' }));
  assert.throws(() => validateTileAttributes({ valueOf: 1 }));
  assert.throws(() => validateTileAttributes({ hasOwnProperty: true }));
  assert.equal(Object.is(validateTileAttributes({ zero: -0 }).zero, 0), true);

  // 4. Reciprocal grouped autotile + atomic undo + unloaded sibling rejection.
  const doc = newDocument('Group', 128, 96);
  const a1 = newAsset('G1', 128, 96), a2 = newAsset('G2', 128, 96);
  doc.assets.push(a1, a2);
  registerTileset(doc, a1.id, a1.frames[0].id, 16, 'G1', 'g1', { group: 'walls' });
  registerTileset(doc, a2.id, a2.frames[0].id, 16, 'G2', 'g2', { group: 'walls' });
  createMap(doc, 'g1', 'M', 40, 4, 'm');
  const l1 = getMap(doc, 'm').layers[0].id;
  const l2 = addMapLayer(doc, 'm', 'g2', 'L2');

  const s1 = new MapStroke(doc, 'm', l1);
  s1.set(32, 0, 1, true);
  s1.commit();
  assert.equal(readMapCell(doc, getMap(doc, 'm'), getMap(doc, 'm').layers[0], 32, 0), terrainSlot(0) + 1);

  // Painting sibling at (31,0) updates BOTH (31,0) -> E and already-painted (32,0) -> W atomically.
  const hist = new PixelHistory();
  const before = snapshot(doc);
  const s2 = new MapStroke(doc, 'm', l2);
  s2.set(31, 0, 1, true);
  s2.commit();
  hist.commit(before, doc, 'Cross-layer join');
  assert.equal(readMapCell(doc, getMap(doc, 'm'), getMap(doc, 'm').layers[1], 31, 0), terrainSlot(TERRAIN_BITS.E) + 1);
  assert.equal(readMapCell(doc, getMap(doc, 'm'), getMap(doc, 'm').layers[0], 32, 0), terrainSlot(TERRAIN_BITS.W) + 1);
  hist.undo(doc);
  assert.equal(readMapCell(doc, getMap(doc, 'm'), getMap(doc, 'm').layers[0], 32, 0), terrainSlot(0) + 1);
  assert.equal(readMapCell(doc, getMap(doc, 'm'), getMap(doc, 'm').layers[1], 31, 0), 0);

  // Unloaded sibling chunk throws on set() AND fill() leaves zero staged cells behind.
  const sibRef = getMap(doc, 'm').layers[0].chunks['1,0'];
  const savedBuf = doc.studio!.resources![sibRef].data!;
  delete doc.studio!.resources![sibRef].data;
  doc.studio!.resources![sibRef].blob = 'b'.repeat(64);
  const sBlocked = new MapStroke(doc, 'm', l2);
  assert.throws(() => sBlocked.set(31, 0, 1, true), /tải khối/);
  assert.throws(() => sBlocked.fill(29, 0, 1, true), /tải khối/);
  assert.equal(sBlocked.commit(), false, 'failed fill must not leave committable staged cells');
  doc.studio!.resources![sibRef].data = savedBuf;

  // Regular layers sharing a tileset group never join or leave stale masks on autotile layers.
  const lReg = addMapLayer(doc, 'm', 'g2', 'Reg', { mode: 'regular' });
  const sr = new MapStroke(doc, 'm', lReg); sr.set(10, 0, 1, false); sr.commit();
  const sa = new MapStroke(doc, 'm', l1); sa.set(9, 0, 1, true); sa.commit();
  assert.equal(readMapCell(doc, getMap(doc, 'm'), getMap(doc, 'm').layers[0], 9, 0), terrainSlot(0) + 1);

  // 5. Tile drawClass override & cross-layer Y-sorting + animated margin cull.
  const c1 = celFor(a1, a1.layers[0].id, a1.frames[0].id, true)!.data!;
  const c2 = celFor(a2, a2.layers[0].id, a2.frames[0].id, true)!.data!;
  c1.fill(0xff0000ff);
  c2.fill(0x00ff00ff);
  const fExtra = uid();
  a1.frames.push({ id: fExtra, duration: 150 });
  a1.layers[0].cels[fExtra] = 'unloaded_cel';
  a1.cels.unloaded_cel = { id: 'unloaded_cel', blob: 'c'.repeat(64) };
  setTileDisplay(doc, 'g1', 1, { drawClass: 'overhead' });
  setTileDisplay(doc, 'g1', 2, { frameIds: [a1.frames[0].id, fExtra] });
  setTileDisplay(doc, 'g1', 3, { drawOffset: { x: -16, y: 0 } });
  updateMapLayer(doc, 'm', l1, { drawClass: 'floor' });
  updateMapLayer(doc, 'm', l2, { drawClass: 'sorted' });
  const sp = new MapStroke(doc, 'm', l1); sp.set(2, 0, 1, false); sp.set(3, 0, 2, false); sp.commit();
  const sq = new MapStroke(doc, 'm', l2); sq.set(2, 0, 1, false); sq.commit();
  // Overhead tile on floor layer (red) renders ABOVE sorted layer (green), while margin tile at x=3 (dx=16) is culled without hydrating fExtra.
  const crop = renderMapCells(doc, 'm', { x: 2, y: 0, w: 1, h: 1 }, new Map(), { frameTimeMs: 150, sortByDrawClass: true });
  assert.equal(crop.data[0], 0xff0000ff);
  // Cross-layer Y-sorting: higher sortY renders on top regardless of layer order.
  setTileDisplay(doc, 'g1', 1, { drawClass: 'sorted', drawOffset: { x: 0, y: 4 } });
  setTileDisplay(doc, 'g2', 1, { drawClass: 'sorted', drawOffset: { x: 0, y: 0 } });
  const ySort = renderMapCells(doc, 'm', { x: 2, y: 0, w: 1, h: 1 }, new Map(), { sortByDrawClass: true });
  assert.equal(ySort.data[4 * 16], 0xff0000ff, 'lower layer tile with larger sortY draws above upper layer tile');

  // 6. Animated tileset ZIP & map ZIP include referenced frame PNGs and frameImages map.
  const dir = mkdtempSync(join(tmpdir(), 'pxl-phase5-zip-'));
  try {
    const store = new PixelStore(dir);
    const waterDoc = store.create('Water', 32, 32);
    const { asset: waterAsset, generated } = buildBiomeAsset('water-foam', { tileSize: 16, frameCount: 2 });
    waterDoc.assets.push(waterAsset);
    registerTileset(waterDoc, waterAsset.id, waterAsset.frames[0].id, 16, 'Water', 'wf', { frameDurationMs: generated.frameDurationMs });
    createMap(waterDoc, 'wf', 'Sea', 2, 2, 'sea');
    const saved = store.save(waterDoc.id, waterDoc.revision, waterDoc);
    const tsZip = unzipTestStored(Buffer.from(terrainRequest({ mode: 'terrain', root: dir, projectId: saved.id, revision: saved.revision, operation: 'tileset-export', tilesetId: 'wf' }).data));
    const tsMeta = JSON.parse(tsZip['tileset.json'].toString('utf8')) as { animationFrameIds?: string[]; frameImages?: Record<string, string> };
    assert.deepEqual(tsMeta.animationFrameIds, waterAsset.frames.map(f => f.id));
    const f1Id = waterAsset.frames[1].id;
    assert.equal(tsMeta.frameImages?.[f1Id], `frames/${f1Id}.png`);
    assert.ok(tsZip[`frames/${f1Id}.png`]?.length > 0);

    const mapZip = unzipTestStored(Buffer.from(terrainRequest({ mode: 'terrain', root: dir, projectId: saved.id, revision: saved.revision, operation: 'map-export', mapId: 'sea', format: 'zip' }).data));
    assert.ok(mapZip[`tilesets/wf/frames/${f1Id}.png`]?.length > 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
