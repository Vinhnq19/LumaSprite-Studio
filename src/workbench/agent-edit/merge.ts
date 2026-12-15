import { draftFor, replay, type Draft, type Edit, type Source } from '../animation-edit.ts';
import type { Rect } from '../layer-shift.ts';
import type {
  Candidate, Composition, Decision, MergePlan,
  PixelChange, Snapshot, TrackedEdit, ValueChange, Verdict,
} from './contract.ts';

export interface FrameTouched {
  pixels: Map<number, number>;
  joints: Map<string, number>;
  time?: number;
}
export type Touched = Map<number, FrameTouched>;

export interface TouchMeta {
  by: string;
  group: number;
}
export interface ProposalFrameTouched {
  pixels: Map<number, TouchMeta>;
  joints: Map<string, TouchMeta>;
  time?: TouchMeta;
}
export interface Proposal {
  snapshotId: string;
  pixels: number[][];
  motion: Source['motion'];
  touched: Map<number, ProposalFrameTouched>;
}

const ALLOWED_KEYS: Record<Edit['op'], ReadonlySet<string>> = {
  paint: new Set(['frame', 'op', 'color', 'points']),
  joint: new Set(['frame', 'op', 'name', 'x', 'y', 'region']),
  time: new Set(['frame', 'op', 'ms']),
};

const inRect = (x: number, y: number, [x0, y0, x1, y1]: Rect): boolean =>
  x >= x0 && x <= x1 && y >= y0 && y <= y1;

const validRect = ([x0, y0, x1, y1]: Rect, w: number, h: number): boolean =>
  Number.isInteger(x0) && Number.isInteger(y0) && Number.isInteger(x1) && Number.isInteger(y1) &&
  x0 >= 0 && y0 >= 0 && x0 <= x1 && y0 <= y1 && x1 < w && y1 < h;

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA).filter(k => objA[k] !== undefined);
  const keysB = Object.keys(objB).filter(k => objB[k] !== undefined);
  if (keysA.length !== keysB.length) return false;
  return keysA.every(k => Object.hasOwn(objB, k) && deepEqual(objA[k], objB[k]));
}

function makeDsu(size: number) {
  const parent = Array.from({ length: size }, (_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };
  return { find, union };
}

function ensureFrameTouched(map: Touched, frame: number): FrameTouched {
  let ft = map.get(frame);
  if (!ft) {
    ft = { pixels: new Map(), joints: new Map() };
    map.set(frame, ft);
  }
  return ft;
}

function stepEdit(state: Source, edit: Edit): { next: Source; pixels: number[]; joint?: string; time?: boolean } {
  const next = replay(state, draftFor(state, [edit]));
  const [w, h] = state.motion.canvas;
  const fi = edit.frame - 1;
  if (edit.op === 'time') return { next, pixels: [], time: true };
  if (edit.op === 'paint') {
    return { next, pixels: edit.points.map(([x, y]) => y * w + x) };
  }
  const touchedPx = new Set<number>();
  if (edit.region !== undefined) {
    const [l, t, r, d] = edit.region;
    const [ax, ay] = state.motion.frames[fi].joints[edit.name];
    const dx = edit.x - ax;
    const dy = edit.y - ay;
    const sx = -Math.sign(dx);
    const sy = -Math.sign(dy);
    const n = Math.max(Math.abs(dx), Math.abs(dy));
    for (let py = t; py <= d; py++) {
      for (let px = l; px <= r; px++) {
        if ((state.pixels[fi][py * w + px] & 255) === 0) continue;
        touchedPx.add(py * w + px);
        touchedPx.add((py + dy) * w + (px + dx));
        if (dx === 0 && dy === 0) continue;
        // Mirror shiftFrame's straight-back joint-stretch condition (default diagonal=false).
        const nx = px + sx;
        const ny = py + sy;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h &&
            !inRect(nx, ny, edit.region) && (state.pixels[fi][ny * w + nx] & 255) !== 0) {
          for (let k = 0; k < n; k++) {
            const gx = px + Math.round((dx * k) / n);
            const gy = py + Math.round((dy * k) / n);
            touchedPx.add(gy * w + gx);
          }
        }
      }
    }
    for (let k = 0; k < w * h; k++) {
      if (next.pixels[fi][k] !== state.pixels[fi][k]) touchedPx.add(k);
    }
  }
  return { next, pixels: [...touchedPx], joint: edit.name };
}

