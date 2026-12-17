import { deleteFrames, resizeAsset, validateAsset } from '../src/studio/pixel/model.ts';
import { resolveExportNames } from '../src/studio/production.ts';
import { exportUnityPackage } from '../src/node/studio/unity-export.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMistfenProp } from '../src/studio/mistfen-props.ts';
import { validateMetadata } from '../src/studio/validation.ts';
import { renderSceneFrame } from '../src/studio/scene-preview.ts';

test('Mistfen props have independent layers and valid transitions', () => {
  for (const key of ['door', 'chest', 'lamp', 'barrel', 'sign', 'tree', 'bush']) {
    const asset = buildMistfenProp(key);
    validateMetadata({ item: asset.metadata });
    assert.ok(asset.layers.length >= 2);
    for (const s of asset.metadata.states!) {
      assert.ok(asset.tags.some((t) => t.id === s.tagId));
      if (s.next) assert.ok(asset.tags.some((t) => t.id === s.next));
    }
    if (key === 'chest') {
      assert.ok(asset.layers.some((l) => l.name === 'Nắp'));
      assert.ok(asset.tags.some((t) => t.name === 'empty'));
    }
  }
});
test('Canvas edits move interaction areas and deleting a frame removes dangling transitions', () => {
  const door = buildMistfenProp('door');
  resizeAsset(door, 36, 68, 'canvas');
  assert.deepEqual(door.metadata.states![0].interaction, { x: -2, y: 2, w: 40, h: 65 });
  deleteFrames(door, [door.frames[1].id]);
  validateAsset(door);
  assert.equal(door.metadata.states!.length, 2);
  assert.equal(door.metadata.states![0].next, undefined);
});
test('Invalid state areas are rejected', () => {
  assert.throws(() => validateMetadata({ a: { states: [{ tagId: 'a', interaction: { x: 0, y: 0, w: -1, h: 1 } }] } }));
});
test('Foreground draws over sprites only when requested', () => {
  const sprite = { id: 'a', assetId: 'a', name: 'a', x: 0, y: 0, pivot: { x: 0, y: 0 }, track: 0, front: false };
  const preview = {
    width: 1,
    height: 1,
    tileSize: 16,
    terrain: new Uint32Array(1),
    overhead: Uint32Array.of(255),
    sprites: [sprite],
    tracks: [{ w: 1, h: 1, loop: false, frames: [{ id: 'a', durationMs: 100, rgba: Uint32Array.of(65535) }] }],
  };
  assert.equal(renderSceneFrame(preview, [0]).get(0, 0), 255);
  sprite.front = true;
  assert.equal(renderSceneFrame(preview, [0]).get(0, 0), 65535);
});

test('Unity transitions follow stable export names after renaming and adding a frame', () => {
  const asset = buildMistfenProp('door'),
    names = resolveExportNames(asset);
  const claim = {
    exportId: 'door',
    owners: [asset.id],
    frames: Object.fromEntries(names.frames),
    clips: Object.fromEntries(names.clips),
  };
  asset.tags[1].name = 'Swing';
  asset.frames.unshift({ id: 'new', duration: 90 });
  const exportNames = resolveExportNames(asset, claim);
  const { manifest } = exportUnityPackage({ props: [{ id: 'door', asset, exportNames }] });
  const states = manifest.props[0].states;
  assert.equal(states[0].next, 'opening');
  assert.equal(states[1].name, 'opening');
  assert.equal(states[1].trigger, 'end');
  assert.equal(states[1].next, 'open');
  assert.equal(states[0].collision, null);
  assert.equal(states[0].interaction?.w, 40);
});
