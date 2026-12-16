// Real connections to the three agent CLIs. Each one uses the CLI's own login; nothing here reads a credential file.
// Agents get a throwaway folder and no tools at all: they answer in text, and only the bridge changes a draft. The CLIs would
// otherwise bring the owner's own tool servers, shell and file access (seen on 2026-12-15), and Antigravity used them unasked.
import {execFile, spawn, type ChildProcessWithoutNullStreams} from 'node:child_process';
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {delimiter, join, resolve} from 'node:path';
import {createInterface} from 'node:readline';

export type AgentName = 'claude' | 'codex' | 'antigravity';
export type Login = 'subscription' | 'api-key' | 'none' | 'unknown';
export interface Detection {agent: AgentName; installed: boolean; version?: string; login: Login; usable: boolean; reason?: string; models?: string[]}
export interface RunOptions {
  cwd: string; prompt: string; model?: string; sessionId?: string; signal?: AbortSignal;
  onSession?(id: string): void; onText?(delta: string): void; onProcess?(pid: number): void;
  /** Any sign of life from the CLI, including private thinking, whose text is never passed on. */
  onActivity?(): void;
}
export interface RunResult {status: 'completed' | 'cancelled' | 'failed' | 'quota'; sessionId?: string; error?: string}
export interface AgentLink {
  name: AgentName;
  detect(): Promise<Detection>;
  run(options: RunOptions): Promise<RunResult>;
  sessions(cwd: string): Promise<string[]>;
}

const onPath = (...names: string[]) => (process.env.PATH ?? '').split(delimiter)
  .flatMap(dir => names.map(name => join(dir, name))).find(existsSync);
const firstExisting = (...paths: (string | undefined)[]) => paths.find((p): p is string => !!p && existsSync(p));

export const binaries: Record<AgentName, () => string | undefined> = {
  claude: () => firstExisting(process.env.LUMASPRITE_CLAUDE_BIN,
    join(process.env.APPDATA ?? '', 'npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe'),
    join(homedir(), '.local/bin/claude.exe'), onPath('claude.exe', 'claude')),
  codex: () => firstExisting(process.env.LUMASPRITE_CODEX_BIN, onPath('codex.exe', 'codex'),
    join(homedir(), '.codex/plugins/.plugin-appserver/codex.exe')),
  antigravity: () => firstExisting(process.env.LUMASPRITE_AGY_BIN, join(homedir(), '.gemini/bin/agy.exe'), onPath('agy.exe', 'agy')),
};

/** What a CLI needs to start, find its own login and reach the network. Proxy addresses are passed as they are. */
const childVars = new Set(`PATH PATHEXT SYSTEMROOT WINDIR SYSTEMDRIVE COMSPEC OS HOME HOMEDRIVE HOMEPATH USERPROFILE USERNAME USERDOMAIN COMPUTERNAME
  USER LOGNAME SHELL APPDATA LOCALAPPDATA PROGRAMDATA ALLUSERSPROFILE PUBLIC PROGRAMFILES PROGRAMFILES(X86) PROGRAMW6432 COMMONPROGRAMFILES
  COMMONPROGRAMFILES(X86) COMMONPROGRAMW6432 TEMP TMP TMPDIR NUMBER_OF_PROCESSORS PROCESSOR_ARCHITECTURE PROCESSOR_IDENTIFIER PROCESSOR_LEVEL PROCESSOR_REVISION
  LANG LANGUAGE LC_ALL LC_COLLATE LC_CTYPE LC_MESSAGES LC_MONETARY LC_NUMERIC LC_TIME TZ TERM XDG_CONFIG_HOME XDG_DATA_HOME XDG_CACHE_HOME XDG_STATE_HOME XDG_RUNTIME_DIR DBUS_SESSION_BUS_ADDRESS
  HTTP_PROXY HTTPS_PROXY ALL_PROXY NO_PROXY NODE_EXTRA_CA_CERTS NODE_USE_SYSTEM_CA SSL_CERT_FILE SSL_CERT_DIR CODEX_HOME`.split(/\s+/));

