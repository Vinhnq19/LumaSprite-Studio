import { composite, wireParse } from '../../../src/studio/pixel/model.ts';
import {
  buildStarterAsset,
  buildStarterDocument,
  STARTER_KITS,
  tilesetPreview,
  type StarterKitId,
} from '../../../src/studio/pixel/starter-kits.ts';
import { icon, iconElement } from '../icons.ts';

interface HubProjectSummary {
  id: string;
  name: string;
  revision: number;
  updatedAt: number;
  assetCount: number;
  primaryAsset?: {
    name: string;
    w: number;
    h: number;
    frameCount: number;
    tagCount: number;
    frames: { duration: number; rgba: Uint32Array }[];
  };
}

interface HubPayload {
  capabilities: {
    studioCore: boolean;
    sseLive: boolean;
    agentHttp: boolean;
    mcpStatus: string;
    blender: { ready: boolean; label: string };
  };
  projects: HubProjectSummary[];
}

export interface ProjectHubOptions {
  root: HTMLElement;
  hasOpenProject: () => boolean;
  onOpenProject: (id: string) => Promise<void>;
  onCreateBlank: () => void;
  onImportPng: () => void;
  onCreateFromKit: (kitId: StarterKitId) => Promise<void>;
  onAddKitAsset: (kitId: StarterKitId) => Promise<void>;
  onDropPngFile: (file: File) => Promise<void>;
  onError: (err: unknown) => void;
}

function paintRgbaToCanvas(
  canvas: HTMLCanvasElement,
  rgba: Uint32Array,
  w: number,
  h: number,
): void {
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const bytes = new Uint8ClampedArray(rgba.length * 4);
  for (let i = 0; i < rgba.length; i++) {
    const p = rgba[i];
    bytes[i * 4] = p >>> 24;
    bytes[i * 4 + 1] = (p >>> 16) & 255;
    bytes[i * 4 + 2] = (p >>> 8) & 255;
    bytes[i * 4 + 3] = p & 255;
  }
  ctx.putImageData(new ImageData(bytes, w, h), 0, 0);
}

function attachHoverAnimator(
  card: HTMLElement,
  canvas: HTMLCanvasElement,
  w: number,
  h: number,
  frames: { duration: number; rgba: Uint32Array }[],
  cleanupTimers: Set<() => void>,
): void {
  if (!frames.length) return;
  paintRgbaToCanvas(canvas, frames[0].rgba, w, h);
  if (frames.length <= 1) return;

  let timer: ReturnType<typeof setTimeout> | undefined;
  let index = 0;
  let active = false;

  const stop = () => {
    active = false;
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    index = 0;
    if (canvas.isConnected) paintRgbaToCanvas(canvas, frames[0].rgba, w, h);
  };

  const step = () => {
    if (!active || !canvas.isConnected) return;
    index = (index + 1) % frames.length;
    paintRgbaToCanvas(canvas, frames[index].rgba, w, h);
    timer = setTimeout(step, Math.max(120, frames[index].duration));
  };

  const start = () => {
    if (active) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    active = true;
    timer = setTimeout(step, Math.max(120, frames[0].duration));
  };

  card.addEventListener('pointerenter', start);
  card.addEventListener('pointerleave', stop);
  card.addEventListener('focusin', start);
  card.addEventListener('focusout', event => {
    if (!card.contains(event.relatedTarget as Node | null)) stop();
  });
  cleanupTimers.add(stop);
}

function formatUpdatedAt(timestamp: number): string {
  if (!timestamp) return 'Mới cập nhật';
  try {
    return new Date(timestamp).toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Mới cập nhật';
  }
}