function replayWithTouch(source: Source, edits: readonly Edit[], from = 0): { state: Source; touched: Touched } {
  if (!Array.isArray(edits) || edits.length > 2000) throw Error('Tối đa 2.000 thao tác');
  const start = Math.max(0, Math.min(from, edits.length));
  let state = replay(source, draftFor(source, edits.slice(0, start)));
  const touched: Touched = new Map();
  for (let idx = start; idx < edits.length; idx++) {
    const edit = edits[idx];
    const step = stepEdit(state, edit);
    state = step.next;
    const ft = ensureFrameTouched(touched, edit.frame);
    for (const px of step.pixels) ft.pixels.set(px, idx);
    if (step.joint !== undefined) ft.joints.set(step.joint, idx);
    if (step.time) ft.time = idx;
  }
  return { state, touched };
}

export function touchedBy(source: Source, edits: readonly Edit[], from = 0): Touched {
  return replayWithTouch(source, edits, from).touched;
}

export function ownerTouched(
  source: Source,
  snapshotEdits: readonly Edit[],
  currentEdits: readonly Edit[],
): Touched {
  let prefix = 0;
  while (
    prefix < snapshotEdits.length &&
    prefix < currentEdits.length &&
    deepEqual(snapshotEdits[prefix], currentEdits[prefix])
  ) {
    prefix++;
  }
  const undone = touchedBy(source, snapshotEdits, prefix);
  const redone = touchedBy(source, currentEdits, prefix);
  const merged: Touched = new Map();
  for (const srcMap of [undone, redone]) {
    for (const [frame, ft] of srcMap) {
      const dst = ensureFrameTouched(merged, frame);
      for (const [px, idx] of ft.pixels) dst.pixels.set(px, idx);
      for (const [j, idx] of ft.joints) dst.joints.set(j, idx);
      if (ft.time !== undefined) dst.time = ft.time;
    }
  }
  return merged;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  return Array.from(h, v => v.toString(16).padStart(8, '0')).join('');
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(v => (v === undefined ? 'null' : canonicalJson(v))).join(',') + ']';
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter(k => obj[k] !== undefined).sort();
  return '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalJson(obj[k])).join(',') + '}';
}

export function draftKeyOf(source: Source, edits: readonly TrackedEdit[]): string {
  return sha256Hex(canonicalJson({ id: source.id, hash: source.hash, edits }));
}

function validateBatchMeta(snapshot: Snapshot, edits: readonly Edit[], allowedFrames: ReadonlySet<number>): void {
  if (!Array.isArray(edits)) throw Error('Danh sách thao tác không hợp lệ');
  for (const raw of edits) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      throw Error('Thao tác không hợp lệ');
    }
    const obj = raw as Record<string, unknown>;
    const op = obj.op;
    if (op !== 'paint' && op !== 'joint' && op !== 'time') {
      throw Error('Lệnh không hỗ trợ');
    }
    const allowedKeys = ALLOWED_KEYS[op];
    for (const key of Object.keys(obj)) {
      if (!allowedKeys.has(key)) throw Error(`Thao tác chứa trường không hợp lệ: ${key}`);
    }
    if (op === 'time' && snapshot.structure === 'sync') {
      throw Error('Chế độ đồng bộ không cho phép đổi thời lượng');
    }
    const frame = obj.frame;
    if (typeof frame !== 'number' || !allowedFrames.has(frame)) {
      throw Error(`Khung ${String(frame)} nằm ngoài phạm vi được phép`);
    }
  }
}

