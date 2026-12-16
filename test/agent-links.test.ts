// Codex really did send one protocol line per message (2026-12-15), so the lines arrived glued together as `}{`.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {rm} from 'node:fs/promises'; // rmSync ignores maxRetries on Windows with Node 22 and 24
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {antigravity, childEnv, codex} from '../src/node/bridge/agents.ts';

/** A stand-in CLI: node started in a folder where `app-server` and `acp` resolve to a scripted JSON-RPC server. */
async function withServer(env: string, handler: string, body: (cwd: string) => Promise<void>, tools: object = {}, first = '') {
  const dir = mkdtempSync(join(tmpdir(), 'agent-links-')), before = process.env[env];
  for (const name of ['app-server.js', 'acp.js']) writeFileSync(join(dir, name), `require('node:fs').writeFileSync('args.json',JSON.stringify(process.argv.slice(2)));const send=o=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...o})+'\\n');
require('node:readline').createInterface({input:process.stdin}).on('line',l=>{const m=JSON.parse(l);${first}if(m.method==='mcpServerStatus/list')return send({id:m.id,result:{data:[{name:'desk',tools:${JSON.stringify(tools)}}]}});(${handler})(m,send)});`);
  writeFileSync(join(dir, 'mcp.js'), `console.log(JSON.stringify([{name:'desk',enabled:true},{name:'idle',enabled:false}]))`);
  process.env[env] = process.execPath;
  try { await body(dir); } finally {
    if (before === undefined) delete process.env[env]; else process.env[env] = before;
    await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  }
}
const parsed = (text: string) => text.split('\n').filter(Boolean).map(line => JSON.parse(line).seq);

test('Codex: one line per message, and a message split inside an object', () => withServer('LUMASPRITE_CODEX_BIN', `(m,send)=>{
  if(m.method==='initialize')send({id:m.id,result:{}});
  if(m.method==='thread/start')send({id:m.id,result:{thread:{id:'t'}}});
  if(m.method==='turn/start'){send({id:m.id,result:{}});send({method:'turn/started',params:{threadId:'t',turn:{id:'u'}}});
    for(const text of ['{"seq":1}','{"seq":2}']){send({method:'item/agentMessage/delta',params:{threadId:'t',delta:text.slice(0,4)}});send({method:'item/agentMessage/delta',params:{threadId:'t',delta:text.slice(4)}});
      send({method:'item/completed',params:{threadId:'t',item:{type:'agentMessage'}}})}
    send({method:'turn/completed',params:{threadId:'t',turn:{status:'completed'}}})}}`, async cwd => {
  let text = '', alive = 0;
  const result = await codex.run({cwd, prompt: 'x', onText: t => { text += t; }, onActivity: () => { alive++; }});
  assert.equal(result.status, 'completed'); assert.deepEqual(parsed(text), [1, 2]); assert.ok(alive > 3);
}));

test('Antigravity: thinking between lines ends the line, file requests are refused', () => withServer('LUMASPRITE_AGY_BIN', `(m,send)=>{
  const up=u=>send({method:'session/update',params:{sessionId:'s',update:u}}),say=text=>up({sessionUpdate:'agent_message_chunk',content:{type:'text',text}});
  if(m.method==='session/new')send({id:m.id,result:{sessionId:'s'}});
  else if(m.method==='session/prompt'){say('{"seq":1}');up({sessionUpdate:'agent_thought_chunk',content:{type:'text',text:'private'}});say('{"se');say('q":2}');
    globalThis.turn=m.id;send({id:99,method:'session/request_permission',params:{options:[{kind:'allow_once',optionId:'yes'},{kind:'reject_once',optionId:'no'}]}})}
  else if(m.id===99){say('\\n{"seq":'+(m.result.outcome.optionId==='no'?3:0)+'}');send({id:globalThis.turn,result:{stopReason:'end_turn'}})}
  else if(m.id)send({id:m.id,result:{}})}`, async cwd => {
  let text = '';
  const result = await antigravity.run({cwd, prompt: 'x', onText: t => { text += t; }});
  assert.equal(result.status, 'completed'); assert.deepEqual(parsed(text), [1, 2, 3]); assert.ok(!text.includes('private'));
}));

test('children never inherit provider keys or another vendor\'s address', () => {
  const names = ['ANTHROPIC_BASE_URL', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'SOME_AUTH_TOKEN'], before = names.map(n => process.env[n]);
  for (const n of names) process.env[n] = 'x';
  try { const env = childEnv(); for (const n of names) assert.equal(env[n], undefined); assert.ok(env.PATH ?? env.Path); }
  finally { names.forEach((n, i) => { if (before[i] === undefined) delete process.env[n]; else process.env[n] = before[i]; }); }
});

