"""Read-only audit of the selected T10 originals. Run from Studio with python -I -B."""
from pathlib import Path
import hashlib
import json
import math
from PIL import Image

if not __debug__:
    raise SystemExit('Checks require assertions')
CACHE = Path('.cache/sprites/balanced-knight-03')
OUT = Path('out/review/balanced-knight-03')
JOINTS = 'hip neck head elbowN handN elbowF handF kneeN footN kneeF footF'.split()
PINS = {}
LISTS = {}
USED = {}


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def catalog(root):
    listing = root / 'SHA256.txt'
    LISTS[listing.as_posix()] = sha(listing)
    for line in listing.read_text(encoding='utf-8-sig').splitlines():
        digest, name = line.split('  ', 1)
        PINS[root / name.replace('\\', '/')] = digest.lower()


def check(path):
    digest = sha(path)
    assert PINS.get(path) == digest, (path, digest, PINS.get(path))
    USED[path.as_posix()] = digest
    return path


def data(path):
    return json.loads(check(path).read_text(encoding='utf-8-sig'))


def rgba(path, size):
    with Image.open(check(path)) as im:
        assert im.size == size and im.mode == 'RGBA', path
        assert set(im.getchannel('A').tobytes()) == {0, 255}, path
        return im.tobytes()


def audit(name, src, dst, count, duration):
    w = 96 if name == 'Attack' else 64
    poses = data(src / 'projected.json')
    key = src if name in ('Run', 'Idle') else src.parent
    if name == 'Jump':
        key = CACHE / 'denoise/flight3'
        assert data(key / 'projected.json') == poses
    check(key / 'poses.blend')
    if name == 'Attack':
        check(CACHE / 'attack-continuous/v6/poses.blend')
    if name == 'Jump':
        schedule = data(dst / 'timing.json')
        sheet = dst / 'jump-after.png'
        poses = poses['jump'][:3]+poses['Jump']+poses['UptoFall']+poses['Fall']+poses['jump'][-3:]
        assert [f['dy'] for f in schedule] == [0,0,0,-4,-8,-11,-13,-13,-11,-8,-4,0,0,0]
    else:
        if name == 'Run':
            poses = poses['run']
        times = data(dst / 'durations.json')
        schedule = [dict(file=f'{i:02d}.png', ms=t, dy=0) for i,t in enumerate(times)]
        sheet = OUT / 'run-sheet.png' if name == 'Run' else dst / 'sheet.png'
    assert len(poses) == len(schedule) == count
    assert all(type(f['ms']) is int and f['ms'] > 0 for f in schedule)
    assert sum(f['ms'] for f in schedule) == duration
    if name in ('Slide','Dash'):
        for part in ['path.json','wind.png','dust.png']:
            check(dst / part)
    if name == 'Attack':
        assert [f['ms'] for f in schedule[5:7]] == [70,70]
        check(dst / 'trail.png')
    pixels = rgba(sheet, (count*w,64))
    images = []
    for i,(pose,frame) in enumerate(zip(poses,schedule,strict=True)):
        for joint in JOINTS:
            assert len(pose[joint]) == 2 and all(map(math.isfinite,pose[joint]))
        file = frame['file']
        ref = rgba(dst / file, (w,64))
        source = src / file.removeprefix('segments/')
        if name == 'Idle':
            source = src / 'native' / file
        assert rgba(source, (w,64)) == ref, source
        stride = w*4
        assert ref == b''.join(pixels[j:j+stride] for j in range(i*stride,len(pixels),count*stride)), file
        images.append(dict(**frame, source=source.as_posix(), joints={k:pose[k] for k in JOINTS}))
    return dict(sheet=sheet.as_posix(), scene=(key/'poses.blend').as_posix(), projection=(src/'projected.json').as_posix(),
                directory=dst.as_posix(), pivot=[w//2,53], ms=duration, frames=images)


def main():
    for folder in ('run','idle-8','n2','denoise','attack-continuous','finish-2','hurt-3'):
        catalog(CACHE / folder)
    for folder in ('','idle-final','finish-2','hurt-3'):
        catalog(OUT / folder)
    clips = {}
    for name,source,target,n,ms in [
            ('Idle','idle-8/B8','idle-final',8,1600),('Run','run','run',8,640),
            ('Jump','n2/flight4','n2',14,1360),('Hurt','hurt-3/b/Hurt','hurt-3/B',4,400),
            *[(k,'finish-2/r2/'+k,'finish-2/'+k,n,t) for k,n,t in
              (('Attack',9,840),('Death',11,1100),('Crouch',6,600),('Dash',10,1000),('Slide',8,800))]]:
        clips[name] = audit(name,CACHE/source,OUT/target,n,ms)
    print(json.dumps(dict(clips=clips,sha256=USED,lists=LISTS),indent=1))


if __name__ == '__main__':
    main()
