"""Review evidence. Run after pack-motion, check-motion and sequences.mjs."""
import json
from pathlib import Path
import runpy
import numpy as np
from PIL import Image

tools = runpy.run_path('scripts/check-motion.py')
read,verify,gate = [tools[k] for k in ('read','verify_gif','gate')]
hero=Path('out/review/balanced-knight-03/library')
out=Path('out/review/forest-ranger-new/animation')
cache=Path('.cache/sprites/forest-ranger-new/animation')
ranger=Path('assets/characters/forest-ranger')
profile=read(ranger/'profile.json')
reference=np.array(Image.open(ranger/'media/standing-64.png'))
ground=profile['pivot'][1]
allowed={c for group in profile['palette'].values() for c in group}
expected={'Idle':(8,1600),'Run':(8,640),'Hurt':(4,400)}
evidence={}
edits=read(cache/'art/changes.json')


def save(path,data):
    path.write_text(json.dumps(data,ensure_ascii=False,indent=1,allow_nan=False),encoding='utf8')


def note(c):
    return {
        '#df7340':'Bóng da cạnh găng hoặc má', '#ffbb6b':'Mũi hoặc đầu ngón tay',
        '#fff1ce':'Điểm sáng mắt', '#13122b':'Góc phân cách các khối',
        '#ff8b33':'Đầu lông mũ', '#d14b2c':'Nếp đỏ của áo hay lông mũ',
        '#912e2b':'Nếp vạt áo', '#ffda62':'Khóa hoặc viền khăn', '#eb9c22':'Nút khăn',
        '#91bc61':'Nếp sáng viền áo choàng', '#317256':'Mép vải xanh',
        '#183e40':'Nếp tối vải xanh', '#2b5860':'Nếp ở gối', '#432031':'Khe da hoặc tóc',
        '#85402b':'Mép găng hoặc ủng', '#ce7137':'Cạnh da bắt sáng'
    }[c]


def clip(dir,n):
    return gate['cells'](dir/n/'sheet.png')


for dir in (hero,out/'art',out/'auto'):
    keys=['Idle','Hurt','Idle']
    verify(dir/'idle-hurt-idle.gif',[f for n in keys for f in clip(dir,n)],
           [ms for n in keys for ms in read(dir/n/'durations.json')],False)
for name,(count,duration) in expected.items():
    details=evidence[name]={}
    for take in ('auto','art'):
        folder=out/take/name
        motion=read(folder/'motion.json')
        frames=clip(out/take,name)
        assert not read(folder/'checks.json')['failed']
        assert (len(frames),sum(read(folder/'durations.json')))==(count,duration)
        assert np.array_equal(np.hstack(frames),np.array(Image.open(cache/take/name/'sheet.png')))
        assert motion['frames']==read(cache/take/(name+'.json'))['frames']
        if name=='Idle':
            assert np.array_equal(reference,frames[0])
        stats=[]
        singles=[]
        for i,(f,key) in enumerate(zip(frames,motion['frames'],strict=True)):
            s=gate['frame'](f)
            assert s['colours']<=allowed
            y,x=np.where(f[:,:,3]>0)
            assert 0<x.min() and x.max()<63 and 0<y.min() and y.max()<63
            for u,v in s['lone_xy']:
                c='#'+bytes(f[v,u,:3]).hex()
                singles.append([i+1,u,v,c,note(c)])
            measured=dict(box=list(map(int,[min(x),min(y),max(x),max(y)])),parts=s['parts'],
                          lone=round(s['lone_pct'],3),breaks=len(s['outline_breaks']),
                          holes=sorted(gate['components'](f[:,:,3]==0,False))[:-1],
                          sole=np.flatnonzero(f[ground,:,3]).tolist(),
                          delta=round(gate['change_pct'](frames[i-1],f),2) if i or name!='Hurt' else None)
            if take=='art':
                assert s['parts']==1 and not s['outline_breaks'] and s['lone_pct']<=9
                assert (s['bot']==ground)==bool(key['contacts']) and s['bot']<=ground
                assert measured['delta']!=0
                if name!='Run':
                    assert np.array_equal(reference[55:59],f[55:59])
            stats.append(measured)
        save(folder/'singles.json',singles)
        details[take]=stats
        assert np.mean([s['lone'] for s in stats])<=8
    a,b=clip(out/'auto',name),clip(out/'art',name)
    details['moved']=[len([e for e in edits if e['clip']==name and e['frame']==i+1]) for i in range(count)]
    details['pixels']=[int(np.any(s!=t,axis=2).sum()) for s,t in zip(a,b,strict=True)]
    print(name,sum(details['moved']),details['pixels'],[s['box'][-1] for s in details['art']])
    if name=='Run':
        # Support travels 8 px backwards between the two contact keys including the seam.
        for i,j in [(3,4),(7,0)]:
            assert details['art'][i]['sole']==[x+8 for x in details['art'][j]['sole']]
save(out/'measurements.json',evidence)
print('GIF x3, 60 frames. Step 8 px per 80 ms, residual slip 0.')
