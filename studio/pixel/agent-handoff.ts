// T16A2: gives the open layer to agents, and takes their draft back as one undo step.
import { withLanguage } from '../i18n/language.ts';
import { applyReturn, planReturn, returnNewBytes, returnTimes, returnUnlinks, type DraftTimes, type ReturnPlan } from '../../src/studio/agent-return.ts';
import { composite, type Cel, type PixelDocument } from '../../src/studio/pixel/model.ts';
import type { Img } from '../../src/studio/raster.ts';
import type { SourceOrigin } from '../../src/workbench/animation-edit.ts';
import type { Session } from './session.ts';

/** Undo keeps 64 MiB and drops a step that does not fit. */
const UNDO_BYTES = 56 * 1024 * 1024;
interface Draft { origin: SourceOrigin; before: number[][]; after: number[][]; ms: DraftTimes }
interface Options { session: Session; painter: { selection?: Uint8Array; floating?: unknown; draw(): void }; open(projectId: string, assetId: string, layerId: string, frameId: string): Promise<void>; notice(text: string): void }

export const agentDialog = `<dialog id="animation-tag-dialog"><form id="animation-tag-form"><h2>Chọn động tác để chỉnh</h2><label>Động tác<select id="animation-tag"></select></label>
<div class="row"><button type="submit" class="primary">Mở trang chỉnh</button><button id="animation-tag-close" type="button">Đóng</button></div></form></dialog>
<dialog id="agent-return-dialog"><form id="agent-return-form"><h2>Nhận bản nháp từ agent</h2><p id="agent-return-target"></p>
<div class="import-compare"><figure><canvas id="agent-return-before"></canvas><figcaption>Hiện tại</figcaption></figure><figure><canvas id="agent-return-after"></canvas><figcaption>Sau khi nhận</figcaption></figure></div>
<label id="agent-return-frame-row">Khung<select id="agent-return-frame"></select></label>
<label id="agent-return-conflict-row"><input id="agent-return-take" type="checkbox"><span id="agent-return-conflicts"></span><span id="agent-return-time-conflicts"></span></label>
<p id="agent-return-info" role="status"></p><p id="agent-return-times" role="status"></p><div class="row"><button id="agent-return-apply" type="submit">Nhận vào layer</button><button id="agent-return-close" type="button">Để sau</button></div></form></dialog>`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init), value = await res.json();
  if (!res.ok) throw new Error(value.error ?? `Lỗi ${res.status}`);
  return value as T;
}
function show(id: string, img: Img) {
  const c = $<HTMLCanvasElement>(id), k = Math.max(1, Math.floor(224 / Math.max(img.w, img.h))), one = document.createElement('canvas');
  one.width = img.w; one.height = img.h;
  const g = one.getContext('2d')!, data = g.createImageData(img.w, img.h), view = new DataView(data.data.buffer);
  img.data.forEach((v, i) => view.setUint32(i * 4, v)); g.putImageData(data, 0, 0);
  c.width = img.w * k; c.height = img.h * k;
  const out = c.getContext('2d')!; out.imageSmoothingEnabled = false; out.drawImage(one, 0, 0, c.width, c.height);
}

export class AgentHandoff {
  private readonly o: Options;
  private draft?: Draft;
  /** The layer's pictures in the frames the draft changes. The editor may drop them from memory, so the dialog holds them. */
  private held = new Map<string, Uint32Array>();
  /** Counts loads of the whole dialog and of its frame. A slower, older one must not touch what a newer one shows. */
  private run = 0; private frameRun = 0;
  /** Frame whose layers are all loaded. */
  private shown = '';
  constructor(options: Options) {
    this.o = options;
    $('agent-return-close').onclick = () => $<HTMLDialogElement>('agent-return-dialog').close();
    $('agent-return-dialog').addEventListener('close', () => this.forget());
    $('agent-return-take').onchange = () => { try { this.preview(); } catch (e) { this.info(e); } };
    $('agent-return-frame').onchange = () => { void this.showFrame($<HTMLSelectElement>('agent-return-frame').value).catch(e => this.info(e)); };
    $('agent-return-form').onsubmit = e => { e.preventDefault(); try { this.apply(); } catch (err) { this.info(err); } };
  }
  private get dialog() { return $<HTMLDialogElement>('agent-return-dialog'); }
  private lock(on: boolean): void { $<HTMLSelectElement>('agent-return-frame').disabled = $<HTMLInputElement>('agent-return-take').disabled = on; if (on) $<HTMLButtonElement>('agent-return-apply').disabled = true; }
  private forget(): void { this.run++; this.frameRun++; this.draft = undefined; this.held = new Map(); this.shown = ''; }
  private info(e: unknown) { $('agent-return-info').textContent = e instanceof Error ? e.message : String(e); }

