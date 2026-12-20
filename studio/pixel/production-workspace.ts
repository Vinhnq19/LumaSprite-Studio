import './production.css';
import { buildRpgPropAsset, RPG_PROP_IDS, RPG_PROP_SPECS, type RpgPropId } from '../../src/studio/rpg-props.ts';
import { buildMistfenProp, mistfenProps } from '../../src/studio/mistfen-props.ts';
import { validateMetadata } from '../../src/studio/validation.ts';
import type { PropRect, PropState, SliceBorders } from '../../src/studio/types.ts';
import { layoutText, nineSlice } from '../../src/studio/ui-assets.ts';
import { Img } from '../../src/studio/raster.ts';
import { applyLibraryVersion, getAssetLibraryInfo } from '../../src/studio/asset-library.ts';
import { type PixelAsset, type PixelDocument, uid } from '../../src/studio/pixel/model.ts';
import { assetDependencies, defaultPpu, emptyProduction, isDoorKind, productionKind, productionKinds, productionLimits, productionProfile,
  readExportId, sameStamp, sceneSourceIssues, withExportIds, type AssetDependency, type ExportRecord, type ProductionLicense,
  type Production, type ProductionAsset, type ProductionKind, type ProductionCatalog, type ScenePlacement } from '../../src/studio/production.ts';
import { nightScenePreview, renderSceneFrame, sceneFrameIndices, type ScenePreview } from '../../src/studio/scene-preview.ts';
import { NativeScenePanel } from './native-scene-panel.ts';
import { SoundPanel } from './sound-panel.ts';
import { api, type Session } from './session.ts';

type Tab = 'library' | 'style' | 'scene' | 'sound' | 'native-scene';
const labels: Record<ProductionKind, string> = { character: 'Nhân vật', prop: 'Đạo cụ', item: 'Vật phẩm', tileset: 'Tileset', animation: 'Animation', ui: 'Giao diện', vfx: 'Hiệu ứng' };
const statuses = { draft: 'Bản chỉnh sửa', approved: 'Đã duyệt', stale: 'Nội dung đã đổi' };
const dependencyLabels: Record<AssetDependency['kind'], string> = {
  asset: 'Asset', profile: 'Style Profile', tileset: 'Tileset', map: 'Bản đồ',
  scene: 'Cảnh game', collection: 'Collection', nativeScene: 'Scene Engine', cue: 'Bảng nối sự kiện',
};
const perPage = 12;
const options = (entries: [string, string][], label: string) => [new Option(label, ''), ...entries.map(([id, name]) => new Option(name, id))];
interface WorkspaceOptions { session: Session; prepare(): Promise<void>; openAsset(id: string): Promise<void>; openMap(id?: string): Promise<void> }
type ExportHistory = {
  records: (ExportRecord & { stale: boolean; reasons: string[] })[];
  assetIds: Record<string, string[]>;
  collectionIds: Record<string, string[]>;
};

export class ProductionWorkspace {
  readonly dialog = document.createElement('dialog');
  private readonly config: WorkspaceOptions;
  private tab: Tab = 'library';
  private catalog?: ProductionCatalog;
  private assetId = '';
  private page = 0;
  private busy = false;
  private readonly busySelections: HTMLElement[] = [];
  private preview?: ScenePreview;
  private nightPreview?: ScenePreview;
  private animation = 0;
  private alive = 0;
  /** Frames read for the interface preview, dropped when the asset or its content changes. */
  private glyphs = { key: '', pixels: new Map<string, Img>() };
  private interfaceDraw = 0;
  private readonly nativePanel: NativeScenePanel;
  private readonly soundPanel: SoundPanel;
  private get session() { return this.config.session; }
  private get doc() { return this.session.doc!; }
  private get data() { return this.doc.studio?.production ?? emptyProduction(); }
  private get asset() { return this.doc.assets.find(a => a.id === this.assetId); }
  private get collection() { return this.data.collections.find(c => c.id === this.value('collection')); }
  private get profile() { return this.data.profiles.find(p => p.id === this.value('profile')); }
  private get scene() { return this.data.scenes.find(s => s.id === this.value('scene-id')); }
  private get placement() { return this.scene?.placements.find(p => p.id === this.value('placement')); }
  private get play() { return this.el<HTMLButtonElement>('play'); }

