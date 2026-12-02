import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { decodePng } from '../src/node/studio/png.ts';
import { serveStudio } from '../src/node/studio/server.ts';
import { lintPixelCraft } from '../src/studio/pixel/craft-linter.ts';
import { celFor, composite } from '../src/studio/pixel/model.ts';
import { Img, luma8 } from '../src/studio/raster.ts';
import { renderCoordinateCrop, renderTriptych1x } from '../src/workbench/inspection.ts';
import {
  applySelout,
  drawCleanStroke,
  drawCurve,
  drawSymbolGrid,
  fillPolygon,
  resolveColor,
  shadeForm,
} from '../src/workbench/primitives.ts';
import { WORKBENCH_TOOL_DEFINITIONS, WorkbenchEngine } from '../src/workbench/session.ts';

const roots: string[] = [];
const temporary = () => {
  const p = mkdtempSync(join(tmpdir(), 'pxl-phase3-test-'));
  roots.push(p);
  return p;
};
afterEach(() => {
  for (const root of roots.splice(0)) {
    assert.equal(resolve(dirname(root)), resolve(tmpdir()));
    rmSync(root, { recursive: true, force: true });
  }
});

test('Craft Linter: detects double-outline 2px dark clumps without flagging 1px outlines or solid dark blocks', () => {
  const dark = 0x141820ff;
  const bright = 0x6ee7b7ff;

  // 1. Clean 1px outline around bright 4x4 interior -> 0 double-outline
  const clean = new Uint32Array(10 * 10);
  for (let y = 2; y <= 7; y++) {
    for (let x = 2; x <= 7; x++) {
      const edge = x === 2 || x === 7 || y === 2 || y === 7;
      clean[y * 10 + x] = edge ? dark : bright;
    }
  }
  assert.equal(lintPixelCraft(clean, 10, 10).counts['double-outline'], 0);

  // 2. Solid dark 4x4 block without bright interior -> 0 double-outline
  const solidDark = new Uint32Array(8 * 8);
  for (let y = 2; y <= 5; y++) {
    for (let x = 2; x <= 5; x++) solidDark[y * 8 + x] = dark;
  }
  assert.equal(lintPixelCraft(solidDark, 8, 8).counts['double-outline'], 0);

  // 3. 2px thick dark corner/border against bright fill -> triggers double-outline
  const doubled = clean.slice();
  doubled[3 * 10 + 3] = dark;
  doubled[3 * 10 + 4] = dark;
  const res = lintPixelCraft(doubled, 10, 10);
  assert.ok(res.counts['double-outline'] >= 1);
});

