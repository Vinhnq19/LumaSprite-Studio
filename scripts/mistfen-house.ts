import { buildMistfenProp, mistfenProps, housePalette as P, grid, block } from '../src/studio/mistfen-props.ts';
import { productionCatalog, productionRequest } from '../src/node/studio/production-worker.ts';
import { emptyProduction, type ScenePlacement } from '../src/studio/production.ts';
import { zipFiles } from '../src/node/studio/zip.ts';
import { terrainSlot } from '../src/studio/terrain.ts';
import { mkdirSync, writeFileSync, readFileSync, mkdtempSync } from 'node:fs';
import assert from 'node:assert/strict';
import { Img } from '../src/studio/raster.ts';
import { paste, mistfenPieces, groundTile } from './mistfen-art.ts';
import { mistfenProject } from './mistfen-terrain.ts';
import { encodePng } from '../src/node/studio/png.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { newAsset, celFor, composite } from '../src/studio/pixel/model.ts';
import {
  registerTileset,
  setTileCollision,
  setTileFloor,
  setTileAttributes,
  createMap,
  getMap,
  addMapLayer,
  MapStroke,
  saveMapStamp,
  updateMapLayer,
} from '../src/studio/map-commands.ts';
import { renderMapCells } from '../src/studio/tilemap-render.ts';

// One authored 16 px kit, two stamped maps, a local review and a draft Unity package per scene.
const doc = mistfenProject(),
  dir = 'out/review/t16c/';
