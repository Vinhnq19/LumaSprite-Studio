export type PairwiseChoice = 'left' | 'right' | 'tie';

export const PAIRWISE_CRITERIA = [
  { id: 'overall', label: 'Tổng thể', question: 'Bên nào trông như pixel art vẽ tay, chất lượng game hơn?' },
  { id: 'silhouette', label: 'Hình bóng', question: 'Bên nào có hình bóng rõ, gọn và dễ đọc hơn ở kích thước 1x?' },
  { id: 'outline', label: 'Đường viền', question: 'Bên nào có đường viền sạch, nét đều và viền chọn lọc (selout) hợp lý hơn?' },
  { id: 'color', label: 'Màu sắc', question: 'Bên nào có màu hài hoà, mảng tối sáng rõ và ít nhiễu hơn?' },
  { id: 'shading', label: 'Đổ bóng', question: 'Bên nào tạo khối và đổ bóng có chiều sâu hơn, tránh kiểu đổ bóng phồng (pillow shading)?' },
  { id: 'motion', label: 'Chuyển động', question: 'Bên nào chuyển động mượt, có lực, thân ổn định và có vệt chuyển động (smear) đẹp hơn?' },
] as const;

export interface PairwiseTrial {
  id: string;
  clip: string;
  criterion: string;
  left: string;
  right: string;
  pairKey: string;
  warmup?: true;
}

export function buildPairwiseTrials(opts: {
  sources: readonly string[];
  clips: readonly string[];
  criteria: readonly string[];
  seed: number;
  warmup?: number;
  pairs?: readonly (readonly [string, string])[];
}): PairwiseTrial[] {
  const sources = [...new Set(opts.sources)];
  const pairs = opts.pairs ?? sources.flatMap((left, i) =>
    sources.slice(i + 1).map(right => [left, right] as const));
  const clips = new Set(opts.clips);
  const criteria = new Set(opts.criteria);
  const seen = new Set<string>();
  const trials: PairwiseTrial[] = [];
  for (const [left, right] of pairs) {
    if (left === right || !sources.includes(left) || !sources.includes(right)) continue;
    const sorted = [left, right].sort();
    const pair = JSON.stringify(sorted);
    if (seen.has(pair)) continue;
    seen.add(pair);
    for (const clip of clips) {
      for (const criterion of criteria) {
        const pairKey = `${clip}|${criterion}|${sorted.join('~')}`;
        trials.push({ id: '', clip, criterion, left, right, pairKey });
        trials.push({ id: '', clip, criterion, left: right, right: left, pairKey });
      }
    }
  }

  let seed = opts.seed >>> 0;
  const random = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
  for (let i = trials.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [trials[i], trials[j]] = [trials[j], trials[i]];
  }

  for (let i = 1; i < trials.length; i++) {
    const { pairKey } = trials[i];
    if (pairKey !== trials[i - 1].pairKey) continue;
    let j = trials.findIndex((trial, index) => index > i && trial.pairKey !== pairKey);
    // If the duplicate is at the end, move it to an earlier slot away from its twin.
    if (j === -1) {
      j = trials.findIndex((trial, index) => index < i - 1 && trial.pairKey !== pairKey &&
        trials[index - 1]?.pairKey !== pairKey && trials[index + 1]?.pairKey !== pairKey);
    }
    if (j !== -1) [trials[i], trials[j]] = [trials[j], trials[i]];
  }
  trials.forEach((trial, i) => { trial.id = 't' + String(i + 1).padStart(3, '0'); });
  if (!opts.warmup || !trials.length) return trials;
  const warmups = Array.from({ length: opts.warmup }, (_, i): PairwiseTrial => ({
    ...trials[Math.floor(random() * trials.length)],
    id: 'w' + String(i + 1).padStart(2, '0'),
    warmup: true,
  }));
  return warmups.concat(trials);
}

export interface PairwiseVerdict {
  trialId: string;
  judge: string;
  session?: string;
  choice: PairwiseChoice;
  ms?: number;
  note?: string;
}