/**
 * The owner forbids paid API routes. Provider keys and base URLs in the environment silently redirect a CLI
 * (on this machine user settings send `claude` to another vendor), and other programs keep secrets there under any name.
 * So children get only the variables listed above.
 */
export function childEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => childVars.has(key.toUpperCase())));
}
const quota = (text: string) => /usage limit|rate.?limit|quota|resource.?exhausted|\b429\b/i.test(text);
const failure = (error: string): RunResult => ({status: quota(error) ? 'quota' : 'failed', error: error.slice(0, 500)});
/** Runs a short command without holding up the bridge, which has one thread for every window. */
const capture = (bin: string, args: string[], cwd?: string, signal?: AbortSignal) => new Promise<{ok: boolean; stdout: string}>(done => {
  execFile(bin, args, {cwd, signal, encoding: 'utf8', env: childEnv(), windowsHide: true, timeout: detectMs, maxBuffer: 1 << 24}, (error, stdout) => done({ok: !error, stdout})).stdin?.end();
});
const detectMs = 30000;
const versionOf = async (bin: string) => /\d+\.\d+\.\d+\S*/.exec((await capture(bin, ['--version'])).stdout)?.[0];
const usedTool = (name: string): RunResult => ({status: 'failed', error: `Agent gọi công cụ "${name.slice(0, 120)}" dù đã bị tắt. Đã dừng lượt này`});
function missing(agent: AgentName): Detection {
  return {agent, installed: false, login: 'unknown', usable: false, reason: 'Không tìm thấy CLI'};
}

/**
 * Agents may send each protocol line as its own message, with no newline between them. Ending a message after a closed
 * object ends the line too; a message cut inside an object is left alone.
 */
function lines(onText?: (delta: string) => void) {
  let last = '';
  return {text(delta: string) { last = delta.trimEnd().at(-1) ?? last; onText?.(delta); }, end() { if (last === '}') onText?.('\n'); last = ''; }};
}

type Message = {id?: number | string; method?: string; params?: any; result?: any; error?: {message?: string}};
const stopGraceMs = 5000;
/** Newline-delimited JSON-RPC over stdio, shared by Codex App Server and Antigravity ACP. */
class Rpc {
  private next = 0;
  private waiting = new Map<number, {ok(value: any): void; fail(error: Error): void}>();
  private exited?: Error;
  private child: ChildProcessWithoutNullStreams;
  get pid() { return this.child.pid ?? 0; }
  onMessage: () => void = () => {};
  onNotice: (message: Message) => void = () => {};
  /** Answers requests made by the agent. The default refuses them all. */
  onRequest: (message: Message) => unknown = () => undefined;
  onExit: (error: Error) => void = () => {};

  constructor(bin: string, args: string[], cwd: string) {
    this.child = spawn(bin, args, {cwd, env: childEnv(), windowsHide: true});
    let stderr = '';
    this.child.stderr.on('data', data => { stderr = (stderr + data).slice(-2000); });
    this.child.stdin.on('error', () => {});
    this.child.on('error', error => this.end(error));
    this.child.on('close', code => this.end(Error(`Tiến trình agent dừng (${code}). ${stderr.trim().slice(-300)}`)));
    createInterface({input: this.child.stdout}).on('line', line => {
      let message: Message;
      try { message = JSON.parse(line); } catch { return; }
      this.onMessage();
      if (message.method && message.id !== undefined) {
        const result = this.onRequest(message);
        this.send(result === undefined ? {id: message.id, error: {code: -32601, message: 'Not allowed'}} : {id: message.id, result});
      } else if (message.id !== undefined) {
        const w = this.waiting.get(Number(message.id));
        this.waiting.delete(Number(message.id));
        if (message.error) w?.fail(Error(message.error.message ?? 'RPC error')); else w?.ok(message.result);
      } else this.onNotice(message);
    });
  }
  private send(body: object) { this.child.stdin.write(JSON.stringify({jsonrpc: '2.0', ...body}) + '\n'); }
  call(method: string, params: object): Promise<any> {
    if (this.exited) return Promise.reject(this.exited);
    return new Promise((ok, fail) => { const id = ++this.next; this.waiting.set(id, {ok, fail}); this.send({id, method, params}); });
  }
  notify(method: string, params: object = {}) { this.send({method, params}); }
  private end(error: Error) {
    if (this.exited) return;
    this.exited = error;
    for (const w of this.waiting.values()) w.fail(error);
    this.waiting.clear(); this.onExit(error);
  }
  close() { this.child.kill(); }
  /** For a CLI that will not stop by itself. Whoever still waits for it is told at once. */
  private force() { this.child.kill('SIGKILL'); this.end(Error('Đã dừng agent')); }
  /** Aborting asks the agent to stop when a turn is running, and ends the process if that brings no answer. */
  stopOn(signal: AbortSignal | undefined, ask: () => boolean) {
    const stop = () => { if (!ask()) this.force(); else setTimeout(() => { if (!this.exited) this.force(); }, stopGraceMs).unref(); };
    if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, {once: true});
  }
}

