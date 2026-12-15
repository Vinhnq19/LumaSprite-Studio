"""Verify the selected A and the R3 native idle. Build a self-contained review."""
import json
import runpy
from pathlib import Path

import numpy as np
from PIL import Image

if not __debug__:
    raise SystemExit('Assertions required')
kit=runpy.run_path('scripts/check-motion.py')
ui=runpy.run_path('docs/tasks/T11/review.py')
gate,read,sha=kit['gate'],kit['read'],kit['sha']
src=ui['src'].parent/'idle-r3'
first=ui['ranger']
second=first.parent/'animation-r2'
folder=first.parent/'idle-r3'
ref=first/'art/Idle'
r3=folder/'Idle'

def save(path,data):
    path.write_text(json.dumps(data,ensure_ascii=False,indent=1,allow_nan=False),encoding='utf8')

def guard():
    count=0
    for root in [first,ui['src'],second,src.parent/'animation-r2']:
        for line in (root/'SHA256.txt').read_text(encoding='utf-8-sig').splitlines():
            digest,name=line.split('  ',1)
            assert sha(root/name.replace('\\','/'))==digest.lower(), name
            count+=1
    assert sha(ref/'sheet.png')=='6c3980635470349a28b4b2541a887c43c844b3e7689bc34de8c9d27434839843'
    assert sha(second/'Run/sheet.png')=='c10bea11336e76f8150d7a3f62674f6faf54d6b1d453e8abe96775ab917cc584'
    return count

def measure(root):
    frames=gate['cells'](root/'sheet.png')
    ms=read(root/'durations.json')
    track=read(root/'motion.json')
    kit['verify_gif'](root/'clip.gif',frames,ms,True)
    checks=[]
    for i,(f,key,t) in enumerate(zip(frames,track['frames'],ms,strict=True)):
        assert key['index']==i and key['ms']==t
        diff=gate['change_pct'](frames[i-1],f)
        checks.append(dict(ms=t,changed=round(diff,2),headY=key['joints']['head'][1]))
    return dict(duration=sum(ms),frames=checks,peak=max(x['changed'] for x in checks),
                headRange=int(np.ptp([x['headY'] for x in checks])),sheet=sha(root/'sheet.png'))

