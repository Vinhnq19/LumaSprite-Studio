// T16A end to end: builds a fresh project in .cache/t16a/, drives the BUILT Studio server over HTTP and checks what it exports.
// Also writes the six ZIPs and expect.json that integrations/unity/run-collection-links.ps1 imports into a real Unity project.
// Run `npm run build` first. The "old project" is written by the source code as it was before T16A, taken from git.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import type { UnityPackageManifest } from '../src/node/studio/unity-export.ts';
import { applyLibraryVersion } from '../src/studio/asset-library.ts';
import { createMap, MapStroke, registerTileset } from '../src/studio/map-commands.ts';
import { celFor, deleteFrames, duplicateFrame, newAsset, newDocument, uid, wireParse, wireStringify, type PixelAsset, type PixelDocument } from '../src/studio/pixel/model.ts';
import { buildStarterAsset } from '../src/studio/pixel/starter-kits.ts';
import { emptyProduction, withExportIds, type ProductionCatalog } from '../src/studio/production.ts';
import { buildRpgPropAsset } from '../src/studio/rpg-props.ts';
import { buildBiomeAsset } from '../src/studio/terrain-biomes.ts';
import { unzipTestStored } from '../test/fixtures/image-assertions.ts';

const { serveStudio } = await import(new URL('../dist/node/studio/server.js', import.meta.url).href) as typeof import('../src/node/studio/server.ts');
const beforeT16A = 'e72a8a1', base = resolve('.cache/t16a'), root = join(base, 'project'), links = join(base, 'unity-links'), oldCode = join(base, 'old-code');
for (const dir of [root, links, oldCode]) { rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); }

