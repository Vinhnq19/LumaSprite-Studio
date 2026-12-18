"""T16D: a generated backdrop picture -> its real 1x pixels, via Agent Sprite Forge's snap_picture.

pixel_look.py master refuses backdrops (no figure on a key colour for the sky, cells under 8 px for wide layers),
so this calls the same grid finder directly: each cell of the picture's own grid becomes one pixel (median of its
inner part), magenta cells become transparent, colours merge in OKLab. No resizing, no point sampling.

Run with Forge's Python:
  D:/LumaSprite-Tools/Agent-Sprite-Forge/.venv/Scripts/python.exe scripts/mistfen-backdrop-snap.py <in.png> <out.png> [--sky] [--colors N]
"""
import argparse
import json
import sys

FORGE = "D:/LumaSprite-Tools/Agent-Sprite-Forge/skills/generate2dsprite/scripts"
sys.path.insert(0, FORGE)
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402
from forge_pixelgrid import drop_key_mixed, remove_islands, snap_picture  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("src")
ap.add_argument("dst")
ap.add_argument("--sky", action="store_true", help="whole picture is the layer: no key colour")
ap.add_argument("--colors", type=int, default=12)
ap.add_argument("--despeckle", action="store_true", help="inner lone pixels take their neighbours' majority colour")
args = ap.parse_args()

rgb = np.asarray(Image.open(args.src).convert("RGB"))
# The sky has no magenta; a key it cannot contain keeps every cell opaque.
key = (1, 254, 1) if args.sky else (255, 0, 255)
result = snap_picture(rgb, colors=args.colors, key=key, **({"key_distance": 0} if args.sky else {}))
sprite = result["sprite"]
fixes = {}
if not args.sky:
    # Edge cells half magenta stay opaque after the snap; they and specks of a few cells go.
    fixes = drop_key_mixed(sprite, key)
    # Key pockets enclosed by trees snap to magenta blends inside the figure. Mistfen colours (grey-blue, moss,
    # mud, outline #12171d) all have (r+b)/2 - g under 5; blends with magenta, even dark ones, are above 12 and
    # bluer than green. Warm lamp colours (E #995233) score high but have b < g, so they stay.
    c = sprite[..., :3].astype(int)
    pocket = (sprite[..., 3] > 0) & ((c[..., 0] + c[..., 2]) / 2 - c[..., 1] > 12) & (c[..., 2] > c[..., 1])
    sprite[pocket] = 0
    fixes["pockets"] = int(pocket.sum())
    fixes["islands"] = remove_islands(sprite, smallest=4)
if args.despeckle:
    # A lone pixel (no 4-neighbour of its colour) with four opaque neighbours joins the colour most of them share.
    # Edge pixels next to transparency stay, so the silhouette is not shaved. One pass, from a copy, so order does not matter.
    src = sprite.copy()
    h, w = src.shape[:2]
    changed = 0
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            here = tuple(src[y, x])
            near = [tuple(src[y + dy, x + dx]) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]
            if here[3] == 0 or here in near or any(n[3] == 0 for n in near):
                continue
            counts = sorted((near.count(c) for c in set(near)), reverse=True)
            top = max(set(near), key=near.count)
            # Only a clear winner: a 2-2 tie has no majority and the pixel stays.
            if counts[0] >= 2 and (len(counts) == 1 or counts[0] > counts[1]):
                sprite[y, x] = top
                changed += 1
    fixes["despeckled"] = changed
Image.fromarray(sprite, "RGBA").save(args.dst)
print(json.dumps({"out": args.dst, "size": [sprite.shape[1], sprite.shape[0]], "cell": result["cell"],
                  "method": result["method"], "purity": result["purity"], "colours": len({tuple(c) for c in sprite[sprite[..., 3] > 0][:, :3]}), "fixes": fixes}))
