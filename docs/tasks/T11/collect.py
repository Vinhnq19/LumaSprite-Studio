"""One-time import of the local T10/T11 art archive. Run at the Studio root."""
import hashlib
import json
import shutil
from pathlib import Path

from PIL import Image

cache = Path('.cache/sprites/balanced-knight-03')
review = Path('out/review/balanced-knight-03')
hurt = cache / 'hurt-refine'
ranger = cache.parent / 'forest-ranger-new'
lib = Path('assets/animation-library')
hero = Path('assets/characters/balanced-knight')
scout = hero.parent / 'forest-ranger'


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def read(p):
    return json.loads(p.read_text(encoding='utf-8-sig'))


def save(p, obj):
    p.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(obj, ensure_ascii=False, indent=2) + '\n'
    if p.exists() and p.read_text(encoding='utf8') != raw:
        raise ValueError(f'Existing version differs: {p}')
    p.write_text(raw, encoding='utf8', newline='\n')


def copy(src, dst):
    dst.parent.mkdir(parents=True, exist_ok=True)
    if not dst.exists():
        shutil.copyfile(src, dst)
    if sha(src) != sha(dst):
        raise ValueError(dst)
    return sha(src)


def main():
    if not __debug__:
        raise RuntimeError('Assertions required')
    spec = Path('docs/tasks/T11-animation-toolkit.md').read_text(encoding='utf8')
    for root in [hurt, review/'hurt-refine', ranger, review.parent/'forest-ranger-new/standing']:
        listing = root/'SHA256.txt'
        assert sha(listing).upper() in spec
        for line in listing.read_text(encoding='utf-8-sig').splitlines():
            digest, name = line.split('  ',1)
            assert sha(root/name.replace('\\','/')) == digest.lower(), name
    inv = read(hurt/'inventory.json')
    for file, digest in {**inv['lists'], **inv['sha256']}.items():
        assert sha(Path(file)) == digest, file
    clips = inv['clips']
    approved = dict(status='owner-approved', date='2026-12-14', via='chat')
    profile = read(ranger/'profile.json')
    profile.update(status='owner-approved', approval=approved)
    for f in ('standing-64.png','standing-64.txt'):
        copy(ranger/f,scout/'media'/f)
    save(scout/'profile.json',profile)
    media = hero/'media'
    copy(review.parent/'balanced-knight-01/Sau-khi-cham/jump-68F97E.png', media/'palette-T08.png')
    baseline = clips['Idle']['frames'][0]['joints']
    palette = set()
    for key in clips:
        c = clips[key]
        folder = Path(c['directory'])
        sheet = Path(c['sheet'])
        scene = Path(c['scene'])
        keys = c['frames']
        extras = read(Path(c['projection']))
        if key == 'Hurt':
            folder = review/'hurt-refine'
            sheet = folder/'sheet.png'
            scene = hurt/'v2/poses.blend'
            extras = read(hurt/'v2/projected.json')
            for f,pose in zip(keys,extras,strict=True):
                f['joints'] = {k:pose[k] for k in baseline}
            assert read(folder/'durations.json') == [f['ms'] for f in keys]
        if key == 'Attack':
            scene = cache/'attack-continuous/v6/poses.blend'
            for pose, frame in zip(read(scene.parent/'projected.json'),keys,strict=True):
                assert all(pose[k]==frame['joints'][k] for k in baseline)
        sceneName = key if key in ('Jump','Idle','Run','Attack','Hurt') else 'Finish'
        copy(scene,media/'scenes'/f'{sceneName}.blend')
        out = media/key
        copy(sheet,out/'sheet.png')
        for color in Image.open(sheet).convert('RGBA').getcolors():
            if color[1][3]:
                palette.add('#'+bytes(color[1][:3]).hex())
        for f in dict(Jump=['joints.json'],Dash=['wind.png','dust.png','path.json'],
                      Slide=['wind.png','dust.png','path.json'],Attack=['trail.png']).get(key,[]):
            copy(folder/f,out/f)
        offsets = dict(Idle=31,Run=1,Hurt=31,Attack=31,Death=35,Crouch=46,Dash=52,Slide=62)
        frames = []
        for i,f in enumerate(keys):
            joints = f['joints']
            contacts = [s for s in 'NF' if joints['foot'+s][1] == 50]
            row = dict(index=i,ms=f['ms'],dy=f['dy'],contacts=contacts,joints=joints,
                       blender=([11,12,13,*range(21,29),18,19,20][i] if key=='Jump' else offsets[key]+i))
            if isinstance(extras,list):
                row['attachments'] = {k:v for k,v in extras[i].items() if k not in baseline}
            frames.append(row)
        timeline = dict(version=1,name=key,source='balanced-knight',pivot=c['pivot'],
                        canvas=[2*c['pivot'][0],64],count=len(keys),duration=c['ms'],
                        end='loop' if key in ('Run','Idle') else 'hold' if key=='Death' else 'Idle',
                        lockFeet=key in ('Idle','Hurt'),frames=frames)
        if key=='Jump':
            timeline['rangesInclusive'] = dict(launch=[0,2],Jump=[3,5],UptoFall=[6,7],Fall=[8,10],land=[11,13])
            timeline['repeatByState'] = ['Jump','Fall']
        if key in ('Dash','Slide'):
            timeline['travel'] = read(folder/'path.json')
        save(lib/(key+'.json'),timeline)
        print(key, len(frames),c['ms'])
    save(hero/'profile.json',dict(id='balanced-knight',height=47,pivot=[32,53],canvas=[64,64],
         facing='right',joints=baseline,palette=sorted(palette),approval=approved))
    save(hero/'manifest.json',dict(version=1,clips=list(clips),approval=approved,hurt='hurt-refine/v2',
         reference='T10 with Idle B8 final timing, original Run, Jump B flight4, Finish-2, T11 Hurt v2',
         historicalExceptions=dict(Run=['N1','N2','N3','N4'],Idle=['I1','I4'],Death=['D3'],Hurt=['H1','H2']),
         hashes={f.relative_to(hero).as_posix():sha(f) for f in sorted(media.rglob('*')) if f.is_file()}))


if __name__ == '__main__':
    main()
