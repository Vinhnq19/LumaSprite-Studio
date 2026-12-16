import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The agent workbench as one HTML file. `<!--data-->` stays in it: the bridge, or a script, fills in the clips. */
export async function buildAnimationPage(root) {
  const { build } = await import('vite');
  const folder = join(root, 'studio', 'animation');
  const result = await build({ configFile: false, logLevel: 'warn', build: { write: false, lib: { entry: join(folder, 'editor.ts'), name: 'MotionDesk', formats: ['iife'] } } });
  const code = (Array.isArray(result) ? result[0] : result).output[0].code;
  return readFileSync(join(folder, 'index.html'), 'utf8').replace('<!--code-->', () => code.replaceAll('</script', '<\\/script'));
}
