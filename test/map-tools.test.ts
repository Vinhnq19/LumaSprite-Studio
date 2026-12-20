import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { decodePng } from '../src/node/studio/png.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { MapStroke, updateMapLayer } from '../src/studio/map-commands.ts';
import { terrainSlot } from '../src/studio/terrain.ts';
import { WorkbenchEngine } from '../src/workbench/session.ts';

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) { assert.equal(resolve(dirname(root)), resolve(tmpdir())); rmSync(root, { recursive: true, force: true }); } });

type Layer = { id: string; name: string; rows: string[]; legend: Record<string, number> };
type Read = { revision: number; changed: number; map: { id: string }; layers: Layer[]; region: { x: number; y: number; w: number; h: number } };

async function project() {
  const root = mkdtempSync(join(tmpdir(), 'luma-map-tools-')); roots.push(root);
  const engine = new WorkbenchEngine(root, { studioPort: 65529 }), store = new PixelStore(root);
  const projectId = String((await engine.execute('create_project', { name: 'Đầm', kitId: 'mistfen-grass-16' })).data.projectId);
  const call = async (op: string, args: Record<string, unknown> = {}) => { const out = await engine.execute(op, { projectId, ...args }); return { ...out, data: out.data as unknown as Read }; };
  const set = Object.values(store.load(projectId, true).studio!.tilesets!)[0];
  await call('edit_map', { action: 'create', tileset: set.id, name: 'Khu 1', w: 12, h: 8 });
  const layer = Object.values(store.load(projectId, true).studio!.mapIndex!)[0].layers[0].name;
  const paint = (args: Record<string, unknown>) => call('edit_map', { action: 'paint', map: 'Khu 1', layer, ...args });
  return { root, projectId, store, call, paint, set, layer };
}

test('an agent digs a hole in a map and reads back what it wrote', async () => {
  const { store, projectId, call, paint, set } = await project();
  const before = store.load(projectId, true).revision;
  await paint({ cells: [{ x: 0, y: 4, w: 12, h: 4, tile: 'terrain' }] });
  const dug = await paint({ x: 4, y: 3, rows: ['    ', ' .. ', ' .. '] });
  assert.equal(dug.data.changed, 4);
  const { data, images } = await call('get_map', { map: 'Khu 1' });
  assert.deepEqual(data.layers[0].rows, ['............', '............', '............', '............', '#####..#####', '#####..#####', '############', '############']);
  assert.equal(data.revision, before + 2, 'one revision for each call');
  const picture = decodePng(Buffer.from(images![0].dataBase64, 'base64'));
  assert.deepEqual([picture.w % (12 * 16), picture.h % (8 * 16)], [0, 0]);

  // The edges are the ones a hand-drawn stroke gives.
  const doc = store.load(projectId, true), map = Object.values(doc.studio!.mapIndex!)[0];
  for (const res of Object.values(doc.studio!.resources!)) if (res.blob) res.data = store.resourceStore(doc.id).read({ ...res, blob: res.blob });
  const cells = new MapStroke(doc, map.id, map.layers[0].id, true);
  const full = set.tiles[terrainSlot(255)].id;
  assert.equal(cells.get(2, 6), full);
  assert.notEqual(cells.get(4, 4), full);
  // What was read can be sent back, and changes nothing.
  const same = await paint({ rows: data.layers[0].rows, legend: data.layers[0].legend });
  assert.deepEqual([same.data.changed, same.data.revision], [0, data.revision]);
});

test('tiles without self-joining edges go by ID and come back through the legend', async () => {
  const { call, paint, set } = await project();
  const plain = set.tiles.find(t => t.mask === null)!.id;
  const { data } = await paint({ x: 1, y: 1, rows: ['s#s'], legend: { s: plain } });
  const [layer] = data.layers;
  assert.deepEqual(layer.legend, { A: plain });
  assert.ok(layer.rows.some(row => row.includes('A#A')));
  const listed = (await call('get_map')).data as unknown as { maps: { name: string }[]; tilesets: { tiles: number }[] };
  assert.deepEqual([listed.maps[0].name, listed.tilesets[0].tiles], ['Khu 1', set.tiles.length]);
  const sheet = await call('get_map', { tileset: set.name }), { tiles, imageScale } = sheet.data as unknown as { tiles: { id: number; x: number; y: number }[]; imageScale: number };
  assert.deepEqual(tiles.map(t => [t.id, t.x / imageScale, t.y / imageScale]), set.tiles.map(t => [t.id, t.x, t.y]));
  assert.equal(sheet.images!.length, 1);
  // A placed layer takes IDs only.
  await call('edit_map', { action: 'add_layer', map: 'Khu 1', tileset: set.id, name: 'Vật', mode: 'regular' });
  await paint({ layer: 'Vật', cells: [{ x: 0, y: 0, tile: plain }] });
  await assert.rejects(paint({ layer: 'Vật', cells: [{ x: 1, y: 0, tile: 'terrain' }] }), /không tự ghép ô/);
});

test('a bad call leaves the project as it was and says what is wrong', async () => {
  const { store, projectId, call, paint } = await project();
  const before = store.load(projectId, true);
  for (const [args, message] of [
    [{ cells: [{ x: 0, y: 0, tile: 'terrain' }, { x: 12, y: 0, tile: 'terrain' }] }, /nằm ngoài bản đồ 12×8/],
    [{ rows: ['##x'] }, /"x" ở hàng 0, cột 2 không có trong legend/],
    [{ rows: ['#'.repeat(13)] }, /nằm ngoài bản đồ/],
    [{ cells: [{ x: 0, y: 0, tile: 9999 }] }, /không có trong tileset/],
    [{ cells: [{ x: 0, y: 0 }] }, /không có trong tileset/],
    [{ rows: ['   '] }, /Không có ô nào/],
    [{ layer: 'Không có', rows: ['#'] }, /Không tìm thấy layer bản đồ.*Đang có/],
    [{ map: 'Khu 9', rows: ['#'] }, /Không tìm thấy bản đồ/],
  ] as const) await assert.rejects(paint(args as Record<string, unknown>), message);
  await assert.rejects(call('get_map', { map: 'Khu 1', x: 10, w: 5 }), /vượt ra ngoài/);
  await assert.rejects(call('edit_map', { action: 'xoá', map: 'Khu 1' }), /action không hợp lệ/);

  const doc = store.load(projectId, true), map = Object.values(doc.studio!.mapIndex!)[0];
  assert.equal(doc.revision, before.revision);
  updateMapLayer(doc, map.id, map.layers[0].id, { locked: true }); store.save(doc.id, doc.revision, doc, 'khóa');
  await assert.rejects(paint({ rows: ['#'] }), /đang khóa/);
});
