import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { WORKBENCH_TOOL_DEFINITIONS, WorkbenchEngine } from '../workbench/session.ts';

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

const help = `lumasprite mcp [--root DIR] [--studio-port 4321]

Runs a local JSON-RPC 2.0 MCP server over stdio (newline-delimited JSON).
Exposes Pixel Craft Primitives, 16x coordinate inspection, Craft Linter, and direct PixelStore mutations.`;

export function createMcpDispatcher(engine: WorkbenchEngine) {
  return async (msg: unknown): Promise<JsonRpcResponse | null> => {
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
      return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid JSON-RPC request.' } };
    }
    const req = msg as JsonRpcRequest;
    const method = typeof req.method === 'string' ? req.method : '';
    const hasId = req.id !== undefined && req.id !== null;
    const id = req.id ?? null;

    if (!method) {
      return { jsonrpc: '2.0', id, error: { code: -32600, message: 'Missing method.' } };
    }

    if (method.startsWith('notifications/') && !hasId) {
      return null;
    }

    if (method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'lumasprite-studio', version: '0.1.0' },
        },
      };
    }

    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          tools: WORKBENCH_TOOL_DEFINITIONS,
        },
      };
    }

    if (method === 'tools/call') {
      const params = req.params && typeof req.params === 'object' ? req.params : {};
      const name = typeof params.name === 'string' ? params.name : '';
      const args =
        params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments)
          ? (params.arguments as Record<string, unknown>)
          : {};
      if (!name) {
        return { jsonrpc: '2.0', id, error: { code: -32602, message: 'Missing tool name.' } };
      }
      try {
        const outcome = await engine.execute(name, args);
        const content: Record<string, unknown>[] = [
          { type: 'text', text: JSON.stringify(outcome.data, null, 2) },
        ];
        if (outcome.images?.length) {
          for (const img of outcome.images) {
            if (img.dataBase64) {
              content.push({
                type: 'image',
                data: img.dataBase64,
                mimeType: img.mimeType,
              });
            }
          }
        }
        return {
          jsonrpc: '2.0',
          id,
          result: { content, isError: false },
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: message }],
            isError: true,
          },
        };
      }
    }

    if (!hasId) return null;
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  };
}

export async function mcpCli(argv: string[]): Promise<number> {
  if (argv.length === 1 && ['-h', '--help'].includes(argv[0])) {
    process.stderr.write(help + '\n');
    return 0;
  }

  let root = resolve('projects');
  let studioPort = Number(process.env.LUMASPRITE_STUDIO_PORT || 4321);
  try {
    const { values } = parseArgs({
      args: argv,
      options: {
        root: { type: 'string' },
        'studio-port': { type: 'string' },
      },
    });
    if (values.root) root = resolve(values.root);
    if (values['studio-port'] !== undefined) {
      studioPort = Number(values['studio-port']);
      if (!Number.isInteger(studioPort) || studioPort < 1 || studioPort > 65535) {
        throw new Error('Studio port must be 1..65535.');
      }
    }
  } catch (error) {
    process.stderr.write((error instanceof Error ? error.message : String(error)) + '\n');
    return 2;
  }

  const engine = new WorkbenchEngine(root, { studioPort });
  const dispatch = createMcpDispatcher(engine);
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

  for await (const rawLine of rl) {
    const line = rawLine.replace(/^\uFEFF/, '').trim();
    if (!line) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      const errResp: JsonRpcResponse = {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      };
      process.stdout.write(JSON.stringify(errResp) + '\n');
      continue;
    }

    const response = await dispatch(parsed);
    if (response) {
      process.stdout.write(JSON.stringify(response) + '\n');
    }
  }

  return 0;
}
