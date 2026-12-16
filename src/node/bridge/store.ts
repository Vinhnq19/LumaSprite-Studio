import { randomBytes, timingSafeEqual } from 'node:crypto';
import {
  appendFileSync, existsSync, lstatSync, mkdirSync, readdirSync,
  readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { Source } from '../../workbench/animation-edit.ts';
import type {
  AgentLine, Candidate, FreeFrame, Job, Lesson, RunState, Snapshot, TrackedEdit, Transaction,
} from '../../workbench/agent-edit/contract.ts';
import type { AgentName } from './agents.ts';

export function defaultBridgeDataDir(): string {
  return join(homedir(), '.lumasprite', 'bridge');
}

const PROJECT_ID_RE = /^[a-z0-9-]{1,64}$/;
const ENTITY_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export class BridgeError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(message: string, status = 400, code?: string, details?: unknown) {
    super(message);
    this.name = 'BridgeError';
    this.status = status;
    if (code !== undefined) this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export function assertProjectId(id: string): string {
  if (typeof id !== 'string' || !PROJECT_ID_RE.test(id)) {
    throw new BridgeError('Mã dự án không hợp lệ', 400, 'INVALID_PROJECT_ID');
  }
  return id;
}

export function assertEntityId(id: string, label = 'mã'): string {
  if (typeof id !== 'string' || !ENTITY_ID_RE.test(id) || FORBIDDEN_KEYS.has(id)) {
    throw new BridgeError(`Định danh ${label} không hợp lệ`, 400, 'INVALID_ID');
  }
  return id;
}

export function assertClipId(id: string): string {
  if (typeof id !== 'string' || id.length === 0 || id.length > 200 || FORBIDDEN_KEYS.has(id)) {
    throw new BridgeError('Mã clip không hợp lệ', 400, 'INVALID_CLIP_ID');
  }
  return id;
}

function isOutside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel) || /^[A-Za-z]:/.test(rel);
}

/** Resolve target under root and verify both lexical and realpath containment (blocks junctions/symlinks). */
export function containPath(root: string, ...segments: string[]): string {
  const absRoot = resolve(root);
  const target = resolve(absRoot, ...segments);
  if (isOutside(absRoot, target)) {
    throw new BridgeError('Đường dẫn nằm ngoài thư mục cho phép', 403, 'PATH_OUTSIDE');
  }

  let existing = target;
  while (!existsSync(existing)) {
    const parent = dirname(existing);
    if (parent === existing) {
      throw new BridgeError('Đường dẫn không hợp lệ', 403, 'PATH_INVALID');
    }
    existing = parent;
  }

  let realRoot: string;
  let realExisting: string;
  try {
    realRoot = realpathSync(absRoot);
    realExisting = realpathSync(existing);
  } catch {
    throw new BridgeError('Không truy cập được đường dẫn ngoài phạm vi', 403, 'PATH_SYMLINK');
  }
  if (isOutside(realRoot, realExisting)) {
    throw new BridgeError('Không cho phép liên kết dẫn ra ngoài thư mục gốc', 403, 'PATH_SYMLINK');
  }

  // Also inspect every existing component along the chain for junctions/symlinks (even broken ones).
  let probe = target;
  while (probe !== absRoot) {
    try {
      const st = lstatSync(probe);
      if (st.isSymbolicLink()) {
        const realProbe = realpathSync(probe);
        if (isOutside(realRoot, realProbe)) {
          throw new BridgeError('Không cho phép liên kết dẫn ra ngoài thư mục gốc', 403, 'PATH_SYMLINK');
        }
      }
    } catch (err) {
      if (err instanceof BridgeError) throw err;
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        throw new BridgeError('Liên kết đường dẫn không hợp lệ', 403, 'PATH_SYMLINK');
      }
    }
    const parent = dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }

  return target;
}

