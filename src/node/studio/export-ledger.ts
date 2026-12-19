import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isMainThread } from 'node:worker_threads';
import { isSafeId } from '../../studio/asset-library.ts';
import { isUnityName, maxExportFrameNumber, readExportId, type ExportIdClaim, type ExportLedger } from '../../studio/production.ts';
import { dataArray, dataBoolean, dataId, dataName, dataNumber, dataObject, dataUnique } from '../../studio/util/data.ts';
import { atomicWrite, safePath, StudioError } from './store.ts';
import type { ExportResult } from './render-result.ts';

export const emptyExportLedger = (): ExportLedger => ({ version: 1, assetIds: [], collectionIds: [], records: [] });

function validDigest(value: unknown): boolean {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

function validateNameMap(value: unknown, label: string, validate: (entry: unknown) => void): void {
  if (!value || typeof value !== 'object') throw Error(`${label}: phải là object.`);
  const keys = Object.keys(value);
  const map = dataObject(value, keys, label);
  for (const id of keys) {
    if (!isSafeId(id)) throw Error(`${label}: ID không hợp lệ.`);
    validate(map[id]);
  }
}

function validateLedger(value: unknown): ExportLedger {
  const ledger = dataObject(value, ['version', 'assetIds', 'collectionIds', 'records'], 'Lịch sử xuất');
  if (ledger.version !== 1) throw Error('Phiên bản lịch sử xuất không được hỗ trợ.');
  for (const field of ['assetIds', 'collectionIds'] as const) {
    for (const raw of dataArray(ledger[field], 0, Infinity, 'Mã đã dùng')) {
      const optional = field === 'assetIds' && raw && typeof raw === 'object'
        ? ['frames', 'clips', 'actions'].filter(key => Object.hasOwn(raw, key)) : [];
      const claim = dataObject(raw, ['exportId', 'owners', ...optional], 'Mã đã dùng');
      readExportId(claim.exportId);
      dataUnique(dataArray(claim.owners, 1, Infinity, 'Chủ của mã xuất').map(owner => {
        if (field === 'assetIds' && typeof owner === 'string' && owner.startsWith('asset:')) dataId(owner.slice(6), 'ID asset');
        else dataId(owner, 'Chủ của mã xuất');
        return owner;
      }), 'Chủ của mã xuất');
      if (Object.hasOwn(claim, 'frames')) validateNameMap(claim.frames, 'Số frame xuất',
        n => dataNumber(n, 0, maxExportFrameNumber, 'Số frame xuất', true));
      for (const field of ['clips', 'actions'] as const) if (Object.hasOwn(claim, field)) validateNameMap(claim[field], 'Tên clip xuất', name => {
        if (!isUnityName(name)) throw Error('Tên clip xuất không hợp lệ.');
      });
    }
  }
  for (const raw of dataArray(ledger.records, 0, 50, 'Các lần xuất')) {
    const r = dataObject(raw, ['id', 'time', 'kind', 'draft', 'collectionId', 'collectionName', 'collectionExportId', 'sceneId', 'filename', 'sha256', 'assets', 'inputs'], 'Lần xuất');
    dataId(r.id, 'ID lần xuất');
    if (typeof r.time !== 'string' || !Number.isFinite(Date.parse(r.time)) || !validDigest(r.sha256) ||
        (r.kind !== 'production' && r.kind !== 'unity') || typeof r.filename !== 'string' ||
        !/^(?:production(?:-draft)?|unity-[a-z0-9][a-z0-9_-]{0,45})\.zip$/.test(r.filename)) throw Error('Lần xuất không hợp lệ.');
    dataBoolean(r.draft, 'Bản nháp');
    dataId(r.collectionId, 'ID collection');
    dataName(r.collectionName, 'Tên collection');
    readExportId(r.collectionExportId);
    if (r.sceneId !== null) dataId(r.sceneId, 'ID cảnh');
    const assetIds = dataArray(r.assets, 1, Infinity, 'Asset đã xuất').map(rawAsset => {
      const a = dataObject(rawAsset, ['assetId', 'name', 'exportId', 'version', 'sha256'], 'Asset đã xuất');
      if (typeof a.name !== 'string' || !a.name.trim() || a.name.length > 100) throw Error('Tên asset đã xuất không hợp lệ.');
      readExportId(a.exportId);
      dataNumber(a.version, 1, 1_000_000, 'Phiên bản', true);
      if (!validDigest(a.sha256)) throw Error('Hash asset đã xuất không hợp lệ.');
      return dataId(a.assetId, 'ID asset');
    });
    dataUnique(assetIds, 'Asset đã xuất');
    const inputKeys = dataArray(r.inputs, 1, Infinity, 'Đầu vào gói xuất').map(rawInput => {
      const input = dataObject(rawInput, ['key', 'label', 'sha256'], 'Đầu vào gói xuất');
      if (typeof input.key !== 'string' || !input.key || typeof input.label !== 'string' || !input.label ||
          !validDigest(input.sha256)) throw Error('Đầu vào gói xuất không hợp lệ.');
      return input.key;
    });
    dataUnique(inputKeys, 'Đầu vào gói xuất');
  }
  return value as ExportLedger;
}

export function parseExportLedger(text: unknown): ExportLedger {
  try {
    if (typeof text !== 'string') throw Error('Nội dung phải là văn bản JSON.');
    return validateLedger(JSON.parse(text));
  } catch (error) {
    throw new StudioError(`Không đọc được exports.json: ${(error as Error).message}`, 409);
  }
}

export function readExportLedger(projectDir: string): ExportLedger {
  let text: string;
  try {
    text = readFileSync(safePath(projectDir, 'exports.json'), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptyExportLedger();
    throw new StudioError(`Không đọc được exports.json: ${(error as Error).message}`, 409);
  }
  return parseExportLedger(text);
}

function mergeClaims(claims: ExportIdClaim[], additions: ExportIdClaim[]): ExportIdClaim[] {
  for (const addition of additions) {
    const owners = new Set(addition.owners), merged = new Set<ExportIdClaim>();
    let found: boolean;
    do {
      found = false;
      for (const claim of claims) {
        if (claim.exportId !== addition.exportId || merged.has(claim) || !claim.owners.some(owner => owners.has(owner))) continue;
        merged.add(claim);
        for (const owner of claim.owners) owners.add(owner);
        found = true;
      }
    } while (found);
    const combined: ExportIdClaim = { exportId: addition.exportId, owners: [...owners] };
    for (const claim of [...claims.filter(claim => merged.has(claim)).reverse(), addition]) {
      if (claim.frames) Object.assign(combined.frames ??= {}, claim.frames);
      if (claim.clips) Object.assign(combined.clips ??= {}, claim.clips);
      if (claim.actions) Object.assign(combined.actions ??= {}, claim.actions);
    }
    claims = [combined, ...claims.filter(claim => !merged.has(claim))];
  }
  return claims;
}

/** A worker must retry new assignments if the ledger changed while its package was being built. */
function checkNewClaims(current: ExportIdClaim[], additions: ExportIdClaim[], observed: ExportIdClaim[]): void {
  const added = additions.filter(next => !current.some(claim => claim.exportId === next.exportId &&
    claim.owners.some(owner => next.owners.includes(owner)) &&
    Object.entries(next.frames ?? {}).every(([id, number]) => claim.frames?.[id] === number) &&
    Object.entries(next.clips ?? {}).every(([id, name]) => claim.clips?.[id] === name) &&
    Object.entries(next.actions ?? {}).every(([action, name]) => claim.actions?.[action] === name)));
  if (added.length && JSON.stringify(current) !== JSON.stringify(observed)) {
    throw new StudioError(`Một gói khác vừa xuất xong nên mã “${added.map(claim => claim.exportId).join('”, “')}” cần chọn lại. Hãy xuất lại.`, 409);
  }
}

export function recordExport(projectDir: string, result: ExportResult, sha256: string, now: Date): void {
  if (!isMainThread) throw new StudioError('Chỉ luồng chính được ghi exports.json.', 500, 'EXPORT_FAILED');
  if (!result.record || !result.claims) {
    throw new StudioError('Không thể ghi exports.json khi thiếu thông tin lần xuất.', 500, 'EXPORT_FAILED');
  }
  const current = readExportLedger(projectDir);
  checkNewClaims(current.assetIds, result.claims.assetIds, result.observedClaims?.assetIds ?? []);
  checkNewClaims(current.collectionIds, result.claims.collectionIds, result.observedClaims?.collectionIds ?? []);
  try {
    const record = { ...result.record, id: randomUUID(), time: now.toISOString(), sha256, filename: result.filename };
    validateLedger({ version: 1, ...result.claims, records: [record] });
    const next: ExportLedger = {
      version: 1,
      assetIds: mergeClaims(current.assetIds, result.claims.assetIds),
      collectionIds: mergeClaims(current.collectionIds, result.claims.collectionIds),
      records: [record, ...current.records].slice(0, 50),
    };
    atomicWrite(safePath(projectDir, 'exports.json'), JSON.stringify(next, null, 2));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    const detail = code === 'ENOSPC' ? 'Ổ đĩa đã hết chỗ.' :
      code === 'EACCES' || code === 'EPERM' ? 'Kiểm tra quyền ghi của thư mục dự án.' : 'Không lưu được thông tin lần xuất.';
    throw new StudioError(`Không ghi được exports.json. ${detail}`, 500, 'EXPORT_FAILED');
  }
}
