import sys,copy,os
sys.path.insert(0,'docs/tasks/T06')
from grid import *
from legs import POSES,CYCLE8
pal,key=load('docs/tasks/T03/knight-key-a-v2b.txt')
_,lab=load('docs/tasks/T06/parts-key-a.txt')
def stamp(rows,pose,hx,pants,under=True):
    for dy,line in enumerate(POSES[pose]):
        y=33+dy
        for dx,c in enumerate(line):
            if c=='.': continue
            x=hx+dx
            ch=pants if c=='P' else c
            if under and rows[y][x]!='.': continue
            rows[y][x]=ch
def build(frame):
    (np_,nx),(fp,fx)=frame
    rows=copy.deepcopy(key)
    for y in range(33,41):
        for x in range(42):
            if lab[y][x]=='l': rows[y][x]='.'
    # near leg first (on top), then far leg only where empty, so near covers far; blade (kept) covers both
    stamp(rows,np_,nx,'e'); stamp(rows,fp,fx,'i')
    return rows
out=sys.argv[1]; os.makedirs(out,exist_ok=True)
frames=[]
for i,f in enumerate(CYCLE8):
    r=build(f); save(f'{out}/{i:02d}.txt',pal,r); frames.append(img(pal,r))
strip(frames,6).save(f'{out}/strip.png')
# part labels: key A labels above row 33 (sword grip fixed to arm), legs below; blade stays arm
def labels(rows):
    L=[list(r) for r in lab]
    for y in range(25,33):
        for x in range(0,19):
            if L[y][x]=='l': L[y][x]='a'
    for y in range(33,42):
        for x in range(42):
            if rows[y][x]=='.': L[y][x]='.'
            elif L[y][x]!='a': L[y][x]='l'
    return L
hdr=open('docs/tasks/T06/parts-key-a.txt').read().splitlines()[:2]
for i,f in enumerate(CYCLE8):
    r=build(f)
    open(f'{out}/parts-{i:02d}.txt','w').write('\n'.join(hdr+[''.join(x) for x in labels(r)])+'\n')
