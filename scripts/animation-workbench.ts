// Run from the Studio root. See docs/tasks/T14-workbench.md.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {decodePng,encodePng} from '../src/node/studio/png.ts';
import {Img} from '../src/studio/raster.ts';
import {replay,type Source} from '../src/workbench/animation-edit.ts';

const [cmd='build',path,dest]=process.argv.slice(2);
const root='out/review/forest-ranger-new';
const read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8'));
const sha=(p:string)=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const manifest=read('docs/tasks/T14-inputs.json');
const folders:Record<string,string>={Idle:'idle-r4/Idle',Run:'animation-r2/Run',Hurt:'animation/art/Hurt',HurtAuto:'animation/auto/Hurt'};
const all:Record<string,Source>={};
for(const [id,pin] of Object.entries(manifest) as [string,{sheet:string;motion:string}][]){
  const [actor,name]=id.split('/');
  const knight=actor==='Knight';
  const folder=knight?'assets/characters/balanced-knight/media/'+name:join(root,folders[name]||'t13/'+name);
  const sheet=join(folder,'sheet.png'),track=knight?'assets/animation-library/'+name+'.json':join(folder,'motion.json');
  if(sha(sheet)!==pin.sheet||sha(track)!==pin.motion) throw Error('Changed source: '+id);
  const motion=read(track), [w,h]=motion.canvas;
  const image=decodePng(fs.readFileSync(sheet));
  if(image.w!==w*motion.count||image.h!==h)throw Error('Invalid sheet '+id);
  const pixels=motion.frames.map((_:unknown,i:number)=>{
    const frame=new Img(w,h);
    for(let y=0;y<h;y++)frame.data.set(image.data.subarray(y*image.w+i*w,y*image.w+(i+1)*w),y*w);
    return Array.from(frame.data);
  });
  all[id]={id,hash:pin.sheet+':'+pin.motion,motion,pixels,palette:[...new Set(image.data)].filter(Boolean)};
}
if(cmd==='build'){
  const {build}=await import('vite');
  const result=await build({configFile:false,build:{write:false,lib:{entry:'studio/animation/editor.ts',name:'MotionDesk',formats:['iife']}}});
  const bundle=(Array.isArray(result)?result[0]:result).output[0].code;
  const html=fs.readFileSync('studio/animation/index.html','utf8')
    .replace('<!--data-->',()=>JSON.stringify(all).replaceAll('<','\\u003c'))
    .replace('<!--code-->',()=>bundle.replaceAll('</script','<\\/script'));
  fs.mkdirSync('out/review/t14',{recursive:true});
  fs.writeFileSync('out/review/t14/index.html',html);
  fs.writeFileSync('out/review/t14/sources.json',JSON.stringify(all));
  console.log('out/review/t14/index.html',Object.keys(all).length,'tracks');
}else if(cmd==='export'&&path&&dest){
  const draft=read(path);
  if(!Object.hasOwn(all,draft.id)||fs.existsSync(dest))throw Error('Unknown clip or output already exists');
  const {motion,pixels}=replay(all[draft.id],draft);
  const [w,h]=motion.canvas,sheet=new Img(w*motion.count,h);
  for(const [i,p] of pixels.entries())for(let y=0;y<h;y++)sheet.data.set(p.slice(y*w,(y+1)*w),y*sheet.w+i*w);
  const temp=fs.mkdtempSync('.cache/t14-');
  const png=join(temp,'sheet.png'),track=join(temp,'motion.json');
  fs.writeFileSync(png,encodePng(sheet));fs.writeFileSync(track,JSON.stringify(motion));
  const profile='assets/characters/'+(draft.id.startsWith('Knight/')?'balanced-knight':'forest-ranger')+'/profile.json';
  const result=spawnSync(process.execPath,['scripts/pack-motion.ts',track,profile,png,dest],{stdio:'inherit'});
  if(result.status!==0)throw result.error||Error('pack-motion failed');
  fs.writeFileSync(join(dest,'draft.json'),JSON.stringify(draft,null,2),{flag:'wx'});
  for(const f of [png,track])fs.unlinkSync(f);
  fs.rmdirSync(temp);
}else throw Error('Use build or export <draft.json> <new-directory>');
