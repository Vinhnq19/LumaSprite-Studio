import { isLayerProject, replay, type Source } from '../../src/workbench/animation-edit.ts';
import {
  type AgentName,
  type Attempt,
  type Candidate,
  type Composition,
  type Decision,
  type Job,
  type MergePlan,
  type PerFrame,
  type ReceiveMode,
  type RunState,
  type Scope,
  type Snapshot,
  type Step,
  type Structure,
  type Verdict,
  type WorkMode,
} from '../../src/workbench/agent-edit/contract.ts';
import { compose, proposalOf } from '../../src/workbench/agent-edit/merge.ts';
import { alignByPhase, freeState, takeRegion, withBatches } from '../../src/workbench/agent-edit/variants.ts';
import type { Rect } from '../../src/workbench/layer-shift.ts';
import type { Detection } from '../../src/node/bridge/agents.ts';
import type {
  AcceptResult, CodeFetchResult, CodeIssueResult, CodeSubmitResult,
  FreeRegionTarget, FreeVariantPreview, PreviewResult, PreviewTarget,
} from '../../src/node/bridge/bridge.ts';
import type { BridgeEvent, ClipRecord, ProjectState, StoredVariant } from '../../src/node/bridge/store.ts';
import type { EditorHost, HighlightKind } from './editor.ts';

type TabId = 'giao-viec' | 'theo-doi' | 'xem-de-xuat' | 'ghep' | 'duyet-bai-hoc';

interface DraftStepConfig {
  agent: AgentName;
  role: string;
  model: string;
  sessionId: string;
  fallback: AgentName[];
  via: 'direct' | 'code';
}

interface PieceDraft {
  candidateId: string;
  framesText: string;
  regionKey: string;
  customRect: string;
}

interface ErrorDetails {
  clip?: ClipRecord;
  plan?: MergePlan;
  variant?: FreeVariantPreview;
  planKey?: string;
}

interface ApiErrorPayload {
  error?: string;
  code?: string;
  details?: ErrorDetails;
}

class BridgeHttpError extends Error {
  status: number;
  code?: string;
  details?: ErrorDetails;

  constructor(message: string, status: number, code?: string, details?: ErrorDetails) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const ALL_AGENTS: AgentName[] = ['claude', 'codex', 'antigravity'];
const AGENT_LABELS: Record<AgentName, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  antigravity: 'Antigravity',
};
const TOKEN_KEY = 'lumasprite.bridge.token';
const PROJECT_KEY = 'lumasprite.bridge.project';

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else node.setAttribute(k, v);
  }
  node.append(...children);
  return node;
};

function isFreeRegionTarget(target: PreviewTarget): target is FreeRegionTarget {
  return typeof target === 'object' && target !== null && 'pairs' in target && 'candidateId' in target;
}

function readTokenFromLocation(): { token: string | undefined; projectId: string | undefined } {
  if (location.protocol === 'file:') return { token: undefined, projectId: undefined };
  let token = sessionStorage.getItem(TOKEN_KEY) ?? undefined;
  let projectId = sessionStorage.getItem(PROJECT_KEY) ?? undefined;

  if (location.hash.length > 1) {
    const params = new URLSearchParams(location.hash.slice(1));
    const hashToken = params.get('token')?.trim();
    const hashProject = params.get('project')?.trim();
    if (hashToken) {
      token = hashToken;
      sessionStorage.setItem(TOKEN_KEY, hashToken);
    }
    if (hashProject) {
      projectId = hashProject;
      if (!isLayerProject(hashProject)) sessionStorage.setItem(PROJECT_KEY, hashProject);
    }
    if (hashToken || hashProject) {
      params.delete('token');
      params.delete('project');
      const rest = params.toString();
      history.replaceState(null, '', location.pathname + location.search + (rest ? '#' + rest : ''));
    }
  }
  // The page was filled with the clips of one project. It names that project itself, so the tab only remembers animation projects.
  const filled = new URLSearchParams(location.search).get('project') ?? undefined;
  if (filled) projectId = filled;
  return { token, projectId };
}

function parseFrameList(text: string, maxFrame: number): number[] {
  const out = new Set<number>();
  for (const part of text.split(/[,\s]+/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const range = /^(\d+)\s*-\s*(\d+)$/.exec(trimmed);
    if (range) {
      const a = Number(range[1]);
      const b = Number(range[2]);
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      for (let f = lo; f <= hi; f++) {
        if (f >= 1 && f <= maxFrame) out.add(f);
      }
    } else if (/^\d+$/.test(trimmed)) {
      const f = Number(trimmed);
      if (f >= 1 && f <= maxFrame) out.add(f);
    }
  }
  return [...out].sort((a, b) => a - b);
}

function parseRectText(text: string, w: number, h: number): Rect | undefined {
  const nums = text.split(',').map(s => Number(s.trim()));
  if (nums.length !== 4 || nums.some(n => !Number.isInteger(n))) return undefined;
  const [x0, y0, x1, y1] = nums;
  if (x0 < 0 || y0 < 0 || x0 > x1 || y0 > y1 || x1 >= w || y1 >= h) return undefined;
  return [x0, y0, x1, y1];
}

function renderPixelsToCanvas(c: HTMLCanvasElement, w: number, h: number, pixels: readonly number[]): void {
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return;
  const image = g.createImageData(w, h);
  const view = new DataView(image.data.buffer);
  for (let i = 0; i < pixels.length; i++) view.setUint32(4 * i, pixels[i]);
  g.putImageData(image, 0, 0);
}

function renderScopeThumbnail(
  c: HTMLCanvasElement,
  w: number,
  h: number,
  pixels: readonly number[],
  rects: readonly Rect[],
  locks: readonly number[],
): void {
  renderPixelsToCanvas(c, w, h, pixels);
  const g = c.getContext('2d');
  if (!g) return;
  if (locks.length > 0) {
    g.fillStyle = 'rgba(255, 207, 81, 0.72)';
    for (const idx of locks) {
      g.fillRect(idx % w, Math.floor(idx / w), 1, 1);
    }
  }
  if (rects.length > 0) {
    g.strokeStyle = '#6be3ff';
    g.lineWidth = 1;
    for (const [l, t, r, b] of rects) {
      g.strokeRect(l + 0.5, t + 0.5, Math.max(0.5, r - l), Math.max(0.5, b - t));
    }
  }
}

function colorHex(n: number): string {
  return n === 0 ? 'Trong suốt' : '#' + (n >>> 8).toString(16).padStart(6, '0');
}

function stateBadgeClass(state: string): string {
  if (state === 'done' || state === 'accepted' || state === 'complete') return 'ap-badge';
  if (state === 'failed' || state === 'cancelled' || state === 'rejected') return 'ap-badge bad';
  return 'ap-badge warn';
}

function formatRunState(state: RunState): string {
  switch (state) {
    case 'waiting': return 'đang chờ';
    case 'running': return 'đang chạy';
    case 'waiting-owner': return 'chờ bạn';
    case 'done': return 'hoàn tất';
    case 'failed': return 'thất bại';
    case 'cancelled': return 'đã hủy';
  }
}

function formatCandidateState(state: Candidate['state']): string {
  switch (state) {
    case 'receiving': return 'đang nhận';
    case 'partial': return 'một phần';
    case 'complete': return 'đầy đủ';
    case 'accepted': return 'đã chấp nhận';
    case 'rejected': return 'đã từ chối';
  }
}

function formatWorkMode(mode: WorkMode): string {
  switch (mode) {
    case 'single': return 'một agent';
    case 'roles': return 'phân vai';
    case 'parallel': return 'song song';
  }
}

function formatReceiveMode(receive: ReceiveMode): string {
  switch (receive) {
    case 'live': return 'trực tiếp';
    case 'review': return 'xem duyệt';
    case 'auto': return 'tự gộp';
  }
}

function formatStructure(structure: Structure): string {
  return structure === 'free' ? 'tự do' : 'đồng bộ';
}

function formatVerdict(verdict: Verdict): string {
  switch (verdict) {
    case 'same': return 'giữ nguyên';
    case 'clean': return 'sạch';
    case 'conflict': return 'xung đột';
    case 'protected': return 'đã khóa';
  }
}

function formatReasonPhrase(reasonCode?: string, fallbackText?: string): string {
  switch (reasonCode) {
    case 'attempt_quota': return 'hết hạn mức';
    case 'stalled': return 'agent im lặng quá thời gian chờ';
    case 'no_valid_output': return 'agent không trả lệnh đọc được';
    case 'process_lost': return 'mất tiến trình đột ngột';
    case 'attempt_cancelled_unexpected': return 'agent dừng ngoài ý muốn';
    case 'attempt_failed': return 'agent gặp lỗi thực thi';
    case 'missing_done': return 'thiếu tín hiệu kết thúc';
    case 'unclosed_gap': return 'thiếu dòng giữa chuỗi lệnh';
    case 'owner_cancel': return 'bạn đã hủy';
    case 'owner_fallback': return 'chuyển thủ công sang dự phòng';
    case 'auto_merge_error': return 'lỗi tự gộp';
    case 'output_limit_exceeded': return 'vượt giới hạn dữ liệu xuất';
    default: return fallbackText ?? '';
  }
}

function describeAttemptIssue(att: Attempt): string {
  if (att.reasonCode) {
    return formatReasonPhrase(att.reasonCode, att.error);
  }
  if (att.error === 'Hết hạn mức') return 'hết hạn mức';
  if (att.error === 'Mất tiến trình') return 'mất tiến trình đột ngột';
  return att.error ?? '';
}

function highlightsFromPlan(plan: MergePlan): Map<number, Map<number, HighlightKind>> {
  const map = new Map<number, Map<number, HighlightKind>>();
  for (const p of plan.pixels) {
    if (p.verdict === 'same') continue;
    let fMap = map.get(p.frame);
    if (!fMap) {
      fMap = new Map();
      map.set(p.frame, fMap);
    }
    fMap.set(p.index, p.verdict);
  }
  return map;
}

function computeSeamFrames(pieces: readonly { frames: number[] }[], maxFrame: number): number[] {
  const frames = new Set<number>();
  for (const piece of pieces) {
    const sorted = [...new Set(piece.frames)].sort((a, b) => a - b);
    if (sorted.length === 0) continue;
    let runStart = sorted[0];
    let prev = sorted[0];
    const addRun = (start: number, end: number) => {
      if (start > 1) frames.add(start - 1);
      frames.add(start);
      if (end !== start) frames.add(end);
      if (end < maxFrame) frames.add(end + 1);
    };
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] === prev + 1) {
        prev = sorted[i];
      } else {
        addRun(runStart, prev);
        runStart = sorted[i];
        prev = sorted[i];
      }
    }
    addRun(runStart, prev);
  }
  return [...frames].sort((a, b) => a - b);
}

