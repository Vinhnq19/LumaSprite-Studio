import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { afterEach, test } from 'node:test';
import { PixelStore } from '../src/node/studio/pixel-store.ts';
import { serveStudio } from '../src/node/studio/server.ts';
import { StudioError } from '../src/node/studio/store.ts';
import { agentPath, agentVersion } from '../src/studio/agent-contract.ts';
import { STARTER_KITS } from '../src/studio/pixel/starter-kits.ts';
import { WORKBENCH_TOOL_DEFINITIONS, WorkbenchEngine } from '../src/workbench/session.ts';

const root = resolve(import.meta.dirname, '..');
const read = (file: string) => readFileSync(resolve(root, file), 'utf8');
const repoPath = (file: string) => relative(root, file).split(sep).join('/');

function pathProblem(resolved: string) {
  const path = relative(root, resolved);
  if (path.startsWith('..') || isAbsolute(path)) return 'outside repo';
  if (!existsSync(resolved)) return 'missing';
}

test('package.json has zero runtime dependencies and valid files/bin entries', () => {
  const pkg = JSON.parse(read('package.json')) as {
    dependencies?: Record<string, string>;
    files: string[];
    bin: string | Record<string, string>;
  };
  assert.deepEqual(Object.keys(pkg.dependencies ?? {}), []);
  const bins = typeof pkg.bin === 'string' ? [pkg.bin] : Object.values(pkg.bin);
  for (const entry of [...pkg.files.filter(entry => entry !== 'dist'), ...bins]) {
    assert.equal(pathProblem(resolve(root, entry)), undefined, entry);
  }
});

function scanMarkdown(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory() && !['node_modules', '.git', 'dist'].includes(entry.name)) {
      return scanMarkdown(path);
    }
    return entry.isFile() && entry.name.endsWith('.md') ? [repoPath(path)] : [];
  });
}