test('children get only listed variables, so an unknown secret never reaches a CLI', () => {
  const hidden = ['DB_PASSWORD', 'DATABASE_URL', 'PGPASS', 'MY_PRIVATE_KEY', 'NODE_OPTIONS', 'LC_API_KEY', 'LUMASPRITE_TEST_UNKNOWN'], kept = ['HTTPS_PROXY', 'CODEX_HOME', 'LC_ALL'];
  const names = [...hidden, ...kept], before = names.map(n => process.env[n]);
  for (const n of names) process.env[n] = 'x';
  try {
    const env = childEnv();
    for (const n of hidden) assert.equal(env[n], undefined, n);
    for (const n of kept) assert.equal(env[n], 'x', n);
    if (process.platform === 'win32') {
      const upper = new Set(Object.keys(env).map(k => k.toUpperCase()));
      for (const n of ['SYSTEMROOT', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'TEMP', 'PATHEXT']) if (process.env[n]) assert.ok(upper.has(n), n);
    }
  } finally { names.forEach((n, i) => { if (before[i] === undefined) delete process.env[n]; else process.env[n] = before[i]; }); }
});

for (const [name, env, link] of [['Codex', 'LUMASPRITE_CODEX_BIN', codex], ['Antigravity', 'LUMASPRITE_AGY_BIN', antigravity]] as const) {
  test(`${name}: abort ends a CLI that never answers its first request`, () => withServer(env, '()=>{}', async cwd => {
    const stop = new AbortController(), start = Date.now();
    setTimeout(() => stop.abort(), 300);
    assert.equal((await link.run({cwd, prompt: 'x', signal: stop.signal})).status, 'cancelled');
    assert.ok(Date.now() - start < 4000);
  }));
}
test('Codex: abort ends a turn that ignores the interrupt', () => withServer('LUMASPRITE_CODEX_BIN', `(m,send)=>{
  if(m.method==='initialize')send({id:m.id,result:{}});
  if(m.method==='thread/start')send({id:m.id,result:{thread:{id:'t'}}});
  if(m.method==='turn/start'){send({id:m.id,result:{}});send({method:'turn/started',params:{threadId:'t',turn:{id:'u'}}})}}`, async cwd => {
  const stop = new AbortController(), start = Date.now();
  setTimeout(() => stop.abort(), 600);
  assert.equal((await codex.run({cwd, prompt: 'x', signal: stop.signal})).status, 'cancelled');
  assert.ok(Date.now() - start < 9000);
}));

test('Antigravity: a quota notice sent as chat counts as quota, not as a finished answer', () => withServer('LUMASPRITE_AGY_BIN', `(m,send)=>{
  if(m.method==='session/new')send({id:m.id,result:{sessionId:'s'}});
  else if(m.method==='session/prompt'){send({method:'session/update',params:{sessionId:'s',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'\\n⚠ Individual quota reached. Resets in 2h.\\n'}}}});send({id:m.id,result:{stopReason:'end_turn'}})}
  else if(m.id)send({id:m.id,result:{}})}`, async cwd => {
  const result = await antigravity.run({cwd, prompt: 'x'});
  assert.equal(result.status, 'quota'); assert.match(result.error ?? '', /quota reached/);
}));

const codexTurn = (item: string) => `(m,send)=>{
  if(m.method==='initialize')send({id:m.id,result:{}});
  if(m.method==='thread/start')send({id:m.id,result:{thread:{id:'t'}}});
  if(m.method==='turn/start'){require('node:fs').writeFileSync('prompted','1');send({id:m.id,result:{}});send({method:'turn/started',params:{threadId:'t',turn:{id:'u'}}});
    send({method:'item/started',params:{threadId:'t',item:${item}}});send({method:'item/agentMessage/delta',params:{threadId:'t',delta:'late'}});setTimeout(()=>send({method:'turn/completed',params:{threadId:'t',turn:{status:'completed'}}}),300)}}`;