test('Pixel Craft Primitives: clean stroke, Bezier curve, polygon fill, shadeForm, selout & symbolGrid', () => {
  const w = 24;
  const h = 24;
  const strokeBuf = new Uint32Array(w * h);
  const strokeRes = drawCleanStroke(
    strokeBuf,
    w,
    h,
    [{ x: 2, y: 2 }, { x: 10, y: 8 }, { x: 18, y: 4 }],
    resolveColor('#6ee7b7'),
  );
  assert.ok(strokeRes.pixelsWritten > 10);
  assert.equal(lintPixelCraft(strokeBuf, w, h).counts.jaggy, 0);

  const curveBuf = new Uint32Array(w * h);
  const curveRes = drawCurve(
    curveBuf,
    w,
    h,
    [{ x: 2, y: 18 }, { x: 8, y: 2 }, { x: 16, y: 2 }, { x: 21, y: 18 }],
    resolveColor('#fbbf24'),
  );
  assert.ok(curveRes.pixelsWritten > 12);
  assert.equal(lintPixelCraft(curveBuf, w, h).counts.jaggy, 0);

  const polyBuf = new Uint32Array(w * h);
  const polyRes = fillPolygon(
    polyBuf,
    w,
    h,
    [{ x: 12, y: 3 }, { x: 20, y: 12 }, { x: 12, y: 20 }, { x: 4, y: 12 }],
    resolveColor('#3f7d5c'),
    { outlineColor: resolveColor('#141820') },
  );
  assert.ok(polyRes.pixelsWritten > 40);
  assert.equal(polyBuf[12 * w + 12], resolveColor('#3f7d5c'));

  // shadeForm: sphere upper-left brighter than bottom-right, and onlyExistingOpaque respects transparent pixels
  const sphereBuf = new Uint32Array(w * h);
  const ramp = ['#1c2742', '#2f4574', '#4b6ea8', '#7aa6e0'].map(resolveColor);
  shadeForm(sphereBuf, w, h, { shape: 'sphere', x: 4, y: 4, w: 12, h: 12, ramp });
  assert.ok(luma8(sphereBuf[7 * w + 7]) > luma8(sphereBuf[13 * w + 13]));

  const maskedBuf = new Uint32Array(w * h);
  maskedBuf[6 * w + 6] = 0xffffffff;
  shadeForm(maskedBuf, w, h, {
    shape: 'box',
    x: 4,
    y: 4,
    w: 8,
    h: 8,
    ramp,
    onlyExistingOpaque: true,
  });
  assert.equal(maskedBuf[4 * w + 4], 0);
  assert.notEqual(maskedBuf[6 * w + 6], 0);

  // applySelout: single-pass 1px selective outline with 0 double-outline & brighter top-left than bottom-right
  const selBuf = new Uint32Array(16 * 16);
  for (let y = 5; y <= 10; y++) {
    for (let x = 5; x <= 10; x++) selBuf[y * 16 + x] = resolveColor('#7aa6e0');
  }
  const selRes = applySelout(selBuf, 16, 16);
  assert.ok(selRes.pixelsWritten >= 24);
  assert.ok(luma8(selBuf[4 * 16 + 7]) > luma8(selBuf[11 * 16 + 7]));
  assert.equal(lintPixelCraft(selBuf, 16, 16).counts['double-outline'], 0);

  // drawSymbolGrid: '.' preserves, '_' erases, legend paints
  const symBuf = new Uint32Array(8 * 8).fill(0x112233ff);
  drawSymbolGrid(symBuf, 8, 8, 1, 1, ['A._', '.A.'], { A: '#ff0000' });
  assert.equal(symBuf[1 * 8 + 1], 0xff0000ff);
  assert.equal(symBuf[1 * 8 + 2], 0x112233ff);
  assert.equal(symBuf[1 * 8 + 3], 0);
  assert.equal(symBuf[2 * 8 + 2], 0xff0000ff);
});

test('Inspection Renderer: produces valid 1x triptych and 16x coordinate-ruled crop PNGs', () => {
  const img = new Img(16, 16);
  for (let y = 4; y < 12; y++) {
    for (let x = 4; x < 12; x++) img.set(x, y, 0x6ee7b7ff);
  }
  const triptych = renderTriptych1x(img, 1);
  const decodedTri = decodePng(triptych.png);
  assert.equal(decodedTri.w, 16 * 3 + 8);
  assert.equal(decodedTri.h, 16);
  assert.equal(decodedTri.data[0], 0xd8d4c8ff);
  assert.equal(decodedTri.data[20], 0x182028ff);

  const lint = lintPixelCraft(img.data, img.w, img.h);
  const crop = renderCoordinateCrop(img, { scale: 16, background: 'checker', issues: lint.issues });
  const decodedCrop = decodePng(crop.png);
  assert.equal(crop.crop.x, 2);
  assert.equal(crop.crop.y, 2);
  assert.equal(crop.crop.w, 12);
  assert.equal(crop.crop.h, 12);
  assert.equal(decodedCrop.w, 22 + 12 * 16 + 1);
  assert.equal(decodedCrop.h, 18 + 12 * 16 + 1);
});