const codexOff = ['apps', 'plugins', 'remote_plugin', 'shell_tool', 'unified_exec', 'browser_use', 'browser_use_external', 'computer_use', 'in_app_browser',
  'image_generation', 'multi_agent', 'view_image', 'hooks', 'tool_suggest', 'skill_search', 'sleep_tool'].map(name => `features.${name}=false`);
/** Switches for one process; the owner's config file is not touched. Servers can only be switched off by name, and a plugin's server not at all, so plugins go first. */
async function codexWithoutTools(cwd: string, signal?: AbortSignal): Promise<string[]> {
  const {ok, stdout} = await capture(binaries.codex()!, ['mcp', 'list', '--json', '-c', 'features.apps=false', '-c', 'features.plugins=false'], cwd, signal);
  if (!ok) throw Error('Không đọc được danh sách công cụ của Codex nên không chạy');
  const names = (JSON.parse(stdout) as {name: string}[]).map(server => server.name);
  return [...names.map(name => `mcp_servers.${name}.enabled=false`), ...codexOff, 'web_search="disabled"'].flatMap(value => ['-c', value]);
}
const codexTools = new Set(['commandExecution', 'fileChange', 'mcpToolCall', 'dynamicToolCall', 'collabAgentToolCall', 'webSearch', 'imageView', 'imageGeneration']);
/** Codex keeps its own listing of tool-server resources. With every server off it returns empty lists and touches nothing. */
const codexLookups = new Set(['list_mcp_resources', 'list_mcp_resource_templates']);