const results: { check: string; state: 'PASS' | 'FAIL'; evidence: string }[] = [];
function check(name: string, ok: boolean, evidence: string): void {
  results.push({ check: name, state: ok ? 'PASS' : 'FAIL', evidence });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} · ${evidence}`);
}
const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');

const app = await serveStudio(root, { port: 0, uiDir: resolve('dist/studio') });
const api = new URL('/api/pixel/projects', app.url).href;
try {
  const send = async (path: string, method = 'GET', body?: unknown) => {
    const res = await fetch(api + path, { method, ...(body !== undefined && { body: wireStringify(body), headers: { 'content-type': 'application/json', origin: new URL(app.url).origin } }) });
    return { status: res.status, name: res.headers.get('content-disposition') ?? '', data: Buffer.from(await res.arrayBuffer()) };
  };
  const ok = async (path: string, method?: string, body?: unknown) => {
    const res = await send(path, method, body);
    if (res.status >= 300) throw Error(`${method ?? 'GET'} ${path}: ${res.status} ${res.data.toString().slice(0, 400)}`);
    return res;
  };
  const collectionId = 'side-view', sceneId = 'yard', mapId = 'yard-map';
  let id = '';
  const load = () => new PixelStore(root).load(id, true);
  const save = async (doc: PixelDocument) => { await ok('/' + id, 'PUT', { revision: load().revision, document: doc }); };
  const production = (operation: string, extra: Record<string, string> = {}) =>
    `/${id}/production?${new URLSearchParams({ operation, revision: String(load().revision), ...extra })}`;
  const target = { collectionId, sceneId };
  const catalog = async () => wireParse((await ok(production('catalog'))).data.toString()) as ProductionCatalog;

  // The small project: a chest, the Ranger, an unrelated sprite and one map.
  const seed = newDocument('T16A', 32, 32), chest = buildRpgPropAsset('treasure-chest', { name: 'Rương báu' }), ranger = buildStarterAsset('ranger-96-side');
  ranger.name = 'Forest Ranger';
  const unrelated = newAsset('Ngoài gói', 16, 16, 0x336699ff), ground = buildBiomeAsset('grass-overhang', { tileSize: 16, seed: 11 });
  seed.assets = [chest, ranger, unrelated, ground.asset];
  const tileset = registerTileset(seed, ground.asset.id, ground.asset.frames[0].id, 16, 'Cỏ', 'grass', { group: ground.generated.group, lapPx: ground.generated.lapPx });
  createMap(seed, tileset, 'Sân nhỏ', 20, 12, mapId);
  const stroke = new MapStroke(seed, mapId, seed.studio!.mapIndex![mapId].layers[0].id);
  for (let x = 0; x < 20; x++) for (let y = 8; y < 12; y++) stroke.set(x, y, 1, true);
  stroke.commit();
  id = (wireParse((await ok('', 'POST', { name: seed.name, w: 32, h: 32, background: 0, document: seed })).data.toString()) as PixelDocument).id;

  /** Approves the listed assets as they are now and points the scene at the current content. */
  const approve = async (ids: string[]) => {
    const doc = load(), facts = await catalog(), data = doc.studio!.production!;
    for (const assetId of ids) {
      const row = data.assets.find(a => a.assetId === assetId), approved = facts.assets[assetId].stamp;
      if (row) row.approved = approved; else data.assets.push({ assetId, kind: assetId === ranger.id ? 'character' : assetId === ground.asset.id ? 'tileset' : 'prop', profileId: null, approved });
    }
    for (const placement of data.scenes[0].placements) placement.stamp = facts.assets[placement.assetId].stamp;
    data.scenes[0].mapSha256 = facts.maps[mapId];
    await save(doc);
  };
  const setup = load(), facts = await catalog();
  setup.studio!.production = { ...emptyProduction(), collections: [{ id: collectionId, name: 'Sân rương', profileId: null, assets: [chest.id, ranger.id] }],
    scenes: [{ id: sceneId, name: 'Sân', mapId, mapSha256: facts.maps[mapId], placements: [
      { id: 'chest-1', assetId: chest.id, tagId: null, x: 200, y: 128, stamp: facts.assets[chest.id].stamp },
      { id: 'hero-1', assetId: ranger.id, tagId: null, x: 80, y: 128, stamp: facts.assets[ranger.id].stamp }] }] };
  await save(setup);
  await approve([chest.id, ranger.id, ground.asset.id]);

  /** What the Export button does: store missing IDs in the project, then download. */
  const exportUnity = async (extra: Record<string, string> = {}) => {
    const ids = JSON.parse((await ok(production('export-ids', target))).data.toString()) as { assetIds: Record<string, string>; collectionExportId: string };
    const doc = load(), before = doc.studio!.production!;
    if (!before.collections[0].exportId || Object.keys(ids.assetIds).some(a => !before.assets.find(row => row.assetId === a)?.exportId)) {
      doc.studio!.production = withExportIds(doc, new Map(Object.entries(ids.assetIds)), collectionId, ids.collectionExportId);
      await save(doc);
    }
    return ok(production('unity-package', { ...target, ...extra }));
  };
  const manifestOf = (zip: Buffer) => JSON.parse(unzipTestStored(zip)['unity-package.json'].toString()) as UnityPackageManifest;
  const shape = (m: UnityPackageManifest) => JSON.stringify([m.packageId, m.props.map(p => [p.id, p.sheet, p.states.map(s => [s.name, s.frames.map(f => f.name)])]),
    m.characters.map(c => [c.id, c.sheet, c.clips.map(s => [s.name, s.frames.map(f => f.name)])])]);

  // 1 and 2: first export, then the same saved project again.
  const first = await exportUnity(), again = await ok(production('unity-package', target)), m1 = manifestOf(first.data);
  writeFileSync(join(links, '1-first.zip'), first.data);
  check('Xuất hai lần giống từng byte', first.data.equals(again.data), `${first.data.length} byte, SHA ${sha(first.data).slice(0, 12)} / ${sha(again.data).slice(0, 12)}`);
  const rangerSource = m1.source!.assets.find(a => a.assetId === ranger.id)!;
  check('Ranger giữ giấy phép chưa rõ', rangerSource.origin.license === 'unknown' && !rangerSource.publishable, rangerSource.reasons.join(' '));

  const rename = load();
  rename.assets.find(a => a.id === chest.id)!.name = 'Hòm gỗ cũ';
  rename.assets.find(a => a.id === ranger.id)!.name = 'Người gác rừng';
  rename.studio!.production!.collections[0].name = 'Bộ đã đổi tên';
  await save(rename);
  const renamed = await exportUnity(), m2 = manifestOf(renamed.data);
  writeFileSync(join(links, '2-renamed.zip'), renamed.data);
  check('Đổi tên giữ mã, đường dẫn và tên khung', shape(m1) === shape(m2) && m2.props[0].name === 'Hòm gỗ cũ', `${m2.packageId}, ${m2.props[0].id}, ${m2.characters[0].id}`);

  // New versions of both assets take the place of the old ones.
  const propFrame = 1, markX = 16, markY = 24, propId = m1.props[0].id, heroId = m1.characters[0].id;
  const paint = (asset: PixelAsset, frame: number, x: number, y: number, ink: number) => {
    const layer = asset.layers.filter(l => l.type === 'image' && l.visible).at(-1)!;
    const cel = celFor(asset, layer.id, asset.frames[frame].id, true)!;
    // The store gives cels with equal content one shared array, so a version must get its own before it is painted.
    cel.data = cel.data!.slice();
    cel.data[y * asset.w + x] = ink;
  };
  let next = load();
  const replace = (oldId: string, change: (asset: PixelAsset) => void) => {
    const copy = { ...structuredClone(next.assets.find(a => a.id === oldId)!), id: uid(), name: 'Phiên bản mới của ' + oldId.slice(0, 4) };
    change(copy);
    next = applyLibraryVersion(next, copy, { versionOf: oldId });
    const data = next.studio!.production!;
    data.collections[0].assets = data.collections[0].assets.map(a => a === oldId ? copy.id : a);
    for (const placement of data.scenes[0].placements) if (placement.assetId === oldId) placement.assetId = copy.id;
    return copy.id;
  };
  const chest2 = replace(chest.id, a => paint(a, propFrame, markX, markY, 0xff00ffff));
  const ranger2 = replace(ranger.id, a => paint(a, 0, 0, 0, 0xff00ffff));
  await save(next);
  await approve([chest2, ranger2]);
  const replaced = await exportUnity(), m3 = manifestOf(replaced.data);
  writeFileSync(join(links, '3-replaced.zip'), replaced.data);
  check('Phiên bản mới giữ mã, đường dẫn và tên khung', shape(m1) === shape(m3) && [chest2, ranger2].every(v2 => m3.source!.assets.some(a => a.assetId === v2 && a.version === 2)) && !replaced.data.equals(renamed.data),
    m3.source!.assets.map(a => `${a.exportId} v${a.version}`).join(', '));

  // 3: which past exports are out of date.
  interface Row { filename: string; stale: boolean; reasons: string[]; sha256: string }
  const history = async () => JSON.parse((await ok(production('exports'))).data.toString()) as Row[] | { records: Row[] };
  const latest = async () => { const value = await history(); return (Array.isArray(value) ? value : value.records)[0]; };
  const edit = async (assetId: string, x: number, y: number) => { const doc = load(); paint(doc.assets.find(a => a.id === assetId)!, 0, x, y, 0x00ff00ff); await save(doc); };
  const fresh = await latest();
  await edit(unrelated.id, 3, 3);
  const afterUnrelated = await latest();
  check('Sửa asset ngoài gói không làm bản xuất cũ đi', fresh.sha256 === sha(replaced.data) && !fresh.stale && !afterUnrelated.stale, `${fresh.filename}, stale=${afterUnrelated.stale}`);
  await edit(chest2, 5, 5);
  const afterChest = await latest();
  check('Sửa một pixel rương làm bản xuất cũ đi', afterChest.stale && afterChest.reasons.length > 0, afterChest.reasons.join(' '));

  const statuses = (await catalog()).assets;
  check('Sửa phiên bản 2 không đụng phiên bản 1', statuses[chest.id].status === 'approved' && statuses[chest2].status === 'stale', `v1 ${statuses[chest.id].status}, v2 ${statuses[chest2].status}`);

  // 4: the edit above left the chest unapproved.
  const blocked = await send(production('unity-package', target)), message = blocked.data.toString(), chestName = load().assets.find(a => a.id === chest2)!.name;
  check('Nháp bị chặn và nêu tên asset', blocked.status === 409 && message.includes(chestName), `${blocked.status} ${message.slice(0, 160)}`);
  // Without a scene nothing but the approval check can refuse the edited chest.
  const alone = await Promise.all((['unity-package', 'package'] as const).map(op => send(production(op, { collectionId }))));
  check('Cả hai loại gói chặn nháp khi không kèm cảnh', alone.every(r => r.status === 409 && r.data.toString().includes(chestName)), alone.map(r => r.status).join(', '));
  const draft = await ok(production('unity-package', { ...target, draft: '1' })), m4 = manifestOf(draft.data);
  writeFileSync(join(links, '4-draft.zip'), draft.data);
  check('Gói nháp có tên và thư mục riêng', m4.draft === true && m4.packageId === `${m1.packageId}-draft` && draft.name.includes(`unity-${m4.packageId}.zip`), draft.name);

  // Frames: one inserted before the linked frame, which also loses its tag, one before the linked clip, and the linked clip's tag renamed.
  const renamedTag = 'sprint', grown = load(), box = grown.assets.find(a => a.id === chest2)!, hero = grown.assets.find(a => a.id === ranger2)!;
  box.tags.find(t => t.name === 'closed')!.to = duplicateFrame(box, box.frames[0].id, 'copy');
  box.tags = box.tags.filter(t => t.name !== 'open');
  duplicateFrame(hero, hero.frames[0].id, 'copy');
  hero.tags.find(t => t.name === 'run')!.name = renamedTag;
  await save(grown);
  await approve([chest2, ranger2]);
  const framesZip = await exportUnity(), m5 = manifestOf(framesZip.data);
  writeFileSync(join(links, '5-frames.zip'), framesZip.data);
  const clipOf = (m: UnityPackageManifest, name: string) => m.characters[0].clips.find(c => c.name === name)!, names = (m: UnityPackageManifest) => clipOf(m, 'run').frames.map(f => f.name).join();
  const boxFrames = m5.props[0].frames!.map(f => f.name);
  check('Chèn khung, gỡ và đổi tên tag giữ tên khung và clip', boxFrames.join() === [0, 2, propFrame].map(n => `${propId}_${n}`).join() && names(m5) === names(m1) && !clipOf(m5, renamedTag),
    `${boxFrames.join(', ')}, tag ${renamedTag} → clip run`);

  // The linked frame is deleted and a new picture lands on exactly its old place in the sheet.
  const cut = load(), cutBox = cut.assets.find(a => a.id === chest2)!, goneId = cutBox.frames.at(-1)!.id;
  duplicateFrame(cutBox, cutBox.frames[1].id, 'copy');
  deleteFrames(cutBox, [goneId]);
  await save(cut);
  await approve([chest2]);
  const cutZip = await exportUnity(), m6 = manifestOf(cutZip.data), used = m6.props[0].frames!.map(f => f.name);
  writeFileSync(join(links, '6-deleted.zip'), cutZip.data);
  check('Số của khung đã xóa không cấp lại', used.join() === [0, 2, 3].map(n => `${propId}_${n}`).join(), used.join(', '));

  writeFileSync(join(links, 'expect.json'), JSON.stringify({ renamedTag, packageId: m1.packageId, prop: m1.props[0].id, character: m1.characters[0].id, clip: 'run', propFrame,
    clipFrames: m1.characters[0].clips.find(c => c.name === 'run')!.frames.map(f => f.name),
    newProp: { sprite: `${propId}_${propFrame}`, x: markX, y: markY, rgba: 'ff00ffff' },
    newCharacter: { sprite: `${heroId}_0`, x: 0, y: 0, rgba: 'ff00ffff' },
    draftProp: { sprite: `${propId}_0`, x: 5, y: 5, rgba: '00ff00ff' } }, null, 2));

  // 5: a project saved by the code before T16A, with a collection, a scene and approvals.
  execFileSync('tar', ['-xf', '-', '-C', '.cache/t16a/old-code'], { input: execFileSync('git', ['archive', beforeT16A, 'src'], { maxBuffer: 1 << 28 }) });
  const { PixelStore: OldStore } = await import(pathToFileURL(join(oldCode, 'src/node/studio/pixel-store.ts')).href) as typeof import('../src/node/studio/pixel-store.ts');
  const { productionCatalog: oldCatalog } = await import(pathToFileURL(join(oldCode, 'src/node/studio/production-worker.ts')).href) as typeof import('../src/node/studio/production-worker.ts');
  const oldStore = new OldStore(root), legacyId = oldStore.create('Dự án cũ', 32, 32, 0, seed).id, legacy = oldStore.load(legacyId), oldFacts = oldCatalog(legacy);
  legacy.studio!.production = { ...emptyProduction(), assets: [{ assetId: chest.id, kind: 'prop', profileId: null, approved: oldFacts.assets[chest.id].stamp }],
    collections: [{ id: collectionId, name: 'Cũ', profileId: null, assets: [chest.id] }], scenes: [{ id: sceneId, name: 'Sân', mapId, mapSha256: oldFacts.maps[mapId], placements: [] }] };
  oldStore.save(legacyId, legacy.revision, legacy);
  const folder = join(root, legacyId), content = () => JSON.stringify({ ...JSON.parse(readFileSync(join(folder, 'pxl.project.json'), 'utf8')).document, revision: 0 });
  const before = content(), opened = wireParse((await ok('/' + legacyId)).data.toString()) as PixelDocument;
  await ok('/' + legacyId, 'PUT', { revision: opened.revision, document: opened });
  check('Dự án cũ mở và lưu không đổi nội dung', content() === before && !/exportId|"origin"|"ppu"/.test(before), `${opened.assets.length} asset, ${before.length} ký tự`);
  const stillApproved = wireParse((await ok(`/${legacyId}/production?operation=catalog&revision=${opened.revision + 1}`)).data.toString()) as ProductionCatalog;
  check('Dự án cũ giữ trạng thái duyệt và xác nhận bản đồ', stillApproved.assets[chest.id].status === 'approved' && stillApproved.maps[mapId] === oldFacts.maps[mapId], stillApproved.assets[chest.id].status);
  const backup = unzipTestStored((await ok(`/${legacyId}/backup`)).data);
  const stored = readdirSync(folder, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => relative(folder, join(f.parentPath, f.name)).replaceAll('\\', '/'));
  const missing = stored.filter(name => !backup[name]?.equals(readFileSync(join(folder, name))));
  check('Bản sao lưu dự án cũ đủ mọi tệp', stored.length > 2 && !missing.length, `${stored.length} tệp, thiếu hoặc khác: ${missing.join(', ') || 'không'}`);
} finally {
  await app.close();
  writeFileSync(join(base, 'acceptance.json'), JSON.stringify(results, null, 2));
}
const failed = results.filter(r => r.state === 'FAIL').length;
console.log(`${results.length - failed} PASS, ${failed} FAIL`);
process.exitCode = failed || !results.length ? 1 : 0;