function validateFramePixels(
  snapshot: Snapshot,
  width: number,
  frame: number,
  pixels: Iterable<number>,
): void {
  const protect = new Set(snapshot.scope.protect[frame] ?? []);
  const hasRegions = Object.hasOwn(snapshot.scope.regions, frame) && snapshot.scope.regions[frame] !== undefined;
  const rects = hasRegions ? snapshot.scope.regions[frame] : undefined;
  for (const idx of pixels) {
    if (protect.has(idx)) throw Error(`Khung ${frame} chạm pixel được bảo vệ`);
    if (rects !== undefined) {
      const x = idx % width;
      const y = Math.floor(idx / width);
      if (!rects.some(r => inRect(x, y, r))) {
        throw Error(`Khung ${frame} ghi pixel ngoài vùng được phép`);
      }
    }
  }
}

export function checkLine(
  source: Source,
  snapshot: Snapshot,
  soFar: readonly Edit[],
  edits: readonly Edit[],
): void {
  if (snapshot.version !== 1) throw Error('Sai phiên bản bản chụp');
  if (snapshot.draft.version !== 1 || snapshot.draft.id !== source.id || snapshot.draft.hash !== source.hash) {
    throw Error('Sai phiên bản nguồn');
  }
  if (!Array.isArray(soFar) || !Array.isArray(edits)) throw Error('Danh sách thao tác không hợp lệ');
  const allowedFrames = new Set(snapshot.scope.frames);
  validateBatchMeta(snapshot, edits, allowedFrames);
  const all = [...snapshot.draft.edits, ...soFar, ...edits];
  const from = snapshot.draft.edits.length + soFar.length;
  const touched = touchedBy(source, all, from);
  const [w] = source.motion.canvas;
  for (const [frame, ft] of touched) {
    validateFramePixels(snapshot, w, frame, ft.pixels.keys());
  }
}

function normalizeGroups(
  touched: Map<number, ProposalFrameTouched>,
  resolveGroup: (g: number) => number,
): void {
  const groupIds = new Map<number, number>();
  const assign = (g: number): number => {
    const root = resolveGroup(g);
    let id = groupIds.get(root);
    if (id === undefined) {
      id = groupIds.size;
      groupIds.set(root, id);
    }
    return id;
  };
  const frames = [...touched.keys()].sort((a, b) => a - b);
  for (const frame of frames) {
    const ft = touched.get(frame)!;
    for (const idx of [...ft.pixels.keys()].sort((a, b) => a - b)) {
      const meta = ft.pixels.get(idx)!;
      ft.pixels.set(idx, { by: meta.by, group: assign(meta.group) });
    }
    for (const name of [...ft.joints.keys()].sort()) {
      const meta = ft.joints.get(name)!;
      ft.joints.set(name, { by: meta.by, group: assign(meta.group) });
    }
    if (ft.time !== undefined) {
      ft.time = { by: ft.time.by, group: assign(ft.time.group) };
    }
  }
}

export function proposalOf(source: Source, snapshot: Snapshot, candidate: Candidate): Proposal {
  if (snapshot.version !== 1) throw Error('Sai phiên bản bản chụp');
  if (candidate.snapshotId !== snapshot.id) throw Error('Ứng viên không khớp bản chụp');
  if (candidate.frames !== undefined) {
    throw Error('Ứng viên cấu trúc tự do phải đi qua freeState và ghép cặp khung tường minh');
  }
  const totalEdits = snapshot.draft.edits.length + candidate.batches.reduce((n, b) => n + b.edits.length, 0);
  if (totalEdits > 2000) throw Error('Tối đa 2.000 thao tác');

  let state = replay(source, snapshot.draft);
  const allowedFrames = new Set(snapshot.scope.frames);
  const [w] = source.motion.canvas;
  const dsu = makeDsu(candidate.batches.length);
  const seen = new Map<string, number>();
  const raw = new Map<number, { pixels: Map<number, number>; joints: Map<string, number>; time?: number }>();

  const touchItem = (key: string, batchIdx: number) => {
    const prev = seen.get(key);
    if (prev !== undefined) dsu.union(prev, batchIdx);
    else seen.set(key, batchIdx);
  };

  for (let b = 0; b < candidate.batches.length; b++) {
    validateBatchMeta(snapshot, candidate.batches[b].edits, allowedFrames);
    for (const edit of candidate.batches[b].edits) {
      const step = stepEdit(state, edit);
      validateFramePixels(snapshot, w, edit.frame, step.pixels);
      state = step.next;
      let rf = raw.get(edit.frame);
      if (!rf) {
        rf = { pixels: new Map(), joints: new Map() };
        raw.set(edit.frame, rf);
      }
      for (const px of step.pixels) {
        touchItem(`p:${edit.frame}:${px}`, b);
        rf.pixels.set(px, b);
      }
      if (step.joint !== undefined) {
        touchItem(`j:${edit.frame}:${step.joint}`, b);
        rf.joints.set(step.joint, b);
      }
      if (step.time) {
        touchItem(`t:${edit.frame}`, b);
        rf.time = b;
      }
    }
  }

  const touched = new Map<number, ProposalFrameTouched>();
  for (const [frame, rf] of raw) {
    const pf: ProposalFrameTouched = { pixels: new Map(), joints: new Map() };
    for (const [px, b] of rf.pixels) {
      pf.pixels.set(px, { by: candidate.batches[b].by, group: b });
    }
    for (const [name, b] of rf.joints) {
      pf.joints.set(name, { by: candidate.batches[b].by, group: b });
    }
    if (rf.time !== undefined) {
      pf.time = { by: candidate.batches[rf.time].by, group: rf.time };
    }
    touched.set(frame, pf);
  }
  normalizeGroups(touched, g => dsu.find(g));
  return { snapshotId: snapshot.id, pixels: state.pixels, motion: state.motion, touched };
}

