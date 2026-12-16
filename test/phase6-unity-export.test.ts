import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  addMapLayer,
  buildBiomeAsset,
  buildKnightCourtyardSlicePackage,
  buildRpgPropAsset,
  buildStructureAsset,
  createMap,
  exportUnityPackage,
  MapStroke,
  normalizeTintBaseFrames,
  registerTileset,
  resolveBuiltInStampByStructure,
  RPG_PROP_IDS,
  RPG_PROP_SPECS,
  saveMapStamp,
} from '../src/index.ts';
import { channels, pack } from '../src/studio/raster.ts';
import { newAsset, newDocument, resizeAsset } from '../src/studio/pixel/model.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { terrainRequest } from '../src/node/studio/terrain-worker.ts';
import { decodePng } from '../src/node/studio/png.ts';
import { unzipTestStored } from './fixtures/image-assertions.ts';

test('exportUnityPackage preserves an edited chest in the ZIP manifest', () => {
  const id = 'treasure-chest';
  const asset = buildRpgPropAsset(id);
  resizeAsset(asset, 40, 36, 'canvas');
  asset.name = 'Guild Chest';
  asset.metadata.pivot = { x: 18 / 32, y: 0.75 };
  asset.metadata.hitbox = { x: 6, y: 23, w: 20, h: 9 };

  const pkg = exportUnityPackage({ props: [{ id, asset }] });
  const entries = unzipTestStored(pkg.zip);
  const manifest = JSON.parse(entries['unity-package.json'].toString('utf8')) as typeof pkg.manifest;
  const { name, w, h, pivotPx, collisionRect } = manifest.props[0];
  assert.deepEqual({ name, w, h, pivotPx, collisionRect }, {
    name: 'Guild Chest',
    w: 40,
    h: 36,
    pivotPx: { x: 23, y: 27 },
    collisionRect: { x: 6, y: 23, w: 20, h: 9 },
  });
});

test('exportUnityPackage matches the spec for every untouched built-in prop', () => {
  const pkg = exportUnityPackage({ props: RPG_PROP_IDS.map(id => ({ id, asset: buildRpgPropAsset(id) })) });
  const entries = unzipTestStored(pkg.zip);
  const manifest = JSON.parse(entries['unity-package.json'].toString('utf8')) as typeof pkg.manifest;
  assert.deepEqual(manifest.props.map(prop => prop.id), RPG_PROP_IDS);
  for (const [index, id] of RPG_PROP_IDS.entries()) {
    const prop = manifest.props[index];
    const spec = RPG_PROP_SPECS[id];
    const { name, w, h, pivotPx, collisionRect, drawClass, hasGlow, destructible, attributes } = prop;
    assert.deepEqual({ name, w, h, pivotPx, collisionRect, drawClass, hasGlow, destructible, attributes }, {
      name: spec.name,
      w: spec.w,
      h: spec.h,
      pivotPx: spec.pivotPx,
      collisionRect: spec.collisionRect,
      drawClass: spec.drawClass,
      hasGlow: spec.hasGlow,
      destructible: spec.destructible,
      attributes: spec.attributes,
    }, prop.id);
    assert.equal(prop.ySortSplit?.splitY, spec.ySortSplit?.splitY, prop.id);
  }
});

test('exportUnityPackage writes whole-pixel hitboxes, because the Unity reader turns 10.5 into 0', () => {
  const asset = buildRpgPropAsset('wooden-barrel');
  resizeAsset(asset, 48, 48, 'scale');
  assert.ok(Object.values(asset.metadata.hitbox!).some(v => !Number.isInteger(v)), 'the case needs a fractional hitbox');
  const prop = exportUnityPackage({ props: [{ id: 'wooden-barrel', asset }] }).manifest.props[0];
  for (const rect of [prop.collisionRect, prop.states[0].frames[0].hitbox!]) {
    assert.ok(Object.values(rect).every(Number.isInteger), JSON.stringify(rect));
    assert.ok(rect.w > 0 && rect.h > 0);
  }
  asset.metadata.hitbox = { x: 47.5, y: 47.5, w: 0.5, h: 0.5 };
  const corner = exportUnityPackage({ props: [{ id: 'wooden-barrel', asset }] }).manifest.props[0].collisionRect;
  assert.deepEqual(corner, { x: 47, y: 47, w: 1, h: 1 }, 'a thin box at the edge stays inside the canvas');
  delete asset.metadata.hitbox;
  const none = { ...RPG_PROP_SPECS['wooden-barrel'], collisionRect: { x: 0, y: 0, w: 0, h: 0 } };
  assert.deepEqual(exportUnityPackage({ props: [{ id: 'wooden-barrel', asset, spec: none }] }).manifest.props[0].collisionRect, none.collisionRect, 'no box stays no box');
});

