"""Run inside a clean Studio checkout with the local T11 bundle extracted."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys

if not __debug__:
    raise SystemExit('Assertions required')
blender=sys.argv[1]
demo=Path('examples/animation/forest-ranger/demo')
reference=demo.parent/'reference'
hero=Path('assets/characters/balanced-knight')
library=Path('assets/animation-library')
target=hero.parent/'forest-ranger/profile.json'
work=demo/'result'


def load(path):
    return json.loads(path.read_text(encoding='utf8'))


def run(*args,code=0):
    done=subprocess.run([str(x) for x in args])
    if done.returncode!=code:
        raise RuntimeError((args,done.returncode))


def scene(file,mode,folder,*clips):
    run(blender,'-b','--factory-startup','--disable-autoexec',file,'--python-exit-code',1,
        '--python','scripts/motion-scene.py','--',mode,folder,*clips)


def pack(track,profile,src,dst):
    run('node','scripts/pack-motion.ts',track,profile,src,dst)


def check(path,*args,code=0):
    run(sys.executable,'-I','-B','scripts/check-motion.py',path,*args,code=code)


for path,digest in load(Path('T11-SHA256.json')).items():
    assert hashlib.sha256(Path(path).read_bytes()).hexdigest()==digest,path
for v in ['auto','art']:
    (demo/v).mkdir()
clips=['Idle','Run','Hurt']
for n in clips:
    run('node','scripts/retarget-motion.ts',library/(n+'.json'),hero/'profile.json',target,
        demo/'auto'/(n+'.json'),demo/'auto'/(n+'.png'))
run('node',demo/'direct.mjs')
for v in ['auto','art']:
    d=demo/v
    for n in clips:
        assert load(d/(n+'.json'))==load(reference/v/(n+'.json'))
    scene(hero/'media/scenes/Hurt.blend','build',d,*clips)
    scene(d/'poses.blend','project',d)
    assert load(d/'projected.json')==load(reference/v/'projected.json')
    scene(d/'poses.blend','extract',d)
    for n in clips:
        assert load(d/'edited'/(n+'.json'))==load(d/(n+'.json'))
run('node',demo/'paint.mjs')
for v in ['auto','art']:
    for n in clips:
        d=demo/v/n
        assert (d/'sheet.png').read_bytes()==(reference/v/n/'sheet.png').read_bytes(),(v,n)
        pack(d.parent/(n+'.json'),target,d,work/v/n)
        check(work/v/n)
for n in load(hero/'manifest.json')['clips']:
    pack(library/(n+'.json'),hero/'profile.json',hero/'media'/n/'sheet.png',work/'Knight'/n)
check(work/'Knight','--knight',code=1)
out=load(work/'Knight/checks.json')
assert {n:c['failed'] for n,c in out.items() if c['failed']}==load(hero/'manifest.json')['historicalExceptions']
print('Replay complete. 78 Knight + 40 Ranger, six sheets byte-identical. Historical failures preserved.')
