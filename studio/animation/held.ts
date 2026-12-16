import { draftFor, replay, type Source } from '../../src/workbench/animation-edit.ts';
import type { TrackedEdit } from '../../src/workbench/agent-edit/contract.ts';
import type { Rect } from '../../src/workbench/layer-shift.ts';

export const MAX_UNSENT_BYTES = 20 * 1024 * 1024;

export interface HeldGroup {
  /** Draft edits the strokes were drawn on; omitted for legacy base-less entries. */
  baseEdits?: TrackedEdit[];
  strokes: TrackedEdit[];
}

export interface HeldPlan {
  cleanPixels: { frame: number; index: number; color: number }[];
  clashPixels: { frame: number; index: number; color: number }[];
  cleanJoints: { frame: number; name: string; pos: [number, number] }[];
  clashJoints: { frame: number; name: string; pos: [number, number] }[];
  cleanTimes: { frame: number; ms: number }[];
  clashTimes: { frame: number; ms: number }[];
  frames: number[];
  clashCount: number;
  hasUnknownBase: boolean;
  hasNonClashing: boolean;
}

const MAX_EDITS = 2000; // what one replay takes

/** The draft the strokes were drawn on, unless it is too long to replay with them. Then the owner is asked as for an old entry. */
const baseOf = (g: HeldGroup): TrackedEdit[] | undefined =>
  g.baseEdits && g.baseEdits.length + g.strokes.length <= MAX_EDITS ? g.baseEdits : undefined;

/** Every owner stroke a draft already holds, also those that were saved together as one edit. */
export const savedUids = (edits: readonly TrackedEdit[]): Set<string> =>
  new Set(edits.flatMap(e => [...(e.uid ? [e.uid] : []), ...(e.uids ?? [])]));

/** Adds groups from a file or a closed page. A stroke already saved or held is not added again. */
export function mergeHeld(held: readonly HeldGroup[], inflight: readonly TrackedEdit[], incoming: readonly HeldGroup[], saved: ReadonlySet<string>):
  { groups: HeldGroup[]; added: number; skipped: number } {
  let groups = [...held], added = 0, skipped = 0;
  for (const g of incoming) {
    const uids = new Set(g.strokes.map(e => e.uid));
    const known = new Set([...groups.flatMap(h => h.strokes), ...inflight].map(e => e.uid));
    // A longer copy of a held group takes its place, so later strokes still follow the ones they were drawn over.
    const replaced = (h: HeldGroup) => h.strokes.every(e => e.uid && uids.has(e.uid)), at = groups.findIndex(replaced);
    groups = groups.filter(h => !replaced(h));
    const elsewhere = new Set([...groups.flatMap(h => h.strokes), ...inflight].map(e => e.uid));
    const base = g.baseEdits && [...g.baseEdits], strokes: TrackedEdit[] = [];
    for (const e of g.strokes) {
      if (e.uid && (known.has(e.uid) || saved.has(e.uid))) skipped++; else added++;
      if (e.uid && (saved.has(e.uid) || elsewhere.has(e.uid))) base?.push(e); else strokes.push(e);
    }
    if (strokes.length) groups.splice(at < 0 ? groups.length : at, 0, { ...(base ? { baseEdits: base } : {}), strokes });
  }
  return { groups, added, skipped };
}

const isObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const eqPt = (a: readonly [number, number], b: readonly [number, number]): boolean => a[0] === b[0] && a[1] === b[1];

export function cleanEdit(e: TrackedEdit, uid = e.uid): TrackedEdit {
  const tag = uid ? { uid } : {};
  if (e.op === 'paint') return { op: 'paint', frame: e.frame, color: e.color, points: e.points.map(([x, y]) => [x, y]), ...tag };
  if (e.op === 'time') return { op: 'time', frame: e.frame, ms: e.ms, ...tag };
  return { op: 'joint', frame: e.frame, name: e.name, x: e.x, y: e.y, ...(e.region ? { region: [...e.region] as Rect } : {}), ...tag };
}

