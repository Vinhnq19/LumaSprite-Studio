import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapFixture } from './tilemap-fixture.ts';
import { addMapLayer, getMap, MapStroke, readMapCell, registerTileset, setTileCollision, setTileFloor } from '../src/studio/map-commands.ts';
import { newAsset, validateDocument } from '../src/studio/pixel/model.ts';
import { terrainSlot } from '../src/studio/terrain.ts';
import { tilesetJson } from '../src/node/studio/terrain-worker.ts';

function grouped() {
  const doc = mapFixture(20, 10);
  doc.studio!.tilesets!.ground.group = 'marsh';
  const asset = newAsset('Mảnh', 128, 96); doc.assets.push(asset);
  registerTileset(doc, asset.id, asset.frames[0].id, 16, 'Mảnh', 'pieces', { group: 'marsh' });
  for (const [id, floor] of [[1, [0, 8]], [2, [8, 16]], [3, [8, 8]], [4, [16, 16]]] as [number, [number, number]][]) {
    setTileCollision(doc, 'pieces', id, 'solid'); setTileFloor(doc, 'pieces', id, floor);
  }
  const pieces = addMapLayer(doc, 'forest', 'pieces', 'Mảnh', { mode: 'regular' });
  return { doc, pieces, ground: getMap(doc, 'forest').layers[0].id };
}
const paint = (doc: any, layer: string, cells: [number, number, number][]) => {
  const s = new MapStroke(doc, 'forest', layer); for (const [x, y, id] of cells) s.set(x, y, id); s.commit();
};
const at = (doc: any, layer: string, x: number, y: number) => {
  const map = getMap(doc, 'forest'); return readMapCell(doc, map, map.layers.find((l: any) => l.id === layer)!, x, y);
};

test('Floor: heights are checked, exported, and absent unless set', () => {
  const { doc } = grouped(), set = doc.studio!.tilesets!.pieces;
  assert.deepEqual(set.tiles[0].floor, [0, 8]);
  assert.equal('floor' in set.tiles[10], false);
  assert.deepEqual((tilesetJson(doc, set, 'i.png', 'f') as any).tiles[1].floor, [8, 16]);
  assert.equal('floor' in (tilesetJson(doc, set, 'i.png', 'f') as any).tiles[10], false);
  for (const bad of [[0, 0], [17, 8], [-1, 8], [1.5, 8], [8]]) assert.throws(() => setTileFloor(doc, 'pieces', 1, bad as any));
  assert.throws(() => setTileFloor(doc, 'pieces', 48, [0, 8]), /Va chạm|va chạm/);
  setTileFloor(doc, 'pieces', 1, null); assert.equal('floor' in doc.studio!.tilesets!.pieces.tiles[0], false);
  setTileFloor(doc, 'pieces', 1, [0, 8]); setTileCollision(doc, 'pieces', 1, 'empty');
  assert.equal('floor' in doc.studio!.tilesets!.pieces.tiles[0], false);
  validateDocument(doc);
});

test('Floor: ground under and beside a slope loses its own edge, in either painting order', () => {
  const make = (piecesFirst: boolean) => {
    const { doc, pieces, ground } = grouped();
    const row: [number, number, number][] = Array.from({ length: 8 }, (_, i) => [i + 2, 5, 1]);
    const high: [number, number, number][] = [[6, 4, 1], [7, 4, 1]], slope: [number, number, number][] = [[4, 4, 1], [5, 4, 2]];
    if (piecesFirst) { paint(doc, pieces, slope); paint(doc, ground, [...row, ...high]); } else { paint(doc, ground, [...row, ...high]); paint(doc, pieces, slope); }
    return { doc, pieces, ground };
  };
  const a = make(true), b = make(false);
  for (let y = 0; y < 10; y++) for (let x = 0; x < 20; x++) assert.equal(at(a.doc, a.ground, x, y), at(b.doc, b.ground, x, y), `${x},${y}`);
  // Under the high half every side but the bottom is covered.
  assert.equal(at(a.doc, a.ground, 5, 5), terrainSlot(1 | 2 | 8 | 16 | 128) + 1);
  // High ground right of the slope joins it on the west side.
  assert.equal(at(a.doc, a.ground, 6, 4), terrainSlot(2 | 4 | 8 | 32 | 64) + 1);
  // Removing the slope brings the edge back.
  paint(a.doc, a.pieces, [[4, 4, 0], [5, 4, 0]]);
  assert.equal(at(a.doc, a.ground, 6, 4), terrainSlot(2 | 4 | 32 | 64) + 1);
});

test('Floor: a half step hides the ground top but not the wall next to it', () => {
  const { doc, pieces, ground } = grouped();
  paint(doc, ground, [[2, 5, 1], [3, 5, 1], [4, 5, 1], [4, 4, 1]]); paint(doc, pieces, [[3, 4, 3]]);
  assert.equal(at(doc, ground, 3, 5), terrainSlot(1 | 2 | 8 | 16) + 1);
  assert.equal(at(doc, ground, 4, 4), terrainSlot(4 | 64) + 1);
});

test('Floor: regular tiles without a floor leave the ground alone, as before', () => {
  const { doc, pieces, ground } = grouped();
  paint(doc, ground, [[2, 5, 1]]); const before = at(doc, ground, 2, 5);
  paint(doc, pieces, [[2, 4, 20]]); assert.equal(at(doc, ground, 2, 5), before);
});

test('Floor: decoration beside the ground keeps hand-picked ground tiles', () => {
  const { doc, pieces, ground } = grouped();
  const s = new MapStroke(doc, 'forest', ground); s.set(2, 5, 1); s.set(2, 5, 30, false); s.commit();
  paint(doc, pieces, [[2, 4, 20], [2, 4, 21], [2, 4, 0]]); assert.equal(at(doc, ground, 2, 5), 30);
  paint(doc, pieces, [[2, 4, 3]]); assert.notEqual(at(doc, ground, 2, 5), 30);
});
