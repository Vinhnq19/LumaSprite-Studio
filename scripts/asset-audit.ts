import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { inflateSync } from 'node:zlib';
import { agentOperations, agentPath } from '../src/studio/agent-contract.ts';
import {
  createMap, getMap, MapStroke, readMapCell, registerTileset, setTileAttributes, setTileCollision,
} from '../src/studio/map-commands.ts';
import { celFor, composite, newAsset, pixels, playback, wireParse, type PixelAsset, type PixelDocument } from '../src/studio/pixel/model.ts';
import { buildStarterAsset } from '../src/studio/pixel/starter-kits.ts';
import { emptyProduction } from '../src/studio/production.ts';
import { fitsWalkable } from '../src/studio/native-scene.ts';
import { compareRgbaExact, renderNativeScene } from '../src/studio/native-scene-render.ts';
import { buildMistfenProp } from '../src/studio/mistfen-props.ts';
import { buildRpgPropAsset, RPG_PROP_SPECS } from '../src/studio/rpg-props.ts';
import { renderSceneFrame, sceneFrameIndices, type ScenePreview } from '../src/studio/scene-preview.ts';
import { buildBlob47Rules, resolveAutoTileRule, TERRAIN_BITS, terrainSlot } from '../src/studio/terrain.ts';
import { buildBiomeAsset } from '../src/studio/terrain-biomes.ts';
import {
  exportNativeScenePackage, importNativeSceneFromDirectory, loadNativeSceneBuffers, validateUnityE8SceneData,
} from '../src/node/studio/native-scene-io.ts';
import { exportPixel } from '../src/node/studio/pixel-render.ts';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { decodePng } from '../src/node/studio/png.ts';
import { productionCatalog, productionRequest } from '../src/node/studio/production-worker.ts';
import { serveStudio } from '../src/node/studio/server.ts';
import { applyReturn, planReturn } from '../src/studio/agent-return.ts';
import { draftOf, handOver, propose, studioWithBridge, type LayerRun } from './agent-layer-run.ts';
import { terrainRequest } from '../src/node/studio/terrain-worker.ts';
import { exportUnityPackage, type UnityPackageManifest } from '../src/node/studio/unity-export.ts';

type CellState = 'PASS' | 'FAIL' | 'NOT_RUN';
type SuspicionState = 'CONFIRMED' | 'NOT_CONFIRMED';
type AssetRow = 'tile' | 'prop' | 'scene' | 'clip' | 'icon' | 'effect';
type Column = 'create' | 'edit' | 'save' | 'reopen' | 'agent-proposes' | 'approve' | 'export' | 'unity-import';
type Recorder = (row: string, column: string, state: CellState | SuspicionState, evidence: string) => void;

interface AuditRecord { at: string; row: string; column: string; state: CellState | SuspicionState; evidence: string }
interface FrameSnap { id: string; duration: number; rgba: Uint32Array }

const ROWS: readonly AssetRow[] = ['tile', 'prop', 'scene', 'clip', 'icon', 'effect'];
const COLUMNS: readonly Column[] = ['create', 'edit', 'save', 'reopen', 'agent-proposes', 'approve', 'export', 'unity-import'];
const ROW_LABELS: Record<AssetRow, string> = {
  tile: 'tile', prop: 'prop (treasure-chest)', scene: 'scene', clip: 'clip (animation)', icon: 'icon', effect: 'effect (VFX)',
};
const REPO_ROOT = resolve(import.meta.dirname, '..');
const AUDIT_BASE = join(REPO_ROOT, '.cache', 't14.6', 'b');
const WRITE_TOKEN = 'audit-token-t14-6b-local-only-00000001';

const sha256 = (data: string | Uint8Array): string => createHash('sha256').update(data).digest('hex');

function unzipStored(buffer: Buffer): Record<string, Buffer> {
  const files: Record<string, Buffer> = {};
  for (let offset = 0; offset + 30 <= buffer.length && buffer.readUInt32LE(offset) === 0x04034b50;) {
    const method = buffer.readUInt16LE(offset + 8);
    if (method !== 0) throw new Error(`ZIP không dùng store (method=${method}).`);
    const len = buffer.readUInt32LE(offset + 18), nl = buffer.readUInt16LE(offset + 26), el = buffer.readUInt16LE(offset + 28);
    const start = offset + 30 + nl + el;
    files[buffer.toString('utf8', offset + 30, offset + 30 + nl)] = buffer.subarray(start, start + len);
    offset = start + len;
  }
  return files;
}

function diffPixels(a: Uint32Array, b: Uint32Array): number {
  let diff = 0;
  for (let i = 0, n = Math.max(a.length, b.length); i < n; i++) if (a[i] !== b[i]) diff++;
  return diff;
}

function diffSubRect(
  sheet: { w: number; h: number; data: Uint32Array },
  r: { x?: number; y?: number; w?: number; h?: number } | undefined,
  expected: Uint32Array,
  expW: number,
  expH: number,
): number {
  if (!r || r.w !== expW || r.h !== expH || r.w <= 0 || r.h <= 0 ||
    r.x === undefined || r.y === undefined || r.x < 0 || r.y < 0 || r.x + r.w > sheet.w || r.y + r.h > sheet.h) {
    return expected.length;
  }
  let diff = 0;
  for (let y = 0; y < r.h; y++) {
    for (let x = 0; x < r.w; x++) if (sheet.data[(r.y + y) * sheet.w + r.x + x] !== expected[y * r.w + x]) diff++;
  }
  return diff;
}

function hasOpaque(data: Uint32Array): boolean {
  for (let i = 0; i < data.length; i++) if ((data[i] & 255) > 0) return true;
  return false;
}

function walkFiles(dir: string, exts: readonly string[]): string[] {
  if (!existsSync(dir)) return [];
  if (statSync(dir).isFile()) return exts.some(ext => dir.endsWith(ext)) ? [dir] : [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, exts));
    else if (entry.isFile() && exts.some(ext => entry.name.endsWith(ext))) out.push(full);
  }
  return out;
}

function searchMatches(roots: readonly string[], pattern: RegExp, exts = ['.ts', '.js', '.html']): { loc: string; line: string }[] {
  const hits: { loc: string; line: string }[] = [];
  for (const root of roots) {
    for (const file of walkFiles(join(REPO_ROOT, root), exts)) {
      const rel = relative(REPO_ROOT, file).replaceAll('\\', '/');
      if (rel === 'scripts/asset-audit.ts') continue;
      const lines = readFileSync(file, 'utf8').split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        if (pattern.test(lines[i])) hits.push({ loc: `${rel}:${i + 1}`, line: lines[i].trim() });
      }
    }
  }
  return hits;
}

function verifySavedOnDisk(
  store: PixelStore,
  saved: PixelDocument,
  prevRev: number,
  expectedCels?: Map<string, Uint32Array>,
  checkDiskDoc?: (doc: PixelDocument) => boolean,
): { ok: boolean; detail: string } {
  const dir = store.dir(saved.id);
  const manifestPath = join(dir, 'pxl.project.json');
  if (!existsSync(manifestPath)) return { ok: false, detail: `Thiếu tệp ${manifestPath}.` };
  const envelope = JSON.parse(readFileSync(manifestPath, 'utf8')) as { fingerprint: string; document: PixelDocument };
  const revOk = saved.revision === prevRev + 1 && envelope.document.revision === saved.revision;
  const fpOk = envelope.fingerprint === sha256(JSON.stringify(envelope.document));
  const diskDocOk = checkDiskDoc ? checkDiskDoc(envelope.document) : true;

  let celChecked = 0, celFailed = 0, celContentDiffs = 0;
  const matchedExpected = new Set<string>();
  for (const asset of envelope.document.assets) {
    const celByKey = new Map<string, string>();
    for (const l of asset.layers) for (const [fid, cid] of Object.entries(l.cels)) celByKey.set(`${l.id}:${fid}`, cid);
    for (const [cid, cel] of Object.entries(asset.cels)) {
      celChecked++;
      const blob = cel.blob;
      const blobPath = blob ? join(dir, '.pxl', 'cels', `${blob}.rgba.z`) : '';
      if (!blob || !existsSync(blobPath)) { celFailed++; continue; }
      const raw = readFileSync(blobPath);
      if (sha256(raw) !== blob) { celFailed++; continue; }
      const inflated = inflateSync(raw, { maxOutputLength: asset.w * asset.h * 4 });
      if (inflated.length !== asset.w * asset.h * 4) { celFailed++; continue; }
      if (expectedCels) {
        for (const [k, exp] of expectedCels) {
          if (celByKey.get(k) !== cid) continue;
          matchedExpected.add(k);
          celContentDiffs += diffPixels(exp, pixels(inflated));
        }
      }
    }
  }
  const missingExpected = expectedCels ? expectedCels.size - matchedExpected.size : 0;

  let resChecked = 0, resFailed = 0;
  for (const res of Object.values(envelope.document.studio?.resources ?? {})) {
    resChecked++;
    const blob = res.blob;
    const blobPath = blob ? join(dir, '.pxl', 'resources', `${blob}.${res.kind}.z`) : '';
    if (!blob || !existsSync(blobPath)) { resFailed++; continue; }
    const raw = readFileSync(blobPath);
    if (sha256(raw) !== blob || inflateSync(raw, { maxOutputLength: res.w * res.h * 4 }).length !== res.w * res.h * 4) resFailed++;
  }

  const ok = revOk && fpOk && diskDocOk && celChecked > 0 && celFailed === 0 && missingExpected === 0 && celContentDiffs === 0 && resFailed === 0;
  return {
    ok,
    detail: `rev ${prevRev}->${saved.revision} (disk=${envelope.document.revision}, fpOk=${fpOk}, metaOk=${diskDocOk}), cel blobs ${celChecked - celFailed}/${celChecked} (đối chiếu ${matchedExpected.size}/${expectedCels?.size ?? 0}, lệch ${celContentDiffs} px), resource blobs ${resChecked - resFailed}/${resChecked}.`,
  };
}

function compareFrames(asset: PixelAsset, expected: readonly FrameSnap[]): { totalPx: number; pxDiffs: number; durDiffs: number } {
  let totalPx = 0, pxDiffs = 0, durDiffs = 0;
  for (let i = 0; i < expected.length; i++) {
    const f = asset.frames[i];
    if (!f || f.duration !== expected[i].duration) durDiffs++;
    totalPx += expected[i].rgba.length;
    pxDiffs += f ? diffPixels(expected[i].rgba, composite(asset, f.id).data) : expected[i].rgba.length;
  }
  return { totalPx, pxDiffs, durDiffs };
}

