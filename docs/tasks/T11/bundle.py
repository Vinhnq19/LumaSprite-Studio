"""Local delivery only. Whitelist every input. No archive writes over an existing version."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib
import json
import sys

out=Path(sys.argv[1])
out.parent.mkdir(parents=True,exist_ok=True)
demo=Path('.cache/sprites/forest-ranger-new/animation')
hero=Path('assets/characters/balanced-knight')
scout=hero.parent/'forest-ranger'
entries={}


def include(path, dest=None):
    path=Path(path)
    name=Path(dest or path).as_posix()
    if path.is_symlink() or not path.is_file() or name in entries:
        raise ValueError(path)
    entries[name]=path


def read(path):
    return json.loads(path.read_text(encoding='utf8'))


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


for file in ('src/rig/retarget-motion.ts','scripts/retarget-motion.ts','scripts/pack-motion.ts',
             'scripts/motion-scene.py','scripts/check-motion.py','test/retarget-motion.test.ts',
             'docs/animation/README.md','docs/lessons/animation.md','docs/animation/T11-results.md',
             'docs/tasks/T11/replay.py',
             '.agents/skills/sprite-animation/SKILL.md','.agents/skills/sprite-animation/scripts/gate.py',
             '.claude/skills/sprite-animation/SKILL.md','.claude/skills/sprite-animation/scripts/gate.py'):
    include(file)
for f in (hero/'manifest.json',hero/'profile.json',scout/'profile.json'):
    include(f)
manifest=read(hero/'manifest.json')
for name in manifest['clips']:
    include('assets/animation-library/'+name+'.json')
for f,expected in manifest['hashes'].items():
    assert digest(hero/f)==expected,f
    include(hero/f)
for f in ['standing-64.txt','standing-64.png']:
    assert digest(scout/'media'/f)==read(scout/'profile.json')['sha256'][f]
    include(scout/'media'/f)
for script in ['paint.mjs','direct.mjs']:
    include(demo/script,Path('examples/animation/forest-ranger/demo')/script)
for name in ('Idle','Run','Hurt'):
    for variant in ('art','auto'):
        path=demo/variant/name
        for file in ['sheet.png','journal.json']:
            include(path/file,Path('examples/animation/forest-ranger/reference')/variant/name/file)
        include(path.parent/(name+'.json'),Path('examples/animation/forest-ranger/reference')/variant/(name+'.json'))
for variant in ('art','auto'):
    for name in ('poses.blend','projected.json','timeline.json'):
        include(demo/variant/name,Path('examples/animation/forest-ranger/reference')/variant/name)
include(demo/'art/changes.json','examples/animation/forest-ranger/reference/art/changes.json')
with ZipFile(out,'x',ZIP_DEFLATED) as z:
    for name,path in sorted(entries.items()):
        z.write(path,name)
    z.writestr('T11-SHA256.json',json.dumps({n:digest(p) for n,p in entries.items()},indent=2))
print(len(entries),digest(out))
