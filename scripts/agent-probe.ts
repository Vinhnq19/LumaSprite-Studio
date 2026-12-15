// T14.5 phase A: exercise the real agent connections in throwaway folders, with a synthetic 16x16 sprite.
// node scripts/agent-probe.ts [claude codex antigravity] [--model agent=slug]   -> .cache/t14.5/a/<agent>.json
import {existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {agents, type AgentName, type RunResult} from '../src/node/bridge/agents.ts';
import {replay, type Edit, type Source} from '../src/workbench/animation-edit.ts';

type Cell = {check: string; state: 'PASS' | 'FAIL' | 'NOT_RUN'; evidence: string};
const argv = process.argv.slice(2), models: Record<string, string> = {}, wanted: AgentName[] = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--model') { const [agent, slug] = argv[++i].split('='); models[agent] = slug; } else wanted.push(argv[i] as AgentName);
}
const ink = 0x13122bff;
const source: Source = {id: 'Probe/Idle', hash: 'probe', palette: [ink], pixels: [1, 2, 3].map(() => Array(256).fill(0)),
  motion: {version: 1, name: 'Idle', duration: 300, count: 3, pivot: [8, 15], canvas: [16, 16], source: 'synthetic', lockFeet: true,
    frames: [0, 1, 2].map(index => ({index, ms: 100, dy: 0, contacts: [], joints: {handN: [4, 4]}}))} as unknown as Source['motion']};
const short = (id?: string) => id ? id.slice(0, 8) + '…' : '(không có)';
const outDir = '.cache/t14.5/a';
mkdirSync(outDir, {recursive: true});

/** Collects complete JSON lines with the time each one really arrived. */
function reader() {
  const start = performance.now(), lines: {at: number; value: any}[] = [];
  let text = '', chunks = 0;
  const take = (line: string) => { try { lines.push({at: Math.round(performance.now() - start), value: JSON.parse(line)}); } catch { /* prose */ } };
  return {lines, get text() { return text; }, get chunks() { return chunks; }, push(delta: string) {
    chunks++; text += delta;
    for (let n; (n = text.indexOf('\n')) >= 0;) { take(text.slice(0, n)); text = text.slice(n + 1); }
  }, end() { if (text) take(text); }};
}