def inspect():
    summary=dict(preserved=guard(),original=measure(ref),revision=measure(r3))
    assert not read(r3/'checks.json')['failed']
    poses=read(src/'projected.json')['Idle']
    frames=gate['cells'](r3/'sheet.png')
    assert len(frames)==len(poses)==16
    assert summary['revision']['duration']==2620
    assert np.array_equal(np.hstack(frames),np.array(Image.open(src/'v3/roundtrip.png')))
    fixed=np.array(Image.open(ref/'00.png'))[42:]
    layers=read(src/'v3/layers.json')
    keys=read(src/'Idle.json')['frames']
    singles=[]
    ranges=[]
    reasons=dict(armF='Viền găng hoặc chuyển bậc cánh tay xa',armN='Viền găng hoặc chuyển bậc cánh tay gần',
        collar='Nút khăn và nếp vải trước cổ',head='Chi tiết mắt hoặc bóng tóc dưới mũ',
        feather='Đầu hoặc cạnh lông mũ',neck='Bóng cằm trên cổ',mantle='Nếp sáng trên vai',
        seam='Khe giữa tay và áo',tunic='Nếp vạt áo và khóa đai',legs='Nếp quần hoặc da ủng',
        cape='Nếp sáng tại góc áo',edge='Góc viền chéo')
    for i,(frame,pose,layer,key) in enumerate(zip(frames,poses,layers,keys,strict=True)):
        stat=gate['frame'](frame)
        assert stat['bot']==58 and stat['parts']==1 and not stat['outline_breaks']
        assert stat['lone_pct']<=9 and np.array_equal(frame[42:],fixed)
        assert not frame[:,[0,-1],3].any() and not frame[[0,-1],:,3].any()
        assert not frame[35:38,[28,38],3].any()
        assert pose['joints']==key['joints'] and len(pose['joints'])==11
        assert all(frame[y,x,3] for x,y in pose['joints'].values())
        assert summary['revision']['frames'][i]['changed']>0
        tags=layer['layers']
        contact=sum(z+64 in tags['collar'] or z+64 in tags.get('neck',[]) for z in tags['head'])
        assert contact>=2,(i,contact)
        span=max(z//64 for z in tags['cape'])
        ranges.append(span)
        for x,y in stat['lone_xy']:
            part=next(n for n,mask in tags.items() if y*64+x in mask)
            singles.append(dict(frame=i+1,xy=[x,y],color='#'+bytes(frame[y,x,:3]).hex(),layer=part,why=reasons[part]))
        summary['revision']['frames'][i].update(collarContacts=contact,hemY=span,lone=round(stat['lone_pct'],2))
    assert max(abs(v-ranges[i-1]) for i,v in enumerate(ranges))<=1
    summary['merges']=sum(len(z['merges']) for z in layers)
    summary['singles']=len(singles)
    save(r3/'singles.json',singles)
    save(folder/'metrics.json',summary)
    print('preserved',summary['preserved'],'peak',summary['original']['peak'],summary['revision']['peak'],
          'min collar',min(x['collarContacts'] for x in summary['revision']['frames']),
          'singles',len(singles),'merges',summary['merges'])
    return summary

summary=inspect()

form=dict(task='T11',revision='R3',choice={'Idle':None},note='',
          hashes={key:summary[key]['sheet'] for key in ['original','revision']})
save(folder/'owner.json',form)
data=[]
for title,path,link in [('A · Gốc đã chọn',ref,'../animation/art/Idle'),('R3 · Nhịp thở mới',r3,'Idle')]:
    data.append(dict(title=title,url=ui['image'](path/'sheet.png'),link=link,ms=read(path/'durations.json')))
css=ui['css']+"""
figure .row{padding:0 16px;justify-content:space-between} .label button{font-size:13px}
.native{justify-content:center} progress{display:block;accent-color:var(--accent);height:5px;width:100%}
.strip{overflow-x:auto;display:grid;grid-template-columns:repeat(8,minmax(0,1fr))}
.strip canvas{width:100%}.strip button{padding:0;color:#fffc;font-size:12px}
#screens{align-items:start}#screens figure{min-width:0}.stage{overflow:auto}
.stage>div{padding:0 1px}.tools{gap:12px} #dual{display:grid;grid-template-columns:1fr 1fr;gap:14px}
#mode{color:var(--accent)}.label small{letter-spacing:.4px}
@media(max-width:800px){#dual{grid-template-columns:1fr}}
"""
page="""<!doctype html><html lang=vi><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1">
<title>Forest Ranger · Idle R3</title><style>STYLE</style><body><main>
<nav><span>LumaSprite &nbsp; / &nbsp; T11 · R3</span><a href="../animation-r2/index.html">Vòng R2 ↗</a></nav>
<h1>Forest Ranger · Idle</h1>
<p>So với đúng bản A trong phiếu R2. Xem nhịp thật trước, sau đó chọn Cùng chu kỳ để so chuyển động vai, tay và áo choàng.</p>
<div class=tools>
<button class=main id=play>Tạm dừng</button><button id=start>Về đầu</button><button id=swap>Đổi bên</button>
<select id=mode aria-label="Cách so sánh"><option value=real>Nhịp thật</option><option value=phase>Cùng chu kỳ</option></select>
<select id=speed aria-label="Tốc độ"><option value="1">1× tốc độ</option><option value=".5">0,5×</option><option value=".25">0,25×</option></select>
<label>Zoom <input id=zoom type=range min=1 max=8 value=4></label><b id=scale>4×</b>
<button data-z=1>1×</button><button data-z=4>4×</button><button data-z=8>8×</button>
<select id=bg aria-label="Nền"><option value="#223141">Đêm</option><option value="#efe6ce">Sáng</option><option value="#59704b">Cỏ</option></select>
</div>
<div id=screens></div>
<p class=dim id=hint></p>
<details><summary>Xem từng khung và thời lượng</summary><div id=dual></div></details>
<details><summary>Chỉnh sửa và số đo</summary>
<p>R3 cho ngực và vai mở trước. Đầu nhấc 1 px rồi hạ xuống trước lúc vai nghỉ. Hai găng chuyển động lệch pha. Gấu áo thay đổi tối đa 1 hàng mỗi bước. Chớp mắt 90 ms ở khung 14, sau khung hạ mí.</p>
<div class=scroll><table><tr><th>Phép đo</th><th>A gốc</th><th>R3</th></tr>
<tr><td>Khung mỗi chu kỳ</td><td>8</td><td>16</td></tr><tr><td>Chu kỳ gốc</td><td>1.600 ms</td><td>2.620 ms</td></tr>
<tr><td>Biên độ dọc của đầu</td><td>2 px</td><td>1 px</td></tr>
<tr><td>Thay đổi RGBA lớn nhất giữa hai khung liền nhau</td><td>34,06%</td><td>20,25%</td></tr></table></div>
<p>Mức đổi pixel phụ thuộc vào số khung. Hãy xem vòng lặp ở 1× để quyết định. Chế độ Cùng chu kỳ kéo dài thời gian xem của A thành 2.620 ms. GIF gốc của A giữ nguyên.</p>
<p>Đã kiểm đủ 16 khung R3 với 11 khớp, 16 màu, viền kín, một khối liền và N1–N4. Đầu và cổ áo tiếp xúc tối thiểu 9 cặp pixel. Có khe ở hai bên thân tại y35–37. Hàng y42–58 khớp dáng gốc. GIF giữ nguyên hình và lịch. <a href="metrics.json">Số đo</a> · <a href="Idle/checks.json">QA</a> · <a href="Idle/singles.json">Điểm đơn</a></p>
</details>
<h2>Duyệt riêng Idle</h2><p>Run R2 đã được chọn. Hai bản Hurt giữ nguyên. Bạn có thể phản hồi trong chat hoặc tải phiếu.</p>
<select id=choice aria-label="Quyết định Idle"><option value="">Chưa quyết định</option><option value="revision">Duyệt R3</option><option value="original">Giữ A gốc</option><option value="revise">Cần sửa tiếp</option></select>
<textarea id=note rows=2 aria-label="Góp ý" placeholder="Nhịp và khung cần sửa…"></textarea>
<div class=row><button class=main id=save>Tải phiếu JSON</button><a href="../animation-r2/Run/clip.gif">Run đã chọn</a></div>
</main><script>const data=CLIPS,form=BLANK;
const $=id=>document.getElementById(id)
let last=performance.now(),on=true
function paint(c,d,i){
 c.width=c.height=64
 c.getContext('2d').drawImage(d.img,64*i,0,64,64,0,0,64,64)
}
function show(d,force=false){
 const i=d.marks.findLastIndex(t=>t<=d.t)
 $('meter'+d.id).value=d.t/d.duration
 if(!force&&i===d.i)return
 d.i=i
 for(const prefix of ['native','big'])paint($(prefix+d.id),d,i)
 $('caption'+d.id).textContent='Khung '+(i+1)+' / '+d.ms.length+' · '+d.ms[i]+' ms'
 d.thumbs.forEach((x,n)=>x.classList.toggle('active',n===i))
}
function toggle(v){on=v;last=performance.now();$('play').textContent=v?'Tạm dừng':'Phát'}
function seek(d,i){
 toggle(false);d.t=d.marks[(i+d.ms.length)%d.ms.length]
 if($('mode').value==='phase')for(const o of data)if(o!==d)o.t=d.t/d.duration*o.duration
 data.forEach(o=>show(o))
}
function start(){
 for(const d of data){d.t=0;show(d)}
 $('hint').textContent=$('mode').value==='phase'?'Cùng chu kỳ 2,62 giây. Hai bản được căn theo phần trăm thời gian.':'Hai bản lặp theo tốc độ riêng. Các nút ◀ và ▶ dừng phát để xem từng khung.'
 toggle(true)
}
function tick(now){
 if(on)for(const d of data){
  let dt=Math.max(0,now-last)*Number($('speed').value)
  if($('mode').value==='phase')dt*=d.duration/data[1].duration
  d.t=(d.t+dt)%d.duration;show(d)
 }
 last=now;requestAnimationFrame(tick)
}
async function init(){
 for(const [id,d] of data.entries()){
  d.img=new Image();d.img.src=d.url;await d.img.decode()
  d.id=id;d.t=0;d.i=-1;d.marks=[];d.duration=0;d.thumbs=[]
  for(const t of d.ms){d.marks.push(d.duration);d.duration+=t}
  const figure=document.createElement('figure')
  figure.innerHTML='<div class=label><b>'+d.title+'</b><small>'+d.duration+' ms</small></div><div class=stage><div><canvas id=big'+id+'></canvas></div></div><progress max=1 value=0 id=meter'+id+'></progress><div class=row><div class=native><small>1×</small><canvas id=native'+id+'></canvas></div><span id=caption'+id+'></span><div><button id=prev'+id+' aria-label="Lùi '+id+'">◀</button> <button id=next'+id+' aria-label="Tiến '+id+'">▶</button></div></div><div class=label><a href="'+d.link+'/clip.gif">GIF gốc</a><a href="'+d.link+'/sheet.png">Sheet PNG</a></div>'
  $('screens').append(figure)
  $('prev'+id).onclick=()=>seek(d,d.i-1)
  $('next'+id).onclick=()=>seek(d,d.i+1)
  const wrap=document.createElement('div'),strip=document.createElement('div')
  wrap.innerHTML='<p>'+d.title+'</p>';strip.className='strip';wrap.append(strip);$('dual').append(wrap)
  d.ms.forEach((ms,i)=>{
   const b=document.createElement('button'),c=document.createElement('canvas')
   paint(c,d,i);b.append(c,ms+' ms');b.onclick=()=>seek(d,i);d.thumbs.push(b);strip.append(b)
  })
  show(d,true)
 }
 $('zoom').oninput=()=>{let z=$('zoom').value;$('scale').textContent=z+'×';for(const d of data)$('big'+d.id).style.width=(64*z)+'px'}
 $('zoom').oninput()
 for(const b of document.querySelectorAll('[data-z]'))b.onclick=()=>{$('zoom').value=b.dataset.z;$('zoom').oninput()}
 $('bg').onchange=()=>document.body.style.setProperty('--stage',$('bg').value)
 $('swap').onclick=()=>{for(const key of ['screens','dual'])$(key).append($(key).firstElementChild)}
 $('mode').onchange=start;$('play').onclick=()=>toggle(!on);$('start').onclick=start
 $('save').onclick=()=>{
  const a=document.createElement('a')
  form.choice.Idle=$('choice').value||null;form.note=$('note').value
  a.download='T11-Ranger-R3-owner.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(form,null,2)],{type:'application/json'}))
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)
 }
 start();requestAnimationFrame(tick)
}
init().catch(e=>{$('hint').textContent=String(e);throw e})
</script></body></html>"""
(folder/'index.html').write_text(page.replace('STYLE',css).replace('CLIPS',json.dumps(data)).replace('BLANK',json.dumps(form)),encoding='utf8')