async function callAgent(
  origin: string, operation: string, input: Record<string, unknown>, projectId?: string, expectedRevision?: number, authorize = false,
): Promise<{ status: number; body: any }> {
  const headers: Record<string, string> = { origin, 'content-type': 'application/json' };
  if (authorize) headers.authorization = `Bearer ${WRITE_TOKEN}`;
  const payload: Record<string, unknown> = { version: 1, operation, input };
  if (projectId !== undefined) payload.projectId = projectId;
  if (expectedRevision !== undefined) payload.expectedRevision = expectedRevision;
  const res = await fetch(origin + agentPath, { method: 'POST', headers, body: JSON.stringify(payload) });
  return { status: res.status, body: await res.json() };
}

function loadUnityOverrides(): Map<string, { state: CellState; evidence: string }> {
  const map = new Map<string, { state: CellState; evidence: string }>();
  const path = join(AUDIT_BASE, 'unity.json');
  if (!existsSync(path)) return map;
  const raw = JSON.parse(readFileSync(path, 'utf8')) as unknown;
  const list = Array.isArray(raw) ? raw : (raw && typeof raw === 'object' && Array.isArray((raw as { cells?: unknown[] }).cells) ? (raw as { cells: unknown[] }).cells : []);
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { row?: unknown; state?: unknown; evidence?: unknown };
    if (typeof rec.row === 'string' && (rec.state === 'PASS' || rec.state === 'FAIL' || rec.state === 'NOT_RUN') && typeof rec.evidence === 'string') {
      map.set(rec.row, { state: rec.state, evidence: rec.evidence });
    }
  }
  return map;
}

/** Hands one layer of a copy of the project to an agent and takes the draft back, as the buttons in Studio do. The agent's answer is scripted. */
async function proposalRoundTrip(dir: string, from: string, projectId: string, crop?: { x: number; y: number; w: number; h: number }): Promise<{ ok: boolean; note: string }> {
  cpSync(join(from, projectId), join(dir, 'projects', projectId), { recursive: true });
  const s = await studioWithBridge(dir);
  try {
    const base = s.store.load(projectId, true), asset = base.assets[0];
    const layer = asset.layers.find(l => l.type === 'image')!, at = crop ?? { x: 0, y: 0, w: asset.w, h: asset.h };
    const run: LayerRun = { projectId: base.id, assetId: asset.id, layerId: layer.id, crop, frame: 1, instruction: 'Kiểm kê' }, h = await handOver(s, run);
    const old = celFor(asset, layer.id, asset.frames[0].id)?.data, color = asset.palette.find(v => v !== 0 && v !== (old?.[at.y * asset.w + at.x] ?? 0))!;
    await propose(h, run, 'claude', [{ color, points: [[0, 0]] }]);
    const d = await draftOf(s, run, h.clipId), count = applyReturn(base, planReturn(base, d.origin, d.before, d.after));
    s.store.save(base.id, base.revision, base, 'Nhận bản nháp agent');
    const a = s.store.load(projectId, true).assets[0], now = celFor(a, layer.id, a.frames[0].id)!.data!;
    const changed = now.reduce((n, v, i) => n + (v !== (old?.[i] ?? 0) ? 1 : 0), 0);
    return { ok: count === 1 && changed === 1 && now[at.y * asset.w + at.x] === color, note: `giao layer “${layer.name}”${crop ? ` vùng ${crop.x},${crop.y} ${crop.w}×${crop.h}` : ''} qua cầu nối, nhận về và lưu: ${changed} pixel đổi đúng chỗ (câu trả lời của agent do script giả lập)` };
  } finally { await s.app.close(); }
}

