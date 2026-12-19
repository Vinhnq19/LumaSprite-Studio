import { cueKey, eventsBetween, findCue, nextTake, soundRate, type Cue } from '../../src/studio/sound.ts';
import { emptyProduction, productionKind, readExportId, type AssetCollection, type Production, type ProductionLicense, type ProductionSound } from '../../src/studio/production.ts';
import { getAssetLibraryInfo } from '../../src/studio/asset-library.ts';
import { pivotPixel } from '../../src/studio/actor.ts';
import { playback, type PixelAsset } from '../../src/studio/pixel/model.ts';
import { api, type Session } from './session.ts';

interface SoundPanelOptions {
  session: Session;
  collection(): AssetCollection | undefined;
  run(action: () => unknown | Promise<unknown>): Promise<void>;
  edit(label: string, update: (data: Production) => unknown): Promise<void>;
}
interface Strip { w: number; h: number; pivot: { x: number; y: number }; loop: boolean; steps: { ms: number; events: string[]; image: HTMLCanvasElement }[] }

/** 0.07 × 100 is 7.000000000000001; every digit that was stored stays. */
const percent = (value: number) => +(value * 100).toPrecision(14);
const stripMs = (strip: Strip) => strip.steps.reduce((sum, step) => sum + step.ms, 0);

/** Sounds of the project, the table from events to effects and sounds, and a clip played with both. */
export class SoundPanel {
  private readonly root: HTMLElement;
  private readonly config: SoundPanelOptions;
  private soundId = '';
  private cue = '';
  private frame = 0;
  private audio?: AudioContext;
  private master?: GainNode;
  private readonly buffers = new Map<string, Promise<AudioBuffer>>();
  /** What sounds now, with the cue that started it. */
  private readonly playing = new Map<AudioBufferSourceNode, string>();
  private wasHidden = false;
  private readonly last = new Map<string, number>();
  private animation = 0;
  /** Grows whenever something starts or stops, so a slow load cannot start after it. */
  private turn = 0;

