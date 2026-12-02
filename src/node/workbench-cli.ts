import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { WORKBENCH_TOOL_DEFINITIONS, WorkbenchEngine } from '../workbench/session.ts';

const help = `lumasprite workbench ops
lumasprite workbench <op> [--root DIR] [--studio-port 4321] [--input FILE.json | --json JSON] [--include-base64]

Operations write directly to PixelStore (no draft alpha-lock) and notify a running Studio server via SSE.
JSON input may also be piped via stdin.`;

async function readStdinText(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '').trim();
}

export async function workbenchCli(argv: string[]): Promise<number> {
  if (argv.length === 0 || (argv.length === 1 && ['-h', '--help'].includes(argv[0]))) {
    console.log(help);
    return 0;
  }

  const [op, ...rest] = argv;
  if (op === 'ops') {
    console.log(
      JSON.stringify(
        {
          ok: true,
          ops: WORKBENCH_TOOL_DEFINITIONS.map(t => ({ name: t.name, description: t.description })),
        },
        null,
        2,
      ),
    );
    return 0;
  }

  const known = WORKBENCH_TOOL_DEFINITIONS.some(t => t.name === op);
  if (!known) {
    console.error(JSON.stringify({ ok: false, error: `Lệnh workbench không hợp lệ: ${op}. Chạy "lumasprite workbench ops".` }));
    return 2;
  }

  try {
    const { values } = parseArgs({
      args: rest,
      options: {
        root: { type: 'string' },
        'studio-port': { type: 'string' },
        input: { type: 'string' },
        json: { type: 'string' },
        'include-base64': { type: 'boolean' },
      },
    });

    const root = resolve(values.root ?? 'projects');
    const studioPort =
      values['studio-port'] !== undefined
        ? Number(values['studio-port'])
        : Number(process.env.LUMASPRITE_STUDIO_PORT || 4321);
    if (!Number.isInteger(studioPort) || studioPort < 1 || studioPort > 65535) {
      throw new Error('Cổng Studio phải từ 1 đến 65535.');
    }

    let rawJson = values.json;
    if (values.input) {
      rawJson = readFileSync(resolve(values.input), 'utf8').replace(/^\uFEFF/, '');
    } else if (!rawJson) {
      rawJson = await readStdinText();
    }

    const args: Record<string, unknown> = rawJson ? (JSON.parse(rawJson) as Record<string, unknown>) : {};
    if (op === 'render_inspection' && !values['include-base64'] && args.includeBase64 === undefined) {
      args.includeBase64 = false;
    }

    const engine = new WorkbenchEngine(root, { studioPort });
    const res = await engine.execute(op, args);
    const out: Record<string, unknown> = { ok: true, op, result: res.data };
    if (values['include-base64'] && res.images?.length) {
      out.images = res.images;
    }
    console.log(JSON.stringify(out, null, 2));
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(JSON.stringify({ ok: false, op, error: message }));
    return error instanceof SyntaxError ? 2 : 1;
  }
}