async function auditPropChest(runDir: string, record: Recorder): Promise<void> {
  const root = join(runDir, 'prop-project');
  mkdirSync(root, { recursive: true });
  const store = new PixelStore(root);

  // 1. Create + S4 check on real built asset
  const chest = buildRpgPropAsset('treasure-chest');
  const layerNames = chest.layers.map(l => l.name);
  const tagNames = chest.tags.map(t => t.name);
  const bodyLayer = chest.layers.find(l => l.name === 'body');
  const closedBody = bodyLayer ? celFor(chest, bodyLayer.id, chest.frames[0].id)?.data : undefined;
  const openBody = bodyLayer ? celFor(chest, bodyLayer.id, chest.frames[1].id)?.data : undefined;
  const bodyDiff = closedBody && openBody ? diffPixels(closedBody, openBody) : 0;
  let upperBodyPx = 0, lowerBodyPx = 0;
  if (closedBody) {
    for (let y = 0; y < chest.h; y++) for (let x = 0; x < chest.w; x++) {
      if ((closedBody[y * chest.w + x] & 255) > 0) { if (y <= 14) upperBodyPx++; if (y >= 19) lowerBodyPx++; }
    }
  }
  const modular = buildMistfenProp('chest');
  const separate = modular.layers.some(l=>l.name==='Nắp') && modular.layers.some(l=>l.name==='Thân') &&
    modular.tags.some(t=>t.name==='empty') && modular.tags.some(t=>t.name==='full');
  record(
    'suspicion', 'S4',
    !separate ? 'CONFIRMED' : 'NOT_CONFIRMED',
    `Mistfen: ${modular.layers.map(l=>l.name)} / ${modular.tags.map(t=>t.name)}. RPG cũ: Layers=[${layerNames.join(', ')}] (không có layer nắp riêng; trên body có ${upperBodyPx} px vùng nắp y<=14 và ${lowerBodyPx} px vùng thân y>=19, mở nắp đổi ${bodyDiff} px trên cùng body); tags=[${tagNames.join(', ')}] (${chest.frames.length} frame, không có "empty").`,
  );

  const createdDoc = store.create('Chest Audit', chest.w, chest.h);
  createdDoc.assets = [chest];
  let saved = store.save(createdDoc.id, createdDoc.revision, createdDoc, 'Add treasure-chest');
  const savedChest0 = store.load(saved.id, true).assets[0];
  const createdPivotPx = {
    x: Math.round((savedChest0.metadata.pivot?.x ?? -1) * savedChest0.w),
    y: Math.round((savedChest0.metadata.pivot?.y ?? -1) * savedChest0.h),
  };
  const createdHitbox = savedChest0.metadata.hitbox;
  const createOk =
    saved.revision === 2 &&
    savedChest0.w === 32 && savedChest0.h === 32 &&
    savedChest0.frames.length === 2 && savedChest0.layers.length === 4 && savedChest0.tags.length === 2 &&
    hasOpaque(composite(savedChest0, savedChest0.frames[0].id).data) &&
    hasOpaque(composite(savedChest0, savedChest0.frames[1].id).data) &&
    createdHitbox !== undefined && createdPivotPx.x >= 0 && createdPivotPx.y >= 0;
  record(
    'prop', 'create', createOk ? 'PASS' : 'FAIL',
    `Tạo và lưu treasure-chest (rev ${saved.revision}): ${savedChest0.w}x${savedChest0.h}, ${savedChest0.frames.length} frame có pixel, ${savedChest0.layers.length} layer [${layerNames.join(', ')}], tags [${tagNames.join(', ')}], pivot thực (${createdPivotPx.x},${createdPivotPx.y}), hitbox thực (${createdHitbox?.x},${createdHitbox?.y},${createdHitbox?.w}x${createdHitbox?.h}).`,
  );

  // 2. Edit + Save
  const working = store.load(saved.id, true);
  const edited = working.assets[0];
  const openFrameId = edited.frames[1].id;
  const openBodyCel = celFor(edited, edited.layers.find(l => l.name === 'body')!.id, openFrameId, true)!;
  const beforeOpenBody = openBodyCel.data!.slice();
  const beforeOpenComp = composite(edited, openFrameId).data.slice();

  const paintTargets: [number, number, number][] = [
    [1, 1, 0xff2233ff], [2, 1, 0x22ff33ff], [3, 1, 0x2233ffff], [4, 1, 0xffff22ff], [5, 1, 0xff22ffff],
  ];
  for (const [x, y, c] of paintTargets) openBodyCel.data![y * edited.w + x] = c;
  const openTrim = celFor(edited, edited.layers.find(l => l.name === 'trim')!.id, openFrameId)?.data;
  const openGlow = celFor(edited, edited.layers.find(l => l.name === 'glow')!.id, openFrameId)?.data;
  let erasedCoord: [number, number] | null = null;
  for (let y = 10; y < edited.h && !erasedCoord; y++) for (let x = 0; x < edited.w; x++) {
    const idx = y * edited.w + x;
    if ((openBodyCel.data![idx] & 255) === 255 && (!openTrim || (openTrim[idx] & 255) === 0) && (!openGlow || (openGlow[idx] & 255) === 0)) {
      openBodyCel.data![idx] = 0; erasedCoord = [x, y]; break;
    }
  }
  delete openBodyCel.blob;

  const expectedPivotPx = { x: createdPivotPx.x + 2, y: createdPivotPx.y };
  const expectedHitbox = { x: createdHitbox!.x, y: createdHitbox!.y, w: createdHitbox!.w - 2, h: createdHitbox!.h };
  edited.name = 'Ruong thu';
  edited.metadata.pivot = { x: expectedPivotPx.x / edited.w, y: expectedPivotPx.y / edited.h };
  edited.metadata.hitbox = { ...expectedHitbox };

  const bodyPxDiff = diffPixels(beforeOpenBody, openBodyCel.data!);
  const compPxDiff = diffPixels(beforeOpenComp, composite(edited, openFrameId).data);
  const editOk = erasedCoord !== null && bodyPxDiff === 6 && compPxDiff === 6 && edited.name === 'Ruong thu';
  record(
    'prop', 'edit', editOk ? 'PASS' : 'FAIL',
    `So ảnh trước/sau trên frame mở: đổi ${bodyPxDiff} px trên layer body (5 tô + 1 xóa tại (${erasedCoord?.[0]},${erasedCoord?.[1]}), composite đổi ${compPxDiff} px), đổi tên "${edited.name}", pivot (${createdPivotPx.x},${createdPivotPx.y})->(${expectedPivotPx.x},${expectedPivotPx.y}), hitbox.w ${createdHitbox!.w}->${expectedHitbox.w}.`,
  );

  const expectedCels = new Map<string, Uint32Array>();
  for (const l of edited.layers) for (const f of edited.frames) {
    const d = celFor(edited, l.id, f.id)?.data;
    if (d) expectedCels.set(`${l.id}:${f.id}`, d.slice());
  }
  const expectedTags = structuredClone(edited.tags);
  const expectedClosedComp = composite(edited, edited.frames[0].id).data.slice();
  const expectedOpenComp = composite(edited, edited.frames[1].id).data.slice();

  const prevRev = working.revision;
  saved = store.save(working.id, prevRev, working, 'Edit chest');
  const saveCheck = verifySavedOnDisk(store, saved, prevRev, expectedCels);
  record('prop', 'save', saveCheck.ok ? 'PASS' : 'FAIL', `PixelStore.save: ${saveCheck.detail}`);

  // 3. Reopen with a NEW PixelStore
  const reopenedDoc = new PixelStore(root).load(saved.id, true);
  const reopened = reopenedDoc.assets[0];
  let totalCelPx = 0, totalCelDiffs = 0;
  for (const [key, exp] of expectedCels) {
    const [lid, fid] = key.split(':');
    const got = celFor(reopened, lid, fid)?.data;
    totalCelPx += exp.length;
    totalCelDiffs += got ? diffPixels(exp, got) : exp.length;
  }
  const reopenPivotPx = { x: Math.round((reopened.metadata.pivot?.x ?? 0) * reopened.w), y: Math.round((reopened.metadata.pivot?.y ?? 0) * reopened.h) };
  const reopenOk =
    totalCelDiffs === 0 &&
    reopened.name === 'Ruong thu' &&
    isDeepStrictEqual(reopenPivotPx, expectedPivotPx) &&
    isDeepStrictEqual(reopened.metadata.hitbox, expectedHitbox) &&
    isDeepStrictEqual(reopened.tags, expectedTags);
  record(
    'prop', 'reopen', reopenOk ? 'PASS' : 'FAIL',
    `PixelStore mới mở lại rev ${reopenedDoc.revision}: lệch ${totalCelDiffs}/${totalCelPx} px trên ${expectedCels.size} cel; name="${reopened.name}", pivot=(${reopenPivotPx.x},${reopenPivotPx.y}), hitbox=${reopened.metadata.hitbox?.w}x${reopened.metadata.hitbox?.h}, tags khớp=${isDeepStrictEqual(reopened.tags, expectedTags)}.`,
  );

  // 4. Export PNG (2 frames), atlas, Unity ZIP + S1 check
  const png0Diff = diffPixels(decodePng(Buffer.from(exportPixel({ document: reopenedDoc, assetId: reopened.id, frameId: reopened.frames[0].id, format: 'png' }).data)).data, expectedClosedComp);
  const png1Diff = diffPixels(decodePng(Buffer.from(exportPixel({ document: reopenedDoc, assetId: reopened.id, frameId: reopened.frames[1].id, format: 'png' }).data)).data, expectedOpenComp);
  const atlasFiles = unzipStored(Buffer.from(exportPixel({ document: reopenedDoc, assetId: reopened.id, format: 'atlas' }).data));
  const atlasJson = JSON.parse(atlasFiles['image.json'].toString('utf8')) as {
    frames: Record<string, { frame: { x: number; y: number; w: number; h: number } }>;
    meta: { pxl: { assets: Record<string, { name: string; pivot?: { x: number; y: number }; hitbox?: { x: number; y: number; w: number; h: number } }> } };
  };
  const atlasImg = decodePng(atlasFiles['image.png']);
  const atlasKeys = Object.keys(atlasJson.frames);
  const atlasF0Diff = diffSubRect(atlasImg, atlasJson.frames[atlasKeys[0]]?.frame, expectedClosedComp, reopened.w, reopened.h);
  const atlasF1Diff = diffSubRect(atlasImg, atlasJson.frames[atlasKeys[1]]?.frame, expectedOpenComp, reopened.w, reopened.h);
  const atlasMeta = atlasJson.meta.pxl.assets[reopened.id];
  const atlasOk =
    png0Diff === 0 && png1Diff === 0 && atlasF0Diff === 0 && atlasF1Diff === 0 &&
    atlasMeta?.name === 'Ruong thu' && isDeepStrictEqual(atlasMeta?.hitbox, expectedHitbox) &&
    isDeepStrictEqual(atlasMeta?.pivot, reopened.metadata.pivot);

  const unityZipPath = join(runDir, 'chest-unity.zip');
  writeFileSync(unityZipPath, exportUnityPackage({ props: [{ id: 'treasure-chest', asset: reopened }] }).zip);
  const diskZip = readFileSync(unityZipPath);
  const unityEntries = unzipStored(diskZip);
  const unityManifest = JSON.parse(unityEntries['unity-package.json'].toString('utf8')) as UnityPackageManifest;
  const pm = unityManifest.props.find(p => p.id === 'treasure-chest')!;
  const sheetPng = decodePng(unityEntries[pm.sheet]);
  const sheetF0Diff = diffSubRect(sheetPng, pm.states[0].frames[0], expectedClosedComp, reopened.w, reopened.h);
  const sheetF1Diff = diffSubRect(sheetPng, pm.states[1].frames[0], expectedOpenComp, reopened.w, reopened.h);

  const mismatches: string[] = [];
  if (pm.name !== reopened.name) mismatches.push(`name="${pm.name}"!="${reopened.name}"`);
  if (pm.w !== reopened.w || pm.h !== reopened.h) mismatches.push(`size=${pm.w}x${pm.h}!=${reopened.w}x${reopened.h}`);
  if (!isDeepStrictEqual(pm.pivotPx, expectedPivotPx)) mismatches.push(`pivotPx=(${pm.pivotPx.x},${pm.pivotPx.y})!=(${expectedPivotPx.x},${expectedPivotPx.y})`);
  if (!isDeepStrictEqual(pm.collisionRect, expectedHitbox)) mismatches.push(`collisionRect.w=${pm.collisionRect.w}!=${expectedHitbox.w}`);
  const specMatch = pm.name === RPG_PROP_SPECS['treasure-chest'].name && isDeepStrictEqual(pm.pivotPx, RPG_PROP_SPECS['treasure-chest'].pivotPx) && isDeepStrictEqual(pm.collisionRect, RPG_PROP_SPECS['treasure-chest'].collisionRect);
  record(
    'suspicion', 'S1', mismatches.length > 0 && specMatch ? 'CONFIRMED' : 'NOT_CONFIRMED',
    `Đọc lại chest-unity.zip (${diskZip.length} B, sha256=${sha256(diskZip).slice(0, 12)}): sheet.png khớp pixel đã sửa (diff closed=${sheetF0Diff}, open=${sheetF1Diff}), manifest props[0] ${mismatches.length ? `khác bản sửa: ${mismatches.join(', ')}` : 'khớp tên, cỡ, pivot và va chạm đã sửa'}; w/h=${pm.w}x${pm.h}; states[1].frames[0].hitbox.w=${pm.states[1].frames[0].hitbox?.w}.`,
  );
  record(
    'prop', 'export', atlasOk && mismatches.length === 0 && sheetF0Diff === 0 && sheetF1Diff === 0 ? 'PASS' : 'FAIL',
    `PNG 2 frame (diff ${png0Diff}/${png1Diff}) và atlas ZIP (diff ${atlasF0Diff}/${atlasF1Diff}, name="${atlasMeta?.name}", hitbox.w=${atlasMeta?.hitbox?.w}); exportUnityPackage (${diskZip.length} B) ${mismatches.length ? `sai manifest (${mismatches.join(', ')})` : 'đúng tên, cỡ, pivot và va chạm đã sửa'}, sheet.png (diff ${sheetF0Diff}/${sheetF1Diff}).`,
  );

  // 5. Agent proposes (decided from live capabilities contract + real HTTP responses & disk effects)
  const app = await serveStudio(root, { port: 0, agentWriteToken: WRITE_TOKEN });
  try {
    const origin = new URL(app.url).origin;
    const capRes = await callAgent(origin, 'capabilities', {});
    const liveOps = (capRes.body?.data?.operations ?? {}) as Record<string, { access: string; fields: string[] }>;
    const listRes = await callAgent(origin, 'assets.list', {}, saved.id);
    const listedChest = listRes.body?.data?.assets?.find((a: { id: string }) => a.id === reopened.id);
    const renameRes = await callAgent(origin, 'asset.rename', { assetId: reopened.id, name: 'Ruong de xuat' }, saved.id, saved.revision, true);
    const renamedOnDisk = store.load(saved.id).assets[0].name;
    const rollbackRes = await callAgent(origin, 'project.rollback', { snapshotId: renameRes.body?.data?.receipt?.snapshotId }, saved.id, renameRes.body?.revision, true);
    const revertedOnDisk = store.load(saved.id).assets[0].name;
    const editRes = await callAgent(origin, 'asset.edit', { assetId: reopened.id }, saved.id, rollbackRes.body?.revision, true);
    saved = store.load(saved.id);

    const contractOps = Object.keys(agentOperations).sort();
    const liveOpKeys = Object.keys(liveOps).sort();
    const mutationOps = Object.entries(agentOperations).filter(([, v]) => v.access === 'mutation');
    const createFields = agentOperations['asset.create'].fields;
    const httpCallsOk = capRes.status === 200 && isDeepStrictEqual(liveOpKeys, contractOps) &&
      listRes.status === 200 && listedChest?.id === reopened.id &&
      renameRes.status === 200 && renamedOnDisk === 'Ruong de xuat' &&
      rollbackRes.status === 200 && revertedOnDisk === 'Ruong thu';
    const unknownEdit = editRes.status === 404 && editRes.body?.error?.code === 'UNKNOWN_OPERATION';
    if (!httpCallsOk || (!unknownEdit && editRes.status !== 200)) throw new Error(`prop/agent-proposes: phản hồi không kết luận được (asset.edit HTTP ${editRes.status}).`);
    const trip = await proposalRoundTrip(join(runDir, 'prop-agent'), root, saved.id), passed = trip.ok;
    record(
      'prop', 'agent-proposes', passed ? 'PASS' : 'FAIL',
      `${trip.note}. Agent API v1: capabilities HTTP ${capRes.status} (khớp contract=${isDeepStrictEqual(liveOpKeys, contractOps)}, ${mutationOps.length} mutation [${mutationOps.map(([k]) => k).join(', ')}]); assets.list HTTP ${listRes.status}, asset.rename HTTP ${renameRes.status} (đĩa="${renamedOnDisk}") + rollback HTTP ${rollbackRes.status} (đĩa="${revertedOnDisk}"); asset.edit trả HTTP ${editRes.status} ${editRes.body?.error?.code} (xác nhận thiếu op=${unknownEdit}; asset.create chỉ nhận [${createFields.join(', ')}]).`,
    );
  } finally { await app.close(); }

  // 6. Approve (production.ts + productionCatalog + productionRequest)
  const prodDoc = store.load(saved.id);
  prodDoc.studio ??= { version: 1 };
  prodDoc.studio.production ??= emptyProduction();
  prodDoc.studio.production.assets.push({ assetId: reopened.id, kind: 'prop', profileId: null, approved: null });
  prodDoc.studio.production.collections.push({ id: 'prop-pack', name: 'Prop Pack', profileId: null, assets: [reopened.id] });
  let rev = store.save(prodDoc.id, prodDoc.revision, prodDoc, 'Register prop production');
  const draftStatus = productionCatalog(rev).assets[reopened.id].status;

  const appDoc = store.load(rev.id);
  appDoc.studio!.production!.assets.find(a => a.assetId === reopened.id)!.approved = productionCatalog(appDoc).assets[reopened.id].stamp;
  rev = store.save(appDoc.id, appDoc.revision, appDoc, 'Approve chest');
  const approvedStatus = productionCatalog(rev).assets[reopened.id].status;
  const prodManifest = JSON.parse(unzipStored(Buffer.from(productionRequest({ mode: 'production', operation: 'package', root, projectId: rev.id, revision: rev.revision, collectionId: 'prop-pack' }).data))['production.json'].toString('utf8')) as { assets: { id: string; approved: boolean }[] };
  const pkgApproved = prodManifest.assets.find(a => a.id === reopened.id)?.approved === true;

  const mutateAfter = store.load(rev.id, true);
  const cel = celFor(mutateAfter.assets[0], mutateAfter.assets[0].layers[1].id, mutateAfter.assets[0].frames[0].id, true)!;
  cel.data![0] = 0x112233ff;
  delete cel.blob;
  const staleStatus = productionCatalog(store.save(mutateAfter.id, mutateAfter.revision, mutateAfter, 'Mutate after approve')).assets[reopened.id].status;
  record(
    'prop', 'approve', draftStatus === 'draft' && approvedStatus === 'approved' && pkgApproved && staleStatus === 'stale' ? 'PASS' : 'FAIL',
    `productionCatalog: ${draftStatus}->${approvedStatus} (production.zip approved=${pkgApproved}), sửa thêm 1 px tự chuyển thành ${staleStatus}.`,
  );
}

