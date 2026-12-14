// node scripts/pack-motion.ts motion.json profile.json sheet.png|frames-dir NEW-DIR
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { encodeGif } from '../src/node/studio/gif.ts';
import { decodePng, encodePng } from '../src/node/studio/png.ts';
import { Img } from '../src/studio/raster.ts';
import { paletteLegend, gridToImg, imgToGrid } from '../src/workbench/pixel-grid.ts';
import { retarget, type Motion } from '../src/rig/retarget-motion.ts';

const [track, profile, source, out] = process.argv.slice(2);
if (!out || existsSync(out)) throw Error('Expected motion.json profile.json sheet.png|frames-dir NEW-DIR');
const load = (f:string) => JSON.parse(readFileSync(f,'utf8'));
const motion: Motion & {end:string} = load(track);
const actor = load(profile);
retarget(motion,actor,actor); // also validates input joints, order and duration
const [w,h]=motion.canvas;
const colors = new Set<string>(Object.values(actor.palette).flat() as string[]);
function png(f:string) {
  const raw=decodePng(readFileSync(f));
  const img=new Img(raw.w,raw.h);
  img.data.set(raw.data);
  return img;
}
const directory=statSync(source).isDirectory();
const sheet=directory ? new Img(w*motion.count,h) : png(source);
if (sheet.w!==w*motion.count || sheet.h!==h) throw Error('Sheet size mismatch: '+source);
const pad=(i:number)=>String(i).padStart(2,'0');
const used=new Set<number>();
const frames=motion.frames.map(({ms},i)=>{
  const label=motion.name+' frame '+(i+1);
  if (ms%10 || ms>655350) throw Error(label+' GIF ms must be representable');
  const img=directory ? png(join(source,pad(i)+'.png')) : new Img(w,h);
  if(img.w!==w || img.h!==h) throw Error(label+' native size');
  let visible=0;
  for(let y=0;y<h;y++) {
    const offset=y*sheet.w+i*w;
    if(directory)sheet.data.set(img.data.subarray(y*w,(y+1)*w),offset);
    else img.data.set(sheet.data.subarray(offset,offset+w),y*w);
  }
  for(const c of img.data) {
    if (c===0)continue;
    const hex='#'+(c>>>8).toString(16).padStart(6,'0');
    if((c&255)!==255 || !colors.has(hex)) throw Error(label+' alpha or palette '+hex);
    used.add(c);
    visible++;
  }
  if(!visible)throw Error(label+' empty');
  return {img,ms};
});
const legend=paletteLegend([...used]);
const hashes: Record<string,string>={};
const gif=encodeGif(frames,{loop:motion.end==='loop'});
mkdirSync(dirname(out),{recursive:true});
mkdirSync(out);
function emit(name:string,data:string|Buffer) {
  writeFileSync(join(out,name),data,{flag:'wx'});
  hashes[name]=createHash('sha256').update(data).digest('hex');
}
frames.forEach(({img},i)=>{
  const grid=imgToGrid(img,legend);
  const check=gridToImg(grid,legend);
  if(!img.data.every((v,j)=>v===check.data[j]))throw Error('Grid '+i);
  emit(pad(i)+'.txt',grid);
  emit(pad(i)+'.png',encodePng(img));
});
emit('clip.gif',gif);
emit('sheet.png',encodePng(sheet));
emit('durations.json',JSON.stringify(frames.map(f=>f.ms)));
emit('motion.json',JSON.stringify(motion,null,2));
emit('sha256.json',JSON.stringify(hashes,null,2));
console.log(out,motion.count,motion.duration,used.size);