function parseEdit(raw: unknown, requireUid: boolean): TrackedEdit {
  if (!isObj(raw)) throw Error('Thao tác trong tệp không hợp lệ.');
  if (!isInt(raw.frame)) throw Error('Thiếu hoặc sai số khung.');
  let uid: string | undefined;
  if (raw.uid !== undefined) {
    if (typeof raw.uid !== 'string' || !raw.uid.trim() || raw.uid.length > 128) throw Error('Mã định danh (uid) không hợp lệ.');
    uid = raw.uid;
  } else if (requireUid) {
    throw Error('Thiếu mã định danh (uid) của thao tác.');
  }
  const tag = uid ? { uid } : {};
  if (raw.op === 'paint') {
    if (!isInt(raw.color) || !Array.isArray(raw.points)) throw Error('Nét vẽ không hợp lệ.');
    const points: [number, number][] = raw.points.map(pt => {
      if (!Array.isArray(pt) || pt.length !== 2 || !isInt(pt[0]) || !isInt(pt[1])) throw Error('Tọa độ pixel không hợp lệ.');
      return [pt[0], pt[1]];
    });
    return { op: 'paint', frame: raw.frame, color: raw.color, points, ...tag };
  }
  if (raw.op === 'time') {
    if (!isInt(raw.ms)) throw Error('Thời lượng khung không hợp lệ.');
    return { op: 'time', frame: raw.frame, ms: raw.ms, ...tag };
  }
  if (raw.op === 'joint') {
    if (typeof raw.name !== 'string' || !isInt(raw.x) || !isInt(raw.y)) throw Error('Thao tác khớp không hợp lệ.');
    let region: Rect | undefined;
    if (raw.region !== undefined) {
      if (!Array.isArray(raw.region) || raw.region.length !== 4 || !raw.region.every(isInt)) throw Error('Vùng dịch khớp không hợp lệ.');
      region = [raw.region[0], raw.region[1], raw.region[2], raw.region[3]];
    }
    return { op: 'joint', frame: raw.frame, name: raw.name, x: raw.x, y: raw.y, ...(region ? { region } : {}), ...tag };
  }
  throw Error('Loại thao tác không được hỗ trợ.');
}

function sameState(a: Source, b: Source): boolean {
  if (a.pixels.length !== b.pixels.length) return false;
  for (let fi = 0; fi < a.pixels.length; fi++) {
    const ap = a.pixels[fi], bp = b.pixels[fi];
    for (let i = 0; i < ap.length; i++) if (ap[i] !== bp[i]) return false;
    const af = a.motion.frames[fi], bf = b.motion.frames[fi];
    if (af.ms !== bf.ms) return false;
    for (const name of Object.keys(af.joints)) {
      if (!eqPt(af.joints[name], bf.joints[name])) return false;
    }
  }
  return true;
}