test('tracked markdown links, local images, and repo-relative backtick paths resolve inside repo', () => {
  const git = spawnSync('git', ['ls-files', '-z', '--', '*.md'], { cwd: root, encoding: 'utf8' });
  const files = git.status === 0
    ? git.stdout.split('\0').filter(file => file && existsSync(resolve(root, file)))
    : scanMarkdown(root).sort();
  const violations: string[] = [];
  for (const file of files) {
    const markdown = read(file).replace(/^[ \t]*(`{3,})[^\r\n]*\r?\n[\s\S]*?(?:^[ \t]*\1`*[ \t]*\r?$|(?![\s\S]))/gm, '');
    const check = (base: string, target: string, path = target) => {
      const problem = pathProblem(resolve(base, path));
      if (problem) violations.push(`${file} -> ${target} (${problem})`);
    };
    const prose = markdown.replace(/(?<!`)(`+)(?!`)([\s\S]*?)(?<!`)\1(?!`)/g, (_, _ticks: string, span: string) => {
      const target = span.trim();
      if (/^(?:src|studio|docs|assets|tools|scripts|bin|integrations|test)\/[^\s*`<>]+$/.test(target)) {
        check(root, target, target.replace(/\/$/, ''));
      }
      return ' ';
    });
    const links = prose.matchAll(/\[[^\]\r\n]*\]\(\s*(?:<([^>\r\n]+)>|((?:[^\s()<>]|\([^()\r\n]*\))+))(?:\s+(?:"[^"]*"|'[^']*'|\([^()]*\)))?\s*\)/g);
    const images = prose.matchAll(/<img\b[^>]*?\s+src\s*=\s*(["'])(.*?)\1/gi);
    const targets = [...Array.from(links, match => match[1] ?? match[2]), ...Array.from(images, match => match[2])];
    for (const target of targets) {
      const url = target.trim().replace(/^<(.*)>$/, '$1');
      if (/^(?:https?:\/\/|mailto:|#)/i.test(url)) continue;
      const path = url.split(/[?#]/, 1)[0];
      if (path) check(dirname(resolve(root, file)), target, path);
    }
  }
  assert.ok(!violations.length, violations.join('\n'));
});

test('module import boundaries: art-review, shared cores, and browser bundle', () => {
  const violations: string[] = [];
  for (const dir of ['src/studio', 'src/rig', 'studio/pixel']) {
    for (const entry of readdirSync(join(root, dir), { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.ts')) continue;
      const file = join(entry.parentPath, entry.name);
      const path = repoPath(file);
      const artReview = path.startsWith('src/studio/art-review/');
      const source = read(file).replace(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g,
        (_, literal: string | undefined) => literal ?? ' ');
      for (const [, , specifier] of source.matchAll(/\b(?:from\s*|import\s*(?:\(\s*)?)(['"])([^'"\r\n]+)\1/g)) {
        const target = /^\.{1,2}\//.test(specifier) ? repoPath(resolve(dirname(file), specifier)) : '';
        if (specifier.startsWith('node:') || /^src\/node(?:\/|$)/.test(target) ||
            (artReview && (/^src\/(?:workbench|rig)(?:\/|$)/.test(target) ||
              /(?:^|\/)(?:engine-adapter|production|native-scene)(?:\.ts)?$/.test(target)))) {
          violations.push(`${path} imports ${specifier}`);
        }
      }
      const codeOnly = artReview
        ? source.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g, ' ')
        : '';
      const dom = artReview && codeOnly.match(/\b(?:window|document|HTMLElement|localStorage|createImageBitmap)\b/);
      if (dom) violations.push(`${path} uses DOM global ${dom[0]}`);
    }
  }
  assert.ok(!violations.length, violations.join('\n'));
});

test('offline font files referenced by studio/pixel/fonts.css exist', () => {
  const css = read('studio/pixel/fonts.css');
  const fonts = Array.from(css.matchAll(/url\(\s*(['"]?)(\.\/fonts\/[^'")]+?\.woff2)\1\s*\)/g), match => match[2]);
  assert.ok(fonts.length > 0, 'Expected local WOFF2 references');
  for (const font of fonts) {
    const stat = statSync(resolve(root, 'studio/pixel', font), { throwIfNoEntry: false });
    assert.ok(stat?.isFile() && stat.size > 0, font);
  }
});

test('Workbench MCP tool definitions match WorkbenchEngine.execute and starter kits', () => {
  const names = WORKBENCH_TOOL_DEFINITIONS.map(tool => tool.name);
  assert.equal(new Set(names).size, names.length, 'Tool names must be unique');
  for (const tool of WORKBENCH_TOOL_DEFINITIONS) {
    assert.ok(tool.description.trim(), tool.name);
    assert.equal(tool.inputSchema.type, 'object', tool.name);
  }

  const ops = Array.from(WorkbenchEngine.prototype.execute.toString().matchAll(/\bop\s*===\s*(['"])([^'"]+)\1/g), match => match[2]);
  assert.deepEqual(ops.sort(), names.sort());

  const create = WORKBENCH_TOOL_DEFINITIONS.find(tool => tool.name === 'create_project');
  const properties = create?.inputSchema.properties as { kitId?: { enum?: unknown } } | undefined;
  const kitIds = properties?.kitId?.enum;
  assert.ok(Array.isArray(kitIds), 'create_project must advertise kitId values');
  assert.deepEqual([...kitIds].sort(), STARTER_KITS.map(kit => kit.id).sort());
});

let temp: string | undefined;
afterEach(() => {
  if (temp) {
    assert.equal(dirname(resolve(temp)), resolve(tmpdir()));
    rmSync(temp, { recursive: true, force: true });
    temp = undefined;
  }
});

test('Agent write token policy accepts 32..256 printable non-space ASCII and rejects invalid tokens', async () => {
  temp = mkdtempSync(join(tmpdir(), 'lumasprite-invariants-'));
  const valid = ['a'.repeat(32), '~'.repeat(256), '!#$%&()*+,-./0123456789:;<=>?@Ab'];
  const invalid = ['', 'a'.repeat(31), 'a'.repeat(257), 'a'.repeat(16) + ' ' + 'a'.repeat(16), 'a'.repeat(31) + 'é'];
  for (const [tokens, expected] of [[valid, true], [invalid, false]] as const) {
    for (const agentWriteToken of tokens) {
      const app = await serveStudio(temp, { port: 0, uiDir: join(root, 'studio'), agentWriteToken });
      try {
        const url = new URL(agentPath, app.url);
        const response = await fetch(url, {
          method: 'POST',
          headers: { origin: url.origin, 'content-type': 'application/json' },
          body: JSON.stringify({ version: agentVersion, operation: 'capabilities', input: {} }),
        });
        assert.equal(response.status, 200);
        const { data } = await response.json() as { data: { writeEnabled: boolean } };
        assert.equal(data.writeEnabled, expected, `Token ${JSON.stringify(agentWriteToken)}`);
      } finally {
        await app.close();
      }
    }
  }
});

test('Unknown projectId returns 404 NOT_FOUND instead of raw ENOENT 500', async () => {
  temp = mkdtempSync(join(tmpdir(), 'lumasprite-invariants-'));
  const store = new PixelStore(temp);
  assert.throws(
    () => store.load('does-not-exist-999'),
    (error: unknown) => error instanceof StudioError && error.status === 404,
  );
  const app = await serveStudio(temp, { port: 0, uiDir: join(root, 'studio') });
  try {
    const url = new URL(agentPath, app.url);
    const response = await fetch(url, {
      method: 'POST',
      headers: { origin: url.origin, 'content-type': 'application/json' },
      body: JSON.stringify({ version: agentVersion, operation: 'scenes.list', projectId: 'does-not-exist-999', input: {} }),
    });
    assert.equal(response.status, 404);
    const payload = await response.json() as { error?: { code?: string } };
    assert.equal(payload.error?.code, 'NOT_FOUND');
  } finally {
    await app.close();
  }
});