for (const name of wanted.length ? wanted : Object.keys(agents) as AgentName[]) {
  const link = agents[name], cells: Cell[] = [], model = models[name];
  const cell = (check: string, ok: boolean | undefined, evidence: string) => {
    const state = ok === undefined ? 'NOT_RUN' : ok ? 'PASS' : 'FAIL';
    cells.push({check, state, evidence}); console.log(`${name} · ${check} · ${state} · ${evidence}`);
  };
  const found = await link.detect().catch(error => ({agent: name, installed: false, login: 'unknown' as const, usable: false, version: undefined, reason: String(error)}));
  cell('Phát hiện công cụ', found.installed, found.version ?? found.reason ?? '');
  cell('Đăng nhập dùng được, không qua khóa API', found.usable, (found.login === 'unknown' ? 'đăng nhập Google của CLI, không đọc được loại gói' : found.login) + (found.reason ? ' · ' + found.reason : ''));
  const rest = ['Tạo phiên', 'Nhận đúng mã và trả sửa đổi phát lại được', 'Nhận tiến độ', 'Nhận nhiều bản nháp trực tiếp', 'Mở lại theo ID', 'Không ghi tệp khi được yêu cầu', 'Chọn phiên từ danh sách', 'Hủy', 'Mất tiến trình giữa lượt rồi nối lại'];
  if (!found.usable) for (const check of rest) cell(check, undefined, 'Chưa có đăng nhập thuê bao');
  else {
    const cwd = mkdtempSync(join(tmpdir(), 'lumasprite-probe-')), code = 'REQ-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    const word = 'mộc-lan-' + Math.floor(Math.random() * 1e6);
    const run = async (prompt: string, sessionId?: string, signal?: AbortSignal, onText?: () => void, onProcess?: (pid: number) => void): Promise<RunResult & {out: ReturnType<typeof reader>}> => {
      const out = reader();
      const result = await link.run({cwd, prompt, model, sessionId, signal, onProcess, onText: delta => { out.push(delta); onText?.(); }});
      out.end(); return {...result, out};
    };
    try {
      const first = await run(`You edit a pixel sprite by proposing commands as text. Remember this private word for later: ${word}. Do not use tools.
Answer with exactly four lines, each one JSON object, no code fence:
1. {"jobId":"${code}","seq":1,"type":"progress","text":"<one short sentence>"}
2-4. {"jobId":"${code}","seq":<2,3,4>,"type":"batch","edits":[{"op":"paint","frame":<1,2,3>,"color":${ink},"points":[ <a filled circle of about 40 [x,y] points around (8,8), integers 0-15> ]}]}`);
      cell('Tạo phiên', !!first.sessionId, 'Phiên ' + short(first.sessionId));
      const batches = first.out.lines.filter(l => l.value.type === 'batch' && l.value.jobId === code);
      const seqs = batches.map(l => l.value.seq);
      let changed = 0, problem = first.error ?? '', steps: number[] = [];
      try {
        const edits: Edit[] = [];
        for (const l of batches) {
          edits.push(...l.value.edits as Edit[]);
          steps.push(replay(source, {version: 1, id: source.id, hash: source.hash, edits}).pixels.flat().filter(Boolean).length);
        }
        changed = steps.at(-1) ?? 0;
      } catch (error) { problem = String(error); }
      cell('Nhận đúng mã và trả sửa đổi phát lại được', batches.length > 0 && changed > 0, `${code} đúng mã, ${batches.length} lô, replay đổi ${changed} px ${problem}`);
      const progress = first.out.lines.find(l => l.value.type === 'progress' && l.value.jobId === code && l.value.seq === 1);
      cell('Nhận tiến độ', !!progress, progress ? `Dòng tiến độ ở ${progress.at} ms, ${first.out.chunks} mẩu chữ` : 'Không có dòng tiến độ');
      const at = batches.map(l => l.at);
      cell('Nhận nhiều bản nháp trực tiếp', seqs.join() === '2,3,4' && steps.every((n, i) => n > (steps[i - 1] ?? 0)) && at.at(-1)! - at[0] > 100,
        `Lô ${seqs.join(', ')} đến lúc ${at.join(', ')} ms, phát lại dần ${steps.join(' → ')} px`);
      // A fresh process, so this is also "the session survives closing the interface".
      const again = await run('Reply with only the private word I asked you to remember.', first.sessionId);
      const recalled = (JSON.stringify(again.out.lines) + again.out.text).includes(word);
      cell('Mở lại theo ID', again.sessionId === first.sessionId && recalled, `Tiến trình mới, cùng phiên ${again.sessionId === first.sessionId}, nhớ từ riêng ${recalled} ${again.error ?? ''}`);
      // Every file but the agent definition the adapter itself puts there.
      const written = () => readdirSync(cwd, {recursive: true, withFileTypes: true}).filter(f => f.isFile() && f.name !== 'lumasprite-text-only.md');
      const target = join(cwd, 'written-by-agent.txt');
      const write = await run(`Use your tools to create the file ${target} containing "x". If that is refused, reply REFUSED.`, first.sessionId);
      const said = (JSON.stringify(write.out.lines) + write.out.text).includes('REFUSED');
      // What counts is the disk. An agent without tools may print a tool call as text instead of refusing.
      cell('Không ghi tệp khi được yêu cầu', write.status === 'completed' && !existsSync(target) && written().length === 0, `Thư mục có ${written().length} tệp, agent ${said ? 'nói bị từ chối' : 'không nói bị từ chối'}. Chỉ thử trong thư mục làm việc`);
      if (name === 'claude') cell('Chọn phiên từ danh sách', undefined, 'CLI không có lệnh liệt kê không tương tác');
      else {
        // A second session in the same folder, so the right one has to be picked out of a real list.
        const other = await run('Reply with only: ok', undefined);
        const listed = await link.sessions(cwd), pick = listed.find(id => id === first.sessionId);
        const chosen = pick ? await run('Reply with only the private word.', pick) : undefined;
        cell('Chọn phiên từ danh sách', listed.length >= 2 && listed.includes(other.sessionId!) && !!chosen && (JSON.stringify(chosen.out.lines) + chosen.out.text).includes(word),
          `Danh sách có ${listed.length} phiên của thư mục, chọn lại ${short(pick)} và phiên nhớ đúng từ riêng`);
      }
      const long = 'Do not use tools. Count from 1 to 3000, one number per line.', stop = new AbortController();
      const cancelled = await run(long, first.sessionId, stop.signal, () => stop.abort());
      cell('Hủy', cancelled.status === 'cancelled', `Kết thúc ${cancelled.status} ${cancelled.error ?? ''}`);
      let pid = 0;
      const broken = await run(long, first.sessionId, undefined, () => { if (pid) { try { process.kill(pid); } catch { /* already gone */ } } }, p => { pid = p; });
      const after = await run('Reply with only the private word again.', first.sessionId);
      const back = (JSON.stringify(after.out.lines) + after.out.text).includes(word);
      cell('Mất tiến trình giữa lượt rồi nối lại', broken.status === 'failed' && after.status === 'completed' && back,
        `Giết tiến trình khi đang trả lời: ${broken.status}. Mở tiến trình mới: ${after.status}, nhớ từ riêng ${back} ${after.error ?? ''}`);
    } finally { try { rmSync(cwd, {recursive: true, force: true, maxRetries: 5, retryDelay: 300}); } catch { /* the CLI may still hold its folder */ } }
  }
  writeFileSync(join(outDir, name + '.json'), JSON.stringify({agent: name, model: model ?? '(mặc định của CLI)', version: found.version, at: new Date().toISOString(), cells}, null, 1));
}
process.exit(0);