mkdirSync(dir, { recursive: true });
mkdirSync('.cache/t16c/unity-in', { recursive: true });
doc.name = 'Mistfen · Nhà sàn A · Nháp';
const urls: Record<string, string> = {};
function png(name: string, img: Img) {
  const bytes = encodePng(img);
  writeFileSync(dir + name + '.png', bytes);
  urls[name] = 'data:image/png;base64,' + bytes.toString('base64');
}
const cut = (src: Img, x: number, y: number, w = 16, h = 16) => {
  const img = new Img(w, h);
  paste(img, src, -x, -y);
  return img;
};
const flip = (src: Img) => {
  const img = new Img(src.w, src.h);
  paste(img, src, 0, 0, true);
  return img;
};
const pieces = Object.fromEntries(mistfenPieces().map((p) => [p.name, p.img]));
const tiles: Record<string, Img> = {};
function tile(id: string, rows = '', base?: Img) {
  const img = base ? cut(base, 0, 0) : new Img(16, 16);
  if (rows) grid(img, 0, 0, rows);
  tiles[id] = img;
  return img;
}
const boards = tile(
  'boards',
  `
  7666655j7666655j 7667655j7666655j 7667655j7666655j 7666655j7665655j
  7666655j7665655j 7666655j7665655j 7656655j7666655j 7656655j7666655j
  7656655j7667655j 7666655j7667655j 7666655j7667655j 7666655j7666655j
  7666655j7666655j 7666655j7666655j 7665655j7666655j 7665655j7666655j`,
);
tile(
  'knots',
  `..............5. ......5......... ....55.......... ...55........... ...5............
 .6555........... .65K5......77... ..655......77... ...5............ ...5............`,
  boards,
);
const edge = tile('edge-l', '', boards);
block(edge, 0, 0, 'K87765K', 16);
grid(edge, 1, 5, '7766 7766 7666 7665');
tiles['edge-r'] = flip(edge);
const beam = tile('beam', '', boards);
grid(
  beam,
  0,
  0,
  `KKKKKKKKKKKKKKKK 8888878888887788 7777777667777777 6666776666666666
5555555555555555 KKKKKKKKKKKKKKKK jjjjjjjjjjjjjjjj`,
);
const lintel = tile('jamb-l', '', boards);
block(lintel, 10, 0, 'K8765K', 16);
grid(lintel, 10, 2, 'K5555K K7876K K6565K K5555K');
tiles['jamb-r'] = flip(lintel);
const roof = tile(
  'slope-l',
  `
...............K ..............K4 .............K43 ............K433
...........K4332 ..........K33221 .........K43221i ........K43321io
.......K43221ioo ......K33221iooo .....K43221iooon ....K432221iooon
...K433221iooonn ..K332211iooonnm .K43221ioooonnmm K43221ioooonnmmm`,
);
tiles['slope-r'] = flip(roof);
const skirt = tile(
  'straw-l',
  `
43221ioooonnmmmK 3221iooononmmmKj 221ioooonnmmmKjj 11ioooonnmmmKjj5
ioooonnnmmmKjj55 oooonnnmmmKjj555 ooonnnmmmKjj5555 oonnnmmmKjj5555j
onnnmmmKjj55555j nnnmmmKjj666655j nnmmmKjj7666655j nmmmKjj57666655j
mmmKjj557666655j mmKjj6557666655j mKjj66557666655j Kjj666557666655j`,
);
tiles['straw-r'] = flip(skirt);
const fringe = tile('eave-l', '', roof);
grid(fringe, 0, 13, '..K33tttiooononm .K32ttiioonononm K321oiooonnonmnK');
tiles['eave-r'] = flip(fringe);
const tail = tile(
  'fringe-l',
  `
K21ioooononnmnK. K1oooonnmonmmK.. KioonnonmnnmK... KoonnnonmnmK....
KonnmnnmKmK..... .KnnmKmK.K...... .KnmK.K......... ..KmK...........
..K.K...........`,
);
tiles['fringe-r'] = flip(tail);
const moss = tile('moss');
grid(
  moss,
  0,
  0,
  `...44333322..... ..4332333221.... .33221332211.... 2211.1221..1.... 1....111...1.... .....21......... .....1..........`,
);
tile('moss-b', '', flip(moss));
const ridge = tile('ridge-l', '', roof);
grid(
  ridge,
  5,
  1,
  `..KKK ..K87K .K8876K ..K7765K ...K7765K ....K7765K .....K7onmK ......Kniom ......Kmonm .....K65mnK ....K655KK ...K655K ..K655K ..KKKK`,
);
tiles['ridge-r'] = flip(ridge);
for (const state of ['glow', 'open', 'shut']) {
  const w = new Img(32, 32);
  block(w, 0, 0, 'K8765K' + 'j'.repeat(20) + 'K7655K', 32);
  for (const x of [6, 17]) {
    block(w, x, 5, state === 'glow' ? 'FGGGGGGGG' : state === 'open' ? 'Kjjjjjjjj' : '787657765', 22);
    if (state === 'glow') grid(w, x, 5, 'EFFFFFFFF FGGGGGGGG GGGHHHHGG');
    if (state === 'shut') for (let i = 0; i < 9; i++) block(w, x + i, 23 - i * 2, '5', 3);
  }
  for (const y of [0, 27]) grid(w, 0, y, ['K', '8', '7', '6', 'K'].map((k) => k.repeat(32)).join(' '));
  block(w, 5, 15, 'K'.repeat(22), 2);
  for (let i = 0; i < 4; i++) tiles[state + i] = cut(w, (i % 2) * 16, (i >> 1) * 16);
  png(state, w);
}
for (const k of ['dock', 'dock-post', 'post', 'post-under']) tiles[k] = pieces[k];
const wet = tile('wet', '', pieces.post);
for (let y = 10; y < 16; y++) for (let x = 0; x < 16; x++) wet.set(x, y, pieces['post-water'].get(x, y));
const step = tile('step');
paste(step, pieces.dock, 0, 8);
const rail = tile(
  'rail',
  `
KKKKKKKKKKKKKKKK 8888877778888887 7777666677777766 6666666666666666 KKKKKKKKKKKKKKKK`,
);
grid(rail, 0, 12, 'KKKKKKKKKKKKKKKK 7777777777777777 6666666666666666 KKKKKKKKKKKKKKKK');
const upright = tile('pillar');
block(upright, 4, 0, 'K877665K', 16);
grid(upright, 4, 3, 'K555555K K777776K K68K665K K666655K K555555K');
tile('rail-post', '', rail);
paste(tiles['rail-post'], upright, 0, 0);
const net = tile(
  'net-l',
  `..KKK........... ..KonK.......... ..KmnKK......... ...KonmKK.......
 ...KmnonmKK..... ...Km.KKoonKKKKK ...Kn..Kmnmoonno ...Kn..Km.KnmmKn
 ....Kn.Kn.Km..Km ....KnoKn.Kn..Kn .....KmonKKm..Km ......KmonnnKKKn
 .......KKmoononn .........KKKmmmm ............KKKK`,
);
tiles['net-r'] = flip(net);
for (const side of ['l', 'r']) {
  const e = tile('cap-' + side, '', upright);
  paste(e, tiles['fringe-' + side], 0, 0);
}
const riser = tile('riser');
grid(
  riser,
  0,
  8,
  'KKKKKKKKKKKKKKKK 8888788888878888 7777667777776777 6666656666665666 5555555555555555 KKKKKKKKKKKKKKKK K765K......K765K K765K......K765K',
);
const landing = tile('landing', '', pieces.dock);
block(landing, 0, 7, 'K765K......K765K', 9);
const names = Object.keys(tiles),
  id = (s: string) => {
    assert(tiles[s], s);
    return names.indexOf(s) + 1;
  };
