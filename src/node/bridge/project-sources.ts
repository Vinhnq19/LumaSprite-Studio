import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Source } from '../../workbench/animation-edit.ts';
import { assertProjectId, containPath, writeJsonAtomic } from './store.ts';

/** Old handovers stay readable so their drafts can still be opened, up to these limits. The newest always stays. */
export const MAX_PROJECT_SOURCES = 60, MAX_PROJECT_BYTES = 200_000_000;
interface Entry { id: string; bytes: number }
const folderOf = (dataDir: string, projectId: string) => containPath(resolve(dataDir), 'project-sources', assertProjectId(projectId));
// Fixed or hashed names, so they cannot leave the folder.
const indexOf = (dir: string) => join(dir, 'index.json');
const fileOf = (dir: string, clipId: string) => join(dir, createHash('sha256').update(clipId).digest('hex') + '.json');
const readIndex = (dir: string): Entry[] => existsSync(indexOf(dir)) ? JSON.parse(readFileSync(indexOf(dir), 'utf8')) as Entry[] : [];

const recent = new Map<string, { stamp: string; source: Source }>();
/** The bridge asks for the same source at every batch. Studio rewrites the file when its own address changes. */
function readSource(file: string): Source | undefined {
  let stamp: string, text: string;
  try {
    const { mtimeMs, size, ino } = statSync(file), hit = recent.get(file);
    stamp = `${mtimeMs}:${size}:${ino}`;
    if (hit?.stamp === stamp) return hit.source;
    text = readFileSync(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw err;
  }
  const source = JSON.parse(text) as Source;
  recent.delete(file); recent.set(file, { stamp, source });
  if (recent.size > 4) recent.delete(recent.keys().next().value!);
  return source;
}

/** Sources that Studio handed over for one bridge project, each read when asked for. Undefined when there are none. One that is pruned in between reads as undefined. */
export function readProjectSources(dataDir: string, projectId: string): Record<string, Source> | undefined {
  const dir = folderOf(dataDir, projectId), index = readIndex(dir);
  if (!index.length) return undefined;
  const out: Record<string, Source> = {};
  for (const { id } of index) if (existsSync(fileOf(dir, id))) Object.defineProperty(out, id, { enumerable: true, configurable: true, get: () => readSource(fileOf(dir, id)) });
  return out;
}

/** Adds a source. The same content keeps its ID, so handing it over twice continues the same draft. */
export function writeProjectSource(dataDir: string, projectId: string, source: Source): void {
  const dir = folderOf(dataDir, projectId), file = fileOf(dir, source.id);
  mkdirSync(dir, { recursive: true });
  writeJsonAtomic(file, source, 0);
  const all = [...readIndex(dir).filter(e => e.id !== source.id), { id: source.id, bytes: statSync(file).size }], gone: Entry[] = [];
  while (all.length > 1 && (all.length > MAX_PROJECT_SOURCES || all.reduce((n, e) => n + e.bytes, 0) > MAX_PROJECT_BYTES)) gone.push(all.shift()!);
  writeJsonAtomic(indexOf(dir), all);
  for (const e of gone) rmSync(fileOf(dir, e.id), { force: true });
}
