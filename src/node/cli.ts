import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { agentCli } from './agent-cli.ts';
import { mcpCli } from './mcp-server.ts';
import { workbenchCli } from './workbench-cli.ts';

const help = `LumaSprite Studio
  lumasprite studio [--root DIR] [--port 4321]
  lumasprite agent --help
  lumasprite workbench --help
  lumasprite mcp [--root DIR] [--studio-port 4321]
`;

export async function main(args: string[]): Promise<number> {
  const [command, ...flags] = args;
  if (command === 'agent') return agentCli(flags);
  if (command === 'workbench') return workbenchCli(flags);
  if (command === 'mcp') return mcpCli(flags);
  if (!command || command === '--help' || command === '-h' || (command === 'studio' && flags.length === 1 && ['-h', '--help'].includes(flags[0]))) {
    console.log(help);
    return 0;
  }
  if (command !== 'studio') {
    console.error(`Unknown command: ${command}\n${help}`);
    return 2;
  }
  try {
    const { values } = parseArgs({ args: flags, options: { root: { type: 'string' }, port: { type: 'string' } } });
    const root = resolve(values.root ?? 'projects');
    const port = values.port === undefined ? undefined : Number(values.port);
    if (port !== undefined && (!/^\d+$/.test(values.port!) || port > 65535)) throw new Error('Use a port between 0 and 65535.');
    const { serveStudio } = await import('./studio/server.ts');
    const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    const studio = await serveStudio(root, {
      port,
      animationBridge: {
        dataDir: join(homedir(), '.lumasprite', 'bridge'),
        sourcesFile: join(pkgRoot, 'out', 'review', 't14', 'sources.json'),
        pageFile: join(pkgRoot, 'out', 'review', 't14', 'index.html'),
      },
    });
    console.log(`LumaSprite Studio: ${studio.url}  (workspace: ${root}; Ctrl+C to stop)`);
    return await new Promise<number>(done => {
      const stop = () => {
        process.off('SIGINT', stop);
        process.off('SIGTERM', stop);
        void studio.close().then(() => done(0), error => { console.error(error); done(1); });
      };
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

if (
  process.argv[1] &&
  existsSync(resolve(process.argv[1])) &&
  realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))
) {
  process.exitCode = await main(process.argv.slice(2));
}
