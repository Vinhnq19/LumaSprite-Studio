import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodePng } from '../src/node/studio/png.ts';
import { Img } from '../src/studio/raster.ts';
import {
  bradleyTerry, buildPairwiseTrials, judgeAgreement, pairwiseMatrix, PAIRWISE_CRITERIA, scorePairwise,
  selfAgreement, verdictWarnings, wilsonInterval,
} from '../src/workbench/pairwise.ts';
import type { PairwiseChoice, PairwiseVerdict } from '../src/workbench/pairwise.ts';
import { renderBlindABSheet, renderSideBySideSheet } from '../src/workbench/sideview-quality.ts';

const config = {
  sources: ['ours', 'reference'],
  clips: ['idle', 'run', 'attack'],
  criteria: PAIRWISE_CRITERIA.map(criterion => criterion.id),
  seed: 23,
};

test('builds balanced orders with deterministic trial IDs and separates repeats', () => {
  const trials = buildPairwiseTrials(config);
  assert.equal(trials.length, 36);
  assert.deepEqual(trials, buildPairwiseTrials(config));
  assert.notDeepEqual(trials, buildPairwiseTrials({ ...config, seed: 42 }));
  trials.forEach((trial, i) => {
    assert.equal(trial.id, 't' + String(i + 1).padStart(3, '0'));
    assert.equal(trial.pairKey, `${trial.clip}|${trial.criterion}|ours~reference`);
    assert.notEqual(trial.pairKey, trials[i - 1]?.pairKey);
    const pair = trials.filter(other => other.pairKey === trial.pairKey);
    assert.equal(pair.length, 2);
    assert.ok(pair.some(other => other.left === trial.right && other.right === trial.left));
  });
  const restricted = buildPairwiseTrials({
    ...config, sources: [...config.sources, 'third'], pairs: [['reference', 'third'], ['third', 'reference']],
  });
  assert.equal(restricted.length, 36);
  assert.ok(restricted.every(trial => trial.pairKey.endsWith('|reference~third')));
  assert.equal(buildPairwiseTrials({
    ...config, sources: [...config.sources, 'third'], pairs: [['ours', 'reference'], ['reference', 'third']],
  }).length, 72);
});

test('calculates the Wilson interval, including an empty sample', () => {
  const { low, high } = wilsonInterval(50, 100);
  assert.equal(low.toFixed(3), '0.404');
  assert.equal(high.toFixed(3), '0.596');
  assert.deepEqual(wilsonInterval(0, 0), { low: 0, high: 1 });
  assert.equal(wilsonInterval(0, 10).low, 0);
  assert.equal(wilsonInterval(10, 10).high, 1);
});

const trials = buildPairwiseTrials({ ...config, clips: ['idle', 'run'], criteria: ['overall', 'motion'] });
const trialId = (clip: string, criterion: string, ours: 'left' | 'right') =>
  trials.find(trial => trial.clip === clip && trial.criterion === criterion && trial[ours] === 'ours')!.id;
const verdict = (trialId: string, choice: PairwiseChoice, judge = 'owner', session = 'first'): PairwiseVerdict =>
  ({ trialId, choice, judge, session });

test('prepends seeded warm-up copies and excludes them from scoring and agreement', () => {
  const settings = { ...config, warmup: 3 };
  const round = buildPairwiseTrials(settings);
  assert.deepEqual(round, buildPairwiseTrials(settings));
  assert.deepEqual(round.slice(3), buildPairwiseTrials(config));
  assert.deepEqual(round.slice(0, 3).map(trial => trial.id), ['w01', 'w02', 'w03']);
  for (const { id, warmup, ...trial } of round.slice(0, 3)) {
    assert.equal(warmup, true);
    assert.ok(round.slice(3).some(normal => normal.pairKey === trial.pairKey && normal.left === trial.left));
  }
  const choices = [verdict('w01', 'left'), verdict('t001', 'tie')];
  assert.equal(scorePairwise(round, choices, { subject: 'ours' }).n, 1);
  assert.deepEqual(judgeAgreement(round, choices, choices), { n: 1, agree: 1, rate: 1 });
  assert.deepEqual(selfAgreement(round, [verdict('w01', 'left', 'owner', 'warmup-only'), ...choices,
    verdict('t001', 'tie', 'owner', 'second')], 'owner'), { n: 1, agree: 1, rate: 1 });
});