async function auditTile(runDir: string, record: Recorder): Promise<void> {
  const root = join(runDir, 'tile-project');
  mkdirSync(root, { recursive: true });
  const store = new PixelStore(root);

  // 1. Create
  const blobRules = buildBlob47Rules();
  const eastRule = resolveAutoTileRule(blobRules, TERRAIN_BITS.E);
  const { asset: grassAsset, generated } = buildBiomeAsset('grass-overhang', { tileSize: 16, seed: 11 });
  const doc = store.create('Tile Audit', grassAsset.w, grassAsset.h);
  doc.assets = [grassAsset];
  const tsId = registerTileset(doc, grassAsset.id, grassAsset.frames[0].id, 16, 'Grass Audit', 'grass', { group: generated.group, lapPx: generated.lapPx });
  const mapId = createMap(doc, tsId, 'Audit Courtyard', 8, 6, 'audit_map');
  let saved = store.save(doc.id, doc.revision, doc, 'Create tilemap');
  const savedHydrated0 = store.load(saved.id, true);
  const savedMap0 = getMap(savedHydrated0, mapId);
  const createOk =
    saved.revision === 2 &&
    eastRule?.tileId === terrainSlot(TERRAIN_BITS.E) + 1 &&
    savedHydrated0.assets[0].w === 128 && savedHydrated0.assets[0].h === 96 &&
    hasOpaque(composite(savedHydrated0.assets[0], savedHydrated0.assets[0].frames[0].id).data) &&
    savedHydrated0.studio?.tilesets?.[tsId]?.tiles.length === 48 &&
    savedMap0.w === 8 && savedMap0.h === 6 && savedMap0.layers.length === 1;
  record(
    'tile', 'create', createOk ? 'PASS' : 'FAIL',
    `buildBiomeAsset('grass-overhang', 16px) tạo và lưu (rev ${saved.revision}): atlas ${savedHydrated0.assets[0].w}x${savedHydrated0.assets[0].h} có pixel, tileset '${tsId}' (${savedHydrated0.studio?.tilesets?.[tsId]?.tiles.length} ô, Blob47=${blobRules.length} luật), map '${mapId}' (${savedMap0.w}x${savedMap0.h}).`,
  );

  // 2. Edit (compare snapshots before and after)
  const working = store.load(saved.id, true);
  const map0 = getMap(working, mapId);
  const beforeCell22 = readMapCell(working, map0, map0.layers[0], 2, 2);
  const beforeCell32 = readMapCell(working, map0, map0.layers[0], 3, 2);
  const atlasAsset = working.assets[0];
  const beforeAtlas = composite(atlasAsset, atlasAsset.frames[0].id).data.slice();

  const stroke = new MapStroke(working, mapId, map0.layers[0].id);
  stroke.set(2, 2, 1, true);
  stroke.set(3, 2, 1, true);
  stroke.commit();
  const expectedCell22 = terrainSlot(TERRAIN_BITS.E) + 1;
  const expectedCell32 = terrainSlot(TERRAIN_BITS.W) + 1;
  const mapAfterStroke = getMap(working, mapId);
  const cell22 = readMapCell(working, mapAfterStroke, mapAfterStroke.layers[0], 2, 2);
  const cell32 = readMapCell(working, mapAfterStroke, mapAfterStroke.layers[0], 3, 2);

  setTileCollision(working, tsId, 1, 'one-way');
  setTileAttributes(working, tsId, 1, { surface: 'grass', friction: 0.9 });
  const atlasCel = celFor(atlasAsset, atlasAsset.layers[0].id, atlasAsset.frames[0].id, true)!;
  for (const [i, c] of [0xff3344ff, 0x33ff44ff, 0x3344ffff].entries()) atlasCel.data![i] = c;
  delete atlasCel.blob;
  const expectedAtlasPixels = composite(atlasAsset, atlasAsset.frames[0].id).data.slice();
  const actualAtlasDiff = diffPixels(beforeAtlas, expectedAtlasPixels);
  const editedTile1 = working.studio!.tilesets![tsId].tiles[0];
  const editOk =
    beforeCell22 === 0 && beforeCell32 === 0 &&
    cell22 === expectedCell22 && cell32 === expectedCell32 &&
    editedTile1.collision === 'one-way' &&
    editedTile1.attributes?.surface === 'grass' && editedTile1.attributes?.friction === 0.9 &&
    actualAtlasDiff === 3;
  record(
    'tile', 'edit', editOk ? 'PASS' : 'FAIL',
    `So trước/sau: ô (2,2) ${beforeCell22}->${cell22}, (3,2) ${beforeCell32}->${cell32} (Blob47 ${expectedCell22}/${expectedCell32}), collision=${editedTile1.collision}, attrs={surface:${editedTile1.attributes?.surface}, friction:${editedTile1.attributes?.friction}}, atlas đổi thực tế ${actualAtlasDiff} px.`,
  );

  // 3. Save (verify revision + cel & resource blobs on disk)
  const expectedAtlasCels = new Map([[`${atlasAsset.layers[0].id}:${atlasAsset.frames[0].id}`, atlasCel.data!.slice()]]);
  const prevRev = working.revision;
  saved = store.save(working.id, prevRev, working, 'Edit tilemap');
  const saveCheck = verifySavedOnDisk(store, saved, prevRev, expectedAtlasCels);
  record('tile', 'save', saveCheck.ok ? 'PASS' : 'FAIL', `PixelStore.save: ${saveCheck.detail}`);

  // 4. Reopen with a NEW PixelStore
  const reopenStore = new PixelStore(root);
  const reopened = reopenStore.load(saved.id, true);
  const reMap = getMap(reopened, mapId);
  for (const layer of reMap.layers) for (const ref of Object.values(layer.chunks)) {
    reopened.studio!.resources![ref] = reopenStore.resource(reopened.id, ref);
  }
  const reCell22 = readMapCell(reopened, reMap, reMap.layers[0], 2, 2);
  const reCell32 = readMapCell(reopened, reMap, reMap.layers[0], 3, 2);
  const reAtlasDiff = diffPixels(composite(reopened.assets[0], reopened.assets[0].frames[0].id).data, expectedAtlasPixels);
  const reTile1 = reopened.studio!.tilesets![tsId].tiles[0];
  const reAttrsOk = reTile1.collision === 'one-way' && reTile1.attributes?.surface === 'grass' && reTile1.attributes?.friction === 0.9;
  record(
    'tile', 'reopen', reCell22 === expectedCell22 && reCell32 === expectedCell32 && reAtlasDiff === 0 && reAttrsOk ? 'PASS' : 'FAIL',
    `PixelStore mới mở lại rev ${reopened.revision}: atlas lệch ${reAtlasDiff}/${expectedAtlasPixels.length} px, (2,2)=${reCell22}, (3,2)=${reCell32}, collision=${reTile1.collision}, friction=${reTile1.attributes?.friction}.`,
  );

  // 5. Export (compare tileset.zip, map.zip, AND Unity ZIP map.json + tileset against edited map)
  const tsZip = unzipStored(Buffer.from(terrainRequest({ mode: 'terrain', root, projectId: saved.id, revision: saved.revision, operation: 'tileset-export', tilesetId: tsId }).data));
  const tsJson = JSON.parse(tsZip['tileset.json'].toString('utf8')) as { tiles: { collision: string; attributes?: Record<string, unknown> }[] };
  const tsImgDiff = diffPixels(decodePng(tsZip['image.png']).data, expectedAtlasPixels);

  const mapZip = unzipStored(Buffer.from(terrainRequest({ mode: 'terrain', root, projectId: saved.id, revision: saved.revision, operation: 'map-export', mapId, format: 'zip' }).data));
  const mapJson = JSON.parse(mapZip['map.json'].toString('utf8')) as { width: number; height: number; tilesets: { tiles: { collision: string; attributes?: Record<string, unknown> }[] }[]; layers: { chunks: { tiles: number[] }[] }[] };
  const mapImgDiff = diffPixels(decodePng(mapZip[`tilesets/${tsId}/image.png`]).data, expectedAtlasPixels);

  const unityPkg = exportUnityPackage({ document: reopened, mapId });
  writeFileSync(join(runDir, 'tile-unity.zip'), unityPkg.zip);
  const unityEntries = unzipStored(unityPkg.zip);
  const unityManifest = JSON.parse(unityEntries['unity-package.json'].toString('utf8')) as UnityPackageManifest;
  const unityMapJson = JSON.parse(unityEntries['map.json'].toString('utf8')) as typeof mapJson;
  const unityTsJson = JSON.parse(unityEntries[`tilesets/${tsId}/tileset.json`].toString('utf8')) as typeof tsJson;
  const unityImgDiff = diffPixels(decodePng(unityEntries[`tilesets/${tsId}/image.png`]).data, expectedAtlasPixels);

  const checkTile1 = (t: { collision: string; attributes?: Record<string, unknown> }) =>
    t.collision === 'one-way' && t.attributes?.surface === 'grass' && t.attributes?.friction === 0.9;
  const checkMap = (m: typeof mapJson) =>
    m.width === reMap.w && m.height === reMap.h &&
    m.layers[0].chunks[0].tiles[2 * 32 + 2] === expectedCell22 &&
    m.layers[0].chunks[0].tiles[2 * 32 + 3] === expectedCell32;

  const exportOk =
    tsImgDiff === 0 && checkTile1(tsJson.tiles[0]) &&
    mapImgDiff === 0 && checkMap(mapJson) && checkTile1(mapJson.tilesets[0].tiles[0]) &&
    unityImgDiff === 0 && checkMap(unityMapJson) && checkTile1(unityTsJson.tiles[0]) &&
    unityManifest.map === 'map.json' && unityManifest.tileSize === 16;
  record(
    'tile', 'export', exportOk ? 'PASS' : 'FAIL',
    `tileset.zip (diff ${tsImgDiff}, friction=${tsJson.tiles[0].attributes?.friction}), map.zip (${mapJson.width}x${mapJson.height}, (2,2)=${mapJson.layers[0].chunks[0].tiles[2 * 32 + 2]}, (3,2)=${mapJson.layers[0].chunks[0].tiles[2 * 32 + 3]}, diff ${mapImgDiff}) và Unity ZIP (${unityPkg.zip.length} B, map ${unityMapJson.width}x${unityMapJson.height}, (2,2)=${unityMapJson.layers[0].chunks[0].tiles[2 * 32 + 2]}, (3,2)=${unityMapJson.layers[0].chunks[0].tiles[2 * 32 + 3]}, collision=${unityTsJson.tiles[0].collision}, friction=${unityTsJson.tiles[0].attributes?.friction}, diff ${unityImgDiff}) đều khớp bản đã sửa.`,
  );

  // 6. Agent proposes (decided from live capabilities contract + real HTTP responses)
  const app = await serveStudio(root, { port: 0, agentWriteToken: WRITE_TOKEN });
  try {
    const origin = new URL(app.url).origin;
    const capRes = await callAgent(origin, 'capabilities', {});
    const liveOps = (capRes.body?.data?.operations ?? {}) as Record<string, { access: string }>;
    const listRes = await callAgent(origin, 'tilemaps.list', {}, saved.id);
    const listedMap = listRes.body?.data?.tilemaps?.find((m: { id: string }) => m.id === mapId);
    const editRes = await callAgent(origin, 'tilemap.edit', { mapId }, saved.id, saved.revision, true);
    const contractOps = Object.keys(agentOperations).sort();
    const liveOpKeys = Object.keys(liveOps).sort();
    const mutationOps = Object.entries(agentOperations).filter(([, v]) => v.access === 'mutation').map(([k]) => k);
    const unknownEdit = editRes.status === 404 && editRes.body?.error?.code === 'UNKNOWN_OPERATION';
    const readOk = capRes.status === 200 && isDeepStrictEqual(liveOpKeys, contractOps) && listRes.status === 200 && listedMap?.id === mapId;
    if (!readOk || (!unknownEdit && editRes.status !== 200)) throw new Error(`tile/agent-proposes: phản hồi không kết luận được (tilemap.edit HTTP ${editRes.status}).`);
    const trip = await proposalRoundTrip(join(runDir, 'tile-agent'), root, saved.id, { x: 16, y: 16, w: 16, h: 16 }), passed = trip.ok;
    record(
      'tile', 'agent-proposes', passed ? 'PASS' : 'FAIL',
      `${trip.note}. Agent API v1: capabilities HTTP ${capRes.status} (khớp contract=${isDeepStrictEqual(liveOpKeys, contractOps)}), tilemaps.list HTTP ${listRes.status} (thấy '${listedMap?.id}' ${listedMap?.cells?.w}x${listedMap?.cells?.h}); ${mutationOps.length} mutation [${mutationOps.join(', ')}], tilemap.edit trả HTTP ${editRes.status} ${editRes.body?.error?.code} (xác nhận thiếu op=${unknownEdit}).`,
    );
  } finally { await app.close(); }

  // 7. Approve
  const prodDoc = store.load(saved.id);
  prodDoc.studio!.production = emptyProduction();
  prodDoc.studio!.production.assets.push({ assetId: grassAsset.id, kind: 'tileset', profileId: null, approved: null });
  let rev = store.save(prodDoc.id, prodDoc.revision, prodDoc, 'Register tileset production');
  const draftStatus = productionCatalog(rev).assets[grassAsset.id].status;
  const mapShaBefore = productionCatalog(rev).maps[mapId];

  const appDoc = store.load(rev.id);
  appDoc.studio!.production!.assets[0].approved = productionCatalog(appDoc).assets[grassAsset.id].stamp;
  rev = store.save(appDoc.id, appDoc.revision, appDoc, 'Approve tileset');
  const approvedStatus = productionCatalog(rev).assets[grassAsset.id].status;

  const colDoc = store.load(rev.id);
  setTileCollision(colDoc, tsId, 1, 'solid');
  rev = store.save(colDoc.id, colDoc.revision, colDoc, 'Change collision');
  const mapShaAfter = productionCatalog(rev).maps[mapId];

  const pxDoc = store.load(rev.id, true);
  const pxCel = celFor(pxDoc.assets[0], pxDoc.assets[0].layers[0].id, pxDoc.assets[0].frames[0].id, true)!;
  pxCel.data![10] = 0xabcdef99;
  delete pxCel.blob;
  const staleStatus = productionCatalog(store.save(pxDoc.id, pxDoc.revision, pxDoc, 'Mutate atlas pixel')).assets[grassAsset.id].status;
  record(
    'tile', 'approve', draftStatus === 'draft' && approvedStatus === 'approved' && mapShaBefore !== mapShaAfter && staleStatus === 'stale' ? 'PASS' : 'FAIL',
    `productionCatalog cho tileset: ${draftStatus}->${approvedStatus}, đổi collision làm mapSha đổi (${mapShaBefore.slice(0, 8)}->${mapShaAfter.slice(0, 8)}), đổi 1 px atlas chuyển thành ${staleStatus}.`,
  );
}