export function planHeld(source: Source, groups: readonly HeldGroup[], currentEdits: readonly TrackedEdit[]): HeldPlan {
  const theirs = replay(source, draftFor(source, [...currentEdits]));
  const [w, h] = source.motion.canvas;
  const totalPx = w * h;
  const pxMap = new Map<string, { frame: number; index: number; color: number; clash: boolean }>();
  const jMap = new Map<string, { frame: number; name: string; pos: [number, number]; clash: boolean }>();
  const tMap = new Map<number, { frame: number; ms: number; clash: boolean }>();
  const written = new Set<string>(); // by earlier groups, also where the current draft already agrees
  let hasUnknownBase = false;

  for (const g of groups) {
    if (!g.strokes.length) continue;
    const baseEdits = baseOf(g);
    // What a stroke sets outright counts even where it changes nothing, as when erasing what an earlier held stroke painted.
    const set = new Set(g.strokes.flatMap(e => e.op === 'paint' ? e.points.map(([x, y]) => `${e.frame}:${y * w + x}`)
      : [`${e.frame}:${e.op === 'joint' ? e.name : 'ms'}`]));
    if (baseEdits) {
      const baseState = replay(source, draftFor(source, baseEdits));
      const mineState = replay(source, draftFor(source, [...baseEdits, ...g.strokes]));
      for (let fi = 0; fi < source.motion.count; fi++) {
        const frame = fi + 1;
        const bp = baseState.pixels[fi], mp = mineState.pixels[fi], tp = theirs.pixels[fi];
        for (let idx = 0; idx < totalPx; idx++) {
          const b = bp[idx], m = mp[idx], t = tp[idx];
          const key = `${frame}:${idx}`;
          if (m === b && !(set.has(key) && written.has(key))) continue;
          written.add(key);
          if (m === t) { pxMap.delete(key); continue; }
          pxMap.set(key, { frame, index: idx, color: m, clash: t !== b || Boolean(pxMap.get(key)?.clash) });
        }
        const bf = baseState.motion.frames[fi], mf = mineState.motion.frames[fi], tf = theirs.motion.frames[fi];
        for (const name of Object.keys(bf.joints)) {
          const b = bf.joints[name], m = mf.joints[name], t = tf.joints[name];
          const key = `${frame}:${name}`;
          if (eqPt(m, b) && !(set.has(key) && written.has(key))) continue;
          written.add(key);
          if (eqPt(m, t)) { jMap.delete(key); continue; }
          jMap.set(key, { frame, name, pos: [m[0], m[1]], clash: !eqPt(t, b) || Boolean(jMap.get(key)?.clash) });
        }
        if (mf.ms !== bf.ms || (set.has(`${frame}:ms`) && written.has(`${frame}:ms`))) {
          written.add(`${frame}:ms`);
          if (mf.ms === tf.ms) tMap.delete(frame);
          else tMap.set(frame, { frame, ms: mf.ms, clash: tf.ms !== bf.ms || Boolean(tMap.get(frame)?.clash) });
        }
      }
    } else {
      // Legacy entry without base edits: compare mine against theirs and treat every difference as unknown.
      let mineState: Source;
      let refState: Source | undefined;
      try {
        mineState = replay(theirs, draftFor(theirs, [...g.strokes]));
      } catch {
        mineState = replay(source, draftFor(source, [...g.strokes]));
        refState = source;
      }
      for (let fi = 0; fi < source.motion.count; fi++) {
        const frame = fi + 1;
        const mp = mineState.pixels[fi], tp = theirs.pixels[fi], rp = refState?.pixels[fi];
        for (let idx = 0; idx < totalPx; idx++) {
          const m = mp[idx], t = tp[idx];
          const key = `${frame}:${idx}`;
          if (set.has(key)) { written.add(key); pxMap.delete(key); }
          if (m === t || (rp && m === rp[idx] && !set.has(key))) continue;
          hasUnknownBase = true;
          pxMap.set(`${frame}:${idx}`, { frame, index: idx, color: m, clash: true });
          written.add(`${frame}:${idx}`);
        }
        const mf = mineState.motion.frames[fi], tf = theirs.motion.frames[fi], rf = refState?.motion.frames[fi];
        for (const name of Object.keys(mf.joints)) {
          const m = mf.joints[name], t = tf.joints[name];
          const key = `${frame}:${name}`;
          if (set.has(key)) { written.add(key); jMap.delete(key); }
          if (eqPt(m, t) || (rf && eqPt(m, rf.joints[name]) && !set.has(key))) continue;
          hasUnknownBase = true;
          jMap.set(`${frame}:${name}`, { frame, name, pos: [m[0], m[1]], clash: true });
          written.add(`${frame}:${name}`);
        }
        if (set.has(`${frame}:ms`)) { written.add(`${frame}:ms`); tMap.delete(frame); }
        if (mf.ms !== tf.ms && (!rf || mf.ms !== rf.ms || set.has(`${frame}:ms`))) {
          hasUnknownBase = true;
          tMap.set(frame, { frame, ms: mf.ms, clash: true });
          written.add(`${frame}:ms`);
        }
      }
    }
  }

  const cleanPixels: HeldPlan['cleanPixels'] = [];
  const clashPixels: HeldPlan['clashPixels'] = [];
  const cleanJoints: HeldPlan['cleanJoints'] = [];
  const clashJoints: HeldPlan['clashJoints'] = [];
  const cleanTimes: HeldPlan['cleanTimes'] = [];
  const clashTimes: HeldPlan['clashTimes'] = [];
  const frameSet = new Set<number>();

  for (const p of pxMap.values()) {
    if (p.clash) { clashPixels.push({ frame: p.frame, index: p.index, color: p.color }); frameSet.add(p.frame); }
    else cleanPixels.push({ frame: p.frame, index: p.index, color: p.color });
  }
  for (const j of jMap.values()) {
    if (j.clash) { clashJoints.push({ frame: j.frame, name: j.name, pos: j.pos }); frameSet.add(j.frame); }
    else cleanJoints.push({ frame: j.frame, name: j.name, pos: j.pos });
  }
  for (const t of tMap.values()) {
    if (t.clash) { clashTimes.push({ frame: t.frame, ms: t.ms }); frameSet.add(t.frame); }
    else cleanTimes.push({ frame: t.frame, ms: t.ms });
  }

  const clashCount = clashPixels.length + clashJoints.length + clashTimes.length;
  const hasNonClashing = cleanPixels.length + cleanJoints.length + cleanTimes.length > 0;
  return {
    cleanPixels, clashPixels, cleanJoints, clashJoints, cleanTimes, clashTimes,
    frames: [...frameSet].sort((a, b) => a - b),
    clashCount,
    hasUnknownBase,
    hasNonClashing,
  };
}

