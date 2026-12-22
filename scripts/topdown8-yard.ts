// A small test yard for a top-down character: grass, a cliff wall, a pond, a chest, a barrel and a tree, in one Unity package.
// integrations/unity/run-topdown.ps1 walks the character through it. Works in its own folder, never in projects/.
//   node scripts/topdown8-yard.ts <build folder> --id courier [--out .cache/t25]
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { productionCatalog, productionRequest } from '../src/node/studio/production-worker.ts';
import { addMapLayer, createMap, MapStroke, registerTileset } from '../src/studio/map-commands.ts';
import { buildRpgPropAsset } from '../src/studio/rpg-props.ts';
import { buildBiomeAsset, type TerrainBiomeId } from '../src/studio/terrain-biomes.ts';
import { topdownAsset, topdownDocument } from './topdown8-studio.ts';

const { positionals: [folder], values } = parseArgs({ allowPositionals: true, options: { id: { type: 'string', default: 'courier' }, out: { type: 'string', default: '.cache/t25' } } });
const root = join(values.out, 'yard'), MAP = 'yard-map';
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });
const hero = topdownAsset(folder, 'Courier'), doc = topdownDocument(hero, values.id, 'test'), production = doc.studio!.production!;

const tiles = (id: TerrainBiomeId) => {
  const { asset, generated } = buildBiomeAsset(id, { tileSize: 16, seed: 11 });
  doc.assets.push(asset);
  return registerTileset(doc, asset.id, asset.frames[0].id, 16, id, id, { group: generated.group, lapPx: generated.lapPx });
};
const grass = tiles('grass-overhang'), cliff = tiles('cliff-plateau'), water = tiles('water-foam');
createMap(doc, grass, 'Sân thử', 20, 14, MAP);
const ground = doc.studio!.mapIndex![MAP].layers[0];
ground.collision = false; ground.drawClass = 'floor';
const pond = addMapLayer(doc, MAP, water, 'Ao', { mode: 'autotile', collision: true, drawClass: 'floor' });
const wall = addMapLayer(doc, MAP, cliff, 'Vách', { mode: 'autotile', collision: true, drawClass: 'floor' });
const fill = (layer: string, x0: number, y0: number, x1: number, y1: number) => {
  const stroke = new MapStroke(doc, MAP, layer);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) stroke.set(x, y, 1, true);
  stroke.commit();
};
fill(ground.id, 0, 0, 19, 13);
fill(wall, 0, 0, 19, 3);      // the north wall ends at y 64, tall enough for a head in front of it
fill(pond, 14, 8, 17, 10);    // the pond covers x 224-288, y 128-176

const props = ([['treasure-chest', 96, 144], ['wooden-barrel', 144, 144], ['round-tree', 48, 144]] as const).map(([id, x, y]) => {
  const asset = buildRpgPropAsset(id, { name: id });
  doc.assets.push(asset);
  production.assets.push({ assetId: asset.id, kind: 'prop', profileId: null, approved: null, exportId: id, ppu: 32 });
  production.collections[0].assets.push(asset.id);
  return { asset, id, x, y };
});

const store = new PixelStore(root), first = store.create('Sân thử', 1, 1, 0, doc), facts = productionCatalog(first);
first.studio!.production!.scenes.push({ id: 'yard', name: 'Sân', mapId: MAP, mapSha256: facts.maps[MAP],
  placements: props.map(p => ({ id: p.id + '-1', assetId: p.asset.id, tagId: null, x: p.x, y: p.y, stamp: facts.assets[p.asset.id].stamp })) });
const saved = store.save(first.id, first.revision, first);
const result = productionRequest({ mode: 'production', operation: 'unity-package', root, projectId: saved.id, revision: saved.revision, collectionId: 'topdown', sceneId: 'yard', draft: true });
writeFileSync(join(values.out, 'yard.zip'), result.data);
console.log(`${join(values.out, 'yard.zip')}: bản đồ 320×224 px, ${props.length} đạo cụ`);