test('exportUnityPackage rejects a prop whose spec split falls outside the resized asset', () => {
  const id = 'round-tree';
  const asset = buildRpgPropAsset(id);
  resizeAsset(asset, asset.w, RPG_PROP_SPECS[id].ySortSplit!.splitY, 'canvas');
  assert.throws(() => exportUnityPackage({ props: [{ id, asset }] }), /round-tree.*ySortSplit/);
});

test('Phase 6.1: normalizeTintBaseFrames uses clip-wide Rec.709 maxY with binary alpha', () => {
  const f0 = new Uint32Array([pack(255, 100, 50), (pack(80, 120, 40) & 0xffffff00) | 100, 0]);
  const f1 = new Uint32Array([pack(50, 200, 80), pack(255, 255, 255), 0]);
  const out = normalizeTintBaseFrames([f0, f1]);
  assert.equal(out.length, 2);

  // Max luminance across clip is f1[1] (#ffffff => Y=1.0), so same input across frames stays consistent.
  assert.equal(out[0][1], 0, 'Alpha < 128 becomes transparent 0');
  assert.equal(out[0][2], 0);
  assert.equal(out[1][1], 0xffffffff, 'Clip peak becomes pure white neutral tint base');

  for (const frame of out) {
    for (const px of frame) {
      if (!px) continue;
      const [r, g, b, a] = channels(px);
      assert.equal(a, 255);
      assert.equal(r, g);
      assert.equal(g, b);
    }
  }

  // Relative luminance consistency across frames when peak sits only in frame 0.
  const a0 = new Uint32Array([pack(200, 200, 200), pack(100, 100, 100)]);
  const a1 = new Uint32Array([pack(100, 100, 100), 0]);
  const res = normalizeTintBaseFrames([a0, a1]);
  assert.equal(res[0][1], res[1][0], 'Identical luminance across frames must not flicker');
});

