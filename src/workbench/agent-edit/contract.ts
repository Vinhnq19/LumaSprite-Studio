// T14.5 contract v1, shared by the bridge, the workbench page and the tests. Data only.
// Frames are 1-based and coordinates 0-based, as in T14 drafts. A pixel index is y * width + x inside its own frame.
import type { Edit, Draft } from '../animation-edit.ts';
import type { Rect } from '../layer-shift.ts';

export const contractVersion = 1;
export type AgentName = 'claude' | 'codex' | 'antigravity';
export type WorkMode = 'single' | 'roles' | 'parallel';
export type ReceiveMode = 'live' | 'review' | 'auto';
export type Structure = 'sync' | 'free';
export type PerFrame<T> = Record<number, T>;

/** What an agent may change. Frames not listed are read-only. */
export interface Scope {
  frames: number[];
  /** Allowed rectangles per frame. A frame without an entry is allowed in full. */
  regions: PerFrame<Rect[]>;
  /** Pixel indices that must not change, painted or erased by the owner. */
  protect: PerFrame<number[]>;
}
/** Immutable. Taken when the owner hands the job over, never refreshed. */
export interface Snapshot {
  version: 1; id: string; projectId: string; clipId: string;
  /** Draft at handover: source id, source hash and the owner's edits so far. */
  draft: Draft; revision: number; stateHash: string; scope: Scope; structure: Structure;
}
/** One edit made through a merge carries the transaction it belongs to and who proposed it. T14 replay ignores both. */
export type TrackedEdit = Edit & { tx?: string; by?: string; /** Page-made id of one owner stroke, so a lost answer never saves it twice. */ uid?: string;
  /** Owner strokes this edit was put together from. */ uids?: string[] };

/** Lines an agent may send. `seq` starts at 1 in every attempt. */
export type AgentLine = { jobId: string; seq: number } & (
  | { type: 'progress'; text: string }
  | { type: 'batch'; edits: Edit[] }
  /** Free structure only: the whole new frame list. Each frame copies source frame `from`, then applies paint edits. */
  | { type: 'frames'; frames: FreeFrame[] }
  | { type: 'done' });
export interface FreeFrame { from: number; ms: number; phase?: string; paint?: { color: number; points: [number, number][] }[] }

export interface Batch { attemptId: string; seq: number; by: AgentName; edits: Edit[] }
export interface Candidate {
  id: string; jobId: string; snapshotId: string; batches: Batch[];
  /** Free structure. Replay order: snapshot, then every accepted batch, then the latest frame list, whose `from` copies that state. */
  frames?: FreeFrame[];
  state: 'receiving' | 'partial' | 'complete' | 'accepted' | 'rejected';
}
export type RunState = 'waiting' | 'running' | 'waiting-owner' | 'failed' | 'cancelled' | 'done';
export interface Attempt {
  id: string;
  agent: AgentName;
  sessionId?: string;
  state: RunState;
  nextSeq: number;
  error?: string;
  progress?: string;
  reasonCode?: string;
  unreadableLines?: number;
  rejectedBatches?: number;
  /** Why the last batch or frame list was refused, in the checker's own words. */
  rejection?: string;
  lastActivityAt?: string;
}
export interface Step {
  /** 'direct' runs the CLI. 'code' waits for the owner to give a request code to an agent in its own app. */
  via: 'direct' | 'code';
  id: string; agent: AgentName; role?: string; model?: string; sessionId?: string; fallback: AgentName[];
  candidateId: string; attempts: Attempt[]; state: RunState;
}
export interface Job {
  id: string; projectId: string; snapshotId: string; mode: WorkMode; receive: ReceiveMode; instruction: string;
  /** The only chat text an agent ever sees: an excerpt the owner picked. */
  sharedChat?: string;
  steps: Step[]; state: RunState; createdAt: string;
  /** Why the job waits for the owner, when it is not simply finished. */
  reasonCode?: string;
}

/** Merge result for one pixel, joint or duration touched by the proposal. */
export type Verdict = 'same' | 'clean' | 'conflict' | 'protected';
export interface PixelChange { frame: number; index: number; base: number; owner: number; proposal: number; verdict: Verdict; by: string; group: number }
export interface ValueChange<T> { frame: number; name: string; base: T; owner: T; proposal: T; verdict: Verdict; by: string; group: number }
export interface MergePlan {
  snapshotId: string; revision: number; draftKey: string; pixels: PixelChange[]; joints: ValueChange<[number, number]>[]; times: ValueChange<number>[];
  /** Groups holding any conflict or protected hit. Auto Merge skips them whole. */
  heldGroups: number[];
}
/** Parallel work: candidate `base` plus rectangles taken from others. Colour only; joints and timing stay with the base. */
export interface Composition { base: string; pieces: { candidateId: string; frames: number[]; regions: Rect[] }[] }
export interface Decision {
  /** 'clean' skips conflicts; 'auto' also skips every group that holds one. */
  take: 'clean' | 'auto';
  /** Restrict to these rectangles per frame; omitted means everything proposed. */
  only?: PerFrame<Rect[]>;
  /** Conflicts the owner settled for the proposal, as `frame:index`, `frame:joint:name` or `frame:ms`. Protected pixels cannot be listed. */
  useProposal?: string[];
}
export interface Transaction {
  id: string; at: string; jobId: string; candidateIds: string[]; before: TrackedEdit[]; after: TrackedEdit[]; decision: Decision;
  fromRevision: number; toRevision: number;
}
export type Lesson = { at: string; text: string; jobId?: string };