  constructor(root: HTMLElement, config: SoundPanelOptions) {
    this.root = root;
    this.config = config;
    root.innerHTML = `
      <div class="prod-side">
        <h3>Kho tiếng</h3>
        <label>Thêm tệp WAV (16-bit, một kênh, 44.100 Hz)<input id="snd-files" type="file" accept=".wav,audio/wav" multiple></label>
        <label>Tiếng<select id="snd-sound" size="10"></select></label>
        <p id="snd-info" class="hint"></p>
        <div class="row wrap"><button id="snd-play" type="button">Nghe</button><button id="snd-stop" type="button">Dừng</button><button id="snd-approve" type="button">Duyệt tiếng</button></div>
        <label>Âm lượng nghe thử<input id="snd-volume" type="range" min="0" max="100" value="80"></label>
        <label>Tên tiếng<input id="snd-name" maxlength="100"></label>
        <label><input id="snd-loop" type="checkbox"> Lặp liền (tiếng nền)</label>
        <div class="prod-fields"><label>Nguồn<input id="snd-source" maxlength="200"></label><label>Tác giả<input id="snd-author" maxlength="200"></label></div>
        <label>Giấy phép<select id="snd-license"><option value="unknown">Chưa rõ</option><option value="private">Riêng tư</option><option value="cc0">CC0</option><option value="other">Khác</option></select></label>
        <button id="snd-save" type="button">Lưu thông tin tiếng</button>
        <label>Thay tệp của tiếng này<input id="snd-replace" type="file" accept=".wav,audio/wav"></label>
        <button id="snd-remove" type="button">Xóa tiếng</button>
      </div>
      <div class="prod-content">
        <section>
          <h3>Bảng nối sự kiện</h3>
          <label><input id="snd-carry" type="checkbox"> Gói Unity của collection đang chọn mang theo bảng nối, tiếng và hiệu ứng</label>
          <label>Dòng nối<select id="snd-cue" size="8"></select></label>
          <div class="prod-fields">
            <label>Sự kiện<input id="snd-event" list="snd-events" maxlength="128" autocomplete="off"></label>
            <label>Mặt đất (trống là mọi nơi)<input id="snd-surface" list="snd-surfaces" maxlength="128" autocomplete="off"></label>
            <label>Chỉ cho asset<select id="snd-owner"></select></label>
            <label>Hiệu ứng<select id="snd-effect"></select></label>
            <label>Âm lượng (%)<input id="snd-gain" type="number" min="0" max="100" step="any" value="100"></label>
            <label>Lệch cao độ (%)<input id="snd-pitch" type="number" min="0" max="50" step="any" value="0"></label>
          </div>
          <datalist id="snd-events"></datalist><datalist id="snd-surfaces"></datalist>
          <label>Biến thể tiếng, giữ Ctrl để chọn nhiều<select id="snd-takes" multiple size="6"></select></label>
          <div class="row wrap"><button id="snd-save-cue" class="primary" type="button">Lưu dòng nối</button><button id="snd-try" type="button">Thử dòng này</button><button id="snd-remove-cue" type="button">Xóa dòng</button></div>
        </section>
        <section>
          <h3>Xem clip kèm hiệu ứng và tiếng</h3>
          <div class="prod-fields">
            <label>Asset<select id="snd-asset"></select></label><label>Clip<select id="snd-clip"></select></label>
            <label>Đứng trên<select id="snd-ground"></select></label>
            <label>Khung<select id="snd-frame"></select></label>
            <label>Sự kiện của khung (mỗi dòng một tên)<textarea id="snd-frame-events" rows="2" maxlength="600" spellcheck="false"></textarea></label>
          </div>
          <div class="row wrap"><button id="snd-run" type="button">Phát clip</button><button id="snd-save-events" type="button">Lưu sự kiện của khung</button></div>
          <p class="hint">Hiệu ứng đặt tại pivot của asset. Đổi sự kiện làm nội dung asset đổi, nên cần duyệt lại asset.</p>
          <output id="snd-log"></output>
          <div class="prod-interface-view"><canvas id="snd-canvas" aria-label="Clip kèm hiệu ứng" hidden></canvas></div>
        </section>
      </div>`;
    const click = (name: string, action: () => unknown | Promise<unknown>) => { this.el(name).onclick = () => void this.config.run(action); };
    const pick = (name: string, action: (files: File[]) => Promise<void>) => {
      const input = this.el<HTMLInputElement>(name);
      input.onchange = () => { const files = [...input.files ?? []]; void this.config.run(() => action(files)).finally(() => { input.value = ''; }); };
    };
    this.el('sound').onchange = () => { this.soundId = this.value('sound'); this.fillSound(); };
    this.el('cue').onchange = () => { this.cue = this.value('cue'); this.fillCue(); };
    this.el('asset').onchange = () => { this.stop(); this.frame = 0; this.fillClip(); };
    this.el('clip').onchange = () => { this.stop(); this.frame = 0; this.fillFrames(); };
    this.el('frame').onchange = () => { this.frame = Number(this.value('frame')); this.fillEvents(); };
    this.el('volume').oninput = () => { if (this.master) this.master.gain.value = this.volume; };
    this.el('stop').onclick = () => this.stop();
    pick('files', files => this.add(files));
    pick('replace', ([file]) => this.replace(file));
    document.addEventListener('visibilitychange', () => { this.wasHidden ||= document.hidden; });
    click('play', () => this.start(this.row(this.data), 1, 0, this.begin()));
    click('save', () => this.saveSound());
    click('approve', () => this.config.edit('Duyệt tiếng', data => { const row = this.row(data); row.approved = row.sha256; }));
    click('remove', () => this.config.edit('Xóa tiếng', data => {
      const { id } = this.row(data);
      if (data.cues?.some(cue => cue.sounds.includes(id))) throw Error('Tiếng còn được bảng nối dùng. Gỡ khỏi bảng nối trước khi xóa.');
      data.sounds = data.sounds!.filter(row => row.id !== id);
    }));
    click('carry', () => this.config.edit('Sửa gói của collection', data => {
      const row = data.collections.find(c => c.id === this.config.collection()?.id);
      if (!row) throw Error('Chọn một collection.');
      if (row.cues) delete row.cues; else row.cues = true;
    }));
    click('save-cue', () => this.saveCue());
    click('remove-cue', () => this.config.edit('Xóa dòng nối', data => {
      data.cues = data.cues?.filter(cue => cueKey(cue) !== this.cue);
      this.cue = '';
    }));
    click('try', async () => { await this.show(undefined, this.typedCue(), this.begin()); });
    click('run', () => this.animation ? this.stop() : this.runClip());
    click('save-events', () => this.saveEvents());
  }

