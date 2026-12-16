import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isMainThread } from 'node:worker_threads';
import { readExportId, type ExportIdClaim, type ExportLedger } from '../../studio/production.ts';
import { dataArray, dataBoolean, dataId, dataName, dataNumber, dataObject, dataUnique } from '../../studio/util/data.ts';
import { atomicWrite, safePath, StudioError } from './store.ts';
import type { ExportResult } from './render-result.ts';

export const emptyExportLedger = (): ExportLedger => ({ version: 1, assetIds: [], collectionIds: [], records: [] });

function validDigest(value: unknown): boolean {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

function validateLedger(value: unknown): ExportLedger {
  const ledger = dataObject(value, ['version', 'assetIds', 'collectionIds', 'records'], 'Lịch sử xuất');
  if (ledger.version !== 1) throw Error('Phiên bản lịch sử xuất không được hỗ trợ.');
  for (const field of ['assetIds', 'collectionIds'] as const) {
    for (const raw of dataArray(ledger[field], 0, Infinity, 'Mã đã dùng')) {
      const claim = dataObject(raw, ['exportId', 'owners'], 'Mã đã dùng');
      readExportId(claim.exportId);
      dataUnique(dataArray(claim.owners, 1, Infinity, 'Chủ của mã xuất').map(owner => {
        if (field === 'assetIds' && typeof owner === 'string' && owner.startsWith('asset:')) dataId(owner.slice(6), 'ID asset');
        else dataId(owner, 'Chủ của mã xuất');
        return owner;
      }), 'Chủ của mã xuất');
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

export function readExportLedger(projectDir: string): ExportLedger {
  try {
    return validateLedger(JSON.parse(readFileSync(safePath(projectDir, 'exports.json'), 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptyExportLedger();
    throw new StudioError(`Không đọc được exports.json: ${(error as Error).message}`, 409);
  }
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
    claims = [{ exportId: addition.exportId, owners: [...owners] }, ...claims.filter(claim => !merged.has(claim))];
  }
  return claims;
}

/** IDs are picked in a worker. If another export stored claims since it read the ledger, a newly picked ID may be taken or may split a group. */
function checkNewClaims(current: ExportIdClaim[], additions: ExportIdClaim[], observed: ExportIdClaim[]): void {
  const added = additions.filter(next => !current.some(claim => claim.exportId === next.exportId && claim.owners.some(owner => next.owners.includes(owner))));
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
