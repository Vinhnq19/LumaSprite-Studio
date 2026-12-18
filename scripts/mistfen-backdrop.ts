// T16D step 2: Mistfen backdrop review. Reads the cleaned layer PNGs in .cache/t16d/layers/px/,
// cuts each to a seamless 16 px multiple, makes the night colours, fog, rain and water frames,
// and writes a local review page. Nothing here enters a project until the owner approves the look.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { Img, channels, pack } from '../src/studio/raster.ts';
import { decodePng, encodePng } from '../src/node/studio/png.ts';
import { mistfenPieces } from './mistfen-art.ts';
import { housePalette } from '../src/studio/mistfen-props.ts';

const SRC = '.cache/t16d/layers/px/', OUT = 'out/review/t16d/step2/', H = 208, N = 16;
const LAYERS = [
  { name: 'sky', factor: 0 },
  { name: 'far', factor: 0.2 },
  { name: 'mid', factor: 0.45 },
  { name: 'near', factor: 0.7 },
] as const;
assert(!(process.argv.includes('--final') && process.argv.includes('--partial')), '--final và --partial không đi cùng nhau');
mkdirSync(OUT, { recursive: true });
const urls: Record<string, string> = {};
const report: string[] = [];
const load = (path: string) => { const p = decodePng(readFileSync(path)); return new Img(p.w, p.h, p.data); };
function png(name: string, img: Img) {
  const bytes = encodePng(img);
  writeFileSync(OUT + name + '.png', bytes);
  urls[name] = 'data:image/png;base64,' + bytes.toString('base64');
}
const opaque = (p: number) => (p & 255) !== 0;

/** Same pixels with the window starting at column `from`, `w` wide; rows bottom-aligned into H. */
function cut(img: Img, from: number, w: number, fillTop: boolean): Img {
  const out = new Img(w, H), dy = H - img.h;
  for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) {
    const sy = y - dy;
    out.set(x, y, sy >= 0 ? img.get(from + x, sy) : fillTop ? img.get(from + x, 0) : 0);
  }
  return out;
}

/** Window whose wrap joins two columns that sat side by side in the source, so the seam is a real neighbour pair.
 * shortcut: rows that still differ at the seam are reported, not fixed; fix them on the grid once the layer art is approved. */
export function seamlessWindow(img: Img): { from: number; w: number; mismatch: number } {
  const w = Math.floor((img.w - 1) / N) * N;
  assert(w >= N, 'Lớp quá hẹp để lặp');
  let best = { from: 0, w, mismatch: Infinity };
  for (let from = 0; from + w < img.w; from++) {
    let mismatch = 0;
    for (let y = 0; y < img.h; y++) if (img.get(from, y) !== img.get(from + w, y)) mismatch++;
    if (mismatch < best.mismatch) best = { from, w, mismatch };
  }
  return best;
}

// Night: every colour pulled toward a cold dark blue. Only the light ramp of windows and lamps keeps its colour;
// brass highlights (o, i) are not lights and darken like the rest.
const NIGHT_BASE = [10, 18, 34];
const LIGHTS = new Set(['H', 'G', 'F', 'E'].map(k => housePalette[k]));
export const isWarm = (p: number) => LIGHTS.has(p);
export function nightColour(p: number, keep = 0.45): number {
  if (!opaque(p) || isWarm(p)) return p;
  const c = channels(p);
  return pack(...(NIGHT_BASE.map((base, i) => Math.round(c[i] * keep + base * (1 - keep))) as [number, number, number]), c[3]);
}
// One map for every asset, as the plan's nightPalette: the same day colour always gets the same night colour.
const night = (img: Img) => new Img(img.w, img.h, img.data.map(p => nightColour(p)));
const colours = (img: Img) => new Set([...img.data].filter(opaque)).size;

// Fog: flat translucent bands with a slow wavy top, 2 tones. Width 320 so it wraps on its own.
function fog(top: number, depth: number, phase: number): Img {
  const img = new Img(320, H), light = pack(196, 210, 214, 110), dim = pack(176, 194, 202, 70);
  for (let x = 0; x < 320; x++) {
    const a = 2 * Math.PI * x / 320;
    const edge = Math.round(top + 3 * Math.sin(2 * a + phase) + 2 * Math.sin(5 * a + phase * 2));
    for (let y = edge; y < edge + depth; y++) img.set(x, y, y < edge + 2 ? light : dim);
  }
  return img;
}

// Rain: 1 px streaks, 3 px long, falling 4 px a frame on a 64 px tile; 4 frames loop (16 px drop).
function rain(frame: number): Img {
  const img = new Img(64, 64), c = pack(170, 190, 200, 150);
  const drops = [[3, 5], [17, 40], [29, 12], [41, 55], [52, 27], [60, 2], [9, 33], [35, 22], [24, 58], [47, 8]];
  // Head falls 16 px a frame, tail leans one column per pixel; 4 × 16 = 64 closes the loop.
  for (const [x0, y0] of drops) for (let k = 0; k < 3; k++) img.set((x0 + k) % 64, (y0 + frame * 16 - k + 64) % 64, c);
  return img;
}