async function codexRpc(cwd: string, started?: (rpc: Rpc) => void, args: string[] = []) {
  const rpc = new Rpc(binaries.codex()!, ['app-server', ...args], cwd);
  started?.(rpc);
  await rpc.call('initialize', {clientInfo: {name: 'lumasprite-studio', title: 'LumaSprite Studio', version: '1'}});
  rpc.notify('initialized');
  return rpc;
}
export const codex: AgentLink = {
  name: 'codex',
  async detect() {
    const bin = binaries.codex();
    if (!bin) return missing('codex');
    let rpc: Rpc | undefined;
    const late = setTimeout(() => rpc?.close(), detectMs), version = versionOf(bin);
    try {
      await codexRpc(process.cwd(), r => { rpc = r; });
      if (!rpc) throw Error('Không mở được Codex');
      const {account} = await rpc.call('account/read', {});
      const models: string[] = account ? (await rpc.call('model/list', {})).data.map((m: {id: string}) => m.id) : [];
      const login: Login = !account ? 'none' : account.type === 'chatgpt' ? 'subscription' : 'api-key';
      return {agent: 'codex', installed: true, version: await version, login, usable: login === 'subscription', models,
        ...(login === 'subscription' ? {} : {reason: 'Cần đăng nhập ChatGPT trong Codex'})};
    } finally { clearTimeout(late); rpc?.close(); }
  },
  async run({cwd, prompt, model, sessionId, signal, onSession, onText, onProcess, onActivity}) {
    let rpc: Rpc | undefined, ask = () => false;
    try {
      const off = await codexWithoutTools(cwd, signal);
      await codexRpc(cwd, r => { rpc = r; r.onMessage = () => onActivity?.(); r.stopOn(signal, () => ask()); onProcess?.(r.pid); }, off);
      if (!rpc) throw Error('Không mở được Codex');
      const settings = {cwd, sandbox: 'read-only', approvalPolicy: 'never', ...(model ? {model} : {})};
      const {thread} = sessionId ? await rpc.call('thread/resume', {threadId: sessionId, ...settings}) : await rpc.call('thread/start', settings);
      if (sessionId && thread.id !== sessionId) throw Error('Codex mở sai phiên');
      for (let cursor: string | undefined, pages = 1, more = true; more; pages++) {
        if (pages > 10) throw Error('Danh sách công cụ của Codex quá dài để kiểm hết nên không chạy');
        const page: {data: {name: string; tools?: object}[]; nextCursor?: string} = await rpc.call('mcpServerStatus/list', {limit: 100, ...(cursor ? {cursor} : {})});
        const armed = page.data.filter(server => Object.keys(server.tools ?? {}).length);
        if (armed.length) throw Error('Chưa tắt được công cụ của Codex: ' + armed.map(server => server.name).join(', '));
        cursor = page.nextCursor; more = !!cursor;
      }
      onSession?.(thread.id);
      const link = rpc, out = lines(onText);
      return await new Promise<RunResult>((done, fail) => {
        let turnId = '', ended = false;
        ask = () => { if (turnId) link.call('turn/interrupt', {threadId: thread.id, turnId}).catch(() => {}); return !!turnId; };
        link.onExit = fail;
        link.onNotice = ({method, params}) => {
          if (ended || params?.threadId !== thread.id) return;
          if (method === 'turn/started') turnId = params.turn.id;
          else if (method === 'item/started' && codexTools.has(params.item.type) && !(params.item.server === 'codex' && codexLookups.has(params.item.tool))) {
            ended = true; // whatever it says after touching a tool does not count
            done({...usedTool(String(params.item.tool ?? params.item.command ?? params.item.type)), sessionId: thread.id}); // `finally` ends the process
          }
          else if (method === 'item/agentMessage/delta') out.text(params.delta);
          else if (method === 'item/completed' && params.item.type === 'agentMessage') out.end();
          else if (method === 'turn/completed') {
            const {status, error} = params.turn;
            done({...(status === 'completed' ? {status: 'completed' as const} : status === 'interrupted' ? {status: 'cancelled' as const}
              : failure(error?.message ?? 'Codex lỗi')), sessionId: thread.id});
          }
        };
        link.call('turn/start', {threadId: thread.id, input: [{type: 'text', text: prompt, text_elements: []}]}).catch(fail);
      });
    } catch (error) { return {...(signal?.aborted ? {status: 'cancelled' as const} : failure(String(error))), sessionId}; } finally { rpc?.close(); }
  },
  async sessions(cwd) {
    const rpc = await codexRpc(cwd);
    try { return (await rpc.call('thread/list', {cwd, limit: 50})).data.map((t: {id: string}) => t.id); } finally { rpc.close(); }
  },
};

