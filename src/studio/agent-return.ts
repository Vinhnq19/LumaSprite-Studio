// T16A2. Brings an agent draft back into the layer it was copied from. Pure, shared by the page, the server and the tests.
import { celFor, isLocked, unlinkCel, type PixelAsset, type PixelDocument } from './pixel/model.ts';
import type { SourceOrigin } from '../workbench/animation-edit.ts';

export interface ReturnChange { frameId: string; /** Pixel index in the whole asset. */ index: number; now: number; after: number; /** The layer changed here after the handover. */ conflict: boolean }
/** A frame's duration in ms. It belongs to the whole asset, not to the layer. */
export interface ReturnTime { frameId: string; now: number; after: number; conflict: boolean }
/** Durations of the source frames at handover and in the draft. */
export interface DraftTimes { before: readonly number[]; after: readonly number[] }
export interface ReturnPlan { assetId: string; layerId: string; changes: ReturnChange[]; conflicts: number; times: ReturnTime[] }

/** Compares three states per pixel and per frame duration: at handover, in the project now, and in the draft. Throws when the layer can no longer take it. */
export function planReturn(doc: PixelDocument, origin: SourceOrigin, before: readonly ArrayLike<number>[], after: readonly ArrayLike<number>[], ms?: DraftTimes): ReturnPlan {
  if (doc.id !== origin.projectId) throw new Error('Bản nháp này thuộc dự án khác.');
  const asset = doc.assets.find(a => a.id === origin.assetId);
  if (!asset) throw new Error(`Asset “${origin.assetName}” không còn trong dự án.`);
  const layer = asset.layers.find(l => l.id === origin.layerId);
  if (!layer || layer.type !== 'image') throw new Error(`Layer “${origin.layerName}” không còn trong asset.`);
  if (isLocked(asset, layer)) throw new Error(`Layer “${layer.name}” đang khóa. Mở khóa rồi nhận lại.`);
  if (asset.w !== origin.size[0] || asset.h !== origin.size[1]) throw new Error('Asset đã đổi cỡ sau khi giao, nên không đặt lại đúng chỗ được.');
  const { x, y, w, h } = origin.crop, changes: ReturnChange[] = [], times: ReturnTime[] = [];
  origin.frames.forEach((frameId, f) => {
    const timed = ms !== undefined && ms.before[f] !== ms.after[f], painted = Array.from(before[f]).some((v, i) => v !== after[f][i]);
    if (!timed && !painted) return;
    const frame = asset.frames.find(v => v.id === frameId);
    if (!frame) throw new Error(`Khung ${f + 1} đã bị xóa sau khi giao.`);
    if (timed && frame.duration !== ms.after[f]) times.push({ frameId, now: frame.duration, after: ms.after[f], conflict: frame.duration !== ms.before[f] });
    if (!painted) return;
    const cel = celFor(asset, layer.id, frameId);
    if (cel && !cel.data) throw new Error('Cel chưa tải.');
    for (let i = 0; i < w * h; i++) {
      if (before[f][i] === after[f][i]) continue;
      const index = (y + Math.floor(i / w)) * asset.w + x + i % w, now = cel?.data?.[index] ?? 0;
      if (now !== after[f][i]) changes.push({ frameId, index, now, after: after[f][i], conflict: now !== before[f][i] });
    }
  });
  return { assetId: asset.id, layerId: layer.id, changes, conflicts: changes.filter(c => c.conflict).length, times };
}

const wantedOf = (plan: ReturnPlan, takeConflicts: boolean) => plan.changes.filter(c => takeConflicts || !c.conflict);
/** The durations that are written when the plan is applied this way. */
export const returnTimes = (plan: ReturnPlan, takeConflicts = false): ReturnTime[] => plan.times.filter(t => takeConflicts || !t.conflict);
/** Frames that stop sharing their picture with another frame or layer when the plan is applied this way. */
export const returnUnlinks = (doc: PixelDocument, plan: ReturnPlan, takeConflicts = false): string[] =>
  framesToUnlink(doc.assets.find(a => a.id === plan.assetId)!, plan.layerId, wantedOf(plan, takeConflicts));

/** Bytes of whole pictures this plan makes or drops. Undo has to keep them in full. */
export function returnNewBytes(doc: PixelDocument, plan: ReturnPlan, takeConflicts = false): number {
  const asset = doc.assets.find(a => a.id === plan.assetId)!, wanted = wantedOf(plan, takeConflicts);
  const empty = new Set(wanted.filter(c => !celFor(asset, plan.layerId, c.frameId)).map(c => c.frameId));
  const cels = asset.layers.find(l => l.id === plan.layerId)!.cels, unlinked = framesToUnlink(asset, plan.layerId, wanted);
  // The picture they shared goes away when nothing shows it any more. Counted always, to stay on the safe side.
  return (empty.size + unlinked.length + new Set(unlinked.map(f => cels[f])).size) * asset.w * asset.h * 4;
}

/** A linked picture stays linked only when every frame showing it gets the same pixels and no other layer uses it. */
function framesToUnlink(asset: PixelAsset, layerId: string, changes: readonly ReturnChange[]): string[] {
  const cels = asset.layers.find(l => l.id === layerId)!.cels, byFrame = new Map<string, string[]>(), out: string[] = [];
  for (const c of changes) {
    const list = byFrame.get(c.frameId);
    if (list) list.push(`${c.index}:${c.after}`); else byFrame.set(c.frameId, [`${c.index}:${c.after}`]);
  }
  for (const [frameId, list] of byFrame) {
    const sharing = asset.frames.filter(f => cels[f.id] && cels[f.id] === cels[frameId]);
    const elsewhere = asset.layers.some(l => l.id !== layerId && Object.values(l.cels).includes(cels[frameId]));
    if (cels[frameId] && elsewhere || sharing.length > 1 && sharing.some(f => byFrame.get(f.id)?.join() !== list.join())) out.push(frameId);
  }
  return out;
}

/** Writes the plan. Pixels and durations changed after the handover are kept unless `takeConflicts` is set. Returns how many pixels changed. */
export function applyReturn(doc: PixelDocument, plan: ReturnPlan, takeConflicts = false): number {
  const asset = doc.assets.find(a => a.id === plan.assetId)!, wanted = wantedOf(plan, takeConflicts);
  for (const t of returnTimes(plan, takeConflicts)) asset.frames.find(f => f.id === t.frameId)!.duration = t.after;
  for (const frameId of framesToUnlink(asset, plan.layerId, wanted)) unlinkCel(asset, plan.layerId, frameId);
  const copied = new Set<string>();
  for (const c of wanted) {
    const cel = celFor(asset, plan.layerId, c.frameId, true)!;
    // The old buffer belongs to the undo history.
    if (!copied.has(cel.id)) { cel.data = cel.data!.slice(); delete cel.blob; copied.add(cel.id); }
    cel.data![c.index] = c.after;
  }
  return wanted.length;
}
