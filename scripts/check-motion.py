"""Verify native PNG/grid/GIF packages. Run at the Studio root with -I -B."""
from pathlib import Path
from PIL import Image
import argparse
import hashlib
import json
import runpy
import subprocess
import sys

import numpy as np

if not __debug__:
    raise SystemExit('Do not disable assertions')
gate_path = Path('.agents/skills/sprite-animation/scripts/gate.py')
gate = runpy.run_path(str(gate_path))


def read(p):
    return json.loads(p.read_text(encoding='utf-8-sig'))


def sha(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def rgba(im):
    a = np.array(im.convert('RGBA'))
    a[a[:,:,3] == 0] = 0
    return a


def verify_gif(file, frames, ms, loop):
    with Image.open(file) as gif:
        assert gif.n_frames == len(frames) and gif.info.get('loop') == (0 if loop else None), file
        for i, (img,t) in enumerate(zip(frames,ms,strict=True)):
            gif.seek(i)
            assert gif.info['duration'] == t and np.array_equal(rgba(gif),img), (file,i)


def checks(folder, reference=None):
    track = read(folder/'motion.json')
    name = track['name']
    w,h = track['canvas']
    if h != 64:
        raise ValueError('64 px high cells required')
    for f,digest in read(folder/'sha256.json').items():
        assert sha(folder/f)==digest,f
    ms = read(folder/'durations.json')
    assert ms == [k['ms'] for k in track['frames']] and sum(ms)==track['duration']
    frames = gate['cells'](folder/'sheet.png',w)
    assert len(frames)==len(ms)==track['count']
    for i,a in enumerate(frames):
        assert set(np.unique(a[:,:,3]))=={0,255}
        with Image.open(folder/f'{i:02d}.png') as im:
            assert im.mode=='RGBA' and np.array_equal(a,np.array(im))
    verify_gif(folder/'clip.gif',frames,ms,track['end']=='loop')
    args=['noise']
    if reference:
        assert np.array_equal(np.hstack(frames),np.array(Image.open(reference/name/'sheet.png')))
        if name!='Idle':
            args=['staged' if name=='Jump' else name.lower()]
    cmd=[sys.executable,'-I','-B',str(gate_path),*args,str(folder/'sheet.png'),'--cell-w',str(w),
         '--timing',str(folder/'durations.json'),'--json',str(folder/'gates.json')]
    if reference:
        cmd.extend(['--palette',str(reference/'palette-T08.png')])
        if name=='Jump':
            cmd.extend(['--joints',str(reference/name/'joints.json')])
        if name=='Attack':
            cmd.extend(['--trail',str(reference/name/'trail.png'),'--idle-sheet',str(reference/'Idle/sheet.png')])
        if name in ('Dash','Slide'):
            cmd.append('--brake')
    run=subprocess.run(cmd,stdout=subprocess.PIPE,text=True)
    if run.returncode not in (0,1):
        raise SystemExit(run.returncode)
    results=read(folder/'gates.json')['gates']
    assert (run.returncode==0)==all(g['pass_'] for g in results)
    if reference and name=='Idle':
        # Old command requires six frames. Report the original formulas, unchanged, on eight keys.
        def record(code,rule,value,ok):
            results.append(dict(id=code,rule=rule,value=value,pass_=bool(ok)))
        gate['idle_checks'](record,frames,[gate['frame'](a) for a in frames],
                            [gate['change_pct'](a,frames[(i+1)%len(frames)]) for i,a in enumerate(frames)])
    failed=[r['id'] for r in results if not r['pass_']]
    print(folder,len(frames),sum(ms),'FAIL '+','.join(failed) if failed else 'PASS')
    result=dict(frames=len(frames),ms=sum(ms),gifVerified=True,failed=failed,gates=results)
    (folder/'checks.json').write_text(json.dumps(result,indent=1,allow_nan=False),encoding='utf8')
    return result


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('folder',type=Path)
    parser.add_argument('--knight',action='store_true')
    opt=parser.parse_args()
    if opt.knight:
        hero=Path('assets/characters/balanced-knight')
        manifest=read(hero/'manifest.json')
        for f,digest in manifest['hashes'].items():
            assert sha(hero/f)==digest,f
        report={n:checks(opt.folder/n,hero/'media') for n in manifest['clips']}
        (opt.folder/'checks.json').write_text(json.dumps(report,indent=1),encoding='utf8')
        if any(v['failed'] for v in report.values()):
            sys.exit(1)
    elif checks(opt.folder)['failed']:
        sys.exit(1)


if __name__=='__main__':
    main()