const agyAgent = 'lumasprite-text-only';
/** Plan mode still runs shell commands, reads any file and calls the owner's tool servers, without asking. Only an agent defined without tools has none. */
function writeAgyAgent(cwd: string) {
  const dir = join(cwd, '.agents', 'agents');
  mkdirSync(dir, {recursive: true});
  writeFileSync(join(dir, agyAgent + '.md'), `---
name: ${agyAgent}
description: Answers in text only. Has no tools.
mainAgent: true
subagent: false
excludeDefaultComponents: true
inheritCustomizations: false
inheritMcp: false
commandExecutionPolicy: off
tools: []
mcpServers: []
---
You answer in plain text only, exactly in the format the user asks for. You have no tools.
`);
}
async function acp(cwd: string, started?: (rpc: Rpc) => void) {
  writeAgyAgent(cwd);
  const rpc = new Rpc(binaries.antigravity()!, ['acp', '--agent', agyAgent], cwd);
  started?.(rpc);
  // Every permission request is declined: the agent proposes in text and never touches a file itself.
  rpc.onRequest = ({method, params}) => {
    if (method !== 'session/request_permission') return undefined;
    const reject = params.options?.find((o: {kind: string}) => o.kind === 'reject_once');
    return {outcome: reject ? {outcome: 'selected', optionId: reject.optionId} : {outcome: 'cancelled'}};
  };
  await rpc.call('initialize', {protocolVersion: 1, clientCapabilities: {fs: {readTextFile: false, writeTextFile: false}, terminal: false},
    clientInfo: {name: 'lumasprite-studio', version: '1'}});
  return rpc;
}
export const antigravity: AgentLink = {
  name: 'antigravity',
  async detect() {
    const bin = binaries.antigravity();
    if (!bin) return missing('antigravity');
    // `models` needs the signed-in account and costs no model call.
    const [r, version] = await Promise.all([capture(bin, ['models']), versionOf(bin)]);
    // It does not name the account type. childEnv() removes API keys, so what remains is the CLI's own Google login.
    const usable = r.ok && /gemini-/.test(r.stdout);
    return {agent: 'antigravity', installed: true, version, login: usable ? 'unknown' : 'none', usable,
      models: usable ? r.stdout.split('\n').map(line => line.split('\t')[0].trim()).filter(id => /^[a-z0-9.-]+$/.test(id)) : [],
      ...(usable ? {} : {reason: 'Cần đăng nhập bằng agy login'})};
  },
  async run({cwd, prompt, model, sessionId, signal, onSession, onText, onProcess, onActivity}) {
    let rpc: Rpc | undefined, ask = () => false;
    try {
      await acp(cwd, r => { rpc = r; r.onMessage = () => onActivity?.(); r.stopOn(signal, () => ask()); onProcess?.(r.pid); });
      if (!rpc) throw Error('Không mở được Antigravity');
      const link = rpc;
      // session/load replays the old conversation as updates; text only counts once our own prompt is sent.
      let live = false, said = '', toolUsed: (name: string) => void = () => {};
      const tool = new Promise<string>(ok => { toolUsed = ok; });
      const out = lines(onText);
      rpc.onNotice = ({method, params}) => {
        if (!live || method !== 'session/update' || params.sessionId !== id) return;
        const {sessionUpdate, content, title} = params.update;
        // An agent name the CLI does not know falls back to its full agent without a word, so the first tool call ends the run.
        if (sessionUpdate === 'tool_call') { live = false; link.close(); toolUsed(String(title ?? 'không rõ')); return; }
        if (sessionUpdate === 'agent_message_chunk') { if (content?.type === 'text') { said = (said + content.text).slice(-2000); out.text(content.text); } } else out.end();
      };
      const id: string = sessionId ?? (await rpc.call('session/new', {cwd, mcpServers: []})).sessionId;
      if (sessionId) await rpc.call('session/load', {sessionId, cwd, mcpServers: []});
      await rpc.call('session/set_mode', {sessionId: id, modeId: 'plan'});
      if (model) await rpc.call('session/set_model', {sessionId: id, modelId: model});
      onSession?.(id);
      ask = () => { link.notify('session/cancel', {sessionId: id}); return true; };
      live = true;
      const answer = rpc.call('session/prompt', {sessionId: id, prompt: [{type: 'text', text: prompt}]});
      const first = await Promise.race([tool, answer]);
      if (typeof first === 'string') return {...usedTool(first), sessionId: id};
      const {stopReason} = first;
      // Seen on 1.5.31: an exhausted allowance arrives as an ordinary chat message in a turn that ends normally.
      const notice = /^\s*⚠.*quota.*$/im.exec(said);
      if (notice) return {status: 'quota', error: notice[0].trim().slice(0, 300), sessionId: id};
      return {...(stopReason === 'end_turn' ? {status: 'completed' as const} : stopReason === 'cancelled' ? {status: 'cancelled' as const}
        : failure('Antigravity dừng: ' + stopReason)), sessionId: id};
    } catch (error) { return {...(signal?.aborted ? {status: 'cancelled' as const} : failure(String(error))), sessionId}; } finally { rpc?.close(); }
  },
  async sessions(cwd) {
    const rpc = await acp(cwd);
    // The server ignores `cwd` and returns every project's sessions. It also reports sessions that have no stored folder as
    // belonging to the caller, in native form; on Windows only stored folders have the URL form /C:/..., so only those count.
    const same = (p = '') => (process.platform !== 'win32' || /^\/[a-z]:/i.test(p))
      && resolve(p.replace(/^\/(?=[a-z]:)/i, '')).toLowerCase() === resolve(cwd).toLowerCase();
    try {
      return (await rpc.call('session/list', {cwd})).sessions.filter((s: {cwd?: string}) => same(s.cwd)).map((s: {sessionId: string}) => s.sessionId);
    } finally { rpc.close(); }
  },
};

