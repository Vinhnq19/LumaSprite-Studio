// Generate preview sequences without resampling or changing any key.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {Img} from '../../../src/studio/raster.ts'
import {encodeGif} from '../../../src/node/studio/gif.ts'
import {decodePng,encodePng} from '../../../src/node/studio/png.ts'
const path='out/review/forest-ranger-new/animation', hero='out/review/balanced-knight-03/library'
const png=f=>decodePng(fs.readFileSync(f+'.png'))
const frames=d=>JSON.parse(fs.readFileSync(d+'/durations.json')).map((ms,i)=>({ms,img:png(d+'/'+String(i).padStart(2,'0'))}))
for (const dir of [hero,path+'/auto',path+'/art']){
 const idle=frames(dir+'/Idle'),hurt=frames(dir+'/Hurt')
 fs.writeFileSync(dir+'/idle-hurt-idle.gif',encodeGif([...idle,...hurt,...idle],{loop:false}))
}
for(const n of ['Dash','Slide']){
 const dir='assets/characters/balanced-knight/media/'+n+'/'
 const [sheet,wind,dust]=['sheet','wind','dust'].map(f=>png(dir+f))
 const fx=new Img(sheet.w,sheet.h)
 for(let q=0;q<fx.data.length;q++)fx.data[q]=sheet.data[q]||dust.data[q]||wind.data[q]
 assert.deepEqual(fx.data,png('out/review/balanced-knight-03/finish-2/'+n+'/fx/sheet').data)
 fs.writeFileSync(hero+'/'+n+'/layers.png',encodePng(fx))
}
