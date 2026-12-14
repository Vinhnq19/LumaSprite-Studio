"""Transfer a normalized side-view idle to neutral joint positions, with planted feet."""
import argparse
import json
import math
from pathlib import Path


def apply_idle(motion, target):
    height, rest = target['height'], target['rest']
    if not math.isfinite(height) or height <= 0:
        raise ValueError('height must be finite and positive')
    indices = motion['samples']
    if not indices or any(type(k) is not int or not 0 <= k < len(motion['frames']) for k in indices):
        raise ValueError('invalid sample indices')
    poses = [motion['frames'][k] for k in indices]
    joints = set(rest)
    if not {'footN', 'footF'} <= joints:
        raise ValueError('missing foot anchors')
    for pose in [rest, *poses]:
        if set(pose) != joints:
            raise ValueError('source and target joint names must match')
        if any(len(p) != 2 or not all(map(math.isfinite, p)) for p in pose.values()):
            raise ValueError('expected finite 2D coordinates')
    centres = {k: [sum(p[k][a] for p in poses) / len(poses) for a in (0, 1)] for k in rest}
    frames = []
    for p in poses:
        frame = {}
        for k, neutral in rest.items():
            if k in ('footN', 'footF'):
                frame[k] = list(neutral)
            else:
                frame[k] = [round(x + (p[k][a] - centres[k][a]) * height, 5)
                            for a, x in enumerate(neutral)]
        frames.append(frame)
    return frames


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    for name in ('motion', 'target', 'output'):
        cli.add_argument(name, type=Path)
    args = cli.parse_args()
    motion, target = [json.loads(f.read_text(encoding='utf-8-sig')) for f in (args.motion, args.target)]
    result = apply_idle(motion, target)
    with args.output.open('x', encoding='utf-8') as output:
        json.dump(result, output, indent=1, allow_nan=False)
