import { replay, type Source } from '../animation-edit.ts';
import type { Rect } from '../layer-shift.ts';
import type { Candidate, FreeFrame, PerFrame, Snapshot } from './contract.ts';

export interface PhaseFrame {
  ms: number;
  phase?: string;
}

interface PhaseRun {
  phase: string;
  startIdx: number;
  endIdx: number;
  totalMs: number;
}

const inRect = (x: number, y: number, [x0, y0, x1, y1]: Rect): boolean =>
  x >= x0 && x <= x1 && y >= y0 && y <= y1;

const validRect = ([x0, y0, x1, y1]: Rect, w: number, h: number): boolean =>
  Number.isInteger(x0) && Number.isInteger(y0) && Number.isInteger(x1) && Number.isInteger(y1) &&
  x0 >= 0 && y0 >= 0 && x0 <= x1 && y0 <= y1 && x1 < w && y1 < h;

/** The state a candidate's frame list copies from. Replay order is fixed in `Candidate.frames`; page and bridge both use this. */
export function withBatches(snapshot: Snapshot, candidate: Pick<Candidate, 'batches'>): Snapshot {
  return { ...snapshot, draft: { ...snapshot.draft, edits: [...snapshot.draft.edits, ...candidate.batches.flatMap(b => b.edits)] } };
}

export function freeState(
  source: Source,
  snapshot: Snapshot,
  frames: readonly FreeFrame[],
): { pixels: number[][]; motion: Source['motion'] } {
  if (snapshot.version !== 1) throw Error('Sai phiên bản bản chụp');
  const snap = replay(source, snapshot.draft);
  if (snap.motion.travel !== undefined) throw Error('Lịch di chuyển khóa cấu trúc tự do');
  if (!Array.isArray(frames) || frames.length < 2 || frames.length > 64) {
    throw Error('Cấu trúc tự do cần từ 2 đến 64 khung');
  }

  const [w, h] = snap.motion.canvas;
  const palette = new Set(source.palette);
  const allowedFrames = new Set(snapshot.scope.frames);
  const inside = (x: number, y: number) =>
    Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < w && y >= 0 && y < h;

  const outPixels: number[][] = [];
  const outFrames: Source['motion']['frames'] = [];
  let totalMs = 0;

  for (let i = 0; i < frames.length; i++) {
    const ff = frames[i];
    if (!Number.isInteger(ff.from) || ff.from < 1 || ff.from > snap.motion.count) {
      throw Error(`Sai số khung nguồn: ${String(ff.from)}`);
    }
    if (!Number.isInteger(ff.ms) || ff.ms < 10 || ff.ms > 10000 || ff.ms % 10 !== 0) {
      throw Error('Thời lượng từ 10 đến 10000 ms, bước 10');
    }
    const row = snap.pixels[ff.from - 1].slice();
    const mf = structuredClone(snap.motion.frames[ff.from - 1]);
    mf.index = i;
    mf.ms = ff.ms;

    if (ff.paint !== undefined) {
      if (!Array.isArray(ff.paint)) throw Error('Sai nét vẽ');
      if (ff.paint.length > 0 && !allowedFrames.has(ff.from)) {
        throw Error(`Khung ${ff.from} nằm ngoài phạm vi được phép`);
      }
      const protect = new Set(snapshot.scope.protect[ff.from] ?? []);
      const hasRegions = Object.hasOwn(snapshot.scope.regions, ff.from) && snapshot.scope.regions[ff.from] !== undefined;
      const rects = hasRegions ? snapshot.scope.regions[ff.from] : undefined;
      for (const stroke of ff.paint) {
        if (stroke.color !== 0 && !palette.has(stroke.color)) throw Error('Ngoài bảng màu');
        if (!Array.isArray(stroke.points)) throw Error('Sai nét vẽ');
        for (const pt of stroke.points) {
          if (!Array.isArray(pt) || pt.length !== 2 || !inside(pt[0], pt[1])) {
            throw Error('Pixel ngoài ô');
          }
          const pxIdx = pt[1] * w + pt[0];
          if (protect.has(pxIdx)) throw Error(`Khung ${ff.from} chạm pixel được bảo vệ`);
          if (rects !== undefined && !rects.some(r => inRect(pt[0], pt[1], r))) {
            throw Error(`Khung ${ff.from} ghi pixel ngoài vùng được phép`);
          }
          row[pxIdx] = stroke.color;
        }
      }
    }

    outPixels.push(row);
    outFrames.push(mf);
    totalMs += ff.ms;
  }

  const motion = structuredClone(snap.motion);
  motion.count = outFrames.length;
  motion.duration = totalMs;
  motion.frames = outFrames;
  return { pixels: outPixels, motion };
}

