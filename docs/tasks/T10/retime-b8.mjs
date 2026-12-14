import fs from 'node:fs'
import {decodePng} from '../../../src/node/studio/png.ts'
import {encodeGif} from '../../../src/node/studio/gif.ts'
// Run from a checkout with the approved B8 review. Refuse to overwrite an existing export.
process.chdir(import.meta.dirname+'/../../../out/review/balanced-knight-03')
const target=process.argv[2] || 'idle-final'
if(!/^idle-final(-[a-z0-9]+)?$/.test(target)) throw Error('Expected idle-final or idle-final-<suffix>')
fs.mkdirSync(target)
const input='../idle-8/',ms=JSON.parse(fs.readFileSync('idle-8/durations.json'))
process.chdir(target)
if(ms.length!==8||ms[0]!==1100)throw Error('Expected B8')
ms[0]=200
fs.writeFileSync('durations.json',JSON.stringify(ms))
const seq=ms.map((duration,i)=>{
 const f='0'+i+'.png'
 fs.copyFileSync(input+f,f)
 return {img:decodePng(fs.readFileSync(f)),ms:duration}
})
for(const f of ['sheet.png','singles.json'])fs.copyFileSync(input+f,f)
fs.writeFileSync('clip.gif',encodeGif(seq,{loop:true}))
let page=fs.readFileSync(input+'index.html','utf8')
function replace(a,b,t){let i=page.indexOf(a),j=page.indexOf(b,i+1);if(i<0||j<0)throw a;page=page.slice(0,i)+t+page.slice(j)}
replace('<nav>','<div class="bar">','<nav>LUMASPRITE · IDLE B8 <a href="../idle-8/index.html">Bản duyệt gốc</a></nav><h1>Balanced Knight · Nhịp thở liên tục</h1><p>Giữ tám hình đã duyệt. Khung đầu giảm từ 1.100 xuống 200 ms. Mỗi bản tự lặp đúng thời lượng. Khi xem chung, nút số theo bản mới.</p>')
replace('<section id="vote">','</main>','<section><h2>Đối chiếu lịch phát</h2><p>Bản cũ dài 2,5 giây. Bản mới dài 1,6 giây. Khung 2–8 và mối nối giữ nguyên hình. <a href="checks.json">Kiểm pixel và thời lượng</a></p></section>')
replace("$('save').onclick","Promise.all(data","")
replace('const data=','const $=', 'const data='+JSON.stringify(['../idle-8','.'].map((folder,i)=>({folder,ms:JSON.parse(fs.readFileSync(folder+'/durations.json')),uri:'data:image/png;base64,'+fs.readFileSync(folder+'/sheet.png').toString('base64'),label:i?'Mới · 1,6 giây':'Gốc · 2,5 giây'})))+'\n')
page=page.replaceAll('../idle-breath/Breath/','../idle-8/').replaceAll('Bản trước · 13 khung','Gốc · 2,5 giây').replaceAll('Cũ · 13 khung','Gốc · 2,5 giây').replaceAll('B8 · 8 khung','Mới · 1,6 giây')
new Function(page.match(/<script>(.*?)<\/script>/s)[1])
fs.writeFileSync('index.html',page)
