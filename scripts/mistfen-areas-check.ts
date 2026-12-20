// T17A3: what the Unity run of the stage needs, from the newest T17 draft, which it only reads. Writes to its unity-in:
// the packages of both areas, the areas as Studio draws them from several camera places by day, night and in the rain, and
// small packages with one wrong door each in broken/, named after the error the importer must give.
//   node scripts/mistfen-areas-check.ts [--cache .cache/t17]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { parseArgs } from 'node:util';
import { encodePng } from '../src/node/studio/png.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { productionCatalog, productionRequest } from '../src/node/studio/production-worker.ts';
import { zipFiles } from '../src/node/studio/zip.ts';
import { wireParse } from '../src/studio/pixel/model.ts';
import { Img } from '../src/studio/raster.ts';
import { nightScenePreview, renderSceneFrame, sceneFrameIndices, type ScenePreview } from '../src/studio/scene-preview.ts';
import { unzipTestStored } from '../test/fixtures/image-assertions.ts';

const { values } = parseArgs({ options: { cache: { type: 'string', default: '.cache/t17' } } });
const draft = readdirSync(values.cache).filter(n => n.startsWith('draft-')).map(n => `${values.cache}/${n}`).sort((a, b) => statSync(a).mtimeMs - statSync(b).mtimeMs).at(-1);
assert.ok(draft, 'Chạy node scripts/mistfen-areas.ts trước');
const out = `${values.cache}/unity-in/`;
rmSync(out, { recursive: true, force: true });
mkdirSync(out + 'broken', { recursive: true });

/** What the camera sees of a whole area. */
function window320(whole: Img, left: number): Img {
  const seen = new Img(320, whole.h);
  for (let y = 0; y < whole.h; y++) seen.data.set(whole.data.subarray(y * whole.w + left, y * whole.w + left + 320), y * 320);
  return seen;
}

const root = mkdtempSync(`${tmpdir()}/mistfen-areas-`);
try {
  // Approving everything in a copy is what lets Studio draw a scene of a draft.
  cpSync(draft, root, { recursive: true });
  const store = new PixelStore(root), id = readdirSync(root, { withFileTypes: true }).find(e => e.isDirectory())!.name, doc = store.load(id);
  const draftRevision = doc.revision, areas = ['area-1', 'area-2'];
  for (const area of areas) writeFileSync(`${out}${area}.zip`, productionRequest({ mode: 'production', operation: 'unity-package', root, projectId: id, revision: draftRevision, collectionId: 'village', sceneId: area, draft: true }).data);

  const facts = productionCatalog(doc);
  for (const row of doc.studio!.production!.assets) row.approved = facts.assets[row.assetId].stamp;
  const { revision } = store.save(id, doc.revision, doc);
  const cameras: Record<string, number[]> = {};
  for (const area of areas) {
    const day = wireParse(Buffer.from(productionRequest({ mode: 'production', operation: 'scene', root, projectId: id, revision, sceneId: area }).data).toString()) as ScenePreview;
    const night = nightScenePreview(day), still = sceneFrameIndices(day, 0), last = day.width - 320;
    cameras[area] = [0, 101, 202, 303, 404, last].filter(x => x <= last);
    for (const cameraX of cameras[area])
      for (const [label, scene, view] of [['day', day, {}], ['night', night, { night: true }], ['rain', day, { rain: true }]] as const)
        writeFileSync(`${out}${area}-${cameraX}-${label}.png`, encodePng(window320(renderSceneFrame(scene, still, { cameraX, ...view }), cameraX)));
  }
  writeFileSync(out + 'areas-expected.json', JSON.stringify({ areas: areas.map(area => ({ area, cameras: cameras[area] })) }));
  console.log(`${draft}: ${areas.map(a => `${a} ${cameras[a].length} chỗ máy quay`).join(', ')}`);
} finally { rmSync(root, { recursive: true, force: true }); }

// Only a door and the key: enough for the reader to look at the link.
const files = unzipTestStored(readFileSync(out + 'area-1.zip')), whole = JSON.parse(files['unity-package.json'].toString());
type Instance = { id: string; kind: string; link?: { map?: string; to?: string; item?: string } };
function broke(name: string, spoil: (door: Instance) => void) {
  const m = structuredClone(whole), keep = ['door', 'mistfen-key', 'mistfen-icon-key', 'mistfen-ui-panel'];
  const data = Object.fromEntries(Object.entries(files).filter(([path]) => keep.some(p => path.startsWith(`props/${p}/`))));
  const door: Instance = m.instances.find((i: Instance) => i.link);
  Object.assign(m, { packageId: 'broken-draft', map: '', characters: [], structures: [], backdrop: [], props: m.props.filter((p: { id: string }) => keep.includes(p.id)), instances: [door] });
  delete m.sounds; delete m.cues;
  spoil(door);
  m.fileHashes = Object.fromEntries(Object.entries(data).map(([path, bytes]) => [path, createHash('sha256').update(bytes).digest('hex')]));
  writeFileSync(`${out}broken/${name}.zip`, zipFiles([{ path: 'unity-package.json', data: Buffer.from(JSON.stringify(m)) }, ...Object.entries(data).map(([path, bytes]) => ({ path, data: bytes }))]));
}
broke('good', () => {});
broke('INVALID_DOOR_LINK', door => { delete door.link!.to; });
broke('INVALID_DOOR_ITEM', door => { door.link!.item = 'mistfen-ui-panel'; });
console.log(`${readdirSync(out + 'broken').length} gói nhỏ để thử bộ nhập`);