function collectRuns(frames: readonly PhaseFrame[]): PhaseRun[] {
  const runs: PhaseRun[] = [];
  let i = 0;
  while (i < frames.length) {
    const phase = frames[i].phase;
    if (phase === undefined || phase === '') {
      i++;
      continue;
    }
    const startIdx = i;
    let totalMs = 0;
    while (i < frames.length && frames[i].phase === phase) {
      totalMs += frames[i].ms;
      i++;
    }
    runs.push({ phase, startIdx, endIdx: i - 1, totalMs });
  }
  return runs;
}

export function alignByPhase(
  a: readonly PhaseFrame[],
  b: readonly PhaseFrame[],
): (number | undefined)[] {
  for (const f of a) if (!Number.isFinite(f.ms) || f.ms <= 0) throw Error('Thời lượng khung không hợp lệ');
  for (const f of b) if (!Number.isFinite(f.ms) || f.ms <= 0) throw Error('Thời lượng khung không hợp lệ');

  const runsA = collectRuns(a);
  const runsB = collectRuns(b);
  const result: (number | undefined)[] = Array.from({ length: a.length }, () => undefined);
  if (runsA.length === 0 && runsB.length === 0) return result;

  const bByPhase = new Map<string, PhaseRun[]>();
  for (const r of runsB) {
    let list = bByPhase.get(r.phase);
    if (!list) {
      list = [];
      bByPhase.set(r.phase, list);
    }
    list.push(r);
  }

  const occ = new Map<string, number>();
  for (const runA of runsA) {
    const k = occ.get(runA.phase) ?? 0;
    occ.set(runA.phase, k + 1);
    const bList = bByPhase.get(runA.phase);
    if (!bList || bList.length === 0) continue;
    const runB = bList[Math.min(k, bList.length - 1)];

    let elapsedA = 0;
    for (let i = runA.startIdx; i <= runA.endIdx; i++) {
      const midA = elapsedA + a[i].ms / 2;
      elapsedA += a[i].ms;
      const targetB = (midA * runB.totalMs) / runA.totalMs;
      let elapsedB = 0;
      let matched = runB.endIdx;
      for (let j = runB.startIdx; j <= runB.endIdx; j++) {
        elapsedB += b[j].ms;
        if (targetB < elapsedB) {
          matched = j;
          break;
        }
      }
      result[i] = matched + 1;
    }
  }
  return result;
}

export function takeRegion(
  basePixels: readonly (readonly number[])[],
  freePixels: readonly (readonly number[])[],
  pairs: readonly (readonly [number, number | undefined])[],
  regions: readonly Rect[] | PerFrame<Rect[]>,
  width: number,
): number[][] {
  if (!Number.isInteger(width) || width <= 0) throw Error('Chiều rộng ô không hợp lệ');
  if (!Array.isArray(pairs) || pairs.length === 0) throw Error('Thiếu cặp khung đối chiếu');

  const pairedBase = new Set<number>();
  for (const [baseFrame, freeFrame] of pairs) {
    if (!Number.isInteger(baseFrame) || baseFrame < 1 || baseFrame > basePixels.length) {
      throw Error(`Sai số khung nền: ${String(baseFrame)}`);
    }
    if (freeFrame === undefined || !Number.isInteger(freeFrame) || freeFrame < 1 || freeFrame > freePixels.length) {
      throw Error(`Thiếu khung ghép cho khung nền ${baseFrame}`);
    }
    pairedBase.add(baseFrame);
  }

  if (!Array.isArray(regions)) {
    for (const key of Object.keys(regions)) {
      const frame = Number(key);
      if (Number.isInteger(frame) && !pairedBase.has(frame)) {
        throw Error(`Thiếu cặp khung cho vùng chọn khung ${frame}`);
      }
    }
  }

  const out = basePixels.map(row => row.slice());
  for (const [baseFrame, freeFrame] of pairs) {
    const rects = Array.isArray(regions)
      ? regions
      : (Object.hasOwn(regions, baseFrame) ? regions[baseFrame] : []);
    const dst = out[baseFrame - 1];
    const src = freePixels[freeFrame! - 1];
    if (dst.length !== src.length || dst.length % width !== 0) {
      throw Error(`Kích thước khung ${baseFrame} không khớp`);
    }
    const height = dst.length / width;
    for (const rect of rects) {
      if (!validRect(rect, width, height)) throw Error('Vùng chọn ngoài ô');
      const [x0, y0, x1, y1] = rect;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const idx = y * width + x;
          dst[idx] = src[idx];
        }
      }
    }
  }
  return out;
}
