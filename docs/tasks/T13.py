"""T13 · Verify the local packages and build an offline transition viewer."""
import json, runpy, math, base64
from pathlib import Path
import numpy as np
from PIL import Image

if not __debug__:
    raise SystemExit('Enable assertions')
kit = runpy.run_path('scripts/check-motion.py')
sha, read, gate = kit['sha'], kit['read'], kit['gate']
src = Path('.cache/sprites/forest-ranger-new/t13')
base = Path('out/review/forest-ranger-new')
out = base/'t13'
knight = Path('assets/characters/balanced-knight')
manifest = read(knight/'manifest.json')
for file, digest in manifest['hashes'].items():
    assert sha(knight/file) == digest
names = manifest['clips']
packages = dict(Idle=base/'idle-r4/Idle', Run=base/'animation-r2/Run',
                Hurt=base/'animation/art/Hurt', HurtAuto=base/'animation/auto/Hurt')
assert sha(packages['Idle']/'sheet.png') == '8f68f6e94404b2ed8c4af27c6d3ea4d3273c82ce1578fcc63695f10960596e36'
assert sha(packages['Run']/'sheet.png') == 'c10bea11336e76f8150d7a3f62674f6faf54d6b1d453e8abe96775ab917cc584'
projected = read(src/'adjusted/projected.json')
data = {'Ranger':{}, 'Knight':{}}
qa = {}
for actor, clips in data.items():
    for name in names + (['HurtAuto','Links'] if actor=='Ranger' else []):
        ranger = actor=='Ranger'
        folder = packages.get(name, out/name) if ranger else knight/'media'/name
        t = read(folder/'motion.json' if ranger else Path('assets/animation-library')/(name+'.json'))
        sheet = folder/'sheet.png'
        w, h = t['canvas']
        cells = gate['cells'](sheet,w)
        assert len(cells)==t['count'] and sum(f['ms'] for f in t['frames'])==t['duration']
        clips[name] = dict(t, digest=sha(sheet), url='data:image/png;base64,'+base64.b64encode(sheet.read_bytes()).decode())
        if not ranger:
            continue
        for file, digest in read(folder/'sha256.json').items():
            assert sha(folder/file) == digest, file
        kit['verify_gif'](folder/'clip.gif',cells,read(folder/'durations.json'),t['end']=='loop')
        if name in packages:
            continue
        assert not read(folder/'checks.json')['failed']
        assert np.array_equal(np.hstack(cells),np.array(Image.open(src/'final'/name/'back.png')))
        layers = read(src/'final'/name/'layers.json')
        points, stats = [], []
        for i,(a,f,p) in enumerate(zip(cells,t['frames'],projected[name],strict=True)):
            s = gate['frame'](a)
            assert s['parts']==1 and not s['outline_breaks'] and s['lone_pct']<=9,(name,i)
            assert (s['bot']==58 if f['contacts'] else s['bot']<58), (name,i)
            assert not a[:,[0,-1],3].any() and not a[[0,-1],:,3].any(), (name,i)
            shift = w//2-32
            assert {k:[x+shift,y] for k,(x,y) in p['joints'].items()}==f['joints']
            for x,y in s['lone_xy']:
                tag = layers[i][y*64+x-shift] if 0<=x-shift<64 else ''
                why = ('Nét mũ, tóc hoặc mắt' if tag=='head' else 'Nếp sáng tối ở '+tag if tag
                       else 'Biên cung sáng' if name=='Attack' else 'Góc viền và chỗ giao lớp')
                points.append([i+1,x,y,why])
            stats.append(dict(frame=i+1, bottom=s['bot'], lone=s['lone_pct'],
                              covered=sum(bool(a[y,x,3]) for x,y in f['joints'].values())))
        qa[name] = stats
        (folder/'singles.json').write_text(json.dumps(points,ensure_ascii=False),encoding='utf8')
        print(name, len(stats),len(points),min(f['covered'] for f in stats))

# Compare head displacements relative to the pivot, including the world jump offset.
paths = [('Idle','Run',[0,1]),('Run','Idle',[2,3]),('Run','Jump',[4]),('Jump','Run',[5]),
         ('Run','Hurt',[6]),('Hurt','Idle',[7]),('Idle','Attack',[8]),('Attack','Idle',[9])]
def point(c,n,i,j='head'):
    t=c[n]
    f=t['frames'][i]
    x,y=f['joints'][j]
    return x-t['pivot'][0],y-t['pivot'][1]+f['dy']

metrics=[]
for actor,c in data.items():
    for a,b,keys in paths + ([('Run','HurtAuto',[6]),('HurtAuto','Idle',[7])] if actor=='Ranger' else []):
        pa,pb=point(c,a,-1),point(c,b,0)
        route=[pa]+([point(c,'Links',i) for i in keys] if actor=='Ranger' else [])+[pb]
        metrics.append([actor,a,b,round(math.dist(pa,pb),2),round(max(map(math.dist,route,route[1:])),2)])
    print(actor, 'stance displacement at 100px/s', [point(c,'Run',b,j)[0]-point(c,'Run',a,j)[0]+8
          for a,b,j in [(3,4,'footF'),(7,0,'footN')]])
print(metrics)
for gif in out.glob('*-*.gif'):
    frames, times = [], []
    for name, i, ms in read(gif.with_suffix('.json')):
        track = data['Ranger'][name]
        key = track['frames'][i]
        assert key['ms'] == ms
        col, row = track['pivot']
        y, x = 76-row+key['dy'], 48-col
        canvas = np.zeros((88,96,4),dtype=np.uint8)
        canvas[y:y+64,x:x+track['canvas'][0]] = np.array(Image.open(packages.get(name,out/name)/f'{i:02d}.png'))
        frames.append(canvas)
        times.append(ms)
    kit['verify_gif'](gif,frames,times,'hurt' not in gif.name)
    print(gif.name,len(times),sum(times))
report=dict(qa=qa,head=metrics,hashes={a:{n:c['digest'] for n,c in v.items()} for a,v in data.items()})
(out/'qa.json').write_text(json.dumps(report,indent=2),encoding='utf8')


template = Path('docs/tasks/T13-view.html').read_text(encoding='utf8')
for key, value in [('DATA',data),('QA',report),('ROUTES',paths),('NAMES',names)]:
    template=template.replace('__'+key+'__', json.dumps(value,allow_nan=False))
(out/'index.html').write_text(template,encoding='utf8')