export function wilsonInterval(k: number, n: number, z = 1.96): { low: number; high: number } {
  if (n === 0) return { low: 0, high: 1 };
  const p = k / n;
  const z2 = z * z;
  const denominator = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denominator;
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n) / denominator;
  return { low: Math.max(0, center - margin), high: Math.min(1, center + margin) };
}

export function winnerOf(trial: PairwiseTrial, choice: PairwiseChoice): string | 'tie' {
  return choice === 'tie' ? 'tie' : trial[choice];
}

type Counts = { wins: number; ties: number; losses: number };
const counts = (): Counts => ({ wins: 0, ties: 0, losses: 0 });
const rate = (count: number, total: number) => total ? count / total : 0;

function tally(counts: Counts) {
  const { wins, ties, losses } = counts;
  const n = wins + ties + losses;
  return { n, wins, ties, losses, winOrTieRate: rate(wins + ties, n), winOrTieCi: wilsonInterval(wins + ties, n) };
}

export type Tally = ReturnType<typeof tally>;

function latestVerdicts(verdicts: readonly PairwiseVerdict[]) {
  const latest = new Map<string, PairwiseVerdict>();
  for (const verdict of verdicts) {
    latest.set(JSON.stringify([verdict.judge, verdict.session, verdict.trialId]), verdict);
  }
  return latest.values();
}

export function scorePairwise(
  trials: readonly PairwiseTrial[],
  verdicts: readonly PairwiseVerdict[],
  opts: { subject: string; opponent?: string; judge?: string },
) {
  const { subject, opponent, judge } = opts;
  const eligible = new Map(trials.filter(({ left, right, warmup }) => {
    if (warmup) return false;
    if (left === subject) return opponent === undefined || right === opponent;
    if (right === subject) return opponent === undefined || left === opponent;
    return false;
  }).map(trial => [trial.id, trial]));
  const latest = latestVerdicts(verdicts.filter(verdict =>
    (judge === undefined || verdict.judge === judge) && eligible.has(verdict.trialId)));

  const overall = counts();
  const criteria = new Map<string, Counts>();
  const clips = new Map<string, Counts>();
  const orders = new Map<string, Map<string, string>>();
  let leftChoices = 0;
  for (const verdict of latest) {
    const trial = eligible.get(verdict.trialId)!;
    const winner = winnerOf(trial, verdict.choice);
    const outcome = verdict.choice === 'tie' ? 'ties' : winner === subject ? 'wins' : 'losses';
    const criterionCounts = criteria.get(trial.criterion) ?? counts();
    const clipCounts = clips.get(trial.clip) ?? counts();
    overall[outcome]++;
    criterionCounts[outcome]++;
    clipCounts[outcome]++;
    criteria.set(trial.criterion, criterionCounts);
    clips.set(trial.clip, clipCounts);
    if (verdict.choice === 'left') leftChoices++;

    const key = JSON.stringify([verdict.judge, verdict.session, trial.pairKey]);
    const winners = orders.get(key) ?? new Map<string, string>();
    winners.set(trial.left, winner);
    orders.set(key, winners);
  }

  let pairs = 0, consistent = 0;
  for (const winners of orders.values()) {
    if (winners.size !== 2) continue;
    pairs++;
    if (new Set(winners.values()).size === 1) consistent++;
  }

  const summary = tally(overall);
  return {
    ...summary,
    winRate: rate(overall.wins, summary.n),
    byCriterion: Object.fromEntries([...criteria].map(([key, counts]) => [key, tally(counts)])),
    byClip: Object.fromEntries([...clips].map(([key, counts]) => [key, tally(counts)])),
    leftChoiceRate: rate(leftChoices, overall.wins + overall.losses),
    orderConsistency: { pairs, consistent, rate: rate(consistent, pairs) },
  };
}

export function judgeAgreement(
  trials: readonly PairwiseTrial[], a: readonly PairwiseVerdict[], b: readonly PairwiseVerdict[],
): { n: number; agree: number; rate: number } {
  const first = new Map(a.map(verdict => [verdict.trialId, verdict.choice]));
  const second = new Map(b.map(verdict => [verdict.trialId, verdict.choice]));
  let n = 0, agree = 0;
  for (const trial of trials) {
    if (trial.warmup) continue;
    const x = first.get(trial.id), y = second.get(trial.id);
    if (x === undefined || y === undefined) continue;
    n++;
    if (winnerOf(trial, x) === winnerOf(trial, y)) agree++;
  }
  return { n, agree, rate: rate(agree, n) };
}