  private get doc() { return this.config.session.doc!; }
  private get data(): Production { return this.doc.studio?.production ?? emptyProduction(); }
  private get volume() { return Number(this.value('volume')) / 100; }
  private get asset() { return this.doc.assets.find(a => a.id === this.value('asset')); }
  private el<T extends HTMLElement = HTMLElement>(name: string): T { return this.root.querySelector<T>(`#snd-${name}`)!; }
  private value(name: string): string { return this.el<HTMLInputElement>(name).value; }
  private field(name: string, value: string | number): void { this.el<HTMLInputElement>(name).value = String(value); }
  private select(name: string, entries: [string, string][], blank?: string, keep = this.value(name)): void {
    const select = this.el<HTMLSelectElement>(name);
    select.replaceChildren(...(blank === undefined ? [] : [new Option(blank, '')]), ...entries.map(([id, label]) => new Option(label, id)));
    if (entries.some(([id]) => id === keep)) select.value = keep;
    else if (blank !== undefined) select.value = '';
  }
  private row(data: Production): ProductionSound {
    const row = data.sounds?.find(s => s.id === this.soundId);
    if (!row) throw Error('Chọn một tiếng.');
    return row;
  }
  private assetName(id: string): string {
    const asset = this.doc.assets.find(a => a.id === id);
    return asset ? `${asset.name} · v${getAssetLibraryInfo(this.doc, id).version}` : id;
  }

  render(): void {
    const { sounds = [], cues = [] } = this.data, collection = this.config.collection();
    if (!sounds.some(s => s.id === this.soundId)) this.soundId = sounds[0]?.id ?? '';
    if (!cues.some(cue => cueKey(cue) === this.cue)) this.cue = '';
    this.select('sound', sounds.map(s => [s.id, `${s.name}${s.approved === s.sha256 ? '' : s.approved ? ' · đã thay tệp' : ' · chưa duyệt'}`]), undefined, this.soundId);
    const carry = this.el<HTMLInputElement>('carry');
    carry.disabled = !collection;
    carry.checked = !!collection?.cues;
    this.select('cue', cues.map(cue => {
      const when = [cue.event, cue.surface && `trên ${cue.surface}`, cue.assetId && `của ${this.assetName(cue.assetId)}`].filter(Boolean).join(' ');
      return [cueKey(cue), `${when} → ${[cue.effectId && this.assetName(cue.effectId), cue.sounds.length && `${cue.sounds.length} tiếng`].filter(Boolean).join(', ')}`];
    }), 'Dòng mới', this.cue);
    const events = new Set(cues.map(cue => cue.event)), surfaces = new Set(cues.flatMap(cue => cue.surface ?? []));
    for (const asset of this.doc.assets) for (const event of asset.metadata.events ?? []) events.add(event.name);
    for (const set of Object.values(this.doc.studio?.tilesets ?? {})) {
      for (const { attributes } of set.tiles) if (typeof attributes?.surface === 'string') surfaces.add(attributes.surface);
    }
    const names = (set: Set<string>) => [...set].sort();
    this.el('events').replaceChildren(...names(events).map(name => new Option(name, name)));
    this.el('surfaces').replaceChildren(...names(surfaces).map(name => new Option(name, name)));
    this.select('ground', names(surfaces).map(name => [name, name]), 'Không rõ');
    const assets = this.doc.assets.map((a): [string, string] => [a.id, this.assetName(a.id)]);
    this.select('owner', assets, 'Mọi asset');
    this.select('effect', assets.filter(([id]) => productionKind(this.doc, id) === 'vfx'), 'Không có hiệu ứng');
    this.select('takes', sounds.map(s => [s.id, s.name]));
    this.select('asset', assets.filter(([id]) => !['tileset', 'ui'].includes(productionKind(this.doc, id))), 'Chọn asset');
    this.fillSound(); this.fillCue(); this.fillClip();
  }