export function compose(
  source: Source,
  snapshot: Snapshot,
  candidates: readonly Candidate[],
  composition: Composition,
): Proposal {
  if (snapshot.version !== 1) throw Error('Sai phiên bản bản chụp');
  const byId = new Map<string, Candidate>();
  for (const c of candidates) byId.set(c.id, c);
  const baseCand = byId.get(composition.base);
  if (!baseCand) throw Error('Không tìm thấy ứng viên nền');

  const propCache = new Map<string, Proposal>();
  const getProposal = (cand: Candidate): Proposal => {
    let p = propCache.get(cand.id);
    if (!p) {
      p = proposalOf(source, snapshot, cand);
      propCache.set(cand.id, p);
    }
    return p;
  };

  const baseProp = getProposal(baseCand);
  const [w, h] = source.motion.canvas;
  const allowedFrames = new Set(snapshot.scope.frames);

  for (const piece of composition.pieces) {
    const pieceCand = byId.get(piece.candidateId);
    if (!pieceCand) throw Error('Không tìm thấy ứng viên mảnh ghép');
    getProposal(pieceCand);
    for (const frame of piece.frames) {
      if (!Number.isInteger(frame) || frame < 1 || frame > source.motion.count || !allowedFrames.has(frame)) {
        throw Error(`Khung mảnh ghép ${String(frame)} nằm ngoài phạm vi`);
      }
      const hasRegions = Object.hasOwn(snapshot.scope.regions, frame) && snapshot.scope.regions[frame] !== undefined;
      const allowedRects = hasRegions ? snapshot.scope.regions[frame] : undefined;
      for (const rect of piece.regions) {
        if (!validRect(rect, w, h)) throw Error('Mảnh ghép vượt ngoài ô');
        if (allowedRects !== undefined) {
          const [x0, y0, x1, y1] = rect;
          for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
              if (!allowedRects.some(r => inRect(x, y, r))) {
                throw Error(`Mảnh ghép khung ${frame} nằm ngoài vùng được phép`);
              }
            }
          }
        }
      }
    }
  }

  const parent: number[] = [];
  const nodeIds = new Map<string, number>();
  const nodeFor = (key: string): number => {
    let id = nodeIds.get(key);
    if (id === undefined) {
      id = parent.length;
      parent.push(id);
      nodeIds.set(key, id);
    }
    return id;
  };
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const pixels = baseProp.pixels.map(row => row.slice());
  const motion = structuredClone(baseProp.motion);
  const touched = new Map<number, ProposalFrameTouched>();
  for (const [frame, pf] of baseProp.touched) {
    const copy: ProposalFrameTouched = { pixels: new Map(), joints: new Map() };
    for (const [idx, m] of pf.pixels) {
      copy.pixels.set(idx, { by: m.by, group: nodeFor(`c:${composition.base}:${m.group}`) });
    }
    for (const [name, m] of pf.joints) {
      copy.joints.set(name, { by: m.by, group: nodeFor(`c:${composition.base}:${m.group}`) });
    }
    if (pf.time) {
      copy.time = { by: pf.time.by, group: nodeFor(`c:${composition.base}:${pf.time.group}`) };
    }
    touched.set(frame, copy);
  }

  for (let pi = 0; pi < composition.pieces.length; pi++) {
    const piece = composition.pieces[pi];
    const pieceCand = byId.get(piece.candidateId)!;
    const pieceProp = getProposal(pieceCand);
    const fallbackBy = pieceCand.batches.at(-1)?.by ?? piece.candidateId;
    const seenFrames = new Set<number>();

    for (const frame of piece.frames) {
      if (seenFrames.has(frame)) continue;
      seenFrames.add(frame);
      const fi = frame - 1;
      const pieceIndices = new Set<number>();
      for (const [x0, y0, x1, y1] of piece.regions) {
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) pieceIndices.add(y * w + x);
        }
      }
      const pieceTouchedFrame = pieceProp.touched.get(frame);
      for (const idx of pieceIndices) {
        const curVal = pixels[fi][idx];
        const newVal = pieceProp.pixels[fi][idx];
        pixels[fi][idx] = newVal;
        const existing = touched.get(frame)?.pixels.get(idx);
        const pieceTouch = pieceTouchedFrame?.pixels.get(idx);
        if (existing !== undefined || pieceTouch !== undefined || curVal !== newVal) {
          const grp = pieceTouch !== undefined
            ? nodeFor(`c:${piece.candidateId}:${pieceTouch.group}`)
            : nodeFor(`p:${pi}`);
          if (existing !== undefined) union(grp, existing.group);
          let pf = touched.get(frame);
          if (!pf) {
            pf = { pixels: new Map(), joints: new Map() };
            touched.set(frame, pf);
          }
          pf.pixels.set(idx, { by: pieceTouch?.by ?? fallbackBy, group: grp });
        }
      }
    }
  }

  normalizeGroups(touched, find);
  return { snapshotId: snapshot.id, pixels, motion, touched };
}

