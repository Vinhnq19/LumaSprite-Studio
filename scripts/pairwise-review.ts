import {
  appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync,
  rmSync, truncateSync, writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { decodePng, encodePng } from '../src/node/studio/png.ts';
import { Img } from '../src/studio/raster.ts';
import { normalizeSideviewReviewFrame, renderSideBySideSheet } from '../src/workbench/sideview-quality.ts';
import {
  bradleyTerry, buildPairwiseTrials, judgeAgreement, pairwiseMatrix, PAIRWISE_CRITERIA, scorePairwise,
  selfAgreement, verdictWarnings,
} from '../src/workbench/pairwise.ts';
import type { PairwiseChoice, PairwiseTrial, PairwiseVerdict, Tally } from '../src/workbench/pairwise.ts';

const usage = `Usage: node --experimental-strip-types scripts/pairwise-review.ts <command> [flags]
  prepare --round <id> --source <id>=<dir> --source <id>=<dir> [--source ...]
          [--clips idle,run,attack] [--criteria overall,silhouette,outline,color,shading,motion]
          [--seed N] [--pair a:b ...] [--warmup N]
  serve   --round <id> --judge <name> [--session <s>] [--port 4777]
  score   --round <id> (--subject <id> [--opponent <id>] | --rank)`;

type Clip = { frames: string[]; durations: number[] };
type Source = { dir: string; clips: Record<string, Clip> };
const reasons = ['stiff', 'flicker', 'dark-muddy', 'silhouette', 'proportions', 'noisy-detail', 'weapon-smear'];
const reasonText = {
  stiff: {
    label: 'Cứng',
    hint: 'Thân và tay chân gần như không đổi giữa các frame: thiếu nhún, thiếu vung tay, chùm lông và váy không đung đưa.',
  },
  flicker: {
    label: 'Nhấp nháy',
    hint: 'Những phần lẽ ra đứng yên (mũ, thân, viền) đổi pixel lung tung giữa các frame nên trông rung, lấp lánh.',
  },
  'dark-muddy': {
    label: 'Tối / đục',
    hint: 'Quá nhiều mảng tối, màu bết vào nhau; khó tách thân, tay, váy.',
  },
  silhouette: {
    label: 'Hình bóng khó đọc',
    hint: 'Nếu tô đen cả nhân vật thì khó nhận ra tư thế: tay chân dính vào thân, không rõ chân nào trước.',
  },
  proportions: {
    label: 'Tỉ lệ',
    hint: 'Đầu, thân, tay hoặc chân to nhỏ, dài ngắn sai so với nhau, hoặc đổi kích thước giữa các frame.',
  },
  'noisy-detail': {
    label: 'Chi tiết rối',
    hint: 'Nhiều pixel lẻ, chấm nhỏ, mảng màu vụn; ở cỡ 1x trông lốm đốm thay vì mảng gọn.',
  },
  'weapon-smear': {
    label: 'Vũ khí / vệt chém',
    hint: 'Kiếm khó nhìn, nhòe hoặc nhảy chỗ giữa các frame; vệt chém (nếu có) khó đọc.',
  },
};
type WeaknessNote = {
  judge: string; session: string; source: string; clip: string; reasons: string[]; worstFrame: number | null; ms: number;
};
type Round = {
  round: string;
  createdAt: string;
  seed: number;
  clips: string[];
  criteria: string[];
  sources: Record<string, Source>;
  trials: PairwiseTrial[];
};

const cache = join(realpathSync('.'), '.cache');
const base = join(cache, 'pairwise');
const criteria = new Map<string, typeof PAIRWISE_CRITERIA[number]>(PAIRWISE_CRITERIA.map(item => [item.id, item]));
const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const writeJson = (file: string, data: unknown) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n');

class UsageError extends Error {}

function id(value: string | undefined, flag: string): string {
  if (!value?.trim() || /[<>:"/\\|?*\x00-\x1f]/.test(value) || /[ .]$/.test(value) ||
      /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i.test(value)) {
    throw new UsageError(`${flag} requires a valid Windows path component.`);
  }
  return value;
}

function list(value: string): string[] {
  return [...new Set(value.split(',').map(item => item.trim().toLowerCase()))];
}

function readSourceClips(source: string, dir: string, clips: string[], folder: string, images: Map<string, Img[]>) {
  const folders = readdirSync(dir, { withFileTypes: true });
  return Object.fromEntries(clips.map(clip => {
    const match = folders.find(entry => entry.isDirectory() && entry.name.toLowerCase() === clip);
    if (!match) throw new Error(`Source "${source}" lacks clip "${clip}" in ${dir}.`);
    const input = join(dir, match.name);
    const names = readdirSync(input, { withFileTypes: true })
      .filter(entry => entry.isFile() && /\.png$/i.test(entry.name))
      .map(entry => entry.name)
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    if (!names.length) throw new Error(`Source "${source}" clip "${clip}" has no PNG frames in ${input}.`);
    const durationFile = join(input, 'durations.json');
    const durations = existsSync(durationFile) ? readJson(durationFile) : names.map(() => 100);
    if (!Array.isArray(durations) || durations.length !== names.length ||
        !durations.every(ms => typeof ms === 'number' && Number.isFinite(ms) && ms > 0)) {
      throw new Error(`${durationFile} must contain one positive duration in ms per PNG frame.`);
    }

    const subdir = `frames/${source}/${clip}`;
    mkdirSync(join(folder, subdir), { recursive: true });
    const normalized = names.map(name => {
      const { w, h, data } = decodePng(readFileSync(join(input, name)));
      return normalizeSideviewReviewFrame(new Img(w, h, data));
    });
    images.set(`${source}/${clip}`, normalized);
    const frames = normalized.map((frame, i) => {
      const path = `${subdir}/${String(i).padStart(2, '0')}.png`;
      writeFileSync(join(folder, path), encodePng(frame));
      return path;
    });
    return [clip, { frames, durations } satisfies Clip];
  }));
}

const agentPrompt = `# Chấm sprite theo cặp

Mở \`trials.json\` và xem ảnh được chỉ định cho từng lượt. A ở bên trái, B ở bên phải.
Chỉ chấm tiêu chí được nêu cho lượt đó. Hai nhân vật có thể có thiết kế khác nhau. Hãy bỏ qua khác biệt về thiết kế và so sánh kỹ thuật vẽ pixel art.
Hàng 1x là kích thước trong game. Hai hàng 4x là ảnh phóng to, trong đó hàng cuối cùng là hình bóng trắng.
Chọn "left" cho A, "right" cho B và chỉ chọn "tie" khi hai bên thực sự ngang nhau.

Ghi một đối tượng JSON trên mỗi dòng vào verdicts/<judge>-<session>.jsonl trong thư mục của vòng chấm.
Thay tên giám khảo và phiên bằng giá trị được giao, giữ đúng trialId và viết ghi chú tối đa 20 từ.

    {"trialId":"t001","judge":"<judge>","session":"<session>","choice":"left|right|tie","note":"<= 20 words"}
`;

function prepare(round: string, dest: string, opts: {
  source?: string[]; clips?: string; criteria?: string; seed?: string; pair?: string[]; warmup?: string;
}) {
  const inputs = new Map<string, string>();
  const sourceNames = new Set<string>();
  for (const value of opts.source ?? []) {
    const equals = value.indexOf('=');
    if (equals < 1 || !value.slice(equals + 1)) throw new UsageError('--source requires <id>=<dir>.');
    const source = id(value.slice(0, equals), '--source');
    if (source.includes('~')) throw new UsageError('--source IDs cannot contain "~", which separates IDs in a pair.');
    if (sourceNames.has(source.toLowerCase())) throw new UsageError(`Duplicate source ID "${source}".`);
    sourceNames.add(source.toLowerCase());
    inputs.set(source, resolve(value.slice(equals + 1)));
  }
  if (inputs.size < 2) throw new UsageError('prepare requires at least two --source flags.');
  const clips = list(opts.clips ?? 'idle,run,attack').map(clip => id(clip, '--clips'));
  const selected = list(opts.criteria ?? [...criteria.keys()].join(','));
  for (const criterion of selected) {
    if (!criteria.has(criterion)) throw new UsageError(`Unknown criterion "${criterion}".`);
  }
  const seed = Number(opts.seed ?? 0);
  if (opts.seed?.trim() === '' || !Number.isSafeInteger(seed)) throw new UsageError('--seed requires an integer.');
  const warmup = Number(opts.warmup ?? 0);
  if (opts.warmup?.trim() === '' || !Number.isSafeInteger(warmup) || warmup < 0) {
    throw new UsageError('--warmup requires a non-negative integer.');
  }
  const pairs = opts.pair?.map(value => {
    const [a, b, ...rest] = value.split(':');
    if (rest.length || !inputs.has(a) || !inputs.has(b) || a === b) {
      throw new UsageError(`Invalid --pair "${value}". Use two distinct source IDs as a:b.`);
    }
    return [a, b] as const;
  });
  const trials = buildPairwiseTrials({ sources: [...inputs.keys()], clips, criteria: selected, seed, pairs, warmup });

  for (const dir of [cache, base]) {
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    if (realpathSync(dir) !== dir) throw new Error(`Output directory must stay inside the local cache: ${dir}.`);
  }
  if (existsSync(dest)) throw new Error(`Round "${round}" already exists. Choose a new --round to preserve its trials and verdicts.`);
  const staging = mkdtempSync(join(base, '.prepare-'));
  try {
    const images = new Map<string, Img[]>();
    const sources = Object.fromEntries([...inputs].map(([source, dir]) => [
      source, { dir, clips: readSourceClips(source, dir, clips, staging, images) },
    ]));
    mkdirSync(join(staging, 'agent'));
    mkdirSync(join(staging, 'verdicts'));
    const agentTrials = trials.map(({ id, clip, criterion, left, right }) => {
      const image = `${id}.png`;
      const sheet = renderSideBySideSheet(images.get(`${left}/${clip}`)!, images.get(`${right}/${clip}`)!);
      writeFileSync(join(staging, 'agent', image), encodePng(sheet));
      return { trialId: id, clip, criterion, question: criteria.get(criterion)!.question, image };
    });
    writeJson(join(staging, 'agent', 'trials.json'), agentTrials);
    writeFileSync(join(staging, 'agent', 'prompt.md'), agentPrompt);
    writeJson(join(staging, 'round.json'), {
      round, createdAt: new Date().toISOString(), seed, clips, criteria: selected, sources, trials,
    } satisfies Round);
    renameSync(staging, dest);
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
  console.log(JSON.stringify({ round, trials: trials.length, folder: dest }));
}

function isChoice(value: unknown): value is PairwiseChoice {
  return value === 'left' || value === 'right' || value === 'tie';
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMs(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function readVerdicts(file: string, text: string): PairwiseVerdict[] {
  const verdicts: PairwiseVerdict[] = [];
  const lines = text.replace(/\r?\n$/, '').split(/\r?\n/);
  for (const [i, line] of lines.entries()) {
    if (!line.trim()) {
      if (text.length) console.warn(`Skipping blank line ${file}:${i + 1}`);
      continue;
    }
    let value: unknown;
    try {
      value = JSON.parse(i === 0 ? line.replace(/^\uFEFF/, '') : line);
    } catch {
      // Report malformed JSON and invalid verdicts in the same format.
    }
    if (!isObject(value) || typeof value.trialId !== 'string' || !value.trialId.trim() ||
        typeof value.judge !== 'string' || !value.judge.trim() || !isChoice(value.choice) ||
        (value.session !== undefined && (typeof value.session !== 'string' || !value.session.trim())) ||
        (value.ms !== undefined && !isMs(value.ms)) || (value.note !== undefined && typeof value.note !== 'string')) {
      console.warn(`Skipping invalid verdict ${file}:${i + 1}`);
      continue;
    }
    verdicts.push({
      trialId: value.trialId, judge: value.judge, choice: value.choice, session: value.session, ms: value.ms, note: value.note,
    });
  }
  return verdicts;
}

function optionalText(file: string): string {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return '';
  }
}

function isNote(value: unknown, round: Round): value is WeaknessNote {
  if (!isObject(value) || typeof value.judge !== 'string' || !value.judge.trim() ||
      typeof value.session !== 'string' || !value.session.trim() ||
      typeof value.source !== 'string' || !Object.hasOwn(round.sources, value.source) ||
      typeof value.clip !== 'string' || !round.clips.includes(value.clip) || !isMs(value.ms) ||
      !Array.isArray(value.reasons) || value.reasons.length > 3 ||
      new Set(value.reasons).size !== value.reasons.length || !value.reasons.every(reason => reasons.includes(reason))) {
    return false;
  }
  const frameCount = round.sources[value.source].clips[value.clip].frames.length;
  return value.worstFrame === null || (typeof value.worstFrame === 'number' &&
    Number.isInteger(value.worstFrame) && value.worstFrame >= 0 && value.worstFrame < frameCount);
}

function readNotes(file: string, round: Round): WeaknessNote[] {
  const notes: WeaknessNote[] = [];
  for (const [i, line] of optionalText(file).replace(/^\uFEFF/, '').split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      // Keep the intact cards if a write was interrupted.
    }
    if (isNote(value, round)) notes.push(value);
    else console.warn(`Skipping invalid note ${file}:${i + 1}`);
  }
  return notes;
}

function appendJsonLine(file: string, value: unknown) {
  const current = optionalText(file);
  const separator = current && !current.endsWith('\n') ? '\n' : '';
  appendFileSync(file, separator + JSON.stringify(value) + '\n');
}

async function requestJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > 4096) {
      req.resume();
      return undefined;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return undefined;
  }
}

function send(res: ServerResponse, status: number, data: string | Buffer, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(data);
}

function json(res: ServerResponse, data: unknown) {
  send(res, 200, JSON.stringify(data), 'application/json; charset=utf-8');
}

function serve(folder: string, round: Round, judge: string, session: string, port: number) {
  const verdictDir = join(folder, 'verdicts');
  const verdictFile = join(verdictDir, `${judge}-${session}.jsonl`);
  const notesDir = join(folder, 'notes');
  const notesFile = join(notesDir, `${judge}-${session}.jsonl`);
  const hasWarmups = round.trials.some(trial => trial.warmup);
  const byId = new Map(round.trials.map((trial, i) => [
    hasWarmups ? 't' + String(i + 1).padStart(3, '0') : trial.id, trial,
  ]));
  const publicIds = new Map([...byId].map(([trialId, trial]) => [trial.id, trialId]));
  const judged = () => [...new Set(readVerdicts(verdictFile, optionalText(verdictFile))
    .filter(v => v.judge === judge && v.session === session && publicIds.has(v.trialId))
    .map(v => publicIds.get(v.trialId)!))];
  const clipsFor = (trial: PairwiseTrial, side: 'left' | 'right') => round.sources[trial[side]].clips[trial.clip];
  const timings = ({ frames, durations }: Clip) => ({ frameCount: frames.length, durations });
  const publicTrials = [...byId].map(([trialId, trial]) => {
    const { clip, criterion } = trial;
    const { label, question } = criteria.get(criterion)!;
    return { trialId, clip, criterion, label, question, left: timings(clipsFor(trial, 'left')), right: timings(clipsFor(trial, 'right')) };
  });
  // Keep blind labels stable when a judge resumes a session after restarting serve.
  const sources = Object.keys(round.sources).map(source => ({
    source, order: createHash('sha256').update(JSON.stringify([round.round, round.seed, judge, session, source])).digest('hex'),
  })).sort((a, b) => a.order.localeCompare(b.order));
  const cards = sources.flatMap(({ source }, i) => round.clips.map(clip => ({
    source, clip, label: `Clip ${i + 1}`, animation: round.sources[source].clips[clip],
  })));
  const noteKey = ({ source, clip }: { source: string; clip: string }) => JSON.stringify([source, clip]);
  const completedNotes = () => new Set(readNotes(notesFile, round)
    .filter(note => note.judge === judge && note.session === session).map(noteKey));
  const pendingNotes = () => {
    const completed = completedNotes();
    return cards.flatMap((card, cardId) => completed.has(noteKey(card)) ? [] : [{
      cardId, label: card.label, clip: card.clip, ...timings(card.animation),
    }]);
  };
  let authority: string;

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    if (req.headers.host !== authority || (req.headers.origin && req.headers.origin !== `http://${authority}`)) {
      return send(res, 400, 'Yêu cầu không hợp lệ.');
    }
    const path = req.url?.split('?', 1)[0];
    if (req.method === 'GET') {
      if (path === '/') return send(res, 200, reviewPage, 'text/html; charset=utf-8');
      if (path === '/api/trials') return json(res, { trials: publicTrials, judged: judged() });
      if (path === '/api/notes') {
        if (judged().length !== byId.size) return send(res, 409, 'Hãy hoàn thành các lượt chấm.');
        return json(res, { cards: pendingNotes(), total: cards.length, reasons, reasonText });
      }
      const match = path?.match(/^\/api\/frame\/(t\d+)\/(left|right)\/(\d+)\.png$/);
      const noteFrame = path?.match(/^\/api\/note-frame\/(\d+)\/(\d+)\.png$/);
      let frame: string | undefined;
      if (match) {
        const trial = byId.get(match[1]);
        frame = trial && clipsFor(trial, match[2] as 'left' | 'right').frames[Number(match[3])];
      } else if (noteFrame) {
        frame = cards[Number(noteFrame[1])]?.animation.frames[Number(noteFrame[2])];
      }
      if (frame) {
        const file = join(folder, frame);
        if (existsSync(file)) return send(res, 200, readFileSync(file), 'image/png');
      }
    }
    if (req.method === 'POST' && path === '/api/verdict') {
      const body = await requestJson(req);
      if (!isObject(body) || typeof body.trialId !== 'string' || !byId.has(body.trialId) ||
          !isChoice(body.choice) || !isMs(body.ms)) return send(res, 400, 'Lựa chọn không hợp lệ.');
      const verdict: PairwiseVerdict = { trialId: byId.get(body.trialId)!.id, judge, session, choice: body.choice, ms: body.ms };
      mkdirSync(verdictDir, { recursive: true });
      appendJsonLine(verdictFile, verdict);
      return json(res, { judged: judged() });
    }
    if (req.method === 'POST' && path === '/api/notes') {
      const body = await requestJson(req);
      const card = isObject(body) && typeof body.cardId === 'number' ? cards[body.cardId] : undefined;
      if (!card || !isObject(body)) return send(res, 400, 'Ghi chú không hợp lệ.');
      const note = {
        judge, session, source: card.source, clip: card.clip, reasons: body.reasons, worstFrame: body.worstFrame, ms: body.ms,
      };
      if (!isNote(note, round)) return send(res, 400, 'Ghi chú không hợp lệ.');
      if (judged().length !== byId.size) return send(res, 409, 'Hãy hoàn thành các lượt chấm.');
      if (!completedNotes().has(noteKey(card))) {
        mkdirSync(notesDir, { recursive: true });
        appendJsonLine(notesFile, note);
      }
      return json(res, { cards: pendingNotes(), total: cards.length, reasons, reasonText });
    }
    if (req.method === 'POST' && path === '/api/undo') {
      const current = optionalText(verdictFile).trimEnd();
      if (current) {
        const keep = current.slice(0, current.lastIndexOf('\n') + 1);
        truncateSync(verdictFile, Buffer.byteLength(keep));
      }
      return json(res, { judged: judged() });
    }
    send(res, 404, 'Không tìm thấy.');
  };

  const server = createServer((req, res) => {
    handle(req, res).catch(error => {
      console.error(error);
      if (!res.headersSent) send(res, 500, 'Không thể xử lý yêu cầu.');
      else res.end();
    });
  });
  server.on('error', error => {
    console.error(error.message);
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1', () => {
    const address = server.address();
    if (!address || typeof address === 'string') return;
    authority = `127.0.0.1:${address.port}`;
    console.log(`http://${authority}/`);
  });
}

