import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { buildKnightCourtyardSlicePackage } from '../src/node/studio/unity-export.ts';

const outIndex = process.argv.indexOf('--out');
const outPath = resolve(
  outIndex >= 0 && process.argv[outIndex + 1]
    ? process.argv[outIndex + 1]
    : '.cache/phase6-courtyard/knight-courtyard-unity.zip',
);
const includeTint = !process.argv.includes('--no-tint');
const pkg = buildKnightCourtyardSlicePackage({ tileSize: 16, includeTintBase: includeTint });
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, pkg.zip);
console.log(JSON.stringify({
  outPath,
  bytes: pkg.zip.length,
  files: pkg.files.length,
  characters: pkg.manifest.characters.map(c => ({ id: c.id, clips: c.clips.length })),
  props: pkg.manifest.props.map(p => p.id),
  structures: pkg.manifest.structures.map(s => s.id),
  instances: pkg.manifest.instances.length,
}));
