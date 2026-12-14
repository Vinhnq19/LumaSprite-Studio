"""Check T11 Ranger R2 and build the offline comparison with the first review's A."""
from pathlib import Path
import json
import runpy

import numpy as np
from PIL import Image

if not __debug__:
    raise SystemExit('Assertions required')
ui=runpy.run_path('docs/tasks/T11/review.py')
kit=runpy.run_path('scripts/check-motion.py')
gate,read,sha=kit['gate'],kit['read'],kit['sha']
old=ui['ranger']
src=ui['src'].parent/'animation-r2'
out=old.parent/'animation-r2'
keys=['Idle','Run']
base=old/'art'
past=read(old/'owner.json')['hashes']
for variant in past:
    for n,digest in past[variant].items():
        assert sha(old/variant/n/'sheet.png')==digest
for folder in (old,ui['src']):
    for line in (folder/'SHA256.txt').read_text(encoding='utf-8-sig').splitlines():
        digest,file=line.split('  ',1)
        assert sha(folder/file.replace('\\','/'))==digest.lower(),file

def save(path,obj):
    path.write_text(json.dumps(obj,ensure_ascii=False,allow_nan=False,indent=2),encoding='utf8')

def layers(n):
    return read(src/n/'layers.json')

def sole(frame):
    return np.flatnonzero(frame[58,:,3]).tolist()

def span(track,side):
    indices=[1,2,3,4] if side=='N' else [5,6,7,0]
    yy=[track[i]['joints']['foot'+side][1] for i in indices]
    return max(yy)-min(yy)