test('ranks A > B > C with positive normalized strengths when C never wins', () => {
  const sources = ['A', 'B', 'C'];
  const round = buildPairwiseTrials({ sources, clips: ['idle'], criteria: ['overall'], seed: 23, warmup: 1 });
  const choices = round.map(trial => verdict(trial.id, trial.warmup ? 'tie' : trial.left < trial.right ? 'left' : 'right'));
  choices.push(verdict(round.find(trial => trial.left === 'A' && trial.right === 'B' && !trial.warmup)!.id,
    'tie', 'owner', 'second'));
  const ranking = bradleyTerry(sources, round, choices);
  assert.deepEqual(ranking.map(row => row.source), sources);
  assert.ok(ranking[0].strength > ranking[1].strength && ranking[1].strength > ranking[2].strength);
  assert.ok(ranking.every(row => Number.isFinite(row.strength) && row.strength > 0));
  assert.ok(Math.abs(ranking.reduce((sum, row) => sum + row.strength, 0) - 1) < 1e-12);
  assert.deepEqual(ranking.map(({ wins, ties, losses }) => [wins, ties, losses]), [[4, 1, 0], [2, 1, 2], [0, 0, 4]]);
  const matrix = pairwiseMatrix(sources, round, choices);
  assert.deepEqual(matrix[0][1], { wins: 2, ties: 1, losses: 0 });
  assert.deepEqual(matrix[1][0], { wins: 0, ties: 1, losses: 2 });
});

test('ranks and tallies only the latest verdict per judge, session and trial', () => {
  const sources = ['ours', 'reference'];
  const id = trialId('idle', 'overall', 'left');
  const choices = [
    verdict(id, 'right'),
    verdict(id, 'right', 'owner', 'second'),
    verdict(id, 'tie', 'agent'),
    verdict(id, 'left'),
  ];
  const latest = choices.slice(1);
  assert.deepEqual(bradleyTerry(sources, trials, choices), bradleyTerry(sources, trials, latest));
  const matrix = pairwiseMatrix(sources, trials, choices);
  assert.deepEqual(matrix[0][1], { wins: 1, ties: 1, losses: 1 });
  assert.deepEqual(matrix[1][0], { wins: 1, ties: 1, losses: 1 });
});

test('warns about fast verdicts and same-side runs in file order', () => {
  const choices: PairwiseChoice[] = [
    'left', 'left', 'left', 'left', 'left', 'tie',
    ...Array<PairwiseChoice>(7).fill('right'), ...Array<PairwiseChoice>(6).fill('left'),
  ];
  const verdicts = choices.map((choice, i) => ({
    ...verdict('t' + (20 - i), choice), ms: [0, 299, 300][i],
  }));
  assert.deepEqual(verdictWarnings(verdicts), {
    fast: ['t20', 't19'],
    runs: [{ side: 'right', start: 't14', length: 7 }, { side: 'left', start: 't7', length: 6 }],
  });
});