  constructor(config: WorkspaceOptions) {
    this.config = config;
    this.dialog.id = 'production-workspace';
    this.dialog.className = 'large-workspace';
    this.dialog.setAttribute('aria-labelledby', 'prod-title');
    this.dialog.innerHTML = `
      <div class="workspace-header"><h2 id="prod-title">Production Workspace</h2><button id="prod-close" type="button">Về Pixel Editor</button></div>
      <div class="workspace-modes" aria-label="Khu vực sản xuất">
        <button id="prod-tab-library" class="mode-tab" type="button">Thư viện</button>
        <button id="prod-tab-style" class="mode-tab" type="button">Phong cách</button>
        <button id="prod-tab-scene" class="mode-tab" type="button">Cảnh game</button>
        <button id="prod-tab-sound" class="mode-tab" type="button">Tiếng và sự kiện</button>
        <button id="prod-tab-native-scene" class="mode-tab" type="button">Scene Engine (E8.4)</button>
        <button id="prod-undo" type="button">Hoàn tác</button><button id="prod-redo" type="button">Làm lại</button>
      </div>
      <div class="prod-context">
        <label>Collection<select id="prod-collection"></select></label>
        <button id="prod-export" type="button">Xuất gói collection</button>
        <button id="prod-export-unity" type="button">Xuất gói Unity</button>
        <label><input id="prod-include-scene" type="checkbox"> Kèm cảnh đã chọn</label>
        <label><input id="prod-draft" type="checkbox"> Xuất bản nháp</label>
        <p id="prod-status" role="status"></p>
        <p id="prod-error" role="alert" hidden></p>
        <small>ZIP tối đa ${productionLimits.packageAssets} asset và 8 triệu pixel frame</small>
      </div>
      <details id="prod-history" class="prod-history">
        <summary>Lần xuất gần đây</summary>
        <p id="prod-history-status" class="hint" role="status"></p>
        <ol id="prod-export-records" aria-label="Lần xuất gần đây" tabindex="0"></ol>
      </details>
      <div id="prod-panel-library" class="prod-panel">
        <div class="prod-side">
          <label>Kệ đạo cụ<select id="prod-prop"></select></label>
          <button type="button" id="prod-add-prop">Thêm đạo cụ vào dự án</button>
          <label>Tìm asset<input id="prod-search" type="search" autocomplete="off"></label>
          <label><input id="prod-members-only" type="checkbox"> Chỉ hiện thành viên collection</label>
          <div class="prod-fields"><label>Loại<select id="prod-kind-filter"></select></label><label>Nhóm phiên bản<select id="prod-group-filter"></select></label></div>
          <div id="prod-asset-list" class="prod-asset-list" aria-label="Danh sách asset"></div>
          <div class="row"><button id="prod-prev" type="button">Trang trước</button><span id="prod-page" class="hint"></span><button id="prod-next" type="button">Trang sau</button></div>
        </div>
        <div class="prod-content">
          <section>
            <h3 id="prod-asset-name">Asset</h3><p id="prod-asset-info"></p><p id="prod-asset-refs" class="hint"></p>
            <div class="prod-fields"><label>Phân loại<select id="prod-kind"></select></label><label>Profile của asset<select id="prod-asset-profile"></select></label></div>
            <div class="row wrap"><button id="prod-save-asset" type="button">Lưu phân loại và profile</button><button id="prod-approve" type="button">Duyệt nội dung hiện tại</button><button id="prod-inspect" type="button">Kiểm style kỹ thuật</button></div>
            <div class="row wrap"><button id="prod-open-asset" type="button">Mở trong Pixel Editor</button><button id="prod-version" type="button">Tạo phiên bản từ asset</button><button id="prod-membership" type="button">Thêm vào collection</button></div>
            <details id="prod-states"><summary>Trạng thái đạo cụ</summary>
              <div class="prod-fields">
                <label>Trạng thái<select id="prod-state"></select></label>
                <label>Chuyển khi<select id="prod-trigger"><option value="">Không chuyển</option><option value="press">Bấm phím</option><option value="end">Hết khung</option></select></label>
                <label>Đích<select id="prod-target"></select></label>
                <label>Vùng bấm (x y rộng cao)<input id="prod-area" placeholder="0 0 32 32"></label>
                <label>Va chạm (trống để kế thừa)<input id="prod-box" placeholder="0 24 32 8 hoặc - để tắt"></label>
              </div>
              <button type="button" id="prod-save-state">Lưu trạng thái</button>
              <button type="button" id="prod-test-state">Thử chuyển</button>
              <output id="prod-result"></output>
              <canvas id="prod-state-picture" hidden style="image-rendering:pixelated;max-width:100%"></canvas>
            </details>
            <details id="prod-interface" hidden><summary>Khung co giãn, phông chữ và icon</summary>
              <div id="prod-slice-part">
                <div class="prod-fields">
                  <label>Lề trái<input id="prod-slice-left" type="number" min="0" step="1"></label>
                  <label>Lề phải<input id="prod-slice-right" type="number" min="0" step="1"></label>
                  <label>Lề trên<input id="prod-slice-top" type="number" min="0" step="1"></label>
                  <label>Lề dưới<input id="prod-slice-bottom" type="number" min="0" step="1"></label>
                  <label>Xem ở bề rộng<input id="prod-slice-w" type="number" min="1" max="640" step="1" value="200"></label>
                  <label>Xem ở bề cao<input id="prod-slice-h" type="number" min="1" max="360" step="1" value="60"></label>
                </div>
                <button type="button" id="prod-save-slice">Lưu lề 9 mảnh</button>
                <p class="hint">Góc giữ nguyên, cạnh và lòng lặp lại. Để trống cả bốn lề nếu hình không co giãn.</p>
              </div>
              <div id="prod-font-part">
                <div class="prod-fields">
                  <label>Khung<select id="prod-glyph"></select></label>
                  <label>Chữ của khung (trống để gỡ)<input id="prod-glyph-char" maxlength="8" autocomplete="off" spellcheck="false"></label>
                  <label>Bề rộng chữ<input id="prod-glyph-advance" type="number" min="0" max="512" step="1"></label>
                  <label>Cao dòng<input id="prod-line-height" type="number" min="1" max="512" step="1"></label>
                  <label>Hàng chân chữ<input id="prod-baseline" type="number" min="0" step="1"></label>
                </div>
                <button type="button" id="prod-save-font">Lưu phông</button>
                <div class="prod-fields">
                  <label>Gõ thử<textarea id="prod-font-text" rows="2" maxlength="400">Sương xuống rồi. Muốn qua đầm thì đợi tôi thắp đèn.</textarea></label>
                  <label>Bề rộng dòng<input id="prod-font-w" type="number" min="8" max="640" step="1" value="200"></label>
                </div>
              </div>
              <div id="prod-icon-part">
                <label>Icon trong túi đồ<select id="prod-icon"></select></label>
                <button type="button" id="prod-save-icon">Lưu icon</button>
              </div>
              <output id="prod-interface-note"></output>
              <div class="prod-interface-view"><canvas id="prod-interface-picture" aria-label="Bản xem giao diện ở lưới pixel gốc" hidden></canvas></div>
            </details>
            <fieldset id="prod-export-fields">
              <legend>Thông tin xuất</legend>
              <div class="prod-fields">
                <label>Mã xuất<input id="prod-asset-export-id" maxlength="40" spellcheck="false"></label>
                <label>PPU<input id="prod-ppu" type="number" min="1" max="512" step="1" placeholder="${defaultPpu}"></label>
                <label>Nguồn<input id="prod-source" maxlength="200"></label>
                <label>Tác giả<input id="prod-author" maxlength="200"></label>
                <label>Giấy phép<select id="prod-license"><option value="unknown">Chưa rõ</option><option value="private">Riêng tư</option><option value="cc0">CC0</option><option value="other">Khác</option></select></label>
                <label>Ghi chú<textarea id="prod-note" maxlength="1000" rows="2"></textarea></label>
              </div>
              <button id="prod-save-export" type="button">Lưu thông tin xuất</button>
            </fieldset>
            <div id="prod-asset-dependencies" class="prod-fields">
              <div><h4>Sử dụng</h4><ul id="prod-dep-uses"></ul></div>
              <div><h4>Được dùng trong</h4><ul id="prod-dep-used-by"></ul></div>
            </div>
          </section>
          <section>
            <h3>Quản lý collection</h3>
            <label>Tên collection mới<input id="prod-collection-name" maxlength="100"></label>
            <div class="row wrap"><button id="prod-add-collection" type="button">Tạo collection</button><button id="prod-remove-collection" type="button">Xóa collection</button></div>
            <div class="prod-fields">
              <label>Profile mặc định của collection<select id="prod-collection-profile"></select></label>
              <label>Mã xuất collection<input id="prod-collection-export-id" maxlength="40" spellcheck="false"></label>
            </div>
            <button id="prod-save-collection" type="button">Lưu thông tin collection</button>
          </section>
        </div>
      </div>
      <div id="prod-panel-style" class="prod-panel" hidden>
        <div class="prod-side">
          <label>Style Profile<select id="prod-profile"></select></label>
          <p id="prod-project-colors"></p>
          <button id="prod-project-palette" type="button">Dùng palette asset làm palette dự án</button>
          <p class="hint">Kiểm định kỹ thuật gồm palette RGBA đã khóa và tình trạng duyệt reference. Góc nhìn, tỷ lệ pixel, hướng sáng và outline là quy ước mỹ thuật lưu trong profile.</p>
        </div>
        <div class="prod-content">
          <section>
            <label>Tên profile<input id="prod-profile-name" maxlength="100"></label>
            <div class="prod-fields"><label>Góc nhìn<input id="prod-view" maxlength="100" value="3/4"></label><label>Pixel scale<input id="prod-scale" type="number" min="1" max="16" value="1"></label></div>
            <div class="prod-fields"><label>Hướng sáng<input id="prod-light" maxlength="50" value="upper-left"></label><label>Outline<input id="prod-outline" maxlength="50" value="dark"></label></div>
            <label>Nguồn palette<select id="prod-palette"><option value="existing">Giữ palette profile</option><option value="project">Palette dự án</option><option value="asset">Palette asset đã chọn</option></select></label>
            <label><input id="prod-lock-palette" type="checkbox"> Kiểm màu ngoài palette</label>
            <label>Reference (chọn tối đa 3 bản đã duyệt)<select id="prod-references" multiple size="4"></select></label>
            <div class="row wrap"><button id="prod-save-profile" class="primary" type="button">Lưu profile</button><button id="prod-remove-profile" type="button">Xóa profile</button></div>
          </section>
        </div>
      </div>
      <div id="prod-panel-scene" class="prod-panel" hidden>
        <div class="prod-side">
          <label>Cảnh đã lưu<select id="prod-scene-id"></select></label>
          <div class="prod-fields"><label>Tên cảnh mới<input id="prod-scene-name" maxlength="100"></label><label>Bản đồ<select id="prod-map"></select></label></div>
          <div class="row wrap"><button id="prod-create-scene" type="button">Tạo cảnh</button><button id="prod-delete-scene" type="button">Xóa cảnh</button></div>
          <div class="row wrap"><button id="prod-open-map" type="button">Mở Tilemap</button><button id="prod-refresh-map" type="button">Xác nhận bản đồ hiện tại</button></div>
          <label>Bố trí từ dưới lên<select id="prod-placement"></select></label>
          <label>Asset đã duyệt<select id="prod-sprite"></select></label>
          <label><input type="checkbox" id="prod-front"> Trước nhân vật và lan can</label>
          <label>Animation<select id="prod-tag"></select></label>
          <div class="prod-fields"><label>X pivot<input type="number" id="prod-x" value="0" min="-4096" max="8192"></label><label>Y pivot<input type="number" id="prod-y" value="0" min="-4096" max="8192"></label></div>
          <div class="row wrap"><button id="prod-save-placement" class="primary" type="button">Lưu bố trí</button><button id="prod-remove-placement" type="button">Gỡ sprite</button></div>
          <div class="row wrap"><button id="prod-lower" type="button">Xuống lớp</button><button id="prod-raise" type="button">Lên lớp</button><button id="prod-open-sprite" type="button">Chỉnh sprite nguồn</button></div>
          <label>Cửa dẫn tới<select id="prod-link"></select></label>
          <label>Mở bằng vật phẩm<select id="prod-link-item"></select></label>
          <div class="row wrap"><button id="prod-save-link" type="button">Lưu nối cửa</button></div>
        </div>
        <div class="prod-content">
          <div class="prod-view-controls">
            <button id="prod-render" type="button">Xem cảnh đã lưu</button><button id="prod-play" type="button">Phát animation</button>
            <label>Zoom<select id="prod-zoom"><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select></label>
            <label>Nền<select id="prod-background"><option value="checker">Trong suốt</option><option value="light">Sáng</option><option value="dark">Tối</option></select></label>
            <label><input id="prod-grid" type="checkbox"> Lưới</label><label><input id="prod-pivot" type="checkbox"> Pivot</label>
            <label><input id="prod-night" type="checkbox"> Đêm</label><label><input id="prod-rain" type="checkbox"> Mưa</label>
            <label>Camera <input id="prod-camera" type="range" min="0" max="0" value="0"></label>
          </div>
          <p id="prod-scene-info" class="hint"></p>
          <ul id="prod-scene-issues" hidden></ul>
          <div id="prod-stage" data-background="checker"><canvas id="prod-canvas" aria-label="Cảnh game ở lưới pixel gốc" hidden></canvas></div>
        </div>
      </div>
      <div id="prod-panel-sound" class="prod-panel" hidden></div>
      <div id="prod-panel-native-scene" class="prod-panel" hidden></div>`;
    document.body.append(this.dialog);
    this.nativePanel = new NativeScenePanel(this.el('panel-native-scene'), {
      session: this.config.session,
      prepare: () => this.config.prepare(),
      run: (action) => this.run(action),
      edit: (label, update) => this.edit(label, update),
      message: (value) => this.message(value),
      refresh: () => this.refresh(),
    });
    this.soundPanel = new SoundPanel(this.el('panel-sound'), {
      session: this.config.session,
      collection: () => this.collection,
      run: (action) => this.run(action),
      edit: (label, update) => this.edit(label, update),
    });
    this.bind();
  }