export function writeJsonAtomic(filePath: string, data: unknown, indent = 2): void {
  const dir = dirname(filePath);
  mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  const payload = JSON.stringify(data, null, indent);
  try {
    writeFileSync(tmpPath, payload, 'utf8');
    let lastError: unknown;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        renameSync(tmpPath, filePath);
        return;
      } catch (err) {
        lastError = err;
        const code = (err as NodeJS.ErrnoException).code;
        if (code !== 'EPERM' && code !== 'EBUSY') throw err;
      }
    }
    throw lastError;
  } catch (err) {
    try {
      if (existsSync(tmpPath)) unlinkSync(tmpPath);
    } catch {
      /* ignore cleanup errors */
    }
    throw err;
  }
}

function readJsonFile<T>(filePath: string): T | undefined {
  if (!existsSync(filePath)) return undefined;
  const raw = readFileSync(filePath, 'utf8');
  return JSON.parse(raw) as T;
}

export interface ProjectMeta {
  id: string;
  name: string;
  createdAt: string;
  sessions: Partial<Record<AgentName, string>>;
  knownSessions: Partial<Record<AgentName, string[]>>;
  requestJobs: Record<string, string>;
}

export interface ArtApproval {
  revision: number;
  at: string;
  note?: string;
}

export interface ClipRecord {
  clipId: string;
  edits: TrackedEdit[];
  redo: TrackedEdit[][];
  revision: number;
  transactions: Transaction[];
  artApproval?: ArtApproval;
}

export interface CodeRecord {
  hash: string;
  projectId: string;
  jobId: string;
  stepId: string;
  attemptId: string;
  createdAt: string;
  revoked?: boolean;
}

export type StoredJob = Job & { requestId?: string };

export interface StoredVariant {
  id: string;
  at: string;
  projectId: string;
  clipId: string;
  jobId: string;
  candidateId: string;
  snapshotId: string;
  frames: FreeFrame[];
  phases: (string | undefined)[];
  motion: Source['motion'];
}

export type EventReasonCode =
  | 'process_lost'
  | 'line_too_large'
  | 'held_limit_exceeded'
  | 'output_limit_exceeded'
  | 'invalid_seq'
  | 'invalid_type'
  | 'batch_invalid'
  | 'frames_invalid'
  | 'stale_attempt'
  | 'code_mismatch'
  | 'attempt_failed'
  | 'attempt_quota'
  | 'attempt_cancelled_unexpected'
  | 'stalled'
  | 'no_valid_output'
  | 'unreadable_line'
  | 'missing_done'
  | 'unclosed_gap'
  | 'auto_merge_error'
  | 'owner_fallback'
  | 'owner_cancel';

export interface BridgeEvent {
  at: string;
  projectId: string;
  type: string;
  jobId?: string;
  stepId?: string;
  attemptId?: string;
  candidateId?: string;
  clipId?: string;
  variantId?: string;
  agent?: AgentName;
  seq?: number;
  state?: RunState;
  revision?: number;
  txId?: string;
  count?: number;
  reasonCode?: EventReasonCode;
}

export interface ProjectState {
  project: ProjectMeta;
  clips: Record<string, ClipRecord>;
  snapshots: Snapshot[];
  candidates: Candidate[];
  jobs: StoredJob[];
  lessons: Lesson[];
  variants: StoredVariant[];
  attemptActivity?: Record<string, string>;
}

function sanitizeEvent(event: BridgeEvent): BridgeEvent {
  const safe: BridgeEvent = {
    at: String(event.at),
    projectId: String(event.projectId),
    type: String(event.type),
  };
  if (event.jobId !== undefined) safe.jobId = String(event.jobId);
  if (event.stepId !== undefined) safe.stepId = String(event.stepId);
  if (event.attemptId !== undefined) safe.attemptId = String(event.attemptId);
  if (event.candidateId !== undefined) safe.candidateId = String(event.candidateId);
  if (event.clipId !== undefined) safe.clipId = String(event.clipId);
  if (event.variantId !== undefined) safe.variantId = String(event.variantId);
  if (event.agent !== undefined) safe.agent = event.agent;
  if (event.seq !== undefined) safe.seq = event.seq;
  if (event.state !== undefined) safe.state = event.state;
  if (event.revision !== undefined) safe.revision = event.revision;
  if (event.txId !== undefined) safe.txId = String(event.txId);
  if (event.count !== undefined) safe.count = event.count;
  if (event.reasonCode !== undefined) safe.reasonCode = event.reasonCode;
  return safe;
}

