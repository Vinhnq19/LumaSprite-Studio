import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import {
  draftFor, replay, type Edit, type Source,
} from '../../workbench/animation-edit.ts';
import type {
  AgentLine, Attempt, Batch, Candidate, Composition, Decision, FreeFrame, Job,
  Lesson, MergePlan, PerFrame, ReceiveMode, RunState, Scope, Snapshot, Step, Structure,
  TrackedEdit, Transaction, WorkMode,
} from '../../workbench/agent-edit/contract.ts';
import {
  applyPlan, checkLine, compose, planMerge, proposalOf, undoTransaction,
  type Proposal, type ProposalFrameTouched,
} from '../../workbench/agent-edit/merge.ts';
import { freeState, takeRegion, withBatches } from '../../workbench/agent-edit/variants.ts';
import type { Rect } from '../../workbench/layer-shift.ts';
import type { AgentLink, AgentName, Detection, RunResult } from './agents.ts';
import { buildPrompt } from './prompt.ts';
import {
  assertClipId, assertEntityId, assertProjectId, BridgeError, BridgeStore, containPath,
  type BridgeEvent, type ClipRecord, type EventReasonCode, type ProjectMeta,
  type ProjectState, type StoredJob, type StoredVariant,
} from './store.ts';

const MAX_TEXT_BYTES = 64 * 1024;
const MAX_LINE_BYTES = 256 * 1024;
const MAX_HELD_LINES = 64;
const MAX_ATTEMPT_OUTPUT_BYTES = 8 * 1024 * 1024;
const DEFAULT_STALL_MS = 5 * 60 * 1000;
const ACTIVITY_EVENT_INTERVAL_MS = 5_000;

const VALID_AGENTS = new Set<AgentName>(['claude', 'codex', 'antigravity']);
const VALID_MODES = new Set<WorkMode>(['single', 'roles', 'parallel']);
const VALID_RECEIVE = new Set<ReceiveMode>(['live', 'review', 'auto']);
const VALID_STRUCTURE = new Set<Structure>(['sync', 'free']);
const VALID_VIA = new Set<Step['via']>(['direct', 'code']);

export interface HandoverStepInput {
  agent: AgentName;
  role?: string;
  model?: string;
  sessionId?: string;
  fallback: AgentName[];
  via: 'direct' | 'code';
}

export interface HandoverInput {
  requestId: string;
  clipId: string;
  expectedRevision: number;
  scope: Scope;
  structure: Structure;
  mode: WorkMode;
  receive: ReceiveMode;
  instruction: string;
  sharedChat?: string;
  steps: HandoverStepInput[];
}

export interface BridgeOptions {
  dataDir: string;
  workRoot: string;
  links: Partial<Record<AgentName, AgentLink>>;
  sources: (projectId: string) => Record<string, Source>;
  maxRunning?: number;
  idleGraceMs?: number;
  stallMs?: number;
  detectMs?: number;
  onEvent?: (event: BridgeEvent) => void;
  onIdle?: () => void;
}

export interface CodeIssueResult {
  code: string;
  jobId: string;
  stepId: string;
  attemptId: string;
}

export interface CodeFetchResult {
  jobId: string;
  stepId: string;
  attemptId: string;
  projectId: string;
  clipId: string;
  prompt: string;
}

export interface CodeSubmitResult {
  jobId: string;
  stepId: string;
  attemptId: string;
  acceptedLines: number;
  held: number;
  duplicate: number;
  rejected: number;
  quarantined: number;
  unreadable?: number;
  candidateState: Candidate['state'];
  jobState: RunState;
}

export interface FreeRegionTarget {
  candidateId: string;
  pairs: [number, number][];
  regions: Rect[] | PerFrame<Rect[]>;
}

export type PreviewTarget = string | Composition | FreeRegionTarget;

export interface FreeVariantPreview {
  candidateId: string;
  snapshotId: string;
  revision: number;
  draftKey: string;
  frames: FreeFrame[];
  phases: (string | undefined)[];
  motion: Source['motion'];
}

export type PreviewResult =
  | { kind: 'merge'; plan: MergePlan; planKey: string }
  | { kind: 'free'; variant: FreeVariantPreview; planKey: string };

export type AcceptResult =
  | { kind: 'merge'; clip: ClipRecord; plan: MergePlan; planKey: string; transaction: Transaction }
  | { kind: 'free'; variant: StoredVariant; candidate: Candidate; job: StoredJob };

export interface ReceiveCounts {
  outcome: 'accepted' | 'duplicate' | 'held' | 'rejected' | 'quarantined' | 'ignored';
  accepted: number;
  held: number;
  duplicate: number;
  rejected: number;
  quarantined: number;
}

interface AttemptIndexEntry {
  projectId: string;
  jobId: string;
  stepId: string;
}

interface RunningAttemptControl {
  projectId: string;
  jobId: string;
  stepId: string;
  attemptId: string;
  agent: AgentName;
  workDir: string;
  controller: AbortController;
  lastActivityAt: string;
  lastActivityMs: number;
  lastActivityEmitMs: number;
  stallTimer?: ReturnType<typeof setTimeout>;
  stalled: boolean;
}

interface StreamBufferState {
  buf: string;
  totalBytes: number;
  discardingLine: boolean;
  capped: boolean;
}

type QueuedEvent = Omit<BridgeEvent, 'at' | 'projectId'>;

