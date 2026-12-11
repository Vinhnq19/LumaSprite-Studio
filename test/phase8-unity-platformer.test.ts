import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { buildPlatformerVerticalSlicePackage } from '../src/index.ts';

test('Platformer vertical slice Unity export builds lumasprite-unity-v1 with hero, enemy, tileset and parallax', () => {
  const res = buildPlatformerVerticalSlicePackage();
  assert.equal(res.manifest.packageFormat, 'lumasprite-unity-v1');
  assert.equal(res.manifest.ppu, 16);
  assert.equal(res.manifest.tileSize, 16);
  assert.deepEqual(res.manifest.spawnPx, { x: 88, y: 144 });

  // 1. Hero (Sallet Knight 8 clips) + Enemy (Crypt Halberdier 5 clips) + attack hitboxes & events
  assert.equal(res.manifest.characters.length, 2);
  const [hero, enemy] = res.manifest.characters;
  assert.equal(hero.id, 'sallet_knight');
  assert.deepEqual(hero.pivotPx, { x: 32, y: 54 });
  assert.deepEqual(
    hero.clips.map(c => c.name),
    ['idle-right', 'run-right', 'attack-right', 'jump-right', 'fall-right', 'dash-right', 'hurt-right', 'death-right'],
  );
  const heroAtk = hero.clips.find(c => c.name === 'attack-right')!;
  assert.equal(heroAtk.frames.length, 12);
  assert.deepEqual(heroAtk.frames.flatMap((frame, i) => frame.events?.includes('attack_hit') ? [i] : []), [5, 9]);
  assert.deepEqual(heroAtk.frames.flatMap((frame, i) => frame.hitbox ? [i] : []), [5, 6, 9, 10]);
  assert.deepEqual(heroAtk.frames[11].events, ['recover']);

  assert.equal(enemy.id, 'crypt_halberdier');
  assert.deepEqual(enemy.pivotPx, { x: 32, y: 54 });
  assert.deepEqual(
    enemy.clips.map(c => c.name),
    ['idle-right', 'run-right', 'attack-right', 'hurt-right', 'death-right'],
  );
  const enemyAtk = enemy.clips.find(c => c.name === 'attack-right')!;
  assert.ok(enemyAtk.frames[5].hitbox && enemyAtk.frames[5].events?.includes('attack_hit'));

  // 2. Terrain + 4 parallax layers + map + SHA-256 verification + ZIP signature
  assert.equal(res.zip.subarray(0, 4).readUInt32LE(0), 0x04034b50);
  const fileMap = new Map(res.files.map(e => [e.path, e.data]));
  for (const rel of [
    'tilesets/platformer_tiles/image.png',
    'tilesets/platformer_tiles/tileset.json',
    'tilesets/platformer_parallax/sky.png',
    'tilesets/platformer_parallax/far.png',
    'tilesets/platformer_parallax/mid.png',
    'tilesets/platformer_parallax/near.png',
    'map.json',
  ]) {
    assert.ok(res.manifest.fileHashes[rel], `Missing hash for ${rel}`);
  }

  for (const [rel, expectedSha] of Object.entries(res.manifest.fileHashes)) {
    const buf = fileMap.get(rel);
    assert.ok(buf && buf.length > 0, `Missing file entry ${rel}`);
    const actualSha = createHash('sha256').update(buf).digest('hex');
    assert.equal(actualSha, expectedSha, `SHA mismatch for ${rel}`);
  }

  const mapJson = JSON.parse(fileMap.get('map.json')!.toString('utf8'));
  assert.equal(mapJson.width, 24);
  assert.equal(mapJson.height, 12);
  assert.deepEqual(mapJson.layers.map((l: { name: string }) => l.name), ['Ground', 'Pillars', 'OneWay Ledges']);
});