test('Phase 6.1: buildStructureAsset and terrain-worker map.zip export real structure PNGs and normals', () => {
  assert.equal(resolveBuiltInStampByStructure('bridge')?.id, 'stone-bridge');
  assert.equal(resolveBuiltInStampByStructure('courtyard-gate')?.id, 'courtyard-gate');

  const { asset, template } = buildStructureAsset('stone-bridge', 16);
  assert.equal(asset.w, template.w * 16);
  assert.equal(asset.h, template.h * 16);

  const root = mkdtempSync(join(tmpdir(), 'pxl-phase6-struct-'));
  try {
    const store = new PixelStore(root);
    const { asset: stoneAsset } = buildBiomeAsset('dungeon-stone', { tileSize: 16 });
    const doc = store.create('Struct Map', 128, 96);
    doc.assets.push(stoneAsset);
    const tsId = registerTileset(doc, stoneAsset.id, stoneAsset.frames[0].id, 16, 'Stone', 'stone');
    const mapId = createMap(doc, tsId, 'Bridge Map', 10, 8, 'bmap');
    const layerId = addMapLayer(doc, mapId, tsId, 'Floor');
    const st = new MapStroke(doc, mapId, layerId);
    st.set(2, 2, 1, true);
    st.commit();
    saveMapStamp(doc, mapId, {
      id: 'bridge_s',
      name: template.name,
      tilesetId: tsId,
      w: template.w,
      h: template.h,
      tiles: template.tiles,
      attributes: template.attributes,
    });
    const saved = store.save(doc.id, doc.revision, doc, 'Add structure stamp');
    const zipRes = terrainRequest({
      mode: 'terrain',
      root,
      projectId: saved.id,
      revision: saved.revision,
      operation: 'map-export',
      mapId,
      format: 'zip',
    });

    const entries = unzipTestStored(Buffer.from(zipRes.data));
    assert.ok(entries['structures/stone-bridge.png']);
    assert.ok(entries['structures/stone-bridge_n.png']);
    const decoded = decodePng(entries['structures/stone-bridge.png']);
    assert.equal(decoded.w, 48);
    assert.equal(decoded.h, 32);
    const mapJson = JSON.parse(entries['map.json'].toString('utf8')) as {
      structures?: { id: string; image: string; normalMap: string }[];
    };
    assert.equal(mapJson.structures?.[0]?.id, 'stone-bridge');
    assert.equal(mapJson.structures?.[0]?.normalMap, 'structures/stone-bridge_n.png');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('Phase 6.1: buildKnightCourtyardSlicePackage produces verified unified ZIP with hashes, splits & hitboxes', () => {
  const pkg = buildKnightCourtyardSlicePackage({ tileSize: 16, includeTintBase: true });
  const unzipped = unzipTestStored(pkg.zip);
  assert.ok(unzipped['unity-package.json']);
  assert.ok(unzipped['map.json']);

  const manifest = JSON.parse(unzipped['unity-package.json'].toString('utf8')) as typeof pkg.manifest;
  assert.equal(manifest.packageFormat, 'lumasprite-unity-v1');
  assert.equal(manifest.ppu, 32);
  assert.equal(manifest.tileSize, 16);
  assert.ok(manifest.spawnPx);

  // Every payload entry matches its recorded SHA-256 hash and stays traversal-safe.
  for (const [path, expectedHash] of Object.entries(manifest.fileHashes)) {
    assert.ok(!path.startsWith('/') && !path.includes('..'), `Unsafe path: ${path}`);
    const data = unzipped[path];
    assert.ok(data, `Missing ZIP entry: ${path}`);
    const actualHash = createHash('sha256').update(data).digest('hex');
    assert.equal(actualHash, expectedHash, `Hash mismatch for ${path}`);
  }

  // Knight character: 64x64, pivot (32,51), sheet + normal + tint + 12 clips + slash hitboxes/events.
  const knight = manifest.characters.find(c => c.id === 'knight')!;
  assert.ok(knight);
  assert.deepEqual(knight.pivotPx, { x: 32, y: 51 });
  assert.ok(unzipped[knight.sheet] && unzipped[knight.normalMap] && knight.tintSheet && unzipped[knight.tintSheet]);
  assert.equal(knight.clips.length, 12);
  const slashRight = knight.clips.find(c => c.name === 'slash-right')!;
  assert.ok(slashRight.frames[2].hitbox && slashRight.frames[2].events?.includes('hit_start'));

  // Round-tree splits trunk/canopy/shadow, destructibles & lights present, real structure sprites included.
  const tree = manifest.props.find(p => p.id === 'round-tree')!;
  assert.ok(tree.ySortSplit && unzipped[tree.ySortSplit.trunkSheet] && unzipped[tree.ySortSplit.canopySheet] && unzipped[tree.ySortSplit.shadowSheet]);
  assert.equal(manifest.props.find(p => p.id === 'wooden-barrel')!.destructible, true);
  assert.equal(manifest.props.find(p => p.id === 'wooden-crate')!.destructible, true);
  assert.equal(manifest.structures.map(s => s.id).sort().join(','), 'courtyard-gate,stone-bridge');
  for (const st of manifest.structures) {
    assert.ok(unzipped[st.image] && unzipped[st.normalMap]);
    const png = decodePng(unzipped[st.image]);
    assert.equal(png.w, st.w * manifest.tileSize);
    assert.equal(png.h, st.h * manifest.tileSize);
  }
  assert.ok(unzipped['tilesets/water/image.png']);
  const waterJson = JSON.parse(unzipped['tilesets/water/tileset.json'].toString('utf8')) as { animationFrameIds?: string[] };
  assert.equal(waterJson.animationFrameIds?.length, 4);
  assert.ok(manifest.instances.some(inst => inst.refId === 'brazier' && (inst.lightIntensity ?? 0) > 0));
});

test('Phase 6.1: exportUnityPackage derives map tileSize, auto-includes map structures, keeps metadata & rejects duplicate IDs', () => {
  const { asset: stoneAsset } = buildBiomeAsset('dungeon-stone', { tileSize: 32 });
  const doc = newDocument('Map 32', 256, 192);
  doc.assets.push(stoneAsset);
  const tsId = registerTileset(doc, stoneAsset.id, stoneAsset.frames[0].id, 32, 'Stone 32', 'st32');
  const mapId = createMap(doc, tsId, 'Big Court', 6, 4, 'bigcourt');
  const { template } = buildStructureAsset('stone-bridge', 32);
  saveMapStamp(doc, mapId, {
    id: 'b1',
    name: template.name,
    tilesetId: tsId,
    w: template.w,
    h: template.h,
    tiles: template.tiles,
    attributes: template.attributes,
  });

  // Conflicting override throws cleanly.
  assert.throws(
    () => exportUnityPackage({ document: doc, mapId, tileSize: 16 }),
    /tileSize/,
  );

  // Omitted tileSize and structures -> derives 32px from map and auto-packs stone-bridge.
  const res = exportUnityPackage({ document: doc, mapId });
  const z = unzipTestStored(res.zip);
  assert.equal(res.manifest.tileSize, 32);
  assert.ok(z['structures/stone-bridge.png'] && z['structures/stone-bridge_n.png']);
  const bridgePng = decodePng(z['structures/stone-bridge.png']);
  assert.equal(bridgePng.w, template.w * 32);
  assert.equal(bridgePng.h, template.h * 32);

  // Character asset.metadata.hitbox & events carry into exported clip frames without clipFrameMeta.
  const hero = newAsset('Hero', 16, 16);
  hero.frames.push({ id: 'f2', duration: 90 });
  hero.tags.push({ id: 't1', name: 'attack', from: hero.frames[0].id, to: hero.frames[1].id, direction: 'forward', loop: false });
  hero.metadata = {
    pivot: { x: 0.5, y: 0.75 },
    hitbox: { x: 2, y: 3, w: 10, h: 8 },
    events: [{ frame: 1, name: 'strike' }],
  };
  const charPkg = exportUnityPackage({ characters: [{ id: 'hero', asset: hero }] });
  const attack = charPkg.manifest.characters[0].clips.find(c => c.name === 'attack')!;
  assert.deepEqual(attack.frames[0].hitbox, { x: 2, y: 3, w: 10, h: 8 });
  assert.deepEqual(attack.frames[1].events, ['strike']);

  // Duplicate IDs (exact and case-only) and unsafe IDs/clip names throw cleanly.
  assert.throws(
    () => exportUnityPackage({ characters: [{ id: 'dup', asset: hero }, { id: 'dup', asset: hero }] }),
    /Trùng/,
  );
  assert.throws(
    () => exportUnityPackage({ characters: [{ id: 'Knight', asset: hero }, { id: 'knight', asset: hero }] }),
    /Trùng/,
  );
  assert.throws(
    () => exportUnityPackage({ characters: [{ id: 'CON', asset: hero }] }),
    /không hợp lệ/,
  );
  const badClipHero = newAsset('BadClip', 16, 16);
  badClipHero.tags.push({ id: 'bad', name: '../evil', from: badClipHero.frames[0].id, to: badClipHero.frames[0].id, direction: 'forward', loop: false });
  assert.throws(
    () => exportUnityPackage({ characters: [{ id: 'hero', asset: badClipHero }] }),
    /không hợp lệ/,
  );
});