const label = (value: string) => value.replace(/\s+/g, ' ').replace(/[&<>!\[\]()|*_\\`]/g, char => `&#${char.charCodeAt(0)};`);
const wtl = ({ wins, ties, losses }: { wins: number; ties: number; losses: number }) => `${wins}-${ties}-${losses}`;

function printRank(round: Round, verdicts: PairwiseVerdict[], notes: WeaknessNote[]) {
  const sources = Object.keys(round.sources);
  const ranking = bradleyTerry(sources, round.trials, verdicts);
  const lines = [
    `# Pairwise ranking · ${label(round.round)}`, '',
    '| Source | Strength | W-T-L |', '| --- | ---: | ---: |',
    ...ranking.map(row => `| ${label(row.source)} | ${row.strength.toPrecision(10)} | ${wtl(row)} |`),
  ];
  for (const clip of round.clips) {
    for (const criterion of round.criteria) {
      const trials = round.trials.filter(trial => trial.clip === clip && trial.criterion === criterion);
      const matrix = pairwiseMatrix(sources, trials, verdicts);
      lines.push('', `## ${label(clip)} · ${label(criterion)} (W-T-L)`, '',
        `| Source | ${sources.map(label).join(' | ')} |`,
        `| --- | ${sources.map(() => '---:').join(' | ')} |`);
      matrix.forEach((row, i) => lines.push(`| ${label(sources[i])} | ${row.map(wtl).join(' | ')} |`));
    }
  }
  lines.push('', '## Weakness notes', '', `| Source | ${reasons.join(' | ')} | Worst-frame indices |`,
    `| --- | ${reasons.map(() => '---:').join(' | ')} | --- |`);
  for (const source of sources) {
    const entries = notes.filter(note => note.source === source);
    const counts = reasons.map(reason => entries.filter(note => note.reasons.includes(reason)).length);
    const frames = entries.flatMap(note => note.worstFrame === null ? [] : [`${label(note.clip)} ${note.worstFrame}`]);
    lines.push(`| ${label(source)} | ${counts.join(' | ')} | ${frames.join(', ') || '—'} |`);
  }
  console.log(lines.join('\n'));
}

function jsonlFiles(dir: string): string[] {
  return existsSync(dir) ? readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isFile() && /\.jsonl$/i.test(entry.name)).map(entry => entry.name).sort() : [];
}

function score(folder: string, round: Round, subject?: string, opponent?: string) {
  if (subject !== undefined && !Object.hasOwn(round.sources, subject)) throw new Error(`Unknown subject "${subject}".`);
  if (opponent !== undefined && (!Object.hasOwn(round.sources, opponent) || opponent === subject)) {
    throw new Error(`Invalid opponent "${opponent}". Choose a different source in the round.`);
  }
  const dir = join(folder, 'verdicts');
  const byJudge = new Map<string, PairwiseVerdict[]>();
  const byTrial = new Map(round.trials.map(trial => [trial.id, trial]));
  const bySession = new Map<string, PairwiseVerdict[]>();
  for (const file of jsonlFiles(dir)) {
    for (const verdict of readVerdicts(file, readFileSync(join(dir, file), 'utf8'))) {
      const trial = byTrial.get(verdict.trialId);
      if (trial?.warmup) continue;
      const entries = byJudge.get(verdict.judge) ?? [];
      entries.push(verdict);
      byJudge.set(verdict.judge, entries);
      if (!trial) continue;
      const key = JSON.stringify([verdict.judge, verdict.session]);
      const session = bySession.get(key) ?? [];
      session.push(verdict);
      bySession.set(key, session);
    }
  }
  if (bySession.size) {
    console.log('## Verdict warnings\n');
    for (const [key, verdicts] of bySession) {
      const { fast, runs } = verdictWarnings(verdicts);
      const [judge, session] = JSON.parse(key) as [string, string | null];
      const ids = fast.length ? ` (${fast.map(label).join(', ')})` : '';
      console.log(`- ${label(judge)} / ${session === null ? '(no session)' : label(session)} · ${fast.length} verdict${fast.length === 1 ? '' : 's'} under 300 ms${ids}`);
      for (const { side, start, length } of runs) console.log(`  - ${side} run · start ${label(start)} · length ${length}`);
    }
    console.log();
  }
  if (subject === undefined) {
    const notesDir = join(folder, 'notes');
    const notes = jsonlFiles(notesDir).flatMap(file => readNotes(join(notesDir, file), round));
    return printRank(round, [...byJudge.values()].flat(), notes);
  }
  const judges = [...byJudge.keys()].sort();
  const scores = judges.map(judge => ({
    judge, ...scorePairwise(round.trials, byJudge.get(judge)!, { subject, opponent, judge }),
  }));
  const agreements = judges.flatMap((a, i) => judges.slice(i + 1).map(b => ({
    judges: [a, b], ...judgeAgreement(round.trials, byJudge.get(a)!, byJudge.get(b)!),
  })));
  const self = judges.flatMap(judge => {
    const entries = byJudge.get(judge)!;
    const sessions = new Set(entries.flatMap(verdict => verdict.session === undefined ? [] : [verdict.session]));
    return sessions.size < 2 ? [] : [{ judge, ...selfAgreement(round.trials, entries, judge) }];
  });
  writeJson(join(folder, 'report.json'), {
    round: round.round, subject, opponent, scores, judgeAgreement: agreements, selfAgreement: self,
  });

  const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
  const describe = ({ n, wins, ties, losses, winOrTieRate, winOrTieCi }: Tally) =>
    `${n} verdicts, ${wins} wins, ${ties} ties, ${losses} losses, win or tie ${pct(winOrTieRate)} (95% CI ${pct(winOrTieCi.low)}–${pct(winOrTieCi.high)})`;
  const lines = [
    `# Pairwise review · ${label(round.round)}`, '',
    `Subject **${label(subject)}**${opponent ? ` vs. **${label(opponent)}**` : ''}`, '',
  ];
  if (!scores.length) lines.push('No verdicts.', '');
  for (const score of scores) {
    const consistency = score.orderConsistency;
    lines.push(
      `## ${label(score.judge)}`, '',
      `- ${describe(score)}, win ${pct(score.winRate)}`,
      `- Left choices ${pct(score.leftChoiceRate)}`,
      `- Order consistency ${consistency.consistent}/${consistency.pairs} (${pct(consistency.rate)})`, '',
    );
    for (const [name, groups] of [['Criterion', score.byCriterion], ['Clip', score.byClip]] as const) {
      for (const [key, group] of Object.entries(groups)) lines.push(`- ${name} ${label(key)} · ${describe(group)}`);
    }
    lines.push('');
  }
  if (agreements.length) {
    lines.push('## Judge agreement', '');
    for (const { judges, n, agree, rate } of agreements) {
      lines.push(`- ${judges.map(label).join(' and ')} · ${agree}/${n} (${pct(rate)})`);
    }
    lines.push('');
  }
  if (self.length) {
    lines.push('## Self-agreement', '');
    for (const { judge, n, agree, rate } of self) lines.push(`- ${label(judge)} · ${agree}/${n} (${pct(rate)})`);
    lines.push('');
  }
  const report = lines.join('\n');
  writeFileSync(join(folder, 'report.md'), report);
  console.log(report.trimEnd());
}

const reviewPage = `<!doctype html>
<html lang="vi">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Chấm sprite theo cặp</title>
<style>
  :root { color-scheme: dark; --page: #171721; --panel: #232332; --stage: #2b2b3b; --line: #505066; --ink: #faf9ff; --muted: #c5c3d5; --focus: #e5baff; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--page); color: var(--ink); font: 1rem/1.5 system-ui, sans-serif; }
  main { width: min(100%, 48rem); margin: auto; padding: clamp(.75rem, 4vw, 2rem); }
  h1 { font-size: clamp(1.35rem, 4vw, 2rem); line-height: 1.25; margin: .25rem 0 .5rem; }
  p { margin: .5rem 0; }
  #criterion, #clip, #progress, figcaption, kbd { color: var(--muted); }
  header, .tools { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1rem; justify-content: space-between; }
  .stage { overflow-x: auto; margin: 1rem 0; }
  .sides { display: grid; grid-template-columns: repeat(2, minmax(256px, 1fr)); gap: .5rem; min-width: 520px; }
  section { text-align: center; background: var(--panel); border-radius: .5rem; overflow: hidden; padding: .5rem 0; }
  h2 { margin: 0; font-size: 1.15rem; }
  figure { margin: .5rem 0; }
  canvas { display: block; margin: auto; background: var(--stage); image-rendering: pixelated; }
  canvas.zoom { width: 256px; height: 176px; }
  canvas.game { width: 64px; height: 44px; }
  .choices { display: grid; grid-template-columns: repeat(3, 1fr); gap: .5rem; margin-bottom: .75rem; }
  button { min-height: 44px; border: 1px solid var(--line); background: var(--panel); color: inherit; font: inherit; border-radius: .4rem; padding: .5rem; cursor: pointer; }
  button:not(:disabled):hover { background: var(--stage); }
  button:not(:disabled):active { background: var(--line); }
  button:disabled { opacity: .55; cursor: default; }
  :focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  kbd { display: inline-block; font-size: .875rem; }
  #status { min-height: 1.5em; color: var(--muted); }
  #notes fieldset { margin: 1rem 0; border: 1px solid var(--line); border-radius: .4rem; }
  .note-options { display: flex; flex-wrap: wrap; gap: .5rem; }
  #reasons label { display: inline-flex; flex: 1 1 18rem; align-items: flex-start; gap: .5rem; min-height: 44px; padding: .35rem; }
  #reasons small { display: block; color: var(--muted); }
  #frames button { padding: .25rem; }
  #frames button[aria-pressed="true"] { border-color: var(--focus); box-shadow: inset 0 0 0 2px var(--focus); }
  #frames img { display: block; width: 64px; height: 44px; image-rendering: pixelated; background: var(--stage); }
  #next { margin-bottom: .75rem; }
  [hidden] { display: none !important; }
</style>
<main>
  <header><span id="criterion">Chấm sprite theo cặp</span><span id="progress"></span></header>
  <h1 id="question" aria-live="polite">Đang tải lượt chấm…</h1>
  <p id="clip"></p>
  <div id="review" hidden>
    <div class="stage" tabindex="0" role="region" aria-label="So sánh A và B">
      <div class="sides">
        <section id="left" aria-label="A, bên trái">
          <h2>A</h2>
          <figure><canvas class="zoom" width="64" height="44" role="img" aria-label="Sprite A phóng to 4x"></canvas><figcaption>4x</figcaption></figure>
          <figure><canvas class="game" width="64" height="44" role="img" aria-label="Sprite A ở kích thước trong game"></canvas><figcaption>1x</figcaption></figure>
        </section>
        <section id="right" aria-label="B, bên phải">
          <h2>B</h2>
          <figure><canvas class="zoom" width="64" height="44" role="img" aria-label="Sprite B phóng to 4x"></canvas><figcaption>4x</figcaption></figure>
          <figure><canvas class="game" width="64" height="44" role="img" aria-label="Sprite B ở kích thước trong game"></canvas><figcaption>1x</figcaption></figure>
        </section>
      </div>
    </div>
    <div class="choices">
      <button type="button" data-choice="left">Chọn A <kbd>←</kbd></button>
      <button type="button" data-choice="tie">Ngang nhau <kbd>↓ / Space</kbd></button>
      <button type="button" data-choice="right">Chọn B <kbd>→</kbd></button>
    </div>
  </div>
  <form id="notes" hidden>
    <section aria-label="Hoạt ảnh của clip">
      <figure><canvas class="zoom" width="64" height="44" role="img" aria-label="Sprite phóng to 4x"></canvas><figcaption>4x</figcaption></figure>
      <figure><canvas class="game" width="64" height="44" role="img" aria-label="Sprite ở kích thước trong game"></canvas><figcaption>1x</figcaption></figure>
    </section>
    <fieldset><legend>Điểm yếu (tối đa 3, có thể bỏ trống nếu không thấy lỗi)</legend><div class="note-options" id="reasons"></div></fieldset>
    <fieldset><legend>Khung hình tệ nhất (không bắt buộc)</legend><div class="note-options" id="frames"></div></fieldset>
    <button type="submit" id="next">Tiếp theo <kbd>Enter</kbd></button>
  </form>
  <div class="tools">
    <button type="button" id="undo" disabled>Hoàn tác <kbd>Backspace</kbd></button>
    <button type="button" id="pause" hidden>Tạm dừng chuyển động</button>
  </div>
  <p id="status" role="status"></p>
</main>
<script>
  const el = id => document.getElementById(id);
  const sides = ['left', 'right'];
  const choiceButtons = [...document.querySelectorAll('[data-choice]')];
  const contexts = Object.fromEntries(sides.map(side => [side,
    [...el(side).querySelectorAll('canvas')].map(canvas => canvas.getContext('2d'))]));
  const noteContexts = [...el('notes').querySelectorAll('canvas')].map(canvas => canvas.getContext('2d'));
  let trials = [], judged = new Set(), active, animations = [], timers = [], started = 0;
  let activeNote, worstFrame = null;
  let ready = false, busy = true;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function controls() {
    choiceButtons.forEach(button => { button.disabled = busy || !ready || !active; });
    el('undo').hidden = !el('notes').hidden;
    el('undo').disabled = busy || !judged.size;
    el('next').disabled = busy || !ready;
    el('pause').hidden = !ready;
    el('pause').disabled = busy;
    el('pause').textContent = paused ? 'Phát chuyển động' : 'Tạm dừng chuyển động';
  }

  async function api(path, options) {
    const response = await fetch(path, options);
    if (!response.ok) throw new Error('Không thể xử lý yêu cầu (' + response.status + ').');
    return response.json();
  }

  async function load({ frameCount, durations }, url, contexts) {
    const images = await Promise.all(Array.from({ length: frameCount }, async (_, i) => {
      const img = new Image();
      img.src = url + i + '.png';
      await img.decode();
      return img;
    }));
    return { contexts, images, durations, index: 0 };
  }

  function stop() {
    timers.forEach(clearTimeout);
    timers = [];
  }

  function play(animation, side) {
    const { contexts, images, durations, index } = animation;
    for (const ctx of contexts) {
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.drawImage(images[index], 0, 0);
    }
    if (!paused && images.length > 1) {
      timers[side] = setTimeout(() => {
        animation.index = (index + 1) % images.length;
        play(animation, side);
      }, durations[index]);
    }
  }

  async function showNotes({ cards, total, reasons, reasonText }) {
    activeNote = cards[0];
    if (!activeNote) return;
    const { cardId, label, clip } = activeNote;
    el('criterion').textContent = 'Ghi chú điểm yếu';
    el('question').textContent = label;
    el('clip').textContent = clip;
    el('progress').textContent = (total - cards.length + 1) + '/' + total;
    el('status').textContent = 'Đang tải khung hình…';
    const animation = await load(activeNote, '/api/note-frame/' + cardId + '/', noteContexts);
    const boxes = reasons.map(reason => {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = reason;
      const copy = document.createElement('span');
      const name = document.createElement('strong');
      const hint = document.createElement('small');
      name.textContent = reasonText[reason].label;
      hint.textContent = reasonText[reason].hint;
      copy.append(name, hint);
      label.append(input, copy);
      return label;
    });
    el('reasons').replaceChildren(...boxes);
    el('reasons').onchange = () => {
      const limit = el('reasons').querySelectorAll(':checked').length >= 3;
      for (const input of el('reasons').querySelectorAll('input')) input.disabled = limit && !input.checked;
    };
    worstFrame = null;
    el('frames').replaceChildren(...animation.images.map((img, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', 'Khung hình ' + index);
      button.setAttribute('aria-pressed', 'false');
      img.alt = '';
      button.append(img);
      button.onclick = () => {
        worstFrame = worstFrame === index ? null : index;
        el('frames').querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-pressed', String(worstFrame === index));
      };
      return button;
    }));
    animations = [animation];
    animations.forEach(play);
    el('notes').hidden = false;
    el('status').textContent = '';
    el('question').tabIndex = -1;
    el('question').focus();
    started = performance.now();
    ready = true;
  }

  async function show(notes) {
    stop();
    ready = false;
    activeNote = undefined;
    active = trials.find(trial => !judged.has(trial.trialId));
    el('progress').textContent = (active ? judged.size + 1 : trials.length) + '/' + trials.length;
    el('criterion').textContent = active ? active.label : 'Chấm sprite theo cặp';
    el('question').textContent = active ? active.question : 'Đã chấm xong!';
    el('clip').textContent = active ? 'Clip ' + active.clip : '';
    el('review').hidden = true;
    el('notes').hidden = true;
    controls();
    if (!active) {
      el('question').textContent = 'Đang tải ghi chú…';
      const pending = notes ?? await api('/api/notes');
      el('question').textContent = 'Đã chấm xong!';
      await showNotes(pending);
      return;
    }
    el('status').textContent = 'Đang tải khung hình…';
    animations = await Promise.all(sides.map(side =>
      load(active[side], '/api/frame/' + active.trialId + '/' + side + '/', contexts[side])));
    animations.forEach(play);
    el('review').hidden = false;
    el('status').textContent = '';
    started = performance.now();
    ready = true;
  }

  async function update(choice) {
    if (busy || (choice === 'undo' ? !judged.size : !ready)) return;
    busy = true;
    controls();
    el('status').textContent = 'Đang lưu…';
    try {
      const result = choice === 'undo'
        ? await api('/api/undo', { method: 'POST' })
        : await api('/api/verdict', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ trialId: active.trialId, choice, ms: Math.round(performance.now() - started) }),
        });
      judged = new Set(result.judged);
      el('status').textContent = '';
      await show();
    } catch (error) {
      el('status').textContent = error.message;
    } finally {
      busy = false;
      controls();
    }
  }

  for (const button of choiceButtons) button.onclick = () => update(button.dataset.choice);
  el('notes').onsubmit = async event => {
    event.preventDefault();
    if (busy || !ready || !activeNote) return;
    busy = true;
    controls();
    el('status').textContent = 'Đang lưu…';
    try {
      const pending = await api('/api/notes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cardId: activeNote.cardId,
          reasons: [...el('reasons').querySelectorAll(':checked')].map(input => input.value),
          worstFrame, ms: Math.round(performance.now() - started),
        }),
      });
      el('status').textContent = '';
      await show(pending);
    } catch (error) {
      el('status').textContent = error.message;
    } finally {
      busy = false;
      controls();
    }
  };
  el('undo').onclick = () => update('undo');
  el('pause').onclick = () => {
    paused = !paused;
    stop();
    if (!paused) animations.forEach(play);
    controls();
  };
  const keys = new Map([['ArrowLeft', 'left'], ['ArrowRight', 'right'], ['ArrowDown', 'tie'], [' ', 'tie'], ['Backspace', 'undo']]);
  document.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (!el('notes').hidden) {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (!event.repeat && !busy) el('notes').requestSubmit();
      }
      return;
    }
    const choice = keys.get(event.key);
    if (!choice) return;
    event.preventDefault();
    if (!event.repeat) update(choice);
  });

  (async () => {
    try {
      const result = await api('/api/trials');
      trials = result.trials;
      judged = new Set(result.judged);
      await show();
    } catch (error) {
      el('question').textContent = 'Không thể mở lượt chấm.';
      el('status').textContent = error.message;
    } finally {
      busy = false;
      controls();
    }
  })();
</script>
</html>
`;

function today() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

function main() {
  const [command, ...args] = process.argv.slice(2);
  const common = { round: { type: 'string' } } as const;
  if (command === 'prepare') {
    const { values } = parseArgs({ args, options: {
      ...common, source: { type: 'string', multiple: true }, pair: { type: 'string', multiple: true },
      clips: { type: 'string' }, criteria: { type: 'string' }, seed: { type: 'string' }, warmup: { type: 'string' },
    } });
    const round = id(values.round, '--round');
    prepare(round, join(base, round), values);
  } else if (command === 'serve') {
    const { values } = parseArgs({ args, options: {
      ...common, judge: { type: 'string' }, session: { type: 'string' }, port: { type: 'string' },
    } });
    const folder = join(base, id(values.round, '--round'));
    const judge = id(values.judge, '--judge');
    const session = id(values.session ?? today(), '--session');
    const port = Number(values.port ?? 4777);
    if (values.port?.trim() === '' || !Number.isInteger(port) || port < 0 || port > 65535) {
      throw new UsageError('--port requires an integer from 0 to 65535.');
    }
    serve(folder, readJson(join(folder, 'round.json')) as Round, judge, session, port);
  } else if (command === 'score') {
    const { values } = parseArgs({ args, options: {
      ...common, subject: { type: 'string' }, opponent: { type: 'string' }, rank: { type: 'boolean' },
    } });
    const folder = join(base, id(values.round, '--round'));
    const subject = values.rank ? undefined : id(values.subject, '--subject');
    const opponent = values.rank || values.opponent === undefined ? undefined : id(values.opponent, '--opponent');
    score(folder, readJson(join(folder, 'round.json')) as Round, subject, opponent);
  } else {
    throw new UsageError(command ? `Unknown command "${command}".` : 'Missing command.');
  }
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  if (error instanceof UsageError || (error as NodeJS.ErrnoException).code?.startsWith('ERR_PARSE_ARGS')) console.error(usage);
  process.exitCode = 1;
}