  private fillSound(): void {
    const row = this.data.sounds?.find(s => s.id === this.soundId);
    for (const name of ['play', 'approve', 'save', 'remove', 'replace', 'name', 'loop', 'source', 'author', 'license']) this.el<HTMLButtonElement>(name).disabled = !row;
    this.el('info').textContent = !row ? 'Dự án chưa có tiếng.'
      : `${row.id}.wav · ${(row.samples / soundRate).toFixed(2)} giây · ${row.approved === row.sha256 ? 'Đã duyệt' : row.approved ? 'Tệp đã thay sau khi duyệt' : 'Chưa duyệt'}`;
    this.field('name', row?.name ?? '');
    this.el<HTMLInputElement>('loop').checked = !!row?.loop;
    this.field('source', row?.origin.source ?? ''); this.field('author', row?.origin.author ?? ''); this.field('license', row?.origin.license ?? 'unknown');
  }

  private fillCue(): void {
    const cue = this.data.cues?.find(entry => cueKey(entry) === this.cue);
    this.el<HTMLButtonElement>('remove-cue').disabled = !cue;
    this.field('event', cue?.event ?? ''); this.field('surface', cue?.surface ?? '');
    this.field('owner', cue?.assetId ?? ''); this.field('effect', cue?.effectId ?? '');
    this.field('gain', percent(cue?.gain ?? 1)); this.field('pitch', percent(cue?.pitch ?? 0));
    for (const option of this.el<HTMLSelectElement>('takes').options) option.selected = !!cue?.sounds.includes(option.value);
  }

  private fillClip(): void {
    this.select('clip', this.asset?.tags.map(tag => [tag.id, tag.name]) ?? [], 'Mọi khung');
    if (!this.value('clip') && this.asset?.tags.length) this.field('clip', this.asset.tags[0].id);
    this.fillFrames();
  }

  private fillFrames(): void {
    const asset = this.asset, events = asset?.metadata.events ?? [];
    // Events are stored by the frame's place in the asset, so the list keeps that number while it shows the place in the clip.
    const frames = asset ? [...new Set(playback(asset, this.value('clip') || undefined).map(step => asset.frames.findIndex(f => f.id === step.frame.id)))] : [];
    if (!frames.includes(this.frame)) this.frame = frames[0] ?? 0;
    this.select('frame', frames.map((index, i) => {
      const names = events.filter(e => e.frame === index).map(e => e.name);
      return [String(index), `${i + 1}${names.length ? ` · ${names.join(', ')}` : ''}`];
    }), undefined, String(this.frame));
    this.fillEvents();
  }

  private fillEvents(): void {
    for (const name of ['run', 'save-events', 'frame-events']) this.el<HTMLButtonElement>(name).disabled = !this.asset;
    this.field('frame-events', (this.asset?.metadata.events ?? []).filter(e => e.frame === this.frame).map(e => e.name).join('\n'));
  }