  private el<T extends HTMLElement = HTMLElement>(name: string): T { return this.dialog.querySelector<T>(`#prod-${name}`)!; }
  private value(name: string): string { return this.el<HTMLInputElement>(name).value; }
  private field(name: string, value: string | number): void { this.el<HTMLInputElement>(name).value = String(value); }
  private checked(name: string): boolean { return this.el<HTMLInputElement>(name).checked; }
  private select(name: string, entries: [string, string][], blank: string, keep = this.value(name)): void {
    const select = this.el<HTMLSelectElement>(name);
    select.replaceChildren(...options(entries, blank));
    if (entries.some(([id]) => id === keep)) select.value = keep;
  }
  private path(operation: string, fields: Record<string, string> = {}): string {
    return `${this.session.path}/production?${new URLSearchParams({ operation, ...(operation !== 'thumbnail' && { revision: String(this.doc.revision) }), ...fields })}`;
  }
  private message(value: string): void { this.el('status').textContent = value; }
  private isCurrent(doc: PixelDocument, revision = doc.revision): boolean {
    return this.dialog.open && this.session.doc === doc && doc.revision === revision;
  }
  private async refresh(): Promise<void> {
    const doc = this.doc, revision = doc.revision;
    const catalog: ProductionCatalog = await api(this.path('catalog'));
    if (!this.isCurrent(doc, revision) || catalog.revision !== revision) throw Error('Dự án vừa đổi. Mở lại workspace.');
    this.catalog = catalog;
  }

  private async refreshExports(): Promise<void> {
    const doc = this.doc, revision = doc.revision;
    try {
      const { records }: ExportHistory = await api(this.path('exports'));
      if (!this.isCurrent(doc, revision)) return;
      this.el('history-status').textContent = records.length ? '' : 'Chưa có lần xuất nào.';
      this.el('export-records').replaceChildren(...records.map(record => {
        const item = document.createElement('li'), time = document.createElement('time'), state = document.createElement('span');
        time.dateTime = record.time;
        time.textContent = new Date(record.time).toLocaleString('vi-VN');
        state.className = record.stale ? 'prod-export-stale' : 'hint';
        state.textContent = record.stale ? 'Đã cũ' : 'Còn khớp';
        item.append(time, ` · ${record.kind === 'unity' ? 'Unity' : 'Production'} · ${record.filename}${record.draft ? ' · Bản nháp' : ''} · `, state);
        if (record.reasons.length) {
          const reasons = document.createElement('ul');
          for (const reason of record.reasons) {
            const line = document.createElement('li');
            line.textContent = reason;
            reasons.append(line);
          }
          item.append(reasons);
        }
        return item;
      }));
    } catch (error) {
      if (!this.isCurrent(doc, revision)) return;
      this.el('history-status').textContent = (error as Error).message;
      this.el('export-records').replaceChildren();
    }
  }

  open(): void {
    if (!this.session.doc || this.dialog.open || this.busy) return;
    this.assetId = this.session.assetId;
    this.catalog = undefined; this.page = 0;
    this.el('asset-list').textContent = 'Đang tải asset…';
    this.el<HTMLInputElement>('draft').checked = false;
    this.el('export-records').replaceChildren();
    this.el('history-status').textContent = 'Đang tải lịch sử xuất…';
    for (const name of ['collection', 'profile', 'scene-id', 'placement', 'search', 'kind-filter', 'group-filter']) this.field(name, '');
    this.dialog.showModal();
    this.showTab('library');
    this.message('Đang tải thư viện…');
    void this.run(async () => {
      try { await this.config.prepare(); await this.refresh(); this.render(); await this.refreshExports(); this.message('Sẵn sàng'); }
      catch (error) { this.message('Tải thư viện thất bại'); this.el('asset-list').textContent = 'Đóng và mở lại workspace để thử tải lại.'; throw error; }
    });
  }

  private async run(action: () => unknown | Promise<unknown>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    for (const control of this.busySelections) control.inert = true;
    this.dialog.setAttribute('aria-busy', 'true');
    this.el('error').hidden = true;
    try { await action(); } catch (error) {
      if (this.dialog.open) { this.el('error').textContent = (error as Error).message; this.el('error').hidden = false; }
    }
    finally {
      for (const control of this.busySelections) control.inert = false;
      this.busy = false;
      this.dialog.setAttribute('aria-busy', 'false');
    }
  }

  private bind(): void {
    const click = (name: string, action: () => unknown | Promise<unknown>) => { this.el(name).onclick = () => void this.run(action); };
    const change = (name: string, action: () => void) => {
      const control = this.el(name);
      this.busySelections.push(control);
      control.onchange = () => { if (!this.busy) action(); };
    };
    this.dialog.addEventListener('cancel', event => { if (this.busy) event.preventDefault(); });
    this.dialog.onclose = () => { this.resetPreview(); this.soundPanel.stop(); };
    click('close', () => this.dialog.close());
    for (const tab of ['library', 'style', 'scene', 'sound', 'native-scene'] as const) click(`tab-${tab}`, () => this.showTab(tab));
    click('undo', () => this.undo(false)); click('redo', () => this.undo(true));
    click('prev', () => { this.page--; this.renderList(); }); click('next', () => { this.page++; this.renderList(); });
    this.el('search').oninput = () => { this.page = 0; this.renderList(); };
    for (const name of ['kind-filter', 'group-filter', 'members-only']) change(name, () => { this.page = 0; this.renderList(); });
    change('collection', () => { this.page = 0; this.renderLibrary(); if (this.tab === 'sound') this.soundPanel.render(); });
    this.select('prop', [
      ...mistfenProps.map((key):[string,string]=>[key,'Mistfen · '+buildMistfenProp(key).name]),
      ...RPG_PROP_IDS.map((key):[string,string]=>[key,RPG_PROP_SPECS[key].name])
    ],'Chọn đạo cụ');
    click('add-prop', async ()=>{
      const key=this.value('prop');
      if(!key) throw Error('Chọn đạo cụ.');
      const asset=RPG_PROP_IDS.includes(key as RpgPropId)?buildRpgPropAsset(key as RpgPropId):buildMistfenProp(key);
      await this.edit('Thêm đạo cụ',data=>{
        this.doc.assets.push(asset);
        this.assetId=asset.id;
        data.assets.push({assetId:asset.id,kind:'prop',approved:null,profileId:null});
      });
    });
    change('state',()=>this.fillState());
    click('save-state',()=>this.saveState());
    click('test-state',async ()=>{
      const next=this.value('target'), trigger=this.value('trigger');
      if(trigger && next){ this.field('state',next);this.fillState(); }
      const a = this.asset, tag = a?.tags.find(t=>t.id===this.value('state'));
      if (!a || !tag) throw Error('Chọn trạng thái.');
      const pixels = await this.session.readFrame(tag.direction==='reverse'?tag.to:tag.from, a);
      if (this.asset!==a || this.value('state')!==tag.id) return;
      this.el('result').textContent=tag.name;
      this.picture('state-picture', new Img(a.w, a.h, pixels), Math.min(240,a.w*3));
    });
    click('save-slice', () => this.saveSlice()); click('save-font', () => this.saveFont()); click('save-icon', () => this.saveIcon());
    change('glyph', () => this.fillGlyph());
    for (const name of ['slice-left', 'slice-right', 'slice-top', 'slice-bottom', 'slice-w', 'slice-h', 'font-text', 'font-w', 'icon']) this.el(name).oninput = () => void this.drawInterface();
    this.el('interface').ontoggle = () => void this.drawInterface();
    click('save-asset', () => this.saveAsset()); click('save-export', () => this.saveAsset());
    click('approve', async () => {
      await this.config.prepare(); await this.refresh();
      const stamp = this.catalog?.assets[this.assetId]?.stamp;
      if (!stamp) throw Error('Chọn asset trước khi duyệt.');
      await this.edit('Duyệt asset sản xuất', data => { this.row(data).approved = stamp; });
    });
    click('open-asset', () => this.openAsset(this.assetId));
    click('inspect', () => this.inspect());
    click('version', () => this.newVersion());
    click('add-collection', async () => {
      const id = uid();
      await this.edit('Tạo collection', data => { data.collections.push({ id, name: this.value('collection-name'), assets: [], profileId: null }); });
      this.field('collection', id); this.field('collection-name', ''); this.renderLibrary();
    });
    click('remove-collection', () => this.edit('Xóa collection', data => { data.collections = data.collections.filter(c => c.id !== this.collection?.id); }));
    click('save-collection', () => this.saveCollection());
    click('membership', () => this.edit('Sửa thành viên collection', data => {
      const row = data.collections.find(c => c.id === this.collection?.id);
      if (!row || !this.asset) return;
      row.assets = row.assets.includes(this.assetId) ? row.assets.filter(id => id !== this.assetId) : [...row.assets, this.assetId];
    }));
    change('profile', () => this.fillProfile());
    click('project-palette', () => this.edit('Đặt palette dự án', () => {
      if (!this.asset?.palette.length) throw Error('Asset đang chọn chưa có palette.');
      this.doc.studio!.artDirection = { ...this.doc.studio!.artDirection, paletteMode: 'asset', palette: this.asset.palette.slice() };
    }));
    click('save-profile', () => this.saveProfile());
    click('remove-profile', () => this.edit('Xóa profile', data => { data.profiles = data.profiles.filter(p => p.id !== this.profile?.id); }));
    change('scene-id', () => { this.resetPreview(); this.renderScene(); });
    change('placement', () => this.fillPlacement());
    change('sprite', () => this.fillTags());
    click('create-scene', () => this.createScene());
    click('delete-scene', () => this.edit('Xóa cảnh', data => { data.scenes = data.scenes.filter(s => s.id !== this.scene?.id); }));
    click('refresh-map', async () => {
      await this.config.prepare(); await this.refresh();
      const stamp = this.scene && this.catalog?.maps[this.scene.mapId];
      if (!stamp) throw Error('Bản đồ không tồn tại.');
      await this.edit('Xác nhận bản đồ trong cảnh', () => { this.scene!.mapSha256 = stamp; });
    });
    click('open-map', async () => { const id = this.scene?.mapId ?? (this.value('map') || undefined); this.dialog.close(); await this.config.openMap(id); });
    click('save-placement', () => this.place());
    click('save-link', () => this.saveLink());
    click('remove-placement', () => this.edit('Gỡ sprite khỏi cảnh', () => {
      if (this.scene && this.placement) this.scene.placements = this.scene.placements.filter(p => p.id !== this.placement?.id);
    }));
    click('lower', () => this.reorder(-1)); click('raise', () => this.reorder(1));
    click('open-sprite', () => this.openAsset(this.value('sprite')));
    click('render', () => this.readScene());
    click('play', () => this.animation ? this.stop() : this.start());
    for (const name of ['zoom', 'grid', 'pivot', 'background', 'night', 'rain', 'camera']) change(name, () => this.paint());
    this.el('camera').oninput = () => this.paint();
    this.el<HTMLCanvasElement>('canvas').onclick = (event) => {
      const r = this.el('canvas').getBoundingClientRect();
      this.field('x', Math.floor((event.clientX - r.left) / Number(this.value('zoom'))));
      this.field('y', Math.floor((event.clientY - r.top) / Number(this.value('zoom'))));
    };
    click('export', () => this.export('package').catch(error => { this.message('Chưa xuất được gói'); throw error; }));
    click('export-unity', () => this.export('unity-package').catch(error => { this.message('Chưa xuất được gói'); throw error; }));
  }