export function selfAgreement(
  trials: readonly PairwiseTrial[], verdicts: readonly PairwiseVerdict[], judge: string,
): { n: number; agree: number; rate: number } {
  const sessions = new Map<string, PairwiseVerdict[]>();
  const warmups = new Set(trials.filter(trial => trial.warmup).map(trial => trial.id));
  for (const verdict of verdicts) {
    if (verdict.judge !== judge || verdict.session === undefined || warmups.has(verdict.trialId)) continue;
    const session = sessions.get(verdict.session) ?? [];
    session.push(verdict);
    sessions.set(verdict.session, session);
  }
  const ordered = [...sessions.values()];
  if (ordered.length < 2) return { n: 0, agree: 0, rate: 0 };
  return judgeAgreement(trials, ordered[0], ordered[ordered.length - 1]);
}

export function verdictWarnings(verdicts: readonly PairwiseVerdict[]) {
  const fast: string[] = [];
  const runs: { side: 'left' | 'right'; start: string; length: number }[] = [];
  let run: typeof runs[number] | undefined;
  for (const { trialId, choice, ms } of verdicts) {
    if (ms !== undefined && ms < 300) fast.push(trialId);
    if (choice === run?.side) {
      run.length++;
      continue;
    }
    if (run && run.length >= 6) runs.push(run);
    run = choice === 'tie' ? undefined : { side: choice, start: trialId, length: 1 };
  }
  if (run && run.length >= 6) runs.push(run);
  return { fast, runs };
}

export function pairwiseMatrix(
  sources: readonly string[], trials: readonly PairwiseTrial[], verdicts: readonly PairwiseVerdict[],
): Counts[][] {
  const matrix = sources.map(() => sources.map(counts));
  const indices = new Map(sources.map((source, i) => [source, i]));
  const byId = new Map(trials.filter(trial => !trial.warmup).map(trial => [trial.id, trial]));
  for (const verdict of latestVerdicts(verdicts.filter(verdict => byId.has(verdict.trialId)))) {
    const trial = byId.get(verdict.trialId)!;
    const left = indices.get(trial.left), right = indices.get(trial.right);
    if (left === undefined || right === undefined || left === right) continue;
    matrix[left][right][verdict.choice === 'tie' ? 'ties' : verdict.choice === 'left' ? 'wins' : 'losses']++;
    matrix[right][left][verdict.choice === 'tie' ? 'ties' : verdict.choice === 'right' ? 'wins' : 'losses']++;
  }
  return matrix;
}

export function bradleyTerry(
  sources: readonly string[], trials: readonly PairwiseTrial[], verdicts: readonly PairwiseVerdict[],
) {
  const matrix = pairwiseMatrix(sources, trials, verdicts);
  const totals = matrix.map(row => row.reduce((total, cell) => ({
    wins: total.wins + cell.wins, ties: total.ties + cell.ties, losses: total.losses + cell.losses,
  }), counts()));
  let strengths = sources.map(() => 1 / sources.length);
  if (sources.length > 1) {
    const wins = totals.map(total => total.wins + total.ties / 2 + (sources.length - 1) * 0.5);
    // Hunter (2004), equation (3), with half a virtual win each way per pair.
    for (let step = 0; step < 10_000; step++) {
      const next = matrix.map((row, i) => wins[i] / row.reduce((sum, cell, j) =>
        i === j ? sum : sum + (cell.wins + cell.ties + cell.losses + 1) / (strengths[i] + strengths[j]), 0));
      const sum = next.reduce((a, b) => a + b, 0);
      const normalized = next.map(strength => strength / sum);
      const converged = normalized.every((value, i) => Math.abs(value - strengths[i]) < 1e-10);
      strengths = normalized;
      if (converged) break;
    }
  }
  return sources.map((source, i) => ({ source, strength: strengths[i], ...totals[i] }))
    .sort((a, b) => b.strength - a.strength);
}