assert(names.length <= 48);
const atlas = new Img(128, 96);
names.forEach((k, i) => paste(atlas, tiles[k], 16 * (i % 8), 16 * (i >> 3)));
png('house', atlas);
const set = 'mistfen-house',
  asset = newAsset(set, 128, 96);
asset.palette = Object.values(P);
celFor(asset, asset.layers[0].id, asset.frames[0].id, true)!.data!.set(atlas.data);
doc.assets.push(asset);
registerTileset(doc, asset.id, asset.frames[0].id, 16, 'Nhà sàn', set, { group: 'mistfen' });
for (const k of names) {
  setTileAttributes(doc, set, id(k), { piece: k, ...(k.startsWith('dock') || k === 'step' ? { surface: 'wood' } : {}) });
  setTileCollision(
    doc,
    set,
    id(k),
    k === 'step' || k.startsWith('dock') ? 'solid' : k === 'riser' || k === 'landing' ? 'one-way' : 'empty',
  );
  if (k === 'step' || k === 'riser') setTileFloor(doc, set, id(k), [8, 8]);
}
console.log(names.length, 'tiles');

const props: Record<string, Img[]> = {};
const zones = new Map<string,{x:number;y:number;w:number;h:number}>();
for (const key of mistfenProps) {
  const a = buildMistfenProp(key);
  doc.assets.push(a);
  const zone = a.metadata.states?.[0].interaction;
  if (zone) zones.set(key, zone);
  props[key] = a.frames.map((f, i) => {
    const im = composite(a, f.id);
    png(key + i, im);
    return im;
  });
}
const sources = JSON.parse(readFileSync('out/review/t14/sources.json', 'utf8'));
const sky = new Img(320, 208);
sky.data.fill(0xc3d6deff);
for (const [row, tint, shift] of [
  [62, 0xadc5cfff, 0],
  [110, 0x91aebaff, 23],
]) {
  const ghost = new Img(
    64,
    96,
    props.tree[0].data.map((c) => (c ? tint : 0)),
  );
  for (const [x, y] of [
    [-21, -39],
    [22, -23],
    [63, -8],
    [146, -22],
    [201, -11],
    [252, -37],
    [293, -7],
  ])
    paste(sky, ghost, x + shift, row + y, x % 2 === 0);
  sky.data.fill(tint, (row + 48) * 320);
}
sky.data.fill(0x83a8b4ff, 320 * 164);
png('mistfen', sky);
const layouts = [];
for (const r of [5, 6]) {
  const map = 'house-' + r,
    L = 10 - r,
    R = 9 + r;
  createMap(doc, set, map, 20, 13, map);
  const base = getMap(doc, map).layers[0].id;
  updateMapLayer(doc, map, base, { name: 'Kết cấu', mode: 'regular' });
  const front = addMapLayer(doc, map, set, 'Hiên', { mode: 'regular', drawClass: 'overhead', collision: false });
  const backGrid = new Array(260).fill(0),
    frontGrid = backGrid.slice();
  const put = (x: number, y: number, k: string, over = false) => ((over ? frontGrid : backGrid)[y * 20 + x] = id(k));
  for (let y = 6 - r; y < 6; y++) {
    const x = L + 5 - y;
    for (let u = x + 1; u < 19 - x; u++) put(u, y, (u + y) % 3 ? 'boards' : 'knots');
    for (const side of ['l', 'r']) {
      const u = side === 'l' ? x : 19 - x;
      put(u, y, (y === 6 - r ? 'ridge-' : y === 5 ? 'eave-' : 'slope-') + side);
      if (y > 6 - r) put(side === 'l' ? u + 1 : u - 1, y, 'straw-' + side);
      if (y === 5) put(u, 6, 'cap-' + side, true);
    }
  }
  for (let u = 8; u <= 11; u++) put(u, 5, 'beam');
  for (let x = L + 1; x < R; x++) {
    put(x, 6, 'beam');
    for (let y = 7; y < 10; y++) put(x, y, x === L + 1 ? 'edge-l' : x === R - 1 ? 'edge-r' : (x + y) % 3 ? 'boards' : 'knots');
  }
  for (const side of ['l', 'r']) {
    const left = side === 'l';
    if (r === 6) put(left ? L + 1 : R - 1, 6, 'straw-' + side, true);
    put(left ? 9 : 10, 5, 'net-' + side, true);
    for (let y = 6; y < 10; y++) {
      put(left ? 8 : 11, y, 'jamb-' + side);
      backGrid[y * 20 + (left ? 9 : 10)] = 0;
    }
    const win = left ? 6 : 12,
      state = r === 5 ? 'glow' : left ? 'shut' : 'open';
    for (let i = 0; i < 4; i++) put(win + (i % 2), 6 + (i >> 1), state + i);
    const col = left ? L : R;
    for (let y = 7; y < 10; y++) put(col, y, y === 9 ? 'rail-post' : 'pillar', true);
    put(left ? L - 1 : R + 1, 10, 'step');
    put(left ? L + 1 : R - 1, 9, 'rail', true);
    if (r === 6) put(left ? L + 2 : R - 2, 9, 'rail-post', true);
    put(left ? L + 2 : R - 2, 4, left ? 'moss' : 'moss-b', true);
  }
  for (let x = L; x <= R; x++) {
    const post = [L, L + 3, R - 3, R].includes(x);
    put(x, 10, post ? 'dock-post' : 'dock');
    if (post) {
      put(x, 11, 'wet');
      put(x, 12, 'post-under');
    }
  }
  if (r === 5) {
    put(13, 9, 'landing');
    put(14, 9, 'riser');
    frontGrid[9 * 20 + 13] = 0;
    put(14, 9, 'pillar', true);
  }
  for (const [layer, arr, title] of [
    [base, backGrid, 'Nhà'],
    [front, frontGrid, 'Hiên'],
  ] as const) {
    const stroke = new MapStroke(doc, map, layer);
    arr.forEach((v, i) => {
      if (v) stroke.set(i % 20, Math.floor(i / 20), v, false);
    });
    stroke.commit();
    saveMapStamp(doc, map, {
      name: title + ' ' + r,
      tilesetId: set,
      w: 2 * r + 2,
      h: 13,
      tiles: arr.filter((_, i) => i % 20 >= L - 1 && i % 20 <= R + 1),
    });
  }
  const scene = new Img(320, 208);
  paste(scene, sky, 0, 0);
  for (let x = 0; x < 20; x++) {
    const land = x < L || x > R;
    paste(scene, land ? groundTile('grass', 110) : pieces[x % 2 ? 'water-top' : 'water-top-b'], x * 16, 176);
    paste(scene, land ? groundTile('grass', 255) : pieces['water-body'], x * 16, 192);
  }
  for (const x of [L + 1, R - 2]) {
    paste(scene, pieces.reed, x * 16, 176);
    paste(scene, pieces['reed-top'], x * 16, 160);
  }
  const layers = getMap(doc, map).layers;
  layers[1].visible = false;
  paste(scene, renderMapCells(doc, map), 0, 0);
  layers[0].visible = false;
  layers[1].visible = true;
  const over = renderMapCells(doc, map);
  layers[0].visible = true;
  const large = r === 6;
  paste(scene, props.tree[0], large ? 256 : 0, 80);
  paste(scene, props.sign[0], large ? 24 : 270, 144);
  const lamp = large ? 80 : 208,
    chest = large ? 111 : 112,
    barrel = large ? 185 : 184,
    lampY = large ? 112 : 96;
  paste(scene, props.barrel[0], barrel, 136);
  paste(over, props.bush[0], large ? 278 : 12, 160);
  paste(over, props.bush[1], large ? 2 : 288, 160);
  const actors = new Img(320, 208);
  for (const [clip, x, foot, f] of [
    ['Ranger/Idle', large ? 56 : 64, 168, false],
    ['Knight/Idle', large ? 265 : 250, 168, true],
  ] as const) {
    const s = sources[clip],
      [w, h] = s.motion.canvas,
      [px, py] = s.motion.pivot;
    paste(actors, new Img(w, h, Uint32Array.from(s.pixels[0])), x - (f ? w - 1 - px : px), foot - py - 1, f);
  }
  const hit = new Img(320, 208);
  for (let x = 0; x < 320; x++) {
    const tile = x >> 4;
    const floor = tile < L - 1 || tile > R + 1 ? 176 : tile === L - 1 || tile === R + 1 ? 168 : 160;
    hit.set(x, floor, 0x53ffcdff);
    if (!large && x >= 208 && x < 240) hit.set(x, x < 224 ? 144 : 152, 0x53ffcdff);
    if (x >= barrel && x < barrel + 24) hit.set(x, 136, 0x53ffcdff);
    if (x > 0) {
      const prev = [160, 168, 176].find((y) => hit.get(x - 1, y));
      if (prev) assert(Math.abs(prev - floor) <= 8);
    }
  }
  for (const [key, left, top] of [
    ['door', 144, 96],
    ['chest', chest, 128],
    ['lamp', lamp, lampY],
    ['sign', large ? 24 : 270, 144],
  ] as const) {
    const zone = zones.get(key)!;
    const x = left + zone.x, y = top + zone.y, {w,h} = zone;
    for (let u = 0; u < w; u++) {
      hit.set(x + u, y, P.G);
      hit.set(x + u, y + h - 1, P.G);
    }
    for (let v = 0; v < h; v++) {
      hit.set(x, y + v, P.G);
      hit.set(x + w - 1, y + v, P.G);
    }
  }
  for (const [key, img] of Object.entries({ scene, over, actors, hit })) png(key + r, img);
  const preview = cut(scene, 0, 0, 320, 208);
  paste(preview, props.door[large ? 2 : 0], 144, 96);
  paste(preview, props.chest[large ? 2 : 0], chest, 128);
  paste(preview, props.lamp[1], lamp, lampY);
  paste(preview, actors, 0, 0);
  paste(preview, over, 0, 0);
  png('preview' + r, preview);
  const bank = addMapLayer(doc, map, 'mistfen-grass', 'Bờ', { mode: 'regular' });
  const water = addMapLayer(doc, map, 'mistfen-pieces', 'Nước', { mode: 'regular', collision: false });
  const bankStroke = new MapStroke(doc, map, bank);
  for (let x = 0; x < 20; x++)
    if (x < L || x > R) {
      bankStroke.set(x, 11, terrainSlot(110) + 1, false);
      bankStroke.set(x, 12, terrainSlot(255) + 1, false);
    }
  bankStroke.commit();
  const pool = new MapStroke(doc, map, water);
  for (let x = L; x <= R; x++) {
    pool.set(x, 11, mistfenPieces().findIndex((p) => p.name === 'water-top') + 1, false);
    pool.set(x, 12, mistfenPieces().findIndex((p) => p.name === 'water-body') + 1, false);
  }
  pool.commit();
  const list = getMap(doc, map).layers;
  list.unshift(...list.splice(2));
  layouts.push({ r, lamp, lampY, chest, barrel });
}
const root = mkdtempSync('.cache/t16c/draft-'),
  store = new PixelStore(root);