  private async upload(file: File): Promise<{ sha256: string; samples: number }> {
    if (file.size > 4_000_000) throw Error(`${file.name}: tệp quá lớn.`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    try { return await api(`${this.config.session.path}/sound`, 'POST', { data: btoa(text) }); }
    catch (error) { throw Error(`${file.name}: ${(error as Error).message}`); }
  }

  private async add(files: File[]): Promise<void> {
    const doc = this.doc, taken = new Set(this.data.sounds?.map(s => s.id)), fresh: ProductionSound[] = [];
    for (const file of files) {
      const stored = await this.upload(file), name = file.name.replace(/\.wav$/i, '').trim().slice(0, 100) || 'Tiếng';
      const slug = name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd').replace(/[^a-z0-9]+/g, '-').slice(0, 36).replace(/^-+|-+$/g, '') || 'tieng';
      let id = slug;
      for (let i = 2; taken.has(id); i++) id = `${slug}-${i}`;
      taken.add(readExportId(id));
      fresh.push({ id, name, ...stored, loop: false, approved: null, origin: { source: '', author: '', license: 'unknown', note: '' } });
    }
    if (!fresh.length || this.config.session.doc !== doc) return;
    await this.config.edit(`Thêm ${fresh.length} tiếng`, data => {
      data.sounds = [...data.sounds ?? [], ...fresh];
      this.soundId = fresh[0].id;
    });
  }

  private async replace(file?: File): Promise<void> {
    const doc = this.doc, id = this.soundId;
    if (!file || !id) return;
    const stored = await this.upload(file);
    if (this.config.session.doc !== doc || this.soundId !== id) return;
    await this.config.edit('Thay tệp của tiếng', data => { Object.assign(this.row(data), stored); });
  }

  private async saveSound(): Promise<void> {
    const name = this.value('name').trim(), loop = this.el<HTMLInputElement>('loop').checked;
    if (!name) throw Error('Nhập tên tiếng.');
    await this.config.edit('Lưu thông tin tiếng', data => {
      const row = this.row(data);
      if (loop && data.cues?.some(cue => cue.sounds.length > 1 && cue.sounds.includes(row.id))) throw Error('Tiếng lặp liền phải đứng một mình trong dòng nối.');
      Object.assign(row, { name, loop, origin: { ...row.origin, source: this.value('source').trim(), author: this.value('author').trim(), license: this.value('license') as ProductionLicense } });
    });
  }

  private typedCue(): Cue {
    const percent = (name: string, label: string) => {
      const input = this.el<HTMLInputElement>(name);
      if (!input.value || !input.validity.valid) throw Error(`${label} là số từ ${input.min} đến ${input.max}.`);
      return input.valueAsNumber / 100;
    };
    const event = this.value('event').trim(), surface = this.value('surface').trim(), assetId = this.value('owner'), effectId = this.value('effect');
    const sounds = [...this.el<HTMLSelectElement>('takes').selectedOptions].map(option => option.value);
    if (!event) throw Error('Nhập tên sự kiện.');
    if (!sounds.length && !effectId) throw Error('Chọn ít nhất một tiếng hoặc một hiệu ứng.');
    if (sounds.length > 1 && this.data.sounds?.some(s => s.loop && sounds.includes(s.id))) throw Error('Tiếng lặp liền phải đứng một mình trong dòng nối.');
    return { event, ...(surface && { surface }), ...(assetId && { assetId }), ...(effectId && { effectId }), sounds,
      gain: percent('gain', 'Âm lượng'), pitch: percent('pitch', 'Lệch cao độ') };
  }

  private async saveCue(): Promise<void> {
    const cue = this.typedCue(), key = cueKey(cue);
    if (key !== this.cue && this.data.cues?.some(row => cueKey(row) === key)) throw Error('Đã có dòng nối cho sự kiện, mặt đất và asset này.');
    await this.config.edit('Lưu dòng nối', data => {
      const rows = data.cues ?? [], index = rows.findIndex(row => cueKey(row) === this.cue);
      data.cues = index < 0 ? [...rows, cue] : rows.map((row, i) => i === index ? cue : row);
      this.cue = key;
    });
  }

  private async saveEvents(): Promise<void> {
    const asset = this.asset, frame = this.frame;
    if (!asset) throw Error('Chọn asset.');
    const names = [...new Set(this.value('frame-events').split('\n').map(name => name.trim()).filter(Boolean))];
    if (names.some(name => name.length > 128)) throw Error('Tên sự kiện tối đa 128 ký tự.');
    await this.config.edit('Lưu sự kiện của khung', () => {
      const events = [...(asset.metadata.events ?? []).filter(e => e.frame !== frame), ...names.map(name => ({ frame, name }))].sort((a, b) => a.frame - b.frame);
      if (events.length) asset.metadata.events = events;
      else delete asset.metadata.events;
    });
  }

  private async context(): Promise<AudioContext> {
    if (!this.audio) {
      this.audio = new AudioContext({ sampleRate: soundRate });
      this.master = this.audio.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.audio.destination);
    }
    // Without a sound device this may never resume. The picture must still run.
    if (this.audio.state !== 'running') await Promise.race([this.audio.resume().catch(() => undefined), new Promise(done => setTimeout(done, 500))]);
    return this.audio;
  }