test('WorkbenchEngine + Live SSE: authors directly onto PixelStore without alpha-lock and broadcasts SSE events', async () => {
  const root = temporary();
  const uiDir = temporary();
  const outDir = temporary();
  writeFileSync(join(uiDir, 'index.html'), '<!doctype html><html></html>');

  const app = await serveStudio(root, { port: 0, uiDir });
  const port = Number(new URL(app.url).port);

  const sseEvents: any[] = [];
  const sseAbort = new AbortController();
  const sseResponse = await fetch(`${app.url}api/studio/events`, { signal: sseAbort.signal });
  const reader = sseResponse.body!.getReader();
  const decoder = new TextDecoder();
  const pump = (async () => {
    let buffer = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';
        for (const chunk of parts) {
          for (const line of chunk.split('\n')) {
            if (line.startsWith('data: ')) {
              sseEvents.push(JSON.parse(line.slice(6)));
            }
          }
        }
      }
    } catch {
      // Aborted at end of test.
    }
  })();

  try {
    const engine = new WorkbenchEngine(root, { studioPort: port });
    const created = await engine.execute('create_project', { name: 'SSE Relic', w: 24, h: 24 });
    const projectId = String(created.data.projectId);

    // Semi-transparent & full alpha edits succeed freely (no alpha-lock in Workbench)
    const batch = await engine.execute('draw_batch', {
      projectId,
      ops: [
        { op: 'shade_form', shape: 'sphere', x: 4, y: 4, w: 16, h: 16, ramp: ['#295240', '#3f7d5c', '#6ee7b7', '#a7f3d0'] },
        { op: 'apply_selout' },
        { op: 'draw_pixels', pixels: [{ x: 1, y: 1, color: '#ffffff80' }] },
      ],
    });
    assert.equal(batch.data.revision, 2);

    // Verify PixelStore persisted exact pixels
    const loaded = app.store.load(projectId, true);
    const asset = loaded.assets[0];
    assert.equal(celFor(asset, asset.layers[0].id, asset.frames[0].id)?.data?.[1 * 24 + 1], 0xffffff80);
    assert.ok(composite(asset, asset.frames[0].id).data.some(p => p === 0xa7f3d0ff));

    // Inspection + Export
    const insp = await engine.execute('render_inspection', { projectId, outDir });
    assert.equal(insp.images?.length, 2);
    assert.ok(existsSync(join(outDir, '1x-triptych.png')));
    assert.ok(existsSync(join(outDir, '16x-crop.png')));

    const exportedPng = join(outDir, 'relic.png');
    const exp = await engine.execute('export_asset', { projectId, format: 'png', outFile: exportedPng });
    assert.equal(exp.data.format, 'png');
    assert.equal(decodePng(readFileSync(exportedPng)).w, 24);

    // Verify SSE received connected + workbench-op + pixel-saved
    await new Promise(r => setTimeout(r, 100));
    assert.ok(sseEvents.some(e => e.type === 'pixel-saved' && e.projectId === projectId && e.revision === 2));
    assert.ok(sseEvents.some(e => e.type === 'workbench-op' && e.op === 'draw_batch' && e.projectId === projectId));
  } finally {
    sseAbort.abort();
    await pump;
    await app.close();
  }
});