const saved = store.load(store.create(doc.name, 16, 16, 0, doc).id, true);
for (const res of Object.values(saved.studio!.resources!))
  if (res.blob) res.data = store.resourceStore(saved.id).read({ ...res, blob: res.blob });
for (const map of ['house-5', 'house-6']) {
  assert.deepEqual(renderMapCells(saved, map).data, renderMapCells(doc, map).data);
}
for (const a of doc.assets) {
  const b = saved.assets.find((t) => t.id === a.id)!;
  for (const f of a.frames) assert.deepEqual(composite(a, f.id).data, composite(b, f.id).data);
}
console.log(root, saved.assets.length, 'assets roundtrip');
writeFileSync(
  dir + 'index.html',
  readFileSync('scripts/mistfen-house.html', 'utf8')
    .replace('LAYOUTS', JSON.stringify(layouts))
    .replace('const layouts=', 'const imagesById=' + JSON.stringify(urls) + ';const layouts=')
    .replace("im.src=k+'.png'", 'im.src=imagesById[k]')
    .replace('src="house.png"', 'src="' + urls.house + '"'),
);
// Refresh the review without replacing the saved project, its IDs or the packages used for a play test.
if (process.argv.includes('--review-only')) process.exit(0);
const facts = productionCatalog(saved);
const ids = ['mistfen-grass', 'mistfen-mud', 'mistfen-pieces', set, ...mistfenProps];
const assets = saved.assets.map((a, i) => ({
  assetId: a.id,
  kind: i < 4 ? ('tileset' as const) : ('prop' as const),
  profileId: null,
  approved: null,
  exportId: ids[i],
  ppu: 32,
  origin: { source: 'LumaSprite', author: '', license: 'unknown' as const, note: 'Mistfen T16C' },
}));
const scenes = layouts.map(({ r, lamp, lampY, chest, barrel }) => {
  const mapId = 'house-' + r;
  function place(key: string, x: number, y: number, frame = 0, front = false, suffix = ''): ScenePlacement {
    const a = saved.assets[ids.indexOf(key)];
    return {
      id: key + suffix,
      assetId: a.id,
      x: x + a.w / 2,
      y,
      stamp: facts.assets[a.id].stamp,
      tagId: a.tags[frame].id,
      front,
    };
  }
  return {
    id: mapId,
    name: mapId,
    mapId,
    mapSha256: facts.maps[mapId],
    placements: [
      place('tree', r === 5 ? 0 : 256, 176),
      place('sign', r === 5 ? 270 : 24, 176),
      place('door', 144, 160),
      place('barrel', barrel, 160),
      place('chest', chest, 160),
      place('lamp', lamp, lampY + 48, 1),
      place('bush', r === 5 ? 12 : 278, 176, 0, true),
      place('bush', r === 5 ? 288 : 2, 176, 1, true, '-2'),
    ],
  };
});
saved.studio!.production = {
  ...emptyProduction(),
  assets,
  scenes,
  collections: [{ id: 'village', name: 'Mistfen', exportId: 'village', profileId: null, assets: assets.map((a) => a.assetId) }],
};
const stored = store.save(saved.id, saved.revision, saved);
for (const scene of scenes) {
  const pkg = productionRequest({
    mode: 'production',
    operation: 'unity-package',
    root,
    projectId: stored.id,
    revision: stored.revision,
    collectionId: 'village',
    sceneId: scene.id,
    draft: true,
  });
  writeFileSync('.cache/t16c/unity-in/' + scene.id + '.zip', pkg.data);
}
writeFileSync(dir + 'studio.zip', zipFiles(store.backupFiles(saved.id)));
