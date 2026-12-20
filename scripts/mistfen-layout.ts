// T17: reads and checks the text files in scripts/mistfen-areas/. No pictures, no project. mistfen-areas.ts builds from the result.
//   node scripts/mistfen-layout.ts scripts/mistfen-areas/area-2.txt
//
// The grid is 13 rows of 16 px, one character per cell:
//   .  nothing          g  grass ground       m  mud ground        t  grass tuft (one above ground)
//   12 slope up to the right (low, high)      34 slope down to the right (high, low). Ground lies in the cell below and gives the surface.
//   -  half step, 8 px high, ground in the cell below
//   ~  water surface    w  deep water under it. ~ right above ground is shallow: one can walk there.
//   =  dock over water  +  the same with a post, never at the end of a dock. A dock has at least two cells.
// `house 5 X` is 12 cells wide and `house 6 X` is 14; X is the left step. The floor is at y 160, the steps at 168, the ground on both sides is row 11 (y 176).
// Under a house the cells between the two steps are ~ in row 11 and w in row 12.
// `things`: id, asset, x, y (the foot; an actor stands 1 px higher), then options.
import { readFileSync } from 'node:fs';
import { productionLimits, type ActorRole } from '../src/studio/production.ts';

export const ROWS = 13, N = 16, MaxGap = 48, HouseWidth = { 5: 12, 6: 14 } as const, HouseFloor = 160;
export const GROUND = 'gm', SLOPE = '1234', WATER = '~=+';
export interface Thing {
  id: string; asset: string; x: number; y: number; state?: string; front?: boolean; role?: ActorRole; range?: number;
  holds?: { asset: string; point: string }; to?: { area: string; thing: string }; key?: string;
}
export interface Area { id: string; name: string; houses: { kind: 5 | 6; x: number }[]; grid: string[]; things: Thing[] }

export function parseArea(text: string): Area {
  const area: Area = { id: '', name: '', houses: [], grid: [], things: [] };
  let part = '';
  text.split(/\r?\n/).forEach((raw, n) => {
    const line = raw.trimEnd(), fail = (why: string): never => { throw Error(`Dòng ${n + 1}: ${why}`); };
    if (!line || line.startsWith('#')) return;
    if (line === 'grid' || line === 'things') { part = line; return; }
    if (part === 'grid') { area.grid.push(line); return; }
    const words = line.split(/\s+/);
    if (part === '') {
      if (words[0] === 'id') area.id = words[1] ?? '';
      else if (words[0] === 'name') area.name = line.slice(5).trim();
      else if (words[0] === 'house') {
        const kind = Number(words[1]), x = Number(words[2]);
        if ((kind !== 5 && kind !== 6) || !Number.isInteger(x)) fail('nhà cần kiểu 5 hoặc 6 và cột bên trái.');
        area.houses.push({ kind: kind as 5 | 6, x });
      } else fail(`không hiểu “${words[0]}”.`);
      return;
    }
    const [id, asset, x, y, ...options] = words, thing: Thing = { id, asset, x: Number(x), y: Number(y) };
    if (!Number.isInteger(thing.x) || !Number.isInteger(thing.y)) fail('x và y cần là số nguyên.');
    for (const option of options) {
      const [key, value = ''] = option.split('='), [a, b] = value.split(/[@/]/);
      if (key === 'front') thing.front = true;
      else if (key === 'npc' || key === 'creature') thing.role = key;
      else if (key === 'state' && value) thing.state = value;
      else if (key === 'range' && /^\d{1,4}$/.test(value)) thing.range = Number(value);
      else if (key === 'key' && value) thing.key = value;
      else if (key === 'holds' && a && b) thing.holds = { asset: a, point: b };
      else if (key === 'to' && a && b) thing.to = { area: a, thing: b };
      else fail(`không hiểu lựa chọn “${option}”.`);
    }
    area.things.push(thing);
  });
  return area;
}

