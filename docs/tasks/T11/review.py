"""Build the two offline review pages, embedding every playback frame."""
from pathlib import Path
import json
import base64

root=Path('out/review')
hero=root/'balanced-knight-03/library'
ranger=root/'forest-ranger-new/animation'
src=Path('.cache/sprites/forest-ranger-new/animation')
def read(f):
    return json.loads(f.read_text(encoding='utf8'))
def image(f):
    return 'data:image/png;base64,'+base64.b64encode(f.read_bytes()).decode()
def collect(dir,keys):
    data={}
    for key in keys:
        folder=dir/key
        track=read(folder/'motion.json')
        data[key]=dict(sheet=image(folder/'sheet.png'),keys=track['frames'],w=track['canvas'][0],
                       end=track['end'],qa=read(folder/'checks.json'),duration=track['duration'])
        if (folder/'layers.png').exists():
            data[key]['layers']=image(folder/'layers.png')
    return data

css="""
*{box-sizing:border-box}body{margin:0;font:15px/1.55 'Segoe UI',sans-serif;background:#0c1319;color:#eff4f1;--accent:#9ee1af;--stage:#223141;--edge:#2c3e4f}
body.hero{--accent:#ffcb80}main{max-width:1160px;padding:20px 4vw 56px;margin:auto}
nav,.bar,.tools,.row,header,.label{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
nav,.label,header{justify-content:space-between}nav{padding-bottom:14px;border-bottom:1px solid var(--edge)}
small,.num,nav span{font:600 12px/1.6 Consolas,monospace;letter-spacing:1px;text-transform:uppercase;color:var(--accent)}
a,b{color:var(--accent)}h1{font-size:clamp(30px,4vw,46px);line-height:1.12;margin:20px 0 6px;letter-spacing:-1.1px}h2{font-size:21px;margin:22px 0 8px}p{color:#bfced5;margin:7px 0 12px}
button,select,textarea{background:#1a2834;color:#e5eee9;border:1px solid #3c5262;padding:8px 12px;border-radius:8px;font:inherit;cursor:pointer}
input{accent-color:var(--accent);vertical-align:middle}button:hover,.active{border-color:var(--accent);color:var(--accent)}button.main,.active.main{color:#0e2422;background:var(--accent);font-weight:650}
.bar{gap:6px;margin-top:15px}.tools{gap:8px;margin:13px 0}#track{width:100%;display:block;margin:0}#zoom{max-width:95px}
.card,figure,details{border:1px solid var(--edge);background:#14202a;border-radius:13px;margin:0;min-width:0;overflow:hidden}
.card,details{padding:15px;margin:14px 0}.label{padding:10px 14px}summary{cursor:pointer;font-weight:600}
#screens{display:grid;gap:12px;grid-template-columns:repeat(2,minmax(0,1fr))}.hero #screens{grid-template-columns:1fr}
.stage{display:flex;overflow:auto;background:var(--stage);min-height:170px;align-items:center}
.stage>div{margin:auto;flex:none;position:relative}canvas,img{image-rendering:pixelated}canvas{display:block}.native{display:flex;background:var(--stage);gap:10px;align-items:center;border-radius:9px;padding:5px 14px}
#clock{margin-left:auto;font:14px Consolas,monospace}.strip{display:flex;gap:5px;overflow:auto;margin-top:10px}.strip button{padding:4px;background:var(--stage)}.dim{color:#a5bcca}
.row{margin:12px 0}label{display:inline-flex;align-items:center;gap:6px}textarea{width:100%;cursor:text;margin-top:10px}button:disabled{opacity:.38;cursor:default}td,th{padding:8px 10px;border-bottom:1px solid var(--edge);text-align:left;font-size:14px;vertical-align:top}
th{color:#a7bece}table{border-collapse:collapse;width:100%}.scroll{overflow:auto}.warn{color:#ffae8c}#links{margin:14px 0}hr{border:none;border-top:1px solid var(--edge)}
#votes div{display:flex;gap:14px;align-items:center;margin:8px 0}#votes b{width:64px}
@media(max-width:720px){#screens{grid-template-columns:1fr}.stage{min-height:80px}button,select{padding:6px 8px;font-size:14px}main{padding:14px}#clock{margin:0}}
"""
layout="""
<div id=tabs class=bar></div>
<div class=tools>
<button class=main id=play>Tạm dừng</button><button id=back aria-label="Lùi khung">◀</button><button id=next aria-label="Tiến khung">▶</button>
<button id=restart>Phát lại</button><select id=speed aria-label="Tốc độ"><option value="1">1× tốc độ</option><option value="0.5">0,5×</option><option value="0.25">0,25×</option></select>
<label><input type=checkbox id=repeat>Lặp</label><span id=clock></span>
</div>
<input type=range min=0 id=track aria-label="Tua theo ms">
<div class=tools>
<label>Zoom <input id=zoom type=range min=1 max=8 value=4></label><b id=scale>4×</b>
<button data-size=1>1×</button><button data-size=4>4×</button><button data-size=8>8×</button>
<select id=bg aria-label="Nền"><option value="#223141">Đêm</option><option value="#e7e2d6">Sáng</option><option value="#587353">Đồng cỏ</option><option value="#101214">Đen</option></select>
<label><input id=joint type=checkbox>Khớp</label><label><input id=ground type=checkbox>Mặt đất</label>
<label id=fxlabel><input type=checkbox checked id=fx>Hiệu ứng</label></div>
<div id=screens></div>
<div class=row><div class=native id=natives></div><div><small>1× · kích thước gốc</small><div id=pose></div></div></div>
<div id=strips></div><div class=row id=links></div>
<div id=measure></div>
"""
script=r"""
const $=n=>document.getElementById(n), hero=!!D.knight, keys=Object.keys(hero?D.knight:D.art)
const r2=!!form.revision
const modes=hero?['knight']:r2?['before','art']:['auto','art']
if(!hero&&crypto.getRandomValues(new Uint8Array(1))[0]%2)modes.reverse()
let shown=hero, current,frames,starts,t=0,duration,playing=true,last=performance.now(),prev=-1
const colors={auto:'Tự động',art:r2?'Bản sửa R2':'Đã chỉnh',before:'Vòng trước',knight:'Knight'}
const tag=m=>hero?current:String.fromCharCode(65+modes.indexOf(m))+(shown?' · '+colors[m]:'')
const tabNames=r2?keys:[...keys,'Idle → Hurt → Idle']
const cache={}
const ready=[]
for(const m of modes)for(const k of keys)for(const l of ['sheet','layers']){
 const src=D[m][k][l];if(!src)continue
 const im=new Image();im.src=src;cache[m+k+l]=im;ready.push(im.decode())
}
function info(m,f){return D[m][f.key]}
function render(c,m,f,zoom,guide=false){
 const data=info(m,f),w=data.w,s=data.keys[f.i],dy=f.key==='Jump'?13:0
 c.width=w;c.height=64+dy;c.style.width=(w*zoom)+'px'
 const ctx=c.getContext('2d'),off=dy+s.dy
 const src=cache[m+f.key+(data.layers&&$('fx').checked?'layers':'sheet')]
 ctx.drawImage(src,f.i*w,0,w,64,0,off,w,64)
 if(guide&&$('ground').checked){
  ctx.fillStyle='#ffcd8788';ctx.fillRect(0,dy+(hero?54:59),w,1)
  if(r2&&f.key==='Run'){
   ctx.fillStyle='#ffce85'
   for(let x=-(8*f.i%16);x<w;x+=16)ctx.fillRect(x,60,4,1)
  }
 }
 if(r2&&guide&&f.key==='Run'&&$('feet').checked){
  const feet=[['footN','#77edfc'],['footF','#ffae49']]
  for(const [key,color] of feet){
   ctx.fillStyle=color
   for(const a of data.keys.slice(0,f.i+1))ctx.fillRect(...a.joints[key],1,1)
  }
  for(const [key,color] of feet){
   ctx.fillStyle=color
   const [x,y]=s.joints[key];ctx.fillRect(x-1,y-1,3,3)
  }
 }
 if(guide&&$('joint').checked){
  const j=s.joints
  for(const seq of [['hip','neck','head'],['neck','elbowN','handN'],['neck','elbowF','handF'],['hip','kneeN','footN'],['hip','kneeF','footF']]){
   ctx.strokeStyle=seq[1].endsWith('F')?'#fcb35c':'#77edfc';ctx.lineWidth=.55;ctx.beginPath()
   seq.forEach((key,i)=>{let [x,y]=j[key];ctx[i?'lineTo':'moveTo'](x+.5,y+.5+off)})
   ctx.stroke()
  }
  for(const [x,y] of Object.values(j)){ctx.fillStyle='white';ctx.fillRect(x,y+off,1,1)}
 }
}
function refresh(force=false){
 const index=starts.findLastIndex(s=>s<=t),f=frames[index]
 $('track').value=Math.floor(t)
 $('clock').textContent=f.key+' '+(f.i+1)+' · '+Math.floor(t)+' / '+duration+' ms'
 if(prev===index&&!force)return
 prev=index
 for(const m of modes){
  render($('big'+m),m,f,+$('zoom').value,true)
  render($('tiny'+m),m,f,1)
 }
 const s=info(modes[0],f).keys[f.i]
 $('pose').textContent='Giữ '+s.ms+' ms'+(s.dy?' · Dịch thế giới '+s.dy+' px':'')+(s.contacts.length?' · Chạm '+s.contacts.map(n=>n==='N'?'chân gần':'chân xa').join(', '):' · Trên không')
 document.querySelectorAll('[data-frame]').forEach(x=>x.classList.toggle('active',+x.dataset.frame===index))
}
function go(time,on){t=time;playing=on;last=performance.now();$('play').textContent=on?'Tạm dừng':'Phát';refresh(true)}
function tick(now){
 if(playing){
  t+=Math.max(0,now-last)*Number($('speed').value)
  if(t>=duration){if($('repeat').checked)t%=duration;else go(duration-1,false)}
  refresh()
 }
 last=now;requestAnimationFrame(tick)
}
function select(name){
 current=name
 if(r2)$('footLabel').hidden=name!=='Run'
 const combo=!keys.includes(name), seq=combo?['Idle','Hurt','Idle']:[name]
 frames=[];starts=[];duration=0
 for(const key of seq)D[modes[0]][key].keys.forEach((f,i)=>{frames.push({key,i});starts.push(duration);duration+=f.ms})
 $('repeat').checked=combo||['Idle','Run'].includes(name)
 $('fxlabel').style.display=['Dash','Slide'].includes(name)?'inline-flex':'none'
 $('track').max=duration-1
 $('screens').innerHTML=modes.map(m=>'<figure><div class=label><b>'+tag(m)+'</b><small>'+frames.length+' khung</small></div><div class=stage><div><canvas id=big'+m+'></canvas></div></div></figure>').join('')
 $('natives').innerHTML=modes.map(m=>(hero?'':tag(m)[0])+'<canvas id=tiny'+m+'></canvas>').join('')
 $('strips').innerHTML=''
 for(const m of modes){
  const strip=document.createElement('div');strip.className='strip'
  frames.forEach((f,i)=>{
   const btn=document.createElement('button'),c=document.createElement('canvas')
   btn.dataset.frame=i;btn.title=tag(m)+' · '+f.key+' '+(f.i+1)
   render(c,m,f,1);btn.append(c);btn.onclick=()=>go(starts[i],false);strip.append(btn)
  })
  $('strips').append(strip)
 }
 document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===name))
 $('links').innerHTML=shown?modes.map(m=>{
   const dir=hero?'':r2?(m==='art'?'':'../animation/art/'):m+'/'
   return '<a href="'+dir+(combo?'idle-hurt-idle.gif':name+'/clip.gif')+'">'+tag(m)+' · GIF</a> '+(combo?'':'<a href="'+dir+name+'/sheet.png">Sheet</a> <a href="'+dir+name+'/checks.json">QA</a>')
 }).join(' &nbsp; '):'Hai bản dùng cùng lịch. Bấm hình nhỏ để dừng tại khung đó.'
 $('measure').innerHTML=''
 if(!combo&&hero){
  const qa=D.knight[name].qa
  $('measure').innerHTML='<p>Đã duyệt · RGBA và thời lượng GIF khớp. '+(qa.failed.length?'<span class=warn>Trượt '+qa.failed.join(', ')+'</span>':'Các cổng đã chạy đều đạt.')+'</p>'
 }
 if(r2&&shown){
  $('measure').innerHTML=$('notes'+name).innerHTML
 }else if(!combo&&!hero&&shown){
  const m=metrics[name]
  $('measure').innerHTML='<details open><summary>Chỉnh sửa và tiếp đất · '+name+'</summary><div class=scroll><table><tr><th>Khung</th><th>Khớp đổi</th><th>Pixel đổi</th><th>Đáy tự động → chỉnh</th><th>Điểm đơn 8 hướng</th><th>Δ với khung trước</th></tr>'+m.art.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+m.moved[i]+'</td><td>'+m.pixels[i]+'</td><td>'+m.auto[i].box[3]+' → '+r.box[3]+'</td><td>'+r.lone+'%</td><td>'+(r.delta===null?'—':r.delta+'%')+'</td></tr>').join('')+'</table></div></details>'
 }
 go(0,true)
}
"""
script+=r"""
Promise.all(ready).then(()=>{
 for(const name of tabNames){const b=document.createElement('button');b.textContent=b.dataset.tab=name;b.onclick=()=>select(name);$('tabs').append(b)}
 $('play').onclick=()=>go(t>=duration-1?0:t,!playing)
 $('restart').onclick=()=>go(0,true)
 $('back').onclick=()=>go(starts[(prev+frames.length-1)%frames.length],false)
 $('next').onclick=()=>go(starts[(prev+1)%frames.length],false)
 $('track').oninput=e=>go(+e.target.value,false)
 $('zoom').oninput=()=>{ $('scale').textContent=$('zoom').value+'×';refresh(true) }
 for(const b of document.querySelectorAll('[data-size]'))b.onclick=()=>{$('zoom').value=b.dataset.size;$('zoom').oninput()}
 $('bg').onchange=e=>document.body.style.setProperty('--stage',e.target.value)
 for(const id of ['joint','ground'])$(id).onchange=()=>refresh(true)
 if(r2)$('feet').onchange=()=>refresh(true)
 $('fx').onchange=()=>select(current)
 if(!hero){
  $('swap').onclick=()=>{modes.reverse();select(current)}
  $('reveal').onclick=()=>{shown=!shown;$('reveal').textContent=shown?'Ẩn phương pháp':'Xem phương pháp';$('technical').hidden=!shown;select(current)}
  $('votes').innerHTML=keys.map(n=>'<div><b>'+n+'</b><select aria-label="'+n+'" id="vote'+n+'"><option value="">Chưa quyết định</option><option value="A">Chọn A</option><option value="B">Chọn B</option><option value="revise">Sửa thêm</option><option value="tie">Ngang nhau</option></select></div>').join('')
  $('votes').onchange=()=>{$('swap').disabled=keys.some(n=>$('vote'+n).value)}
  $('save').onclick=()=>{
   const a=document.createElement('a'),data={...form,order:modes,shown,note:$('note').value}
   for(const n of keys){
    const v=$('vote'+n).value
    data.choice[n]=v===''?null:v==='A'?modes[0]:v==='B'?modes[1]:v
   }
   a.download=r2?'T11-Ranger-R2-owner.json':'T11-Ranger-owner.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
   a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  }
 }
 select(hero?'Idle':'Run');requestAnimationFrame(tick)
}).catch(e=>{$('clock').textContent=String(e);throw e})
"""
def build(folder, is_hero):
    keys=list(read(hero/'checks.json')) if is_hero else ['Idle','Run','Hurt']
    data={'knight':collect(hero,keys)} if is_hero else {n:collect(ranger/n,keys) for n in ('art','auto')}
    form={}
    metrics={}
    if is_hero:
        title='Balanced Knight'
        lead='Thư viện đã duyệt · 9 động tác · 78 khung. Hurt dùng bản tinh chỉnh v2. Chọn động tác để xem từng khung và kết quả kiểm tra.'
        extra=''
        bottom="""<div class=card><small>Phát lại trong game</small>
<p>Idle và Run lặp. Hurt phát một lần rồi chuyển sang Idle. Death dừng ở khung cuối. Trang này cho phép lặp riêng từng động tác để kiểm tra.</p>
<p>Jump B ghép nén → lên → đỉnh → rơi → đáp. Trình xem chừa 13 hàng để dịch theo trục y đúng một lần. Sheet và GIF giữ nguyên ô native. Dash và Slide có thể bật tắt gió và bụi. GIF chính chỉ chứa nhân vật.</p>
<p>Khớp Blender, ảnh và lịch của 78 khung được đối chiếu với nguồn đã chọn. Idle dùng B8 và đo lại I1–I4 theo công thức cũ của bài 6 khung. Các ngoại lệ lịch sử được giữ nguyên. <a href="checks.json">Kết quả kiểm tra</a></p></div>"""
        link='../../forest-ranger-new/animation/index.html'
        label='Duyệt Forest Ranger →'
    else:
        metrics=read(ranger/'measurements.json')
        title='Forest Ranger'
        lead='So sánh hai bản cùng nhịp. Xem ở 1× trước, rồi phóng to để kiểm tra. Thứ tự A/B được xáo khi mở trang và giữ nguyên giữa các clip.'
        extra='<div class=bar><button id=swap>Đổi vị trí A/B</button><button id=reveal>Xem phương pháp</button></div>'
        label='Thư viện Knight →'
        link='../../balanced-knight-03/library/index.html'
        form=dict(task='T11',choice={n:None for n in keys},note='',hashes={m:{n:read(folder/m/n/'sha256.json')['sheet.png'] for n in keys} for m in data})
        (folder/'owner.json').write_text(json.dumps(form,indent=2),encoding='utf8')
        bottom="""<section hidden id=technical><h2>Kết quả kỹ thuật</h2>
<div class=card><p>Hai bản cùng bảng 16 màu và dùng khớp chiếu từ Blender. Bản tự động dùng phép chuyển tư thế và bộ phận đã vẽ riêng cho Ranger. Bản chỉnh sửa thêm khớp, gấu áo, lông mũ, chớp mắt và hình giày khi bay.</p>
<p>Cả sáu đoạn đạt N1–N4. Bản tự động có khung Idle trùng nhau. Mức can thiệp vào Run cao nhất, 80/88 vị trí khớp đổi. Idle đổi 6/88, Hurt 27/44. Đếm vị trí thay đổi, không đếm số cú nhấp. 19/20 khung có pixel khác. Tất cả 20 khung sau chỉnh liền hình.</p>
<p>Run chạm đất ở 1, 4, 5, 8. Khi nền chạy 8 px mỗi 80 ms thì hai lần chuyển tiếp có chân trụ 4→5 và 8→1 lệch 0 px. Chưa thử tốc độ khác trong game. Idle và Hurt giữ bốn hàng đế như dáng đã duyệt. Kiểm tại 1× nhịp chớp mắt, tay lướt qua áo và găng trước bụng lúc cúi.</p>
<p>Giải mã và đối chiếu GIF, đếm khớp và pixel. Đây là dữ liệu kiểm kỹ thuật. Chưa duyệt mỹ thuật ba clip. <a href="measurements.json">Dữ liệu từng khung</a></p></div></section>
<h2>Phiếu duyệt 2/2</h2><p>Chọn riêng từng clip. Khi đã chọn, thứ tự được khóa. Nếu trả lời bằng chat hãy nêu tên bản sau khi mở phương pháp, vì tải lại trang có thể đổi A/B.</p><div id=votes></div><textarea id=note rows=3 placeholder="Nhịp, tư thế, áo choàng hoặc khung cần sửa…" aria-label="Nhận xét"></textarea><div class=row><button class=main id=save>Tải phiếu JSON</button><a href="../standing/index.html">Dáng đứng đã duyệt</a></div>"""
    html=f"""<!doctype html><html lang=vi><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>{title} · T11</title><style>{css}</style><body class="{'hero' if is_hero else ''}"><main>
<nav><span>LumaSprite &nbsp; / &nbsp; Animation &nbsp; • &nbsp; T11</span><a href="{link}">{label}</a></nav><h1>{title}</h1><p>{lead}</p>{extra}{layout}{bottom}</main><script>
const D={json.dumps(data,separators=(',',':'))},metrics={json.dumps(metrics)},form={json.dumps(form)};
{script}</script></body></html>"""
    (folder/'index.html').write_text(html,encoding='utf8')

if __name__=='__main__':
    build(hero,True)
    build(ranger,False)