export function planMerge(
  source: Source,
  snapshot: Snapshot,
  proposal: Proposal,
  currentEdits: readonly TrackedEdit[] | Draft,
  revision: number,
): MergePlan {
  if (snapshot.version !== 1) throw Error('Sai phiên bản bản chụp');
  if (proposal.snapshotId !== snapshot.id) throw Error('Đề xuất không khớp bản chụp');
  const base = replay(source, snapshot.draft);
  const ownerDraft: Draft = Array.isArray(currentEdits)
    ? draftFor(source, [...currentEdits])
    : (currentEdits as Draft);
  const owner = replay(source, ownerDraft);
  const ownerT = ownerTouched(source, snapshot.draft.edits, ownerDraft.edits);

  const pixels: PixelChange[] = [];
  const joints: ValueChange<[number, number]>[] = [];
  const times: ValueChange<number>[] = [];
  const heldSet = new Set<number>();

  const frames = [...proposal.touched.keys()].sort((a, b) => a - b);
  for (const frame of frames) {
    const fi = frame - 1;
    const pf = proposal.touched.get(frame)!;
    const oFrame = ownerT.get(frame);
    const protect = new Set(snapshot.scope.protect[frame] ?? []);

    for (const idx of [...pf.pixels.keys()].sort((a, b) => a - b)) {
      const meta = pf.pixels.get(idx)!;
      const baseVal = base.pixels[fi][idx];
      const ownerVal = owner.pixels[fi][idx];
      const propVal = proposal.pixels[fi][idx];
      let verdict: Verdict;
      if (protect.has(idx) && propVal !== ownerVal) verdict = 'protected';
      else if (ownerVal === propVal) verdict = 'same';
      else if (!oFrame?.pixels.has(idx)) verdict = 'clean';
      else verdict = 'conflict';
      if (verdict === 'conflict' || verdict === 'protected') heldSet.add(meta.group);
      pixels.push({ frame, index: idx, base: baseVal, owner: ownerVal, proposal: propVal, verdict, by: meta.by, group: meta.group });
    }

    for (const name of [...pf.joints.keys()].sort()) {
      const meta = pf.joints.get(name)!;
      const baseVal: [number, number] = [...base.motion.frames[fi].joints[name]];
      const ownerVal: [number, number] = [...owner.motion.frames[fi].joints[name]];
      const propVal: [number, number] = [...proposal.motion.frames[fi].joints[name]];
      let verdict: Verdict;
      if (ownerVal[0] === propVal[0] && ownerVal[1] === propVal[1]) verdict = 'same';
      else if (!oFrame?.joints.has(name)) verdict = 'clean';
      else verdict = 'conflict';
      if (verdict === 'conflict') heldSet.add(meta.group);
      joints.push({ frame, name, base: baseVal, owner: ownerVal, proposal: propVal, verdict, by: meta.by, group: meta.group });
    }

    if (pf.time !== undefined) {
      const meta = pf.time;
      const baseVal = base.motion.frames[fi].ms;
      const ownerVal = owner.motion.frames[fi].ms;
      const propVal = proposal.motion.frames[fi].ms;
      let verdict: Verdict;
      if (ownerVal === propVal) verdict = 'same';
      else if (oFrame?.time === undefined) verdict = 'clean';
      else verdict = 'conflict';
      if (verdict === 'conflict') heldSet.add(meta.group);
      times.push({ frame, name: 'ms', base: baseVal, owner: ownerVal, proposal: propVal, verdict, by: meta.by, group: meta.group });
    }
  }

  return {
    snapshotId: snapshot.id,
    revision,
    draftKey: draftKeyOf(source, ownerDraft.edits),
    pixels,
    joints,
    times,
    heldGroups: [...heldSet].sort((a, b) => a - b),
  };
}

