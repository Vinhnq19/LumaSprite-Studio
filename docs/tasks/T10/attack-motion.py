"""Compare two local T10 Attack revisions. No art verdict or pass threshold."""
import argparse
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image


def steps(points):
    return [round(math.dist(a, b), 2) for a, b in zip(points, points[1:])]


def metrics(folder):
    poses = json.loads((folder / "projected.json").read_text(encoding="utf-8-sig"))
    with Image.open(folder / "trail.png") as im:
        if im.size != (96 * 9, 64) or len(poses) != 9 or "A" not in im.getbands():
            raise ValueError("Expected 9 poses and a 9-cell 96x64 alpha mask")
        a, b = np.split(np.asarray(im.getchannel("A")) > 0, 9, axis=1)[5:7]
    if not a.any() or not b.any():
        raise ValueError("Missing visible trail on frame 6 or 7")
    hand = [p["handN"] for p in poses]
    tip = [p["tip"] for p in poses]
    angles = []
    for (u, v), (x, y) in zip(hand, tip):
        if not (0 <= u < 96 and 0 <= v < 64 and 0 <= x < 96 and 0 <= y < 64):
            raise ValueError("Point outside native canvas")
        if (u, v) == (x, y):
            raise ValueError("Undefined direction")
        angles.append(math.degrees(math.atan2(y-v, x-u)))
    # Unwrap the first five poses only. A full sweep can exceed 180 degrees.
    turns = np.diff(np.unwrap(np.radians(angles[:5])))
    signs = np.sign(turns[np.abs(turns) > 1e-9])
    overlap = int((a & b).sum())
    return dict(hand=hand, tip=tip, head=[p["head"] for p in poses],
                angle=[round(x, 1) for x in angles],
                reversals=int(np.count_nonzero(np.diff(signs))),
                handSteps=steps(hand), tipSteps=steps(tip),
                arc6=int(a.sum()), arc7=int(b.sum()), overlap=overlap,
                retained=round(100 * overlap / int(a.sum()), 2),
                iou=round(100 * overlap / int((a | b).sum()), 2),
                tipOnTrail=[bool(m[y, x]) for (x, y), m in zip(tip[5:7], (a, b))])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before", type=Path)
    parser.add_argument("after", type=Path)
    args = parser.parse_args()
    print(json.dumps(dict(before=metrics(args.before), after=metrics(args.after)),
                     indent=2, allow_nan=False))
