import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { checkArea, checkStage, floors, parseArea, type Area } from '../scripts/mistfen-layout.ts';

const smallArea = (): Area => ({
  id: 'area-99',
  name: 'Small',
  houses: [],
  grid: [...Array.from({ length: 11 }, () => '.'.repeat(24)), 'g'.repeat(24), 'g'.repeat(24)],
  things: [],
});

const put = (area: Area, y: number, x: number, chars: string): Area => {
  area.grid[y] = area.grid[y].slice(0, x) + chars + area.grid[y].slice(x + chars.length);
  return area;
};

const hasIssue = (area: Area, pattern: RegExp) => {
  const issues = checkArea(area);
  assert.ok(issues.some(issue => pattern.test(issue)), `expected ${pattern} in ${JSON.stringify(issues)}`);
};

test('T17: every mistfen area text file parses and passes checkArea', () => {
  const files = readdirSync('scripts/mistfen-areas').filter(file => file.endsWith('.txt')).sort();
  assert.ok(files.length > 0);
  const areas = files.map(file => parseArea(readFileSync(`scripts/mistfen-areas/${file}`, 'utf8')));
  areas.forEach((area, i) => assert.deepEqual(checkArea(area), [], files[i]));
  assert.deepEqual(checkStage(areas), []);
  assert.match(checkStage([areas[0]]).join(), /area-1\/boathouse: không có cửa area-2\/boathouse/);
  assert.match(checkStage([areas[0], areas[0]]).join(), /trùng mã khu/);
});

test('T17: parseArea reads options, handles CRLF and rejects bad lines', () => {
  const raw = readFileSync('scripts/mistfen-areas/area-1.txt', 'utf8');
  const area = parseArea(raw);
  const byId = (id: string) => area.things.find(t => t.id === id);

  assert.deepEqual(byId('ferryman'), {
    id: 'ferryman',
    asset: 'mistfen-ferryman',
    x: 312,
    y: 159,
    role: 'npc',
    range: 32,
    holds: { asset: 'mistfen-hand-lamp', point: 'hand' },
  });
  assert.deepEqual(byId('boathouse')?.to, { area: 'area-2', thing: 'boathouse' });
  assert.equal(byId('boathouse')?.key, 'mistfen-key');
  assert.equal(byId('bush')?.front, true);
  assert.equal(byId('bush')?.state, 'round');

  assert.deepEqual(parseArea(raw.replace(/\r?\n/g, '\r\n')), area);
  assert.deepEqual(parseArea(raw.replace(/\r?\n/g, '\n')), area);

  assert.throws(() => parseArea('id area-1\nbogus 1'), { name: 'Error', message: /Dòng 2/ });
  assert.throws(() => parseArea('id area-1\nthings\na bush 8 176 nope=1'), { name: 'Error', message: /Dòng 3/ });
  assert.throws(() => parseArea('id area-1\nthings\n\na bush 8 176 npc range=x'), { name: 'Error', message: /Dòng 4/ });
  assert.throws(() => parseArea('id area-1\nthings\na bush 8.5 176'), { name: 'Error', message: /Dòng 3/ });
});

test('T17: floors computes column heights and water gaps for area-1', () => {
  const area = parseArea(readFileSync('scripts/mistfen-areas/area-1.txt', 'utf8'));
  const col = floors(area);

  assert.equal(col.length, 51);
  assert.deepEqual(col[0], [176, 176]);
  assert.deepEqual(col[1], [168, 168]);
  assert.deepEqual(col[2], [160, 160]);
  assert.deepEqual(col[14], [176, 168]);
  assert.deepEqual(col[15], [168, 160]);
  assert.equal(col[23], null);
  assert.equal(col[24], null);
  assert.deepEqual(col[34], [168, 168]);
  assert.deepEqual(put(area, 10, 34, '34') && floors(area).slice(34, 36), [[160, 168], [168, 176]]);
});