  /** Saves, freezes the layer on the server and moves to the page where the work is given out. With `tagId` only the frames of that tag. */
  async give(tagId?: string): Promise<void> {
    const { session, painter } = this.o, asset = session.asset, layer = session.layer;
    if (!session.doc || !asset || !layer) throw new Error('Mở một asset và chọn layer trước.');
    if (painter.floating) throw new Error('Đặt hoặc hủy vùng đang nổi trước khi giao.');
    await session.flush();
    if (session.dirty || session.conflict) throw new Error('Dự án chưa lưu được nên chưa giao cho agent.');
    let crop: { x: number; y: number; w: number; h: number } | undefined, selected: number[] | undefined;
    const mask = painter.selection;
    if (mask) {
      let left = asset.w, top = asset.h, right = -1, bottom = -1;
      mask.forEach((on, i) => { if (!on) return; const x = i % asset.w, y = Math.floor(i / asset.w); left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); });
      if (right >= 0) {
        crop = { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
        const on: number[] = []; mask.forEach((v, i) => { if (v) on.push(i); });
        if (on.length < crop.w * crop.h) selected = on;
      }
    }
    const { url } = await json<{ url: string }>('/api/studio/agent-source', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ projectId: session.doc.id, assetId: asset.id, layerId: layer.id, revision: session.doc.revision, ...(crop && { crop }), ...(selected && { selected }), ...(tagId && { tagId }) }) });
    location.href = withLanguage(url);
  }

  /** Called once at start-up. The work page sends the draft's name in the address. */
  async receive(): Promise<boolean> {
    const hash = new URLSearchParams(location.hash.slice(1)), clip = hash.get('agent-draft'), project = hash.get('project');
    if (!clip || !project) return false;
    history.replaceState(null, '', location.pathname + location.search);
    const draft = await json<Draft>(`/api/studio/agent-draft?${new URLSearchParams({ project, clip })}`);
    await this.begin(draft);
    return true;
  }

  get open(): boolean { return this.draft !== undefined; }
  /** The project was saved somewhere else while the dialog is open: load it again and compare from scratch. */
  async reload(): Promise<void> {
    const draft = this.draft; if (!draft) return;
    $<HTMLButtonElement>('agent-return-apply').disabled = true;
    if (await this.begin(draft)) $('agent-return-info').textContent = 'Dự án vừa đổi ở nơi khác, đã so lại. ' + $('agent-return-info').textContent;
  }

  /** Opens the project and compares. False when a newer load or closing the dialog took over. */
  private async begin(draft: Draft): Promise<boolean> {
    const run = ++this.run; this.frameRun++;
    this.lock(true); // until the new comparison is ready, nothing may draw or apply the old one
    this.draft = draft; this.shown = '';
    try { return await this.load(draft, () => run === this.run); }
    catch (e) {
      if (run !== this.run) return false;
      if (this.dialog.open) this.dialog.close(); else this.forget();
      throw e;
    }
  }
  private async load(draft: Draft, current: () => boolean): Promise<boolean> {
    const { origin } = draft, { session } = this.o;
    const painted = origin.frames.filter((_, i) => draft.after[i].some((v, p) => v !== draft.before[i][p]));
    const changed = origin.frames.filter((f, i) => draft.ms.after[i] !== draft.ms.before[i] || painted.includes(f));
    if (!changed.length) throw new Error('Bản nháp này chưa có thay đổi nào.');
    await this.o.open(origin.projectId, origin.assetId, origin.layerId, changed[0]);
    if (!current()) return false;
    const asset = session.doc!.assets.find(a => a.id === origin.assetId);
    const cels = asset ? await session.readCels(origin.layerId, painted, asset) : [];
    if (!current()) return false;
    this.held = new Map(cels.map(c => [c.id, c.data]));
    const plan = this.plan();
    if (!plan.changes.length && !plan.times.length) throw new Error('Bản nháp này đã nằm trong layer, không có gì để nhận.');
    const touched = new Set([...plan.changes, ...plan.times].map(c => c.frameId));
    $('agent-return-target').textContent = `${asset!.name} · layer ${session.layer!.name}`;
    $<HTMLSelectElement>('agent-return-frame').replaceChildren(...asset!.frames.flatMap((f, i) => touched.has(f.id) ? [new Option(`Khung ${i + 1}`, f.id)] : []));
    $('agent-return-frame-row').hidden = touched.size < 2;
    $<HTMLInputElement>('agent-return-take').checked = false;
    await this.showFrame([...touched][0]);
    if (!current()) return false;
    this.lock(false);
    if (!this.dialog.open) this.dialog.showModal();
    return true;
  }
  /** The open frame always stays in memory, so the preview shows every layer. */
  private async showFrame(frameId: string): Promise<void> {
    const run = ++this.frameRun;
    $<HTMLSelectElement>('agent-return-frame').value = frameId;
    $<HTMLButtonElement>('agent-return-apply').disabled = true;
    await this.o.session.selectFrame(frameId);
    if (run !== this.frameRun) return;
    this.shown = frameId;
    this.preview();
  }

  /** The project with the held pictures filled in. Only the target asset is copied, so a preview never writes to the project. */
  private view(): PixelDocument {
    const doc = this.o.session.doc!, fill = ([id, c]: [string, Cel]): [string, Cel] => [id, { ...c, ...(!c.data && this.held.has(id) && { data: this.held.get(id) }) }];
    return { ...doc, assets: doc.assets.map(a => a.id !== this.draft!.origin.assetId ? a
      : { ...a, cels: Object.fromEntries(Object.entries(a.cels).map(fill)), frames: a.frames.map(f => ({ ...f })), layers: a.layers.map(l => ({ ...l, cels: { ...l.cels } })) }) };
  }
  /** Always compared with the layer as it is now, also when the dialog has been open for a while. */
  private plan(): ReturnPlan { return planReturn(this.view(), this.draft!.origin, this.draft!.before, this.draft!.after, this.draft!.ms); }
  private get take() { return $<HTMLInputElement>('agent-return-take').checked; }

  private preview(): void {
    const frameId = $<HTMLSelectElement>('agent-return-frame').value;
    if (!this.draft || frameId !== this.shown) return; // showFrame draws it once its layers are here
    const plan = this.plan(), now = this.view(), copy = this.view(), unlink = returnUnlinks(now, plan, this.take);
    const count = applyReturn(copy, plan, this.take), of = (d: PixelDocument) => composite(d.assets.find(a => a.id === plan.assetId)!, frameId);
    show('agent-return-before', of(now)); show('agent-return-after', of(copy));
    const times = returnTimes(plan, this.take), late = plan.times.filter(t => t.conflict).length, time = plan.times.find(t => t.frameId === frameId);
    $('agent-return-conflict-row').hidden = !plan.conflicts && !late;
    $('agent-return-conflicts').hidden = !plan.conflicts; $('agent-return-time-conflicts').hidden = !late;
    $('agent-return-time-conflicts').textContent = `Dùng thời lượng của bản nháp ở ${late} khung bạn đã đổi sau khi giao`;
    $('agent-return-times').hidden = !plan.times.length;
    $('agent-return-times').textContent = `${times.length} khung sẽ đổi thời lượng.${time ? ` Khung này: ${time.now} → ${times.includes(time) ? time.after : time.now} ms.` : ''}`;
    $('agent-return-conflicts').textContent = `Dùng bản nháp cả ở ${plan.conflicts} pixel bạn đã sửa sau khi giao`;
    $('agent-return-info').textContent = `${count} pixel sẽ đổi.${plan.conflicts && !this.take ? ` Giữ ${plan.conflicts} pixel của bạn.` : ''}${unlink.length ? ` ${unlink.length} khung đang dùng chung hình sẽ được tách riêng.` : ''}`;
    const tooBig = returnNewBytes(now, plan, this.take) > UNDO_BYTES;
    if (tooBig) $('agent-return-info').textContent = 'Nhận bản này sẽ tạo hình mới quá lớn nên không hoàn tác được. Giao lại trên một asset nhỏ hơn hoặc ít khung hơn.';
    $<HTMLButtonElement>('agent-return-apply').disabled = !count && !times.length || tooBig;
  }

  private apply(): void {
    if (!this.draft) return;
    const { session, painter } = this.o, plan = this.plan(), take = this.take, times = returnTimes(plan, take).length;
    // Before the change starts: undo keeps the difference from what it finds in memory.
    const cels = session.doc!.assets.find(a => a.id === plan.assetId)!.cels;
    for (const [id, data] of this.held) if (cels[id]) cels[id].data ??= data;
    let count = 0;
    session.change('Nhận bản nháp agent', () => { count = applyReturn(session.doc!, plan, take); });
    this.dialog.close(); painter.draw();
    this.o.notice(times ? `Đã nhận ${count} pixel và thời lượng của ${times} khung. Một lần Hoàn tác là trở lại như cũ.` : `Đã nhận ${count} pixel vào layer. Một lần Hoàn tác là trở lại như cũ.`);
  }
}