function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${randomBytes(5).toString('hex')}`;
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function stateHashOf(state: Source): string {
  return sha256Hex(JSON.stringify({ pixels: state.pixels, motion: state.motion }));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function inRect(x: number, y: number, [x0, y0, x1, y1]: Rect): boolean {
  return x >= x0 && x <= x1 && y >= y0 && y <= y1;
}

function validRect([x0, y0, x1, y1]: Rect, w: number, h: number): boolean {
  return (
    Number.isInteger(x0) && Number.isInteger(y0) &&
    Number.isInteger(x1) && Number.isInteger(y1) &&
    x0 >= 0 && y0 >= 0 && x0 <= x1 && y0 <= y1 && x1 < w && y1 < h
  );
}

function isFreeRegionTarget(target: PreviewTarget): target is FreeRegionTarget {
  return isPlainObject(target) && typeof (target as FreeRegionTarget).candidateId === 'string' && Array.isArray((target as FreeRegionTarget).pairs);
}

function clearDirectoryContents(dir: string): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const child = containPath(dir, entry.name);
    rmSync(child, { recursive: true, force: true });
  }
}

function isFinishedState(state: RunState): boolean {
  return state === 'done' || state === 'failed' || state === 'cancelled';
}

function hasAnyProposalContent(candidate: Candidate): boolean {
  return candidate.batches.length > 0 || (candidate.frames !== undefined && candidate.frames.length > 0);
}

function planHasLeftovers(plan: MergePlan): boolean {
  if (plan.heldGroups.length > 0) return true;
  for (const p of plan.pixels) {
    if (p.verdict === 'conflict' || p.verdict === 'protected') return true;
  }
  for (const j of plan.joints) {
    if (j.verdict === 'conflict' || j.verdict === 'protected') return true;
  }
  for (const t of plan.times) {
    if (t.verdict === 'conflict' || t.verdict === 'protected') return true;
  }
  return false;
}

function candidateFingerprint(c: Candidate): Record<string, unknown> {
  return {
    id: c.id,
    state: c.state,
    batchesHash: sha256Hex(JSON.stringify(c.batches)),
    framesHash: c.frames ? sha256Hex(JSON.stringify(c.frames)) : '',
  };
}

export class Bridge {
  readonly store: BridgeStore;
  private readonly workRoot: string;
  private readonly links: Partial<Record<AgentName, AgentLink>>;
  private readonly sourcesFn: (projectId: string) => Record<string, Source>;
  private readonly maxRunning: number;
  private readonly idleGraceMs: number;
  private readonly stallMs: number;
  private readonly detectMs: number;
  private readonly onEventCb?: (event: BridgeEvent) => void;
  private readonly onIdleCb?: () => void;

  private readonly requestIndex = new Map<string, string>();
  private readonly attemptIndex = new Map<string, AttemptIndexEntry>();
  private readonly running = new Map<string, RunningAttemptControl>();
  private readonly inFlightRuns = new Set<Promise<void>>();
  private readonly activeSessions = new Set<string>();
  private readonly heldLines = new Map<string, Map<number, AgentLine>>();
  private readonly streamBuffers = new Map<string, StreamBufferState>();
  private readonly doneAttempts = new Set<string>();
  private readonly attemptValidOutput = new Set<string>();
  private readonly ownerCancelledSteps = new Set<string>();
  private readonly pendingHandovers = new Map<string, Promise<StoredJob>>();
  private readonly listeners = new Set<(event: BridgeEvent) => void>();
  private readonly attachments = new Set<symbol>();
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  private closed = false;
  private pumping = false;
  private pumpAgain = false;

  constructor(options: BridgeOptions) {
    this.store = new BridgeStore(options.dataDir);
    this.workRoot = options.workRoot;
    mkdirSync(this.workRoot, { recursive: true });
    this.links = options.links;
    this.sourcesFn = options.sources;
    this.maxRunning = Math.max(1, options.maxRunning ?? 3);
    this.idleGraceMs = Math.max(10, options.idleGraceMs ?? 5000);
    this.stallMs = Math.max(10, options.stallMs ?? DEFAULT_STALL_MS);
    this.detectMs = options.detectMs ?? 45_000;
    this.onEventCb = options.onEvent;
    this.onIdleCb = options.onIdle;

    this.recoverOnStartup();
    if (this.onIdleCb) {
      queueMicrotask(() => {
        this.maybeScheduleIdle();
      });
    }
  }

  private emit(projectId: string, event: QueuedEvent): BridgeEvent {
    const saved = this.store.appendEvent(projectId, {
      at: new Date().toISOString(),
      projectId,
      ...event,
    });
    this.onEventCb?.(saved);
    for (const listener of this.listeners) {
      try {
        listener(saved);
      } catch {
        /* ignore subscriber errors */
      }
    }
    return saved;
  }

  private emitTransient(projectId: string, event: QueuedEvent): BridgeEvent {
    const ev: BridgeEvent = {
      at: new Date().toISOString(),
      projectId,
      ...event,
    };
    this.onEventCb?.(ev);
    for (const listener of this.listeners) {
      try {
        listener(ev);
      } catch {
        /* ignore subscriber errors */
      }
    }
    return ev;
  }

  private clearStallTimer(ctrl: RunningAttemptControl): void {
    if (ctrl.stallTimer !== undefined) {
      clearTimeout(ctrl.stallTimer);
      ctrl.stallTimer = undefined;
    }
  }

  private armStallTimer(ctrl: RunningAttemptControl): void {
    this.clearStallTimer(ctrl);
    if (this.closed) return;
    ctrl.stallTimer = setTimeout(() => {
      ctrl.stallTimer = undefined;
      if (this.closed) return;
      if (this.running.get(ctrl.attemptId) !== ctrl) return;
      if (this.ownerCancelledSteps.has(ctrl.stepId)) return;
      ctrl.stalled = true;
      ctrl.controller.abort();
    }, this.stallMs);
    ctrl.stallTimer.unref?.();
  }

  private recordAttemptActivity(attemptId: string): void {
    const ctrl = this.running.get(attemptId);
    if (!ctrl || this.closed || ctrl.stalled) return;
    const now = Date.now();
    ctrl.lastActivityMs = now;
    ctrl.lastActivityAt = new Date(now).toISOString();
    this.armStallTimer(ctrl);
    if (now - ctrl.lastActivityEmitMs >= ACTIVITY_EVENT_INTERVAL_MS) {
      ctrl.lastActivityEmitMs = now;
      this.emitTransient(ctrl.projectId, {
        type: 'attempt.activity',
        jobId: ctrl.jobId,
        stepId: ctrl.stepId,
        attemptId: ctrl.attemptId,
        agent: ctrl.agent,
      });
    }
  }

  /** Single job mutator: loads fresh job from disk, enforces terminal lock, saves FIRST, then emits events. */
  private mutateJob<T>(
    projectId: string,
    jobId: string,
    fn: (job: StoredJob, queueEvent: (ev: QueuedEvent) => void) => { save: boolean; result: T },
  ): T | undefined {
    const job = this.store.getJob(projectId, jobId);
    if (!job) return undefined;
    const queued: QueuedEvent[] = [];
    const { save, result } = fn(job, ev => queued.push(ev));
    if (save) {
      this.store.saveJob(projectId, job);
    }
    for (const ev of queued) {
      this.emit(projectId, ev);
    }
    return result;
  }

  subscribe(listener: (event: BridgeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  attach(kind: 'studio' | 'window'): () => void {
    const token = Symbol(kind);
    this.attachments.add(token);
    this.clearIdleTimer();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.attachments.delete(token);
      this.maybeScheduleIdle();
    };
  }

  touchActivity(): void {
    this.clearIdleTimer();
    this.maybeScheduleIdle();
  }

  private clearIdleTimer(): void {
    if (this.idleTimer !== undefined) {
      clearTimeout(this.idleTimer);
      this.idleTimer = undefined;
    }
  }

  private hasRunnableDirectStep(): boolean {
    for (const project of this.store.listProjects()) {
      for (const job of this.store.listJobs(project.id)) {
        if (job.state !== 'waiting' && job.state !== 'running') continue;
        if (job.mode === 'roles') {
          const active = this.currentRoleStep(job);
          if (active && active.via === 'direct' && active.state === 'waiting') return true;
        } else {
          if (job.steps.some(s => s.via === 'direct' && s.state === 'waiting')) return true;
        }
      }
    }
    return false;
  }

  private isIdleNow(): boolean {
    return (
      !this.closed &&
      this.onIdleCb !== undefined &&
      this.attachments.size === 0 &&
      this.running.size === 0 &&
      this.inFlightRuns.size === 0 &&
      this.pendingHandovers.size === 0 &&
      !this.hasRunnableDirectStep()
    );
  }

  private maybeScheduleIdle(): void {
    if (!this.isIdleNow()) {
      this.clearIdleTimer();
      return;
    }
    if (this.idleTimer !== undefined) return;
    this.idleTimer = setTimeout(() => {
      this.idleTimer = undefined;
      if (this.isIdleNow()) {
        this.onIdleCb?.();
      }
    }, this.idleGraceMs);
    this.idleTimer.unref?.();
  }

  async close(): Promise<void> {
    this.closed = true;
    this.clearIdleTimer();
    for (const ctrl of this.running.values()) {
      this.clearStallTimer(ctrl);
      ctrl.controller.abort();
    }
    if (this.inFlightRuns.size > 0) {
      await Promise.allSettled([...this.inFlightRuns]);
    }
    this.streamBuffers.clear();
    this.heldLines.clear();
    this.attemptValidOutput.clear();
  }

  private recoverOnStartup(): void {
    let hasWaitingDirect = false;
    for (const project of this.store.listProjects()) {
      for (const [reqId, jid] of Object.entries(project.requestJobs)) {
        this.requestIndex.set(`${project.id}\0${reqId}`, jid);
      }

      for (const stored of this.store.listJobs(project.id)) {
        if (stored.requestId) {
          this.requestIndex.set(`${project.id}\0${stored.requestId}`, stored.id);
          if (project.requestJobs[stored.requestId] !== stored.id) {
            this.store.mutateProject(project.id, fresh => {
              if (fresh.requestJobs[stored.requestId!] === stored.id) return { changed: false, result: undefined };
              fresh.requestJobs[stored.requestId!] = stored.id;
              return { changed: true, result: undefined };
            });
          }
        }

        const queued: QueuedEvent[] = [];
        let changed = false;

        for (const step of stored.steps) {
          for (const att of step.attempts) {
            this.attemptIndex.set(att.id, { projectId: project.id, jobId: stored.id, stepId: step.id });
            if (att.state === 'done') {
              this.doneAttempts.add(att.id);
            }
          }

          if (step.via === 'code') {
            const latest = step.attempts.at(-1);
            // Reopen manual steps stranded by the former automatic fallback path.
            if (step.state === 'waiting' && latest?.state === 'failed' && this.nextFallbackAgent(step)) {
              step.state = 'waiting-owner';
              changed = true;
            }
            for (const att of step.attempts) {
              if (att.state === 'waiting-owner') {
                const persistedHeld = this.store.getHeldLines(project.id, att.id);
                if (persistedHeld.size > 0) {
                  this.heldLines.set(att.id, persistedHeld);
                }
              }
            }
            if (step.state === 'running' || (step.state === 'waiting-owner' && latest?.state === 'done')) {
              if (latest?.state === 'done') {
                step.state = 'done';
                if (stored.mode !== 'roles') {
                  const cand = this.store.getCandidate(project.id, step.candidateId);
                  if (cand && cand.state === 'receiving') {
                    cand.state = 'complete';
                    this.store.saveCandidate(project.id, cand);
                  }
                }
                this.store.revokeStepCodes(project.id, step.id);
                changed = true;
                queued.push({ type: 'step.done', jobId: stored.id, stepId: step.id, candidateId: step.candidateId, state: 'done' });
              } else {
                // Keep manual step waiting-owner instead of failing/revoking codes on restart.
                if (latest && latest.state === 'running') {
                  latest.state = 'waiting-owner';
                }
                step.state = 'waiting-owner';
                changed = true;
              }
            }
            continue;
          }

          // Direct steps:
          const latest = step.attempts[step.attempts.length - 1];
          // Item 8: If the latest attempt already persisted 'done' before exit, finalise the step without rerunning.
          if (step.state === 'running' && latest?.state === 'done') {
            step.state = 'done';
            if (stored.mode !== 'roles') {
              const cand = this.store.getCandidate(project.id, step.candidateId);
              if (cand && cand.state === 'receiving') {
                cand.state = 'complete';
                this.store.saveCandidate(project.id, cand);
              }
            }
            changed = true;
            queued.push({ type: 'step.done', jobId: stored.id, stepId: step.id, candidateId: step.candidateId, state: 'done' });
            continue;
          }

          for (const att of step.attempts) {
            if (att.state === 'running') {
              att.state = 'failed';
              att.reasonCode = 'process_lost';
              att.error = 'Mất tiến trình';
              changed = true;
              queued.push({
                type: 'attempt.failed',
                jobId: stored.id,
                stepId: step.id,
                attemptId: att.id,
                agent: att.agent,
                state: 'failed',
                reasonCode: 'process_lost',
              });
            }
          }

          if (step.state === 'running') {
            const nextFallback = this.nextFallbackAgent(step);
            if (nextFallback) {
              step.state = 'waiting';
              queued.push({
                type: 'step.fallback',
                jobId: stored.id,
                stepId: step.id,
                agent: nextFallback,
                reasonCode: 'process_lost',
              });
            } else {
              step.state = 'failed';
              const cand = this.store.getCandidate(project.id, step.candidateId);
              if (cand && cand.state === 'receiving') {
                cand.state = 'partial';
                this.store.saveCandidate(project.id, cand);
              }
              if (stored.mode === 'roles') {
                this.cancelRemainingRoleSteps(stored, step.id);
              }
              queued.push({
                type: 'step.failed',
                jobId: stored.id,
                stepId: step.id,
                candidateId: step.candidateId,
                state: 'failed',
                reasonCode: 'process_lost',
              });
            }
            changed = true;
          }
        }

        if (changed) {
          this.recomputeJobStateAfterStepChange(project.id, stored, ev => queued.push(ev));
          this.store.saveJob(project.id, stored);
          for (const ev of queued) {
            this.emit(project.id, ev);
          }
        }

        if (stored.state === 'waiting' || stored.state === 'running') {
          if (stored.mode === 'roles') {
            const active = this.currentRoleStep(stored);
            if (active && active.via === 'direct' && active.state === 'waiting') hasWaitingDirect = true;
          } else if (stored.steps.some(s => s.via === 'direct' && s.state === 'waiting')) {
            hasWaitingDirect = true;
          }
        }
      }
    }

    if (hasWaitingDirect) {
      queueMicrotask(() => {
        void this.pump();
      });
    }
  }

  private getSource(projectId: string, clipId: string): Source {
    const map = this.sourcesFn(assertProjectId(projectId));
    const source = map && Object.hasOwn(map, clipId) ? map[clipId] : undefined;
    if (!source) throw new BridgeError(`Không tìm thấy nguồn clip: ${clipId}`, 404, 'CLIP_NOT_FOUND');
    return source;
  }

  private workDirFor(projectId: string, agent: AgentName): string {
    const cleanProject = assertProjectId(projectId);
    const dir = containPath(this.workRoot, cleanProject, agent);
    mkdirSync(dir, { recursive: true });
    return dir;
  }

  listProjects(): ProjectMeta[] {
    return this.store.listProjects();
  }

  createProject(id: string, name: string): ProjectMeta {
    return this.store.createProject(id, name);
  }

  getProjectState(projectId: string): ProjectState {
    const cleanProjectId = assertProjectId(projectId);
    const state = this.store.getProjectState(cleanProjectId);
    const attemptActivity: Record<string, string> = {};
    for (const ctrl of this.running.values()) {
      if (ctrl.projectId === cleanProjectId) {
        attemptActivity[ctrl.attemptId] = ctrl.lastActivityAt;
      }
    }
    for (const job of state.jobs) {
      for (const step of job.steps) {
        for (const att of step.attempts) {
          if (Object.hasOwn(attemptActivity, att.id)) {
            att.lastActivityAt = attemptActivity[att.id];
          }
        }
      }
    }
    state.attemptActivity = attemptActivity;
    return state;
  }

  async detectAgents(): Promise<Record<AgentName, Detection>> {
    const unusable = (agent: AgentName, installed: boolean, reason: string): Detection => ({ agent, installed, login: 'unknown', usable: false, reason });
    // Each CLI answers for itself: one that breaks or hangs must not hide the others.
    const check = async (name: AgentName): Promise<Detection> => {
      const link = this.links[name];
      if (!link) return unusable(name, false, 'Chưa cấu hình kết nối agent');
      let timer: NodeJS.Timeout | undefined;
      try {
        return await Promise.race([
          link.detect(),
          new Promise<never>((_, fail) => { timer = setTimeout(() => fail(Error('Quá thời gian chờ CLI trả lời')), this.detectMs); }),
        ]);
      } catch (err) {
        return unusable(name, true, `Không kiểm được CLI. ${err instanceof Error ? err.message : String(err)}`.slice(0, 400));
      } finally {
        clearTimeout(timer);
      }
    };
    const names = [...VALID_AGENTS];
    const found = await Promise.all(names.map(check));
    return Object.fromEntries(names.map((name, i) => [name, found[i]])) as Record<AgentName, Detection>;
  }

  async listSessions(projectId: string, agent: AgentName): Promise<string[]> {
    const project = this.store.requireProject(projectId);
    if (!VALID_AGENTS.has(agent)) {
      throw new BridgeError('Agent không hợp lệ', 400, 'INVALID_AGENT');
    }
    const link = this.links[agent];
    const dir = this.workDirFor(project.id, agent);
    const liveSessions = link ? await link.sessions(dir) : [];

    // Item 1: Reload fresh project state after await and merge only newly discovered sessions.
    return this.store.mutateProject(projectId, fresh => {
      const existing = fresh.knownSessions[agent] ?? [];
      const merged = new Set<string>([...existing, ...liveSessions]);
      if (fresh.sessions[agent]) merged.add(fresh.sessions[agent]);
      const list = [...merged];
      const changed = list.length !== existing.length || list.some((s, i) => s !== existing[i]);
      if (changed) {
        fresh.knownSessions[agent] = list;
      }
      return { changed, result: list };
    });
  }

  listLessons(projectId: string): Lesson[] {
    return this.store.listLessons(projectId);
  }

  addLesson(projectId: string, text: string, jobId?: string): Lesson[] {
    this.store.requireProject(projectId);
    const clean = typeof text === 'string' ? text.trim() : '';
    if (!clean || Buffer.byteLength(clean, 'utf8') > 4096) {
      throw new BridgeError('Nội dung bài học không hợp lệ', 400, 'INVALID_LESSON');
    }
    if (jobId !== undefined) {
      assertEntityId(jobId, 'công việc');
    }
    const lesson: Lesson = {
      at: new Date().toISOString(),
      text: clean,
      ...(jobId !== undefined ? { jobId } : {}),
    };
    const lessons = this.store.addLesson(projectId, lesson);
    this.emit(projectId, { type: 'lesson.added', ...(jobId !== undefined ? { jobId } : {}) });
    return lessons;
  }

  listVariants(projectId: string): StoredVariant[] {
    return this.store.listVariants(projectId);
  }

  saveClip(projectId: string, clipId: string, expectedRevision: number, edits: TrackedEdit[]): ClipRecord {
    this.touchActivity();
    this.store.requireProject(projectId);
    const cleanClipId = assertClipId(clipId);
    const source = this.getSource(projectId, cleanClipId);
    const clip = this.store.getClip(projectId, cleanClipId);
    if (clip.revision !== expectedRevision) {
      throw new BridgeError('Bản nháp đã thay đổi, cần tải lại trước khi lưu', 409, 'STALE_REVISION', { clip });
    }
    if (!Array.isArray(edits)) {
      throw new BridgeError('Danh sách thao tác không hợp lệ', 400, 'INVALID_EDITS');
    }
    const cloned = structuredClone(edits);
    replay(source, draftFor(source, cloned));

    clip.edits = cloned;
    clip.redo = [];
    clip.revision += 1;
    delete clip.artApproval;
    this.store.saveClip(projectId, clip);
    this.emit(projectId, {
      type: 'clip.saved',
      clipId: cleanClipId,
      revision: clip.revision,
    });
    return clip;
  }

  /** A window may only undo or redo the state it is showing, or it would take back another window's work. */
  private assertShown(clip: ClipRecord, expectedRevision: number): void {
    if (clip.revision !== expectedRevision) {
      throw new BridgeError('Bản nháp đã thay đổi ở nơi khác, hãy xem lại trước khi hoàn tác hoặc làm lại', 409, 'STALE_REVISION', { clip });
    }
  }

  undo(projectId: string, clipId: string, expectedRevision: number): ClipRecord {
    this.touchActivity();
    this.store.requireProject(projectId);
    const cleanClipId = assertClipId(clipId);
    const source = this.getSource(projectId, cleanClipId);
    const clip = this.store.getClip(projectId, cleanClipId);
    this.assertShown(clip, expectedRevision);
    if (clip.edits.length === 0) {
      throw new BridgeError('Không có thao tác nào để hoàn tác', 400, 'NOTHING_TO_UNDO');
    }
    const { edits, removed } = undoTransaction(clip.edits);
    replay(source, draftFor(source, edits));
    clip.edits = edits;
    clip.redo.push(removed);
    clip.revision += 1;
    delete clip.artApproval;
    this.store.saveClip(projectId, clip);
    this.emit(projectId, {
      type: 'clip.undo',
      clipId: cleanClipId,
      revision: clip.revision,
    });
    return clip;
  }

  redo(projectId: string, clipId: string, expectedRevision: number): ClipRecord {
    this.touchActivity();
    this.store.requireProject(projectId);
    const cleanClipId = assertClipId(clipId);
    const source = this.getSource(projectId, cleanClipId);
    const clip = this.store.getClip(projectId, cleanClipId);
    this.assertShown(clip, expectedRevision);
    const nextGroup = clip.redo.pop();
    if (!nextGroup) {
      throw new BridgeError('Không có thao tác nào để làm lại', 400, 'NOTHING_TO_REDO');
    }
    const edits: TrackedEdit[] = [...clip.edits, ...nextGroup];
    replay(source, draftFor(source, edits));
    clip.edits = edits;
    clip.revision += 1;
    delete clip.artApproval;
    this.store.saveClip(projectId, clip);
    this.emit(projectId, {
      type: 'clip.redo',
      clipId: cleanClipId,
      revision: clip.revision,
    });
    return clip;
  }

  approveArt(projectId: string, clipId: string, expectedRevision: number, note?: string): ClipRecord {
    this.touchActivity();
    this.store.requireProject(projectId);
    const cleanClipId = assertClipId(clipId);
    this.getSource(projectId, cleanClipId);
    const clip = this.store.getClip(projectId, cleanClipId);
    if (clip.revision !== expectedRevision) {
      throw new BridgeError('Phiên bản clip đã đổi, cần xem lại trước khi duyệt mỹ thuật', 409, 'STALE_REVISION', { clip });
    }
    clip.artApproval = {
      revision: clip.revision,
      at: new Date().toISOString(),
      ...(note ? { note } : {}),
    };
    this.store.saveClip(projectId, clip);
    this.emit(projectId, {
      type: 'clip.art_approved',
      clipId: cleanClipId,
      revision: clip.revision,
    });
    return clip;
  }

  private assertCandidatesEligible(
    job: StoredJob,
    candidates: readonly Candidate[],
    action: 'accept' | 'reject',
  ): void {
    if (job.state === 'done') {
      throw new BridgeError('Công việc đã hoàn tất', 409, 'JOB_DONE');
    }
    if (job.state === 'running' || job.state === 'waiting' || job.steps.some(s => !isFinishedState(s.state))) {
      throw new BridgeError(
        action === 'accept'
          ? 'Công việc đang chạy, cần dừng trước khi chốt'
          : 'Công việc đang chạy, cần dừng trước khi từ chối',
        409,
        'JOB_LIVE',
      );
    }
    for (const cand of candidates) {
      if (cand.state === 'receiving') {
        throw new BridgeError('Ứng viên đang nhận dữ liệu, cần dừng trước', 409, 'CANDIDATE_LIVE');
      }
      if (cand.state === 'rejected') {
        throw new BridgeError('Ứng viên đã bị từ chối', 409, 'CANDIDATE_REJECTED');
      }
      if (cand.state === 'accepted') {
        throw new BridgeError('Ứng viên đã được chấp nhận', 409, 'CANDIDATE_ACCEPTED');
      }
    }
  }

  private buildFreeRegionProposal(
    source: Source,
    snapshot: Snapshot,
    candidate: Candidate,
    target: FreeRegionTarget,
  ): Proposal {
    if (snapshot.structure !== 'free' || candidate.frames === undefined) {
      throw new BridgeError('Ghép vùng theo cặp khung chỉ áp dụng cho phương án cấu trúc tự do', 400, 'NOT_FREE_VARIANT');
    }
    const free = freeState(source, withBatches(snapshot, candidate), candidate.frames);
    const snapState = replay(source, snapshot.draft);
    const [w, h] = source.motion.canvas;
    const allowedFrames = new Set(snapshot.scope.frames);

    if (!Array.isArray(target.pairs) || target.pairs.length === 0) {
      throw new BridgeError('Thiếu cặp khung đối chiếu', 400, 'INVALID_FREE_PAIRS');
    }
    for (const [baseFrame] of target.pairs) {
      if (!Number.isInteger(baseFrame) || !allowedFrames.has(baseFrame)) {
        throw new BridgeError(`Khung nền ${String(baseFrame)} nằm ngoài phạm vi`, 400, 'INVALID_FREE_PAIRS');
      }
      const hasRegions = Object.hasOwn(snapshot.scope.regions, baseFrame) && snapshot.scope.regions[baseFrame] !== undefined;
      const allowedRects = hasRegions ? snapshot.scope.regions[baseFrame] : undefined;
      const rects = Array.isArray(target.regions)
        ? target.regions
        : (Object.hasOwn(target.regions, baseFrame) ? target.regions[baseFrame] : []);
      for (const rect of rects) {
        if (!Array.isArray(rect) || rect.length !== 4 || !validRect(rect, w, h)) {
          throw new BridgeError('Vùng chọn ngoài ô', 400, 'INVALID_FREE_REGIONS');
        }
        if (allowedRects !== undefined) {
          const [x0, y0, x1, y1] = rect;
          for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
              if (!allowedRects.some(r => inRect(x, y, r))) {
                throw new BridgeError(`Vùng chọn khung ${baseFrame} nằm ngoài phạm vi được phép`, 400, 'INVALID_FREE_REGIONS');
              }
            }
          }
        }
      }
    }

    const pixels = takeRegion(snapState.pixels, free.pixels, target.pairs, target.regions, w);
    const by = candidate.batches.at(-1)?.by ?? candidate.id;
    const touched = new Map<number, ProposalFrameTouched>();
    let group = 0;

    for (const [baseFrame] of target.pairs) {
      const rects = Array.isArray(target.regions)
        ? target.regions
        : (Object.hasOwn(target.regions, baseFrame) ? target.regions[baseFrame] : []);
      let pf = touched.get(baseFrame);
      if (!pf) {
        pf = { pixels: new Map(), joints: new Map() };
        touched.set(baseFrame, pf);
      }
      const g = group++;
      for (const [x0, y0, x1, y1] of rects) {
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            pf.pixels.set(y * w + x, { by, group: g });
          }
        }
      }
    }

    return {
      snapshotId: snapshot.id,
      pixels,
      motion: snapState.motion,
      touched,
    };
  }

  private resolvePreviewTarget(
    projectId: string,
    target: PreviewTarget,
    requireEligible: boolean,
  ): {
    source: Source;
    snapshot: Snapshot;
    clip: ClipRecord;
    job: StoredJob;
    candidates: Candidate[];
    result: PreviewResult;
  } {
    this.store.requireProject(projectId);

    if (typeof target === 'string') {
      const cand = this.store.getCandidate(projectId, target);
      if (!cand) throw new BridgeError('Không tìm thấy ứng viên', 404, 'CANDIDATE_NOT_FOUND');
      const job = this.store.getJob(projectId, cand.jobId);
      if (!job) throw new BridgeError('Không tìm thấy công việc', 404, 'JOB_NOT_FOUND');
      if (requireEligible) this.assertCandidatesEligible(job, [cand], 'accept');
      const snapshot = this.store.getSnapshot(projectId, cand.snapshotId);
      if (!snapshot) throw new BridgeError('Không tìm thấy bản chụp', 404, 'SNAPSHOT_NOT_FOUND');
      const source = this.getSource(projectId, snapshot.clipId);
      const clip = this.store.getClip(projectId, snapshot.clipId);

      if (snapshot.structure === 'free' && cand.frames !== undefined) {
        const free = freeState(source, withBatches(snapshot, cand), cand.frames);
        const emptyProp: Proposal = {
          snapshotId: snapshot.id,
          pixels: replay(source, snapshot.draft).pixels,
          motion: replay(source, snapshot.draft).motion,
          touched: new Map(),
        };
        const basePlan = planMerge(source, snapshot, emptyProp, clip.edits, clip.revision);
        const planKey = sha256Hex(JSON.stringify({
          kind: 'free',
          snapshotId: snapshot.id,
          revision: clip.revision,
          draftKey: basePlan.draftKey,
          candidates: [candidateFingerprint(cand)],
          target: { candidateId: cand.id },
        }));
        return {
          source,
          snapshot,
          clip,
          job,
          candidates: [cand],
          result: {
            kind: 'free',
            variant: {
              candidateId: cand.id,
              snapshotId: snapshot.id,
              revision: clip.revision,
              draftKey: basePlan.draftKey,
              frames: structuredClone(cand.frames),
              phases: cand.frames.map(f => f.phase),
              motion: free.motion,
            },
            planKey,
          },
        };
      }

      if (snapshot.structure === 'free' && cand.frames === undefined && cand.batches.length === 0) {
        throw new BridgeError('Ứng viên cấu trúc tự do chưa có dữ liệu frames hoặc thao tác', 400, 'MISSING_FREE_FRAMES');
      }

      const prop = proposalOf(source, snapshot, cand);
      const plan = planMerge(source, snapshot, prop, clip.edits, clip.revision);
      const planKey = sha256Hex(JSON.stringify({
        kind: 'merge',
        snapshotId: snapshot.id,
        revision: clip.revision,
        draftKey: plan.draftKey,
        candidates: [candidateFingerprint(cand)],
        target: { candidateId: cand.id },
      }));
      return {
        source,
        snapshot,
        clip,
        job,
        candidates: [cand],
        result: { kind: 'merge', plan, planKey },
      };
    }

    if (isFreeRegionTarget(target)) {
      const cand = this.store.getCandidate(projectId, target.candidateId);
      if (!cand) throw new BridgeError('Không tìm thấy ứng viên', 404, 'CANDIDATE_NOT_FOUND');
      const job = this.store.getJob(projectId, cand.jobId);
      if (!job) throw new BridgeError('Không tìm thấy công việc', 404, 'JOB_NOT_FOUND');
      if (requireEligible) this.assertCandidatesEligible(job, [cand], 'accept');
      const snapshot = this.store.getSnapshot(projectId, cand.snapshotId);
      if (!snapshot) throw new BridgeError('Không tìm thấy bản chụp', 404, 'SNAPSHOT_NOT_FOUND');
      const source = this.getSource(projectId, snapshot.clipId);
      const clip = this.store.getClip(projectId, snapshot.clipId);
      const prop = this.buildFreeRegionProposal(source, snapshot, cand, target);
      const plan = planMerge(source, snapshot, prop, clip.edits, clip.revision);
      const planKey = sha256Hex(JSON.stringify({
        kind: 'free-region',
        snapshotId: snapshot.id,
        revision: clip.revision,
        draftKey: plan.draftKey,
        candidates: [candidateFingerprint(cand)],
        target,
      }));
      return {
        source,
        snapshot,
        clip,
        job,
        candidates: [cand],
        result: { kind: 'merge', plan, planKey },
      };
    }

    if (!isPlainObject(target) || typeof target.base !== 'string' || !Array.isArray(target.pieces)) {
      throw new BridgeError('Cấu hình ghép phương án không hợp lệ', 400, 'INVALID_COMPOSITION');
    }
    const baseCand = this.store.getCandidate(projectId, target.base);
    if (!baseCand) throw new BridgeError('Không tìm thấy ứng viên nền', 404, 'CANDIDATE_NOT_FOUND');
    const job = this.store.getJob(projectId, baseCand.jobId);
    if (!job) throw new BridgeError('Không tìm thấy công việc', 404, 'JOB_NOT_FOUND');
    const snapshot = this.store.getSnapshot(projectId, baseCand.snapshotId);
    if (!snapshot) throw new BridgeError('Không tìm thấy bản chụp', 404, 'SNAPSHOT_NOT_FOUND');

    const candidates: Candidate[] = [baseCand];
    const seenIds = new Set<string>([baseCand.id]);
    for (const piece of target.pieces) {
      const c = this.store.getCandidate(projectId, piece.candidateId);
      if (!c) throw new BridgeError(`Không tìm thấy ứng viên mảnh ghép: ${piece.candidateId}`, 404, 'CANDIDATE_NOT_FOUND');
      if (c.snapshotId !== snapshot.id) {
        throw new BridgeError('Các mảnh ghép không cùng một bản chụp', 400, 'SNAPSHOT_MISMATCH');
      }
      if (!seenIds.has(c.id)) {
        seenIds.add(c.id);
        candidates.push(c);
      }
    }
    if (requireEligible) this.assertCandidatesEligible(job, candidates, 'accept');

    const source = this.getSource(projectId, snapshot.clipId);
    const clip = this.store.getClip(projectId, snapshot.clipId);
    const prop = compose(source, snapshot, candidates, target);
    const plan = planMerge(source, snapshot, prop, clip.edits, clip.revision);
    const planKey = sha256Hex(JSON.stringify({
      kind: 'compose',
      snapshotId: snapshot.id,
      revision: clip.revision,
      draftKey: plan.draftKey,
      candidates: candidates.map(candidateFingerprint),
      target,
    }));
    return {
      source,
      snapshot,
      clip,
      job,
      candidates,
      result: { kind: 'merge', plan, planKey },
    };
  }

  preview(projectId: string, target: PreviewTarget): PreviewResult {
    this.touchActivity();
    return this.resolvePreviewTarget(projectId, target, false).result;
  }

  accept(
    projectId: string,
    target: PreviewTarget,
    expectedRevision: number,
    decision: Decision,
    planKey: string,
  ): AcceptResult {
    this.touchActivity();
    if (typeof planKey !== 'string' || planKey.length === 0) {
      throw new BridgeError('Thiếu mã planKey từ lần xem trước', 400, 'MISSING_PLAN_KEY');
    }

    const resolved = this.resolvePreviewTarget(projectId, target, true);
    const { source, snapshot, clip, job, candidates, result } = resolved;

    if (clip.revision !== expectedRevision || result.planKey !== planKey) {
      throw new BridgeError(
        'Bản nháp hoặc đề xuất đã thay đổi sau khi xem trước',
        409,
        clip.revision !== expectedRevision ? 'STALE_REVISION' : 'STALE_PLAN',
        {
          clip,
          planKey: result.planKey,
          ...(result.kind === 'merge' ? { plan: result.plan } : { variant: result.variant }),
        },
      );
    }

    if (result.kind === 'free') {
      const cand = candidates[0];
      const storedVariant: StoredVariant = {
        id: newId('var'),
        at: new Date().toISOString(),
        projectId,
        clipId: snapshot.clipId,
        jobId: job.id,
        candidateId: cand.id,
        snapshotId: snapshot.id,
        frames: result.variant.frames,
        phases: result.variant.phases,
        motion: result.variant.motion,
      };
      this.store.saveVariant(projectId, storedVariant);

      cand.state = 'accepted';
      this.store.saveCandidate(projectId, cand);
      if (job.mode === 'parallel') {
        for (const step of job.steps) {
          if (step.candidateId !== cand.id) {
            const other = this.store.getCandidate(projectId, step.candidateId);
            if (other && other.state !== 'accepted' && other.state !== 'rejected') {
              other.state = 'rejected';
              this.store.saveCandidate(projectId, other);
            }
          }
        }
      }
      const updatedJob = this.mutateJob(projectId, job.id, (j, q) => {
        j.state = 'done';
        q({
          type: 'variant.accepted',
          jobId: j.id,
          candidateId: cand.id,
          clipId: snapshot.clipId,
          variantId: storedVariant.id,
        });
        return { save: true, result: j };
      })!;

      this.maybeScheduleIdle();
      return { kind: 'free', variant: storedVariant, candidate: cand, job: updatedJob };
    }

    const txId = newId('tx');
    const before = structuredClone(clip.edits);
    const after = applyPlan(source, clip.edits, result.plan, decision, txId);
    if (after.length === before.length) {
      // An empty transaction would make the next undo take back the owner's previous stroke.
      throw new BridgeError('Không có thay đổi nào để nhận với lựa chọn hiện tại. Bản nháp giữ nguyên', 400, 'NOTHING_TO_ACCEPT');
    }
    const fromRevision = clip.revision;
    const toRevision = fromRevision + 1;
    const candidateIds = candidates.map(c => c.id);
    const tx: Transaction = {
      id: txId,
      at: new Date().toISOString(),
      jobId: job.id,
      candidateIds,
      before,
      after,
      decision: structuredClone(decision),
      fromRevision,
      toRevision,
    };
    clip.edits = after;
    clip.redo = [];
    clip.revision = toRevision;
    clip.transactions.push(tx);
    delete clip.artApproval;
    this.store.saveClip(projectId, clip);

    for (const c of candidates) {
      c.state = 'accepted';
      this.store.saveCandidate(projectId, c);
    }
    if (job.mode === 'parallel') {
      for (const step of job.steps) {
        if (!candidateIds.includes(step.candidateId)) {
          const other = this.store.getCandidate(projectId, step.candidateId);
          if (other && other.state !== 'accepted' && other.state !== 'rejected') {
            other.state = 'rejected';
            this.store.saveCandidate(projectId, other);
          }
        }
      }
    }
    this.mutateJob(projectId, job.id, (j, q) => {
      j.state = 'done';
      q({
        type: 'merge.accepted',
        jobId: j.id,
        clipId: clip.clipId,
        revision: toRevision,
        txId,
      });
      return { save: true, result: undefined };
    });

    this.maybeScheduleIdle();
    return { kind: 'merge', clip, plan: result.plan, planKey: result.planKey, transaction: tx };
  }

  reject(projectId: string, candidateId: string): Candidate {
    this.touchActivity();
    this.store.requireProject(projectId);
    const cand = this.store.getCandidate(projectId, candidateId);
    if (!cand) throw new BridgeError('Không tìm thấy ứng viên', 404, 'CANDIDATE_NOT_FOUND');
    const job = this.store.getJob(projectId, cand.jobId);
    if (!job) throw new BridgeError('Không tìm thấy công việc', 404, 'JOB_NOT_FOUND');

    this.assertCandidatesEligible(job, [cand], 'reject');

    cand.state = 'rejected';
    this.store.saveCandidate(projectId, cand);

    this.mutateJob(projectId, job.id, (freshJob, q) => {
      const allCand = freshJob.steps
        .map(s => this.store.getCandidate(projectId, s.candidateId))
        .filter((c): c is Candidate => !!c);
      if (freshJob.state === 'waiting-owner' && allCand.every(c => c.state === 'rejected' || c.state === 'accepted')) {
        freshJob.state = allCand.some(c => c.state === 'accepted') ? 'done' : 'cancelled';
      }
      q({
        type: 'candidate.rejected',
        jobId: freshJob.id,
        candidateId: cand.id,
      });
      return { save: true, result: undefined };
    });

    this.maybeScheduleIdle();
    return cand;
  }

  async handover(projectId: string, input: HandoverInput): Promise<StoredJob> {
    this.touchActivity();
    const cleanProjectId = assertProjectId(projectId);
    const project = this.store.requireProject(cleanProjectId);

    if (!isPlainObject(input)) {
      throw new BridgeError('Dữ liệu giao việc không hợp lệ', 400, 'INVALID_HANDOVER');
    }
    const reqId = assertEntityId(input.requestId, 'requestId');
    const reqKey = `${cleanProjectId}\0${reqId}`;

    const existingJobId = this.requestIndex.get(reqKey) ?? project.requestJobs[reqId];
    if (existingJobId) {
      const existingJob = this.store.getJob(cleanProjectId, existingJobId);
      if (existingJob) {
        this.requestIndex.set(reqKey, existingJob.id);
        return existingJob;
      }
    }
    const inflight = this.pendingHandovers.get(reqKey);
    if (inflight) return inflight;

    const promise = this.performHandover(cleanProjectId, reqId, input);
    this.pendingHandovers.set(reqKey, promise);
    try {
      return await promise;
    } finally {
      this.pendingHandovers.delete(reqKey);
      this.maybeScheduleIdle();
    }
  }

  private async performHandover(projectId: string, reqId: string, input: HandoverInput): Promise<StoredJob> {
    const reqKey = `${projectId}\0${reqId}`;
    const existingPre = this.requestIndex.get(reqKey) ?? this.store.requireProject(projectId).requestJobs[reqId];
    if (existingPre) {
      const existing = this.store.getJob(projectId, existingPre);
      if (existing) {
        this.requestIndex.set(reqKey, existing.id);
        return existing;
      }
    }

    const clipId = assertClipId(input.clipId);
    const source = this.getSource(projectId, clipId);
    const initialClip = this.store.getClip(projectId, clipId);
    if (initialClip.revision !== input.expectedRevision) {
      throw new BridgeError('Phiên bản clip đã cũ, không thể giao việc', 409, 'STALE_REVISION', { clip: initialClip });
    }

    if (!VALID_STRUCTURE.has(input.structure)) {
      throw new BridgeError('Cấu trúc không hợp lệ', 400, 'INVALID_STRUCTURE');
    }
    if (input.structure === 'free' && source.origin) {
      throw new BridgeError('Đạo cụ và tile chỉ sửa pixel trên khung có sẵn', 400, 'PIXELS_ONLY');
    }
    if (input.structure === 'free' && source.motion.travel !== undefined) {
      throw new BridgeError('Lịch di chuyển khóa cấu trúc tự do', 400, 'TRAVEL_LOCKS_FREE');
    }
    if (!VALID_MODES.has(input.mode)) {
      throw new BridgeError('Chế độ làm việc không hợp lệ', 400, 'INVALID_MODE');
    }
    if (!VALID_RECEIVE.has(input.receive)) {
      throw new BridgeError('Chế độ nhận kết quả không hợp lệ', 400, 'INVALID_RECEIVE');
    }

    if (typeof input.instruction !== 'string' || input.instruction.trim().length === 0) {
      throw new BridgeError('Thiếu chỉ dẫn cho agent', 400, 'EMPTY_INSTRUCTION');
    }
    if (Buffer.byteLength(input.instruction, 'utf8') > MAX_TEXT_BYTES) {
      throw new BridgeError('Chỉ dẫn vượt quá giới hạn 64 KB', 400, 'INSTRUCTION_TOO_LARGE');
    }
    if (input.sharedChat !== undefined) {
      if (typeof input.sharedChat !== 'string') {
        throw new BridgeError('Đoạn chat chia sẻ không hợp lệ', 400, 'INVALID_SHARED_CHAT');
      }
      if (Buffer.byteLength(input.sharedChat, 'utf8') > MAX_TEXT_BYTES) {
        throw new BridgeError('Đoạn chat chia sẻ vượt quá giới hạn 64 KB', 400, 'SHARED_CHAT_TOO_LARGE');
      }
    }

    this.validateScope(source, input.scope);

    if (!Array.isArray(input.steps) || input.steps.length === 0) {
      throw new BridgeError('Cần ít nhất một bước thực hiện', 400, 'EMPTY_STEPS');
    }
    if (input.mode === 'single' && input.steps.length !== 1) {
      throw new BridgeError('Chế độ đơn chỉ nhận đúng một bước', 400, 'SINGLE_ONE_STEP');
    }

    const sessionChecks: { agent: AgentName; sessionId: string }[] = [];
    for (const s of input.steps) {
      if (!isPlainObject(s) || !VALID_AGENTS.has(s.agent) || !VALID_VIA.has(s.via)) {
        throw new BridgeError('Cấu hình bước thực hiện không hợp lệ', 400, 'INVALID_STEP');
      }
      if (!Array.isArray(s.fallback)) {
        throw new BridgeError('Danh sách dự phòng không hợp lệ', 400, 'INVALID_FALLBACK');
      }
      const seenFallback = new Set<AgentName>();
      for (const fb of s.fallback) {
        if (!VALID_AGENTS.has(fb)) {
          throw new BridgeError('Agent dự phòng không hợp lệ', 400, 'INVALID_FALLBACK');
        }
        if (seenFallback.has(fb)) {
          throw new BridgeError(`Agent dự phòng bị lặp: ${fb}`, 400, 'DUPLICATE_FALLBACK');
        }
        seenFallback.add(fb);
      }
      if (s.sessionId !== undefined) {
        if (typeof s.sessionId !== 'string' || s.sessionId.trim().length === 0) {
          throw new BridgeError('Mã phiên không hợp lệ', 400, 'INVALID_SESSION');
        }
        sessionChecks.push({ agent: s.agent, sessionId: s.sessionId });
      }
    }

    const discoveredSessions = new Map<AgentName, string[]>();
    for (const check of sessionChecks) {
      const known = this.store.requireProject(projectId).knownSessions[check.agent] ?? [];
      if (!known.includes(check.sessionId)) {
        const link = this.links[check.agent];
        const dir = this.workDirFor(projectId, check.agent);
        const fromLink = link ? await link.sessions(dir) : [];
        if (!fromLink.includes(check.sessionId)) {
          throw new BridgeError(`Phiên ${check.sessionId} chưa được biết của dự án`, 400, 'UNKNOWN_SESSION');
        }
        discoveredSessions.set(check.agent, fromLink);
      }
    }

    // Re-check deduplication and clip revision right before creating snapshot (Item 3).
    const existingPost = this.requestIndex.get(reqKey) ?? this.store.requireProject(projectId).requestJobs[reqId];
    if (existingPost) {
      const existing = this.store.getJob(projectId, existingPost);
      if (existing) {
        this.requestIndex.set(reqKey, existing.id);
        return existing;
      }
    }

    const clip = this.store.getClip(projectId, clipId);
    if (clip.revision !== input.expectedRevision) {
      throw new BridgeError('Phiên bản clip đã thay đổi trong lúc chuẩn bị giao việc', 409, 'STALE_REVISION', { clip });
    }

    const draft = draftFor(source, clip.edits);
    const replayed = replay(source, draft);
    const snapshot: Snapshot = {
      version: 1,
      id: newId('snap'),
      projectId,
      clipId,
      draft,
      revision: clip.revision,
      stateHash: stateHashOf(replayed),
      scope: structuredClone(input.scope),
      structure: input.structure,
    };

    const jobId = newId('job');
    const candidates: Candidate[] = [];
    const steps: Step[] = [];

    if (input.mode === 'parallel') {
      for (const s of input.steps) {
        const candidateId = newId('cand');
        candidates.push({
          id: candidateId,
          jobId,
          snapshotId: snapshot.id,
          batches: [],
          state: 'receiving',
        });
        steps.push({
          via: s.via,
          id: newId('step'),
          agent: s.agent,
          ...(s.role !== undefined ? { role: s.role } : {}),
          ...(s.model !== undefined ? { model: s.model } : {}),
          ...(s.sessionId !== undefined ? { sessionId: s.sessionId } : {}),
          fallback: [...s.fallback],
          candidateId,
          attempts: [],
          state: s.via === 'code' ? 'waiting-owner' : 'waiting',
        });
      }
    } else {
      const candidateId = newId('cand');
      candidates.push({
        id: candidateId,
        jobId,
        snapshotId: snapshot.id,
        batches: [],
        state: 'receiving',
      });
      input.steps.forEach((s, idx) => {
        const initialState: RunState = idx === 0 && s.via === 'code' ? 'waiting-owner' : 'waiting';
        steps.push({
          via: s.via,
          id: newId('step'),
          agent: s.agent,
          ...(s.role !== undefined ? { role: s.role } : {}),
          ...(s.model !== undefined ? { model: s.model } : {}),
          ...(s.sessionId !== undefined ? { sessionId: s.sessionId } : {}),
          fallback: [...s.fallback],
          candidateId,
          attempts: [],
          state: initialState,
        });
      });
    }

    const initialJobState: RunState = steps.every(s => s.state === 'waiting-owner')
      ? 'waiting-owner'
      : 'waiting';

    const job: StoredJob = {
      id: jobId,
      requestId: reqId,
      projectId,
      snapshotId: snapshot.id,
      mode: input.mode,
      receive: input.receive,
      instruction: input.instruction,
      ...(input.sharedChat !== undefined ? { sharedChat: input.sharedChat } : {}),
      steps,
      state: initialJobState,
      createdAt: new Date().toISOString(),
    };

    // Persist everything BEFORE any agent starts; embed requestId inside job file for crash-safe dedup (Item 2).
    this.store.saveSnapshot(projectId, snapshot);
    for (const c of candidates) {
      this.store.saveCandidate(projectId, c);
    }
    this.store.saveJob(projectId, job);
    this.requestIndex.set(reqKey, job.id);

    this.store.mutateProject(projectId, fresh => {
      let changed = false;
      if (fresh.requestJobs[reqId] !== job.id) {
        fresh.requestJobs[reqId] = job.id;
        changed = true;
      }
      for (const [agent, found] of discoveredSessions) {
        const merged = new Set([...(fresh.knownSessions[agent] ?? []), ...found]);
        const list = [...merged];
        if (list.length !== (fresh.knownSessions[agent]?.length ?? 0)) {
          fresh.knownSessions[agent] = list;
          changed = true;
        }
      }
      return { changed, result: undefined };
    });

    this.emit(projectId, {
      type: 'job.created',
      jobId: job.id,
      clipId,
      state: job.state,
    });

    void this.pump();
    return job;
  }

  private validateScope(source: Source, scope: Scope): void {
    if (!isPlainObject(scope) || !Array.isArray(scope.frames) || scope.frames.length === 0) {
      throw new BridgeError('Phạm vi khung hình không được rỗng', 400, 'EMPTY_SCOPE');
    }
    const [w, h] = source.motion.canvas;
    const count = source.motion.count;
    const frameSet = new Set<number>();
    for (const f of scope.frames) {
      if (!Number.isInteger(f) || f < 1 || f > count) {
        throw new BridgeError(`Khung ${String(f)} nằm ngoài clip`, 400, 'INVALID_SCOPE_FRAME');
      }
      frameSet.add(f);
    }
    if (!isPlainObject(scope.regions)) {
      throw new BridgeError('Vùng chọn phạm vi không hợp lệ', 400, 'INVALID_SCOPE_REGIONS');
    }
    for (const [k, rects] of Object.entries(scope.regions)) {
      const f = Number(k);
      if (!Number.isInteger(f) || !frameSet.has(f) || !Array.isArray(rects)) {
        throw new BridgeError(`Vùng chọn cho khung ${k} không hợp lệ`, 400, 'INVALID_SCOPE_REGIONS');
      }
      for (const r of rects) {
        if (!Array.isArray(r) || r.length !== 4 || !validRect(r, w, h)) {
          throw new BridgeError(`Hình chữ nhật vùng chọn khung ${k} không hợp lệ`, 400, 'INVALID_SCOPE_REGIONS');
        }
      }
    }
    if (!isPlainObject(scope.protect)) {
      throw new BridgeError('Danh sách pixel bảo vệ không hợp lệ', 400, 'INVALID_SCOPE_PROTECT');
    }
    for (const [k, indices] of Object.entries(scope.protect)) {
      const f = Number(k);
      if (!Number.isInteger(f) || f < 1 || f > count || !Array.isArray(indices)) {
        throw new BridgeError(`Danh sách bảo vệ khung ${k} không hợp lệ`, 400, 'INVALID_SCOPE_PROTECT');
      }
      for (const idx of indices) {
        if (!Number.isInteger(idx) || idx < 0 || idx >= w * h) {
          throw new BridgeError(`Chỉ số pixel bảo vệ không hợp lệ: ${String(idx)}`, 400, 'INVALID_SCOPE_PROTECT');
        }
      }
    }
  }

  private currentRoleStep(job: Job): Step | undefined {
    for (const s of job.steps) {
      if (s.state === 'done') continue;
      if (s.state === 'failed' || s.state === 'cancelled') return undefined;
      return s;
    }
    return undefined;
  }

  private nextFallbackAgent(step: Step): AgentName | undefined {
    const tried = new Set<AgentName>([step.agent, ...step.attempts.map(a => a.agent)]);
    for (const fb of step.fallback) {
      if (!tried.has(fb)) return fb;
    }
    return undefined;
  }

  private activeAgentForStep(step: Step): AgentName {
    if (step.attempts.length === 0) return step.agent;
    const last = step.attempts[step.attempts.length - 1];
    if (last.state === 'failed') {
      return this.nextFallbackAgent(step) ?? step.agent;
    }
    return last.agent;
  }

  private cancelRemainingRoleSteps(job: Job, afterStepId: string): void {
    let past = false;
    for (const s of job.steps) {
      if (s.id === afterStepId) {
        past = true;
        continue;
      }
      if (past && s.state === 'waiting') {
        s.state = 'cancelled';
      }
    }
  }

  async pump(): Promise<void> {
    if (this.closed) return;
    if (this.pumping) {
      this.pumpAgain = true;
      return;
    }
    this.pumping = true;
    try {
      do {
        this.pumpAgain = false;
        this.scheduleReadySteps();
      } while (this.pumpAgain && !this.closed);
    } finally {
      this.pumping = false;
      this.maybeScheduleIdle();
    }
  }

  private scheduleReadySteps(): void {
    if (this.closed || this.running.size >= this.maxRunning) return;

    const candidatesToLaunch: { projectId: string; jobId: string; stepId: string }[] = [];
    for (const project of this.store.listProjects()) {
      for (const job of this.store.listJobs(project.id)) {
        if (job.state !== 'waiting' && job.state !== 'running') continue;
        const runnable = job.mode === 'roles'
          ? (() => {
              const s = this.currentRoleStep(job);
              return s && s.state === 'waiting' ? [s] : [];
            })()
          : job.steps.filter(s => s.state === 'waiting');
        for (const step of runnable) {
          candidatesToLaunch.push({ projectId: project.id, jobId: job.id, stepId: step.id });
        }
      }
    }

    for (const item of candidatesToLaunch) {
      if (this.closed || this.running.size >= this.maxRunning) return;
      this.tryLaunchStep(item.projectId, item.jobId, item.stepId);
    }
  }

  private tryLaunchStep(projectId: string, jobId: string, stepId: string): void {
    const launch = this.mutateJob<{
      attemptId: string;
      agent: AgentName;
      sessionId: string | undefined;
      sessionKey: string;
      workDir: string;
      controller: AbortController;
    } | undefined>(projectId, jobId, (job, queueEvent) => {
      if (this.closed || (job.state !== 'waiting' && job.state !== 'running')) {
        return { save: false, result: undefined };
      }
      const step = job.steps.find(s => s.id === stepId);
      if (!step || step.state !== 'waiting') {
        return { save: false, result: undefined };
      }
      if (job.mode === 'roles' && this.currentRoleStep(job)?.id !== step.id) {
        return { save: false, result: undefined };
      }

      if (step.via === 'code') {
        step.state = 'waiting-owner';
        this.recomputeJobStateAfterStepChange(projectId, job, queueEvent);
        return { save: true, result: undefined };
      }

      const agent = this.activeAgentForStep(step);
      const freshProject = this.store.requireProject(projectId);
      const sessionId = job.mode === 'parallel'
        ? undefined
        : (agent === step.agent && step.sessionId ? step.sessionId : freshProject.sessions[agent]);
      const sessionKey = sessionId !== undefined
        ? `${projectId}:${agent}:id:${sessionId}`
        : job.mode === 'parallel'
          ? `${projectId}:${agent}:parallel:${step.id}`
          : `${projectId}:${agent}:default`;

      if (this.activeSessions.has(sessionKey)) {
        return { save: false, result: undefined };
      }
      if (sessionId === undefined && job.mode !== 'parallel') {
        const existingSession = freshProject.sessions[agent];
        if (existingSession && this.activeSessions.has(`${projectId}:${agent}:id:${existingSession}`)) {
          return { save: false, result: undefined };
        }
      }

      const attemptId = newId('att');
      const attempt: Attempt = {
        id: attemptId,
        agent,
        ...(sessionId !== undefined ? { sessionId } : {}),
        state: 'running',
        nextSeq: 1,
      };
      step.attempts.push(attempt);
      step.state = 'running';
      job.state = 'running';
      this.attemptIndex.set(attemptId, { projectId, jobId: job.id, stepId: step.id });

      const workDir = this.workDirFor(projectId, agent);
      const dirBusy = [...this.running.values()].some(r => r.workDir === workDir);
      if (!dirBusy) {
        clearDirectoryContents(workDir);
      }

      const controller = new AbortController();
      const now = Date.now();
      this.activeSessions.add(sessionKey);
      const ctrl: RunningAttemptControl = {
        projectId,
        jobId: job.id,
        stepId: step.id,
        attemptId,
        agent,
        workDir,
        controller,
        lastActivityAt: new Date(now).toISOString(),
        lastActivityMs: now,
        lastActivityEmitMs: 0,
        stalled: false,
      };
      this.running.set(attemptId, ctrl);
      this.armStallTimer(ctrl);
      this.streamBuffers.set(attemptId, {
        buf: '',
        totalBytes: 0,
        discardingLine: false,
        capped: false,
      });
      this.clearIdleTimer();

      queueEvent({
        type: 'attempt.started',
        jobId: job.id,
        stepId: step.id,
        attemptId,
        agent,
        state: 'running',
      });

      return {
        save: true,
        result: { attemptId, agent, sessionId, sessionKey, workDir, controller },
      };
    });

    if (!launch) return;

    const runPromise = this.runDirectAttempt(
      projectId,
      jobId,
      stepId,
      launch.attemptId,
      launch.agent,
      launch.sessionId,
      launch.sessionKey,
      launch.workDir,
      launch.controller,
    );
    this.inFlightRuns.add(runPromise);
    void runPromise.finally(() => {
      this.inFlightRuns.delete(runPromise);
      this.maybeScheduleIdle();
    });
  }

  private feedStreamDelta(
    projectId: string,
    jobId: string,
    stepId: string,
    attemptId: string,
    delta: string,
  ): void {
    const state = this.streamBuffers.get(attemptId);
    if (!state || state.capped) return;

    state.totalBytes += Buffer.byteLength(delta, 'utf8');
    if (state.totalBytes > MAX_ATTEMPT_OUTPUT_BYTES) {
      state.capped = true;
      state.buf = '';
      state.discardingLine = false;
      this.emit(projectId, {
        type: 'attempt.output_limit',
        jobId,
        stepId,
        attemptId,
        reasonCode: 'output_limit_exceeded',
      });
      return;
    }

    state.buf += delta;
    let unreadableCount = 0;
    let nl = state.buf.indexOf('\n');
    while (nl >= 0) {
      const rawLine = state.buf.slice(0, nl);
      state.buf = state.buf.slice(nl + 1);
      if (state.discardingLine) {
        state.discardingLine = false;
      } else if (Buffer.byteLength(rawLine, 'utf8') > MAX_LINE_BYTES) {
        this.emit(projectId, {
          type: 'line.rejected',
          jobId,
          stepId,
          attemptId,
          reasonCode: 'line_too_large',
        });
      } else {
        if (this.tryReceiveRawLine(rawLine, jobId, attemptId) === 'unreadable') {
          unreadableCount++;
        }
      }
      nl = state.buf.indexOf('\n');
    }

    if (unreadableCount > 0) {
      this.recordUnreadableLines(projectId, jobId, stepId, attemptId, unreadableCount);
    }

    if (!state.discardingLine && Buffer.byteLength(state.buf, 'utf8') > MAX_LINE_BYTES) {
      state.discardingLine = true;
      state.buf = '';
      this.emit(projectId, {
        type: 'line.rejected',
        jobId,
        stepId,
        attemptId,
        reasonCode: 'line_too_large',
      });
    }
  }

  private flushStreamBuffer(
    projectId: string,
    jobId: string,
    stepId: string,
    attemptId: string,
  ): void {
    const state = this.streamBuffers.get(attemptId);
    if (!state || state.capped) return;
    const rem = state.buf;
    state.buf = '';
    if (state.discardingLine) {
      state.discardingLine = false;
      return;
    }
    if (rem.trim().length === 0) return;
    if (Buffer.byteLength(rem, 'utf8') > MAX_LINE_BYTES) {
      this.emit(projectId, {
        type: 'line.rejected',
        jobId,
        stepId,
        attemptId,
        reasonCode: 'line_too_large',
      });
      return;
    }
    if (this.tryReceiveRawLine(rem, jobId, attemptId) === 'unreadable') {
      this.recordUnreadableLines(projectId, jobId, stepId, attemptId, 1);
    }
  }

  private recordUnreadableLines(
    projectId: string,
    jobId: string,
    stepId: string,
    attemptId: string,
    addCount: number,
  ): void {
    if (addCount <= 0) return;
    this.mutateJob(projectId, jobId, (job, queueEvent) => {
      if (isFinishedState(job.state)) return { save: false, result: undefined };
      const step = job.steps.find(s => s.id === stepId);
      if (!step || isFinishedState(step.state)) return { save: false, result: undefined };
      const attempt = step.attempts.find(a => a.id === attemptId);
      const latest = step.attempts[step.attempts.length - 1];
      if (!attempt || !latest || latest.id !== attemptId) {
        return { save: false, result: undefined };
      }
      attempt.unreadableLines = (attempt.unreadableLines ?? 0) + addCount;
      queueEvent({
        type: 'line.unreadable',
        jobId: job.id,
        stepId: step.id,
        attemptId: attempt.id,
        count: attempt.unreadableLines,
        reasonCode: 'unreadable_line',
      });
      return { save: true, result: undefined };
    });
  }

  private tryReceiveRawLine(rawLine: string, expectedJobId: string, attemptId: string): 'ok' | 'empty' | 'unreadable' {
    const trimmed = rawLine.trim();
    if (!trimmed) return 'empty';
    if (!trimmed.startsWith('{')) return 'unreadable';
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return 'unreadable';
    }
    if (!isPlainObject(parsed) || parsed.jobId !== expectedJobId) return 'unreadable';
    this.receive(attemptId, parsed as unknown as AgentLine);
    return 'ok';
  }

  private async runDirectAttempt(
    projectId: string,
    jobId: string,
    stepId: string,
    attemptId: string,
    agent: AgentName,
    initialSessionId: string | undefined,
    sessionKey: string,
    workDir: string,
    controller: AbortController,
  ): Promise<void> {
    const heldSessionKeys = new Set<string>([sessionKey]);
    let result: RunResult;
    let wasStalled = false;
    try {
      const link = this.links[agent];
      if (!link) {
        result = { status: 'failed', error: `Agent ${agent} chưa được cấu hình` };
      } else {
        const job = this.store.getJob(projectId, jobId)!;
        const step = job.steps.find(s => s.id === stepId)!;
        const snapshot = this.store.getSnapshot(projectId, job.snapshotId)!;
        const candidate = this.store.getCandidate(projectId, step.candidateId)!;
        const source = this.getSource(projectId, snapshot.clipId);
        const lessons = this.store.listLessons(projectId);
        const prompt = buildPrompt(source, snapshot, step, job, candidate.batches, lessons, agent, candidate.frames);

        result = await link.run({
          cwd: workDir,
          prompt,
          // Item 14: Only pass step.model for the primary agent, never to fallback agents.
          ...(agent === step.agent && step.model !== undefined ? { model: step.model } : {}),
          ...(initialSessionId !== undefined ? { sessionId: initialSessionId } : {}),
          signal: controller.signal,
          onActivity: () => {
            if (this.closed) return;
            this.recordAttemptActivity(attemptId);
          },
          onSession: (id: string) => {
            if (!id || this.closed) return;
            this.recordAttemptActivity(attemptId);
            const idKey = `${projectId}:${agent}:id:${id}`;
            this.activeSessions.add(idKey);
            heldSessionKeys.add(idKey);
            this.recordAttemptSession(projectId, jobId, stepId, attemptId, agent, id);
          },
          onText: (delta: string) => {
            if (this.closed) return;
            this.recordAttemptActivity(attemptId);
            this.feedStreamDelta(projectId, jobId, stepId, attemptId, delta);
          },
        });
        if (!this.closed) {
          this.flushStreamBuffer(projectId, jobId, stepId, attemptId);
          if (result.sessionId) {
            this.recordAttemptSession(projectId, jobId, stepId, attemptId, agent, result.sessionId);
          }
        }
      }
    } catch (err) {
      result = { status: 'failed', error: err instanceof Error ? err.message : String(err) };
    } finally {
      const ctrl = this.running.get(attemptId);
      wasStalled = ctrl?.stalled === true;
      if (ctrl) {
        this.clearStallTimer(ctrl);
      }
      this.running.delete(attemptId);
      this.streamBuffers.delete(attemptId);
      // Item 15: Release every session key this attempt acquired.
      for (const key of heldSessionKeys) {
        this.activeSessions.delete(key);
      }
    }

    if (this.closed) return;
    this.finishAttempt(projectId, jobId, stepId, attemptId, result, { stalled: wasStalled });
    await this.pump();
  }

  private recordAttemptSession(
    projectId: string,
    jobId: string,
    stepId: string,
    attemptId: string,
    agent: AgentName,
    sessionId: string,
  ): void {
    if (!sessionId) return;
    const jobMode = this.mutateJob<WorkMode | undefined>(projectId, jobId, job => {
      const step = job.steps.find(s => s.id === stepId);
      const att = step?.attempts.find(a => a.id === attemptId);
      if (att && att.sessionId !== sessionId) {
        att.sessionId = sessionId;
        return { save: true, result: job.mode };
      }
      return { save: false, result: job.mode };
    });

    this.store.mutateProject(projectId, fresh => {
      const known = new Set(fresh.knownSessions[agent] ?? []);
      let changed = false;
      if (!known.has(sessionId)) {
        known.add(sessionId);
        fresh.knownSessions[agent] = [...known];
        changed = true;
      }
      if (jobMode && jobMode !== 'parallel' && fresh.sessions[agent] !== sessionId) {
        fresh.sessions[agent] = sessionId;
        changed = true;
      }
      return { changed, result: undefined };
    });
  }

  receive(attemptId: string, line: AgentLine): ReceiveCounts {
    const empty: ReceiveCounts = { outcome: 'ignored', accepted: 0, held: 0, duplicate: 0, rejected: 0, quarantined: 0 };
    const loc = this.attemptIndex.get(attemptId);
    if (!loc) return empty;
    if (!isPlainObject(line)) return empty;

    const counts = this.mutateJob<ReceiveCounts>(loc.projectId, loc.jobId, (job, queueEvent) => {
      if (line.jobId !== job.id) return { save: false, result: empty };

      const step = job.steps.find(s => s.id === loc.stepId);
      if (!step) return { save: false, result: empty };
      const currentAttempt = step.attempts[step.attempts.length - 1];
      const targetAttempt = step.attempts.find(a => a.id === attemptId);

      const isStaleAttempt =
        !targetAttempt ||
        !currentAttempt ||
        currentAttempt.id !== attemptId ||
        isFinishedState(targetAttempt.state) ||
        isFinishedState(step.state) ||
        isFinishedState(job.state) ||
        this.doneAttempts.has(attemptId);

      if (isStaleAttempt) {
        queueEvent({
          type: 'line.quarantined',
          jobId: job.id,
          stepId: step.id,
          attemptId,
          ...(typeof line.seq === 'number' ? { seq: line.seq } : {}),
          reasonCode: 'stale_attempt',
        });
        return { save: false, result: { outcome: 'quarantined', accepted: 0, held: 0, duplicate: 0, rejected: 0, quarantined: 1 } };
      }

      const seq = line.seq;
      if (typeof seq !== 'number' || !Number.isInteger(seq) || seq < 1) {
        queueEvent({
          type: 'line.invalid',
          jobId: job.id,
          stepId: step.id,
          attemptId,
          reasonCode: 'invalid_seq',
        });
        return { save: false, result: { outcome: 'rejected', accepted: 0, held: 0, duplicate: 0, rejected: 1, quarantined: 0 } };
      }

      if (seq < targetAttempt.nextSeq) {
        queueEvent({
          type: 'line.duplicate',
          jobId: job.id,
          stepId: step.id,
          attemptId,
          seq,
        });
        return { save: false, result: { outcome: 'duplicate', accepted: 0, held: 0, duplicate: 1, rejected: 0, quarantined: 0 } };
      }

      let held = this.heldLines.get(attemptId);
      if (seq > targetAttempt.nextSeq) {
        if (!held) {
          held = new Map();
          this.heldLines.set(attemptId, held);
        }
        if (held.has(seq)) {
          queueEvent({
            type: 'line.duplicate',
            jobId: job.id,
            stepId: step.id,
            attemptId,
            seq,
          });
          return { save: false, result: { outcome: 'duplicate', accepted: 0, held: 0, duplicate: 1, rejected: 0, quarantined: 0 } };
        }
        if (held.size >= MAX_HELD_LINES) {
          queueEvent({
            type: 'line.rejected',
            jobId: job.id,
            stepId: step.id,
            attemptId,
            seq,
            reasonCode: 'held_limit_exceeded',
          });
          return { save: false, result: { outcome: 'rejected', accepted: 0, held: 0, duplicate: 0, rejected: 1, quarantined: 0 } };
        }
        held.set(seq, line);
        if (step.via === 'code') {
          this.store.saveHeldLines(loc.projectId, attemptId, held);
        }
        queueEvent({
          type: 'line.held',
          jobId: job.id,
          stepId: step.id,
          attemptId,
          seq,
        });
        return { save: false, result: { outcome: 'held', accepted: 0, held: 1, duplicate: 0, rejected: 0, quarantined: 0 } };
      }

      // seq === targetAttempt.nextSeq
      let acceptedCount = 0;
      let rejectedCount = 0;
      let quarantinedCount = 0;

      const firstOutcome = this.applySequencedLine(loc.projectId, job, step, targetAttempt, line, queueEvent);
      if (firstOutcome === 'accepted') acceptedCount++;
      else rejectedCount++;
      targetAttempt.nextSeq += 1;

      held = this.heldLines.get(attemptId);
      while (held && held.has(targetAttempt.nextSeq) && !this.doneAttempts.has(attemptId)) {
        const nextLine = held.get(targetAttempt.nextSeq)!;
        held.delete(targetAttempt.nextSeq);
        const drainedOutcome = this.applySequencedLine(loc.projectId, job, step, targetAttempt, nextLine, queueEvent);
        if (drainedOutcome === 'accepted') acceptedCount++;
        else rejectedCount++;
        targetAttempt.nextSeq += 1;
      }

      if (this.doneAttempts.has(attemptId) && held && held.size > 0) {
        // Item 17: Any held lines beyond `done` are quarantined and dropped.
        const extraSeqs = [...held.keys()].sort((a, b) => a - b);
        for (const extraSeq of extraSeqs) {
          held.delete(extraSeq);
          quarantinedCount++;
          queueEvent({
            type: 'line.quarantined',
            jobId: job.id,
            stepId: step.id,
            attemptId,
            seq: extraSeq,
            reasonCode: 'stale_attempt',
          });
        }
      }

      if (held && held.size === 0) {
        this.heldLines.delete(attemptId);
      }
      if (step.via === 'code') {
        this.store.saveHeldLines(loc.projectId, attemptId, held ?? new Map());
      }

      return {
        save: true,
        result: {
          outcome: firstOutcome,
          accepted: acceptedCount,
          held: 0,
          duplicate: 0,
          rejected: rejectedCount,
          quarantined: quarantinedCount,
        },
      };
    });

    return counts ?? empty;
  }

  private applySequencedLine(
    projectId: string,
    job: StoredJob,
    step: Step,
    attempt: Attempt,
    line: AgentLine,
    queueEvent: (ev: QueuedEvent) => void,
  ): 'accepted' | 'rejected' {
    const candidate = this.store.getCandidate(projectId, step.candidateId);
    const snapshot = this.store.getSnapshot(projectId, job.snapshotId);
    if (!candidate || !snapshot) return 'rejected';
    const source = this.getSource(projectId, snapshot.clipId);

    if (line.type === 'progress') {
      const text = typeof line.text === 'string' ? line.text.slice(0, 500) : '';
      attempt.progress = text;
      queueEvent({
        type: 'attempt.progress',
        jobId: job.id,
        stepId: step.id,
        attemptId: attempt.id,
        seq: line.seq,
      });
      return 'accepted';
    }

    const refuse = (err: unknown) => {
      attempt.rejectedBatches = (attempt.rejectedBatches ?? 0) + 1;
      attempt.rejection = (err instanceof Error ? err.message : String(err)).slice(0, 200);
    };
    if (line.type === 'batch') {
      try {
        const soFarEdits: Edit[] = candidate.batches.flatMap(b => b.edits);
        checkLine(source, snapshot, soFarEdits, line.edits);
        const batch: Batch = {
          attemptId: attempt.id,
          seq: line.seq,
          by: attempt.agent,
          edits: structuredClone(line.edits),
        };
        candidate.batches.push(batch);
        this.attemptValidOutput.add(attempt.id);
        this.store.saveCandidate(projectId, candidate);
        queueEvent({
          type: 'batch.accepted',
          jobId: job.id,
          stepId: step.id,
          attemptId: attempt.id,
          candidateId: candidate.id,
          agent: attempt.agent,
          seq: line.seq,
          count: batch.edits.length,
        });
        return 'accepted';
      } catch (err) {
        refuse(err);
        queueEvent({
          type: 'batch.rejected',
          jobId: job.id,
          stepId: step.id,
          attemptId: attempt.id,
          candidateId: candidate.id,
          seq: line.seq,
          reasonCode: 'batch_invalid',
        });
        return 'rejected';
      }
    }

    if (line.type === 'frames') {
      if (snapshot.structure !== 'free') {
        refuse(Error('Chế độ đồng bộ không cho phép đổi cấu trúc khung'));
        queueEvent({
          type: 'frames.rejected',
          jobId: job.id,
          stepId: step.id,
          attemptId: attempt.id,
          candidateId: candidate.id,
          seq: line.seq,
          reasonCode: 'frames_invalid',
        });
        return 'rejected';
      }
      try {
        const frames = structuredClone(line.frames) as FreeFrame[];
        freeState(source, withBatches(snapshot, candidate), frames);
        candidate.frames = frames;
        this.attemptValidOutput.add(attempt.id);
        this.store.saveCandidate(projectId, candidate);
        queueEvent({
          type: 'frames.accepted',
          jobId: job.id,
          stepId: step.id,
          attemptId: attempt.id,
          candidateId: candidate.id,
          agent: attempt.agent,
          seq: line.seq,
          count: frames.length,
        });
        return 'accepted';
      } catch (err) {
        refuse(err);
        queueEvent({
          type: 'frames.rejected',
          jobId: job.id,
          stepId: step.id,
          attemptId: attempt.id,
          candidateId: candidate.id,
          seq: line.seq,
          reasonCode: 'frames_invalid',
        });
        return 'rejected';
      }
    }

    if (line.type === 'done') {
      this.doneAttempts.add(attempt.id);
      attempt.state = 'done';
      queueEvent({
        type: 'attempt.done',
        jobId: job.id,
        stepId: step.id,
        attemptId: attempt.id,
        seq: line.seq,
        state: 'done',
      });
      return 'accepted';
    }

    const rawLine = line as { seq?: number };
    queueEvent({
      type: 'line.invalid',
      jobId: job.id,
      stepId: step.id,
      attemptId: attempt.id,
      ...(typeof rawLine.seq === 'number' ? { seq: rawLine.seq } : {}),
      reasonCode: 'invalid_type',
    });
    return 'rejected';
  }

  private finishAttempt(
    projectId: string,
    jobId: string,
    stepId: string,
    attemptId: string,
    result: RunResult,
    opts?: { stalled?: boolean },
  ): void {
    if (this.closed) return;

    this.mutateJob(projectId, jobId, (job, queueEvent) => {
      const step = job.steps.find(s => s.id === stepId);
      if (!step) return { save: false, result: undefined };
      const attempt = step.attempts.find(a => a.id === attemptId);
      if (!attempt) return { save: false, result: undefined };

      const latest = step.attempts[step.attempts.length - 1];
      const isSuperseded = !latest || latest.id !== attemptId;
      if (isSuperseded || isFinishedState(job.state) || isFinishedState(step.state)) {
        this.heldLines.delete(attemptId);
        this.attemptValidOutput.delete(attemptId);
        return { save: false, result: undefined };
      }

      const candidate = this.store.getCandidate(projectId, step.candidateId);
      const heldCount = this.heldLines.get(attemptId)?.size ?? 0;
      const hasDone = this.doneAttempts.has(attemptId);
      const hasValidOutput = this.attemptValidOutput.has(attemptId) || heldCount > 0;
      this.heldLines.delete(attemptId);
      this.attemptValidOutput.delete(attemptId);
      if (step.via === 'code') {
        this.store.clearHeldLines(projectId, attemptId);
      }

      if (this.ownerCancelledSteps.has(step.id)) {
        attempt.state = 'cancelled';
        attempt.reasonCode = 'owner_cancel';
        step.state = 'cancelled';
        if (candidate && candidate.state === 'receiving') {
          candidate.state = 'partial';
          this.store.saveCandidate(projectId, candidate);
        }
        return { save: true, result: undefined };
      }

      const isStalled = opts?.stalled === true;
      // `done` after nothing but refused proposals is no answer either. `done` with nothing proposed is the agent's choice.
      const onlyRefused = !hasValidOutput && (attempt.rejectedBatches ?? 0) > 0;
      const isNoValidOutput =
        !isStalled &&
        result.status === 'completed' &&
        !hasValidOutput &&
        (!hasDone || onlyRefused);

      // Item 11 + stalled + no_valid_output: Link returning 'cancelled' without owner cancel, stalled, or completed without valid output -> failure with fallback.
      // An accepted `done` settles the work. Whatever the CLI does afterwards must not run the step again.
      const isFailure = isNoValidOutput || ((!hasDone || onlyRefused) && (
        isStalled ||
        result.status === 'failed' ||
        result.status === 'quota' ||
        result.status === 'cancelled'));

      if (isFailure) {
        const reasonCode: EventReasonCode =
          isStalled
            ? 'stalled'
            : isNoValidOutput
              ? 'no_valid_output'
              : result.status === 'quota'
                ? 'attempt_quota'
                : result.status === 'cancelled'
                  ? 'attempt_cancelled_unexpected'
                  : 'attempt_failed';
        attempt.state = 'failed';
        attempt.reasonCode = reasonCode;
        attempt.error = isStalled
          ? 'Agent không có tín hiệu quá thời gian chờ'
          : isNoValidOutput
            ? 'Agent không trả lệnh đọc được'
            : result.error ?? (
              result.status === 'quota'
                ? 'Hết hạn mức'
                : result.status === 'cancelled'
                  ? 'Agent bị hủy ngoài ý muốn'
                  : 'Lỗi thực thi'
            );
        queueEvent({
          type: result.status === 'quota' && !isStalled ? 'attempt.quota' : 'attempt.failed',
          jobId: job.id,
          stepId: step.id,
          attemptId: attempt.id,
          agent: attempt.agent,
          state: 'failed',
          reasonCode,
        });

        const nextFb = this.nextFallbackAgent(step);
        if (nextFb) {
          if (step.via === 'code') {
            step.state = 'waiting-owner';
            this.recomputeJobStateAfterStepChange(projectId, job, queueEvent);
            return { save: true, result: undefined };
          }
          step.state = 'waiting';
          queueEvent({
            type: 'step.fallback',
            jobId: job.id,
            stepId: step.id,
            agent: nextFb,
            reasonCode,
          });
          return { save: true, result: undefined };
        }

        step.state = 'failed';
        if (candidate && candidate.state === 'receiving') {
          candidate.state = 'partial';
          this.store.saveCandidate(projectId, candidate);
        }
        if (job.mode === 'roles') {
          this.cancelRemainingRoleSteps(job, step.id);
        }
        queueEvent({
          type: 'step.failed',
          jobId: job.id,
          stepId: step.id,
          candidateId: step.candidateId,
          state: 'failed',
          reasonCode,
        });
        this.recomputeJobStateAfterStepChange(projectId, job, queueEvent);
        return { save: true, result: undefined };
      }

      // status === 'completed' (either valid `done`, or partial with accepted batch / frame list / held line)
      attempt.state = 'done';
      const isPartialAttempt = !hasDone || heldCount > 0;
      if (isPartialAttempt) {
        const partialReason: EventReasonCode = heldCount > 0 ? 'unclosed_gap' : 'missing_done';
        attempt.reasonCode = partialReason;
        if (candidate && candidate.state === 'receiving') {
          candidate.state = 'partial';
          this.store.saveCandidate(projectId, candidate);
        }
        queueEvent({
          type: 'attempt.partial',
          jobId: job.id,
          stepId: step.id,
          attemptId: attempt.id,
          candidateId: step.candidateId,
          reasonCode: partialReason,
        });
      } else if (job.mode !== 'roles' && candidate && candidate.state === 'receiving') {
        candidate.state = 'complete';
        this.store.saveCandidate(projectId, candidate);
      }

      step.state = 'done';
      queueEvent({
        type: 'step.done',
        jobId: job.id,
        stepId: step.id,
        candidateId: step.candidateId,
        state: 'done',
      });

      this.recomputeJobStateAfterStepChange(projectId, job, queueEvent);
      return { save: true, result: undefined };
    });

    this.maybeScheduleIdle();
  }

  private recomputeJobStateAfterStepChange(
    projectId: string,
    job: StoredJob,
    queueEvent: (ev: QueuedEvent) => void,
  ): void {
    if (job.state === 'cancelled' || job.state === 'done') return;

    if (job.mode === 'roles') {
      const anyFailed = job.steps.some(s => s.state === 'failed');
      const nextStep = anyFailed ? undefined : this.currentRoleStep(job);
      if (nextStep) {
        if (nextStep.via === 'code' && nextStep.state === 'waiting') {
          nextStep.state = 'waiting-owner';
        }
        job.state = nextStep.state === 'waiting-owner' ? 'waiting-owner' : 'running';
        return;
      }
      const cand = this.store.getCandidate(projectId, job.steps[0].candidateId);
      if (anyFailed) {
        if (cand && hasAnyProposalContent(cand)) {
          cand.state = 'partial';
          this.store.saveCandidate(projectId, cand);
          job.state = 'waiting-owner';
        } else {
          job.state = 'failed';
        }
        queueEvent({ type: 'job.state', jobId: job.id, state: job.state });
        return;
      }
      if (cand && cand.state === 'receiving') {
        cand.state = 'complete';
        this.store.saveCandidate(projectId, cand);
      }
      this.finalizeCompletedJob(projectId, job, cand, queueEvent);
      return;
    }

    if (job.mode === 'single') {
      const step = job.steps[0];
      if (!isFinishedState(step.state)) {
        job.state = step.state === 'waiting-owner' ? 'waiting-owner' : 'running';
        return;
      }
      const cand = this.store.getCandidate(projectId, step.candidateId);
      if (step.state === 'failed') {
        if (cand && hasAnyProposalContent(cand)) {
          cand.state = 'partial';
          this.store.saveCandidate(projectId, cand);
          job.state = 'waiting-owner';
        } else {
          job.state = 'failed';
        }
        queueEvent({ type: 'job.state', jobId: job.id, state: job.state });
        return;
      }
      if (cand && cand.state === 'receiving') {
        cand.state = 'complete';
        this.store.saveCandidate(projectId, cand);
      }
      this.finalizeCompletedJob(projectId, job, cand, queueEvent);
      return;
    }

    // parallel mode: never auto-merge
    const allFinished = job.steps.every(s => isFinishedState(s.state));
    if (!allFinished) {
      const anyRunningOrWaitingDirect = job.steps.some(
        s => s.state === 'running' || (s.state === 'waiting' && s.via === 'direct'),
      );
      job.state = anyRunningOrWaitingDirect ? 'running' : 'waiting-owner';
      return;
    }
    let anyUsable = false;
    for (const s of job.steps) {
      const cand = this.store.getCandidate(projectId, s.candidateId);
      if (!cand) continue;
      if (s.state === 'done' && cand.state === 'receiving') {
        cand.state = 'complete';
        this.store.saveCandidate(projectId, cand);
      }
      if (s.state === 'done' || hasAnyProposalContent(cand)) {
        anyUsable = true;
      }
    }
    job.state = anyUsable ? 'waiting-owner' : 'failed';
    queueEvent({ type: 'job.state', jobId: job.id, state: job.state });
  }

  private finalizeCompletedJob(
    projectId: string,
    job: StoredJob,
    cand: Candidate | undefined,
    queueEvent: (ev: QueuedEvent) => void,
  ): void {
    if (!cand) {
      job.state = 'failed';
      queueEvent({ type: 'job.state', jobId: job.id, state: job.state });
      return;
    }
    if (
      job.mode !== 'parallel' &&
      job.receive === 'auto' &&
      cand.state === 'complete' &&
      cand.frames === undefined
    ) {
      const snapshot = this.store.getSnapshot(projectId, job.snapshotId);
      if (snapshot) {
        try {
          const source = this.getSource(projectId, snapshot.clipId);
          const clip = this.store.getClip(projectId, snapshot.clipId);
          const prop = proposalOf(source, snapshot, cand);
          const plan = planMerge(source, snapshot, prop, clip.edits, clip.revision);
          const leftovers = planHasLeftovers(plan);
          const txId = newId('tx');
          const before = structuredClone(clip.edits);
          const after = applyPlan(source, clip.edits, plan, { take: 'auto' }, txId);
          if (after.length > before.length) {
            const fromRevision = clip.revision;
            const toRevision = fromRevision + 1;
            clip.edits = after;
            clip.redo = [];
            clip.revision = toRevision;
            clip.transactions.push({
              id: txId,
              at: new Date().toISOString(),
              jobId: job.id,
              candidateIds: [cand.id],
              before,
              after,
              decision: { take: 'auto' },
              fromRevision,
              toRevision,
            });
            delete clip.artApproval;
            this.store.saveClip(projectId, clip);
          }
          if (!leftovers) {
            cand.state = 'accepted';
            this.store.saveCandidate(projectId, cand);
            job.state = 'done';
            queueEvent({
              type: 'merge.auto_accepted',
              jobId: job.id,
              candidateId: cand.id,
              clipId: clip.clipId,
              revision: clip.revision,
            });
            return;
          }
        } catch {
          // Item 12: Auto-merge exceptions leave job waiting-owner with candidate & owner draft intact.
          job.state = 'waiting-owner';
          job.reasonCode = 'auto_merge_error';
          queueEvent({
            type: 'merge.auto_failed',
            jobId: job.id,
            candidateId: cand.id,
            reasonCode: 'auto_merge_error',
          });
          return;
        }
      }
    }
    job.state = 'waiting-owner';
    queueEvent({ type: 'job.state', jobId: job.id, state: job.state });
  }

  cancelJob(projectId: string, jobId: string): StoredJob {
    this.touchActivity();
    this.store.requireProject(projectId);
    const existing = this.store.getJob(projectId, jobId);
    if (!existing) throw new BridgeError('Không tìm thấy công việc', 404, 'JOB_NOT_FOUND');

    const toAbort: AbortController[] = [];

    // Item 10: Persist cancellation BEFORE aborting controllers and emit events AFTER saving.
    const updated = this.mutateJob(projectId, jobId, (job, queueEvent) => {
      if (isFinishedState(job.state)) {
        return { save: false, result: job };
      }
      job.state = 'cancelled';
      for (const step of job.steps) {
        if (isFinishedState(step.state)) continue;
        this.ownerCancelledSteps.add(step.id);
        this.store.revokeStepCodes(projectId, step.id);
        step.state = 'cancelled';
        for (const att of step.attempts) {
          if (att.state === 'running' || att.state === 'waiting' || att.state === 'waiting-owner') {
            att.state = 'cancelled';
          }
          this.streamBuffers.delete(att.id);
          this.heldLines.delete(att.id);
          this.attemptValidOutput.delete(att.id);
          if (step.via === 'code') {
            this.store.clearHeldLines(projectId, att.id);
          }
          const ctrl = this.running.get(att.id);
          if (ctrl) {
            this.clearStallTimer(ctrl);
            toAbort.push(ctrl.controller);
          }
        }
        const cand = this.store.getCandidate(projectId, step.candidateId);
        if (cand && cand.state === 'receiving') {
          cand.state = 'partial';
          this.store.saveCandidate(projectId, cand);
        }
      }
      queueEvent({
        type: 'job.cancelled',
        jobId: job.id,
        state: 'cancelled',
        reasonCode: 'owner_cancel',
      });
      return { save: true, result: job };
    })!;

    for (const ctrl of toAbort) {
      ctrl.abort();
    }

    this.maybeScheduleIdle();
    return updated;
  }

  private findJobIdForStep(projectId: string, stepId: string): string {
    this.store.requireProject(projectId);
    for (const job of this.store.listJobs(projectId)) {
      if (job.steps.some(step => step.id === stepId)) {
        return job.id;
      }
    }
    throw new BridgeError('Không tìm thấy bước thực hiện', 404, 'STEP_NOT_FOUND');
  }

  passToFallback(projectId: string, stepId: string): Job {
    this.touchActivity();
    const cleanStepId = assertEntityId(stepId, 'bước');
    const jobId = this.findJobIdForStep(projectId, cleanStepId);
    const updated = this.mutateJob(projectId, jobId, (job, queueEvent) => {
      const step = job.steps.find(s => s.id === cleanStepId)!;
      const manual = step.attempts.at(-1);
      if (isFinishedState(job.state) || isFinishedState(step.state) || manual?.state === 'done') {
        throw new BridgeError('Bước đã kết thúc', 409, 'STEP_FINISHED');
      }
      if (step.via !== 'code') {
        throw new BridgeError('Bước này không dùng mã yêu cầu thủ công', 400, 'NOT_CODE_STEP');
      }
      if (step.state !== 'waiting-owner') {
        throw new BridgeError('Bước này chưa chờ chủ dự án', 409, 'STEP_NOT_ACTIVE');
      }
      const next = this.nextFallbackAgent(step);
      if (!next) {
        throw new BridgeError('Không còn agent dự phòng', 409, 'NO_FALLBACK');
      }

      this.store.revokeStepCodes(projectId, step.id);
      // Record the skipped primary even if the owner never issued a code.
      const attempt: Attempt = manual ?? { id: newId('att'), agent: step.agent, nextSeq: 1, state: 'failed' };
      if (!manual) step.attempts.push(attempt);
      const reported = manual?.state === 'failed';
      attempt.state = 'failed';
      attempt.reasonCode ??= 'owner_fallback';
      this.heldLines.delete(attempt.id);
      this.attemptValidOutput.delete(attempt.id);
      this.store.clearHeldLines(projectId, attempt.id);

      step.via = 'direct';
      step.state = 'waiting';
      if (!reported) queueEvent({
        type: 'attempt.failed', jobId, stepId: step.id, attemptId: attempt.id,
        agent: attempt.agent, state: 'failed', reasonCode: 'owner_fallback',
      });
      queueEvent({
        type: 'step.fallback', jobId, stepId: step.id, candidateId: step.candidateId, agent: next,
        reasonCode: 'owner_fallback',
      });
      this.recomputeJobStateAfterStepChange(projectId, job, queueEvent);
      return { save: true, result: job };
    })!;
    queueMicrotask(() => { void this.pump(); });
    return updated;
  }

  codeFor(projectId: string, stepId: string): CodeIssueResult {
    this.touchActivity();
    const cleanStepId = assertEntityId(stepId, 'bước');
    const targetJobId = this.findJobIdForStep(projectId, cleanStepId);

    return this.mutateJob<CodeIssueResult>(projectId, targetJobId, (job, queueEvent) => {
      const step = job.steps.find(s => s.id === cleanStepId)!;
      if (step.via !== 'code') {
        throw new BridgeError('Bước này không dùng mã yêu cầu thủ công', 400, 'NOT_CODE_STEP');
      }
      if (isFinishedState(job.state) || isFinishedState(step.state)) {
        throw new BridgeError('Bước đã kết thúc, không thể cấp mã mới', 409, 'STEP_FINISHED');
      }
      if (job.mode === 'roles') {
        const active = this.currentRoleStep(job);
        if (!active || active.id !== step.id) {
          throw new BridgeError('Chưa đến lượt bước này trong chuỗi phân vai', 409, 'STEP_NOT_ACTIVE');
        }
      }

      this.store.revokeStepCodes(projectId, step.id);
      for (const att of step.attempts) {
        if (att.state === 'running' || att.state === 'waiting-owner') {
          att.state = 'cancelled';
          this.heldLines.delete(att.id);
          this.store.clearHeldLines(projectId, att.id);
        }
      }

      const attemptId = newId('att');
      // Item 7: Manual attempts persist as waiting-owner so restart preserves them & their codes.
      const attempt: Attempt = {
        id: attemptId,
        agent: step.agent,
        state: 'waiting-owner',
        nextSeq: 1,
      };
      step.attempts.push(attempt);
      step.state = 'waiting-owner';
      if (job.state === 'waiting') {
        job.state = 'waiting-owner';
      }
      this.attemptIndex.set(attemptId, { projectId, jobId: job.id, stepId: step.id });

      const code = randomBytes(32).toString('base64url');
      this.store.saveCode(projectId, {
        hash: sha256Hex(code),
        projectId,
        jobId: job.id,
        stepId: step.id,
        attemptId,
        createdAt: new Date().toISOString(),
      });

      queueEvent({
        type: 'step.code_issued',
        jobId: job.id,
        stepId: step.id,
        attemptId,
        agent: step.agent,
      });

      return {
        save: true,
        result: {
          code,
          jobId: job.id,
          stepId: step.id,
          attemptId,
        },
      };
    })!;
  }

  private resolveActiveCode(code: string): {
    record: { hash: string; projectId: string; jobId: string; stepId: string; attemptId: string; revoked?: boolean };
    job: StoredJob;
    step: Step;
    attempt: Attempt;
  } {
    if (typeof code !== 'string' || code.trim().length === 0) {
      throw new BridgeError('Thiếu mã yêu cầu', 401, 'MISSING_CODE');
    }
    const record = this.store.findCodeByHash(sha256Hex(code));
    if (!record) {
      throw new BridgeError('Mã yêu cầu không hợp lệ', 403, 'INVALID_CODE');
    }
    const job = this.store.getJob(record.projectId, record.jobId);
    const step = job?.steps.find(s => s.id === record.stepId);
    const attempt = step?.attempts.find(a => a.id === record.attemptId);
    if (!job || !step || !attempt) {
      throw new BridgeError('Mã yêu cầu không trỏ tới lượt chạy hợp lệ', 403, 'INVALID_CODE');
    }
    const latest = step.attempts[step.attempts.length - 1];
    if (
      record.revoked ||
      !latest ||
      latest.id !== attempt.id ||
      isFinishedState(attempt.state) ||
      isFinishedState(step.state) ||
      isFinishedState(job.state)
    ) {
      throw new BridgeError('Mã yêu cầu đã hết hạn hoặc bị thay thế', 403, 'STALE_CODE');
    }
    return { record, job, step, attempt };
  }

  fetchCode(code: string): CodeFetchResult {
    this.touchActivity();
    const { record, job, step, attempt } = this.resolveActiveCode(code);
    const snapshot = this.store.getSnapshot(record.projectId, job.snapshotId);
    const candidate = this.store.getCandidate(record.projectId, step.candidateId);
    if (!snapshot || !candidate) {
      throw new BridgeError('Không tìm thấy dữ liệu bản chụp', 404, 'SNAPSHOT_NOT_FOUND');
    }
    const source = this.getSource(record.projectId, snapshot.clipId);
    const lessons = this.store.listLessons(record.projectId);
    const prompt = buildPrompt(source, snapshot, step, job, candidate.batches, lessons, attempt.agent, candidate.frames);
    this.emit(record.projectId, {
      type: 'code.fetched',
      jobId: job.id,
      stepId: step.id,
      attemptId: record.attemptId,
    });
    return {
      jobId: job.id,
      stepId: step.id,
      attemptId: record.attemptId,
      projectId: record.projectId,
      clipId: snapshot.clipId,
      prompt,
    };
  }

  submitCode(
    code: string,
    payload: string | readonly unknown[],
    target?: { attemptId?: string; stepId?: string; jobId?: string },
  ): CodeSubmitResult {
    this.touchActivity();
    if (typeof code !== 'string' || code.trim().length === 0) {
      throw new BridgeError('Thiếu mã yêu cầu', 401, 'MISSING_CODE');
    }
    const record = this.store.findCodeByHash(sha256Hex(code));
    if (!record) {
      throw new BridgeError('Mã yêu cầu không hợp lệ', 403, 'INVALID_CODE');
    }
    if (
      (target?.attemptId !== undefined && target.attemptId !== record.attemptId) ||
      (target?.stepId !== undefined && target.stepId !== record.stepId) ||
      (target?.jobId !== undefined && target.jobId !== record.jobId)
    ) {
      this.emit(record.projectId, {
        type: 'line.quarantined',
        jobId: record.jobId,
        stepId: record.stepId,
        attemptId: record.attemptId,
        reasonCode: 'code_mismatch',
      });
      throw new BridgeError('Mã yêu cầu không khớp lượt chạy được chỉ định', 403, 'CODE_TARGET_MISMATCH');
    }

    const job = this.store.getJob(record.projectId, record.jobId);
    const step = job?.steps.find(s => s.id === record.stepId);
    const attempt = step?.attempts.find(a => a.id === record.attemptId);
    const latest = step?.attempts[step.attempts.length - 1];
    if (
      !job ||
      !step ||
      !attempt ||
      record.revoked ||
      !latest ||
      latest.id !== attempt.id ||
      isFinishedState(attempt.state) ||
      isFinishedState(step.state) ||
      isFinishedState(job.state)
    ) {
      this.emit(record.projectId, {
        type: 'line.quarantined',
        jobId: record.jobId,
        stepId: record.stepId,
        attemptId: record.attemptId,
        reasonCode: 'stale_attempt',
      });
      throw new BridgeError('Mã yêu cầu không còn hiệu lực cho lượt chạy hiện tại', 403, 'STALE_CODE');
    }

    let acceptedLines = 0;
    let held = 0;
    let duplicate = 0;
    let rejected = 0;
    let quarantined = 0;
    let unreadable = 0;

    const linesToFeed: AgentLine[] = [];
    let totalBytes = 0;

    const pushRawText = (text: string) => {
      for (const rawLine of text.split(/\r?\n/)) {
        totalBytes += Buffer.byteLength(rawLine, 'utf8') + 1;
        if (totalBytes > MAX_ATTEMPT_OUTPUT_BYTES) {
          rejected++;
          this.emit(record.projectId, {
            type: 'attempt.output_limit',
            jobId: job.id,
            stepId: step.id,
            attemptId: attempt.id,
            reasonCode: 'output_limit_exceeded',
          });
          break;
        }
        if (Buffer.byteLength(rawLine, 'utf8') > MAX_LINE_BYTES) {
          rejected++;
          this.emit(record.projectId, {
            type: 'line.rejected',
            jobId: job.id,
            stepId: step.id,
            attemptId: attempt.id,
            reasonCode: 'line_too_large',
          });
          continue;
        }
        const trimmed = rawLine.trim();
        if (!trimmed) continue;
        if (!trimmed.startsWith('{')) {
          unreadable++;
          continue;
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(trimmed);
        } catch {
          unreadable++;
          continue;
        }
        if (isPlainObject(parsed) && parsed.jobId === job.id) {
          linesToFeed.push(parsed as unknown as AgentLine);
        } else {
          unreadable++;
        }
      }
    };

    if (typeof payload === 'string') {
      pushRawText(payload);
    } else if (Array.isArray(payload)) {
      for (const item of payload) {
        if (typeof item === 'string') {
          pushRawText(item);
        } else if (isPlainObject(item) && item.jobId === job.id) {
          linesToFeed.push(item as unknown as AgentLine);
        } else {
          unreadable++;
        }
      }
    } else {
      throw new BridgeError('Dữ liệu nộp không hợp lệ', 400, 'INVALID_SUBMIT');
    }

    if (unreadable > 0) {
      this.recordUnreadableLines(record.projectId, job.id, step.id, attempt.id, unreadable);
    }

    for (const line of linesToFeed) {
      const res = this.receive(attempt.id, line);
      acceptedLines += res.accepted;
      held += res.held;
      duplicate += res.duplicate;
      rejected += res.rejected;
      quarantined += res.quarantined;
    }

    // Item 17: Once `done` is processed, finalize the attempt & revoke the code.
    if (this.doneAttempts.has(attempt.id)) {
      this.store.revokeStepCodes(record.projectId, step.id);
      this.finishAttempt(record.projectId, job.id, step.id, attempt.id, { status: 'completed' });
      void this.pump();
    }

    const updatedJob = this.store.getJob(record.projectId, job.id)!;
    const updatedCand = this.store.getCandidate(record.projectId, step.candidateId)!;
    this.maybeScheduleIdle();
    return {
      jobId: job.id,
      stepId: step.id,
      attemptId: attempt.id,
      acceptedLines,
      held,
      duplicate,
      rejected,
      quarantined,
      ...(unreadable > 0 ? { unreadable } : {}),
      candidateState: updatedCand.state,
      jobState: updatedJob.state,
    };
  }
}