  private showTab(tab: Tab): void {
    this.tab = tab;
    if (tab !== 'scene') this.stop();
    if (tab !== 'sound') this.soundPanel.stop();
    for (const name of ['library', 'style', 'scene', 'sound', 'native-scene'] as const) {
      this.el(`panel-${name}`).hidden = name !== tab;
      this.el(`tab-${name}`).classList.toggle('active', name === tab);
      this.el(`tab-${name}`).setAttribute('aria-pressed', String(name === tab));
    }
    this.render();
  }

  private render(): void {
    this.select('collection', this.data.collections.map(c => [c.id, c.name]), 'Tất cả asset');
    this.renderLibrary();
    if (this.tab === 'style') this.renderStyle();
    if (this.tab === 'scene') this.renderScene();
    if (this.tab === 'sound') this.soundPanel.render();
    if (this.tab === 'native-scene') this.nativePanel.render();
  }

  private renderLibrary(): void {
    for (const name of ['export', 'export-unity']) this.el<HTMLButtonElement>(name).disabled = !this.collection;
    this.el<HTMLInputElement>('members-only').disabled = !this.collection;
    this.el<HTMLInputElement>('include-scene').disabled = !this.data.scenes.length;
    const entries = this.data.profiles.map(p => [p.id, p.name] as [string, string]);
    this.select('kind-filter', productionKinds.map(k => [k, labels[k]]), 'Tất cả loại');
    const groups = new Map<string, string>();
    for (const asset of this.doc.assets) {
      const id = getAssetLibraryInfo(this.doc, asset.id).groupId;
      if (!groups.has(id)) groups.set(id, asset.name);
    }
    this.select('group-filter', [...groups.entries()], 'Tất cả nhóm');
    this.select('collection-profile', entries, 'Không chọn', this.collection?.profileId ?? '');
    this.field('collection-export-id', this.collection?.exportId ?? '');
    this.el<HTMLInputElement>('collection-export-id').disabled = !this.collection;
    for (const name of ['save-collection', 'remove-collection', 'membership']) this.el<HTMLButtonElement>(name).disabled = !this.collection;
    this.renderList();
    const a = this.asset, row = this.data.assets.find(entry => entry.assetId === a?.id);
    this.el('asset-name').textContent = a?.name ?? 'Chọn asset';
    for (const name of ['save-asset', 'approve', 'inspect', 'open-asset', 'version']) this.el<HTMLButtonElement>(name).disabled = !a;
    this.el<HTMLFieldSetElement>('export-fields').disabled = !a;
    this.field('asset-export-id', a ? this.groupRows(this.groupOf(a.id)).find(entry => entry.exportId !== undefined)?.exportId ?? '' : '');
    this.field('ppu', row?.ppu ?? '');
    this.field('source', row?.origin?.source ?? '');
    this.field('author', row?.origin?.author ?? '');
    this.field('license', row?.origin?.license ?? 'unknown');
    this.field('note', row?.origin?.note ?? '');
    const { uses, usedBy } = a ? assetDependencies(this.doc, a.id, this.collection?.id) : { uses: [], usedBy: [] };
    this.renderDependencies('dep-uses', uses);
    this.renderDependencies('dep-used-by', usedBy);
    if (!a) { this.interfaceDraw++; this.el('interface').hidden = true; this.el('asset-info').textContent = ''; this.el('asset-refs').textContent = ''; return; }
    const lib = getAssetLibraryInfo(this.doc, a.id), state = this.catalog?.assets[a.id]?.status ?? 'draft';
    const prof = productionProfile(this.doc, a.id, this.collection?.id);
    this.el('asset-info').textContent = `v${lib.version} · ${a.w}×${a.h} · ${a.frames.length} frame · ${statuses[state]}${prof ? ` · ${prof.name}` : ''}`;
    this.el('asset-refs').textContent = [a.tags.length ? `Tags: ${a.tags.map(t => t.name).join(', ')}` : '',
      a.metadata.pivot && `Pivot ${a.metadata.pivot.x},${a.metadata.pivot.y}`, a.metadata.hitbox && 'Có hitbox'].filter(Boolean).join(' · ');
    this.el('states').hidden=!a.tags.length;
    this.select('state',a.tags.map(t=>[t.id,t.name]),'Chọn tag',a.tags.find(t=>t.id===this.value('state'))?.id ?? a.tags[0]?.id ?? '');
    this.fillState();
    this.select('kind', productionKinds.map(k => [k, labels[k]]), 'Chọn loại', productionKind(this.doc, a.id));
    this.fillInterface();
    this.select('asset-profile', entries, 'Kế thừa collection', row?.profileId ?? '');
    this.el('membership').textContent = this.collection?.assets.includes(a.id) ? 'Gỡ khỏi collection' : 'Thêm vào collection';
  }

  private renderDependencies(name: string, deps: AssetDependency[]): void {
    const lines = deps.map(dep => `${dependencyLabels[dep.kind]} · ${dep.name}`);
    this.el(name).replaceChildren(...(lines.length ? lines : ['Không có']).map(line => {
      const item = document.createElement('li');
      item.textContent = line;
      return item;
    }));
  }

  private renderList(): void {
    const list = this.el('asset-list'), query = this.value('search').trim().toLocaleLowerCase();
    const group = this.value('group-filter'), kind = this.value('kind-filter'), collection = this.collection;
    const members = collection && this.checked('members-only') ? new Set(collection.assets) : null;
    const families = new Map<string, PixelAsset[]>();
    for (const a of this.doc.assets) {
      if ((members && !members.has(a.id)) || (kind && productionKind(this.doc, a.id) !== kind) || (query && !a.name.toLocaleLowerCase().includes(query))) continue;
      const id = getAssetLibraryInfo(this.doc, a.id).groupId;
      if (group && group !== id) continue;
      if (!families.has(id)) families.set(id, []);
      families.get(id)!.push(a);
    }
    const found = [...families.values()].flat(), sections = new Map<string, HTMLElement>();
    const pages = Math.max(1, Math.ceil(found.length / perPage));
    this.page = Math.min(Math.max(0, this.page), pages - 1);
    this.el('page').textContent = `${this.page + 1}/${pages} · ${found.length} asset`;
    this.el<HTMLButtonElement>('prev').disabled = this.page === 0;
    this.el<HTMLButtonElement>('next').disabled = this.page + 1 >= pages;
    list.replaceChildren();
    for (const asset of found.slice(this.page * perPage, (this.page + 1) * perPage)) {
      const item = document.createElement('button'), title = document.createElement('span'), state = document.createElement('small'), img = document.createElement('img');
      item.className = 'prod-asset'; item.type = 'button'; item.dataset.assetId = asset.id;
      item.setAttribute('aria-pressed', String(asset.id === this.assetId));
      const lib = getAssetLibraryInfo(this.doc, asset.id);
      item.title = asset.name;
      title.textContent = `${asset.name} · v${lib.version}`;
      const entry = this.catalog?.assets[asset.id];
      state.textContent = `${labels[productionKind(this.doc, asset.id)]} · ${statuses[entry?.status ?? 'draft']}${entry?.used ? ' · Trong cảnh' : ''}`;
      img.alt = ''; img.width = 40; img.height = 40; img.loading = 'lazy'; img.decoding = 'async';
      if (entry) img.src = '/api/pixel/' + this.path('thumbnail', { assetId: asset.id, sha256: entry.stamp.sha256 });
      title.append(state);
      item.append(img, title); item.onclick = () => { if (!this.busy) { this.assetId = asset.id; this.renderLibrary(); this.el<HTMLButtonElement>('open-asset').focus(); } };
      if (families.get(lib.groupId)!.length === 1) { list.append(item); continue; }
      if (!sections.has(lib.groupId)) {
        const family = document.createElement('div'), heading = document.createElement('p');
        family.className = 'prod-family'; heading.className = 'hint';
        heading.textContent = `${families.get(lib.groupId)![0].name} · ${families.get(lib.groupId)!.length} phiên bản`;
        family.append(heading); sections.set(lib.groupId, family); list.append(family);
      }
      sections.get(lib.groupId)!.append(item);
    }
    if (!found.length) list.textContent = 'Không có asset phù hợp.';
  }