test('CLI & MCP Server: real stdio JSON-RPC 2.0 round-trip across tools/list and tools/call', async () => {
  const root = temporary();
  const outDir = temporary();

  const child = spawn(
    process.execPath,
    ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'src/node/cli.ts', 'mcp', '--root', root, '--studio-port', '65530'],
    { cwd: resolve('.'), stdio: ['pipe', 'pipe', 'pipe'] },
  );

  const lines: any[] = [];
  let stderr = '';
  let buffer = '';
  let closed = false;
  const waiters: Array<() => void> = [];
  const wakeAll = () => {
    while (waiters.length) waiters.shift()!();
  };

  child.stdout.on('data', chunk => {
    buffer += chunk.toString('utf8');
    const parts = buffer.split('\n');
    buffer = parts.pop() ?? '';
    for (const part of parts) {
      if (part.trim()) {
        lines.push(JSON.parse(part));
        wakeAll();
      }
    }
  });
  child.stderr.on('data', chunk => { stderr += chunk.toString('utf8'); });
  child.once('close', () => { closed = true; wakeAll(); });

  const nextResponse = async (id: number) => {
    const deadline = Date.now() + 8000;
    while (true) {
      const hit = lines.find(l => l.id === id);
      if (hit) return hit;
      if (closed) throw new Error(`MCP child exited prematurely before id=${id}. stderr=${stderr}`);
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error(`Timeout waiting for MCP response id=${id}. stderr=${stderr}`);
      await new Promise<void>(r => {
        const timer = setTimeout(r, remaining);
        waiters.push(() => { clearTimeout(timer); r(); });
      });
    }
  };

  const send = (msg: Record<string, unknown>) => {
    child.stdin.write(JSON.stringify(msg) + '\n');
  };

  try {
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {} } });
    const init = await nextResponse(1);
    assert.equal(init.result.serverInfo.name, 'lumasprite-studio');

    send({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} });

    send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
    const list = await nextResponse(2);
    assert.equal(list.result.tools.length, WORKBENCH_TOOL_DEFINITIONS.length);
    assert.equal(list.result.tools.length, 19);

    send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'create_project', arguments: { name: 'MCP Hero', w: 32, h: 32 } },
    });
    const created = await nextResponse(3);
    assert.equal(created.result.isError, false);
    const createdPayload = JSON.parse(created.result.content[0].text);
    const projectId = createdPayload.projectId;

    send({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'draw_batch',
        arguments: {
          projectId,
          ops: [
            { op: 'shade_form', shape: 'capsule', x: 10, y: 6, w: 12, h: 20, ramp: ['#1b2e26', '#295240', '#3f7d5c', '#6ee7b7'] },
            { op: 'apply_selout' },
          ],
        },
      },
    });
    const drawn = await nextResponse(4);
    assert.equal(drawn.result.isError, false);

    send({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'render_inspection',
        arguments: { projectId, outDir, scale: 16 },
      },
    });
    const inspected = await nextResponse(5);
    assert.equal(inspected.result.isError, false);
    assert.equal(inspected.result.content[0].type, 'text');
    assert.equal(inspected.result.content[1].type, 'image');
    assert.equal(inspected.result.content[1].mimeType, 'image/png');
    assert.equal(inspected.result.content[2].type, 'image');
    assert.equal(inspected.result.content[2].mimeType, 'image/png');
    const cropPng = Buffer.from(inspected.result.content[2].data, 'base64');
    assert.ok(decodePng(cropPng).w > 16 * 10);

    // Also verify workbench CLI subprocess (`lumasprite workbench ops` & `list_projects`)
    const cliResult = await new Promise<{ code: number; stdout: string }>((resolvePromise, rejectPromise) => {
      const p = spawn(
        process.execPath,
        ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'src/node/cli.ts', 'workbench', 'list_projects', '--root', root],
        { cwd: resolve('.'), stdio: ['ignore', 'pipe', 'pipe'] },
      );
      let out = '';
      p.stdout.on('data', d => { out += d.toString('utf8'); });
      p.on('error', rejectPromise);
      p.on('close', code => resolvePromise({ code: code ?? 1, stdout: out }));
    });
    assert.equal(cliResult.code, 0);
    const cliJson = JSON.parse(cliResult.stdout);
    assert.equal(cliJson.ok, true);
    assert.equal(cliJson.result.projects.length, 1);
    assert.equal(cliJson.result.projects[0].id, projectId);
  } finally {
    child.stdin.end();
    await new Promise<void>(resolveExit => {
      child.once('close', () => resolveExit());
      setTimeout(() => {
        child.kill();
        resolveExit();
      }, 1000);
    });
  }
});