function synthesizeEdits(
  w: number,
  pixels: readonly { frame: number; index: number; color: number }[],
  joints: readonly { frame: number; name: string; pos: [number, number] }[],
  times: readonly { frame: number; ms: number }[],
  tx: string,
  uids: string[],
): TrackedEdit[] {
  const byKey = new Map<string, { frame: number; color: number; indices: number[] }>();
  for (const p of pixels) {
    const k = `${p.frame}:${p.color}`;
    let grp = byKey.get(k);
    if (!grp) { grp = { frame: p.frame, color: p.color, indices: [] }; byKey.set(k, grp); }
    grp.indices.push(p.index);
  }
  const edits: TrackedEdit[] = [];
  const sortedPaint = [...byKey.values()].sort((a, b) => a.frame - b.frame || a.color - b.color);
  for (const grp of sortedPaint) {
    grp.indices.sort((a, b) => a - b);
    edits.push({ op: 'paint', frame: grp.frame, color: grp.color, points: grp.indices.map(i => [i % w, Math.floor(i / w)]), tx });
  }
  const sortedJoints = [...joints].sort((a, b) => a.frame - b.frame || a.name.localeCompare(b.name));
  for (const j of sortedJoints) {
    edits.push({ op: 'joint', frame: j.frame, name: j.name, x: j.pos[0], y: j.pos[1], tx });
  }
  const sortedTimes = [...times].sort((a, b) => a.frame - b.frame);
  for (const t of sortedTimes) {
    edits.push({ op: 'time', frame: t.frame, ms: t.ms, tx });
  }
  if (edits.length) edits[0].uids = uids;
  return edits;
}