  private async buffer(sound: ProductionSound): Promise<AudioBuffer> {
    const audio = await this.context(), key = `${this.doc.id}:${sound.sha256}`;
    let entry = this.buffers.get(key);
    if (!entry) {
      entry = fetch(`/api/pixel/${this.config.session.path}/sound?sha256=${sound.sha256}`).then(async response => {
        if (!response.ok) throw Error((await response.json()).error ?? 'Không đọc được tiếng.');
        return audio.decodeAudioData(await response.arrayBuffer());
      });
      this.buffers.set(key, entry);
      entry.catch(() => this.buffers.delete(key));
    }
    return entry;
  }

  private begin(): number { this.stop(); return this.turn; }

  private async start(sound: ProductionSound, gain: number, pitch: number, turn: number, key = ''): Promise<void> {
    const buffer = await this.buffer(sound), audio = this.audio!;
    // A loop that already sounds goes on: the next pass of the clip must not lay another over it.
    if (turn !== this.turn || (sound.loop && [...this.playing.values()].includes(key))) return;
    const source = audio.createBufferSource(), level = audio.createGain();
    source.buffer = buffer;
    source.loop = sound.loop;
    source.playbackRate.value = 1 + (Math.random() * 2 - 1) * pitch;
    level.gain.value = gain;
    source.connect(level).connect(this.master!);
    this.playing.set(source, key);
    source.onended = () => { this.playing.delete(source); source.disconnect(); level.disconnect(); };
    source.start();
  }

  /** Plays one take of a cue. */
  private async fire(cue: Cue, turn: number): Promise<void> {
    if (!cue.sounds.length) return;
    const key = cueKey(cue), take = nextTake(cue.sounds.length, this.last.get(key) ?? -1, Math.random());
    this.last.set(key, take);
    const sound = this.data.sounds?.find(s => s.id === cue.sounds[take]);
    if (sound) await this.start(sound, cue.gain, cue.pitch, turn, key);
  }

  private async strip(asset: PixelAsset, tagId?: string): Promise<Strip> {
    const images = new Map<string, HTMLCanvasElement>(), steps: Strip['steps'] = [], frames = playback(asset, tagId).map(step => step.frame);
    const read = new Map(await Promise.all([...new Set(frames.map(f => f.id))].map(async id => [id, await this.config.session.readFrame(id, asset)] as const)));
    for (const frame of frames) {
      if (!images.has(frame.id)) {
        const pixels = read.get(frame.id)!, canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!;
        canvas.width = asset.w; canvas.height = asset.h;
        const data = ctx.createImageData(asset.w, asset.h), view = new DataView(data.data.buffer);
        pixels.forEach((ink, i) => view.setUint32(i * 4, ink));
        ctx.putImageData(data, 0, 0);
        images.set(frame.id, canvas);
      }
      const index = asset.frames.findIndex(f => f.id === frame.id);
      steps.push({ ms: frame.duration, image: images.get(frame.id)!, events: [...new Set((asset.metadata.events ?? []).filter(e => e.frame === index).map(e => e.name))] });
    }
    const pivot = asset.metadata.pivot ? pivotPixel(asset) : { x: Math.round(asset.w / 2), y: asset.h };
    return { w: asset.w, h: asset.h, pivot, loop: asset.tags.find(t => t.id === tagId)?.loop ?? false, steps };
  }

  private async runClip(): Promise<void> {
    const asset = this.asset, turn = this.begin();
    if (!asset) throw Error('Chọn asset.');
    this.el('log').textContent = 'Đang tải…';
    try {
      await this.context();
      await this.show(await this.strip(asset, this.value('clip') || undefined), undefined, turn);
    } catch (error) { this.el('log').textContent = ''; throw error; }
  }