/** Height of the floor in px from the top, at the left and right edge of every column; null over deep water. */
export function floors({ grid, houses }: Area): ([number, number] | null)[] {
  return Array.from(grid[0], (_, x) => {
    const house = houses.find(h => x >= h.x && x < h.x + HouseWidth[h.kind]);
    if (house) { const y = HouseFloor + (x === house.x || x === house.x + HouseWidth[house.kind] - 1 ? 8 : 0); return [y, y]; }
    for (let y = 0; y < ROWS; y++) {
      const c = grid[y][x], top = y * N;
      if ((GROUND + '=+').includes(c)) return [top, top];
      if (c === 'w') return null; // ground further down is the bed of deep water
      if (c === '-') return [top + 8, top + 8];
      if (c === '1' || c === '4') return c === '1' ? [top + 16, top + 8] : [top + 8, top + 16];
      if (c === '2' || c === '3') return c === '2' ? [top + 8, top] : [top, top + 8];
    }
    return null;
  });
}

/** Everything that would break the picture or leave the player stuck. An empty list: the area can be built and walked from end to end. */
export function checkArea(area: Area): string[] {
  const { grid, houses, things } = area, issues: string[] = [], W = grid[0]?.length ?? 0, at = (x: number, y: number) => grid[y]?.[x] ?? ' ';
  if (!/^area-\d+$/.test(area.id) || !area.name) issues.push('Thiếu id dạng area-N hoặc name.');
  if (grid.length !== ROWS || grid.some(r => r.length !== W)) return [...issues, `Lưới cần đúng ${ROWS} hàng dài bằng nhau, hiện có ${grid.length} hàng dài ${[...new Set(grid.map(r => r.length))].join(', ')}.`];
  const widest = productionLimits.sceneSide / N;
  if (W < 20 || W > widest) return [...issues, `Lưới rộng ${W} cột, cần từ 20 tới ${widest}.`];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < W; x++) {
    const c = at(x, y), below = at(x, y + 1), dock = (v: number) => '=+'.includes(at(v, y)), last = y === ROWS - 1;
    const say = (why: string) => issues.push(`Cột ${x}, hàng ${y} “${c}”: ${why}`);
    if (!'.gm1234-t~w=+'.includes(c)) { say('ký tự lạ.'); continue; }
    if (GROUND.includes(c) && !last && !GROUND.includes(below)) say('dưới đất phải là đất.');
    if ((SLOPE + '-t').includes(c) && !GROUND.includes(below)) say('bên dưới phải là đất.');
    if (c === '1' && at(x + 1, y) !== '2' || c === '2' && at(x - 1, y) !== '1' || c === '3' && at(x + 1, y) !== '4' || c === '4' && at(x - 1, y) !== '3') say('dốc đi theo cặp 12 hoặc 34.');
    if (c === 'w' && !(WATER + 'w').includes(at(x, y - 1))) say('trên nước sâu phải là nước hoặc mặt nước.');
    if (WATER.includes(c) && (last || !(GROUND + 'w').includes(below))) say('dưới mặt nước phải là nước sâu hoặc đất.');
    if (c === 'w' && !last && !(GROUND + 'w').includes(below)) say('dưới nước sâu phải là nước sâu hoặc đất.');
    if (dock(x) && !dock(x - 1) && !dock(x + 1)) say('bến cần ít nhất hai ô.');
    if (c === '+' && (!dock(x - 1) || !dock(x + 1))) say('cọc không đặt ở đầu bến.');
  }
  for (const h of houses) {
    const end = h.x + HouseWidth[h.kind] - 1, name = `Nhà ${h.kind} ở cột ${h.x}`;
    if (h.x < 1 || end > W - 2) { issues.push(`${name}: cần còn ít nhất một cột đất mỗi bên.`); continue; }
    for (const x of [h.x - 1, h.x, end, end + 1]) if (!GROUND.includes(at(x, 11)) || GROUND.includes(at(x, 10))) issues.push(`${name}: cột ${x} cần mặt đất ở hàng 11.`);
    for (let x = h.x + 1; x < end; x++) if (at(x, 11) !== '~' || at(x, 12) !== 'w' || grid.slice(0, 11).some(r => r[x] !== '.')) issues.push(`${name}: cột ${x} cần trống tới hàng 10, “~” ở hàng 11 và “w” ở hàng 12.`);
    if (houses.some(other => other !== h && other.x >= h.x && other.x <= end)) issues.push(`${name}: chồng lên nhà khác.`);
  }
  if (issues.length) return issues;

  const floor = floors(area);
  if (!floor[0] || !floor[W - 1]) issues.push('Hai đầu khu phải là chỗ đứng được.');
  let last = -1;
  floor.forEach((f, x) => {
    if (!f) return;
    const before = floor[last], gap = (x - last - 1) * N;
    if (before && Math.abs(f[0] - before[1]) > 8) issues.push(`Cột ${last} sang ${x}: cao lệch ${Math.abs(f[0] - before[1])} px, tối đa 8.`);
    // Between a slope and a higher step the body touches both and has no room to stand up (T17A3).
    if (before && gap === 0 && (before[1] > before[0] && f[0] < before[1] || f[0] > f[1] && before[1] < f[0])) issues.push(`Cột ${last} sang ${x}: chân dốc chạm ngay bậc cao hơn, Ranger kẹt ở đó. Chừa một cột phẳng hoặc dùng “-”.`);
    if (before && gap > MaxGap) issues.push(`Cột ${last + 1} tới ${x - 1}: nước rộng ${gap} px, tối đa ${MaxGap}.`);
    last = x;
  });
  if (things.length > productionLimits.scenePlacements) issues.push(`Có ${things.length} vật, tối đa ${productionLimits.scenePlacements}.`);
  const under = (x: number) => { const f = floor[Math.floor(x / N)]; return f ? f[0] + (f[1] - f[0]) * (x % N) / N : null; };
  things.forEach((t, i) => {
    const say = (why: string) => issues.push(`${t.id}: ${why}`);
    if (things.findIndex(o => o.id === t.id) !== i) say('trùng mã.');
    if (t.x < 0 || t.x >= W * N || t.y < 0 || t.y > ROWS * N) { say('nằm ngoài khu.'); return; }
    if (t.key && !t.to) say('có chìa mà không dẫn tới đâu.');
    if (t.role && t.to) say('nhân vật không làm cửa được.');
    if (!t.role && (t.range !== undefined || t.holds)) say('chỉ npc và creature có range và holds.');
    if (t.role) {
      const from = t.x - (t.range ?? 0) - 8, to = t.x + (t.range ?? 0) + 8;
      for (let x = from; x <= to; x++) if (under(x) !== t.y + 1) { say(`cần sàn phẳng ở y ${t.y + 1} từ x ${from} tới ${to}.`); break; }
    } else if (t.asset === 'mistfen-ferry-boat') {
      if (!WATER.includes(at(Math.floor(t.x / N), Math.floor(t.y / N))) || t.y % N !== 11) say('cần nổi trên mặt nước, y = hàng × 16 + 11.');
    } else if (under(t.x) !== t.y && !(t.asset === 'lamp' && t.y === 144 && houses.some(h => h.kind === 5 && t.x === h.x * N + 152))) {
      say(`chân ở y ${t.y} nhưng ${under(t.x) === null ? 'bên dưới là nước sâu' : `sàn ở y ${under(t.x)}`}.`); // the lamp of house 5 stands on its landing
    }
  });
  return issues;
}

/** What only shows with all areas side by side: every door leads to a thing that stands in another area. */
export function checkStage(areas: Area[]): string[] {
  return areas.flatMap((area, i) => [...areas.findIndex(a => a.id === area.id) === i ? [] : [`${area.id}: trùng mã khu.`],
    ...area.things.flatMap(t => {
      const target = t.to && areas.find(a => a.id === t.to!.area)?.things.find(o => o.id === t.to!.thing);
      return !t.to || target && !target.role && t.to.area !== area.id ? [] : [`${area.id}/${t.id}: không có cửa ${t.to.area}/${t.to.thing} ở khu khác.`];
    })]);
}

if (import.meta.main) for (const file of process.argv.slice(2)) {
  const area = parseArea(readFileSync(file, 'utf8')), issues = checkArea(area);
  console.log(issues.length ? issues.join('\n') : `${area.id}: đạt, ${area.grid[0].length} cột, ${area.things.length} vật.`);
  if (issues.length) process.exitCode = 1;
}
