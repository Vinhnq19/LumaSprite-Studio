// T14.5 phase G: the plan's Ranger scenario through a real bridge and real agents. The owner's strokes and choices are scripted here,
// so a PASS says the tool behaved, never that the art is approved. Nothing in the repo's sources is written.
// node scripts/agent-acceptance.ts start            begins the parallel job and prints the request code for Claude's own app
// node scripts/agent-acceptance.ts merge            composes A + B + C, accepts, undoes
// node scripts/agent-acceptance.ts solo <agent>     one live job   | roles | auto | crash | close   (FIRST= and SECOND= pick the two agents)
import {createHash} from 'node:crypto';
import {appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {ensureBridge} from '../src/node/bridge/launch.ts';
import {replay, type Source} from '../src/workbench/animation-edit.ts';
import {compose, proposalOf} from '../src/workbench/agent-edit/merge.ts';
import type {Candidate, Job, MergePlan, TrackedEdit} from '../src/workbench/agent-edit/contract.ts';

const root = resolve('.cache/t14.5/g'), dataDir = resolve(root, 'data'), stateFile = resolve(root, 'state.json'), project = 'ranger', clipId = 'Ranger/Run';
mkdirSync(root, {recursive: true});
const sources = JSON.parse(readFileSync('out/review/t14/sources.json', 'utf8')) as Record<string, Source>;
const source = sources[clipId], w = source.motion.canvas[0];
const models: Record<string, string> = {codex: 'gpt-6.3-astra', antigravity: process.env.AGY_MODEL ?? 'gemini-4-neon-low'};
const log = (check: string, ok: boolean, evidence: string) => {
  const line = {at: new Date().toISOString(), check, state: ok ? 'PASS' : 'FAIL', evidence};
  appendFileSync(resolve(root, 'evidence.ndjson'), JSON.stringify(line) + '\n'); console.log(line.state, '·', check, '·', evidence);
};
const info = await ensureBridge(dataDir, {sourcesFile: 'out/review/t14/sources.json', pageFile: 'out/review/t14/index.html', idleGraceMs: 4000});
async function call(path: string, body?: object, method = body ? 'POST' : 'GET'): Promise<any> {
  const res = await fetch(`http://127.0.0.1:${info.port}/api${path}`, {method, headers: {authorization: `Bearer ${info.token}`, 'content-type': 'application/json'},
    ...(body ? {body: JSON.stringify(body)} : {})});
  const value = await res.json();
  if (!res.ok) throw Error(`${res.status} ${JSON.stringify(value).slice(0, 400)}`);
  return value;
}
const p = `/projects/${project}`;
const window = new AbortController();
const attach = () => fetch(`http://127.0.0.1:${info.port}/api${p}/events`, {headers: {authorization: `Bearer ${info.token}`}, signal: window.signal})
  .then(async r => { if (!r.ok) throw Error('Không gắn được cửa sổ: ' + r.status); const reader = r.body!.getReader(); while (!(await reader.read()).done); }).catch(error => { if (!window.signal.aborted) throw error; });
const clip = async (id = clipId): Promise<{edits: TrackedEdit[]; revision: number}> => {
  const state = await call(p); const c = (Array.isArray(state.clips) ? state.clips.find((x: any) => x.clipId === id) : state.clips?.[id]);
  return {edits: c?.edits ?? [], revision: c?.revision ?? 0};
};
const job = async (id: string): Promise<Job> => (await call(p)).jobs.find((j: Job) => j.id === id);
const candidates = async (): Promise<Candidate[]> => { const c = (await call(p)).candidates; return Array.isArray(c) ? c : Object.values(c); };
const digest = (edits: TrackedEdit[]) => { const s = replay(source, {version: 1, id: source.id, hash: source.hash, edits}); return createHash('sha256').update(JSON.stringify([s.pixels, s.motion])).digest('hex').slice(0, 16); };
const until = async (id: string, done: (j: Job) => boolean, minutes = 12) => {
  for (const end = Date.now() + minutes * 60000; Date.now() < end;) { const j = await job(id); if (done(j)) return j; await new Promise(r => setTimeout(r, 1000)); }
  throw Error('Hết thời gian chờ ' + id);
};
const ended = (j: Job) => !['waiting', 'running'].includes(j.state);

const frames = [3, 4, 5], cloak: [number, number, number, number] = [12, 19, 34, 36], erased: [number, number] = [20, 24], stroke: [number, number] = [26, 30];
/** Opaque pixels near both hands, plus the pixel the owner erased. */
const protect = Object.fromEntries(frames.map(f => {
  const {handN, handF} = source.motion.frames[f - 1].joints, near: number[] = [];
  for (const [hx, hy] of [handN, handF]) for (let y = hy - 3; y <= hy + 3; y++) for (let x = hx - 3; x <= hx + 3; x++) if (source.pixels[f - 1][y * w + x]) near.push(y * w + x);
  if (f === 4) near.push(erased[1] * w + erased[0]);
  return [f, [...new Set(near)]];
}));
const scope = {frames, regions: Object.fromEntries(frames.map(f => [f, [cloak]])), protect};
const wish = 'Làm nếp áo choàng sau lưng rõ hơn một chút ở khung 3 đến 5, theo hướng gió khi chạy. Mỗi khung một lô, mỗi lô khoảng 10 đến 30 pixel, chỉ dùng màu có sẵn trong bảng màu.';
const handover = async (mode: string, receive: string, steps: object[], instruction = wish) =>
  (await call(p + '/jobs', {requestId: `acc-${Date.now()}`, clipId, expectedRevision: (await clip()).revision, scope, structure: 'sync', mode, receive, instruction, steps})).job as Job;
const step = (agent: string, extra: object = {}) => ({agent, model: models[agent], fallback: [], via: 'direct', ...extra});
const save = async (edit: TrackedEdit) => { const c = await clip(); return (await call(p + '/clips/save', {clipId, expectedRevision: c.revision, edits: [...c.edits, edit]})).clip; };
const px = (edits: TrackedEdit[], f: number, [x, y]: [number, number]) => replay(source, {version: 1, id: source.id, hash: source.hash, edits}).pixels[f - 1][y * w + x];

const [cmd, arg] = process.argv.slice(2), first = process.env.FIRST ?? 'codex', second = process.env.SECOND ?? 'antigravity';
if (!(await call('/projects')).projects.some((x: {id: string}) => x.id === project)) await call('/projects', {id: project, name: 'Ranger thử nghiệm thu'});
if (cmd === 'start') {
  void attach();
  if (!(await clip()).edits.length) await save({op: 'paint', frame: 4, color: 0, points: [erased]});
  const j = await handover('parallel', 'live', [step('codex'), step('antigravity'), {agent: 'claude', fallback: [], via: 'code'}]);
  const {code} = await call(`${p}/steps/${j.steps[2].id}/code`, {});
  writeFileSync(stateFile, JSON.stringify({jobId: j.id}));
  // The owner keeps drawing while the agents work.
  const saved = await save({op: 'paint', frame: 3, color: source.palette[0], points: [stroke]});
  console.log(`JOB ${j.id}\nCODE ${code}\nOwner vẽ thêm khi agent đang chạy, revision ${saved.revision}`);
  const seen: Record<string, number[]> = {}, start = Date.now();
  await until(j.id, now => {
    void candidates().then(all => { for (const s of now.steps) { const n = all.find(c => c.id === s.candidateId)?.batches.length ?? 0; if (n > (seen[s.agent] ??= []).length) seen[s.agent].push(Date.now() - start); } });
    return now.steps.every(s => ['done', 'failed', 'cancelled'].includes(s.state) || s.via === 'code');
  });
  const now = await job(j.id), all = await candidates();
  for (const s of now.steps.filter(x => x.via === 'direct')) {
    const c = all.find(x => x.id === s.candidateId)!;
    log(`Song song · ${s.agent} gửi từ Studio`, s.state === 'done' && c.batches.length > 0, `${c.batches.length} lô, thấy từ cầu nối lúc ${seen[s.agent]?.join(', ')} ms, trạng thái ${s.state} ${s.attempts.at(-1)?.error ?? ''}`);
  }
  log('Bản chính không đổi khi agent gửi nháp', (await clip()).revision === saved.revision, `revision vẫn ${saved.revision}`);
} else if (cmd === 'merge') {
  const {jobId} = JSON.parse(readFileSync(stateFile, 'utf8')), j = await job(jobId), id = (a: string) => j.steps.find(s => s.agent === a)!.candidateId;
  const all = await candidates(), mine = j.steps.map(s => all.find(c => c.id === s.candidateId)!);
  log('Đủ ba phương án từ cùng bản chụp', new Set(mine.map(c => c.id)).size === 3 && mine.every((c, i) => c.snapshotId === j.snapshotId && c.batches.length > 0 && c.batches.every(b => b.by === j.steps[i].agent)) && j.state === 'waiting-owner', j.steps.map(s => `${s.agent} ${s.state}`).join(', ') + `, việc ở ${j.state}`);
  const composition = {base: id('codex'), pieces: [{candidateId: id('antigravity'), frames: [3, 4], regions: [cloak]}, {candidateId: id('claude'), frames: [5], regions: [cloak]}]};
  const before = await clip(), {plan, planKey} = await call(p + '/merge/preview', {composition}) as {plan: MergePlan; planKey: string};
  const count = (v: string) => plan.pixels.filter(x => x.verdict === v).length;
  await call(p + '/merge/accept', {composition, revision: before.revision, planKey: 'sai', decision: {take: 'clean'}}).then(() => log('Từ chối khi bản xem đã cũ', false, 'được nhận'), e => log('Từ chối khi bản xem đã cũ', /409/.test(String(e)), String(e).slice(0, 60)));
  await call(p + '/merge/accept', {composition, revision: before.revision, planKey, decision: {take: 'clean'}});
  const after = await clip(), a = replay(source, {version: 1, id: source.id, hash: source.hash, edits: before.edits}), b = replay(source, {version: 1, id: source.id, hash: source.hash, edits: after.edits});
  let outside = 0, locked = 0, changed = 0;
  b.pixels.forEach((f, i) => f.forEach((v, k) => {
    if (v === a.pixels[i][k]) return; changed++;
    const x = k % w, y = Math.floor(k / w);
    if (!frames.includes(i + 1) || x < cloak[0] || x > cloak[2] || y < cloak[1] || y > cloak[3]) outside++;
    if (protect[i + 1]?.includes(k)) locked++;
  }));
  // Only this transaction, and only the right author on the right frame.
  const added = after.edits.slice(before.edits.length), authors = [3, 4, 5].map(f => [...new Set(added.filter(e => e.frame === f).map(e => e.by))].join('+'));
  const snap = (await call(p)).snapshots.find((x: {id: string}) => x.id === j.snapshotId);
  const want = Object.fromEntries(j.steps.map((s, i) => [s.agent, proposalOf(source, snap, mine[i]).pixels]));
  const exact = added.every(e => e.op === 'paint' && e.points.every(([x, y]) => want[e.by!][e.frame - 1][y * w + x] === e.color));
  log('Ghép A + B khung 3–4 + C khung 5', exact && changed > 0 && authors.join() === 'antigravity,antigravity,claude' && added.every(e => e.op === 'paint' && e.tx === added[0].tx), `${changed} px đổi, khung 3 ${authors[0]}, khung 4 ${authors[1]}, khung 5 ${authors[2]}, sạch ${count('clean')}, xung đột ${count('conflict')}, khóa ${count('protected')}`);
  log('Không đổi ngoài quyền', outside === 0 && locked === 0, `ngoài vùng ${outside}, pixel khóa ${locked}`);
  log('Nét vẽ và pixel đã tẩy còn nguyên', px(after.edits, 3, stroke) === source.palette[0] && px(after.edits, 4, erased) === 0, `khung 3 ${stroke}, khung 4 ${erased}`);
  log('Khớp, nhịp, pivot giữ nguyên', JSON.stringify(a.motion) === JSON.stringify(b.motion), 'motion giống hệt');
  writeFileSync(resolve(root, 'Ranger-Run.draft.json'), JSON.stringify({version: 1, id: source.id, hash: source.hash, edits: after.edits}, null, 1));
  await call(p + '/clips/undo', {clipId, expectedRevision: after.revision});
  const back = await clip();
  log('Một lần hoàn tác', JSON.stringify(back.edits) === JSON.stringify(before.edits) && digest(back.edits) === digest(before.edits), `trạng thái ${digest(before.edits)} → ${digest(after.edits)} → ${digest(back.edits)}`);
} else if (cmd === 'verify') {
  // Re-checks the stored merge pixel by pixel. Calls no agent.
  const state = await call(p), {jobId} = JSON.parse(readFileSync(stateFile, 'utf8')), j = state.jobs.find((x: Job) => x.id === jobId) as Job;
  const t = state.clips[clipId].transactions.find((x: {jobId: string}) => x.jobId === jobId), snap = state.snapshots.find((x: {id: string}) => x.id === j.snapshotId);
  const parts = j.steps.map(s => state.candidates.find((c: Candidate) => c.id === s.candidateId) as Candidate), [a, b, c] = parts.map(x => x.id);
  const {pixels, touched} = compose(source, snap, parts, {base: a, pieces: [{candidateId: b, frames: [3, 4], regions: [cloak]}, {candidateId: c, frames: [5], regions: [cloak]}]});
  const at = (edits: TrackedEdit[]) => replay(source, {version: 1, id: source.id, hash: source.hash, edits}).pixels, before = at(t.before), after = at(t.after);
  let wrong = 0, moved = 0;
  after.forEach((f, i) => f.forEach((v, k) => { const proposed = touched.get(i + 1)?.pixels.has(k); if (v !== before[i][k]) moved++; if (v !== (proposed ? pixels[i][k] : before[i][k])) wrong++; }));
  log('Đối chiếu lại bản ghép đã lưu', wrong === 0 && moved > 0, `${parts.map(x => x.batches[0].by).join(', ')}: ${moved} px đổi, ${wrong} px lệch so với phương án đã chọn`);
} else if (cmd === 'solo' || cmd === 'auto' || cmd === 'roles') {
  void attach();
  const steps = cmd === 'roles' ? [step(first, {role: 'phác nếp lớn'}), step(second, {role: 'chỉnh lại chi tiết sau bước trước'})] : [step(arg ?? 'codex')];
  const before = await clip(), j = await handover(cmd === 'roles' ? 'roles' : 'single', cmd === 'auto' ? 'auto' : 'live', steps), end = await until(j.id, ended);
  const c = (await candidates()).find(x => x.id === j.steps[0].candidateId)!, now = await clip();
  if (cmd === 'auto') log(`Auto Merge · ${arg ?? 'codex'}`, now.edits.length > before.edits.length && now.edits.slice(before.edits.length).every(e => e.by === (arg ?? 'codex') && e.tx) && end.state === 'done' && (await call(p)).clips[clipId].transactions.at(-1).jobId === j.id && px(now.edits, 3, stroke) === source.palette[0] && px(now.edits, 4, erased) === 0, `revision ${before.revision} → ${now.revision}, việc ở ${end.state}, nét Owner còn nguyên`);
  else log(cmd === 'roles' ? `Phân vai ${first} rồi ${second}` : `Một agent · ${arg ?? 'codex'}`, end.steps.every(s => s.state === 'done') && c.batches.map(b => b.by).filter((a, i, all) => a !== all[i - 1]).join() === end.steps.map(s => s.agent).join() && now.revision === before.revision,
    `${c.batches.map(b => b.by).join(', ')}, việc ở ${end.state}, bản chính không đổi`);
} else if (cmd === 'quota') {
  // Only meaningful while the first agent's real allowance is used up.
  void attach();
  const first = arg ?? 'antigravity', next = first === 'codex' ? 'antigravity' : 'codex', j = await handover('single', 'live', [step(first, {fallback: [next]})]), end = await until(j.id, ended), tries = end.steps[0].attempts;
  const events = readFileSync(resolve(dataDir, project, 'events.ndjson'), 'utf8').split('\n').filter(l => l.includes(j.id) && l.includes('attempt.quota')).length;
  log(`Hết hạn mức thật ở ${first} rồi chuyển dự phòng`, events === 1 && tries.map(a => a.agent).join() === `${first},${next}` && end.steps[0].state === 'done', tries.map(a => `${a.agent} ${a.state}`).join(' → ') + ` · ${tries[0].error?.slice(0, 90)}`);
} else if (cmd === 'clip') {
  // clip <Actor/Clip> [agent] : one small job on another clip, accepted and undone. Frames 2 and 3, a box over the torso.
  void attach();
  const other = sources[arg], agent = process.argv[4] ?? 'claude', [ow, oh] = other.motion.canvas, two = [2, 3];
  const regions = Object.fromEntries(two.map(f => { const {neck, hip} = other.motion.frames[f - 1].joints; return [f, [[Math.min(neck[0], hip[0]) - 10, Math.min(neck[1], hip[1]) - 2, Math.max(neck[0], hip[0]) + 4, Math.max(neck[1], hip[1]) + 1]]]; }));
  const before = await clip(arg), state = (edits: TrackedEdit[]) => replay(other, {version: 1, id: arg, hash: other.hash, edits});
  const j = (await call(p + '/jobs', {requestId: `clip-${Date.now()}`, clipId: arg, expectedRevision: before.revision, scope: {frames: two, regions, protect: {}}, structure: 'sync', mode: 'single', receive: 'review',
    instruction: 'Làm nếp áo ở thân rõ hơn một chút. Mỗi khung một lô, mỗi lô 5 đến 12 pixel trong vùng cho phép, chỉ sửa pixel đang có màu.', steps: [step(agent)]})).job as Job;
  const end = await until(j.id, ended), c = (await candidates()).find(x => x.id === j.steps[0].candidateId)!;
  const {planKey} = await call(p + '/merge/preview', {candidateId: c.id});
  await call(p + '/merge/accept', {candidateId: c.id, revision: before.revision, planKey, decision: {take: 'clean'}});
  const after = await clip(arg), a = state(before.edits), b = state(after.edits); let moved = 0, outside = 0;
  b.pixels.forEach((f, i) => f.forEach((v, k) => { if (v === a.pixels[i][k]) return; moved++; const x = k % ow, y = Math.floor(k / ow), box = regions[i + 1]?.[0]; if (!box || x < box[0] || x > box[2] || y < box[1] || y > box[3]) outside++; }));
  await call(p + '/clips/undo', {clipId: arg, expectedRevision: after.revision});
  const back = await clip(arg);
  writeFileSync(resolve(root, arg.replace('/', '-') + '.draft.json'), JSON.stringify({version: 1, id: arg, hash: other.hash, edits: after.edits}));
  log(`${arg} · ${agent}`, moved > 0 && outside === 0 && JSON.stringify(a.motion) === JSON.stringify(b.motion) && JSON.stringify(back.edits) === JSON.stringify(before.edits),
    `${ow}x${oh}, pivot ${other.motion.pivot}, ${end.steps[0].attempts[0].rejectedBatches ?? 0} lô bị từ chối, ${moved} px đổi, ngoài vùng ${outside}, hoàn tác đúng`);
} else if (cmd === 'free') {
  void attach();
  const j = (await call(p + '/jobs', {requestId: `free-${Date.now()}`, clipId, expectedRevision: (await clip()).revision, scope: {frames: [1, 2, 3, 4, 5, 6, 7, 8], regions: {}, protect: {}}, structure: 'free', mode: 'single', receive: 'review',
    instruction: 'Tạo bản Run 10 khung từ 8 khung đang có bằng cách lặp lại hai khung hợp lý, tổng thời lượng giữ 640 ms. Ghi phase cho từng khung: contact, down, pass, up. Ở khung mới thứ 3 sửa 5 pixel áo choàng.', steps: [step(arg ?? 'claude')]})).job as Job;
  await until(j.id, ended);
  const c = (await candidates()).find(x => x.id === j.steps[0].candidateId)!, rev = (await clip()).revision;
  const whole = await call(p + '/merge/preview', {candidateId: c.id}), from = c.frames?.[2]?.from ?? 0;
  const part = await call(p + '/merge/preview', {candidateId: c.id, pairs: [[from, 3]], regions: [cloak]});
  const n = part.plan.pixels.filter((x: {verdict: string}) => x.verdict === 'clean').length;
  log(`Lệch cấu trúc Run 8 → ${c.frames?.length} khung · ${arg ?? 'claude'}`, whole.kind === 'free' && (c.frames?.length ?? 0) === 10 && n > 0 && (await clip()).revision === rev,
    `pha ${c.frames?.map(f => f.phase).join(' ')}, tổng ${c.frames?.reduce((t, f) => t + f.ms, 0)} ms, ghép tay khung ${from} với khung mới 3 được ${n} px, bản chính không đổi`);
} else if (cmd === 'codes') {
  // Two agents outside the Studio each get a request code and come back through scripts/studio-bridge.ts.
  void attach();
  const outside = (process.env.OUTSIDE ?? 'codex,antigravity').split(','), j = await handover('parallel', 'review', outside.map(agent => ({agent, fallback: [], via: 'code'})));
  for (const s of j.steps) writeFileSync(resolve(root, `code-${s.agent}.txt`), (await call(`${p}/steps/${s.id}/code`, {})).code);
  console.log('Đã phát hai mã');
  const end = await until(j.id, x => x.steps.every(s => s.state === 'done'), 14).catch(() => job(j.id)), all = await candidates();
  for (const s of end.steps) { const c = all.find(x => x.id === s.candidateId)!; log(`Từ ứng dụng · ${s.agent} bằng mã yêu cầu`, s.state === 'done' && c.batches.length > 0, `${c.batches.length} lô, bước ${s.state}`); }
} else if (cmd === 'crash') {
  const j = await handover('single', 'live', [step(first, {fallback: [second]})]);
  await until(j.id, x => x.state === 'running'); await new Promise(r => setTimeout(r, 4000));
  process.kill(info.pid); await new Promise(r => setTimeout(r, 1500));
  const next = await ensureBridge(dataDir, {sourcesFile: 'out/review/t14/sources.json', idleGraceMs: 4000}); Object.assign(info, next); void attach();
  const end = await until(j.id, ended);
  log('Cầu nối bị giết giữa lượt rồi mở lại', end.steps[0].state === 'done' && (end.steps[0].attempts[0].reasonCode === 'process_lost' || end.steps[0].attempts[0].error === 'Mất tiến trình') && end.steps[0].attempts.map(a => a.agent).join() === `${first},${second}`, end.steps[0].attempts.map(a => `${a.agent} ${a.state}`).join(' → ') + `, pid ${next.pid}`);
} else if (cmd === 'close') {
  void attach(); await new Promise(r => setTimeout(r, 1000));
  const j = await handover('roles', 'review', [step(first, {role: 'một'}), step(second, {role: 'hai'}), step(first, {role: 'ba'})], 'Mỗi bước chỉ gửi đúng một lô, đổi 3 đến 6 pixel trong vùng áo choàng ở khung 4. ' + wish.slice(0, 0));
  const at = await until(j.id, x => x.steps[1].state === 'running'); window.abort();
  log('Đóng cửa sổ khi bước hai đang chạy, bước ba còn chờ', at.steps[0].state === 'done' && at.steps[2].state === 'waiting', at.steps.map(s => s.state).join(', '));
  console.log('Cửa sổ cuối vừa đóng khi bước hai đang chạy. pid', info.pid);
  const file = resolve(dataDir, project, 'jobs', j.id + '.json'), alive = () => { try { process.kill(info.pid, 0); return true; } catch { return false; } };
  const t = Date.now(); while (alive() && Date.now() - t < 12 * 60000) await new Promise(r => setTimeout(r, 1000));
  const end = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Job : undefined;
  log('Đóng Studio giữa chuỗi ba bước', !alive() && !!end?.steps.every(s => s.state === 'done' && s.attempts.length === 1), `${end?.steps.map(s => `${s.agent} ${s.state}×${s.attempts.length}`).join(', ')}, cầu nối tự tắt sau ${Math.round((Date.now() - t) / 1000)} s`);
} else console.log(await call(p));
window.abort(); process.exit(0);