  /** Draws a clip and the effects its events raise, or one cue alone. */
  private async show(clip: Strip | undefined, only: Cue | undefined, turn: number): Promise<void> {
    const cues = this.data.cues ?? [], owner = this.asset?.id, effects = new Map<string, Strip>(), names = new Set(clip?.steps.flatMap(step => step.events));
    // Rows for every surface, since the surface can change while the clip runs. Everything is ready before anything starts.
    const rows = only ? [only] : cues.filter(cue => names.has(cue.event) && (cue.assetId === undefined || cue.assetId === owner)), heard = new Set(rows.flatMap(cue => cue.sounds));
    const loaded = await Promise.allSettled([...[...new Set(rows.flatMap(cue => cue.effectId ?? []))].map(async id => {
      const asset = this.doc.assets.find(a => a.id === id);
      if (asset) effects.set(id, await this.strip(asset, asset.tags[0]?.id));
    }), ...(this.data.sounds ?? []).filter(s => heard.has(s.id)).map(s => this.buffer(s))]);
    if (turn !== this.turn) return;
    // A clip still plays what did load: the row that failed may belong to other ground.
    const failed = loaded.find(result => result.status === 'rejected')?.reason as Error | undefined;
    if (only && failed) throw failed;
    if (only && !effects.size) return this.fire(only, turn);
    const all = [...(clip ? [clip] : []), ...effects.values()], left = Math.max(...all.map(s => s.pivot.x)), top = Math.max(...all.map(s => s.pivot.y));
    const canvas = this.el<HTMLCanvasElement>('canvas'), ctx = canvas.getContext('2d')!, log = this.el('log');
    canvas.width = left + Math.max(...all.map(s => s.w - s.pivot.x)); canvas.height = top + Math.max(...all.map(s => s.h - s.pivot.y));
    canvas.style.width = `${canvas.width * 3}px`; canvas.style.imageRendering = 'pixelated';
    canvas.hidden = false;
    canvas.scrollIntoView({ block: 'nearest' });
    const length = clip ? stripMs(clip) : 0, live: { strip: Strip; at: number }[] = [], starting: Promise<void>[] = [], began = performance.now();
    let seen = 0;
    this.wasHidden = document.hidden;
    log.textContent = failed?.message ?? '';
    const raise = (cue: Cue | undefined, name: string, now: number) => {
      log.textContent = `Sự kiện: ${name}${cue ? '' : ' (chưa nối)'}`;
      const strip = cue?.effectId && effects.get(cue.effectId);
      if (strip) live.push({ strip, at: now });
      if (!cue) return;
      const start = this.fire(cue, turn).catch(error => { log.textContent = (error as Error).message; });
      if (clip && !clip.loop) starting.push(start);
    };
    const imageAt = (strip: Strip, t: number) => { for (const step of strip.steps) { if (t < step.ms) return step.image; t -= step.ms; } return undefined; };
    const draw = (strip: Strip, image?: HTMLCanvasElement) => { if (image) ctx.drawImage(image, left - strip.pivot.x, top - strip.pivot.y); };
    if (only) raise(only, only.event, 0);
    const tick = () => {
      if (turn !== this.turn) return;
      const now = performance.now() - began;
      if (clip) {
        // Back from a hidden tab: go on from here instead of raising every missed event at once.
        if (this.wasHidden && !document.hidden) { seen = now; this.wasHidden = false; }
        for (const name of eventsBetween(clip.steps, seen, now, clip.loop)) raise(findCue(cues, name, this.value('ground') || undefined, owner), name, now);
        seen = now;
      }
      for (let i = live.length - 1; i >= 0; i--) if (now - live[i].at >= stripMs(live[i].strip)) live.splice(i, 1);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (clip) draw(clip, imageAt(clip, clip.loop ? now % length : now) ?? clip.steps.at(-1)?.image);
      for (const { strip, at } of live) draw(strip, imageAt(strip, now - at));
      if ((clip && (clip.loop || now < length)) || live.length) this.animation = requestAnimationFrame(tick);
      else {
        this.animation = 0; this.el('run').textContent = 'Phát clip';
        // Short sounds ring out. A loop the clip started ends with it.
        if (clip) void Promise.all(starting).then(() => { if (turn === this.turn) for (const source of this.playing.keys()) if (source.loop) source.stop(); });
      }
    };
    if (clip) this.el('run').textContent = 'Dừng clip';
    tick();
  }

  stop(): void {
    this.turn++;
    cancelAnimationFrame(this.animation);
    this.animation = 0;
    this.el('run').textContent = 'Phát clip';
    for (const source of this.playing.keys()) source.stop();
    this.playing.clear();
  }

  reset(): void {
    this.stop();
    this.soundId = this.cue = ''; this.frame = 0;
    this.buffers.clear(); this.last.clear();
    this.el('canvas').hidden = true;
  }
}