export class BridgeStore {
  readonly dataDir: string;

  constructor(dataDir: string) {
    this.dataDir = resolve(dataDir);
    mkdirSync(this.dataDir, { recursive: true });
  }

  private projectDir(projectId: string): string {
    const id = assertProjectId(projectId);
    return containPath(this.dataDir, id);
  }

  private projectFile(projectId: string, ...segments: string[]): string {
    const id = assertProjectId(projectId);
    return containPath(this.dataDir, id, ...segments);
  }

  listProjects(): ProjectMeta[] {
    if (!existsSync(this.dataDir)) return [];
    const entries = readdirSync(this.dataDir, { withFileTypes: true });
    const out: ProjectMeta[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !PROJECT_ID_RE.test(entry.name)) continue;
      try {
        const meta = this.getProject(entry.name);
        if (meta) out.push(meta);
      } catch {
        /* skip invalid or escaped entries */
      }
    }
    return out.sort((a, b) => a.id.localeCompare(b.id));
  }

  createProject(id: string, name: string): ProjectMeta {
    const cleanId = assertProjectId(id);
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName || cleanName.length > 120) {
      throw new BridgeError('Tên dự án không hợp lệ', 400, 'INVALID_PROJECT_NAME');
    }
    const dir = this.projectDir(cleanId);
    const metaPath = this.projectFile(cleanId, 'project.json');
    if (existsSync(metaPath)) {
      throw new BridgeError('Dự án đã tồn tại', 409, 'PROJECT_EXISTS');
    }
    mkdirSync(dir, { recursive: true });
    const meta: ProjectMeta = {
      id: cleanId,
      name: cleanName,
      createdAt: new Date().toISOString(),
      sessions: {},
      knownSessions: {},
      requestJobs: {},
    };
    writeJsonAtomic(metaPath, meta);
    writeJsonAtomic(this.projectFile(cleanId, 'clips.json'), {});
    writeJsonAtomic(this.projectFile(cleanId, 'lessons.json'), []);
    writeJsonAtomic(this.projectFile(cleanId, 'codes.json'), []);
    return meta;
  }

  getProject(projectId: string): ProjectMeta | undefined {
    const file = this.projectFile(projectId, 'project.json');
    return readJsonFile<ProjectMeta>(file);
  }

  requireProject(projectId: string): ProjectMeta {
    const meta = this.getProject(projectId);
    if (!meta) throw new BridgeError('Không tìm thấy dự án', 404, 'PROJECT_NOT_FOUND');
    return meta;
  }

  saveProject(meta: ProjectMeta): void {
    const cleanId = assertProjectId(meta.id);
    writeJsonAtomic(this.projectFile(cleanId, 'project.json'), meta);
  }

  mutateProject<T>(projectId: string, fn: (project: ProjectMeta) => { changed: boolean; result: T }): T {
    const project = this.requireProject(projectId);
    const { changed, result } = fn(project);
    if (changed) {
      this.saveProject(project);
    }
    return result;
  }

  listClips(projectId: string): Record<string, ClipRecord> {
    this.requireProject(projectId);
    const file = this.projectFile(projectId, 'clips.json');
    return readJsonFile<Record<string, ClipRecord>>(file) ?? {};
  }

  getClip(projectId: string, clipId: string): ClipRecord {
    const cleanClip = assertClipId(clipId);
    const clips = this.listClips(projectId);
    if (Object.hasOwn(clips, cleanClip)) return clips[cleanClip];
    return {
      clipId: cleanClip,
      edits: [],
      redo: [],
      revision: 0,
      transactions: [],
    };
  }

  saveClip(projectId: string, clip: ClipRecord): void {
    const cleanClip = assertClipId(clip.clipId);
    const clips = this.listClips(projectId);
    clips[cleanClip] = clip;
    writeJsonAtomic(this.projectFile(projectId, 'clips.json'), clips);
  }

  saveSnapshot(projectId: string, snapshot: Snapshot): void {
    this.requireProject(projectId);
    const sid = assertEntityId(snapshot.id, 'bản chụp');
    const file = this.projectFile(projectId, 'snapshots', `${sid}.json`);
    if (existsSync(file)) {
      throw new BridgeError('Bản chụp là bất biến và đã tồn tại', 409, 'SNAPSHOT_IMMUTABLE');
    }
    writeJsonAtomic(file, snapshot);
  }

  getSnapshot(projectId: string, snapshotId: string): Snapshot | undefined {
    this.requireProject(projectId);
    const sid = assertEntityId(snapshotId, 'bản chụp');
    return readJsonFile<Snapshot>(this.projectFile(projectId, 'snapshots', `${sid}.json`));
  }

  listSnapshots(projectId: string): Snapshot[] {
    return this.readEntityDir<Snapshot>(projectId, 'snapshots');
  }

  saveCandidate(projectId: string, candidate: Candidate): void {
    this.requireProject(projectId);
    const cid = assertEntityId(candidate.id, 'ứng viên');
    writeJsonAtomic(this.projectFile(projectId, 'candidates', `${cid}.json`), candidate);
  }

  getCandidate(projectId: string, candidateId: string): Candidate | undefined {
    this.requireProject(projectId);
    const cid = assertEntityId(candidateId, 'ứng viên');
    return readJsonFile<Candidate>(this.projectFile(projectId, 'candidates', `${cid}.json`));
  }

  listCandidates(projectId: string): Candidate[] {
    return this.readEntityDir<Candidate>(projectId, 'candidates');
  }

  saveJob(projectId: string, job: StoredJob): void {
    this.requireProject(projectId);
    const jid = assertEntityId(job.id, 'công việc');
    writeJsonAtomic(this.projectFile(projectId, 'jobs', `${jid}.json`), job);
  }

  getJob(projectId: string, jobId: string): StoredJob | undefined {
    this.requireProject(projectId);
    const jid = assertEntityId(jobId, 'công việc');
    return readJsonFile<StoredJob>(this.projectFile(projectId, 'jobs', `${jid}.json`));
  }

  listJobs(projectId: string): StoredJob[] {
    return this.readEntityDir<StoredJob>(projectId, 'jobs');
  }

  listVariants(projectId: string): StoredVariant[] {
    this.requireProject(projectId);
    return readJsonFile<StoredVariant[]>(this.projectFile(projectId, 'variants.json')) ?? [];
  }

  saveVariant(projectId: string, variant: StoredVariant): StoredVariant {
    const variants = this.listVariants(projectId);
    const idx = variants.findIndex(v => v.id === variant.id || v.candidateId === variant.candidateId);
    if (idx >= 0) variants[idx] = variant;
    else variants.push(variant);
    writeJsonAtomic(this.projectFile(projectId, 'variants.json'), variants);
    return variant;
  }

  listAllHeld(projectId: string): Record<string, Record<string, AgentLine>> {
    this.requireProject(projectId);
    return readJsonFile<Record<string, Record<string, AgentLine>>>(this.projectFile(projectId, 'held.json')) ?? {};
  }

  getHeldLines(projectId: string, attemptId: string): Map<number, AgentLine> {
    const all = this.listAllHeld(projectId);
    const rec = Object.hasOwn(all, attemptId) ? all[attemptId] : undefined;
    const out = new Map<number, AgentLine>();
    if (!rec) return out;
    for (const [k, line] of Object.entries(rec)) {
      const seq = Number(k);
      if (Number.isInteger(seq) && seq >= 1) out.set(seq, line);
    }
    return out;
  }

  saveHeldLines(projectId: string, attemptId: string, map: ReadonlyMap<number, AgentLine>): void {
    const all = this.listAllHeld(projectId);
    if (map.size === 0) {
      if (!Object.hasOwn(all, attemptId)) return;
      delete all[attemptId];
    } else {
      const rec: Record<string, AgentLine> = {};
      for (const [seq, line] of map) {
        rec[String(seq)] = line;
      }
      all[attemptId] = rec;
    }
    writeJsonAtomic(this.projectFile(projectId, 'held.json'), all);
  }

  clearHeldLines(projectId: string, attemptId: string): void {
    this.saveHeldLines(projectId, attemptId, new Map());
  }

  private readEntityDir<T>(projectId: string, folder: string): T[] {
    this.requireProject(projectId);
    const dir = this.projectFile(projectId, folder);
    if (!existsSync(dir)) return [];
    const entries = readdirSync(dir, { withFileTypes: true });
    const out: T[] = [];
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const item = readJsonFile<T>(this.projectFile(projectId, folder, entry.name));
      if (item !== undefined) out.push(item);
    }
    return out;
  }

  listLessons(projectId: string): Lesson[] {
    this.requireProject(projectId);
    return readJsonFile<Lesson[]>(this.projectFile(projectId, 'lessons.json')) ?? [];
  }

  addLesson(projectId: string, lesson: Lesson): Lesson[] {
    const lessons = this.listLessons(projectId);
    lessons.push(lesson);
    writeJsonAtomic(this.projectFile(projectId, 'lessons.json'), lessons);
    return lessons;
  }

  listCodes(projectId: string): CodeRecord[] {
    this.requireProject(projectId);
    return readJsonFile<CodeRecord[]>(this.projectFile(projectId, 'codes.json')) ?? [];
  }

  saveCode(projectId: string, record: CodeRecord): void {
    const codes = this.listCodes(projectId);
    codes.push(record);
    writeJsonAtomic(this.projectFile(projectId, 'codes.json'), codes);
  }

  revokeStepCodes(projectId: string, stepId: string): void {
    const codes = this.listCodes(projectId);
    let changed = false;
    for (const rec of codes) {
      if (rec.stepId === stepId && !rec.revoked) {
        rec.revoked = true;
        changed = true;
      }
    }
    if (changed) {
      writeJsonAtomic(this.projectFile(projectId, 'codes.json'), codes);
    }
  }

  findCodeByHash(hashHex: string): CodeRecord | undefined {
    const targetBuf = Buffer.from(hashHex, 'utf8');
    let match: CodeRecord | undefined;
    for (const project of this.listProjects()) {
      for (const rec of this.listCodes(project.id)) {
        const recBuf = Buffer.from(rec.hash, 'utf8');
        if (recBuf.length === targetBuf.length && timingSafeEqual(recBuf, targetBuf)) {
          match = rec;
        }
      }
    }
    return match;
  }

  appendEvent(projectId: string, event: BridgeEvent): BridgeEvent {
    this.requireProject(projectId);
    const safe = sanitizeEvent(event);
    const file = this.projectFile(projectId, 'events.ndjson');
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, JSON.stringify(safe) + '\n', 'utf8');
    return safe;
  }

  readEvents(projectId: string): BridgeEvent[] {
    this.requireProject(projectId);
    const file = this.projectFile(projectId, 'events.ndjson');
    if (!existsSync(file)) return [];
    const raw = readFileSync(file, 'utf8');
    const out: BridgeEvent[] = [];
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      out.push(JSON.parse(trimmed) as BridgeEvent);
    }
    return out;
  }

  getProjectState(projectId: string): ProjectState {
    const project = this.requireProject(projectId);
    return {
      project,
      clips: this.listClips(projectId),
      snapshots: this.listSnapshots(projectId),
      candidates: this.listCandidates(projectId),
      jobs: this.listJobs(projectId),
      lessons: this.listLessons(projectId),
      variants: this.listVariants(projectId),
    };
  }
}