test('scores the chosen source and counts reverse-order agreement within a judge and session', () => {
  const idleLeft = trialId('idle', 'overall', 'left');
  const idleRight = trialId('idle', 'overall', 'right');
  const runLeft = trialId('run', 'motion', 'left');
  const runRight = trialId('run', 'motion', 'right');
  const choices = [
    verdict(idleLeft, 'right'), verdict(idleLeft, 'left'), verdict(idleRight, 'right'),
    verdict(runLeft, 'left'), verdict(runRight, 'left'),
    verdict(trialId('run', 'overall', 'left'), 'tie'),
    verdict(trialId('run', 'overall', 'right'), 'tie', 'owner', 'second'),
    verdict(idleRight, 'left', 'agent'), verdict('unknown', 'left'),
  ];
  const score = scorePairwise(trials, choices, { subject: 'ours', opponent: 'reference', judge: 'owner' });
  assert.deepEqual([score.n, score.wins, score.ties, score.losses], [6, 3, 2, 1]);
  assert.equal(score.winRate, 0.5);
  assert.equal(score.winOrTieRate, 5 / 6);
  assert.deepEqual(score.winOrTieCi, wilsonInterval(5, 6));
  assert.equal(score.leftChoiceRate, 0.75);
  assert.deepEqual(score.orderConsistency, { pairs: 2, consistent: 1, rate: 0.5 });
  assert.deepEqual(score.byCriterion.overall, {
    n: 4, wins: 2, ties: 2, losses: 0, winOrTieRate: 1, winOrTieCi: wilsonInterval(4, 4),
  });
  assert.deepEqual(score.byClip.run, {
    n: 4, wins: 1, ties: 2, losses: 1, winOrTieRate: 0.75, winOrTieCi: wilsonInterval(3, 4),
  });
  const empty = scorePairwise(trials, choices, { subject: 'ours', opponent: 'absent' });
  assert.equal(empty.n, 0);
  assert.equal(empty.leftChoiceRate, 0);
  assert.deepEqual(empty.orderConsistency, { pairs: 0, consistent: 0, rate: 0 });
});

test('compares the latest verdicts on shared trials between judges', () => {
  const a = trialId('idle', 'overall', 'right');
  const b = trialId('idle', 'motion', 'left');
  const c = trialId('run', 'motion', 'left');
  assert.deepEqual(judgeAgreement(trials,
    [verdict(a, 'left'), verdict(a, 'right'), verdict(b, 'tie'), verdict(c, 'left'), verdict('unknown', 'tie')],
    [verdict(a, 'right', 'agent'), verdict(b, 'left', 'agent'), verdict('unknown', 'tie', 'agent')],
  ), { n: 2, agree: 1, rate: 0.5 });
});

test('compares a judge across the earliest and latest sessions in input order', () => {
  const a = trialId('idle', 'overall', 'right');
  const b = trialId('idle', 'motion', 'left');
  const choices = [
    verdict(a, 'left', 'owner', 'z'), verdict(b, 'tie', 'owner', 'z'),
    verdict(a, 'left', 'owner', 'm'),
    verdict(a, 'left', 'owner', 'a'), verdict(b, 'left', 'owner', 'a'),
    verdict(a, 'right', 'agent', 'new'), verdict(a, 'right', 'owner', 'z'),
    verdict(a, 'right', 'owner', 'a'),
  ];
  assert.deepEqual(selfAgreement(trials, choices.filter(v => v.session !== 'm'), 'owner'), { n: 2, agree: 1, rate: 0.5 });
  assert.deepEqual(selfAgreement(trials, choices, 'owner'), { n: 2, agree: 1, rate: 0.5 });
  assert.deepEqual(selfAgreement(trials, choices, 'agent'), { n: 0, agree: 0, rate: 0 });
});

test('renders the same lossless pixels in the side-by-side and blind sheets', () => {
  const a = new Img(64, 64), b = new Img(64, 44);
  a.set(20, 53, 0xfcdca0ff);
  b.set(30, 42, 0x2e588780);
  const opts = { bg: 0x112233ff };
  const sheet = renderSideBySideSheet([a], [b], opts);
  const decoded = decodePng(renderBlindABSheet([a], [b], opts).png);
  assert.ok(sheet instanceof Img);
  assert.deepEqual([sheet.w, sheet.h], [decoded.w, decoded.h]);
  assert.deepEqual(sheet.data, decoded.data);
});