async function auditScene(runDir: string, record: Recorder): Promise<void> {
  const root = join(runDir, 'scene-project');
  mkdirSync(root, { recursive: true });
  const store = new PixelStore(root);

  // 1. Create
  const { asset: grassAsset } = buildBiomeAsset('grass-overhang', { tileSize: 16, seed: 5 });
  const chestProp = buildRpgPropAsset('treasure-chest');
  const draftProp = newAsset('Draft Prop', 16, 16);
  celFor(draftProp, draftProp.layers[0].id, draftProp.frames[0].id, true)!.data!.fill(0x55aa77ff);

  const doc0 = store.create('Scene Audit', 32, 32);
  doc0.assets = [grassAsset, chestProp, draftProp];
  const tsId = registerTileset(doc0, grassAsset.id, grassAsset.frames[0].id, 16, 'Scene Grass', 'sgrass');
  const mapId = createMap(doc0, tsId, 'Scene Map', 8, 6, 'smap');
  const mapStroke = new MapStroke(doc0, mapId, getMap(doc0, mapId).layers[0].id);
  for (let y = 1; y < 5; y++) for (let x = 1; x < 7; x++) mapStroke.set(x, y, 1, true);
  mapStroke.commit();
  let saved = store.save(doc0.id, doc0.revision, doc0, 'Base scene map');

  const catalog0 = productionCatalog(saved);
  const setupDoc = store.load(saved.id);
  setupDoc.studio ??= { version: 1 };
  setupDoc.studio.resources ??= {};
  setupDoc.studio.production = emptyProduction();
  setupDoc.studio.production.assets.push(
    { assetId: chestProp.id, kind: 'prop', profileId: null, approved: catalog0.assets[chestProp.id].stamp },
    { assetId: draftProp.id, kind: 'prop', profileId: null, approved: null },
    { assetId: grassAsset.id, kind: 'tileset', profileId: null, approved: catalog0.assets[grassAsset.id].stamp },
  );
  setupDoc.studio.production.collections.push({ id: 'scene-pack', name: 'Scene Pack', profileId: null, assets: [chestProp.id] });
  setupDoc.studio.production.scenes.push({
    id: 'courtyard_scene', name: 'Courtyard Scene', mapId, mapSha256: catalog0.maps[mapId],
    placements: [{ id: 'p_chest', assetId: chestProp.id, tagId: null, x: 40, y: 48, stamp: catalog0.assets[chestProp.id].stamp }],
  });

  const importedE8 = importNativeSceneFromDirectory(join(REPO_ROOT, 'test', 'fixtures', 'native-scene-e8', 'mistfen-ferry-landing', 'day'));
  const resStore = store.resourceStore(saved.id);
  for (const [resId, res] of Object.entries(importedE8.resources)) setupDoc.studio.resources[resId] = resStore.put(res);
  setupDoc.studio.production.nativeScenes = [importedE8.record];
  saved = store.saveNativeScene(setupDoc.id, setupDoc.revision, setupDoc, 'Create scenes');

  const createdProd = saved.studio?.production?.scenes[0];
  const createdNs = saved.studio?.production?.nativeScenes?.[0];
  const nativeSceneId = importedE8.record.id;
  const createOk =
    saved.revision === 3 &&
    createdProd?.id === 'courtyard_scene' && createdProd.placements.length === 1 &&
    createdNs?.id === nativeSceneId && createdNs.engineSnapshot.width === 320 && createdNs.engineSnapshot.height === 208 &&
    createdNs.engineSnapshot.tilemap.ids.length === 260 && createdNs.studioState.approval.status === 'UNREVIEWED';
  record(
    'scene', 'create', createOk ? 'PASS' : 'FAIL',
    `Tạo và lưu (rev ${saved.revision}): ProductionScene '${createdProd?.id}' (${createdProd?.placements.length} placement) + NativeScene '${createdNs?.id}' (${createdNs?.engineSnapshot.width}x${createdNs?.engineSnapshot.height}, ${createdNs?.engineSnapshot.tilemap.ids.length} tile, status=${createdNs?.studioState.approval.status}).`,
  );

  // 2. Edit + capture pre-save reference render BEFORE saving
  const previewBefore: ScenePreview = wireParse(Buffer.from(productionRequest({ mode: 'production', operation: 'scene', root, projectId: saved.id, revision: saved.revision, sceneId: 'courtyard_scene' }).data).toString('utf8'));
  const imgBefore = renderSceneFrame(previewBefore, sceneFrameIndices(previewBefore, 0));

  const editDoc = store.load(saved.id);
  editDoc.studio!.production!.scenes[0].placements[0].x = 64;
  const nsRec = editDoc.studio!.production!.nativeScenes![0];
  const preEditBuffers = loadNativeSceneBuffers(store, saved, saved.studio!.production!.nativeScenes![0]);
  const preEditNsRender = renderNativeScene(nsRec, preEditBuffers, { mode: 'composite', applyOverrides: true });

  const stand = nsRec.engineSnapshot.interactions[0].stand!;
  const newActorPos = { x: stand.x - 4, y: stand.y };
  const walkableOk = fitsWalkable(nsRec.engineSnapshot, newActorPos);
  nsRec.studioState.revision += 1;
  nsRec.studioState.actorOverrides.surveyor = { ...newActorPos };
  nsRec.studioState.layerVisibility['supply-barrel'] = false;
  nsRec.studioState.interactionOverrides['primary-landmark'] = {
    label: 'Bến phà Mistfen — Kiểm kê', linkedEntityId: 'mooring-2', stand, note: 'Audit T14.6B',
  };
  // Capture reference render & state BEFORE save
  const preSaveNsRender = renderNativeScene(nsRec, preEditBuffers, { mode: 'composite', applyOverrides: true });
  const nsEditPxDiff = compareRgbaExact(preEditNsRender.data, preSaveNsRender.data).diffPixels;
  const expectedStudioState = structuredClone(nsRec.studioState);
  const expectedProdScene = structuredClone(editDoc.studio!.production!.scenes[0]);

  let protectedBlocked = false;
  try {
    const tampered = structuredClone(editDoc);
    tampered.studio!.production!.nativeScenes![0].engineSnapshot.tilemap.ids[0] ^= 1;
    store.save(tampered.id, tampered.revision, tampered, 'Illegal tamper');
  } catch (err) { protectedBlocked = /PROTECTED_ENGINE_SOURCE/.test((err as Error).message); }

  const prevRev = editDoc.revision;
  const sceneExpectedCels = new Map<string, Uint32Array>();
  for (const a of store.load(saved.id, true).assets) {
    for (const l of a.layers) for (const f of a.frames) {
      const d = celFor(a, l.id, f.id)?.data;
      if (d) sceneExpectedCels.set(`${l.id}:${f.id}`, d.slice());
    }
  }
  saved = store.save(editDoc.id, prevRev, editDoc, 'Edit scenes');
  const saveCheck = verifySavedOnDisk(store, saved, prevRev, sceneExpectedCels, d =>
    isDeepStrictEqual(d.studio?.production?.scenes[0], expectedProdScene) &&
    isDeepStrictEqual(d.studio?.production?.nativeScenes?.[0]?.studioState, expectedStudioState),
  );

  const previewAfter: ScenePreview = wireParse(Buffer.from(productionRequest({ mode: 'production', operation: 'scene', root, projectId: saved.id, revision: saved.revision, sceneId: 'courtyard_scene' }).data).toString('utf8'));
  const prodRenderDiff = diffPixels(imgBefore.data, renderSceneFrame(previewAfter, sceneFrameIndices(previewAfter, 0)).data);
  record(
    'scene', 'edit', walkableOk && protectedBlocked && prodRenderDiff > 0 && nsEditPxDiff > 0 ? 'PASS' : 'FAIL',
    `ProductionScene dịch placement x 40->64 (đổi ${prodRenderDiff} px); NativeScene đặt 3 studioState override (surveyor=(${newActorPos.x},${newActorPos.y}) walkable=${walkableOk}, đổi ${nsEditPxDiff} px kết xuất) và chặn sửa nguồn gốc (${protectedBlocked ? 'PROTECTED_ENGINE_SOURCE' : 'KHÔNG CHẶN'}).`,
  );
  record('scene', 'save', saveCheck.ok ? 'PASS' : 'FAIL', `PixelStore.save: ${saveCheck.detail}`);

  // 3. Reopen with a NEW PixelStore & compare against PRE-SAVE reference render and full studioState
  const reopenStore = new PixelStore(root);
  const reopened = reopenStore.load(saved.id, true);
  const reProdScene = reopened.studio!.production!.scenes[0];
  const reNs = reopened.studio!.production!.nativeScenes![0];
  const reRendered = renderNativeScene(reNs, loadNativeSceneBuffers(reopenStore, reopened, reNs), { mode: 'composite', applyOverrides: true });
  const nsReopenDiff = compareRgbaExact(reRendered.data, preSaveNsRender.data).diffPixels;
  const stateExact = isDeepStrictEqual(reNs.studioState, expectedStudioState);
  const prodSceneExact = isDeepStrictEqual(reProdScene, expectedProdScene);
  record(
    'scene', 'reopen',
    prodSceneExact && stateExact && reNs.protectedSha256 === importedE8.record.protectedSha256 && nsReopenDiff === 0 ? 'PASS' : 'FAIL',
    `PixelStore mới mở lại rev ${reopened.revision}: ProductionScene khớp=${prodSceneExact}, toàn bộ NativeScene studioState khớp=${stateExact}, so kết xuất với ảnh chụp TRƯỚC khi lưu lệch ${nsReopenDiff}/${reRendered.data.length} px.`,
  );

  // 4. Agent proposes + 5. Approve (both through live Studio HTTP server)
  const app = await serveStudio(root, { port: 0, agentWriteToken: WRITE_TOKEN });
  try {
    const origin = new URL(app.url).origin;
    const beforePlacements = structuredClone(store.load(saved.id).studio!.production!.scenes[0].placements);
    const listRes = await callAgent(origin, 'scenes.list', {}, saved.id);
    const draftPlace = await callAgent(origin, 'scene.place', { sceneId: 'courtyard_scene', placementId: null, assetId: draftProp.id, tagId: null, x: 20, y: 20 }, saved.id, saved.revision, true);
    const afterDraftPlacements = store.load(saved.id).studio!.production!.scenes[0].placements;

    const approvedPlace = await callAgent(origin, 'scene.place', { sceneId: 'courtyard_scene', placementId: null, assetId: chestProp.id, tagId: null, x: 88, y: 52 }, saved.id, saved.revision, true);
    const afterPlacePlacements = store.load(saved.id).studio!.production!.scenes[0].placements;
    const added = afterPlacePlacements.find(p => p.assetId === chestProp.id && p.x === 88 && p.y === 52);

    const rollback = await callAgent(origin, 'project.rollback', { snapshotId: approvedPlace.body?.data?.receipt?.snapshotId }, saved.id, approvedPlace.body?.revision, true);
    const afterRollbackPlacements = store.load(saved.id).studio!.production!.scenes[0].placements;
    saved = store.load(saved.id);

    const agentOk =
      listRes.status === 200 &&
      draftPlace.body?.error?.code === 'STALE_SOURCE' && isDeepStrictEqual(afterDraftPlacements, beforePlacements) &&
      approvedPlace.status === 200 && afterPlacePlacements.length === beforePlacements.length + 1 && Boolean(added) &&
      rollback.status === 200 && isDeepStrictEqual(afterRollbackPlacements, beforePlacements);
    record(
      'scene', 'agent-proposes', agentOk ? 'PASS' : 'FAIL',
      `Agent API v1 trên ProductionScene: placement trước=${beforePlacements.length}, draft bị chặn (${draftPlace.body?.error?.code}, giữ ${afterDraftPlacements.length}), scene.place (88,52) HTTP ${approvedPlace.status} tăng lên ${afterPlacePlacements.length} (đọc đĩa khớp=${Boolean(added)}), rollback HTTP ${rollback.status} về đúng ${afterRollbackPlacements.length} placement ban đầu (NativeScene chưa có op trong Agent API v1).`,
    );

    // Approve via real HTTP routes: export blocked 409 -> POST /native-scenes/:id/review -> reopen via new PixelStore
    const blockedRes = await fetch(`${app.url}api/pixel/projects/${saved.id}/native-scenes/${nativeSceneId}/export`, {
      method: 'POST', headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ revision: saved.revision, requireApproved: true }),
    });
    const blockedBody = await blockedRes.json() as { diagnostic?: { code?: string } };
    const revRes = await fetch(`${app.url}api/pixel/projects/${saved.id}/native-scenes/${nativeSceneId}/review`, {
      method: 'POST', headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ revision: saved.revision, status: 'APPROVED', note: 'Audit T14.6B HTTP review' }),
    });
    const revPayload = wireParse(await revRes.text());
    saved = store.load(saved.id);
    const reopenedApproved = new PixelStore(root).load(saved.id).studio!.production!.nativeScenes![0].studioState.approval;
    const approveOk =
      blockedRes.status === 409 && blockedBody?.diagnostic?.code === 'UNAPPROVED_SCENE' && revRes.status === 200 &&
      revPayload?.approval?.status === 'APPROVED' &&
      reopenedApproved.status === 'APPROVED' &&
      reopenedApproved.approvedRevision === expectedStudioState.revision &&
      reopenedApproved.approvedSourceRevision === importedE8.record.engineSnapshot.sourceRevision &&
      reopenedApproved.note === 'Audit T14.6B HTTP review';
    record(
      'scene', 'approve', approveOk ? 'PASS' : 'FAIL',
      `Route /native-scenes/${nativeSceneId}/export chặn UNREVIEWED (HTTP ${blockedRes.status} ${blockedBody?.diagnostic?.code}), POST /review trả HTTP ${revRes.status}, mở lại bằng PixelStore mới giữ status=${reopenedApproved.status} (approvedRevision=${reopenedApproved.approvedRevision}, note khớp=${reopenedApproved.note === 'Audit T14.6B HTTP review'}).`,
    );
  } finally { await app.close(); }

  // 6. Export
  const nsExp = exportNativeScenePackage(store, saved, nativeSceneId, { requireApproved: true });
  const nsFiles = unzipStored(Buffer.from(nsExp.data));
  const expSceneJson = JSON.parse(nsFiles['mistfen-ferry-landing/day/scene.json'].toString('utf8'));
  const expManifest = JSON.parse(nsFiles['export-manifest.json'].toString('utf8')) as { approval: { status: string } };
  validateUnityE8SceneData(expSceneJson);

  const prodPkg = productionRequest({ mode: 'production', operation: 'package', root, projectId: saved.id, revision: saved.revision, collectionId: 'scene-pack', sceneId: 'courtyard_scene' });
  const prodFiles = unzipStored(Buffer.from(prodPkg.data));
  const prodJson = JSON.parse(prodFiles['production.json'].toString('utf8')) as { scene?: { image: string } };
  const previewPng = prodJson.scene ? decodePng(prodFiles[prodJson.scene.image]) : null;
  const exportOk =
    isDeepStrictEqual(expSceneJson.spawn, newActorPos) &&
    expManifest.approval.status === 'APPROVED' &&
    Boolean(prodFiles['map/map.zip']) && previewPng?.w === 128 && previewPng?.h === 96;
  record(
    'scene', 'export', exportOk ? 'PASS' : 'FAIL',
    `exportNativeScenePackage (${nsExp.data.byteLength} B, ${Object.keys(nsFiles).length} tệp) đạt validateUnityE8SceneData với spawn=(${expSceneJson.spawn.x},${expSceneJson.spawn.y}) và status=${expManifest.approval.status}; production.zip (${prodPkg.data.byteLength} B) có preview ${previewPng?.w}x${previewPng?.h} và map/map.zip.`,
  );
}

