// node scripts/retarget-motion.ts motion.json source.json target.json output.json [guide.png]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { retarget, type Point } from '../src/rig/retarget-motion.ts';
import { Img } from '../src/studio/raster.ts';
import { encodePng } from '../src/node/studio/png.ts';

const [motion, from, to, out, guide] = process.argv.slice(2);
if (!out) throw Error('Expected motion.json source-profile.json target-profile.json out.json');
const read = (path: string) => JSON.parse(readFileSync(path,'utf8'));
const result = retarget(read(motion),read(from),read(to));
if (guide && (guide===out || existsSync(guide))) throw Error('Use a fresh guide path');
writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
if (guide) {
  const [w,h]=result.canvas;
  const img=new Img(result.frames.length*w,h);
  for (const {index,joints:p,contacts} of result.frames) {
    function segment([x,y]:Point,[u,v]:Point,color:number) {
      const n=Math.max(1,Math.ceil(Math.max(Math.abs(u-x),Math.abs(v-y))));
      for(let i=0;i<=n;i++)img.set(index*w+Math.round(x+(u-x)*i/n),Math.round(y+(v-y)*i/n),color);
    }
    for(const s of ['F','N']){
      const c=s==='N'?0x77ebffff:0xf6be71ff;
      segment(p.neck,p['elbow'+s],c);
      segment(p['elbow'+s],p['hand'+s],c);
      segment(p.hip,p['knee'+s],c);
      segment(p['knee'+s],p['foot'+s],c);
    }
    segment(p.hip,p.neck,0xeffffaff);
    segment(p.neck,p.head,0xeffffaff);
    for(const s of contacts)img.set(index*w+p['foot'+s][0],result.pivot[1],0x8aff7dff);
  }
  writeFileSync(guide,encodePng(img),{flag:'wx'});
}
console.log(result.name,result.count,result.duration,out);