export function buildHeldEdits(
  source: Source,
  groups: readonly HeldGroup[],
  currentEdits: readonly TrackedEdit[],
  plan: HeldPlan,
  mode: 'auto' | 'force' | 'nonclash',
  tx: string,
): TrackedEdit[] {
  const [w] = source.motion.canvas;
  const allStrokes = groups.flatMap(g => g.strokes);
  const uids = allStrokes.flatMap(e => e.uid ?? []);
  if (mode === 'nonclash') {
    return synthesizeEdits(w, plan.cleanPixels, plan.cleanJoints, plan.cleanTimes, tx, uids);
  }
  if (mode === 'force') {
    return synthesizeEdits(
      w,
      [...plan.cleanPixels, ...plan.clashPixels],
      [...plan.cleanJoints, ...plan.clashJoints],
      [...plan.cleanTimes, ...plan.clashTimes],
      tx,
      uids,
    );
  }
  if (plan.clashCount > 0) throw Error('Còn xung đột chưa được xử lý.');
  if (!plan.hasNonClashing) return [];
  const synth = synthesizeEdits(w, plan.cleanPixels, plan.cleanJoints, plan.cleanTimes, tx, uids);
  const theirs = replay(source, draftFor(source, [...currentEdits]));
  const expected = replay(theirs, draftFor(theirs, synth));
  const orig = allStrokes.map(e => ({ ...cleanEdit(e), tx }));
  try {
    if (sameState(replay(theirs, draftFor(theirs, orig)), expected)) return orig;
  } catch { /* fall back to synthesized clean diff */ }
  return synth;
}

export function formatHeldClash(plan: HeldPlan): string {
  const parts: string[] = [];
  if (plan.clashPixels.length) parts.push(`${plan.clashPixels.length} pixel`);
  if (plan.clashJoints.length) parts.push(`${plan.clashJoints.length} khớp`);
  if (plan.clashTimes.length) parts.push(`${plan.clashTimes.length} nhịp`);
  const suffix = plan.hasUnknownBase ? ' (gồm nét cũ không rõ nền gốc)' : '';
  return `Cửa sổ khác đã đổi ${parts.join(', ')} ở khung ${plan.frames.join(', ')}${suffix}. Chọn cách áp lại:`;
}

export function serializeUnsentBundle(
  project: string,
  source: Source,
  groups: readonly HeldGroup[],
  limitBytes = MAX_UNSENT_BYTES,
): string {
  const seen = new Set<string>();
  const cleanGroups: HeldGroup[] = [];
  const flat: TrackedEdit[] = [];
  for (const g of groups) {
    const strokes: TrackedEdit[] = [];
    for (const s of g.strokes) {
      if (!s.uid || seen.has(s.uid)) continue;
      seen.add(s.uid);
      const c = cleanEdit(s);
      strokes.push(c);
      flat.push(c);
    }
    if (strokes.length) {
      cleanGroups.push({
        ...(baseOf(g) ? { baseEdits: baseOf(g)!.map(e => cleanEdit(e)) } : {}),
        strokes,
      });
    }
  }
  if (!flat.length) throw Error('Không có thao tác chưa lưu nào để tải.');
  const payload = cleanGroups.length === 1
    ? {
        version: 1 as const,
        project,
        clip: source.id,
        hash: source.hash,
        ...(cleanGroups[0].baseEdits !== undefined ? { baseEdits: cleanGroups[0].baseEdits } : {}),
        strokes: flat,
      }
    : {
        version: 1 as const,
        project,
        clip: source.id,
        hash: source.hash,
        strokes: flat,
        groups: cleanGroups,
      };
  const out = JSON.stringify(payload);
  if (new TextEncoder().encode(out).byteLength > limitBytes) {
    throw Error('Tệp nét chưa lưu vượt quá giới hạn 20 MB nên không thể tải về.');
  }
  return out;
}

function validateGroup(source: Source, theirs: Source, g: HeldGroup): void {
  if (g.strokes.length === 0 || g.strokes.length > MAX_EDITS) throw Error('Danh sách thao tác không hợp lệ.');
  if (g.baseEdits !== undefined) {
    if (g.baseEdits.length + g.strokes.length > MAX_EDITS) throw Error('Tệp vượt quá 2.000 thao tác.');
    replay(source, draftFor(source, g.baseEdits));
    replay(source, draftFor(source, [...g.baseEdits, ...g.strokes]));
  } else {
    try {
      replay(source, draftFor(source, g.strokes));
    } catch {
      replay(theirs, draftFor(theirs, g.strokes));
    }
  }
}