function downloadBlob(data: Blob, filename: string): void {
  const a = document.createElement('a');
  a.download = filename;
  a.href = URL.createObjectURL(data);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function downloadFreeVariantSheet(
  src: Source,
  snap: Snapshot,
  frames: readonly FreeVariantPreview['frames'][number][],
  motion: Source['motion'],
  nameSuffix: string,
): void {
  const state = freeState(src, snap, frames);
  const [w, h] = motion.canvas;
  const sheet = document.createElement('canvas');
  sheet.width = w * motion.count;
  sheet.height = h;
  const g = sheet.getContext('2d');
  if (!g) return;
  const buf = document.createElement('canvas');
  state.pixels.forEach((px, i) => {
    renderPixelsToCanvas(buf, w, h, px);
    g.drawImage(buf, i * w, 0);
  });
  sheet.toBlob(b => {
    if (b) downloadBlob(b, `${snap.clipId.replace('/', '-')}-${nameSuffix}.sheet.png`);
  });
}

function buildPreviewPayload(target: PreviewTarget): Record<string, unknown> {
  if (typeof target === 'string') return { candidateId: target };
  if (isFreeRegionTarget(target)) {
    return { candidateId: target.candidateId, pairs: target.pairs, regions: target.regions };
  }
  return { composition: target };
}

export function initAgentPanel(host: EditorHost): void {
  const panel = document.getElementById('agent-panel');
  if (!panel) return;

  const { token, projectId: storedProjectId } = readTokenFromLocation();
  if (!token) {
    panel.replaceChildren(
      el('div', { class: 'ap-tabs' }, el('span', { class: 'ap-badge' }, 'Ngoại tuyến')),
      el(
        'div',
        { class: 'ap-body' },
        el(
          'div',
          { class: 'ap-card' },
          el('h3', {}, 'Cầu nối agent đang tắt'),
          el(
            'p',
            { class: 'ap-muted' },
            'Mở trang qua Studio (/animation) để kết nối cầu nối cục bộ và cộng tác với các agent. Mọi thao tác chỉnh tay T14 vẫn hoạt động bình thường.',
          ),
        ),
      ),
    );
    return;
  }

  let projectId = storedProjectId ?? 'default';
  let activeTab: TabId = 'giao-viec';
  let state: ProjectState | undefined;
  let storedVariants: StoredVariant[] = [];
  let detections: Partial<Record<AgentName, Detection>> = {};
  let detectionError = '';
  let sessionLists: Partial<Record<AgentName, string[]>> = {};

  // Handover form state
  let workMode: WorkMode = 'single';
  let receiveMode: ReceiveMode = 'live';
  let structure: Structure = 'sync';
  let scopePresetManual = false;
  const hasRememberedRegionsForWork = (): boolean =>
    Object.values(host.getRememberedRegions(host.getWork().id)).some(list => list.length > 0);
  let scopePreset: 'all' | 'current' | 'regions' | 'custom' = hasRememberedRegionsForWork() ? 'regions' : 'all';
  let customFrames = new Set<number>([host.getFrameNumber()]);
  let instruction = '';
  let sharedChat = '';
  let stepsTouchedByUser = false;
  let draftSteps: DraftStepConfig[] = [
    { agent: 'claude', role: '', model: '', sessionId: '', fallback: [], via: 'direct' },
  ];
  let formNotice = '';
  let formError = '';

  // Tracking & live control state
  const pausedLiveJobs = new Set<string>();
  const issuedCodes = new Map<string, CodeIssueResult>();
  let fallbackConfirmStepId = '';
  let fallbackBusyStepId = '';
  const fallbackErrors = new Map<string, string>();
  const attemptActivityMs = new Map<string, number>();
  let activityTickTimer: number | undefined;
  let manualCodeInput = '';
  let manualSubmitText = '';
  let manualFetchInfo: CodeFetchResult | undefined;
  let manualError = '';
  let manualStatus = '';

  // Review / merge / free variant state
  let activeTarget: PreviewTarget | undefined;
  let activePlan: MergePlan | undefined;
  let activeVariantPreview: FreeVariantPreview | undefined;
  let activePlanKey = '';
  let activePreviewData: { pixels: number[][]; motion: Source['motion'] } | undefined;
  let planNeedsReconfirm = false;
  let showOverlay = true;
  let showChanged = true;
  let showLocked = true;
  let showConflict = true;
  let onlySelectedRegion = false;
  const resolvedConflicts = new Set<string>();
  let reviewError = '';
  const freeSinglePairs = new Map<string, Map<number, number | undefined>>();
  let freeSingleRegionKey = 'all-remembered';
  let freeSingleCustomRect = '';

  // Parallel compose state
  let composeJobId = '';
  let composeInitJobId = '';
  let composeBaseId = '';
  let composePieces: PieceDraft[] = [];
  let composePlayTimer: number | undefined;
  let composeError = '';
  const freeManualPairs = new Map<string, Map<number, number | undefined>>();
  let freeCompareCandId = '';
  let freeRegionKey = 'full';
  let freeCustomRect = '';

  // Approval & lessons state
  let approvalNote = '';
  let lessonText = '';
  let lessonJobId = '';
  let approvalError = '';
  let approvalStatus = '';

  let refreshInFlight: Promise<void> | undefined;
  let refreshQueued = false;
  let streamAbort: AbortController | undefined;

  async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (init.body !== undefined && !headers.has('content-type')) {
      headers.set('content-type', 'application/json');
    }
    const res = await fetch(path, { ...init, headers });
    const text = await res.text();
    let parsed: unknown = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { error: text };
    }
    if (!res.ok) {
      const payload = parsed as ApiErrorPayload;
      throw new BridgeHttpError(
        payload.error ?? `Lỗi máy chủ (${res.status})`,
        res.status,
        payload.code,
        payload.details,
      );
    }
    return parsed as T;
  }

  function stopComposePlayback(): void {
    if (composePlayTimer !== undefined) {
      window.clearInterval(composePlayTimer);
      composePlayTimer = undefined;
    }
  }

  function isAgentUsable(agent: AgentName): boolean {
    const d = detections[agent];
    return !d || d.usable;
  }

  function firstUsableAgent(exclude?: ReadonlySet<AgentName>): AgentName | undefined {
    for (const a of ALL_AGENTS) {
      const d = detections[a];
      if (d?.usable && !exclude?.has(a)) return a;
    }
    for (const a of ALL_AGENTS) {
      const d = detections[a];
      if (d?.usable) return a;
    }
    return undefined;
  }

  function makeDefaultStep(role = '', exclude?: ReadonlySet<AgentName>): DraftStepConfig {
    const picked = firstUsableAgent(exclude) ?? ALL_AGENTS.find(a => !exclude?.has(a)) ?? ALL_AGENTS[0];
    return { agent: picked, role, model: '', sessionId: '', fallback: [], via: 'direct' };
  }

  function reconcileDraftStepsWithDetections(): void {
    const used = new Set<AgentName>();
    if (!stepsTouchedByUser) {
      draftSteps = draftSteps.map(s => {
        const picked = firstUsableAgent(used) ?? s.agent;
        used.add(picked);
        return {
          agent: picked,
          role: s.role,
          model: picked === s.agent ? s.model : '',
          sessionId: picked === s.agent ? s.sessionId : '',
          fallback: [],
          via: s.via,
        };
      });
      return;
    }
    for (const s of draftSteps) {
      if (s.via === 'direct') {
        if (!isAgentUsable(s.agent)) {
          const fallbackPick = firstUsableAgent();
          if (fallbackPick) {
            s.agent = fallbackPick;
            s.model = '';
            s.sessionId = '';
          }
        }
        s.fallback = s.fallback.filter(fb => fb !== s.agent && isAgentUsable(fb));
      }
    }
  }

  function syncDefaultScopePreset(): void {
    if (scopePresetManual) return;
    scopePreset = hasRememberedRegionsForWork() ? 'regions' : 'all';
  }

  function formatActivityLine(attemptId: string): string {
    const lastMs = attemptActivityMs.get(attemptId) ?? Date.now();
    const secs = Math.max(0, Math.floor((Date.now() - lastMs) / 1000));
    return `đang suy nghĩ, tín hiệu gần nhất ${secs} giây trước`;
  }

  function updateActivityElements(): void {
    const nodes = panel!.querySelectorAll<HTMLElement>('[data-activity-attempt]');
    for (const node of nodes) {
      const id = node.getAttribute('data-activity-attempt');
      if (id) node.textContent = formatActivityLine(id);
    }
  }

  function syncActivityTimer(): void {
    const hasRunning = state?.jobs.some(j => j.steps.some(s => s.attempts.some(a => a.state === 'running'))) ?? false;
    if (hasRunning && activityTickTimer === undefined) {
      activityTickTimer = window.setInterval(updateActivityElements, 1000);
    } else if (!hasRunning && activityTickTimer !== undefined) {
      window.clearInterval(activityTickTimer);
      activityTickTimer = undefined;
    }
  }

  function clearActivePreview(): void {
    activeTarget = undefined;
    activePlan = undefined;
    activeVariantPreview = undefined;
    activePlanKey = '';
    activePreviewData = undefined;
    planNeedsReconfirm = false;
    resolvedConflicts.clear();
    host.setPreview(undefined);
  }

  function syncPreviewOverlay(): void {
    if ((!activePlan && !activeVariantPreview) || !activePreviewData) {
      host.setPreview(undefined);
      return;
    }
    host.setPreview({
      pixels: activePreviewData.pixels,
      motion: activePreviewData.motion,
      highlights: activePlan ? highlightsFromPlan(activePlan) : undefined,
      showOverlay,
      showChanged,
      showLocked,
      showConflict,
    });
  }

  function getSnapshot(snapshotId: string): Snapshot | undefined {
    return state?.snapshots.find(s => s.id === snapshotId);
  }

  function getCandidate(candidateId: string): Candidate | undefined {
    return state?.candidates.find(c => c.id === candidateId);
  }

  function getJobForCandidate(candidateId: string): Job | undefined {
    return state?.jobs.find(j => j.steps.some(s => s.candidateId === candidateId));
  }

  function isTargetLive(target: PreviewTarget): boolean {
    const cands: Candidate[] = [];
    if (typeof target === 'string') {
      const c = getCandidate(target);
      if (c) cands.push(c);
    } else if (isFreeRegionTarget(target)) {
      const c = getCandidate(target.candidateId);
      if (c) cands.push(c);
    } else {
      const b = getCandidate(target.base);
      if (b) cands.push(b);
      for (const p of target.pieces) {
        const pc = getCandidate(p.candidateId);
        if (pc) cands.push(pc);
      }
    }
    for (const c of cands) {
      if (c.state === 'receiving') return true;
      const job = getJobForCandidate(c.id);
      if (job && (job.state === 'running' || job.state === 'waiting' || job.steps.some(s => s.state === 'running' || s.state === 'waiting' || s.state === 'waiting-owner'))) {
        return true;
      }
    }
    return false;
  }

  function targetContainsCandidate(target: PreviewTarget, candidateId: string): boolean {
    if (typeof target === 'string') return target === candidateId;
    if (isFreeRegionTarget(target)) return target.candidateId === candidateId;
    return target.base === candidateId || target.pieces.some(p => p.candidateId === candidateId);
  }

  function buildProposalForTarget(target: PreviewTarget): {
    source: Source;
    snapshot: Snapshot;
    pixels: number[][];
    motion: Source['motion'];
  } | undefined {
    if (!state) return undefined;
    if (typeof target === 'string') {
      const cand = getCandidate(target);
      if (!cand) return undefined;
      const snap = getSnapshot(cand.snapshotId);
      if (!snap) return undefined;
      const src = host.getSourceById(snap.clipId);
      if (!src) return undefined;
      if (cand.frames !== undefined) {
        const free = freeState(src, withBatches(snap, cand), cand.frames);
        return { source: src, snapshot: snap, pixels: free.pixels, motion: free.motion };
      }
      const prop = proposalOf(src, snap, cand);
      return { source: src, snapshot: snap, pixels: prop.pixels, motion: prop.motion };
    }
    if (isFreeRegionTarget(target)) {
      const cand = getCandidate(target.candidateId);
      if (!cand || cand.frames === undefined) return undefined;
      const snap = getSnapshot(cand.snapshotId);
      if (!snap) return undefined;
      const src = host.getSourceById(snap.clipId);
      if (!src) return undefined;
      const free = freeState(src, withBatches(snap, cand), cand.frames);
      const snapState = replay(src, snap.draft);
      const [w] = src.motion.canvas;
      const pixels = takeRegion(snapState.pixels, free.pixels, target.pairs, target.regions, w);
      return { source: src, snapshot: snap, pixels, motion: snapState.motion };
    }
    const baseCand = getCandidate(target.base);
    if (!baseCand) return undefined;
    const snap = getSnapshot(baseCand.snapshotId);
    if (!snap) return undefined;
    const src = host.getSourceById(snap.clipId);
    if (!src) return undefined;
    const job = getJobForCandidate(baseCand.id);
    const cands = job
      ? job.steps.map(s => getCandidate(s.candidateId)).filter((c): c is Candidate => !!c)
      : [baseCand];
    const prop = compose(src, snap, cands, target);
    return { source: src, snapshot: snap, pixels: prop.pixels, motion: prop.motion };
  }

  /** Takes a preview answer, unless the owner has moved to another clip since asking. */
  function applyPreviewResult(target: PreviewTarget, res: PreviewResult, built: { snapshot: Snapshot; pixels: number[][]; motion: Source['motion'] }): boolean {
    if (built.snapshot.clipId !== host.getSource().id) return false;
    // A choice was made for one exact proposal. It must not carry over to another colour on the same pixel.
    if (res.planKey !== activePlanKey && resolvedConflicts.size > 0) {
      resolvedConflicts.clear();
      host.setNotice('Đề xuất đã đổi nên các lựa chọn xung đột trở về "Giữ của tôi". Hãy chọn lại nếu cần.', true);
    }
    activeTarget = target;
    activePlanKey = res.planKey;
    activePreviewData = { pixels: built.pixels, motion: built.motion };
    if (res.kind === 'merge') {
      activePlan = res.plan;
      activeVariantPreview = undefined;
    } else {
      activePlan = undefined;
      activeVariantPreview = res.variant;
    }
    return true;
  }

  async function openReviewForTarget(target: PreviewTarget, switchTab = true): Promise<void> {
    if (!state) return;
    reviewError = '';
    const built = buildProposalForTarget(target);
    if (!built) {
      reviewError = 'Không dựng được bản xem trước cho ứng viên này.';
      if (switchTab) activeTab = 'xem-de-xuat';
      render();
      return;
    }
    if (built.snapshot.clipId !== host.getSource().id) {
      host.selectClip(built.snapshot.clipId);
    }
    try {
      const res = await api<PreviewResult>(`/api/projects/${encodeURIComponent(projectId)}/merge/preview`, {
        method: 'POST',
        body: JSON.stringify(buildPreviewPayload(target)),
      });
      if (!applyPreviewResult(target, res, built)) return;
      planNeedsReconfirm = false;
      resolvedConflicts.clear();
      syncPreviewOverlay();
      if (switchTab) activeTab = 'xem-de-xuat';
      render();
    } catch (err) {
      reviewError = err instanceof Error ? err.message : String(err);
      if (switchTab) activeTab = 'xem-de-xuat';
      render();
    }
  }

  async function recomputeOpenPlanIfNeeded(reasonMsg: string, requireAck = true): Promise<void> {
    if (!activeTarget || (!activePlan && !activeVariantPreview)) return;
    const built = buildProposalForTarget(activeTarget);
    if (!built) return;
    try {
      const res = await api<PreviewResult>(`/api/projects/${encodeURIComponent(projectId)}/merge/preview`, {
        method: 'POST',
        body: JSON.stringify(buildPreviewPayload(activeTarget)),
      });
      if (!applyPreviewResult(activeTarget, res, built)) return;
      planNeedsReconfirm = requireAck;
      reviewError = requireAck ? reasonMsg : '';
      syncPreviewOverlay();
      render();
    } catch (err) {
      reviewError = err instanceof Error ? err.message : String(err);
      render();
    }
  }

  async function refreshLiveCandidate(candidateId: string): Promise<void> {
    if (!state) return;
    const cand = getCandidate(candidateId);
    if (!cand) return;
    const job = getJobForCandidate(candidateId);
    if (!job || job.receive !== 'live' || pausedLiveJobs.has(job.id)) return;
    const snap = getSnapshot(cand.snapshotId);
    if (!snap || snap.clipId !== host.getSource().id) return;
    if (cand.batches.length === 0 && (!cand.frames || cand.frames.length === 0)) return;

    const built = buildProposalForTarget(candidateId);
    if (!built) return;
    try {
      const res = await api<PreviewResult>(`/api/projects/${encodeURIComponent(projectId)}/merge/preview`, {
        method: 'POST',
        body: JSON.stringify({ candidateId }),
      });
      if (!applyPreviewResult(candidateId, res, built)) return;
      planNeedsReconfirm = false;
      syncPreviewOverlay();
      render();
    } catch {
      /* ignore transient preview errors while batches stream */
    }
  }

  async function refreshProjectState(): Promise<void> {
    if (refreshInFlight) {
      refreshQueued = true;
      return refreshInFlight;
    }
    refreshInFlight = (async () => {
      try {
        const [next, varRes] = await Promise.all([
          api<ProjectState>(`/api/projects/${encodeURIComponent(projectId)}`),
          api<{ variants: StoredVariant[] }>(`/api/projects/${encodeURIComponent(projectId)}/variants`),
        ]);
        if (isLayerProject(projectId)) {
          // This page holds one layer. Work on the project's other layers belongs to their own pages.
          const mine = new Set(next.snapshots.filter(s => host.getSourceById(s.clipId)).map(s => s.id));
          next.jobs = next.jobs.filter(j => mine.has(j.snapshotId));
          next.snapshots = next.snapshots.filter(s => mine.has(s.id));
          next.candidates = next.candidates.filter(c => mine.has(c.snapshotId));
        }
        state = next;
        storedVariants = varRes.variants ?? next.variants ?? [];
        const liveIds = new Set<string>();
        for (const [attId, iso] of Object.entries(next.attemptActivity ?? {})) {
          const ts = Date.parse(iso);
          if (Number.isFinite(ts)) {
            liveIds.add(attId);
            const prev = attemptActivityMs.get(attId);
            attemptActivityMs.set(attId, prev !== undefined ? Math.max(prev, ts) : ts);
          }
        }
        for (const job of next.jobs) {
          for (const st of job.steps) {
            for (const att of st.attempts) {
              if (att.state === 'running') {
                liveIds.add(att.id);
                const ts = att.lastActivityAt ? Date.parse(att.lastActivityAt) : NaN;
                if (Number.isFinite(ts)) {
                  const prev = attemptActivityMs.get(att.id);
                  attemptActivityMs.set(att.id, prev !== undefined ? Math.max(prev, ts) : ts);
                } else if (!attemptActivityMs.has(att.id)) {
                  attemptActivityMs.set(att.id, Date.now());
                }
              }
            }
          }
        }
        for (const knownId of [...attemptActivityMs.keys()]) {
          if (!liveIds.has(knownId)) attemptActivityMs.delete(knownId);
        }
        syncActivityTimer();
        for (const clipRec of Object.values(next.clips)) {
          host.reload(clipRec);
        }
        const openRevision = activePlan?.revision ?? activeVariantPreview?.revision;
        if (openRevision !== undefined && activeTarget) {
          const built = buildProposalForTarget(activeTarget);
          if (built && built.snapshot.clipId === host.getSource().id && host.getRevision() !== openRevision) {
            await recomputeOpenPlanIfNeeded(
              `Phiên bản clip đã đổi sang r${host.getRevision()}. Đã tính lại đề xuất — vui lòng xem lại trước khi Chấp nhận.`,
              activeTab === 'xem-de-xuat',
            );
          }
        }
      } finally {
        refreshInFlight = undefined;
        if (refreshQueued) {
          refreshQueued = false;
          void refreshProjectState();
        }
      }
    })();
    return refreshInFlight;
  }

  async function refreshAgents(): Promise<void> {
    detectionError = '';
    try {
      const res = await api<{ agents: Record<AgentName, Detection> }>('/api/agents');
      detections = res.agents;
      reconcileDraftStepsWithDetections();
    } catch (err) {
      detectionError = err instanceof Error ? err.message : String(err);
    }
    render();
  }

  async function loadSessionsFor(agent: AgentName): Promise<void> {
    try {
      const res = await api<{ sessions: string[] }>(
        `/api/projects/${encodeURIComponent(projectId)}/sessions?agent=${encodeURIComponent(agent)}`,
      );
      sessionLists[agent] = res.sessions;
      render();
    } catch (err) {
      formError = err instanceof Error ? err.message : String(err);
      render();
    }
  }

  function startEventStream(): void {
    streamAbort?.abort();
    const ctrl = new AbortController();
    streamAbort = ctrl;

    const loop = async () => {
      while (!ctrl.signal.aborted) {
        try {
          const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/events`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: ctrl.signal,
          });
          if (!res.ok || !res.body) throw Error(`Stream HTTP ${res.status}`);
          host.setBridgeReachable(true);
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buf = '';
          while (!ctrl.signal.aborted) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            let nl = buf.indexOf('\n');
            while (nl >= 0) {
              const line = buf.slice(0, nl).trim();
              buf = buf.slice(nl + 1);
              if (line.startsWith('{')) {
                try {
                  const ev = JSON.parse(line) as BridgeEvent;
                  await handleBridgeEvent(ev);
                } catch {
                  /* ignore malformed event line */
                }
              }
              nl = buf.indexOf('\n');
            }
          }
        } catch {
          if (ctrl.signal.aborted) return;
          host.setBridgeReachable(false);
          await new Promise(r => setTimeout(r, 500));
        }
      }
    };
    void loop();
  }

  async function handleBridgeEvent(ev: BridgeEvent): Promise<void> {
    if (ev.type === 'connected') return;
    if (ev.type === 'attempt.activity' && ev.attemptId) {
      const ts = Date.parse(ev.at);
      if (Number.isFinite(ts)) {
        attemptActivityMs.set(ev.attemptId, ts);
        updateActivityElements();
      }
      return;
    }
    await refreshProjectState();
    if ((ev.type === 'batch.accepted' || ev.type === 'frames.accepted') && ev.candidateId) {
      await refreshLiveCandidate(ev.candidateId);
    } else if (
      (ev.type === 'step.done' || ev.type === 'step.failed' || ev.type === 'job.state' || ev.type === 'job.cancelled') &&
      activeTarget &&
      (!ev.candidateId || targetContainsCandidate(activeTarget, ev.candidateId))
    ) {
      await recomputeOpenPlanIfNeeded('', false);
    } else if (
      (ev.type === 'clip.saved' || ev.type === 'clip.undo' || ev.type === 'clip.redo' ||
       ev.type === 'merge.accepted' || ev.type === 'merge.auto_accepted') &&
      activeTarget
    ) {
      const openRevision = activePlan?.revision ?? activeVariantPreview?.revision;
      const built = buildProposalForTarget(activeTarget);
      if (
        built &&
        built.snapshot.clipId === ev.clipId &&
        ev.revision !== undefined &&
        openRevision !== undefined &&
        openRevision !== ev.revision
      ) {
        await recomputeOpenPlanIfNeeded(
          `Clip vừa đổi sang r${ev.revision}. Đã tính lại kế hoạch gộp — kiểm tra lại trước khi Chấp nhận.`,
          activeTab === 'xem-de-xuat',
        );
      }
    }
    render();
  }

  function resolveSelectedFrames(): number[] {
    const src = host.getWork();
    const count = src.motion.count;
    if (scopePreset === 'all') return Array.from({ length: count }, (_, i) => i + 1);
    if (scopePreset === 'current') return [host.getFrameNumber()];
    if (scopePreset === 'regions') {
      const regFrames = Object.keys(host.getRememberedRegions(src.id)).map(Number).filter(n => n >= 1 && n <= count);
      return regFrames.length > 0 ? regFrames.sort((a, b) => a - b) : [host.getFrameNumber()];
    }
    const list = [...customFrames].filter(f => f >= 1 && f <= count).sort((a, b) => a - b);
    return list.length > 0 ? list : [host.getFrameNumber()];
  }

  function buildScope(): Scope {
    const src = host.getWork();
    const frames = resolveSelectedFrames();
    const frameSet = new Set(frames);
    const allRegions = host.getRememberedRegions(src.id);
    const regions: PerFrame<Rect[]> = {};
    for (const [fStr, list] of Object.entries(allRegions)) {
      const f = Number(fStr);
      if (frameSet.has(f) && list.length > 0) regions[f] = list.map(r => [...r] as Rect);
    }
    const allLocks = host.getLockedPixels(src.id);
    const protect: PerFrame<number[]> = {};
    for (const [fStr, list] of Object.entries(allLocks)) {
      const f = Number(fStr);
      if (list.length > 0) protect[f] = [...list];
    }
    return { frames, regions, protect };
  }

  function formatComposition(): Composition | undefined {
    if (!state || !composeBaseId) return undefined;
    const baseCand = getCandidate(composeBaseId);
    if (!baseCand) return undefined;
    const snap = getSnapshot(baseCand.snapshotId);
    if (!snap) return undefined;
    const src = host.getSourceById(snap.clipId);
    if (!src) return undefined;
    const [w, h] = src.motion.canvas;
    const remembered = host.getRememberedRegions(snap.clipId);

    const pieces: Composition['pieces'] = [];
    for (const p of composePieces) {
      if (!p.candidateId) continue;
      const frames = parseFrameList(p.framesText, src.motion.count);
      if (frames.length === 0) continue;
      let regions: Rect[] = [];
      if (p.regionKey === 'full') {
        regions = [[0, 0, w - 1, h - 1]];
      } else if (p.regionKey === 'custom') {
        const rect = parseRectText(p.customRect, w, h);
        if (!rect) return undefined;
        regions = [rect];
      } else if (p.regionKey.startsWith('r:')) {
        const [, fStr, idxStr] = p.regionKey.split(':');
        const found = remembered[Number(fStr)]?.[Number(idxStr)];
        if (found) regions = [[...found] as Rect];
      } else if (p.regionKey === 'all-remembered') {
        // Each frame has its own rectangles, so each becomes its own piece.
        for (const f of frames) {
          const own = remembered[f] ?? snap.scope.regions[f] ?? [[0, 0, w - 1, h - 1]];
          pieces.push({ candidateId: p.candidateId, frames: [f], regions: own.map(r => [...r] as Rect) });
        }
        continue;
      }
      if (regions.length === 0) regions = [[0, 0, w - 1, h - 1]];
      pieces.push({ candidateId: p.candidateId, frames, regions });
    }
    return { base: composeBaseId, pieces };
  }

  function renderTabs(): HTMLElement {
    const pendingCount = state?.jobs.filter(j => j.state === 'waiting' || j.state === 'running' || j.state === 'waiting-owner').length ?? 0;
    const items: { id: TabId; label: string }[] = [
      { id: 'giao-viec', label: 'Giao việc' },
      { id: 'theo-doi', label: pendingCount ? `Theo dõi (${pendingCount})` : 'Theo dõi' },
      { id: 'xem-de-xuat', label: 'Xem đề xuất' },
      { id: 'ghep', label: 'Ghép phương án' },
      { id: 'duyet-bai-hoc', label: 'Duyệt & Bài học' },
    ];
    return el(
      'div',
      { class: 'ap-tabs', role: 'tablist' },
      ...items.map(t => {
        const b = el(
          'button',
          {
            type: 'button',
            class: activeTab === t.id ? 'active' : '',
            'data-ap-tab': t.id,
          },
          t.label,
        );
        b.onclick = () => {
          activeTab = t.id;
          stopComposePlayback();
          if (t.id === 'xem-de-xuat') {
            const openRev = activePlan?.revision ?? activeVariantPreview?.revision;
            if (activeTarget && (openRev === undefined || openRev !== host.getRevision())) {
              void openReviewForTarget(activeTarget, false);
              return;
            }
            syncPreviewOverlay();
          } else if (t.id !== 'ghep') {
            host.setPreview(undefined);
          }
          render();
        };
        return b;
      }),
    );
  }

  function renderGiaoViec(): HTMLElement[] {
    const src = host.getWork();
    const hasTravel = src.motion.travel !== undefined;
    const pixelsOnly = src.origin !== undefined;
    if ((hasTravel || pixelsOnly) && structure === 'free') structure = 'sync';
    const scope = buildScope();
    const [w, h] = src.motion.canvas;

    // 1. Agent detection box
    const detectCard = el('div', { class: 'ap-card' });
    const detectHead = el(
      'div',
      { class: 'row' },
      el('strong', {}, 'Agent khả dụng'),
      (() => {
        const b = el('button', { type: 'button', class: 'ap-small push' }, 'Kiểm lại');
        b.onclick = () => void refreshAgents();
        return b;
      })(),
    );
    detectCard.append(detectHead);
    if (detectionError) detectCard.append(el('div', { class: 'ap-err ap-pre' }, detectionError));
    const detectList = el('div', { class: 'ap-list', style: 'margin-top:6px' });
    for (const name of ALL_AGENTS) {
      const d = detections[name];
      const row = el('div', { class: 'ap-row-item' });
      if (!d) {
        row.append(el('span', {}, AGENT_LABELS[name]), el('span', { class: 'ap-muted' }, 'Đang kiểm tra…'));
      } else {
        const left = el('div', {}, el('strong', {}, AGENT_LABELS[name]), d.version ? el('span', { class: 'ap-muted' }, ` · ${d.version}`) : '');
        if (!d.usable && d.reason) left.append(el('div', { class: 'ap-err ap-pre' }, d.reason));
        const badge = el('span', { class: d.usable ? 'ap-badge' : 'ap-badge bad' }, d.usable ? 'Sẵn sàng' : 'Không dùng được');
        row.append(left, badge);
      }
      detectList.append(row);
    }
    detectCard.append(detectList);

    // 2. Mode / receive / structure config
    const cfgCard = el('div', { class: 'ap-card' });
    const modeSel = el(
      'select',
      { id: 'ap-mode' },
      el('option', { value: 'single' }, 'Một agent'),
      el('option', { value: 'roles' }, 'Phân vai'),
      el('option', { value: 'parallel' }, 'Song song'),
    ) as HTMLSelectElement;
    modeSel.value = workMode;
    modeSel.onchange = () => {
      workMode = modeSel.value as WorkMode;
      if (workMode === 'single' && draftSteps.length > 1) draftSteps = [draftSteps[0]];
      else if (workMode !== 'single' && draftSteps.length < 2) {
        const used = new Set(draftSteps.map(s => s.agent));
        draftSteps = [
          draftSteps[0],
          makeDefaultStep(workMode === 'roles' ? 'Tinh chỉnh' : '', used),
        ];
      }
      render();
    };

    const recSel = el(
      'select',
      { id: 'ap-receive' },
      el('option', { value: 'live' }, 'Live Editing (mặc định)'),
      el('option', { value: 'review' }, 'Review'),
      el('option', { value: 'auto' }, 'Auto Merge'),
    ) as HTMLSelectElement;
    recSel.value = receiveMode;
    recSel.onchange = () => { receiveMode = recSel.value as ReceiveMode; render(); };

    const strSel = el(
      'select',
      { id: 'ap-structure' },
      el('option', { value: 'sync' }, 'Đồng bộ (mặc định)'),
      el('option', { value: 'free' }, 'Tự do'),
    ) as HTMLSelectElement;
    strSel.value = structure;
    if (hasTravel) {
      (strSel.options[1] as HTMLOptionElement).disabled = true;
    }
    strSel.onchange = () => { structure = strSel.value as Structure; render(); };

    cfgCard.append(
      el('div', { class: 'ap-field' }, el('label', { for: 'ap-mode' }, 'Chế độ làm việc'), modeSel),
      el('div', { class: 'ap-field', style: 'margin-top:6px' }, el('label', { for: 'ap-receive' }, 'Nhận kết quả'), recSel),
      workMode === 'parallel' ? el('div', { class: 'ap-warn', style: 'margin-top:4px' }, 'Song song luôn chờ bạn chọn hoặc ghép trước khi gộp.') : '',
      pixelsOnly ? el('div', { class: 'ap-muted', style: 'margin-top:4px' }, 'Agent chỉ sửa pixel của layer này. Số khung, nhịp và pivot giữ nguyên.')
        : el('div', { class: 'ap-field', style: 'margin-top:6px' }, el('label', { for: 'ap-structure' }, 'Cấu trúc'), strSel),
      hasTravel ? el('div', { class: 'ap-muted', style: 'margin-top:4px' }, 'Clip có lịch di chuyển nên khóa cấu trúc tự do.') : '',
    );

    // 3. Scope frames
    const scopeCard = el('div', { class: 'ap-card' });
    const presetSel = el(
      'select',
      { id: 'ap-scope-preset' },
      el('option', { value: 'all' }, `Cả clip (1–${src.motion.count})`),
      el('option', { value: 'current' }, `Khung hiện tại (${host.getFrameNumber()})`),
      el('option', { value: 'regions' }, 'Các khung có vùng nhớ'),
      el('option', { value: 'custom' }, 'Chọn từng khung'),
    ) as HTMLSelectElement;
    presetSel.value = scopePreset;
    presetSel.onchange = () => {
      scopePresetManual = true;
      scopePreset = presetSel.value as typeof scopePreset;
      render();
    };
    scopeCard.append(el('div', { class: 'ap-field' }, el('label', { for: 'ap-scope-preset' }, 'Phạm vi khung'), presetSel));
    if (scopePreset === 'custom') {
      const pills = el('div', { class: 'row', style: 'margin-top:6px' });
      for (let f = 1; f <= src.motion.count; f++) {
        const b = el('button', { type: 'button', class: `ap-small ${customFrames.has(f) ? 'active' : ''}` }, String(f));
        b.onclick = () => {
          if (customFrames.has(f)) { if (customFrames.size > 1) customFrames.delete(f); }
          else customFrames.add(f);
          render();
        };
        pills.append(b);
      }
      scopeCard.append(pills);
    }

    // 4. Steps configuration
    const stepsCard = el('div', { class: 'ap-card' });
    const stepsHeader = el('div', { class: 'row' }, el('strong', {}, 'Danh sách bước / Agent'));
    if (workMode !== 'single') {
      const addBtn = el('button', { type: 'button', class: 'ap-small push' }, '+ Thêm bước');
      addBtn.onclick = () => {
        const used = new Set(draftSteps.map(s => s.agent));
        draftSteps.push(makeDefaultStep('', used));
        render();
      };
      stepsHeader.append(addBtn);
    }
    stepsCard.append(stepsHeader);

    draftSteps.forEach((stepCfg, idx) => {
      const box = el('div', { class: 'ap-card', style: 'margin-top:6px' });
      const topRow = el('div', { class: 'row' }, el('strong', {}, `Bước ${idx + 1}`));
      if (workMode !== 'single' && draftSteps.length > 1) {
        const del = el('button', { type: 'button', class: 'ap-small push' }, 'Xóa');
        del.onclick = () => { draftSteps.splice(idx, 1); render(); };
        topRow.append(del);
      }
      box.append(topRow);

      const agentSel = el('select', { 'aria-label': `Agent bước ${idx + 1}`, 'data-step-agent': String(idx) }) as HTMLSelectElement;
      for (const a of ALL_AGENTS) {
        const usable = isAgentUsable(a);
        const opt = new Option(usable ? AGENT_LABELS[a] : `${AGENT_LABELS[a]} (không dùng được)`, a);
        if (!usable && stepCfg.via === 'direct') {
          opt.disabled = true;
        }
        agentSel.add(opt);
      }
      agentSel.value = stepCfg.agent;
      agentSel.onchange = () => {
        stepsTouchedByUser = true;
        stepCfg.agent = agentSel.value as AgentName;
        stepCfg.model = '';
        stepCfg.sessionId = '';
        stepCfg.fallback = stepCfg.fallback.filter(fb => fb !== stepCfg.agent);
        render();
      };

      const viaSel = el('select', { 'aria-label': `Kênh bước ${idx + 1}` }) as HTMLSelectElement;
      viaSel.add(new Option('Trực tiếp', 'direct'));
      viaSel.add(new Option('Mã yêu cầu', 'code'));
      viaSel.value = stepCfg.via;
      viaSel.onchange = () => {
        stepsTouchedByUser = true;
        stepCfg.via = viaSel.value as 'direct' | 'code';
        if (stepCfg.via === 'direct') {
          if (!isAgentUsable(stepCfg.agent)) {
            const fallbackPick = firstUsableAgent();
            if (fallbackPick) {
              stepCfg.agent = fallbackPick;
              stepCfg.model = '';
              stepCfg.sessionId = '';
            }
          }
          stepCfg.fallback = stepCfg.fallback.filter(fb => fb !== stepCfg.agent && isAgentUsable(fb));
        }
        render();
      };

      box.append(el('div', { class: 'row', style: 'margin-top:6px' }, agentSel, viaSel));

      // Model select populated from Detection.models
      const models = detections[stepCfg.agent]?.models ?? [];
      const modelSel = el('select', { 'aria-label': `Model bước ${idx + 1}`, 'data-step-model': String(idx) }) as HTMLSelectElement;
      modelSel.add(new Option('Mặc định của CLI', ''));
      for (const m of models) modelSel.add(new Option(m, m));
      if (stepCfg.model && !models.includes(stepCfg.model)) {
        modelSel.add(new Option(stepCfg.model, stepCfg.model));
      }
      modelSel.value = stepCfg.model;
      modelSel.onchange = () => { stepCfg.model = modelSel.value; };
      box.append(el('div', { class: 'ap-field', style: 'margin-top:6px' }, el('label', {}, 'Model'), modelSel));

      const roleInp = el('input', {
        type: 'text',
        placeholder: workMode === 'roles' ? 'Vai trò (vd: Phác thảo / Tinh chỉnh)' : 'Vai trò (tuỳ chọn)',
        value: stepCfg.role,
      }) as HTMLInputElement;
      roleInp.value = stepCfg.role;
      roleInp.oninput = () => { stepCfg.role = roleInp.value; };
      box.append(el('div', { class: 'ap-field', style: 'margin-top:6px' }, roleInp));

      // Session picker
      const known = new Set<string>([
        ...(state?.project.knownSessions[stepCfg.agent] ?? []),
        ...(sessionLists[stepCfg.agent] ?? []),
      ]);
      if (state?.project.sessions[stepCfg.agent]) known.add(state.project.sessions[stepCfg.agent]!);
      const sessSel = el('select', { 'aria-label': `Phiên bước ${idx + 1}` }) as HTMLSelectElement;
      sessSel.add(new Option('Phiên mới / mặc định dự án', ''));
      for (const sid of known) sessSel.add(new Option(sid, sid));
      sessSel.value = stepCfg.sessionId;
      sessSel.onchange = () => { stepCfg.sessionId = sessSel.value; };
      const loadSessBtn = el('button', { type: 'button', class: 'ap-small' }, 'Nạp phiên');
      loadSessBtn.onclick = () => void loadSessionsFor(stepCfg.agent);
      box.append(el('div', { class: 'row', style: 'margin-top:6px' }, sessSel, loadSessBtn));

      // Fallback order
      const otherAgents = ALL_AGENTS.filter(a => a !== stepCfg.agent);
      const fbRow = el('div', { class: 'row', style: 'margin-top:6px' }, el('span', { class: 'ap-muted' }, 'Dự phòng:'));
      for (const candFb of otherAgents) {
        const orderIdx = stepCfg.fallback.indexOf(candFb);
        const btn = el(
          'button',
          { type: 'button', class: `ap-small ${orderIdx >= 0 ? 'active' : ''}`, 'data-step-fb': `${idx}:${candFb}` },
          orderIdx >= 0 ? `${orderIdx + 1}. ${AGENT_LABELS[candFb]}` : `+ ${AGENT_LABELS[candFb]}`,
        );
        if (stepCfg.via === 'direct' && !isAgentUsable(candFb)) {
          btn.disabled = true;
        }
        btn.onclick = () => {
          stepsTouchedByUser = true;
          if (orderIdx >= 0) stepCfg.fallback.splice(orderIdx, 1);
          else stepCfg.fallback.push(candFb);
          render();
        };
        fbRow.append(btn);
      }
      box.append(fbRow);
      stepsCard.append(box);
    });

    // 5. Instruction & shared chat
    const textCard = el('div', { class: 'ap-card' });
    const instrInp = el('textarea', {
      id: 'ap-instruction',
      rows: '3',
      placeholder: 'Nhập chỉ dẫn cho agent…',
    }) as HTMLTextAreaElement;
    instrInp.value = instruction;
    instrInp.oninput = () => { instruction = instrInp.value; };

    const chatInp = el('textarea', {
      id: 'ap-shared-chat',
      rows: '2',
      placeholder: 'Đoạn trích hội thoại muốn chia sẻ (tuỳ chọn)…',
    }) as HTMLTextAreaElement;
    chatInp.value = sharedChat;
    chatInp.oninput = () => { sharedChat = chatInp.value; };

    textCard.append(
      el('div', { class: 'ap-field' }, el('label', { for: 'ap-instruction' }, 'Chỉ dẫn'), instrInp),
      el('div', { class: 'ap-field', style: 'margin-top:6px' },
        el('label', { for: 'ap-shared-chat' }, 'Đoạn chat chia sẻ (tuỳ chọn)'),
        chatInp,
        el('div', { class: 'ap-muted' }, 'Chỉ đoạn trích này được gửi cho agent; không có hội thoại nào khác được chia sẻ.'),
      ),
    );

    // 6. Exact Handover Preview
    const previewCard = el('div', { class: 'ap-card', id: 'ap-handover-preview' });
    previewCard.append(
      el('strong', {}, 'Xem trước gói gửi'),
      el('div', { class: 'ap-muted', style: 'margin-top:4px' },
        `Clip: ${src.id} · Revision: r${host.getRevision()} · Khung: [${scope.frames.join(', ')}]`,
      ),
    );
    const thumbRow = el('div', { class: 'ap-thumbs', style: 'margin-top:6px' });
    for (const f of scope.frames) {
      const c = document.createElement('canvas');
      const fRects = scope.regions[f] ?? [];
      const fLocks = scope.protect[f] ?? [];
      renderScopeThumbnail(c, w, h, src.pixels[f - 1], fRects, fLocks);
      thumbRow.append(
        el('div', { class: 'ap-thumb' }, c, el('span', {}, `K${f} (${fRects.length}v/${fLocks.length}k)`)),
      );
    }
    previewCard.append(thumbRow);

    const remembered = host.getRememberedRegions(src.id);
    const remEntries = Object.entries(remembered);
    if (remEntries.length > 0) {
      const remWrap = el('div', { class: 'ap-list', style: 'margin-top:6px' });
      for (const [fStr, list] of remEntries) {
        const fNum = Number(fStr);
        list.forEach((r, rIdx) => {
          const rm = el('button', { type: 'button', class: 'ap-small' }, 'Bỏ');
          rm.onclick = () => {
            host.removeRememberedRegion(src.id, fNum, rIdx);
            syncDefaultScopePreset();
            render();
          };
          remWrap.append(el('div', { class: 'ap-row-item' }, el('span', {}, `Khung ${fNum}: [${r.join(',')}]`), rm));
        });
      }
      previewCard.append(remWrap);
    }

    const unregionedFrames = scope.frames.filter(f => (scope.regions[f]?.length ?? 0) === 0);
    if (unregionedFrames.length > 0) {
      previewCard.append(
        el(
          'div',
          { class: 'ap-warn', 'data-whole-frame-warning': '1', style: 'margin-top:6px' },
          `Cảnh báo: khung ${unregionedFrames.join(', ')} chưa có vùng nhớ — agent có thể sửa toàn bộ khung.`,
        ),
      );
    }

    const totalLocks = Object.values(scope.protect).reduce((n, arr) => n + arr.length, 0);
    if (totalLocks > 0) {
      const clearLockBtn = el('button', { type: 'button', class: 'ap-small' }, 'Xóa khóa');
      clearLockBtn.onclick = () => { host.clearLockedPixels(src.id); render(); };
      previewCard.append(el('div', { class: 'row', style: 'margin-top:6px' }, el('span', { class: 'ap-muted' }, `Pixel đã khóa: ${totalLocks}`), clearLockBtn));
    }

    if (sharedChat.trim()) {
      previewCard.append(el('div', { class: 'ap-muted ap-pre', style: 'margin-top:4px' }, `Chat đính kèm: "${sharedChat.trim()}"`));
    } else {
      previewCard.append(el('div', { class: 'ap-muted', style: 'margin-top:4px' }, 'Chat đính kèm: Không chia sẻ.'));
    }

    const sendBtn = el('button', { type: 'button', class: 'active', id: 'ap-send' }, 'Gửi yêu cầu');
    sendBtn.onclick = () => void submitHandover();

    const out: HTMLElement[] = [
      detectCard,
      cfgCard,
      scopeCard,
      stepsCard,
      textCard,
      previewCard,
    ];
    if (formError) out.push(el('div', { class: 'ap-err ap-pre' }, formError));
    if (formNotice) out.push(el('div', { class: 'ap-muted ap-pre' }, formNotice));
    out.push(sendBtn);
    return out;
  }

  let handingOver = false;
  let unconfirmed: { request: string; id: string } | undefined;
  async function submitHandover(): Promise<void> {
    formError = '';
    formNotice = '';
    const trimmedInstr = instruction.trim();
    if (!trimmedInstr) {
      formError = 'Cần nhập chỉ dẫn cho agent trước khi gửi.';
      render();
      return;
    }
    const invalidDirect = draftSteps.find(s => s.via === 'direct' && !isAgentUsable(s.agent));
    if (invalidDirect) {
      formError = `Agent ${AGENT_LABELS[invalidDirect.agent]} không dùng được ở chế độ Trực tiếp. Hãy chọn agent sẵn sàng hoặc chuyển sang Mã yêu cầu.`;
      render();
      return;
    }
    const src = host.getWork();
    const scope = buildScope();
    const stepsPayload = draftSteps.map(s => ({
      agent: s.agent,
      ...(s.role.trim() ? { role: s.role.trim() } : {}),
      ...(s.model ? { model: s.model } : {}),
      ...(s.sessionId ? { sessionId: s.sessionId } : {}),
      fallback: s.via === 'direct' ? s.fallback.filter(fb => isAgentUsable(fb)) : [...s.fallback],
      via: s.via,
    }));
    if (handingOver) return;
    handingOver = true;
    try {
      if (unconfirmed) {
        // The last answer never came. Ask whether that job exists before sending anything, because it may even have merged by now.
        await refreshProjectState();
        const sent = unconfirmed.id;
        if (state?.jobs.some(j => j.requestId === sent)) {
          unconfirmed = undefined;
          activeTab = 'theo-doi';
          host.setNotice('Yêu cầu trước đã tới cầu nối nên không gửi lại. Muốn chạy thêm lần nữa thì hãy gửi lại từ Giao việc.');
          render();
          return;
        }
      }
      const request = JSON.stringify({
          clipId: src.id,
          expectedRevision: host.getRevision(),
          scope,
          structure,
          mode: workMode,
          receive: receiveMode,
          instruction: trimmedInstr,
          ...(sharedChat.trim() ? { sharedChat: sharedChat.trim() } : {}),
          steps: stepsPayload,
        });
      // The same request keeps its id until the bridge confirms it, so a lost answer followed by a retry is still one job.
      if (unconfirmed?.request !== request) unconfirmed = { request, id: `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}` };
      const res = await api<{ job: Job }>(`/api/projects/${encodeURIComponent(projectId)}/jobs`, {
        method: 'POST',
        body: JSON.stringify({ requestId: unconfirmed.id, ...JSON.parse(request) as object }),
      });
      unconfirmed = undefined;
      activeTab = 'theo-doi';
      await refreshProjectState();
      for (let i = 0; i < res.job.steps.length; i++) {
        const st = res.job.steps[i];
        if (st.via === 'code' && (res.job.mode === 'parallel' || i === 0)) {
          const codeRes = await api<CodeIssueResult>(
            `/api/projects/${encodeURIComponent(projectId)}/steps/${encodeURIComponent(st.id)}/code`,
            { method: 'POST', body: '{}' },
          );
          issuedCodes.set(st.id, codeRes);
        }
      }
      await refreshProjectState();
      activeTab = 'theo-doi';
      render();
    } catch (err) {
      if (err instanceof BridgeHttpError && err.status === 409 && err.details?.clip) {
        host.reload(err.details.clip);
        formError = `Bản nháp vừa đổi lên r${err.details.clip.revision}. Đã tải lại — vui lòng kiểm tra và gửi lại.`;
      } else {
        formError = err instanceof Error ? err.message : String(err);
      }
      render();
    } finally {
      handingOver = false;
    }
  }

  function nextUntriedFallback(step: Step): AgentName | undefined {
    const tried = new Set<AgentName>([step.agent, ...step.attempts.map(a => a.agent)]);
    for (const fb of step.fallback) {
      if (!tried.has(fb)) return fb;
    }
    return undefined;
  }

  function countCandidatePixels(cand: Candidate | undefined): { batches: number; pixels: number } {
    if (!cand) return { batches: 0, pixels: 0 };
    let pixels = 0;
    for (const b of cand.batches) {
      for (const e of b.edits) {
        if (e.op === 'paint') pixels += e.points.length;
        else if (e.op === 'joint' && e.region) {
          pixels += (e.region[2] - e.region[0] + 1) * (e.region[3] - e.region[1] + 1);
        }
      }
    }
    return { batches: cand.batches.length, pixels };
  }

  function prefillFeedbackJob(job: Job, snap: Snapshot | undefined): void {
    if (snap) {
      host.selectClip(snap.clipId);
      host.clearRememberedRegions(snap.clipId);
      for (const [fStr, rects] of Object.entries(snap.scope.regions)) {
        for (const r of rects) host.addRememberedRegion(Number(fStr), r, snap.clipId);
      }
      // Locks of the first request still hold, together with any the owner added since.
      for (const [fStr, pixels] of Object.entries(snap.scope.protect)) host.addLockedPixels(snap.clipId, Number(fStr), pixels);
      scopePresetManual = true;
      scopePreset = 'custom';
      customFrames = new Set(snap.scope.frames);
      structure = snap.structure;
    }
    workMode = job.mode;
    receiveMode = job.receive;
    stepsTouchedByUser = true;
    draftSteps = job.steps.map(s => ({
      agent: s.agent,
      role: s.role ?? '',
      model: s.model ?? '',
      sessionId: s.sessionId ?? '',
      fallback: [...s.fallback],
      via: s.via,
    }));
    instruction = '';
    activeTab = 'giao-viec';
    formNotice = `Đang góp ý tiếp trên phạm vi công việc ${job.id}.`;
    render();
  }

  function renderTheoDoi(): HTMLElement[] {
    const out: HTMLElement[] = [];
    const jobs = [...(state?.jobs ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    if (jobs.length === 0) {
      out.push(el('div', { class: 'ap-card' }, el('div', { class: 'ap-muted' }, 'Chưa có yêu cầu nào trong dự án.')));
    }

    for (const job of jobs) {
      const snap = getSnapshot(job.snapshotId);
      const card = el('div', { class: 'ap-card', 'data-job-id': job.id });
      const head = el(
        'div',
        { class: 'row' },
        el('strong', {}, snap?.clipId ?? job.snapshotId),
        el('span', { class: stateBadgeClass(job.state) }, formatRunState(job.state)),
      );
      if (snap && snap.clipId !== host.getSource().id) {
        const jumpBtn = el('button', { type: 'button', class: 'ap-small push' }, 'Mở clip');
        jumpBtn.onclick = () => { host.selectClip(snap.clipId); render(); };
        head.append(jumpBtn);
      }
      card.append(
        head,
        el('div', { class: 'ap-muted', style: 'margin-top:4px' },
          `${job.id} · ${formatWorkMode(job.mode)} · ${formatReceiveMode(job.receive)} · ${formatStructure(snap?.structure ?? 'sync')}`,
        ),
        el('div', { class: 'ap-pre', style: 'margin-top:4px' }, job.instruction),
      );

      if (job.reasonCode) {
        card.append(el('div', { class: 'ap-warn', 'data-job-reason': job.reasonCode, style: 'margin-top:4px' },
          `${formatReasonPhrase(job.reasonCode, job.reasonCode)}. Bản nháp của bạn và đề xuất vẫn còn, hãy mở "Xem đề xuất" để quyết định.`));
      }

      for (const step of job.steps) {
        const cand = getCandidate(step.candidateId);
        const stats = countCandidatePixels(cand);
        const stepBox = el('div', { class: 'ap-card', style: 'margin-top:6px' });
        stepBox.append(
          el('div', { class: 'row' },
            el('strong', {}, `${AGENT_LABELS[step.agent]}${step.role ? ` (${step.role})` : ''}${step.model ? ` · ${step.model}` : ''}`),
            el('span', { class: stateBadgeClass(step.state) }, formatRunState(step.state)),
          ),
          el('div', { class: 'num', style: 'margin-top:4px' },
            cand?.frames !== undefined
              ? `${cand.frames.length} khung tự do · ${formatCandidateState(cand.state)}`
              : `${stats.batches} lô, ${stats.pixels} px · ${formatCandidateState(cand?.state ?? 'receiving')}`,
          ),
        );
        if (step.fallback.length > 0) {
          stepBox.append(el('div', { class: 'ap-muted' }, `Dự phòng: ${step.fallback.map(a => AGENT_LABELS[a]).join(' → ')}`));
        }

        // Attempts & fallback history + live thinking timer + unreadable count + progress text
        step.attempts.forEach((att, idx) => {
          if (idx > 0) {
            const prevAtt = step.attempts[idx - 1];
            if (prevAtt.state === 'failed') {
              const fbReason = describeAttemptIssue(prevAtt) || 'lượt trước thất bại';
              stepBox.append(
                el(
                  'div',
                  { class: 'ap-warn', 'data-fallback-reason': prevAtt.reasonCode ?? '', style: 'margin-top:4px' },
                  `đã chuyển sang agent dự phòng vì ${fbReason} (${AGENT_LABELS[att.agent]})`,
                ),
              );
            }
          }
          const issueText = describeAttemptIssue(att);
          const attRow = el('div', { class: 'ap-muted ap-pre', style: 'margin-top:4px' },
            `Lượt #${idx + 1}: ${AGENT_LABELS[att.agent]} · ${formatRunState(att.state)}${issueText ? ` (${issueText})` : ''}`,
          );
          stepBox.append(attRow);
          if (att.state === 'running') {
            stepBox.append(
              el('div', { class: 'ap-muted', 'data-activity-attempt': att.id, style: 'margin-top:2px' }, formatActivityLine(att.id)),
            );
          }
          if ((att.unreadableLines ?? 0) > 0) {
            stepBox.append(
              el('div', { class: 'ap-warn', 'data-unreadable-count': String(att.unreadableLines), style: 'margin-top:2px' },
                `Dòng không đọc được: ${att.unreadableLines}`,
              ),
            );
          }
          if ((att.rejectedBatches ?? 0) > 0) {
            stepBox.append(
              el('div', { class: 'ap-warn', 'data-rejected-count': String(att.rejectedBatches), style: 'margin-top:2px' },
                `${att.rejectedBatches} đề xuất bị từ chối${att.rejection ? `. Lần cuối: ${att.rejection}` : ' vì ngoài phạm vi, chạm pixel khóa hoặc sai lệnh'}`,
              ),
            );
          }
          if (att.progress) {
            stepBox.append(el('div', { class: 'ap-code', style: 'margin-top:2px' }, `Tiến độ chữ:\n${att.progress}`));
          }
        });

        // Manual code section
        if (step.via === 'code') {
          const manualBox = el('div', { class: 'ap-card', style: 'margin-top:6px' });
          manualBox.append(el('strong', {}, 'Chuyển giao thủ công'));
          const last = step.attempts.at(-1), mine = issuedCodes.get(step.id);
          // A refused attempt ends its code, and so does a newer code from another window.
          const issued = last?.id === mine?.attemptId && last?.state !== 'failed' && last?.state !== 'cancelled' ? mine : undefined;
          if (issued) {
            const fetchCmd = `node scripts/studio-bridge.ts fetch ${issued.code}`;
            const submitCmd = `node scripts/studio-bridge.ts submit ${issued.code} <file>`;
            const copyCode = el('button', { type: 'button', class: 'ap-small' }, 'Chép mã');
            copyCode.onclick = () => void navigator.clipboard?.writeText(issued.code);
            const copyFetch = el('button', { type: 'button', class: 'ap-small' }, 'Chép fetch');
            copyFetch.onclick = () => void navigator.clipboard?.writeText(fetchCmd);
            const copySubmit = el('button', { type: 'button', class: 'ap-small' }, 'Chép submit');
            copySubmit.onclick = () => void navigator.clipboard?.writeText(submitCmd);
            manualBox.append(
              el('div', { class: 'ap-code', style: 'margin-top:4px' }, issued.code),
              el('div', { class: 'ap-code', style: 'margin-top:4px' }, fetchCmd),
              el('div', { class: 'ap-code', style: 'margin-top:4px' }, submitCmd),
              el('div', { class: 'row', style: 'margin-top:4px' }, copyCode, copyFetch, copySubmit),
            );
          } else if (step.state === 'waiting-owner' || step.state === 'running') {
            const issueBtn = el('button', { type: 'button', class: 'ap-small', style: 'margin-top:4px' }, 'Cấp mã yêu cầu');
            issueBtn.onclick = async () => {
              const codeRes = await api<CodeIssueResult>(
                `/api/projects/${encodeURIComponent(projectId)}/steps/${encodeURIComponent(step.id)}/code`,
                { method: 'POST', body: '{}' },
              );
              issuedCodes.set(step.id, codeRes);
              await refreshProjectState();
              render();
            };
            manualBox.append(el('div', {}, issueBtn));
          }
          const nextFb = step.state === 'waiting-owner' ? nextUntriedFallback(step) : undefined;
          if (nextFb) {
            const fbLabel = AGENT_LABELS[nextFb];
            if (fallbackConfirmStepId === step.id) {
              const confirmBtn = el('button', { type: 'button', class: 'ap-small active', 'data-step-fallback-confirm': step.id }, 'Xác nhận chuyển');
              confirmBtn.disabled = fallbackBusyStepId === step.id;
              confirmBtn.onclick = async () => {
                if (fallbackBusyStepId === step.id) return;
                fallbackBusyStepId = step.id;
                fallbackErrors.delete(step.id);
                render();
                try {
                  await api<{ job: Job }>(
                    `/api/projects/${encodeURIComponent(projectId)}/steps/${encodeURIComponent(step.id)}/fallback`,
                    { method: 'POST' },
                  );
                  issuedCodes.delete(step.id);
                  fallbackConfirmStepId = '';
                  await refreshProjectState();
                } catch (err) {
                  fallbackErrors.set(step.id, err instanceof Error ? err.message : String(err));
                } finally {
                  fallbackBusyStepId = '';
                  render();
                }
              };
              const cancelConfirmBtn = el('button', { type: 'button', class: 'ap-small' }, 'Thôi');
              cancelConfirmBtn.disabled = fallbackBusyStepId === step.id;
              cancelConfirmBtn.onclick = () => {
                fallbackConfirmStepId = '';
                fallbackErrors.delete(step.id);
                render();
              };
              manualBox.append(
                el('div', { class: 'ap-warn', style: 'margin-top:6px' }, `Mã yêu cầu cũ sẽ ngừng hoạt động. Chuyển sang ${fbLabel}?`),
                el('div', { class: 'row', style: 'margin-top:4px' }, confirmBtn, cancelConfirmBtn),
              );
            } else {
              const fbBtn = el('button', { type: 'button', class: 'ap-small', style: 'margin-top:6px', 'data-step-fallback': step.id }, `Chuyển sang ${fbLabel}`);
              fbBtn.onclick = () => {
                fallbackConfirmStepId = step.id;
                fallbackErrors.delete(step.id);
                render();
              };
              manualBox.append(el('div', {}, fbBtn));
            }
          }
          const fbErr = fallbackErrors.get(step.id);
          if (fbErr) {
            manualBox.append(el('div', { class: 'ap-err ap-pre', style: 'margin-top:4px' }, fbErr));
          }
          stepBox.append(manualBox);
        }

        if (cand && (cand.batches.length > 0 || (cand.frames && cand.frames.length > 0)) && job.mode !== 'parallel') {
          const viewBtn = el('button', { type: 'button', class: 'ap-small', style: 'margin-top:6px' }, 'Xem đề xuất');
          viewBtn.onclick = () => void openReviewForTarget(cand.id);
          stepBox.append(viewBtn);
        }

        card.append(stepBox);
      }

      const actRow = el('div', { class: 'row', style: 'margin-top:8px' });
      const activeJob = job.state === 'waiting' || job.state === 'running' || job.state === 'waiting-owner';
      if (activeJob) {
        const cancelBtn = el('button', { type: 'button', class: 'ap-small' }, 'Hủy');
        cancelBtn.onclick = async () => {
          await api(`/api/projects/${encodeURIComponent(projectId)}/jobs/${encodeURIComponent(job.id)}/cancel`, {
            method: 'POST',
            body: '{}',
          });
          await refreshProjectState();
          if (activeTarget) await recomputeOpenPlanIfNeeded('', false);
          render();
        };
        actRow.append(cancelBtn);
      }
      if (job.receive === 'live' && activeJob) {
        const paused = pausedLiveJobs.has(job.id);
        const pauseBtn = el('button', { type: 'button', class: 'ap-small' }, paused ? 'Tiếp tục nhận' : 'Dừng nhận');
        pauseBtn.onclick = () => {
          if (paused) pausedLiveJobs.delete(job.id);
          else {
            pausedLiveJobs.add(job.id);
            host.setPreview(undefined);
          }
          render();
        };
        actRow.append(pauseBtn);
      }
      const fbBtn = el('button', { type: 'button', class: 'ap-small' }, 'Góp ý');
      fbBtn.onclick = () => prefillFeedbackJob(job, snap);
      actRow.append(fbBtn);

      if (job.mode === 'parallel') {
        const composeBtn = el('button', { type: 'button', class: 'ap-small active' }, 'Ghép phương án');
        composeBtn.onclick = () => {
          composeJobId = job.id;
          composeInitJobId = job.id;
          composeBaseId = job.steps[0]?.candidateId ?? '';
          composePieces = job.steps.slice(1).map((s, i) => ({
            candidateId: s.candidateId,
            framesText: i === 0 ? '3-4' : '5',
            regionKey: 'all-remembered',
            customRect: '',
          }));
          activeTab = 'ghep';
          render();
        };
        actRow.append(composeBtn);
      }
      card.append(actRow);
      out.push(card);
    }

    // Manual code verification / submission box
    const codeBox = el('div', { class: 'ap-card' });
    const codeInp = el('input', {
      type: 'text',
      id: 'ap-manual-code',
      placeholder: 'Nhập mã yêu cầu…',
    }) as HTMLInputElement;
    codeInp.value = manualCodeInput;
    codeInp.oninput = () => { manualCodeInput = codeInp.value; };

    const jsonlInp = el('textarea', {
      id: 'ap-manual-submit',
      rows: '2',
      placeholder: 'Dán các dòng JSONL để nộp (tuỳ chọn)…',
    }) as HTMLTextAreaElement;
    jsonlInp.value = manualSubmitText;
    jsonlInp.oninput = () => { manualSubmitText = jsonlInp.value; };

    const fetchBtn = el('button', { type: 'button', class: 'ap-small', id: 'ap-code-fetch' }, 'Lấy gói theo mã');
    fetchBtn.onclick = async () => {
      manualError = '';
      manualStatus = '';
      manualFetchInfo = undefined;
      try {
        const res = await fetch('/api/codes/fetch', {
          method: 'POST',
          headers: { Authorization: `Bearer ${manualCodeInput.trim()}`, 'content-type': 'application/json' },
          body: '{}',
        });
        const data = (await res.json()) as CodeFetchResult & ApiErrorPayload;
        if (!res.ok) throw Error(data.error ?? `Lỗi ${res.status}`);
        manualFetchInfo = data;
        manualStatus = `Đã đọc gói cho ${data.clipId} (${data.jobId}).`;
      } catch (err) {
        manualError = err instanceof Error ? err.message : String(err);
      }
      render();
    };

    const submitBtn = el('button', { type: 'button', class: 'ap-small', id: 'ap-code-submit' }, 'Nộp kết quả');
    submitBtn.onclick = async () => {
      manualError = '';
      manualStatus = '';
      try {
        const res = await fetch('/api/codes/submit', {
          method: 'POST',
          headers: { Authorization: `Bearer ${manualCodeInput.trim()}`, 'content-type': 'application/json' },
          body: JSON.stringify({ text: manualSubmitText }),
        });
        const data = (await res.json()) as CodeSubmitResult & ApiErrorPayload;
        if (!res.ok) throw Error(data.error ?? `Lỗi ${res.status}`);
        manualStatus = `Đã nhận ${data.acceptedLines} dòng (${data.held} giữ, ${data.duplicate} trùng, ${data.rejected} từ chối, ${data.quarantined} cách ly) · ${formatCandidateState(data.candidateState)}.`;
        await refreshProjectState();
      } catch (err) {
        manualError = err instanceof Error ? err.message : String(err);
      }
      render();
    };

    codeBox.append(
      el('strong', {}, 'Kiểm / nộp mã thủ công'),
      el('div', { class: 'ap-field', style: 'margin-top:6px' }, codeInp),
      el('div', { class: 'ap-field', style: 'margin-top:6px' }, jsonlInp),
      el('div', { class: 'row', style: 'margin-top:6px' }, fetchBtn, submitBtn),
      manualError ? el('div', { class: 'ap-err ap-pre', id: 'ap-manual-error', style: 'margin-top:4px' }, manualError) : '',
      manualStatus ? el('div', { class: 'ap-muted ap-pre', style: 'margin-top:4px' }, manualStatus) : '',
      manualFetchInfo ? el('div', { class: 'ap-code', style: 'margin-top:4px' }, manualFetchInfo.prompt.slice(0, 260) + '…') : '',
    );
    out.push(codeBox);
    return out;
  }

  function renderStoredVariantsCard(): HTMLElement | undefined {
    if (storedVariants.length === 0) return undefined;
    const card = el('div', { class: 'ap-card', id: 'ap-stored-variants' });
    card.append(el('strong', {}, `Biến thể tự do đã lưu (${storedVariants.length})`));
    const list = el('div', { class: 'ap-list', style: 'margin-top:6px' });
    for (const v of storedVariants) {
      const snap = getSnapshot(v.snapshotId);
      const src = host.getSourceById(v.clipId);
      const row = el('div', { class: 'ap-row-item', style: 'flex-wrap:wrap' });
      row.append(
        el('div', {},
          el('strong', {}, `${v.clipId} · ${v.id}`),
          el('div', { class: 'ap-muted' }, `${v.frames.length} khung · ${v.motion.duration} ms · [${v.phases.map(p => p ?? '—').join(', ')}]`),
        ),
      );
      const btns = el('div', { class: 'row' });
      if (src && snap) {
        const dlPng = el('button', { type: 'button', class: 'ap-small', 'data-variant-png': v.id }, 'Tải .sheet.png');
        dlPng.onclick = () => downloadFreeVariantSheet(src, withBatches(snap, getCandidate(v.candidateId) ?? { batches: [] }), v.frames, v.motion, v.id);
        btns.append(dlPng);
      }
      const dlJson = el('button', { type: 'button', class: 'ap-small', 'data-variant-json': v.id }, 'Tải .motion.json');
      dlJson.onclick = () => {
        const blob = new Blob([JSON.stringify(v.motion, null, 2)], { type: 'application/json' });
        downloadBlob(blob, `${v.clipId.replace('/', '-')}-${v.id}.motion.json`);
      };
      btns.append(dlJson);
      row.append(btns);
      list.append(row);
    }
    card.append(list);
    return card;
  }

  function renderFreeVariantReview(variant: FreeVariantPreview): HTMLElement[] {
    const out: HTMLElement[] = [];
    const cand = getCandidate(variant.candidateId);
    const snap = getSnapshot(variant.snapshotId);
    const src = snap ? host.getSourceById(snap.clipId) : undefined;
    if (!cand || !snap || !src) return out;

    const free = freeState(src, withBatches(snap, cand), variant.frames);
    const [w, h] = src.motion.canvas;
    const liveLocked = isTargetLive(variant.candidateId);

    out.push(
      el('div', { class: 'ap-card' },
        el('div', { class: 'num' },
          `Biến thể tự do r${variant.revision} · ${variant.frames.length} khung · Tổng ${variant.motion.duration} ms · ${formatCandidateState(cand.state)}`,
        ),
        el('div', { class: 'ap-muted', style: 'margin-top:4px' },
          'Chấp nhận cả biến thể sẽ lưu riêng vào danh sách biến thể tải xuống (không ghi đè nháp T14). Muốn ghép pixel vào nháp hiện tại, chọn cặp khung & vùng bên dưới.',
        ),
      ),
    );

    // Phase alignment against current clip frames
    const basePhases = src.motion.frames.map(f => ({
      ms: f.ms,
      phase: (f as { phase?: string }).phase,
    }));
    const varPhases = variant.frames.map(f => ({ ms: f.ms, phase: f.phase }));
    const aligned = alignByPhase(basePhases, varPhases);

    let manualMap = freeSinglePairs.get(variant.candidateId);
    if (!manualMap) {
      manualMap = new Map<number, number | undefined>();
      freeSinglePairs.set(variant.candidateId, manualMap);
    }

    const usedVarFrames = new Set<number>();
    const alignCard = el('div', { class: 'ap-card', id: 'ap-free-align' });
    alignCard.append(el('strong', {}, 'So sánh theo pha & Ghép cặp khung'));
    for (let i = 0; i < src.motion.count; i++) {
      const fNum = i + 1;
      const autoMatch = aligned[i];
      const chosen = manualMap.has(fNum) ? manualMap.get(fNum) : autoMatch; // undefined in the map means "skip this frame"
      if (chosen !== undefined) usedVarFrames.add(chosen);

      const cBase = document.createElement('canvas');
      renderPixelsToCanvas(cBase, w, h, host.getWork().pixels[i]);
      const cVar = document.createElement('canvas');
      if (chosen !== undefined && free.pixels[chosen - 1]) {
        renderPixelsToCanvas(cVar, w, h, free.pixels[chosen - 1]);
      } else {
        cVar.width = w;
        cVar.height = h;
      }

      const pairSel = el('select', { class: 'ap-small', 'data-free-pair': String(fNum) }) as HTMLSelectElement;
      pairSel.add(new Option('-- Bỏ qua --', ''));
      for (let j = 1; j <= free.pixels.length; j++) {
        const ph = varPhases[j - 1]?.phase ?? '';
        pairSel.add(new Option(`K${j}${ph ? ' (' + ph + ')' : ''}`, String(j)));
      }
      pairSel.value = chosen !== undefined ? String(chosen) : '';
      pairSel.onchange = () => {
        if (pairSel.value) manualMap!.set(fNum, Number(pairSel.value));
        else manualMap!.set(fNum, undefined);
        render();
      };

      alignCard.append(
        el('div', { class: 'ap-row-item', style: 'margin-top:6px;flex-wrap:wrap' },
          el('div', { class: 'ap-thumb' }, cBase, el('span', {}, `Gốc K${fNum} · ${basePhases[i]?.phase ?? 'không pha'}`)),
          el('div', { class: 'ap-thumb' }, cVar, el('span', {}, chosen ? `Đề xuất K${chosen}` : 'Chưa khớp pha')),
          autoMatch === undefined && !manualMap.has(fNum)
            ? el('span', { class: 'ap-badge warn', 'data-unmatched-base': String(fNum) }, 'Chưa khớp pha')
            : '',
          pairSel,
        ),
      );
    }

    // Also flag any unmatched frames from the free candidate (e.g. extra phases like frame 10)
    const unmatchedExtra: number[] = [];
    for (let j = 1; j <= free.pixels.length; j++) {
      if (!usedVarFrames.has(j)) unmatchedExtra.push(j);
    }
    if (unmatchedExtra.length > 0) {
      const extraRow = el('div', { class: 'ap-thumbs', style: 'margin-top:8px' });
      for (const j of unmatchedExtra) {
        const cExtra = document.createElement('canvas');
        renderPixelsToCanvas(cExtra, w, h, free.pixels[j - 1]);
        extraRow.append(
          el('div', { class: 'ap-thumb' },
            cExtra,
            el('span', { class: 'ap-badge warn', 'data-unmatched-free': String(j) }, `K${j} (${varPhases[j - 1]?.phase ?? '—'}) · Chưa khớp pha`),
          ),
        );
      }
      alignCard.append(
        el('div', { class: 'ap-warn', style: 'margin-top:8px' }, `Khung biến thể chưa khớp với clip nền: ${unmatchedExtra.map(j => `K${j}`).join(', ')}`),
        extraRow,
      );
    }

    // Region take via real API (/merge/preview with { candidateId, pairs, regions })
    const remembered = host.getRememberedRegions(snap.clipId);
    const regSel = el('select', { class: 'ap-small', id: 'ap-free-region-sel' }) as HTMLSelectElement;
    regSel.add(new Option('Theo vùng đã nhớ của khung', 'all-remembered'));
    regSel.add(new Option('Toàn khung', 'full'));
    for (const [fStr, list] of Object.entries(remembered)) {
      list.forEach((r, rIdx) => regSel.add(new Option(`Khung ${fStr}: [${r.join(',')}]`, `r:${fStr}:${rIdx}`)));
    }
    regSel.add(new Option('Nhập tọa độ l,t,r,b', 'custom'));
    regSel.value = freeSingleRegionKey;
    regSel.onchange = () => { freeSingleRegionKey = regSel.value; render(); };

    const takeRegionBtn = el('button', { type: 'button', class: 'ap-small', id: 'ap-free-take-region' }, 'Xem diff & nhận vùng theo cặp khung');
    takeRegionBtn.onclick = () => {
      reviewError = '';
      const allowedSet = new Set(snap.scope.frames);
      const pairs: [number, number][] = [];
      for (let i = 0; i < src.motion.count; i++) {
        const fNum = i + 1;
        if (!allowedSet.has(fNum)) continue;
        const targetF = manualMap!.has(fNum) ? manualMap!.get(fNum) : aligned[i];
        if (targetF !== undefined) pairs.push([fNum, targetF]);
      }
      if (pairs.length === 0) {
        reviewError = 'Cần ghép ít nhất một cặp khung trong phạm vi để nhận vùng.';
        render();
        return;
      }

      let regions: Rect[] | PerFrame<Rect[]>;
      if (freeSingleRegionKey === 'full') {
        regions = [[0, 0, w - 1, h - 1]];
      } else if (freeSingleRegionKey.startsWith('r:')) {
        const [, fStr, idxStr] = freeSingleRegionKey.split(':');
        const found = remembered[Number(fStr)]?.[Number(idxStr)];
        if (!found) {
          reviewError = 'Không tìm thấy vùng đã chọn.';
          render();
          return;
        }
        regions = [[...found] as Rect];
      } else if (freeSingleRegionKey === 'custom') {
        const rect = parseRectText(freeSingleCustomRect, w, h);
        if (!rect) {
          reviewError = 'Tọa độ vùng không hợp lệ (l,t,r,b).';
          render();
          return;
        }
        regions = [rect];
      } else {
        const hasAnyRemembered = Object.keys(remembered).length > 0;
        if (hasAnyRemembered) {
          const perFrame: PerFrame<Rect[]> = {};
          const filteredPairs: [number, number][] = [];
          for (const [bf, ff] of pairs) {
            const rects = remembered[bf];
            if (rects && rects.length > 0) {
              perFrame[bf] = rects.map(r => [...r] as Rect);
              filteredPairs.push([bf, ff]);
            }
          }
          if (filteredPairs.length === 0) {
            reviewError = 'Các khung đã ghép chưa có vùng nhớ nào.';
            render();
            return;
          }
          pairs.splice(0, pairs.length, ...filteredPairs);
          regions = perFrame;
        } else {
          regions = [[0, 0, w - 1, h - 1]];
        }
      }

      const target: FreeRegionTarget = { candidateId: variant.candidateId, pairs, regions };
      void openReviewForTarget(target, false);
    };

    alignCard.append(el('div', { class: 'row', style: 'margin-top:8px' }, regSel, takeRegionBtn));
    if (freeSingleRegionKey === 'custom') {
      const rectInp = el('input', { type: 'text', id: 'ap-free-custom-rect', placeholder: 'l,t,r,b' }) as HTMLInputElement;
      rectInp.value = freeSingleCustomRect;
      rectInp.oninput = () => { freeSingleCustomRect = rectInp.value; };
      alignCard.append(el('div', { class: 'ap-field', style: 'margin-top:4px' }, rectInp));
    }
    out.push(alignCard);

    if (liveLocked) {
      out.push(el('div', { class: 'ap-warn' }, 'Ứng viên đang chạy trực tiếp — chờ xong hoặc Hủy công việc trước khi chốt.'));
    }

    const btnRow = el('div', { class: 'row' });
    const acceptVariantBtn = el(
      'button',
      { type: 'button', class: 'active', id: 'ap-accept' },
      liveLocked ? 'Chấp nhận (chờ xong hoặc Hủy)' : 'Chấp nhận cả biến thể',
    );
    acceptVariantBtn.disabled = liveLocked || planNeedsReconfirm;
    acceptVariantBtn.onclick = () => void submitAccept(variant.candidateId, variant.revision, { take: 'clean' });
    btnRow.append(acceptVariantBtn);

    const rejectBtn = el(
      'button',
      { type: 'button', id: 'ap-reject' },
      liveLocked ? 'Từ chối (chờ xong hoặc Hủy)' : 'Từ chối',
    );
    rejectBtn.disabled = liveLocked;
    rejectBtn.onclick = () => void submitReject(variant.candidateId);
    btnRow.append(rejectBtn);

    const dlBtn = el('button', { type: 'button', class: 'ap-small' }, 'Tải thử .sheet.png');
    dlBtn.onclick = () => downloadFreeVariantSheet(src, withBatches(snap, cand), variant.frames, variant.motion, variant.candidateId);
    btnRow.append(dlBtn);

    out.push(btnRow);
    return out;
  }

  async function submitAccept(target: PreviewTarget, expectedRevision: number, decision: Decision): Promise<void> {
    reviewError = '';
    if (!activePlanKey) {
      await recomputeOpenPlanIfNeeded('Thiếu planKey xem trước — đã tính lại, vui lòng xem lại trước khi Chấp nhận.');
      return;
    }
    try {
      const payload: Record<string, unknown> = {
        ...buildPreviewPayload(target),
        revision: expectedRevision,
        decision,
        planKey: activePlanKey,
      };
      const res = await api<AcceptResult>(`/api/projects/${encodeURIComponent(projectId)}/merge/accept`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      clearActivePreview();
      if (res.kind === 'merge') {
        host.reload(res.clip);
        host.setNotice(`Đã chấp nhận đề xuất vào nháp (r${res.clip.revision}).`);
      } else {
        host.setNotice(`Đã lưu biến thể tự do ${res.variant.id} (${res.variant.frames.length} khung).`);
      }
      await refreshProjectState();
      render();
    } catch (err) {
      if (err instanceof BridgeHttpError && err.status === 409) {
        if (err.details?.clip) host.reload(err.details.clip);
        const built = buildProposalForTarget(target), { plan, variant, planKey } = err.details ?? {};
        const fresh: PreviewResult | undefined = !planKey ? undefined : plan ? { kind: 'merge', plan, planKey } : variant ? { kind: 'free', variant, planKey } : undefined;
        if (fresh && built) {
          if (!applyPreviewResult(target, fresh, built)) return;
          planNeedsReconfirm = true;
          syncPreviewOverlay();
        } else {
          await recomputeOpenPlanIfNeeded('Bản nháp hoặc đề xuất đã thay đổi — vui lòng xem lại trước khi Chấp nhận.');
        }
        reviewError = 'Bản nháp hoặc đề xuất đã thay đổi khi chấp nhận — đã cập nhật kế hoạch mới, vui lòng xem lại trước khi Chấp nhận.';
      } else {
        reviewError = err instanceof Error ? err.message : String(err);
      }
      render();
    }
  }

  async function submitReject(candId: string): Promise<void> {
    reviewError = '';
    try {
      await api(`/api/projects/${encodeURIComponent(projectId)}/candidates/${encodeURIComponent(candId)}/reject`, {
        method: 'POST',
        body: '{}',
      });
      clearActivePreview();
      await refreshProjectState();
      render();
    } catch (err) {
      reviewError = err instanceof Error ? err.message : String(err);
      render();
    }
  }

  function renderXemDeXuat(): HTMLElement[] {
    const out: HTMLElement[] = [];
    const usableCands = (state?.candidates ?? []).filter(
      c => c.state !== 'rejected' && (c.batches.length > 0 || (c.frames !== undefined && c.frames.length > 0)),
    );

    const pickerCard = el('div', { class: 'ap-card' });
    const candSel = el('select', { id: 'ap-cand-select' }) as HTMLSelectElement;
    candSel.add(new Option('-- Chọn đề xuất --', ''));
    for (const c of usableCands) {
      const snap = getSnapshot(c.snapshotId);
      const job = getJobForCandidate(c.id);
      const detail = c.frames !== undefined ? `${c.frames.length} khung tự do` : `${c.batches.length} lô`;
      const label = `${snap?.clipId ?? c.snapshotId} · ${c.id} (${formatCandidateState(c.state)}, ${detail}${job ? ', ' + formatWorkMode(job.mode) : ''})`;
      candSel.add(new Option(label, c.id));
    }
    if (typeof activeTarget === 'string') candSel.value = activeTarget;
    else if (activeTarget && isFreeRegionTarget(activeTarget)) candSel.value = activeTarget.candidateId;

    candSel.onchange = () => {
      if (candSel.value) void openReviewForTarget(candSel.value, false);
      else {
        clearActivePreview();
        render();
      }
    };
    pickerCard.append(el('div', { class: 'ap-field' }, el('label', { for: 'ap-cand-select' }, 'Ứng viên đề xuất'), candSel));
    if (activeTarget && typeof activeTarget === 'object') {
      const badgeLabel = isFreeRegionTarget(activeTarget)
        ? `Đang xem ghép vùng từ biến thể tự do (${activeTarget.pairs.length} cặp khung)`
        : `Đang xem bản ghép (${activeTarget.pieces.length} mảnh)`;
      pickerCard.append(el('div', { class: 'ap-badge', style: 'margin-top:6px' }, badgeLabel));
    }
    out.push(pickerCard);

    if (reviewError) out.push(el('div', { class: 'ap-err ap-pre', id: 'ap-review-error' }, reviewError));

    if (planNeedsReconfirm) {
      const warnCard = el('div', { class: 'ap-card', id: 'ap-reconfirm-card' });
      const ackBtn = el('button', { type: 'button', class: 'ap-small active', id: 'ap-ack-recompute', style: 'margin-top:6px' }, 'Đã xem lại bản tính mới');
      ackBtn.onclick = () => { planNeedsReconfirm = false; reviewError = ''; render(); };
      const revShown = activePlan?.revision ?? activeVariantPreview?.revision ?? host.getRevision();
      warnCard.append(
        el('div', { class: 'ap-warn' }, `Phiên bản clip hoặc đề xuất đã chuyển sang r${revShown}. Đã tính lại — hãy xem lại trước khi Chấp nhận.`),
        ackBtn,
      );
      out.push(warnCard);
    }

    if (activeVariantPreview && activeTarget) {
      out.push(...renderFreeVariantReview(activeVariantPreview));
      const storedCard = renderStoredVariantsCard();
      if (storedCard) out.push(storedCard);
      return out;
    }

    if (!activePlan || !activeTarget) {
      out.push(el('div', { class: 'ap-card' }, el('div', { class: 'ap-muted' }, 'Chưa chọn đề xuất nào để xem.')));
      const storedCard = renderStoredVariantsCard();
      if (storedCard) out.push(storedCard);
      return out;
    }

    // Layer toggles
    const toggleCard = el('div', { class: 'ap-card' });
    const makeChk = (id: string, label: string, checked: boolean, onChange: (v: boolean) => void) => {
      const inp = el('input', { type: 'checkbox', id }) as HTMLInputElement;
      inp.checked = checked;
      inp.onchange = () => { onChange(inp.checked); syncPreviewOverlay(); };
      return el('label', {}, inp, ' ', label);
    };
    toggleCard.append(
      el('div', { class: 'row' },
        makeChk('ap-show-overlay', 'Lớp đề xuất', showOverlay, v => { showOverlay = v; }),
        makeChk('ap-show-changed', 'Pixel đổi', showChanged, v => { showChanged = v; }),
        makeChk('ap-show-locked', 'Pixel khóa', showLocked, v => { showLocked = v; }),
        makeChk('ap-show-conflict', 'Xung đột', showConflict, v => { showConflict = v; }),
      ),
      el('div', { class: 'row', style: 'margin-top:6px' },
        (() => {
          const inp = el('input', { type: 'checkbox', id: 'ap-only-selected' }) as HTMLInputElement;
          inp.checked = onlySelectedRegion;
          inp.onchange = () => { onlySelectedRegion = inp.checked; render(); };
          return el('label', {}, inp, ' Chỉ nhận vùng đang chọn');
        })(),
      ),
    );
    out.push(toggleCard);

    // Technical summary
    const cleanPx = activePlan.pixels.filter(p => p.verdict === 'clean').length;
    const conflictPx = activePlan.pixels.filter(p => p.verdict === 'conflict');
    const protectedPx = activePlan.pixels.filter(p => p.verdict === 'protected');
    const conflictJoints = activePlan.joints.filter(j => j.verdict === 'conflict');
    const conflictTimes = activePlan.times.filter(t => t.verdict === 'conflict');

    const summaryCard = el('div', { class: 'ap-card' });
    summaryCard.append(
      el('div', { class: 'num' },
        `r${activePlan.revision} · ${cleanPx} px sạch · ${conflictPx.length} xung đột · ${protectedPx.length} khóa · ${activePlan.joints.length} khớp · ${activePlan.times.length} nhịp`,
      ),
    );
    out.push(summaryCard);

    // Joint changes list
    if (activePlan.joints.length > 0) {
      const jCard = el('div', { class: 'ap-card' }, el('strong', {}, 'Thay đổi khớp'));
      const jList = el('div', { class: 'ap-list', style: 'margin-top:6px' });
      for (const j of activePlan.joints) {
        const key = `${j.frame}:joint:${j.name}`;
        const row = el('div', { class: 'ap-row-item' });
        row.append(el('span', {}, `K${j.frame} ${j.name}: [${j.owner.join(',')}] → [${j.proposal.join(',')}] (${formatVerdict(j.verdict)})`));
        if (j.verdict === 'conflict') {
          const sel = el('select', { class: 'ap-small' }) as HTMLSelectElement;
          sel.add(new Option('Giữ của tôi', 'owner'));
          sel.add(new Option('Lấy đề xuất', 'proposal'));
          sel.value = resolvedConflicts.has(key) ? 'proposal' : 'owner';
          sel.onchange = () => {
            if (sel.value === 'proposal') resolvedConflicts.add(key);
            else resolvedConflicts.delete(key);
          };
          row.append(sel);
        }
        jList.append(row);
      }
      jCard.append(jList);
      out.push(jCard);
    }

    // Duration changes list
    if (activePlan.times.length > 0) {
      const tCard = el('div', { class: 'ap-card' }, el('strong', {}, 'Thay đổi thời lượng'));
      const tList = el('div', { class: 'ap-list', style: 'margin-top:6px' });
      for (const t of activePlan.times) {
        const key = `${t.frame}:ms`;
        const row = el('div', { class: 'ap-row-item' });
        row.append(el('span', {}, `K${t.frame}: ${t.owner} → ${t.proposal} ms (${formatVerdict(t.verdict)})`));
        if (t.verdict === 'conflict') {
          const sel = el('select', { class: 'ap-small' }) as HTMLSelectElement;
          sel.add(new Option('Giữ của tôi', 'owner'));
          sel.add(new Option('Lấy đề xuất', 'proposal'));
          sel.value = resolvedConflicts.has(key) ? 'proposal' : 'owner';
          sel.onchange = () => {
            if (sel.value === 'proposal') resolvedConflicts.add(key);
            else resolvedConflicts.delete(key);
          };
          row.append(sel);
        }
        tList.append(row);
      }
      tCard.append(tList);
      out.push(tCard);
    }

    // Pixel conflicts list
    const [w] = host.getWork().motion.canvas;
    if (conflictPx.length > 0) {
      const cCard = el('div', { class: 'ap-card' }, el('strong', {}, `Xung đột pixel (${conflictPx.length})`));
      const cList = el('div', { class: 'ap-list', style: 'margin-top:6px' });
      for (const p of conflictPx) {
        const key = `${p.frame}:${p.index}`;
        const x = p.index % w;
        const y = Math.floor(p.index / w);
        const sel = el('select', { class: 'ap-small', 'data-conflict-key': key }) as HTMLSelectElement;
        sel.add(new Option('Giữ của tôi', 'owner'));
        sel.add(new Option('Lấy đề xuất', 'proposal'));
        sel.value = resolvedConflicts.has(key) ? 'proposal' : 'owner';
        sel.onchange = () => {
          if (sel.value === 'proposal') resolvedConflicts.add(key);
          else resolvedConflicts.delete(key);
        };
        cList.append(
          el('div', { class: 'ap-row-item' },
            el('span', {}, `K${p.frame} (${x},${y}): ${colorHex(p.owner)} → ${colorHex(p.proposal)}`),
            sel,
          ),
        );
      }
      cCard.append(cList);
      out.push(cCard);
    }

    if (protectedPx.length > 0) {
      out.push(
        el('div', { class: 'ap-card' },
          el('div', { class: 'ap-warn' }, `${protectedPx.length} pixel đã khóa được giữ nguyên không ghi đè.`),
        ),
      );
    }

    const selectedOnly = (): PerFrame<Rect[]> | undefined => {
      const selection = host.getSelection();
      if (selection) return { [host.getFrameNumber()]: [selection] };
      const remembered = host.getRememberedRegions(host.getSource().id);
      return Object.keys(remembered).length > 0 ? remembered : undefined;
    };
    const missingRegion = onlySelectedRegion && !selectedOnly();
    if (missingRegion) {
      out.push(el('div', { class: 'ap-warn', id: 'ap-missing-region' }, 'Đang bật "Chỉ nhận vùng đang chọn" nhưng chưa có vùng nào. Hãy khoanh vùng hoặc tắt lựa chọn này.'));
    }
    const liveLocked = isTargetLive(activeTarget);
    if (liveLocked) {
      out.push(el('div', { class: 'ap-warn' }, 'Ứng viên đang nhận dữ liệu — hãy chờ xong hoặc Hủy công việc trước khi Chấp nhận.'));
    }

    // Accept / Reject
    const btnRow = el('div', { class: 'row' });
    const acceptBtn = el(
      'button',
      { type: 'button', class: 'active', id: 'ap-accept' },
      liveLocked ? 'Chấp nhận (chờ xong hoặc Hủy)' : 'Chấp nhận',
    );
    acceptBtn.disabled = liveLocked || planNeedsReconfirm || missingRegion;
    acceptBtn.onclick = async () => {
      if (!activePlan || !activeTarget) return;
      if (host.getRevision() !== activePlan.revision) {
        await recomputeOpenPlanIfNeeded(
          `Revision clip đã chuyển sang r${host.getRevision()}. Đã tính lại — hãy xem lại trước khi Chấp nhận.`,
        );
        return;
      }
      const decision: Decision = { take: 'clean' };
      if (onlySelectedRegion) {
        decision.only = selectedOnly();
        if (!decision.only) { render(); return; }
      }
      const useList = [...resolvedConflicts].filter(k => {
        if (k.includes(':joint:')) return conflictJoints.some(j => `${j.frame}:joint:${j.name}` === k);
        if (k.endsWith(':ms')) return conflictTimes.some(t => `${t.frame}:ms` === k);
        return conflictPx.some(p => `${p.frame}:${p.index}` === k);
      });
      if (useList.length > 0) decision.useProposal = useList;

      await submitAccept(activeTarget, activePlan.revision, decision);
    };
    btnRow.append(acceptBtn);

    if (typeof activeTarget === 'string') {
      const rejectBtn = el(
        'button',
        { type: 'button', id: 'ap-reject' },
        liveLocked ? 'Từ chối (chờ xong hoặc Hủy)' : 'Từ chối',
      );
      rejectBtn.disabled = liveLocked;
      const candId = activeTarget;
      rejectBtn.onclick = () => void submitReject(candId);
      btnRow.append(rejectBtn);
    }

    out.push(btnRow);
    const storedCard = renderStoredVariantsCard();
    if (storedCard) out.push(storedCard);
    return out;
  }

  function renderGhepPhuongAn(): HTMLElement[] {
    const out: HTMLElement[] = [];
    const parallelJobs = (state?.jobs ?? []).filter(j => j.mode === 'parallel');
    if (parallelJobs.length === 0) {
      out.push(el('div', { class: 'ap-card' }, el('div', { class: 'ap-muted' }, 'Chưa có công việc song song nào.')));
      const storedCard = renderStoredVariantsCard();
      if (storedCard) out.push(storedCard);
      return out;
    }

    if (!composeJobId || !parallelJobs.some(j => j.id === composeJobId)) {
      composeJobId = parallelJobs[0].id;
    }
    const job = parallelJobs.find(j => j.id === composeJobId)!;
    if (composeInitJobId !== job.id) {
      composeInitJobId = job.id;
      composeBaseId = job.steps[0]?.candidateId ?? '';
      composePieces = job.steps.slice(1).map((s, i) => ({
        candidateId: s.candidateId,
        framesText: i === 0 ? '3-4' : '5',
        regionKey: 'all-remembered',
        customRect: '',
      }));
    }
    const snap = getSnapshot(job.snapshotId);
    if (!snap) return out;
    const src = host.getSourceById(snap.clipId);
    if (!src) return out;

    const jobCard = el('div', { class: 'ap-card' });
    const jobSel = el('select', { id: 'ap-compose-job' }) as HTMLSelectElement;
    for (const j of parallelJobs) {
      const s = getSnapshot(j.snapshotId);
      jobSel.add(new Option(`${s?.clipId ?? j.snapshotId} · ${j.id}`, j.id));
    }
    jobSel.value = job.id;
    jobSel.onchange = () => {
      composeJobId = jobSel.value;
      composeInitJobId = '';
      stopComposePlayback();
      render();
    };
    jobCard.append(el('div', { class: 'ap-field' }, el('label', { for: 'ap-compose-job' }, 'Công việc song song'), jobSel));
    out.push(jobCard);

    const jobCands = job.steps
      .map((s, idx) => ({ step: s, cand: getCandidate(s.candidateId), label: `${String.fromCharCode(65 + idx)} · ${AGENT_LABELS[s.agent]} (${s.candidateId})` }))
      .filter((item): item is { step: Step; cand: Candidate; label: string } => !!item.cand);

    if (!composeBaseId || !jobCands.some(x => x.cand.id === composeBaseId)) {
      composeBaseId = jobCands[0]?.cand.id ?? '';
    }

    // Free structure mode
    if (snap.structure === 'free') {
      const freeOut = [...out, ...renderFreeParallel(snap, src, jobCands)];
      const storedCard = renderStoredVariantsCard();
      if (storedCard) freeOut.push(storedCard);
      return freeOut;
    }

    // Sync structure mode
    const baseSel = el('select', { id: 'ap-compose-base' }) as HTMLSelectElement;
    for (const item of jobCands) baseSel.add(new Option(item.label, item.cand.id));
    baseSel.value = composeBaseId;
    baseSel.onchange = () => { composeBaseId = baseSel.value; render(); };
    out.push(el('div', { class: 'ap-card' }, el('div', { class: 'ap-field' }, el('label', { for: 'ap-compose-base' }, 'Phương án nền'), baseSel)));

    // Remembered regions options
    const remembered = host.getRememberedRegions(snap.clipId);
    const regionOptions: { value: string; label: string }[] = [
      { value: 'all-remembered', label: 'Theo vùng đã nhớ của khung' },
      { value: 'full', label: 'Toàn khung' },
    ];
    for (const [fStr, list] of Object.entries(remembered)) {
      list.forEach((r, rIdx) => {
        regionOptions.push({ value: `r:${fStr}:${rIdx}`, label: `Khung ${fStr}: [${r.join(',')}]` });
      });
    }
    regionOptions.push({ value: 'custom', label: 'Nhập tọa độ l,t,r,b' });

    const piecesCard = el('div', { class: 'ap-card' });
    const piecesHead = el(
      'div',
      { class: 'row' },
      el('strong', {}, 'Các mảnh ghép'),
      (() => {
        const add = el('button', { type: 'button', class: 'ap-small push', id: 'ap-add-piece' }, '+ Thêm mảnh');
        add.onclick = () => {
          const defaultCand = jobCands.find(x => x.cand.id !== composeBaseId)?.cand.id ?? composeBaseId;
          composePieces.push({ candidateId: defaultCand, framesText: '1', regionKey: 'all-remembered', customRect: '' });
          render();
        };
        return add;
      })(),
    );
    piecesCard.append(piecesHead);

    composePieces.forEach((p, idx) => {
      const pBox = el('div', { class: 'ap-card', style: 'margin-top:6px', 'data-piece-index': String(idx) });
      const candPicker = el('select', { 'aria-label': `Ứng viên mảnh ${idx + 1}` }) as HTMLSelectElement;
      for (const item of jobCands) candPicker.add(new Option(item.label, item.cand.id));
      candPicker.value = p.candidateId;
      candPicker.onchange = () => { p.candidateId = candPicker.value; render(); };

      const framesInp = el('input', { type: 'text', placeholder: 'vd: 3-4 hoặc 5' }) as HTMLInputElement;
      framesInp.value = p.framesText;
      framesInp.oninput = () => { p.framesText = framesInp.value; };
      framesInp.onchange = () => render();

      const regSel = el('select', { 'aria-label': `Vùng mảnh ${idx + 1}` }) as HTMLSelectElement;
      for (const opt of regionOptions) regSel.add(new Option(opt.label, opt.value));
      regSel.value = p.regionKey;
      regSel.onchange = () => { p.regionKey = regSel.value; render(); };

      const delBtn = el('button', { type: 'button', class: 'ap-small' }, 'Xóa');
      delBtn.onclick = () => { composePieces.splice(idx, 1); render(); };

      pBox.append(
        el('div', { class: 'row' }, candPicker, delBtn),
        el('div', { class: 'ap-field', style: 'margin-top:4px' }, el('label', {}, 'Khung'), framesInp),
        el('div', { class: 'ap-field', style: 'margin-top:4px' }, el('label', {}, 'Vùng'), regSel),
      );
      if (p.regionKey === 'custom') {
        const rectInp = el('input', { type: 'text', placeholder: 'l,t,r,b' }) as HTMLInputElement;
        rectInp.value = p.customRect;
        rectInp.oninput = () => { p.customRect = rectInp.value; };
        pBox.append(el('div', { class: 'ap-field', style: 'margin-top:4px' }, rectInp));
      }
      piecesCard.append(pBox);
    });
    out.push(piecesCard);

    const comp = formatComposition();
    let composedProposal: ReturnType<typeof compose> | undefined;
    composeError = '';
    if (comp) {
      try {
        composedProposal = compose(src, snap, jobCands.map(x => x.cand), comp);
      } catch (err) {
        composeError = err instanceof Error ? err.message : String(err);
      }
    }
    if (composeError) out.push(el('div', { class: 'ap-err ap-pre' }, composeError));

    if (comp && composedProposal) {
      const previewBtn = el('button', { type: 'button', class: 'ap-small', id: 'ap-preview-compose' }, 'Xem bản ghép trên bảng');
      previewBtn.onclick = () => {
        if (host.getSource().id !== snap.clipId) host.selectClip(snap.clipId);
        host.setPreview({ pixels: composedProposal!.pixels, motion: composedProposal!.motion, showOverlay: true });
      };

      const playBtn = el(
        'button',
        { type: 'button', class: 'ap-small', id: 'ap-play-compose' },
        composePlayTimer !== undefined ? 'Dừng ghép' : 'Phát bản ghép',
      );
      playBtn.onclick = () => {
        if (composePlayTimer !== undefined) {
          stopComposePlayback();
          render();
          return;
        }
        if (host.getSource().id !== snap.clipId) host.selectClip(snap.clipId);
        host.setPreview({ pixels: composedProposal!.pixels, motion: composedProposal!.motion, showOverlay: true });
        let f = host.getFrameNumber();
        composePlayTimer = window.setInterval(() => {
          f = (f % src.motion.count) + 1;
          host.seekFrame(f);
        }, 120);
        render();
      };

      const seams = computeSeamFrames(comp.pieces, src.motion.count);
      const seamCard = el('div', { class: 'ap-card' });
      seamCard.append(el('div', { class: 'row' }, previewBtn, playBtn));
      if (seams.length > 0) {
        const seamRow = el('div', { class: 'row', style: 'margin-top:6px' }, el('span', { class: 'ap-muted' }, 'Mối nối:'));
        for (const sf of seams) {
          const sb = el(
            'button',
            { type: 'button', class: `ap-small ${host.getFrameNumber() === sf ? 'active' : ''}`, 'data-seam-frame': String(sf) },
            `K${sf}`,
          );
          sb.onclick = () => {
            stopComposePlayback();
            if (host.getSource().id !== snap.clipId) host.selectClip(snap.clipId);
            host.setPreview({ pixels: composedProposal!.pixels, motion: composedProposal!.motion, showOverlay: true });
            host.seekFrame(sf);
            render();
          };
          seamRow.append(sb);
        }
        seamCard.append(seamRow);
      }
      out.push(seamCard);

      const diffAcceptBtn = el('button', { type: 'button', class: 'active', id: 'ap-compose-review' }, 'Xem diff & Chấp nhận ghép');
      diffAcceptBtn.onclick = () => {
        stopComposePlayback();
        void openReviewForTarget(comp, true);
      };
      out.push(diffAcceptBtn);
    }

    return out;
  }

  function renderFreeParallel(
    snap: Snapshot,
    src: Source,
    jobCands: { step: Step; cand: Candidate; label: string }[],
  ): HTMLElement[] {
    const out: HTMLElement[] = [];
    const freeEntries = jobCands
      .filter(x => x.cand.frames !== undefined && x.cand.frames.length >= 2)
      .map(x => ({ ...x, state: freeState(src, withBatches(snap, x.cand), x.cand.frames!) }));

    if (freeEntries.length === 0) {
      out.push(el('div', { class: 'ap-card' }, el('div', { class: 'ap-muted' }, 'Chưa có phương án tự do nào gửi khung.')));
      return out;
    }

    const baseEntry = freeEntries.find(e => e.cand.id === composeBaseId) ?? freeEntries[0];
    if (!freeCompareCandId || !freeEntries.some(e => e.cand.id === freeCompareCandId)) {
      freeCompareCandId = (freeEntries.find(e => e.cand.id !== baseEntry.cand.id) ?? baseEntry).cand.id;
    }
    const compareEntry = freeEntries.find(e => e.cand.id === freeCompareCandId)!;

    const selCard = el('div', { class: 'ap-card' });
    const baseSel = el('select', {}) as HTMLSelectElement;
    for (const e of freeEntries) baseSel.add(new Option(e.label, e.cand.id));
    baseSel.value = baseEntry.cand.id;
    baseSel.onchange = () => { composeBaseId = baseSel.value; render(); };

    const cmpSel = el('select', {}) as HTMLSelectElement;
    for (const e of freeEntries) cmpSel.add(new Option(e.label, e.cand.id));
    cmpSel.value = compareEntry.cand.id;
    cmpSel.onchange = () => { freeCompareCandId = cmpSel.value; render(); };

    selCard.append(
      el('div', { class: 'ap-field' }, el('label', {}, 'Biến thể nền'), baseSel),
      el('div', { class: 'ap-field', style: 'margin-top:6px' }, el('label', {}, 'So sánh theo pha với'), cmpSel),
    );
    out.push(selCard);

    // Per-variant whole-accept via real API & standalone download
    const dlCard = el('div', { class: 'ap-card' }, el('strong', {}, 'Biến thể toàn phần (chấp nhận lưu hoặc tải riêng)'));
    for (const entry of freeEntries) {
      const acceptWholeBtn = el('button', { type: 'button', class: 'ap-small active' }, `Xem & lưu ${entry.step.agent}`);
      acceptWholeBtn.onclick = () => void openReviewForTarget(entry.cand.id, true);

      const dlPng = el('button', { type: 'button', class: 'ap-small' }, `${entry.step.agent} .sheet.png`);
      dlPng.onclick = () => downloadFreeVariantSheet(src, withBatches(snap, entry.cand), entry.cand.frames!, entry.state.motion, entry.cand.id);
      const dlJson = el('button', { type: 'button', class: 'ap-small' }, '.motion.json');
      dlJson.onclick = () => {
        const blob = new Blob([JSON.stringify(entry.state.motion, null, 2)], { type: 'application/json' });
        downloadBlob(blob, `${snap.clipId.replace('/', '-')}-${entry.cand.id}.motion.json`);
      };
      dlCard.append(el('div', { class: 'row', style: 'margin-top:6px' }, acceptWholeBtn, dlPng, dlJson));
    }
    out.push(dlCard);

    // Side by side by phase + manual pairing
    const aMeta = (baseEntry.cand.frames ?? []).map(f => ({ ms: f.ms, phase: f.phase }));
    const bMeta = (compareEntry.cand.frames ?? []).map(f => ({ ms: f.ms, phase: f.phase }));
    const aligned = alignByPhase(aMeta, bMeta);
    let manualMap = freeManualPairs.get(compareEntry.cand.id);
    if (!manualMap) {
      manualMap = new Map<number, number | undefined>();
      freeManualPairs.set(compareEntry.cand.id, manualMap);
    }

    const pairCard = el('div', { class: 'ap-card' }, el('strong', {}, 'So sánh theo pha & Ghép khung bằng tay'));
    const [w, h] = baseEntry.state.motion.canvas;
    for (let i = 0; i < baseEntry.state.pixels.length; i++) {
      const fNum = i + 1;
      const autoMatch = aligned[i];
      const chosen = manualMap.has(fNum) ? manualMap.get(fNum) : autoMatch; // undefined in the map means "skip this frame"
      const cA = document.createElement('canvas');
      renderPixelsToCanvas(cA, w, h, baseEntry.state.pixels[i]);
      const cB = document.createElement('canvas');
      if (chosen !== undefined && compareEntry.state.pixels[chosen - 1]) {
        renderPixelsToCanvas(cB, w, h, compareEntry.state.pixels[chosen - 1]);
      } else {
        cB.width = w;
        cB.height = h;
      }

      const pairSel = el('select', { class: 'ap-small' }) as HTMLSelectElement;
      pairSel.add(new Option('-- Chưa ghép --', ''));
      for (let j = 1; j <= compareEntry.state.pixels.length; j++) {
        const ph = bMeta[j - 1]?.phase ?? '';
        pairSel.add(new Option(`K${j}${ph ? ' (' + ph + ')' : ''}`, String(j)));
      }
      pairSel.value = chosen !== undefined ? String(chosen) : '';
      pairSel.onchange = () => {
        if (pairSel.value) manualMap!.set(fNum, Number(pairSel.value));
        else manualMap!.set(fNum, undefined);
        render();
      };

      const row = el(
        'div',
        { class: 'ap-row-item', style: 'margin-top:6px;flex-wrap:wrap' },
        el('div', { class: 'ap-thumb' }, cA, el('span', {}, `Nền K${fNum} · ${aMeta[i]?.phase ?? 'không pha'}`)),
        el('div', { class: 'ap-thumb' }, cB, el('span', {}, chosen ? `Đối chiếu K${chosen}` : 'Chưa khớp pha')),
        chosen === undefined ? el('span', { class: 'ap-badge warn' }, 'Chưa khớp pha') : '',
        pairSel,
      );
      pairCard.append(row);
    }

    const remembered = host.getRememberedRegions(snap.clipId);
    const regSel = el('select', { class: 'ap-small' }) as HTMLSelectElement;
    regSel.add(new Option('Toàn khung', 'full'));
    for (const [fStr, list] of Object.entries(remembered)) {
      list.forEach((r, rIdx) => regSel.add(new Option(`K${fStr} [${r.join(',')}]`, `r:${fStr}:${rIdx}`)));
    }
    regSel.add(new Option('Nhập tọa độ', 'custom'));
    regSel.value = freeRegionKey;
    regSel.onchange = () => { freeRegionKey = regSel.value; render(); };

    const takeBtn = el('button', { type: 'button', class: 'ap-small active' }, 'Xem thử ghép vùng');
    takeBtn.onclick = () => {
      const pairs: [number, number][] = [];
      for (let i = 0; i < baseEntry.state.pixels.length; i++) {
        const fNum = i + 1;
        const targetF = manualMap!.has(fNum) ? manualMap!.get(fNum) : aligned[i];
        if (targetF !== undefined) pairs.push([fNum, targetF]);
      }
      if (pairs.length === 0) {
        composeError = 'Cần ghép ít nhất một cặp khung để xem thử.';
        render();
        return;
      }
      let rects: Rect[] = [[0, 0, w - 1, h - 1]];
      if (freeRegionKey.startsWith('r:')) {
        const [, fStr, idxStr] = freeRegionKey.split(':');
        const found = remembered[Number(fStr)]?.[Number(idxStr)];
        if (found) rects = [[...found] as Rect];
      } else if (freeRegionKey === 'custom') {
        const rect = parseRectText(freeCustomRect, w, h);
        if (!rect) { composeError = 'Tọa độ vùng không hợp lệ.'; render(); return; }
        rects = [rect];
      }
      try {
        const merged = takeRegion(baseEntry.state.pixels, compareEntry.state.pixels, pairs, rects, w);
        host.setPreview({ pixels: merged, motion: baseEntry.state.motion, showOverlay: true });
      } catch (err) {
        composeError = err instanceof Error ? err.message : String(err);
        render();
      }
    };

    pairCard.append(el('div', { class: 'row', style: 'margin-top:8px' }, regSel, takeBtn));
    if (freeRegionKey === 'custom') {
      const rectInp = el('input', { type: 'text', placeholder: 'l,t,r,b' }) as HTMLInputElement;
      rectInp.value = freeCustomRect;
      rectInp.oninput = () => { freeCustomRect = rectInp.value; };
      pairCard.append(el('div', { class: 'ap-field', style: 'margin-top:4px' }, rectInp));
    }
    if (composeError) pairCard.append(el('div', { class: 'ap-err ap-pre', style: 'margin-top:4px' }, composeError));
    out.push(pairCard);
    return out;
  }

  function renderDuyetVaBaiHoc(): HTMLElement[] {
    const out: HTMLElement[] = [];
    const clipId = host.getSource().id;
    const clipRec = state?.clips[clipId];
    const rev = host.getRevision();
    const isApprovedAtCurrent = clipRec?.artApproval?.revision === rev;

    const approveCard = el('div', { class: 'ap-card' });
    const noteInp = el('input', { type: 'text', id: 'ap-approve-note', placeholder: 'Ghi chú duyệt mỹ thuật (tuỳ chọn)' }) as HTMLInputElement;
    noteInp.value = approvalNote;
    noteInp.oninput = () => { approvalNote = noteInp.value; };

    const approveBtn = el('button', { type: 'button', class: 'active', id: 'ap-approve-art' }, 'Duyệt mỹ thuật');
    approveBtn.onclick = async () => {
      approvalError = '';
      approvalStatus = '';
      try {
        const res = await api<{ clip: ClipRecord }>(`/api/projects/${encodeURIComponent(projectId)}/clips/approve`, {
          method: 'POST',
          body: JSON.stringify({
            clipId,
            expectedRevision: host.getRevision(),
            ...(approvalNote.trim() ? { note: approvalNote.trim() } : {}),
          }),
        });
        host.reload(res.clip);
        await refreshProjectState();
        approvalStatus = `Đã ghi nhận duyệt mỹ thuật cho ${clipId} ở r${res.clip.revision}.`;
      } catch (err) {
        if (err instanceof BridgeHttpError && err.status === 409 && err.details?.clip) {
          host.reload(err.details.clip);
        }
        approvalError = err instanceof Error ? err.message : String(err);
      }
      render();
    };

    approveCard.append(
      el('strong', {}, 'Duyệt mỹ thuật (tách biệt với Chấp nhận nháp)'),
      el('div', { class: 'ap-muted ap-pre', style: 'margin-top:4px' },
        isApprovedAtCurrent
          ? `Đã duyệt mỹ thuật ở r${rev}${clipRec?.artApproval?.note ? ` · ${clipRec.artApproval.note}` : ''}`
          : `Chưa duyệt mỹ thuật cho ${clipId} ở r${rev}.`,
      ),
      el('div', { class: 'ap-field', style: 'margin-top:6px' }, noteInp),
      el('div', { class: 'row', style: 'margin-top:6px' }, approveBtn),
      approvalError ? el('div', { class: 'ap-err ap-pre', style: 'margin-top:4px' }, approvalError) : '',
      approvalStatus ? el('div', { class: 'ap-muted ap-pre', style: 'margin-top:4px' }, approvalStatus) : '',
    );
    out.push(approveCard);

    // Lessons section
    const lessonCard = el('div', { class: 'ap-card' });
    const lessonInp = el('textarea', { id: 'ap-lesson-text', rows: '2', placeholder: 'Nhập bài học mỹ thuật do bạn xác nhận…' }) as HTMLTextAreaElement;
    lessonInp.value = lessonText;
    lessonInp.oninput = () => { lessonText = lessonInp.value; };

    const jobSel = el('select', { 'aria-label': 'Gắn công việc cho bài học' }) as HTMLSelectElement;
    jobSel.add(new Option('Không gắn công việc', ''));
    for (const j of state?.jobs ?? []) jobSel.add(new Option(j.id, j.id));
    jobSel.value = lessonJobId;
    jobSel.onchange = () => { lessonJobId = jobSel.value; };

    const confirmLessonBtn = el('button', { type: 'button', class: 'active', id: 'ap-save-lesson' }, 'Xác nhận bài học');
    confirmLessonBtn.onclick = async () => {
      approvalError = '';
      try {
        await api(`/api/projects/${encodeURIComponent(projectId)}/lessons`, {
          method: 'POST',
          body: JSON.stringify({
            text: lessonText,
            ...(lessonJobId ? { jobId: lessonJobId } : {}),
          }),
        });
        lessonText = '';
        await refreshProjectState();
        render();
      } catch (err) {
        approvalError = err instanceof Error ? err.message : String(err);
        render();
      }
    };

    const lessonList = el('div', { class: 'ap-list', style: 'margin-top:8px' });
    const lessons = [...(state?.lessons ?? [])].reverse();
    if (lessons.length === 0) {
      lessonList.append(el('div', { class: 'ap-muted' }, 'Chưa có bài học nào.'));
    } else {
      for (const l of lessons) {
        lessonList.append(
          el('div', { class: 'ap-row-item' },
            el('div', {}, el('div', { class: 'ap-pre' }, l.text), el('div', { class: 'ap-muted' }, `${l.at.slice(0, 19).replace('T', ' ')}${l.jobId ? ` · ${l.jobId}` : ''}`)),
          ),
        );
      }
    }

    lessonCard.append(
      el('strong', {}, 'Bài học'),
      el('div', { class: 'ap-field', style: 'margin-top:6px' }, lessonInp),
      el('div', { class: 'row', style: 'margin-top:6px' }, jobSel, confirmLessonBtn),
      lessonList,
    );
    out.push(lessonCard);

    return out;
  }

  function render(): void {
    const activeEl = document.activeElement;
    let focusId = '';
    let selStart: number | null = null;
    let selEnd: number | null = null;
    if (
      activeEl instanceof HTMLElement &&
      panel!.contains(activeEl) &&
      activeEl.id &&
      (activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement || activeEl instanceof HTMLSelectElement)
    ) {
      focusId = activeEl.id;
      if (activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement) {
        selStart = activeEl.selectionStart;
        selEnd = activeEl.selectionEnd;
      }
    }

    const body = el('div', { class: 'ap-body' });
    let content: HTMLElement[] = [];
    if (activeTab === 'giao-viec') content = renderGiaoViec();
    else if (activeTab === 'theo-doi') content = renderTheoDoi();
    else if (activeTab === 'xem-de-xuat') content = renderXemDeXuat();
    else if (activeTab === 'ghep') content = renderGhepPhuongAn();
    else content = renderDuyetVaBaiHoc();
    body.append(...content);
    panel!.replaceChildren(renderTabs(), body);

    if (focusId) {
      const restored = document.getElementById(focusId);
      if (restored instanceof HTMLElement) {
        restored.focus({ preventScroll: true });
        if ((restored instanceof HTMLInputElement || restored instanceof HTMLTextAreaElement) && selStart !== null && selEnd !== null) {
          try {
            restored.setSelectionRange(selStart, selEnd);
          } catch {
            /* ignore selection restore on non-text input types */
          }
        }
      }
    }
  }

  // Attach bridge sync hooks for saveClip / undo / redo
  async function syncClip(action: 'save' | 'undo' | 'redo', body: object): Promise<ClipRecord> {
    try {
      const res = await api<{ clip: ClipRecord }>(`/api/projects/${encodeURIComponent(projectId)}/clips/${action}`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      host.setBridgeReachable(true);
      void refreshProjectState().catch(() => {}); // the save already succeeded, whatever happens to this read
      return res.clip;
    } catch (err) {
      if (err instanceof BridgeHttpError) {
        host.setBridgeReachable(true);
        if (err.status === 409 && err.details?.clip) {
          host.reload(err.details.clip);
          host.setNotice(`Bản nháp đã đổi ở nơi khác. Đã tải lại r${err.details.clip.revision}.`, true);
        }
      } else {
        host.setBridgeReachable(false);
      }
      throw err;
    }
  }

  host.onChange(kind => {
    if (kind === 'clip') {
      clearActivePreview();
      scopePresetManual = false;
      syncDefaultScopePreset();
      render();
    } else if (kind === 'scope') {
      syncDefaultScopePreset();
      render();
    } else if (kind === 'selection' || kind === 'edits') {
      render();
    } else if (kind === 'frame' && activeTab === 'giao-viec' && scopePreset === 'current') {
      render();
    }
  });

  // Bootstrap project, state, agents detection, and event stream
  host.setConnecting(true);
  void (async () => {
    try {
      const listRes = await api<{ projects: { id: string; name: string }[] }>('/api/projects');
      // Work from Studio keeps to its own project. The built-in clips use the first project that is not one of those.
      const own = isLayerProject(projectId), usable = listRes.projects.filter(p => own ? p.id === projectId : !isLayerProject(p.id));
      if (usable.length === 0) {
        await api('/api/projects', { method: 'POST', body: JSON.stringify({ id: projectId, name: 'LumaSprite Studio' }) })
          .catch(err => { if (!(err instanceof BridgeHttpError && err.status === 409)) throw err; }); // another window opened at the same moment made it
      } else if (!usable.some(p => p.id === projectId)) {
        projectId = usable[0].id;
      }
      if (!own) sessionStorage.setItem(PROJECT_KEY, projectId);
      host.setSyncHooks({
        project: projectId,
        save: (clipId, expectedRevision, edits) => syncClip('save', { clipId, expectedRevision, edits }),
        undo: (clipId, expectedRevision) => syncClip('undo', { clipId, expectedRevision }),
        redo: (clipId, expectedRevision) => syncClip('redo', { clipId, expectedRevision }),
      });
      await refreshProjectState();
      host.setConnecting(false);
      startEventStream();
      await refreshAgents();
    } catch (err) {
      host.setConnecting(false);
      detectionError = err instanceof Error ? err.message : String(err);
      render();
    }
  })();

  render();
}