export function applyPlan(
  source: Source,
  currentEdits: readonly TrackedEdit[],
  plan: MergePlan,
  decision: Decision,
  tx: string,
): TrackedEdit[] {
  if (typeof tx !== 'string' || tx.length === 0) throw Error('Thiếu mã giao dịch');
  if (plan.draftKey !== draftKeyOf(source, currentEdits)) {
    throw Error('Kế hoạch gộp đã cũ, cần lập lại trước khi áp dụng');
  }
  const useList = decision.useProposal ?? [];
  if (decision.take === 'auto' && useList.length > 0) {
    throw Error('Chế độ tự động không nhận danh sách chọn thủ công');
  }
  const useSet = new Set(useList);
  for (const p of plan.pixels) {
    if (p.verdict === 'protected' && useSet.has(`${p.frame}:${p.index}`)) {
      throw Error('Không thể chọn pixel được bảo vệ');
    }
  }

  const heldSet = new Set(plan.heldGroups);
  const pixelGroupsSet = new Set(plan.pixels.map(p => p.group));
  const jointGroupsSet = new Set(plan.joints.map(j => j.group));
  const coupledGroups = new Set<number>();
  for (const g of pixelGroupsSet) if (jointGroupsSet.has(g)) coupledGroups.add(g);

  const unresolvedGroups = new Set<number>();
  for (const p of plan.pixels) {
    if (p.verdict === 'protected' || (p.verdict === 'conflict' && !useSet.has(`${p.frame}:${p.index}`))) {
      unresolvedGroups.add(p.group);
    }
  }
  for (const j of plan.joints) {
    if (j.verdict === 'conflict' && !useSet.has(`${j.frame}:joint:${j.name}`)) {
      unresolvedGroups.add(j.group);
    }
  }
  for (const t of plan.times) {
    if (t.verdict === 'conflict' && !useSet.has(`${t.frame}:ms`)) {
      unresolvedGroups.add(t.group);
    }
  }

  const [w, h] = source.motion.canvas;

  const inOnlyPixel = (frame: number, index: number): boolean => {
    if (decision.only === undefined) return true;
    const rects = Object.hasOwn(decision.only, frame) ? decision.only[frame] : undefined;
    if (!rects) return false;
    const x = index % w;
    const y = Math.floor(index / w);
    return rects.some(r => inRect(x, y, r));
  };

  const inOnlyJoint = (frame: number, pt: [number, number]): boolean => {
    if (decision.only === undefined) return true;
    const rects = Object.hasOwn(decision.only, frame) ? decision.only[frame] : undefined;
    if (!rects) return false;
    return rects.some(r => inRect(pt[0], pt[1], r));
  };

  const inOnlyFrame = (frame: number): boolean => {
    if (decision.only === undefined) return true;
    const rects = Object.hasOwn(decision.only, frame) ? decision.only[frame] : undefined;
    return rects !== undefined && rects.length > 0;
  };

  const shouldApply = (verdict: Verdict, group: number, key: string): boolean => {
    if (verdict === 'same' || verdict === 'protected') return false;
    if (decision.take === 'auto') return !heldSet.has(group);
    if (verdict === 'conflict') return useSet.has(key);
    return !(coupledGroups.has(group) && unresolvedGroups.has(group));
  };

  const pixelGroups = new Map<string, { frame: number; color: number; by: string; indices: number[] }>();
  const selectedByFrame = new Map<number, Set<number>>();
  for (const p of plan.pixels) {
    if (!shouldApply(p.verdict, p.group, `${p.frame}:${p.index}`) || !inOnlyPixel(p.frame, p.index)) continue;
    const gKey = `${p.frame}\0${p.proposal}\0${p.by}`;
    let grp = pixelGroups.get(gKey);
    if (!grp) {
      grp = { frame: p.frame, color: p.proposal, by: p.by, indices: [] };
      pixelGroups.set(gKey, grp);
    }
    grp.indices.push(p.index);
    let set = selectedByFrame.get(p.frame);
    if (!set) {
      set = new Set();
      selectedByFrame.set(p.frame, set);
    }
    set.add(p.index);
  }

  const newEdits: TrackedEdit[] = [];
  const sortedPaint = [...pixelGroups.values()].sort(
    (a, b) => a.frame - b.frame || a.color - b.color || a.by.localeCompare(b.by),
  );
  for (const grp of sortedPaint) {
    grp.indices.sort((a, b) => a - b);
    const points: [number, number][] = grp.indices.map(idx => [idx % w, Math.floor(idx / w)]);
    newEdits.push({ frame: grp.frame, op: 'paint', color: grp.color, points, tx, by: grp.by });
  }

  for (const j of plan.joints) {
    if (!shouldApply(j.verdict, j.group, `${j.frame}:joint:${j.name}`) || !inOnlyJoint(j.frame, j.proposal)) continue;
    newEdits.push({ frame: j.frame, op: 'joint', name: j.name, x: j.proposal[0], y: j.proposal[1], tx, by: j.by });
  }

  for (const t of plan.times) {
    if (!shouldApply(t.verdict, t.group, `${t.frame}:ms`) || !inOnlyFrame(t.frame)) continue;
    newEdits.push({ frame: t.frame, op: 'time', ms: t.proposal, tx, by: t.by });
  }

  const resultEdits: TrackedEdit[] = [...currentEdits, ...newEdits];
  const before = replay(source, draftFor(source, [...currentEdits]));
  const after = replay(source, draftFor(source, resultEdits));
  const totalPx = w * h;
  for (let fi = 0; fi < source.motion.count; fi++) {
    const allowed = selectedByFrame.get(fi + 1);
    for (let k = 0; k < totalPx; k++) {
      if (!allowed?.has(k) && after.pixels[fi][k] !== before.pixels[fi][k]) {
        throw Error(`Khung ${fi + 1} làm thay đổi pixel chưa được chọn`);
      }
    }
  }
  return resultEdits;
}

export function undoTransaction(edits: readonly TrackedEdit[]): { edits: TrackedEdit[]; removed: TrackedEdit[] } {
  if (edits.length === 0) return { edits: [], removed: [] };
  const lastTx = edits[edits.length - 1].tx;
  if (lastTx === undefined) {
    return { edits: edits.slice(0, -1), removed: edits.slice(-1) };
  }
  let cut = edits.length - 1;
  while (cut > 0 && edits[cut - 1].tx === lastTx) cut--;
  return { edits: edits.slice(0, cut), removed: edits.slice(cut) };
}