test('Codex: the owner\'s own tool servers, plugins and shell are switched off', () => withServer('LUMASPRITE_CODEX_BIN', codexTurn(`{type:'reasoning'}`), async cwd => {
  assert.equal((await codex.run({cwd, prompt: 'x'})).status, 'completed');
  const args = JSON.parse(readFileSync(join(cwd, 'args.json'), 'utf8')) as string[];
  for (const off of ['mcp_servers.desk.enabled=false', 'mcp_servers.idle.enabled=false', 'features.apps=false', 'features.plugins=false', 'features.shell_tool=false', 'web_search="disabled"']) assert.ok(args.includes(off), off);
}));
test('Codex: nothing is sent while a tool server still offers tools', () => withServer('LUMASPRITE_CODEX_BIN', codexTurn(`{type:'reasoning'}`), async cwd => {
  const r = await codex.run({cwd, prompt: 'x'});
  assert.equal(r.status, 'failed'); assert.match(r.error ?? '', /desk/); assert.equal(existsSync(join(cwd, 'prompted')), false);
}, {click: {}}));
for (const item of [`{type:'commandExecution',command:'dir'}`, `{type:'mcpToolCall',server:'desk',tool:'click'}`, `{type:'mcpToolCall',server:'codex',tool:'other'}`]) {
  test('Codex: a tool call ends the run, ' + item, () => withServer('LUMASPRITE_CODEX_BIN', codexTurn(item), async cwd => {
    let text = '';
    const r = await codex.run({cwd, prompt: 'x', onText: t => { text += t; }}); assert.equal(r.status, 'failed'); assert.match(r.error ?? '', /công cụ/);
    assert.equal(text, '', 'nothing said after the tool call counts');
  }));
}
const agyTurn = (update: string) => `(m,send)=>{
  if(m.method==='session/new')send({id:m.id,result:{sessionId:'s'}});
  else if(m.method==='session/prompt'){send({method:'session/update',params:{sessionId:'s',update:${update}}});send({method:'session/update',params:{sessionId:'s',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'late'}}}});setTimeout(()=>send({id:m.id,result:{stopReason:'end_turn'}}),300)}
  else if(m.id)send({id:m.id,result:{}})}`;
test('Antigravity: runs as an agent that has no tools', () => withServer('LUMASPRITE_AGY_BIN', agyTurn(`{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'{}'}}`), async cwd => {
  assert.equal((await antigravity.run({cwd, prompt: 'x'})).status, 'completed');
  const args = JSON.parse(readFileSync(join(cwd, 'args.json'), 'utf8')) as string[], name = args[args.indexOf('--agent') + 1];
  const file = readFileSync(join(cwd, '.agents', 'agents', name + '.md'), 'utf8');
  assert.match(file, new RegExp('^name: ' + name + '$', 'm')); assert.match(file, /^tools: \[\]$/m); assert.match(file, /^mcpServers: \[\]$/m); assert.match(file, /^excludeDefaultComponents: true$/m);
}));
test('Antigravity: a tool call ends the run, since an unknown agent name silently falls back to the full one', () => withServer('LUMASPRITE_AGY_BIN', agyTurn(`{sessionUpdate:'tool_call',title:'echo hi',kind:'execute'}`), async cwd => {
  let text = '';
  const r = await antigravity.run({cwd, prompt: 'x', onText: t => { text += t; }}); assert.equal(r.status, 'failed'); assert.match(r.error ?? '', /echo hi/); assert.equal(text, '');
}));
test('Codex: tools on a later page of the list are seen too', () => withServer('LUMASPRITE_CODEX_BIN', codexTurn(`{type:'reasoning'}`), async cwd => {
  const r = await codex.run({cwd, prompt: 'x'}); assert.equal(r.status, 'failed'); assert.match(r.error ?? '', /second/);
}, {}, `if(m.method==='mcpServerStatus/list')return send({id:m.id,result:m.params.cursor?{data:[{name:'second',tools:{click:{}}}]}:{data:[],nextCursor:'2'}});`));
test('Codex: a tool list that never ends stops the run before the prompt', () => withServer('LUMASPRITE_CODEX_BIN', codexTurn(`{type:'reasoning'}`), async cwd => {
  const r = await codex.run({cwd, prompt: 'x'}); assert.equal(r.status, 'failed'); assert.equal(existsSync(join(cwd, 'prompted')), false);
}, {}, `if(m.method==='mcpServerStatus/list')return send({id:m.id,result:{data:[],nextCursor:'same'}});`));
test('Codex: cancelling while its tool list is read ends at once and starts no turn', () => withServer('LUMASPRITE_CODEX_BIN', codexTurn(`{type:'reasoning'}`), async cwd => {
  writeFileSync(join(cwd, 'mcp.js'), 'setTimeout(()=>{},20000)');
  const stop = new AbortController(), start = Date.now(); setTimeout(() => stop.abort(), 300);
  assert.equal((await codex.run({cwd, prompt: 'x', signal: stop.signal})).status, 'cancelled');
  assert.ok(Date.now() - start < 4000); assert.equal(existsSync(join(cwd, 'args.json')), false);
}));