export function parseUnsentBundle(
  text: string,
  expectedProject: string,
  source: Source,
  currentEdits: readonly TrackedEdit[],
  limitBytes = MAX_UNSENT_BYTES,
): HeldGroup[] {
  if (new TextEncoder().encode(text).byteLength > limitBytes) throw Error('Tệp vượt quá giới hạn 20 MB.');
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw Error('Tệp JSON không hợp lệ.'); }
  if (!isObj(raw)) throw Error('Tệp nét chưa lưu không đúng định dạng.');
  if (raw.version !== 1) throw Error('Sai phiên bản tệp nét chưa lưu.');
  if (typeof raw.project !== 'string' || typeof raw.clip !== 'string' || typeof raw.hash !== 'string' || !Array.isArray(raw.strokes)) {
    throw Error('Tệp thiếu thông tin dự án, clip, mã nguồn hoặc danh sách nét.');
  }
  if (raw.project !== expectedProject) throw Error(`Tệp thuộc dự án khác (${raw.project}).`);
  if (raw.clip !== source.id) throw Error(`Tệp thuộc clip khác (${raw.clip}), đang mở ${source.id}.`);
  if (raw.hash !== source.hash) throw Error('Tệp sai mã nguồn (hash không khớp với bản gốc hiện tại).');
  if (raw.strokes.length === 0) throw Error('Tệp không có thao tác nào.');
  if (raw.strokes.length > 2000) throw Error('Tệp vượt quá 2.000 thao tác.');

  const theirs = replay(source, draftFor(source, [...currentEdits]));
  const groups: HeldGroup[] = [];

  if (raw.groups !== undefined) {
    if (!Array.isArray(raw.groups) || raw.groups.length === 0) throw Error('Danh sách nhóm thao tác không hợp lệ.');
    for (const item of raw.groups) {
      if (!isObj(item) || !Array.isArray(item.strokes)) throw Error('Nhóm thao tác không hợp lệ.');
      const baseEdits = item.baseEdits !== undefined
        ? (Array.isArray(item.baseEdits) ? item.baseEdits.map(e => parseEdit(e, false)) : (() => { throw Error('Dữ liệu nền không hợp lệ.'); })())
        : undefined;
      const strokes = item.strokes.map(e => parseEdit(e, true));
      const g: HeldGroup = { ...(baseEdits !== undefined ? { baseEdits } : {}), strokes };
      validateGroup(source, theirs, g);
      groups.push(g);
    }
    return groups;
  }

  const strokes = raw.strokes.map(entry => parseEdit(isObj(entry) && 'edit' in entry ? entry.edit : entry, true));
  const baseEdits = raw.baseEdits !== undefined
    ? (Array.isArray(raw.baseEdits) ? raw.baseEdits.map(e => parseEdit(e, false)) : (() => { throw Error('Dữ liệu nền không hợp lệ.'); })())
    : undefined;
  const group: HeldGroup = { ...(baseEdits !== undefined ? { baseEdits } : {}), strokes };
  validateGroup(source, theirs, group);
  return [group];
}

export function normalizeStoredGroups(raw: unknown): HeldGroup[] {
  if (isObj(raw) && raw.version === 2 && Array.isArray(raw.groups)) {
    return raw.groups
      .filter((g): g is HeldGroup => isObj(g) && Array.isArray(g.strokes) && g.strokes.length > 0)
      .map(g => ({ ...(Array.isArray(g.baseEdits) ? { baseEdits: g.baseEdits as TrackedEdit[] } : {}), strokes: g.strokes as TrackedEdit[] }));
  }
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const legacy: TrackedEdit[] = [];
  for (const item of raw) {
    if (isObj(item) && isObj(item.edit) && typeof item.edit.op === 'string') legacy.push(item.edit as unknown as TrackedEdit);
    else if (isObj(item) && typeof item.op === 'string') legacy.push(item as unknown as TrackedEdit);
  }
  return legacy.length ? [{ strokes: legacy }] : [];
}