const claudeFlags = ['--setting-sources', 'project', '--strict-mcp-config'];
async function claudeLogin(bin: string, signal?: AbortSignal): Promise<{login: Login; usable: boolean; reason?: string}> {
  const r = await capture(bin, [...claudeFlags.slice(0, 2), 'auth', 'status'], undefined, signal);
  let status: {loggedIn?: boolean; authMethod?: string} = {};
  try { status = JSON.parse(r.stdout); } catch { /* reported as unknown below */ }
  const login: Login = status.loggedIn === undefined ? 'unknown' : !status.loggedIn ? 'none'
    : status.authMethod === 'claude.ai' ? 'subscription' : 'api-key';
  return {login, usable: login === 'subscription',
    ...(login === 'subscription' ? {} : {reason: 'CLI chưa đăng nhập thuê bao Claude. Không dùng khóa API hay nhà cung cấp khác trong settings.json'})};
}
export const claude: AgentLink = {
  name: 'claude',
  async detect() {
    const bin = binaries.claude();
    if (!bin) return missing('claude');
    const [state, version] = await Promise.all([claudeLogin(bin), versionOf(bin)]);
    return {agent: 'claude', installed: true, version, ...state};
  },
  async run({cwd, prompt, model, sessionId, signal, onSession, onText, onProcess, onActivity}) {
    const bin = binaries.claude();
    if (!bin) return {status: 'failed', error: 'Không tìm thấy CLI', sessionId};
    const state = await claudeLogin(bin, signal);
    if (signal?.aborted) return {status: 'cancelled', sessionId};
    if (!state.usable) return {status: 'failed', error: state.reason, sessionId};
    return new Promise<RunResult>(done => {
      const child = spawn(bin, ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', ...claudeFlags,
        '--tools', '', ...(model ? ['--model', model] : []), ...(sessionId ? ['--resume', sessionId] : [])], {cwd, env: childEnv(), windowsHide: true});
      onProcess?.(child.pid ?? 0);
      const out = lines(onText);
      let id = sessionId, result: RunResult | undefined, stderr = '';
      child.stderr.on('data', data => { stderr = (stderr + data).slice(-1000); });
      child.stdin.on('error', () => {});
      createInterface({input: child.stdout}).on('line', line => {
        let m: any;
        try { m = JSON.parse(line); } catch { return; }
        onActivity?.();
        if (m.session_id && m.session_id !== id) { id = m.session_id; }
        if (m.type === 'system' && m.subtype === 'init') onSession?.(m.session_id);
        else if (m.type === 'stream_event' && m.event?.delta?.type === 'text_delta') out.text(m.event.delta.text);
        else if (m.type === 'stream_event' && m.event?.type === 'content_block_stop') out.end();
        else if (m.type === 'result') result = m.is_error ? failure(String(m.result ?? m.subtype)) : {status: 'completed'};
      });
      const stop = () => child.kill('SIGKILL');
      signal?.addEventListener('abort', stop, {once: true});
      if (signal?.aborted) stop();
      child.on('error', error => done({...failure(String(error)), sessionId: id}));
      child.on('close', code => done({...(signal?.aborted ? {status: 'cancelled' as const} : result ?? failure(`claude dừng (${code}). ${stderr}`)), sessionId: id}));
      child.stdin.end(prompt);
    });
  },
  async sessions() { return []; }, // The CLI only lists sessions in an interactive picker, so the bridge offers its own.
};

export const agents: Record<AgentName, AgentLink> = {claude, codex, antigravity};