async function auditClip(runDir: string, record: Recorder): Promise<void> {
  const root = join(runDir, 'clip-project');
  mkdirSync(root, { recursive: true });
  const store = new PixelStore(root);

  // 1. Create
  const ranger = buildStarterAsset('ranger-96-side');
  const doc0 = store.create('Clip Audit', ranger.w, ranger.h);
  doc0.assets = [ranger];
  let saved = store.save(doc0.id, doc0.revision, doc0, 'Add Forest Ranger clips');
  const savedClip0 = store.load(saved.id, true).assets[0];
  const createOk =
    saved.revision === 2 &&
    savedClip0.w === 96 && savedClip0.h === 64 &&
    savedClip0.frames.length === 86 && savedClip0.tags.length === 9 &&
    hasOpaque(composite(savedClip0, savedClip0.frames[0].id).data) &&
    savedClip0.metadata.pivot !== undefined;
  record(
    'clip', 'create', createOk ? 'PASS' : 'FAIL',
    `buildStarterAsset('ranger-96-side') tạo và lưu (rev ${saved.revision}): ${savedClip0.w}x${savedClip0.h}, ${savedClip0.frames.length} frame (frame 0 có pixel), ${savedClip0.tags.length} tag [${savedClip0.tags.map(t => t.name).join(', ')}].`,
  );

  // 2. Edit (compare snapshots before & after)
  const working = store.load(saved.id, true);
  const clipAsset = working.assets[0];
  const layerId = clipAsset.layers[0].id;
  const f0 = clipAsset.frames[0], f1 = clipAsset.frames[1];
  const origDur0 = f0.duration;
  const beforeF0 = composite(clipAsset, f0.id).data.slice();
  const beforeF1 = composite(clipAsset, f1.id).data.slice();

  f0.duration = origDur0 + 20;
  const cel0 = celFor(clipAsset, layerId, f0.id, true)!;
  const cel1 = celFor(clipAsset, layerId, f1.id, true)!;
  for (const [x, y, c] of [[1, 1, 0xff4455ff], [2, 1, 0x44ff55ff], [3, 1, 0x4455ffff], [4, 1, 0xffff44ff]] as const) {
    cel0.data![y * clipAsset.w + x] = c;
  }
  delete cel0.blob;

  let erasedAt: [number, number] | null = null;
  for (let y = 0; y < clipAsset.h && !erasedAt; y++) for (let x = 0; x < clipAsset.w; x++) {
    const idx = y * clipAsset.w + x;
    if ((cel1.data![idx] & 255) === 255) { cel1.data![idx] = 0; erasedAt = [x, y]; break; }
  }
  delete cel1.blob;

  const expectedHitbox = { x: 24, y: 12, w: 32, h: 48 };
  const expectedEvents = [{ frame: 0, name: 'step' }];
  clipAsset.metadata.hitbox = { ...expectedHitbox };
  clipAsset.metadata.events = structuredClone(expectedEvents);

  const f0Diff = diffPixels(beforeF0, composite(clipAsset, f0.id).data);
  const f1Diff = diffPixels(beforeF1, composite(clipAsset, f1.id).data);
  const editOk =
    erasedAt !== null && f0Diff === 4 && f1Diff === 1 && f0.duration === origDur0 + 20 &&
    isDeepStrictEqual(clipAsset.metadata.hitbox, expectedHitbox) &&
    isDeepStrictEqual(clipAsset.metadata.events, expectedEvents);
  record(
    'clip', 'edit', editOk ? 'PASS' : 'FAIL',
    `So ảnh trước/sau: frame 0 đổi thực tế ${f0Diff} px và duration ${origDur0}->${f0.duration} ms, frame 1 xóa thực tế ${f1Diff} px tại (${erasedAt?.[0]},${erasedAt?.[1]}), hitbox khớp=${isDeepStrictEqual(clipAsset.metadata.hitbox, expectedHitbox)} (32x48), event khớp=${isDeepStrictEqual(clipAsset.metadata.events, expectedEvents)} ('step').`,
  );

  const expectedFrames: FrameSnap[] = clipAsset.frames.map(f => ({ id: f.id, duration: f.duration, rgba: composite(clipAsset, f.id).data.slice() }));
  const expectedTags = structuredClone(clipAsset.tags);
  const expectedPivot = structuredClone(clipAsset.metadata.pivot);

  // 3. Save (verify revision + all 86 cel blobs on disk)
  const expectedClipCels = new Map(clipAsset.frames.map(f => [`${layerId}:${f.id}`, celFor(clipAsset, layerId, f.id)!.data!.slice()] as const));
  const prevRev = working.revision;
  saved = store.save(working.id, prevRev, working, 'Edit clip');
  const saveCheck = verifySavedOnDisk(store, saved, prevRev, expectedClipCels);
  record('clip', 'save', saveCheck.ok ? 'PASS' : 'FAIL', `PixelStore.save: ${saveCheck.detail}`);

  // 4. Reopen with a NEW PixelStore
  const reopenedDoc = new PixelStore(root).load(saved.id, true);
  const reopened = reopenedDoc.assets[0];
  const cmp = compareFrames(reopened, expectedFrames);
  const metaOk =
    isDeepStrictEqual(reopened.tags, expectedTags) &&
    isDeepStrictEqual(reopened.metadata.pivot, expectedPivot) &&
    isDeepStrictEqual(reopened.metadata.hitbox, expectedHitbox) &&
    isDeepStrictEqual(reopened.metadata.events, expectedEvents);
  record(
    'clip', 'reopen', cmp.pxDiffs === 0 && cmp.durDiffs === 0 && metaOk ? 'PASS' : 'FAIL',
    `PixelStore mới mở lại rev ${reopenedDoc.revision}: lệch ${cmp.pxDiffs}/${cmp.totalPx} px trên ${expectedFrames.length} frame, lệch thời lượng ${cmp.durDiffs}, tags/pivot/hitbox/events khớp=${metaOk}.`,
  );

  // 5. Agent proposes: NOT_RUN citing T14.5
  record(
    'clip', 'agent-proposes', 'NOT_RUN',
    'Không chạy cầu nối agent thật trong lượt kiểm kê này; bằng chứng trước đó ở docs/tasks/T14.5-agents.md (src/node/bridge đã nghiệm thu Claude/Codex/Antigravity đề xuất và ghép khung trên Ranger; Studio Agent API v1 chỉ có animations.list chỉ đọc).',
  );

  // 6. Export: decode and compare EVERY frame's pixels & duration in strip.zip AND Unity ZIP; state exact GIF limitation
  const idleTag = reopened.tags.find(t => t.name === 'idle') ?? reopened.tags[0];
  const idleSeq = playback(reopened, idleTag.id);
  const frameById = new Map(expectedFrames.map((f, idx) => [f.id, { ...f, index: idx }]));

  const stripFiles = unzipStored(Buffer.from(exportPixel({ document: reopenedDoc, assetId: reopened.id, tagId: idleTag.id, format: 'strip' }).data));
  const stripPng = decodePng(stripFiles['image.png']);
  const stripJson = JSON.parse(stripFiles['image.json'].toString('utf8')) as {
    frames: Record<string, { frame: { x: number; y: number; w: number; h: number }; duration: number }>;
    meta: { pxl: { playback: { frameId: string; duration: number }[] } };
  };
  const stripRects = Object.values(stripJson.frames);
  let stripPxDiffs = 0, stripDurDiffs = 0;
  for (let i = 0; i < idleSeq.length; i++) {
    const exp = frameById.get(idleSeq[i].frame.id)!;
    const rect = stripRects[i];
    const pb = stripJson.meta.pxl.playback[i];
    if (!rect || !pb || pb.duration !== exp.duration || rect.duration !== exp.duration) stripDurDiffs++;
    stripPxDiffs += diffSubRect(stripPng, rect?.frame, exp.rgba, reopened.w, reopened.h);
  }

  const gifBuf = Buffer.from(exportPixel({ document: reopenedDoc, assetId: reopened.id, tagId: idleTag.id, format: 'gif' }).data);
  const gifBasicOk = gifBuf.subarray(0, 6).toString('ascii') === 'GIF89a' &&
    gifBuf.readUInt16LE(6) === reopened.w && gifBuf.readUInt16LE(8) === reopened.h && gifBuf[gifBuf.length - 1] === 0x3b;

  const unityPkg = exportUnityPackage({ characters: [{ id: 'ranger', asset: reopened }] });
  writeFileSync(join(runDir, 'clip-unity.zip'), unityPkg.zip);
  const unityFiles = unzipStored(unityPkg.zip);
  const unityManifest = JSON.parse(unityFiles['unity-package.json'].toString('utf8')) as UnityPackageManifest;
  const cm = unityManifest.characters[0];
  const unitySheet = decodePng(unityFiles[cm.sheet]);
  let unityCheckedFrames = 0, unityPxDiffs = 0, unityDurDiffs = 0, unityHitboxDiffs = 0, unityEventDiffs = 0;
  for (const tag of reopened.tags) {
    const uClip = cm.clips.find(c => c.name === tag.name);
    const seq = playback(reopened, tag.id);
    if (!uClip || uClip.frames.length !== seq.length) { unityDurDiffs += seq.length; continue; }
    for (let i = 0; i < seq.length; i++) {
      const exp = frameById.get(seq[i].frame.id)!;
      const uf = uClip.frames[i];
      unityCheckedFrames++;
      if (uf.durationMs !== exp.duration) unityDurDiffs++;
      unityPxDiffs += diffSubRect(unitySheet, uf, exp.rgba, reopened.w, reopened.h);
      if (!isDeepStrictEqual(uf.hitbox, expectedHitbox)) unityHitboxDiffs++;
      const expEv = exp.index === 0 ? ['step'] : undefined;
      if (!isDeepStrictEqual(uf.events, expEv)) unityEventDiffs++;
    }
  }
  const expectedPivotPx = { x: Math.round((reopened.metadata.pivot?.x ?? 0) * reopened.w), y: Math.round((reopened.metadata.pivot?.y ?? 0) * reopened.h) };
  const unityMetaOk = cm.name === reopened.name && cm.w === 96 && cm.h === 64 && cm.clips.length === reopened.tags.length && isDeepStrictEqual(cm.pivotPx, expectedPivotPx);
  const exportOk =
    stripPxDiffs === 0 && stripDurDiffs === 0 && stripRects.length === idleSeq.length &&
    unityCheckedFrames === expectedFrames.length && unityPxDiffs === 0 && unityDurDiffs === 0 &&
    unityHitboxDiffs === 0 && unityEventDiffs === 0 && unityMetaOk && gifBasicOk;
  record(
    'clip', 'export', exportOk ? 'PASS' : 'FAIL',
    `strip.zip kiểm đủ ${idleSeq.length}/${idleSeq.length} khung idle (lệch ${stripPxDiffs} px, ${stripDurDiffs} duration); Unity ZIP (${unityPkg.zip.length} B) kiểm đủ ${unityCheckedFrames}/${expectedFrames.length} khung của ${cm.clips.length} clip (lệch ${unityPxDiffs} px, ${unityDurDiffs} duration, ${unityHitboxDiffs} hitbox, ${unityEventDiffs} event); GIF (${gifBuf.length} B) chỉ kiểm được header GIF89a, cỡ 96x64 và byte kết thúc 0x3b — chưa kiểm chứng được pixel và delay từng khung trong GIF vì repo chưa có bộ giải mã GIF.`,
  );

  // 7. Approve
  const prodDoc = store.load(saved.id);
  prodDoc.studio ??= { version: 1 };
  prodDoc.studio.production = emptyProduction();
  prodDoc.studio.production.assets.push({ assetId: reopened.id, kind: 'animation', profileId: null, approved: null });
  prodDoc.studio.production.collections.push({ id: 'clip-pack', name: 'Clip Pack', profileId: null, assets: [reopened.id] });
  let rev = store.save(prodDoc.id, prodDoc.revision, prodDoc, 'Register clip production');
  const draftStatus = productionCatalog(rev).assets[reopened.id].status;

  const appDoc = store.load(rev.id);
  appDoc.studio!.production!.assets[0].approved = productionCatalog(appDoc).assets[reopened.id].stamp;
  rev = store.save(appDoc.id, appDoc.revision, appDoc, 'Approve clip');
  const approvedStatus = productionCatalog(rev).assets[reopened.id].status;
  const pkgManifest = JSON.parse(unzipStored(Buffer.from(productionRequest({ mode: 'production', operation: 'package', root, projectId: rev.id, revision: rev.revision, collectionId: 'clip-pack' }).data))['production.json'].toString('utf8')) as { assets: { id: string; approved: boolean; kind: string }[] };
  const pkgRow = pkgManifest.assets.find(a => a.id === reopened.id);

  const staleEdit = store.load(rev.id, true);
  staleEdit.assets[0].frames[0].duration += 10;
  const staleStatus = productionCatalog(store.save(staleEdit.id, staleEdit.revision, staleEdit, 'Mutate duration')).assets[reopened.id].status;
  record(
    'clip', 'approve',
    draftStatus === 'draft' && approvedStatus === 'approved' && pkgRow?.approved === true && pkgRow?.kind === 'animation' && staleStatus === 'stale' ? 'PASS' : 'FAIL',
    `productionCatalog (kind=${pkgRow?.kind}): ${draftStatus}->${approvedStatus} (production.zip approved=${pkgRow?.approved}), đổi duration +10 ms chuyển thành ${staleStatus} (duyệt mỹ thuật do chủ dự án quyết định riêng).`,
  );
}

