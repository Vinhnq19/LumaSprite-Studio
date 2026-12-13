from PIL import Image
def load(path):
    pal={};rows=[]
    for l in open(path).read().splitlines():
        p=l.split()
        if l.startswith('# ') and len(p)>=3 and p[2].startswith('#') and len(p[1])==1: pal[p[1]]=p[2]
        elif l and not l.startswith('#'): rows.append(list(l))
    return pal,rows
def save(path,pal,rows,header=None):
    out=[f'# {len(rows[0])}x{len(rows)}']+[f'# {k} {v}' for k,v in pal.items()]+[''.join(r) for r in rows]
    open(path,'w').write('\n'.join(out)+'\n')
def img(pal,rows):
    H=len(rows);W=len(rows[0]);im=Image.new('RGBA',(W,H),(0,0,0,0))
    for y,r in enumerate(rows):
        for x,c in enumerate(r):
            if c!='.': h=pal[c]; im.putpixel((x,y),tuple(int(h[i:i+2],16) for i in (1,3,5))+(255,))
    return im
def strip(frames,scale,bg=(205,205,210,255),gap=2):
    W,H=frames[0].size
    s=Image.new('RGBA',((W+gap)*len(frames)*scale,H*scale),bg)
    for i,f in enumerate(frames):
        b=Image.new('RGBA',(W,H),bg);b.alpha_composite(f)
        s.paste(b.resize((W*scale,H*scale),Image.NEAREST),(i*(W+gap)*scale,0))
    return s
def gif(frames,durs,scale,path,bg=(205,205,210,255)):
    out=[]
    for f in frames:
        b=Image.new('RGBA',f.size,bg);b.alpha_composite(f)
        out.append(b.convert('RGB').resize((f.size[0]*scale,f.size[1]*scale),Image.NEAREST))
    out[0].save(path,save_all=True,append_images=out[1:],duration=durs,loop=0,disposal=1,optimize=False)