  private renderStyle(): void {
    this.select('profile', this.data.profiles.map(p => [p.id, p.name]), 'Profile mới');
    this.el('project-colors').textContent = `Palette dự án · ${this.doc.studio?.artDirection?.palette?.length ?? 0} màu`;
    this.fillProfile();
  }

  private fillProfile(): void {
    const profile = this.profile, refs = profile?.direction.references ?? [];
    this.field('profile-name', profile?.name ?? ''); this.field('view', profile?.view ?? '3/4');
    this.field('scale', profile?.pixelScale ?? 1); this.field('light', profile?.direction.light ?? 'upper-left');
    this.field('outline', profile?.direction.outline ?? 'dark'); this.field('palette', profile ? 'existing' : 'project');
    this.el<HTMLInputElement>('lock-palette').checked = profile?.lockPalette ?? false;
    this.el<HTMLSelectElement>('references').replaceChildren(...this.doc.assets.map(a => {
      const status = this.catalog?.assets[a.id]?.status ?? 'draft', selected = refs.some(ref => ref.assetId === a.id);
      const option = new Option(`${a.name} · ${statuses[status]}`, a.id, false, selected);
      option.disabled = status !== 'approved' && !selected;
      return option;
    }));
    this.el<HTMLButtonElement>('remove-profile').disabled = !profile;
  }

  private async saveProfile(): Promise<void> {
    const existing = this.profile, id = existing?.id ?? uid(), mode = this.value('palette');
    const palette = mode === 'project' ? this.doc.studio?.artDirection?.palette : mode === 'asset' ? this.asset?.palette : existing?.direction.palette;
    if (mode !== 'existing' && !palette?.length) throw Error('Nguồn đã chọn chưa có palette.');
    const references = [...this.el<HTMLSelectElement>('references').selectedOptions].map(option => {
      const a = this.doc.assets.find(asset => asset.id === option.value)!;
      if (this.catalog?.assets[a.id]?.status !== 'approved') throw Error('Reference đã đổi hoặc chưa được duyệt.');
      return existing?.direction.references?.find(r => r.assetId === a.id) ?? { assetId: a.id, frameId: a.frames[0].id };
    });
    await this.edit('Lưu Style Profile', data => {
      // Spread the stored profile first so fields this form does not edit (nightPalette) survive a save.
      const profile = { ...existing, id, name: this.value('profile-name'), view: this.value('view'), pixelScale: Number(this.value('scale')), lockPalette: this.checked('lock-palette'),
        direction: { ...existing?.direction, ...(palette && { palette: palette.slice() }), light: this.value('light'), outline: this.value('outline'), references } };
      data.profiles = [...data.profiles.filter(p => p.id !== id), profile];
    });
    this.field('profile', id); this.fillProfile();
  }

  private renderScene(): void {
    this.select('scene-id', this.data.scenes.map(s => [s.id, s.name]), 'Chọn cảnh');
    this.select('map', Object.values(this.doc.studio?.mapIndex ?? {}).map(m => [m.id, m.name]), 'Chọn map');
    const scene = this.scene, stale = scene && scene.mapSha256 !== this.catalog?.maps[scene.mapId];
    this.select('placement', scene?.placements.map((p, index) => {
      const a = this.doc.assets.find(a => a.id === p.assetId);
      const state = this.catalog?.assets[p.assetId];
      return [p.id, `${index + 1}. ${a?.name} · v${p.stamp.version}${state?.status !== 'approved' || !sameStamp(state.stamp, p.stamp) ? ' · Cần chọn lại' : ''}`];
    }) ?? [], 'Bố trí mới');
    this.el('scene-info').textContent = scene
      ? `${scene.name} · ${scene.placements.length}/${productionLimits.scenePlacements} sprite · Map tối đa ${productionLimits.sceneSide}×${productionLimits.sceneSide} · 3 triệu pixel preview` : 'Tạo cảnh từ một bản đồ đã lưu.';
    const list = this.el('scene-issues');
    const issues = scene && this.catalog ? sceneSourceIssues(scene, this.catalog) : [];
    list.hidden = !issues.length; list.replaceChildren();
    for (const issue of issues) {
      const item = document.createElement('li');
      if (issue.kind === 'map') {
        item.textContent = `Bản đồ hoặc atlas đã đổi (${issue.expected.slice(0, 8)} → ${issue.current?.slice(0, 8) ?? 'thiếu'}). Mở Tilemap để kiểm tra rồi xác nhận bản đồ hiện tại.`;
      } else if (/^(backdrop|accessory):/.test(issue.placementId)) {
        // Parts of a scene that have no row in the placement list: backdrop layers and things an actor holds.
        const [kind, at, owner] = issue.placementId.split(':'), index = Number(at), name = this.doc.assets.find(a => a.id === issue.assetId)?.name ?? issue.assetId;
        const part = () => kind === 'backdrop' ? this.scene?.backdrop?.[index] : this.scene?.placements.find(p => p.id === owner)?.accessories?.[index];
        const label = kind === 'backdrop' ? 'Lớp nền' : 'Phụ kiện';
        const layer = part(), asset = this.doc.assets.find(a => a.id === issue.assetId);
        if (layer?.tagId && !asset?.tags.some(t => t.id === layer.tagId)) {
          item.textContent = `${label} ${name} dùng thẻ animation đã bị xóa. Khôi phục thẻ trong Thư viện trước khi cập nhật.`;
        } else if (issue.status === 'approved' && issue.current) {
          const current = issue.current;
          item.textContent = `${label} ${name} đã được duyệt lại (v${issue.expected.version} → v${current.version}). `;
          const rebind = document.createElement('button');
          rebind.type = 'button'; rebind.textContent = 'Dùng bản đã duyệt';
          rebind.onclick = () => void this.run(() => this.edit(`Cập nhật ${label.toLowerCase()}`, () => {
            const layer = part();
            if (layer?.assetId === issue.assetId) layer.stamp = current;
          }));
          item.append(rebind);
        } else item.textContent = `${label} ${name} chưa được duyệt hoặc không còn. Duyệt nội dung trong Thư viện trước khi xuất.`;
      } else {
        const name = this.doc.assets.find(a => a.id === issue.assetId)?.name ?? issue.assetId;
        const group = getAssetLibraryInfo(this.doc, issue.assetId).groupId;
        const candidates = this.doc.assets.filter(a => this.catalog?.assets[a.id]?.status === 'approved' && getAssetLibraryInfo(this.doc, a.id).groupId === group);
        const candidateNames = candidates.map(a => `${a.name} v${this.catalog!.assets[a.id].stamp.version} · ${this.catalog!.assets[a.id].stamp.sha256.slice(0, 8)}`);
        item.textContent = `${name} v${issue.expected.version} đã đổi hoặc chưa được duyệt (${issue.expected.sha256.slice(0, 8)} → ${issue.current?.sha256.slice(0, 8) ?? 'thiếu'}). ${candidateNames.length ? `Bản có thể mở để đối chiếu trong Thư viện: ${candidateNames.join(', ')}. Chọn lại asset và lưu bố trí.` : 'Kiểm tra và duyệt nội dung trong Thư viện, rồi chọn lại asset và lưu bố trí.'}`;
      }
      list.append(item);
    }
    for (const name of ['delete-scene', 'refresh-map', 'save-placement']) this.el<HTMLButtonElement>(name).disabled = !scene;
    this.el<HTMLButtonElement>('render').disabled = !scene || !!stale;
    this.fillPlacement();
  }

  private fillState(): void {
    const s=this.asset?.metadata.states?.find(s=>s.tagId===this.value('state'));
    const rect=(b?:PropRect)=>b?[b.x,b.y,b.w,b.h].join(' '):'';
    this.field('trigger',s?.trigger ?? '');
    this.select('target',this.asset?.tags.map(t=>[t.id,t.name])??[],'Chọn tag',s?.next??'');
    this.field('area',rect(s?.interaction));
    this.field('box',s?.collision===null?'-':rect(s?.collision));
    this.el('result').textContent='';
    this.el('state-picture').hidden=true;
  }