def component(z):
    return (z%64,z//64)

def check(n):
    data=read(out/n/'motion.json')
    previous=read(base/n/'motion.json')
    before=gate['cells'](base/n/'sheet.png')
    frames=gate['cells'](out/n/'sheet.png')
    assert np.array_equal(np.hstack(frames),np.asarray(Image.open(src/n/'roundtrip.png')))
    assert np.array_equal(np.hstack(frames),np.asarray(Image.open(src/n/'sheet.png')))
    assert not read(out/n/'checks.json')['failed']
    assert data['count']==previous['count']==len(frames)==8
    assert read(out/n/'durations.json')==read(base/n/'durations.json')
    assert data['duration']==previous['duration']
    checks=[]
    notes=[]
    projection=read(src/'projected.json')[n]
    for i,(key,im,layer,points) in enumerate(zip(data['frames'],frames,layers(n),projection,strict=True)):
        joints=key['joints']
        assert joints==points['joints']
        for name,(x,y) in joints.items():
            assert im[y,x,3]==255,(i,name)
        assert key['contacts']==previous['frames'][i]['contacts']
        stats=gate['frame'](im)
        assert stats['parts']==1 and not stats['outline_breaks'] and stats['lone_pct']<=9
        assert (stats['bot']==58)==bool(key['contacts']) and stats['bot']<=58
        assert not np.any(im[[0,-1],:,3]) and not np.any(im[:,[0,-1],3])
        assert not np.array_equal(im,frames[i-1])
        masks=layer['layers']
        for x,y in stats['lone_xy']:
            part=next((k for k,v in masks.items() if y*64+x in v),'edge')
            reason={'head':'Chi tiết mặt hoặc lông mũ','collar':'Nếp khăn ở cổ','neck':'Bóng dưới cằm',
                'seam':'Ranh giới hai lớp','cape':'Bậc sáng theo mép áo','vest':'Điểm chuyển vạt áo và đai',
                'edge':'Nét bao tại góc chéo','boots':'Nếp ở ủng'}[part] if part not in ('armF','armN','legF','legN') else (
                'Chuyển bậc da và găng khi tay gập' if part.startswith('arm') else 'Nếp gối hoặc mép ủng đổi hướng')
            notes.append(dict(frame=i+1,x=x,y=y,color='#'+bytes(im[y,x,:3]).hex(),part=part,reason=reason))
        dx=joints['head'][0]-joints['neck'][0]
        dy=joints['head'][1]-joints['neck'][1]
        assert (dx,dy)==((1,-5) if n=='Idle' else (3,-5))
        # Collar remains connected to the face. Measure actual layer neighbours and actual alpha.
        contacts=sum(1 for z in masks['head'] if z+64 in masks['collar'] or z+64 in masks.get('neck',[]))
        assert contacts>=2,(n,i,contacts)
        pivot=joints['neck']
        cloth=[component(z) for z in masks['cape']]
        clasp=min(abs(x-pivot[0])+abs(y-pivot[1]) for x,y in cloth)
        assert clasp<=9
        row=dict(frame=i+1,headToNeck=[dx,dy],collarContacts=contacts,nearClasp=clasp,
            sole=sole(im),bottom=stats['bot'],lonePct=round(stats['lone_pct'],3),
            inkPct=round(stats['ink_pct'],3),merged=len(layer['merges']),
            diffPixels=int(np.any(im!=before[i],axis=2).sum()),
            diffPrevious=round(gate['change_pct'](frames[i-1],im),2))
        if n=='Idle':
            # The glove reaches row 41. Lock all rows below it, including both boots.
            assert np.array_equal(im[42:],before[0][42:])
            for col in (27,39):
                assert not im[32:40,col,3].any()
            row['clearColumns']=[27,39]
        checks.append(row)
    assert np.mean([v['lonePct'] for v in checks])<=8
    if n=='Run':
        for a,b in ((3,4),(7,0)):
            assert sole(frames[a])==[v+8 for v in sole(frames[b])]
        for i in range(8):
            other=data['frames'][(i+4)%8]['joints']
            for j in ('knee','foot','hand','elbow'):
                assert data['frames'][i]['joints'][j+'N']==other[j+'F']
        for side in ('N','F'):
            assert span(data['frames'],side)==11 and span(previous['frames'],side)==2
    save(out/n/'singles.json',notes)
    print(n,'single',len(notes),'merged',sum(x['merged'] for x in checks),
          'min shared',min(x['collarContacts'] for x in checks),'ink',max(x['inkPct'] for x in checks))
    return checks

stats={n:check(n) for n in keys}
save(out/'metrics.json',stats)

clips={'before':ui['collect'](base,keys),'art':ui['collect'](out,keys)}
form=dict(task='T11',revision='R2',choice={k:None for k in keys},note='',
          hashes={variant:{n:sha(folder/n/'sheet.png') for n in keys}
                  for variant,folder in [('before',base),('art',out)]})
save(out/'owner.json',form)
controls=ui['layout'].replace('<label id=fxlabel>', '<label id=footLabel><input id=feet type=checkbox>Quỹ đạo chân</label><label id=fxlabel>')
html=f"""<!doctype html><html lang=vi><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1">
<title>Forest Ranger · Idle và Run · R2</title><style>{ui['css']}
#footLabel[hidden]{{display:none}}.guide{{padding:8px 0;color:#aec3ce}}.strip button{{min-width:70px}}
</style><body><main>
<nav><span>LumaSprite &nbsp; / &nbsp; T11 &nbsp; • &nbsp; R2</span><a href="../animation/index.html">Mở vòng trước ↗</a></nav>
<h1>Forest Ranger</h1><p>So sánh hai phiên bản cùng nhịp. Bấm hình nhỏ để dừng ở một khung. Vị trí A/B được xáo khi tải trang.</p>
<div class=bar><button id=swap>Đổi vị trí A/B</button><button id=reveal>Xem phương pháp</button></div>
{controls}
<p class=guide>Ở Run, bật Quỹ đạo chân để theo mắt cá. <span style="color:#77edfc">Xanh là chân gần</span> và <span style="color:#ffae49">cam là chân xa</span>. Dấu lớn chỉ khung hiện tại. Vạch mặt đất chạy 8 px mỗi khung. Hình 1× luôn ẩn lớp hướng dẫn.</p>
<template id=notesIdle><div class=card><small>Idle · 8 khung · 1.600 ms</small>
<p>R2 giữ nhịp của A cũ. Cổ áo lên xuống cùng đầu, phần gấu chuyển động quanh điểm ghim trên vai. Hai tay tách khỏi thân, mỗi bên có cột trong suốt liên tục ở y32–39. Đầu chạm phần cổ ít nhất 8 cặp pixel theo chiều dọc. Hàng y42–58 giữ nguyên như dáng đứng.</p></div></template>
<template id=notesRun><div class=card><small>Run · 8 khung · 640 ms</small>
<p>R2 có 8 dáng chân. Hai bên lệch nhau 4 khung. Gót chân sau đi qua các hàng y49, 45, 38 và 40, so với y44, 42, 44 và 44 ở A cũ. So pha 2–5 và 6–1 ở tốc độ 0,25×. Tay vung ngược pha với chân cùng bên.</p>
<p>Chạm đất ở 1, 4, 5 và 8. Tại 100 px/s, hàng đế ở 4→5 và 8→1 lệch 0 px sau khi trừ chuyển động nền. Đây là phép kiểm lưới ở thời điểm key.</p></div></template>
<section id=technical hidden><details><summary>Kiểm tra kỹ thuật và nguồn</summary>
<p>Đối chứng là bản A trong phiếu vòng trước. Cả 16 khung R2 đã mở lại trong Blender và kiểm đủ 11 mốc mỗi khung. Không có mảnh alpha rời hoặc đứt viền. N1–N4 đạt. Đã kiểm từng khung GIF, thời lượng và lưới PNG khứ hồi. <a href="metrics.json">Số đo từng khung</a></p>
<p>Hurt được ghi nhận ngang nhau. Hai bản giữ nguyên ở vòng trước và không nằm trong phiếu này.</p></details></section>
<h2>Quyết định của bạn</h2><p>Chọn riêng từng clip. Khi đã chọn, thứ tự được khóa. Nếu trả lời bằng chat, bật Xem phương pháp để ghi rõ vòng trước hay R2.</p>
<div id=votes></div><textarea id=note rows=3 placeholder="Khung và chi tiết cần chỉnh thêm…" aria-label="Ghi chú"></textarea>
<div class=row><button id=save class=main>Tải phiếu JSON</button><a href="../standing/index.html">Dáng đã duyệt</a></div>
</main><script>const D={json.dumps(clips,separators=(',',':'))},form={json.dumps(form)},metrics={{}};
{ui['script']}</script></body></html>"""
(out/'index.html').write_text(html,encoding='utf8')
