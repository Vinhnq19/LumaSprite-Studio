import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodePng } from '../src/node/studio/png.ts';
import { groundAtlas, groundTile, MISTFEN_PALETTE, mistfenPieces, pieceAtlas } from '../scripts/mistfen-art.ts';
import { MAP, mistfenMap, mistfenProject } from '../scripts/mistfen-terrain.ts';
import { addMapLayer, createMap, getMap, MapStroke, readMapCell } from '../src/studio/map-commands.ts';
import { renderMapCells } from '../src/studio/tilemap-render.ts';
import { CANONICAL_MASKS } from '../src/studio/terrain.ts';
import { validateDocument } from '../src/studio/pixel/model.ts';

const colours = new Set([0, ...Object.values(MISTFEN_PALETTE)]);
const clear = (p: number) => (p & 255) === 0;

test('Mistfen: ground tiles are opaque except where two open sides meet', () => {
  for (const surface of ['grass', 'mud'] as const) for (const mask of CANONICAL_MASKS) {
    const img = groundTile(surface, mask), [n, e, s, w] = [1, 2, 4, 8].map(b => !(mask & b));
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const p = img.get(x, y); assert.ok(colours.has(p), `${surface} ${mask} màu lạ`);
      if (clear(p)) assert.ok((y === 0 && n || y === 15 && s) && (x === 0 && w || x === 15 && e), `${surface} mask ${mask} hở ở ${x},${y}`);
    }
  }
});

test('Mistfen: standing pieces start within one pixel of their floor line and are filled below it', () => {
  for (const p of mistfenPieces()) {
    for (const c of p.img.data) assert.ok(colours.has(c), p.name);
    if (p.collision === 'empty') { assert.equal(p.floor, undefined); continue; }
    const [l, r] = p.floor ?? [16, 16];
    for (let x = 0; x < 16; x++) {
      const line = 16 - (l + (r - l) * (x + .5) / 16);
      let top = 0; while (top < 16 && clear(p.img.get(x, top))) top++;
      const end = /left|right/.test(p.name) && (x < 2 || x > 13);
      assert.ok(Math.abs(top - line) <= (end ? 2 : 1), `${p.name} cột ${x}: hình ${top}, sàn ${line}`);
      if (p.collision === 'solid') for (let y = top; y < 16; y++) assert.ok(!clear(p.img.get(x, y)), `${p.name} hở ở ${x},${y}`);
    }
  }
});

test('Mistfen: 200 random layouts never leave a hole between solid cells', () => {
  let seed = 7; const rnd = (n: number) => { seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; return (seed >>> 8) % n; };
  const base = mistfenProject(), W = 24, H = 10;
  for (let round = 0; round < 200; round++) {
    const doc = structuredClone(base); createMap(doc, 'mistfen-mud', 'Thử', W, H, 'm');
    const mud = getMap(doc, 'm').layers[0].id, grass = addMapLayer(doc, 'm', 'mistfen-grass', 'Cỏ');
    const shapes = addMapLayer(doc, 'm', 'mistfen-pieces', 'Dốc', { mode: 'regular' });
    const id = (name: string) => mistfenPieces().findIndex(p => p.name === name) + 1;
    const slopes: [number, number, number][] = [], fill: ['grass' | 'mud', number, number][] = [];
    let row = 4 + rnd(4);
    for (let x = 0; x < W;) {
      const s = rnd(2) ? 'grass' : 'mud', kind = rnd(5);
      if (kind === 0 && x + 1 < W && row > 2) { slopes.push([x, row - 1, id(`${s}-up-low`)], [x + 1, row - 1, id(`${s}-up-high`)]); for (const u of [0, 1]) for (let y = row; y < H; y++) fill.push([s, x + u, y]); row--; x += 2; }
      else if (kind === 1 && x + 1 < W && row < H - 2) { slopes.push([x, row, id(`${s}-down-high`)], [x + 1, row, id(`${s}-down-low`)]); row++; for (const u of [0, 1]) for (let y = row; y < H; y++) fill.push([s, x + u, y]); x += 2; }
      else if (kind === 2) { slopes.push([x, row - 1, id(`${s}-half`)]); for (let y = row; y < H; y++) fill.push([s, x, y]); x++; }
      else { if (kind === 3) row = 2 + rnd(H - 3); for (let y = row; y < H; y++) if (rnd(9) || y === row) fill.push([s, x, y]); x++; }
    }
    const strokes = { mud: new MapStroke(doc, 'm', mud), grass: undefined as MapStroke | undefined };
    for (const [s, x, y] of fill) if (s === 'mud') strokes.mud.set(x, y, 1); strokes.mud.commit();
    strokes.grass = new MapStroke(doc, 'm', grass); for (const [s, x, y] of fill) if (s === 'grass') strokes.grass.set(x, y, 1); strokes.grass.commit();
    const shape = new MapStroke(doc, 'm', shapes); for (const [x, y, t] of slopes) shape.set(x, y, t); shape.commit();
    const map = getMap(doc, 'm'), img = renderMapCells(doc, 'm');
    const filled = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && map.layers.some(l => readMapCell(doc, map, l, x, y));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!filled(x, y) || slopes.some(([sx, sy]) => sx === x && sy === y)) continue;
      for (let v = 0; v < 16; v++) for (let u = 0; u < 16; u++) if (clear(img.get(x * 16 + u, y * 16 + v))) {
        const side = u === 0 ? -1 : u === 15 ? 1 : 0, end = v === 0 ? -1 : v === 15 ? 1 : 0;
        // A half step or slope beside the cell leaves its upper corner in the open.
        const beside = !filled(x + side, y) || slopes.some(([sx, sy]) => sx === x + side && sy === y);
        assert.ok(side && end && beside, `vòng ${round} hở ở ô ${x},${y} pixel ${u},${v}`);
      }
    }
  }
});

test('Mistfen: the sample map is valid, uses three screens and keeps decoration free of collision', () => {
  const doc = mistfenProject(); mistfenMap(doc); validateDocument(doc);
  const img = renderMapCells(doc, MAP); assert.deepEqual([img.w, img.h], [960, 208]);
  for (const p of mistfenPieces()) if (p.collision !== 'empty') assert.notEqual(p.attributes?.surface, 'water');
  for (const name of ['tuft', 'roots', 'stones', 'reed', 'lily', 'post', 'water-top', 'under-half']) assert.equal(mistfenPieces().find(p => p.name === name)!.collision, 'empty');
});

test('Mistfen: the files in assets/ match the approved drawing', () => {
  for (const [name, img] of [['grass', groundAtlas('grass')], ['mud', groundAtlas('mud')], ['pieces', pieceAtlas()]] as const) {
    assert.deepEqual(decodePng(readFileSync(`assets/tilesets/mistfen/${name}.png`)).data, img.data, name);
  }
});