test('T17: checkArea reports broken grids', () => {
  assert.deepEqual(checkArea(smallArea()), []);

  hasIssue(put(smallArea(), 10, 5, '?'), /ký tự lạ/);

  const shortRow = smallArea();
  shortRow.grid[1] = '.'.repeat(23);
  hasIssue(shortRow, /dài bằng nhau/);

  hasIssue(put(smallArea(), 10, 5, '1'), /dốc đi theo cặp 12 hoặc 34/);
  hasIssue(put(smallArea(), 9, 5, 'g'), /dưới đất phải là đất/);
  hasIssue(put(smallArea(), 11, 5, '='), /bến cần ít nhất hai ô/);
  hasIssue(put(smallArea(), 11, 5, '+='), /cọc không đặt ở đầu bến/);

  const water4 = put(put(smallArea(), 11, 5, '~~~~'), 12, 5, 'wwww');
  hasIssue(water4, /nước rộng 64 px, tối đa 48/);
  const water3 = put(put(smallArea(), 11, 5, '~~~'), 12, 5, 'www');
  assert.deepEqual(checkArea(water3), []);
  // Ground under deep water is its bed, not a way across; ground right under the surface is.
  const raised = (cells: string) => { const a = smallArea(); for (const y of [9, 10]) put(a, y, 0, 'g'.repeat(24)); return put(put(a, 9, 5, '~~~~'), 10, 5, cells); };
  hasIssue(raised('wwww'), /nước rộng 64 px/);
  const wade = smallArea();
  put(put(put(wade, 10, 0, 'g'.repeat(5) + '34'), 10, 7, '~'.repeat(6)), 10, 13, '12' + 'g'.repeat(9));
  assert.deepEqual(checkArea(wade), [], 'six columns of shallow water are walked through');

  hasIssue(put(smallArea(), 10, 5, 'g'), /cao lệch 16/);
  hasIssue(put(smallArea(), 11, 5, 'w'), /trên nước sâu phải là nước hoặc mặt nước/);
});

test('T17: checkArea reports misplaced things', () => {
  const offFloor = smallArea();
  offFloor.things = [{ id: 'barrel', asset: 'barrel', x: 64, y: 170 }];
  hasIssue(offFloor, /chân ở y 170 nhưng sàn ở y 176/);

  const overWater = put(put(smallArea(), 11, 5, '~~'), 12, 5, 'ww');
  overWater.things = [{ id: 'barrel', asset: 'barrel', x: 88, y: 176 }];
  hasIssue(overWater, /bên dưới là nước sâu/);

  const duplicate = smallArea();
  duplicate.things = [
    { id: 'coin', asset: 'mistfen-coin', x: 32, y: 176 },
    { id: 'coin', asset: 'mistfen-coin', x: 64, y: 176 },
  ];
  hasIssue(duplicate, /trùng mã/);

  const keyNoTo = smallArea();
  keyNoTo.things = [{ id: 'door', asset: 'door', x: 64, y: 176, key: 'mistfen-key' }];
  hasIssue(keyNoTo, /có chìa mà không dẫn tới đâu/);

  const rangeNoRole = smallArea();
  rangeNoRole.things = [{ id: 'barrel', asset: 'barrel', x: 64, y: 176, range: 16 }];
  hasIssue(rangeNoRole, /chỉ npc và creature có range và holds/);

  const npcStep = put(smallArea(), 10, 10, '-');
  npcStep.things = [{ id: 'npc', asset: 'mistfen-ferryman', x: 144, y: 175, role: 'npc', range: 24 }];
  hasIssue(npcStep, /cần sàn phẳng ở y 176/);

  const npcDoor = smallArea();
  npcDoor.things = [{ id: 'npc', asset: 'mistfen-ferryman', x: 144, y: 175, role: 'npc', to: { area: 'area-2', thing: 'door' } }];
  hasIssue(npcDoor, /nhân vật không làm cửa được/);
  assert.throws(() => parseArea(`id area-1\nthings\na toad 8 175 creature range=${'9'.repeat(400)}`), /Dòng 3/);

  const badBoatY = put(put(smallArea(), 11, 5, '~~'), 12, 5, 'ww');
  badBoatY.things = [{ id: 'boat', asset: 'mistfen-ferry-boat', x: 88, y: 186 }];
  hasIssue(badBoatY, /cần nổi trên mặt nước, y = hàng × 16 \+ 11/);

  const boatOnLand = smallArea();
  boatOnLand.things = [{ id: 'boat', asset: 'mistfen-ferry-boat', x: 32, y: 187 }];
  hasIssue(boatOnLand, /cần nổi trên mặt nước, y = hàng × 16 \+ 11/);

  const goodBoat = put(put(smallArea(), 11, 5, '~~'), 12, 5, 'ww');
  goodBoat.things = [{ id: 'boat', asset: 'mistfen-ferry-boat', x: 88, y: 187 }];
  assert.deepEqual(checkArea(goodBoat), []);

  const tooMany = smallArea();
  tooMany.things = Array.from({ length: 33 }, (_, i) => ({ id: `coin-${i}`, asset: 'mistfen-coin', x: i * 10, y: 176 }));
  hasIssue(tooMany, /Có 33 vật, tối đa 32/);
});

test('T17A3: a slope may not run down into a higher step', () => {
  hasIssue(put(put(smallArea(), 10, 4, 'gg34'), 10, 8, '-'), /Cột 7 sang 8: chân dốc/);
  hasIssue(put(put(smallArea(), 10, 4, '-'), 10, 5, '12gg'), /Cột 4 sang 5: chân dốc/);
  assert.deepEqual(checkArea(put(smallArea(), 10, 4, '-.12gg34.-')), []);
});