function auditMissingKind(row: 'icon' | 'effect', label: string, builderRe: RegExp, kitRe: RegExp, unityRe: RegExp, enumRe: RegExp, enumFiles: readonly string[], record: Recorder): void {
  const b = searchMatches(['src', 'studio'], builderRe);
  const k = searchMatches(['src/studio/pixel/starter-kits.ts'], kitRe);
  const u = searchMatches(['src/node/studio/unity-export.ts'], unityRe);
  const e = searchMatches(enumFiles, enumRe).map(h => h.loc);
  const msg = `Chưa có chức năng chuyên biệt cho ${label} trong sản phẩm (đã tìm builder/starter-kits/unity-export: ${b.length} builder, ${k.length} starter kit, ${u.length} mục xuất Unity; chỉ có nhãn enum/rubric ở ${e.join(', ')}).`;
  for (const col of ['create', 'edit', 'save', 'reopen', 'agent-proposes', 'approve', 'export'] as const) record(row, col, 'NOT_RUN', msg);
}

function auditStaticSuspicions(record: Recorder): void {
  const unityRe = /\b(exportUnityPackage|buildKnightCourtyardSlicePackage|buildPlatformerVerticalSlicePackage|unity-export|unity-package)\b/;
  const uiUnity = searchMatches(['studio'], unityRe);
  const serverUnity = searchMatches(['src/node/studio'], unityRe).filter(h => !h.loc.startsWith('src/node/studio/unity-export.ts:'));
  const scriptUnity = searchMatches(['scripts'], unityRe);
  const scriptUnityCalls = scriptUnity.filter(h => !/^import\b/.test(h.line)).map(h => h.loc);
  const scriptUnityImports = scriptUnity.filter(h => /^import\b/.test(h.line)).map(h => h.loc);
  record(
    'suspicion', 'S2', uiUnity.length === 0 || serverUnity.length === 0 ? 'CONFIRMED' : 'NOT_CONFIRMED',
    `Xuất Unity từ giao diện: studio/=${uiUnity.length}, route server=${serverUnity.length}; scripts/ gọi tại [${scriptUnityCalls.join(', ')}] (import tại [${scriptUnityImports.join(', ')}]).`,
  );

  const propRe = /\b(buildRpgPropAsset|RPG_PROP_SPECS|rpg-props)\b/;
  const uiProp = searchMatches(['studio'], propRe).filter(h => !h.loc.startsWith('studio/e2e/'));
  const serverProp = searchMatches(['src/node/studio'], propRe).filter(h => !h.loc.startsWith('src/node/studio/unity-export.ts:'));
  const kitProp = searchMatches(['src/studio/pixel/starter-kits.ts'], propRe);
  const propCalls = searchMatches(['src', 'scripts'], /\bbuildRpgPropAsset\s*\(/).filter(h => !h.loc.startsWith('src/studio/rpg-props.ts:')).map(h => h.loc);
  const propImports = searchMatches(['src', 'scripts'], /\b(buildRpgPropAsset|rpg-props)\b/)
    .filter(h => !h.loc.startsWith('src/studio/rpg-props.ts:') && !/\bbuildRpgPropAsset\s*\(/.test(h.line)).map(h => h.loc);
  record(
    'suspicion', 'S3', uiProp.length === 0 && serverProp.length === 0 && kitProp.length === 0 ? 'CONFIRMED' : 'NOT_CONFIRMED',
    `buildRpgPropAsset/rpg-props: studio/=${uiProp.length}, route server=${serverProp.length}, starter-kits=${kitProp.length}; lời gọi thực tế tại [${propCalls.join(', ')}]; import/re-export tại [${propImports.join(', ')}].`,
  );
}

function writeOutputs(runDir: string, records: AuditRecord[], unityOverrides: Map<string, { state: CellState; evidence: string }>): { pass: number; fail: number; notRun: number } {
  const cellMap = new Map<string, AuditRecord>();
  const suspicions: AuditRecord[] = [];
  for (const r of records) if (r.row === 'suspicion') suspicions.push(r); else cellMap.set(`${r.row}:${r.column}`, r);

  const ordered: AuditRecord[] = [];
  for (const row of ROWS) for (const col of COLUMNS) {
    let rec = cellMap.get(`${row}:${col}`);
    if (col === 'unity-import' && !rec) {
      const ov = unityOverrides.get(row);
      rec = ov
        ? { at: new Date().toISOString(), row, column: col, state: ov.state, evidence: ov.evidence }
        : { at: new Date().toISOString(), row, column: col, state: 'NOT_RUN', evidence: 'Chạy riêng (chưa có tệp .cache/t14.6/b/unity.json).' };
    } else if (!rec) {
      rec = { at: new Date().toISOString(), row, column: col, state: 'NOT_RUN', evidence: 'Chưa chạy.' };
    }
    ordered.push(rec);
  }

  writeFileSync(join(runDir, 'evidence.ndjson'), [...ordered, ...suspicions].map(r => JSON.stringify(r)).join('\n') + '\n', 'utf8');
  let pass = 0, fail = 0, notRun = 0;
  for (const c of ordered) if (c.state === 'PASS') pass++; else if (c.state === 'FAIL') fail++; else notRun++;

  const lines: string[] = [
    '# Ma trận kiểm kê đường đi asset (T14.6B)', '',
    `- Thời điểm chạy: \`${new Date().toISOString()}\``,
    `- Thư mục bằng chứng: \`${relative(REPO_ROOT, runDir).replaceAll('\\', '/')}\``,
    `- Tổng kết 48 ô: **PASS=${pass}**, **FAIL=${fail}**, **NOT_RUN=${notRun}**`, '',
    '## Bảng ma trận', '',
    `| Loại asset | ${COLUMNS.join(' | ')} |`,
    `|---|${COLUMNS.map(() => '---').join('|')}|`,
    ...ROWS.map(row => `| ${ROW_LABELS[row]} | ${COLUMNS.map(col => ordered.find(c => c.row === row && c.column === col)!.state).join(' | ')} |`),
    '', '## Chi tiết từng ô', '',
  ];
  for (const row of ROWS) {
    lines.push(`### ${ROW_LABELS[row]}`, '');
    for (const col of COLUMNS) {
      const c = ordered.find(x => x.row === row && x.column === col)!;
      lines.push(`- **${col}**: \`${c.state}\` — ${c.evidence}`);
    }
    lines.push('');
  }
  lines.push('## Danh sách ô FAIL', '');
  const fails = ordered.filter(c => c.state === 'FAIL');
  if (!fails.length) lines.push('- Không có ô FAIL.');
  else for (const c of fails) lines.push(`- **${c.row} / ${c.column}**: ${c.evidence}`);
  lines.push('', '## Kiểm chứng nghi vấn S1–S4', '');
  for (const id of ['S1', 'S2', 'S3', 'S4']) {
    const s = suspicions.find(x => x.column === id);
    if (s) lines.push(`- **${id} (${s.state})**: ${s.evidence}`);
  }
  lines.push('');
  mkdirSync(AUDIT_BASE, { recursive: true });
  writeFileSync(join(AUDIT_BASE, 'matrix.md'), lines.join('\n'), 'utf8');
  return { pass, fail, notRun };
}

async function main(): Promise<void> {
  const runDir = join(AUDIT_BASE, `run-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  mkdirSync(runDir, { recursive: true });
  const records: AuditRecord[] = [];
  const record: Recorder = (row, column, state, evidence) => records.push({ at: new Date().toISOString(), row, column, state, evidence });

  await auditPropChest(runDir, record);
  await auditTile(runDir, record);
  await auditScene(runDir, record);
  await auditClip(runDir, record);
  auditMissingKind('icon', 'icon', /\b(buildIconAsset|buildUiIcon|createIconAsset|ICON_SPECS)\b/, /category:\s*['"](icon|ui|item)['"]/, /\b(icons|uiIcons)\s*[:?]/, /['"](icon|item|ui)['"]|icon_recognition/, ['src/studio/production.ts', 'src/studio/engine-adapter.ts', 'src/studio/art-review/rubrics.ts'], record);
  auditMissingKind('effect', 'effect (VFX)', /\b(buildVfxAsset|buildEffectAsset|createVfxAsset|VFX_SPECS|EFFECT_SPECS)\b/, /category:\s*['"](vfx|effect)['"]/, /\b(vfx|effects)\s*[:?]/, /['"]vfx['"]/, ['src/studio/production.ts', 'src/studio/engine-adapter.ts', 'src/studio/art-review/rubrics.ts', 'src/studio/art-review/types.ts'], record);
  auditStaticSuspicions(record);

  const counts = writeOutputs(runDir, records, loadUnityOverrides());
  const sSummary = ['S1', 'S2', 'S3', 'S4'].map(id => `${id}=${records.find(r => r.row === 'suspicion' && r.column === id)?.state ?? 'MISSING'}`).join(' ');
  console.log(`T14.6B audit done: PASS=${counts.pass} FAIL=${counts.fail} NOT_RUN=${counts.notRun} | ${sSummary} | run=${relative(REPO_ROOT, runDir).replaceAll('\\', '/')}`);
}

main().catch(err => { console.error(err); process.exitCode = 1; });