// Water: four frames from the T16B tiles. Only the ripple rows shift, wrapping inside the tile,
// so identical neighbours stay joined. Bank and shore tiles keep their foam still.
const MOVING: Record<string, Record<number, number>> = {
  // Surface grids start at row 11 (mistfen-art.ts `line`), so the ripples are rows 11 and 12.
  'water-top': { 11: 1, 12: -1 }, 'water-top-b': { 11: 1, 12: -1 },
  'water-body': { 4: 1, 11: 1 }, 'water-deep': { 5: -1, 13: -1 },
};
function waterFrames() {
  const tiles = mistfenPieces().filter(p => p.name.startsWith('water'));
  return [0, 1, 2, 3].map(f => {
    const strip = new Img(tiles.length * N, N);
    tiles.forEach((t, i) => {
      const rows = MOVING[t.name] ?? {};
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const dir = rows[y] ?? 0;
        strip.set(i * N + x, y, t.img.get((x - dir * 4 * f + 4 * N) % N, y));
      }
    });
    return { strip, names: tiles.map(t => t.name) };
  });
}

// Foreground for the review only: both T16C houses side by side with their door, chest and lamp,
// the characters left out and the baked sky removed.
function foreground(): Img {
  const sky = load('out/review/t16c/mistfen.png'), out = new Img(640, H);
  const skyColours = new Set(sky.data), houseColours = Object.values(housePalette);
  // Removing pixels equal to the sky is exact only while no house or terrain colour is also a sky colour.
  assert(!houseColours.some(c => skyColours.has(c)), 'Màu nhà trùng màu trời, không tách được tiền cảnh');
  for (const [i, r] of [5, 6].entries()) {
    const scene = load(`out/review/t16c/scene${r}.png`), over = load(`out/review/t16c/over${r}.png`);
    const preview = load(`out/review/t16c/preview${r}.png`), actors = load(`out/review/t16c/actors${r}.png`);
    for (let y = 0; y < H; y++) for (let x = 0; x < 320; x++) {
      const o = over.get(x, y);
      const p = !opaque(actors.get(x, y)) ? preview.get(x, y) : opaque(o) ? o : scene.get(x, y);
      out.set(i * 320 + x, y, p === sky.get(x, y) ? 0 : p);
    }
  }
  return out;
}

const meta: { name: string; factor: number; w: number }[] = [];
for (const { name, factor } of LAYERS) {
  const path = SRC + name + '.png';
  if (!existsSync(path)) {
    if (!process.argv.includes('--partial')) throw new Error(`Thiếu lớp ${path}. Dùng --partial để dựng trang thiếu lớp.`);
    report.push(`${name}: THIẾU ${path}`);
    continue;
  }
  const src = load(path);
  // The generated sky is only ~190 px on its own grid, so it repeats like the other layers; a factor 0 layer
  // shows its seam at a fixed place, which the review's seam strip and the --final gate check.
  const win = seamlessWindow(src);
  // Rows padded above a short sky copy source row 0, so a row-0 mismatch repeats on every padded row.
  if (name === 'sky' && src.h < H && src.get(win.from, 0) !== src.get(win.from + win.w, 0)) win.mismatch += H - src.h;
  if (process.argv.includes('--final')) assert.equal(win.mismatch, 0, `${name}: mối nối còn ${win.mismatch} pixel khác`);
  const day = cut(src, win.from, win.w, name === 'sky');
  png(name + '_day', day);
  png(name + '_night', night(day));
  meta.push({ name, factor, w: win.w });
  report.push(`${name}: nguồn ${src.w}×${src.h}, lặp ${win.w} px từ cột ${win.from}, ${win.mismatch}/${name === 'sky' ? H : src.h} pixel khác ở mối nối, ${colours(day)} màu`);
}
for (const [name, img] of [['fog_far', fog(112, 12, 0)], ['fog_mid', fog(136, 10, 1.7)], ...[0, 1, 2, 3].map(f => ['rain' + f, rain(f)] as const)] as const) {
  png(name + '_day', img);
  png(name + '_night', night(img));
}
const water = waterFrames();
water.forEach((w, f) => { png('water' + f, w.strip); png('water_night' + f, night(w.strip)); });
const fg = foreground();
png('fg_day', fg);
png('fg_night', night(fg));
report.push(`nước: ${water[0].names.join(', ')}`);
writeFileSync(OUT + 'report.txt', report.join('\n') + '\n');

