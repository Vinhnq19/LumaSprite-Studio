import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { buildPlatformerVerticalSlicePackage } from '../src/node/studio/unity-export.ts';

const outIndex = process.argv.indexOf('--out');
const outPath = resolve(
  outIndex >= 0 && process.argv[outIndex + 1]
    ? process.argv[outIndex + 1]
    : '.cache/unity-platformer-slice/lumasprite-platformer.zip',
);
const pkg = buildPlatformerVerticalSlicePackage({ includeTintBase: false });
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, pkg.zip);
console.log(JSON.stringify({
  outPath,
  bytes: pkg.zip.length,
  files: pkg.files.length,
  ppu: pkg.manifest.ppu,
  tileSize: pkg.manifest.tileSize,
  characters: pkg.manifest.characters.map(c => ({ id: c.id, clips: c.clips.length })),
  map: pkg.manifest.map,
}));