export class ProjectHub {
  private readonly options: ProjectHubOptions;
  private payload?: HubPayload;
  private filterQuery = '';
  private kitFramesCache = new Map<StarterKitId, { w: number; h: number; frames: { duration: number; rgba: Uint32Array }[] }>();
  private stopFns = new Set<() => void>();
  private projectsGrid!: HTMLElement;
  private baseKitsGrid!: HTMLElement;
  private statusSse!: HTMLElement;
  private statusMcp!: HTMLElement;
  private statusBlender!: HTMLElement;
  private searchInput!: HTMLInputElement;

  constructor(options: ProjectHubOptions) {
    this.options = options;
    this.buildShell();
    this.renderKits();
  }

  private buildShell(): void {
    const root = this.options.root;
    root.innerHTML = `
      <div class="hub-container">
        <div class="hub-banner">
          <div class="hub-banner-lead">
            <div class="hub-emblem" aria-hidden="true">${icon('emblem', 40)}</div>
            <div class="hub-banner-copy">
              <h1>Xưởng Chế Tác Pixel LumaSprite</h1>
              <p>Mở một mẫu Mistfen để xem cách làm, tạo dự án trống, hoặc tiếp tục dự án đang dang dở.</p>
            </div>
          </div>
          <div class="hub-banner-actions">
            <button id="hub-new-project" class="primary" type="button">${icon('plus')}<span>Dự án trống</span></button>
            <button id="hub-import-png-btn" type="button">${icon('editor')}<span>Nhập PNG / Sprite Sheet</span></button>
          </div>
        </div>
        <div class="hub-readiness" aria-label="Trạng thái kết nối hệ thống">
          <div id="hub-status-sse" class="hub-pill is-ready">${icon('check', 14)}<span>Studio Core · SSE Live</span></div>
          <div id="hub-status-mcp" class="hub-pill is-ready">${icon('plug', 14)}<span>Agent HTTP · MCP Bridge</span></div>
          <div id="hub-status-blender" class="hub-pill">${icon('cube', 14)}<span>Đang kiểm tra Sculta 3D…</span></div>
        </div>
        <section class="hub-section" aria-labelledby="hub-kits-title">
          <div class="hub-section-head">
            <div>
              <h2 id="hub-kits-title">Kệ Mẫu</h2>
              <p class="hub-section-sub">Rê chuột hoặc focus vào thẻ để xem trước. Đây là hình của dự án LumaSprite, để xem và thử. Chưa cho phép dùng lại trong game khác.</p>
            </div>
          </div>
          <div id="hub-base-kits" class="hub-kits-grid"></div>
        </section>
        <section class="hub-section" aria-labelledby="hub-projects-title">
          <div class="hub-section-head">
            <div>
              <h2 id="hub-projects-title">Dự Án Của Bạn</h2>
              <p class="hub-section-sub">Lưu tự động không mất pixel tại thư mục dự án cục bộ.</p>
            </div>
            <div class="hub-search-wrap">
              <span class="hub-search-icon" aria-hidden="true">${icon('search', 14)}</span>
              <input id="hub-search" type="search" placeholder="Tìm dự án…" aria-label="Tìm dự án">
            </div>
          </div>
          <div id="hub-projects-grid" class="hub-projects-grid"></div>
        </section>
      </div>
    `;

    this.baseKitsGrid = root.querySelector('#hub-base-kits')!;
    this.projectsGrid = root.querySelector('#hub-projects-grid')!;
    this.statusSse = root.querySelector('#hub-status-sse')!;
    this.statusMcp = root.querySelector('#hub-status-mcp')!;
    this.statusBlender = root.querySelector('#hub-status-blender')!;
    this.searchInput = root.querySelector('#hub-search')!;

    root.querySelector<HTMLButtonElement>('#hub-new-project')!.onclick = () => this.options.onCreateBlank();
    root.querySelector<HTMLButtonElement>('#hub-import-png-btn')!.onclick = () => this.options.onImportPng();
    this.searchInput.addEventListener('input', () => {
      this.filterQuery = this.searchInput.value.trim().toLocaleLowerCase();
      this.renderProjects();
    });

    root.addEventListener('dragover', event => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    });
    root.addEventListener('drop', event => {
      event.preventDefault();
      const file = event.dataTransfer?.files[0];
      if (file) void this.options.onDropPngFile(file).catch(this.options.onError);
    });
  }

  private getKitPreview(kitId: StarterKitId): { w: number; h: number; frames: { duration: number; rgba: Uint32Array }[] } {
    let cached = this.kitFramesCache.get(kitId);
    if (!cached) {
      const asset = buildStarterAsset(kitId);
      const tileset = STARTER_KITS.find(kit => kit.id === kitId)!.category === 'tileset' ? tilesetPreview(asset) : undefined;
      const { w, h } = tileset ?? asset;
      const frames = tileset ? [{ duration: 100, rgba: tileset.data }] : asset.frames.map(f => ({
        duration: f.duration,
        rgba: composite(asset, f.id).data,
      }));
      cached = { w, h, frames };
      this.kitFramesCache.set(kitId, cached);
    }
    return cached;
  }

  private renderKits(): void {
    this.baseKitsGrid.replaceChildren();
    const canAddToOpen = this.options.hasOpenProject();

    for (const meta of STARTER_KITS) {
      if (meta.hidden) continue;
      const preview = this.getKitPreview(meta.id);
      const card = document.createElement('article');
      card.className = 'hub-kit-card';
      card.dataset.kitId = meta.id;

      const stage = document.createElement('div');
      stage.className = 'hub-preview-stage';
      const canvas = document.createElement('canvas');
      canvas.className = 'kit-preview-canvas';
      canvas.setAttribute('aria-label', `Xem trước ${meta.title}`);
      stage.append(canvas);

      const badge = document.createElement('span');
      badge.className = 'hub-kit-badge';
      badge.textContent = meta.badge;
      stage.append(badge);

      const body = document.createElement('div');
      body.className = 'hub-card-body';

      const title = document.createElement('h3');
      title.textContent = meta.title;
      const subtitle = document.createElement('p');
      subtitle.className = 'hub-card-meta';
      subtitle.textContent = meta.subtitle;
      const desc = document.createElement('p');
      desc.className = 'hub-card-desc';
      desc.textContent = meta.description;

      const actions = document.createElement('div');
      actions.className = 'hub-card-actions';

      const createBtn = document.createElement('button');
      createBtn.type = 'button';
      createBtn.className = 'primary';
      createBtn.dataset.kitCreate = meta.id;
      createBtn.append(iconElement('plus', 14), document.createTextNode('Tạo dự án từ mẫu'));
      createBtn.onclick = () => {
        createBtn.disabled = true;
        void this.options.onCreateFromKit(meta.id)
          .catch(this.options.onError)
          .finally(() => { createBtn.disabled = false; });
      };

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.dataset.kitAddAsset = meta.id;
      addBtn.disabled = !canAddToOpen;
      addBtn.textContent = '+ Thêm vào dự án đang mở';
      addBtn.onclick = () => {
        addBtn.disabled = true;
        void this.options.onAddKitAsset(meta.id)
          .catch(this.options.onError)
          .finally(() => { addBtn.disabled = !this.options.hasOpenProject(); });
      };

      actions.append(createBtn, addBtn);
      body.append(title, subtitle, desc, actions);
      card.append(stage, body);
      this.baseKitsGrid.append(card);

      attachHoverAnimator(card, canvas, preview.w, preview.h, preview.frames, this.stopFns);
    }
  }

  private updateStatusPills(): void {
    const caps = this.payload?.capabilities;
    if (!caps) return;
    this.statusSse.classList.toggle('is-ready', caps.sseLive);
    this.statusMcp.classList.toggle('is-ready', caps.agentHttp);
    this.statusMcp.querySelector('span')!.textContent = `Agent HTTP · ${caps.mcpStatus}`;
    this.statusBlender.classList.toggle('is-ready', caps.blender.ready);
    this.statusBlender.classList.toggle('is-warn', !caps.blender.ready);
    this.statusBlender.querySelector('span')!.textContent = caps.blender.label;
  }

  private renderProjects(): void {
    this.projectsGrid.replaceChildren();
    const list = (this.payload?.projects ?? []).filter(p =>
      !this.filterQuery || p.name.toLocaleLowerCase().includes(this.filterQuery),
    );

    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'hub-empty-card';
      const title = document.createElement('strong');
      title.textContent = this.filterQuery
        ? 'Không tìm thấy dự án khớp từ khóa.'
        : 'Chưa có dự án nào trong xưởng.';
      const note = document.createElement('p');
      note.textContent = this.filterQuery
        ? 'Thử xóa bộ lọc tìm kiếm hoặc tạo dự án mới.'
        : 'Hãy chọn một mẫu ở trên hoặc bấm "Dự án trống" để bắt đầu vẽ ngay.';
      empty.append(title, note);
      this.projectsGrid.append(empty);
      return;
    }

    for (const proj of list) {
      const card = document.createElement('article');
      card.className = 'hub-project-card';
      card.dataset.projectId = proj.id;

      const stage = document.createElement('div');
      stage.className = 'hub-preview-stage';
      const canvas = document.createElement('canvas');
      canvas.className = 'hub-card-canvas';
      canvas.setAttribute('aria-label', `Ảnh xem trước ${proj.name}`);
      stage.append(canvas);

      const rev = document.createElement('span');
      rev.className = 'hub-kit-badge';
      rev.textContent = `r${proj.revision}`;
      stage.append(rev);

      if (proj.primaryAsset?.frames.length) {
        attachHoverAnimator(
          card,
          canvas,
          proj.primaryAsset.w,
          proj.primaryAsset.h,
          proj.primaryAsset.frames,
          this.stopFns,
        );
      } else {
        canvas.width = 32;
        canvas.height = 32;
      }

      const body = document.createElement('div');
      body.className = 'hub-card-body';

      const title = document.createElement('h3');
      title.textContent = proj.name;

      const meta = document.createElement('p');
      meta.className = 'hub-card-meta';
      meta.textContent = proj.primaryAsset
        ? `${proj.primaryAsset.w}×${proj.primaryAsset.h} · ${proj.assetCount} asset · ${proj.primaryAsset.frameCount} frame`
        : `${proj.assetCount} asset`;

      const time = document.createElement('p');
      time.className = 'hub-card-desc';
      time.textContent = `Cập nhật: ${formatUpdatedAt(proj.updatedAt)}`;

      const actions = document.createElement('div');
      actions.className = 'hub-card-actions';

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'primary';
      openBtn.dataset.hubOpen = proj.id;
      openBtn.textContent = 'Mở dự án';
      openBtn.onclick = () => {
        openBtn.disabled = true;
        void this.options.onOpenProject(proj.id)
          .catch(this.options.onError)
          .finally(() => { openBtn.disabled = false; });
      };

      actions.append(openBtn);
      body.append(title, meta, time, actions);
      card.append(stage, body);
      this.projectsGrid.append(card);
    }
  }

  stopAnimations(): void {
    for (const stop of this.stopFns) stop();
  }

  syncOpenProjectState(): void {
    const enabled = this.options.hasOpenProject();
    for (const btn of this.baseKitsGrid.querySelectorAll<HTMLButtonElement>('[data-kit-add-asset]')) {
      btn.disabled = !enabled;
    }
  }

  async refresh(): Promise<void> {
    this.stopAnimations();
    this.stopFns.clear();
    this.renderKits();
    const res = await fetch('/api/pixel/hub');
    if (!res.ok) throw new Error('Không tải được dữ liệu Sảnh dự án.');
    this.payload = wireParse(await res.text()) as HubPayload;
    this.updateStatusPills();
    this.renderProjects();
  }
}

export { buildStarterDocument };