const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>T16D · Nền Mistfen bước 2</title>
<style>body{margin:0;padding:20px;background:#15191e;color:#dde3e6;font:15px/1.5 system-ui,sans-serif}
canvas{image-rendering:pixelated;border:1px solid #2c333a;display:block;margin:8px 0}button{font:inherit;margin:0 6px 6px 0;padding:4px 10px}
p{color:#a9b3b8;max-width:80ch}pre{color:#a9b3b8}</style></head><body>
<h1 style="font-size:20px">T16D · Nền Mistfen hướng A · bản xem bước 2</h1>
<p>Camera 320×208 cuộn qua hai màn hình (hai căn T16C đặt cạnh nhau, chỉ để xem nền). Lớp: trời 0, xa 0,2, sương 0,3, giữa 0,45, sương 0,6, gần 0,7, rồi địa hình. Sương luôn sau nhân vật, mưa trước. Đêm là bảng đổi màu, màu ấm giữ nguyên. Đây chưa phải bản Studio hay Unity. Tiền cảnh lấy từ ảnh xem T16C đã bỏ nhân vật, nên chỗ nhân vật từng đứng có thể thiếu một phần đạo cụ.</p>
<div><button id="t">Ngày/Đêm</button><button id="r">Mưa</button><button id="f">Sương</button><button id="a">Tự cuộn</button><button id="z">1× / 3×</button><button id="p">Dừng thời gian</button>
<input id="x" type="range" min="0" max="320" value="0" style="width:320px"></div>
<canvas id="c" width="320" height="208"></canvas>
<h2 style="font-size:16px">Mối nối từng lớp (hai bản đặt cạnh nhau, mối nối ở vạch đỏ, phóng 3×)</h2><div id="s"></div>
<h2 style="font-size:16px">Nước động (4 khung, 250 ms, phóng 4×)</h2><canvas id="w"></canvas>
<h2 style="font-size:16px">Ảnh mẫu để so (ngày: ảnh A Owner chọn, đêm: ảnh Codex tạo từ A)</h2>
<img src="../A.png" style="width:624px;image-rendering:auto"> <img src="../A-night.png" style="width:624px;image-rendering:auto">
<pre>${report.join('\n')}</pre>
<script>
const U=${JSON.stringify(urls)},L=${JSON.stringify(meta)};const I={};for(const k in U){const i=new Image();i.src=U[k];I[k]=i}
let night=false,rainOn=false,fogOn=true,auto=true,zoom=3,cam=0,dir=1,paused=false,clock=0,last=0;const c=document.getElementById('c'),g=c.getContext('2d'),x=document.getElementById('x');
const W=document.getElementById('w'),wg=W.getContext('2d');
function size(){c.style.width=320*zoom+'px';c.style.height=208*zoom+'px'}size();
document.getElementById('t').onclick=()=>night=!night;document.getElementById('r').onclick=()=>rainOn=!rainOn;
document.getElementById('f').onclick=()=>fogOn=!fogOn;document.getElementById('a').onclick=()=>auto=!auto;
document.getElementById('p').onclick=()=>paused=!paused;document.getElementById('z').onclick=()=>{zoom=zoom===3?1:3;size()};x.oninput=()=>{auto=false;cam=+x.value};
function tile(img,off,y){if(!img.width)return;const w=img.width;let s=-(((Math.floor(off)%w)+w)%w);for(;s<320;s+=w)g.drawImage(img,s,y)}
function frame(now){if(!paused)clock+=now-last;last=now;const t=clock;if(auto&&!paused){cam+=dir*0.5;if(cam>=320||cam<=0)dir=-dir;cam=Math.max(0,Math.min(320,cam));x.value=cam}
const v=night?'_night':'_day';g.clearRect(0,0,320,208);
for(const l of L){tile(I[l.name+v],Math.round(cam*l.factor),0);
if(fogOn&&l.name==='far')tile(I['fog_far'+v],Math.round(cam*0.3+t*0.003),0);if(fogOn&&l.name==='mid')tile(I['fog_mid'+v],Math.round(cam*0.6+t*0.006),0)}
g.drawImage(I['fg'+v],-Math.round(cam),0);
if(rainOn){const r=I['rain'+(Math.floor(t/80)%4)+v];for(let yy=0;yy<208;yy+=64)tile(r,Math.round(cam),yy)}
const wf=Math.floor(t/250)%4,ws=I[(night?'water_night':'water')+wf];if(ws.width){W.width=ws.width*2;W.height=16;W.style.width=ws.width*8+'px';W.style.height='64px';
wg.imageSmoothingEnabled=false;wg.drawImage(ws,0,0);wg.drawImage(ws,ws.width,0)}
requestAnimationFrame(frame)}requestAnimationFrame(n=>{last=n;frame(n)});
function seams(){const box=document.getElementById('s');box.innerHTML='';const v=night?'_night':'_day';for(const l of L){const im=I[l.name+v];
const cv=document.createElement('canvas'),w=Math.min(im.width,160);cv.width=2*w;cv.height=208;cv.style.width=6*w+'px';cv.style.height='624px';
const q=cv.getContext('2d');q.drawImage(im,im.width-w,0,w,208,0,0,w,208);q.drawImage(im,0,0,w,208,w,0,w,208);q.fillStyle='red';q.fillRect(w,0,1,2);q.fillRect(w,206,1,2);
const cap=document.createElement('div');cap.textContent=l.name+' · rộng '+im.width+' px';box.append(cap,cv)}}
Promise.all(Object.values(I).map(i=>i.decode())).then(seams);document.getElementById('t').addEventListener('click',()=>setTimeout(seams,0));
</script></body></html>`;
writeFileSync(OUT + 'index.html', html);
console.log(report.join('\n'));