  private async saveState(): Promise<void> {
    const asset=this.asset,tagId=this.value('state');
    if(!asset || !tagId) throw Error('Chọn tag.');
    const rect=(text:string)=>{
      const parts=text.trim().split(/[ ,]+/).map(Number);
      if(parts.length!==4) throw Error('Nhập x y rộng cao.');
      const [x,y,w,h]=parts;
      return {x,y,w,h};
    };
    const box=this.value('box').trim(),area=this.value('area').trim();
    const state:PropState={tagId};
    if(area)state.interaction=rect(area);
    if(box)state.collision=box==='-'?null:rect(box);
    const trigger=this.value('trigger');
    if(trigger==='press'||trigger==='end'){state.trigger=trigger;state.next=this.value('target');}
    const states=[...(asset.metadata.states??[]).filter(t=>t.tagId!==tagId),state];
    validateMetadata({asset:{states}});
    await this.edit('Lưu trạng thái',()=>{asset.metadata.states=states;});
  }

  private picture(name: string, img: Img, width = img.w): void {
    const canvas = this.el<HTMLCanvasElement>(name), ctx = canvas.getContext('2d')!;
    canvas.width = img.w; canvas.height = img.h; canvas.style.width = `${width}px`;
    const data = ctx.createImageData(img.w, img.h), view = new DataView(data.data.buffer);
    img.data.forEach((ink, i) => view.setUint32(i * 4, ink));
    ctx.putImageData(data, 0, 0);
    canvas.hidden = false;
  }

  private fillInterface(): void {
    const asset = this.asset!, kind = productionKind(this.doc, asset.id), { slice, font } = asset.metadata;
    this.el('interface').hidden = kind !== 'ui' && kind !== 'item';
    this.el('slice-part').hidden = kind !== 'ui' || !!font;
    this.el('font-part').hidden = kind !== 'ui' || !!slice;
    this.el('icon-part').hidden = kind !== 'item';
    for (const side of ['left', 'right', 'top', 'bottom'] as const) this.field(`slice-${side}`, slice?.[side] ?? '');
    const chars = new Map(font?.glyphs.map(g => [g.frameId, g.char]));
    this.select('glyph', asset.frames.map((f, i) => [f.id, `${i + 1}${chars.has(f.id) ? ` · ${chars.get(f.id) === ' ' ? 'dấu cách' : chars.get(f.id)}` : ''}`]), 'Chọn khung');
    if (!this.value('glyph')) this.field('glyph', asset.frames[0].id);
    this.field('line-height', font?.lineHeight ?? asset.h); this.field('baseline', font?.baseline ?? asset.h - 1);
    this.fillGlyph();
    this.select('icon', this.doc.assets.filter(a => productionKind(this.doc, a.id) === 'ui').map(a => [a.id, `${a.name} · v${getAssetLibraryInfo(this.doc, a.id).version}`]),
      'Chưa có icon', this.data.assets.find(row => row.assetId === asset.id)?.iconId ?? '');
    // Never another asset's picture while this one loads.
    if (this.el('interface-picture').dataset.assetId !== asset.id) { this.el('interface-picture').hidden = true; this.el('interface-note').textContent = ''; }
    void this.drawInterface();
  }

  private fillGlyph(): void {
    const glyph = this.asset?.metadata.font?.glyphs.find(g => g.frameId === this.value('glyph'));
    this.field('glyph-char', glyph?.char ?? ''); this.field('glyph-advance', glyph?.advance ?? this.asset?.w ?? '');
  }

  /** The borders typed so far; undefined when all four are empty or 0. */
  private typedSlice(asset: PixelAsset): SliceBorders | undefined {
    const side = (name: string) => { const input = this.el<HTMLInputElement>(`slice-${name}`); if (!input.validity.valid) throw Error('Lề là số nguyên không âm.'); return input.value ? input.valueAsNumber : 0; };
    const slice = { left: side('left'), right: side('right'), top: side('top'), bottom: side('bottom') };
    if (!(slice.left || slice.right || slice.top || slice.bottom)) return undefined;
    if (slice.left + slice.right >= asset.w || slice.top + slice.bottom >= asset.h) throw Error('Lề 9 mảnh cần chừa ít nhất 1 px ở giữa khung.');
    return slice;
  }

  private async frameImage(asset: PixelAsset, frameId: string): Promise<Img> {
    const key = `${asset.id}:${this.catalog?.assets[asset.id]?.stamp.sha256 ?? ''}:${this.doc.revision}`;
    if (asset.id === this.assetId && this.glyphs.key !== key) this.glyphs = { key, pixels: new Map() };
    const cache = this.glyphs.pixels, id = `${asset.id}:${frameId}`;
    if (!cache.has(id)) cache.set(id, new Img(asset.w, asset.h, await this.session.readFrame(frameId, asset)));
    return cache.get(id)!;
  }

  /** Shows what the fields say now, saved or not. A newer call makes an older one stop. */
  private async drawInterface(): Promise<void> {
    const draw = ++this.interfaceDraw, asset = this.asset, details = this.el<HTMLDetailsElement>('interface');
    if (!asset || details.hidden || !details.open) return;
    const current = () => draw === this.interfaceDraw && this.dialog.open && this.asset === asset;
    const note = (value: string) => { this.el('interface-note').textContent = value; };
    const size = (name: string, low: number, high: number) => Math.min(high, Math.max(low, Math.trunc(this.el<HTMLInputElement>(name).valueAsNumber) || low));
    const paste = (out: Img, img: Img, left: number, top: number) => {
      for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
        const ink = img.data[y * img.w + x];
        if ((ink & 255) && left + x >= 0 && left + x < out.w && top + y >= 0 && top + y < out.h) out.data[(top + y) * out.w + left + x] = ink;
      }
    };
    try {
      let out: Img, message = '';
      if (productionKind(this.doc, asset.id) === 'item') {
        const icon = this.doc.assets.find(a => a.id === this.value('icon'));
        const images = [await this.frameImage(asset, asset.frames[0].id), ...(icon ? [await this.frameImage(icon, icon.frames[0].id)] : [])];
        out = new Img(images.reduce((sum, img) => sum + img.w + 4, -4), Math.max(...images.map(img => img.h)));
        let x = 0;
        for (const img of images) { paste(out, img, x, out.h - img.h); x += img.w + 4; }
        message = icon ? 'Trái: hình ngoài cảnh. Phải: icon trong túi đồ.' : 'Vật phẩm chưa có icon.';
      } else if (asset.metadata.font) {
        const layout = layoutText(asset.metadata.font, this.value('font-text'), size('font-w', 8, 640));
        // The canvas cell may reach past the last advance, so leave it room.
        out = new Img(Math.max(1, layout.width) + asset.w, layout.height + asset.h);
        for (const g of layout.glyphs) { const img = await this.frameImage(asset, g.frameId); if (!current()) return; paste(out, img, g.x, g.y); }
        message = layout.missing.length ? `Phông chưa có: ${layout.missing.join(' ')}` : `${layout.lines} dòng, rộng ${layout.width} px`;
      } else {
        const img = await this.frameImage(asset, asset.frames[0].id), slice = this.typedSlice(asset);
        if (!slice) { out = img; message = 'Hình này không co giãn.'; }
        else {
          const least = [slice.left + slice.right, slice.top + slice.bottom] as const;
          const w = Math.max(least[0], size('slice-w', 1, 640)), h = Math.max(least[1], size('slice-h', 1, 360));
          const sizes = [least, [Math.max(least[0], asset.w), least[1]], [least[0], Math.max(least[1], asset.h)], [w, h]] as const;
          out = new Img(Math.max(w, sizes.slice(0, 3).reduce((sum, [sw]) => sum + sw + 4, -4)), Math.max(...sizes.slice(0, 3).map(([, sh]) => sh)) + 4 + h);
          let x = 0;
          for (const [sw, sh] of sizes.slice(0, 3)) { if (sw && sh) paste(out, nineSlice(img, slice, sw, sh), x, 0); x += sw + 4; }
          paste(out, nineSlice(img, slice, w, h), 0, out.h - h);
          message = `Nhỏ nhất ${least[0]}×${least[1]} px, hàng dưới ${w}×${h} px`;
        }
      }
      if (!current()) return;
      this.picture('interface-picture', out, out.w * 2); this.el('interface-picture').dataset.assetId = asset.id; note(message);
    } catch (error) {
      if (!current()) return;
      this.el('interface-picture').hidden = true; this.el('interface-picture').dataset.assetId = asset.id; note((error as Error).message);
    }
  }

  private async saveSlice(): Promise<void> {
    const asset = this.asset; if (!asset) return;
    const slice = this.typedSlice(asset);
    await this.edit('Lưu lề 9 mảnh', () => { if (slice) asset.metadata.slice = { ...asset.metadata.slice, ...slice }; else delete asset.metadata.slice; });
  }

  private async saveFont(): Promise<void> {
    const asset = this.asset, frameId = this.value('glyph'); if (!asset || !frameId) throw Error('Chọn khung của chữ.');
    const raw = this.value('glyph-char').normalize('NFC'), char = raw.trim() || raw.slice(0, 1), old = asset.metadata.font;
    const glyphs = [...old?.glyphs ?? []], at = glyphs.findIndex(g => g.frameId === frameId), twin = glyphs.find(g => g.char === char && g.frameId !== frameId);
    if (twin) throw Error(`Chữ “${char}” đã có ở khung ${asset.frames.findIndex(f => f.id === twin.frameId) + 1}.`);
    // The letter keeps its place and its field order, so saving without a change keeps the approved content.
    glyphs.splice(at < 0 ? glyphs.length : at, at < 0 ? 0 : 1, ...(char ? [{ ...glyphs[at], frameId, char, advance: this.el<HTMLInputElement>('glyph-advance').valueAsNumber }] : []));
    const font = { ...old, lineHeight: this.el<HTMLInputElement>('line-height').valueAsNumber, baseline: this.el<HTMLInputElement>('baseline').valueAsNumber, glyphs };
    if (glyphs.length) validateMetadata({ asset: { font } });
    if (glyphs.length && font.baseline >= asset.h) throw Error(`Hàng chân chữ phải nhỏ hơn ${asset.h}.`);
    await this.edit('Lưu phông chữ', () => { if (glyphs.length) asset.metadata.font = font; else delete asset.metadata.font; });
  }

  private async saveIcon(): Promise<void> {
    const iconId = this.value('icon');
    await this.edit('Lưu icon vật phẩm', data => { const row = this.row(data); if (iconId) row.iconId = iconId; else delete row.iconId; });
  }

  private fillPlacement(): void {
    const row = this.placement;
    this.select('sprite', this.doc.assets.filter(a => this.catalog?.assets[a.id]?.status === 'approved' || row?.assetId === a.id)
      .map(a => [a.id, `${a.name} · v${getAssetLibraryInfo(this.doc, a.id).version}`]), 'Chọn asset', row?.assetId ?? this.value('sprite'));
    this.field('x', row?.x ?? 0); this.field('y', row?.y ?? 0);
    this.el<HTMLInputElement>('front').checked=!!row?.front;
    this.fillTags(row?.tagId ?? '');
    for (const name of ['lower', 'raise', 'remove-placement']) this.el<HTMLButtonElement>(name).disabled = !row;
    // A door is a prop and leads to a prop of another scene.
    const door = (p: ScenePlacement) => !p.role && isDoorKind(productionKind(this.doc, p.assetId));
    const names = new Map(this.doc.assets.map(a => [a.id, a.name])), link = row?.link;
    this.select('link', this.data.scenes.flatMap(s => s.placements.flatMap((p, i) => s === this.scene || !door(p) ? [] : [[JSON.stringify([s.id, p.id]), `${s.name} · ${i + 1}. ${names.get(p.assetId)}`]])),
      'Không dẫn đi đâu', link ? JSON.stringify([link.sceneId, link.placementId]) : '');
    this.select('link-item', this.data.assets.filter(a => a.kind === 'item').map(a => [a.assetId, names.get(a.assetId)!]), 'Không cần chìa', link?.itemId ?? '');
    const closed = !row || !door(row);
    for (const name of ['link', 'link-item']) this.el<HTMLSelectElement>(name).disabled = closed;
    this.el<HTMLButtonElement>('save-link').disabled = closed;
  }

  /** Apart from the placement form: a door can be joined while its picture is still a draft. */
  private async saveLink(): Promise<void> {
    const id = this.placement?.id, target = this.value('link'), itemId = this.value('link-item');
    if (!id) throw Error('Chọn một bố trí đã lưu.');
    if (!target && itemId) throw Error('Chọn nơi cửa dẫn tới trước khi chọn chìa.');
    const [sceneId, placementId] = target ? JSON.parse(target) as [string, string] : [];
    await this.edit('Lưu nối cửa', () => {
      const row = this.placement!;
      if (sceneId && placementId) row.link = { sceneId, placementId, ...(itemId && { itemId }) }; else delete row.link;
    });
    this.field('placement', id); this.fillPlacement();
  }

  private fillTags(initial = ''): void {
    const asset = this.doc.assets.find(a => a.id === this.value('sprite'));
    this.select('tag', asset?.tags.map(t => [t.id, t.name]) ?? [], 'Frame đầu', initial);
  }

  private async createScene(): Promise<void> {
    await this.config.prepare(); await this.refresh();
    const mapId = this.value('map'), mapSha256 = this.catalog?.maps[mapId], id = uid();
    if (!mapSha256) throw Error('Chọn một map đã lưu.');
    await this.edit('Tạo cảnh game', data => data.scenes.push({ id, name: this.value('scene-name'), mapId, mapSha256, placements: [] }));
    this.field('scene-id', id); this.field('scene-name', ''); this.renderScene();
  }

  private async place(): Promise<void> {
    if (!this.scene) throw Error('Chọn cảnh trước.');
    await this.config.prepare(); await this.refresh();
    const assetId = this.value('sprite'), selected = this.catalog?.assets[assetId], old = this.placement;
    if (selected?.status !== 'approved') throw Error('Chỉ bố trí asset có nội dung đã duyệt.');
    const { front: _front, ...kept } = old ?? {};   // role, range, accessories and link are not in this form and survive a save
    const placement: ScenePlacement = { ...kept, ...(this.el<HTMLInputElement>('front').checked?{front:true}:{}), id: old?.id ?? uid(), assetId, tagId: this.value('tag') || null, stamp: selected.stamp,
      x: this.el<HTMLInputElement>('x').valueAsNumber, y: this.el<HTMLInputElement>('y').valueAsNumber };
    await this.edit('Lưu bố trí cảnh', () => {
      const scene = this.scene!;
      if (old) scene.placements = scene.placements.map(p => p.id === old.id ? placement : p);
      else scene.placements.push(placement);
    });
    this.field('placement', placement.id); this.fillPlacement();
  }

  private async reorder(offset: number): Promise<void> {
    const scene = this.scene, row = this.placement;
    if (!scene || !row) return;
    const index = scene.placements.indexOf(row), next = index + offset;
    if (next < 0 || next >= scene.placements.length) return;
    await this.edit('Đổi thứ tự sprite', () => { [scene.placements[index], scene.placements[next]] = [scene.placements[next], scene.placements[index]]; });
  }

  private row(data: Production): ProductionAsset {
    if (!this.asset) throw Error('Chọn asset trước.');
    let entry = data.assets.find(a => a.assetId === this.assetId);
    if (!entry) {
      entry = { assetId: this.assetId, kind: productionKind(this.doc, this.assetId), profileId: null, approved: null };
      data.assets.push(entry);
    }
    return entry;
  }

  private groupOf(assetId: string): string { return getAssetLibraryInfo(this.doc, assetId).groupId; }
  private groupRows(groupId: string): ProductionAsset[] {
    return this.data.assets.filter(row => this.groupOf(row.assetId) === groupId);
  }

  private async confirmExportId(scope: 'assetIds' | 'collectionIds', id: string, oldId?: string, newId?: string): Promise<boolean> {
    if (oldId === newId) return true;
    const doc = this.doc, revision = doc.revision;
    const history: ExportHistory = await api(this.path('exports'));
    if (!this.isCurrent(doc, revision)) return false;
    const claims = Object.hasOwn(history[scope], id) ? history[scope][id] : [];
    const current = oldId ?? claims[0], next = newId ?? claims[0];
    return !current || current === next || !claims.includes(current) ||
      window.confirm(`Liên kết Unity tới mã cũ “${current}” sẽ bị đứt. Đổi mã xuất?`);
  }

  private async saveAsset(): Promise<void> {
    if (!this.asset) return;
    const id = this.asset.id, groupId = this.groupOf(id);
    const oldId = this.groupRows(groupId).find(row => row.exportId !== undefined)?.exportId;
    const typed = this.value('asset-export-id').trim(), exportId = typed ? readExportId(typed) : undefined;
    const input = this.el<HTMLInputElement>('ppu'), ppu = input.value ? input.valueAsNumber : undefined;
    if (!input.validity.valid) throw Error('PPU phải là số nguyên từ 1 đến 512.');
    const source = this.value('source').trim(), author = this.value('author').trim();
    const rawNote = this.value('note'), note = rawNote.trim() ? rawNote : '';
    const license = this.value('license') as ProductionLicense;
    const doc = this.doc, revision = doc.revision;
    if (!await this.confirmExportId('assetIds', groupId, oldId, exportId) || !this.isCurrent(doc, revision)) return;
    await this.edit('Lưu thông tin asset', data => {
      const row = this.row(data);
      row.kind = this.value('kind') as ProductionKind; row.profileId = this.value('asset-profile') || null;
      if (ppu === undefined) delete row.ppu;
      else row.ppu = ppu;
      if (source || author || note || license !== 'unknown') row.origin = { source, author, license, note };
      else delete row.origin;
      if (exportId === oldId) return;
      if (exportId) doc.studio!.production = withExportIds(doc, new Map([[id, exportId]]));
      else for (const member of this.groupRows(groupId)) delete member.exportId;
    });
  }

  private async saveCollection(): Promise<void> {
    const row = this.collection;
    if (!row) return;
    const typed = this.value('collection-export-id').trim(), exportId = typed ? readExportId(typed) : undefined;
    const doc = this.doc, revision = doc.revision;
    if (!await this.confirmExportId('collectionIds', row.id, row.exportId, exportId) || !this.isCurrent(doc, revision)) return;
    await this.edit('Lưu thông tin collection', () => {
      row.profileId = this.value('collection-profile') || null;
      if (exportId) row.exportId = exportId;
      else delete row.exportId;
    });
  }

  private async edit(label: string, update: (data: Production) => unknown): Promise<void> {
    const doc = this.doc;
    this.session.change(label, () => {
      this.doc.studio ??= { version: 1 };
      this.doc.studio.production ??= emptyProduction();
      update(this.doc.studio.production);
    });
    this.resetPreview();
    await this.session.flush();
    if (!this.isCurrent(doc)) return;
    await this.refresh();
    if (!this.isCurrent(doc)) return;
    this.render();
    await this.refreshExports();
    if (!this.isCurrent(doc)) return;
    this.message(label);
  }

  private async undo(redo: boolean): Promise<void> {
    const doc = this.doc;
    await this.session.undo(redo);
    this.resetPreview();
    await this.session.flush();
    if (!this.isCurrent(doc)) return;
    await this.refresh();
    this.render();
    await this.refreshExports();
  }

  private async newVersion(): Promise<void> {
    const asset = this.asset;
    if (!asset) throw Error('Chọn asset nguồn.');
    const copy: PixelAsset = { ...structuredClone(asset), id: uid() };
    await this.edit('Tạo phiên bản asset', () => {
      const library = getAssetLibraryInfo(this.doc, asset.id);
      const next = applyLibraryVersion(this.doc, copy, { versionOf: asset.id, kind: library.kind });
      this.doc.assets = next.assets;
      this.doc.studio = next.studio;
    });
    this.assetId = copy.id;
    this.field('collection', ''); this.field('search', ''); this.page = 0; this.renderLibrary();
  }

  private async openAsset(id: string): Promise<void> {
    if (id) { this.dialog.close(); await this.config.openAsset(id); }
  }

  private async inspect(): Promise<void> {
    if (!this.asset) return;
    await this.config.prepare();
    const result = await api(this.path('inspect', { assetId: this.assetId, ...(this.collection && { collectionId: this.collection.id }) }));
    this.message(result.profileId ? `${result.outside} pixel ngoài palette khóa · ${result.staleReferences.length} reference cần duyệt lại` : 'Asset chưa có Style Profile.');
  }

  private resetPreview(): void {
    this.stop(); this.preview = this.nightPreview = undefined; this.el('canvas').hidden = true;
  }

  resetProject(): void {
    this.catalog = undefined;
    this.nativePanel.reset();
    this.soundPanel.reset();
    this.resetPreview();
    this.el<HTMLDetailsElement>('history').open = false;
    if (this.dialog.open) this.dialog.close();
  }

  private async readScene(): Promise<void> {
    const scene = this.scene;
    if (!scene) throw Error('Chọn một cảnh.');
    this.resetPreview();
    await this.config.prepare();
    const project = this.doc.id, revision = this.doc.revision;
    const preview: ScenePreview = await api(this.path('scene', { sceneId: scene.id }));
    if (!this.dialog.open || this.doc.id !== project || this.doc.revision !== revision) return;
    this.preview = preview; this.nightPreview = undefined; this.alive = 0;
    // Each scene opens at its own start time, without rain.
    this.el<HTMLInputElement>('night').checked = scene.time === 'night'; this.el<HTMLInputElement>('rain').checked = false;
    const camera = this.el<HTMLInputElement>('camera');
    camera.max = String(Math.max(0, preview.width - 320)); camera.value = '0';
    this.message(`Cảnh ${preview.width}×${preview.height} · ${preview.sprites.length} sprite · r${this.doc.revision}`);
    this.paint(); // after the summary, so a night warning stays visible
      }

  private paint(indices?: number[]): void {
    const preview = this.preview;
    if (!preview) return;
    let night = this.checked('night'), source = preview;
    if (night) {
      try { source = this.nightPreview ??= nightScenePreview(preview); }
      catch (error) { this.el<HTMLInputElement>('night').checked = night = false; this.message(error instanceof Error ? error.message : String(error)); }
    }
    const cameraX = Number(this.value('camera'));
    const size = Number(this.value('zoom')), cursor = renderSceneFrame(source, indices ?? sceneFrameIndices(preview, this.alive),
      { cameraX, elapsedMs: this.alive, night, rain: this.checked('rain') });
    const canvas = this.el<HTMLCanvasElement>('canvas');
    if (canvas.width !== cursor.w || canvas.height !== cursor.h) { canvas.width = cursor.w; canvas.height = cursor.h; }
    canvas.style.width = `${cursor.w * size}px`; canvas.style.height = `${cursor.h * size}px`;
    this.el('stage').dataset.background = this.value('background');
    const ctx = canvas.getContext('2d')!, image = ctx.createImageData(cursor.w, cursor.h);
    cursor.data.forEach((ink, i) => {
      image.data[i * 4] = ink >>> 24; image.data[i * 4 + 1] = (ink >>> 16) & 255;
      image.data[i * 4 + 2] = (ink >>> 8) & 255; image.data[i * 4 + 3] = ink & 255;
    });
    ctx.putImageData(image, 0, 0);
    if (this.checked('grid')) {
      ctx.fillStyle = '#9babc575';
      for (let x = 0; x < cursor.w; x += preview.tileSize) ctx.fillRect(x, 0, 1, cursor.h);
      for (let y = 0; y < cursor.h; y += preview.tileSize) ctx.fillRect(0, y, cursor.w, 1);
    }
    if (preview.backdrop?.length && cursor.w > 320) {
      // The 320×208 game camera the backdrop is drawn for.
      ctx.strokeStyle = '#ffce64'; ctx.strokeRect(cameraX + 0.5, 0.5, Math.min(320, cursor.w) - 1, Math.min(208, cursor.h) - 1);
    }
    if (this.checked('pivot')) {
      ctx.fillStyle = '#ffce64';
      for (const sprite of preview.sprites) { ctx.fillRect(sprite.x - 2, sprite.y, 5, 1); ctx.fillRect(sprite.x, sprite.y - 2, 1, 5); }
    }
    canvas.hidden = false;
  }

  private start(): void {
    const preview = this.preview;
    // Water frames and drifting layers move every frame even when no sprite track does.
    const continuous = !!(preview?.terrainFrames || preview?.backdrop?.some(layer => layer.drift));
    if (!preview || (!continuous && !preview.tracks.some(t => t.frames.length > 1))) throw Error('Cảnh chưa có track animation để phát.');
    const start = performance.now();
    let previous = '';
    const tick = (time: number) => {
      this.alive = Math.max(0, time - start);
      const indices = sceneFrameIndices(preview, this.alive), key = indices.join(',');
      if (continuous || previous !== key) { previous = key; this.paint(indices); }
      this.animation = requestAnimationFrame(tick);
    };
    this.animation = requestAnimationFrame(tick); this.play.textContent = 'Dừng phát';
  }

  private stop(): void { cancelAnimationFrame(this.animation); this.animation = 0; this.play.textContent = 'Phát animation'; }

  private async export(operation: 'package' | 'unity-package'): Promise<void> {
    const collection = this.collection;
    if (!collection) throw Error('Chọn một collection.');
    const doc = this.doc, includeScene = !this.el<HTMLInputElement>('include-scene').disabled && this.checked('include-scene');
    const sceneId = includeScene ? this.scene?.id : undefined, draft = this.checked('draft');
    if (includeScene && !sceneId) throw Error('Chọn cảnh ở tab Cảnh game.');
    const fields = { collectionId: collection.id, ...(sceneId && { sceneId }) };
    this.message('Đang chuẩn bị gói xuất…');
    await this.config.prepare();
    if (!this.isCurrent(doc)) return;
    const revision = doc.revision;
    const ids: { assetIds: Record<string, string>; collectionExportId: string } = await api(this.path('export-ids', {
      ...fields, kind: operation === 'unity-package' ? 'unity' : 'production',
    }));
    if (!this.isCurrent(doc, revision)) return;
    const assetIds = new Map(Object.entries(ids.assetIds)), groups = new Set([...assetIds.keys()].map(id => this.groupOf(id)));
    const saved = new Set(this.data.assets.filter(row => row.exportId !== undefined).map(row => row.assetId));
    if (!collection.exportId || doc.assets.some(asset => groups.has(this.groupOf(asset.id)) && !saved.has(asset.id))) {
      await this.edit('Gán mã xuất', () => { doc.studio!.production = withExportIds(doc, assetIds, collection.id, ids.collectionExportId); });
      if (!this.isCurrent(doc)) return;
    }
    this.message('Đang xuất gói…');
    const exportRevision = doc.revision;
    const response = await fetch('/api/pixel/' + this.path(operation, { ...fields, ...(draft && { draft: '1' }) }));
    if (!this.isCurrent(doc, exportRevision)) { await response.body?.cancel(); return; }
    if (!response.ok) throw Error((await response.json()).error ?? 'Không xuất được gói.');
    const blob = await response.blob();
    if (!this.isCurrent(doc, exportRevision)) return;
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    const fallback = operation === 'unity-package' ? `unity-${ids.collectionExportId}` : 'production';
    link.download = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1] ??
      `${fallback}${draft ? '-draft' : ''}.zip`;
    link.href = url; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.message(`Đã xuất ${link.download}`);
    await this.refreshExports();
  }
}
