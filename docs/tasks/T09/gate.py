"""T09 gate: technical checks for a run or jump sheet (64x64 cells, left to right).

Usage: python -I docs/tasks/T09/gate.py run|jump SHEET.png [--palette REF.png] [--json OUT.json]

Measures only. It never judges art; the owner does that. Needs Pillow and NumPy.
H = height of the standing frame (47 px for Balanced Knight 01).
"""
import argparse, json, sys
from collections import deque
import numpy as np
from PIL import Image

OUTLINE = (19, 18, 43)
EYE = {(54, 244, 255), (106, 235, 206)}
GROUND = 53          # lowest row of the standing pose inside the 64x64 cell
H = 47
JUMP_WORLD_Y = [0, 0, 0, -4, -10, -13, -9, 0, 0, 0]

def cells(path):
    im = np.array(Image.open(path).convert('RGBA'))
    return [im[:, i * 64:(i + 1) * 64] for i in range(im.shape[1] // 64)]

def components(mask, diag):
    seen = np.zeros_like(mask, bool); sizes = []
    nb = [(1, 0), (-1, 0), (0, 1), (0, -1)] + ([(1, 1), (1, -1), (-1, 1), (-1, -1)] if diag else [])
    for y, x in zip(*np.nonzero(mask)):
        if seen[y, x]: continue
        q = deque([(y, x)]); seen[y, x] = True; n = 0
        while q:
            cy, cx = q.popleft(); n += 1
            for dy, dx in nb:
                yy, xx = cy + dy, cx + dx
                if 0 <= yy < mask.shape[0] and 0 <= xx < mask.shape[1] and mask[yy, xx] and not seen[yy, xx]:
                    seen[yy, xx] = True; q.append((yy, xx))
        sizes.append(n)
    return sizes

def frame(a):
    m = a[..., 3] > 0
    rgb = a[..., :3]
    ys, xs = np.nonzero(m)
    top, bot = int(ys.min()), int(ys.max())
    h = bot - top + 1
    eye = [x for y, x in zip(ys, xs) if tuple(rgb[y, x]) in EYE]
    ex = float(np.mean(eye)) if eye else float('nan')
    feet = xs[ys >= bot - 5]
    low = xs[ys >= top + 0.6 * h]
    # lone pixel: no 8-neighbour of the same colour
    lone = 0; lone_xy = []
    for y, x in zip(ys, xs):
        c = rgb[y, x]; ok = False
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == dx == 0: continue
                yy, xx = y + dy, x + dx
                if 0 <= yy < 64 and 0 <= xx < 64 and m[yy, xx] and (rgb[yy, xx] == c).all(): ok = True
        if not ok:
            lone += 1
            if tuple(c) not in EYE: lone_xy.append([int(x), int(y)])
    edge = 0; edge_dark = 0; breaks = []
    for y, x in zip(ys, xs):
        if any(not (0 <= y + dy < 64 and 0 <= x + dx < 64) or not m[y + dy, x + dx] for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1))):
            edge += 1
            if tuple(rgb[y, x]) == OUTLINE: edge_dark += 1
            else: breaks.append([int(x), int(y)])
    d = m & np.all(rgb == OUTLINE, -1)
    clumps = int((d[:-1, :-1] & d[1:, :-1] & d[:-1, 1:] & d[1:, 1:]).sum())
    parts = components(m, diag=False)
    return dict(top=top, bot=bot, h=h, w=int(xs.max() - xs.min() + 1), n=int(m.sum()),
                lean=ex - float(np.mean(feet)), rear=ex - float(low.min()),
                lone_pct=100 * lone / int(m.sum()), lone_xy=lone_xy,
                outline_pct=100 * edge_dark / edge, outline_breaks=breaks, dark_clumps=clumps,
                parts=len(parts), specks=[s for s in parts if s < max(parts)],
                colours={'#%02x%02x%02x' % tuple(c) for c in rgb[m]})

def change_pct(a, b):
    ma, mb = a[..., 3] > 0, b[..., 3] > 0
    diff = (ma != mb) | (ma & mb & (a[..., :3] != b[..., :3]).any(-1))
    return 100 * diff.sum() / ((ma.sum() + mb.sum()) / 2)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('kind', choices=['run', 'jump']); ap.add_argument('sheet')
    ap.add_argument('--palette'); ap.add_argument('--json')
    o = ap.parse_args()
    fr = cells(o.sheet); F = [frame(a) for a in fr]
    pal = set().union(*(frame(a)['colours'] for a in cells(o.palette))) if o.palette else None
    used = set().union(*(f['colours'] for f in F))
    ch = [change_pct(fr[i], fr[(i + 1) % len(fr)]) for i in range(len(fr) - (o.kind == 'jump'))]
    g = []
    def gate(id, text, value, ok): g.append(dict(id=id, rule=text, value=value, pass_=bool(ok)))
    # ---- graphics (both kinds)
    gate('G1', 'palette: 0 colours outside the reference palette', sorted(used - pal) if pal else 'no --palette', pal is None or not (used - pal))
    gate('G2', 'mean lone px (8-dir) <= 8.0 %', round(float(np.mean([f['lone_pct'] for f in F])), 2), np.mean([f['lone_pct'] for f in F]) <= 8.0)
    gate('G3', 'max lone px in any frame <= 9.0 %', round(max(f['lone_pct'] for f in F), 2), max(f['lone_pct'] for f in F) <= 9.0)
    gate('G4', 'outer edge is 100 % outline colour (no breaks)', [len(f['outline_breaks']) for f in F], all(not f['outline_breaks'] for f in F))
    gate('G5', 'no detached specks (one 4-connected silhouette)', [f['specks'] for f in F], all(not f['specks'] for f in F))
    base = frame(cells(o.palette)[0])['dark_clumps'] if o.palette else F[0]['dark_clumps']
    gate('G6', f'2x2 outline clumps per frame <= standing pose ({base}) + 4', [f['dark_clumps'] for f in F], all(f['dark_clumps'] <= base + 4 for f in F))
    gate('G7', 'colours per frame within 3 of the clip median', [len(f['colours']) for f in F],
         max(abs(len(f['colours']) - np.median([len(x['colours']) for x in F])) for f in F) <= 3)
    gate('G8', 'pixel change between neighbour frames >= 70 % (min)', round(min(ch), 1), min(ch) >= 70)
    if o.kind == 'run':
        tops = [f['top'] for f in F]
        gate('R2', 'mean lean (eye x - feet x) >= 0.25 H (12 px)', round(float(np.mean([f['lean'] for f in F])), 1), np.mean([f['lean'] for f in F]) >= 0.25 * H)
        gate('R3', 'head bob >= 0.1 H (5 px), lowest at a down frame (2 or 6)', [max(tops) - min(tops), [i + 1 for i, t in enumerate(tops) if t == max(tops)]],
             max(tops) - min(tops) >= 0.1 * H and any(t == max(tops) for i, t in enumerate(tops) if i in (1, 5)))
        gate('R4', '>= 2 of 8 frames with both feet >= 2 px off the ground', sum(GROUND - f['bot'] >= 2 for f in F), sum(GROUND - f['bot'] >= 2 for f in F) >= 2)
        gate('R5', 'mean height <= 0.92 H', round(float(np.mean([f['h'] for f in F])) / H, 3), np.mean([f['h'] for f in F]) <= 0.92 * H)
        gate('R5b', 'width varies >= 25 %', round(100 * (max(f['w'] for f in F) / min(f['w'] for f in F) - 1)), max(f['w'] for f in F) >= 1.25 * min(f['w'] for f in F))
        gate('R9', 'second half is not a copy of the first (head y or lean differs in >= 2 of 4 pairs)',
             sum(F[i]['top'] != F[i + 4]['top'] or abs(F[i]['lean'] - F[i + 4]['lean']) >= 1 for i in range(4)),
             sum(F[i]['top'] != F[i + 4]['top'] or abs(F[i]['lean'] - F[i + 4]['lean']) >= 1 for i in range(4)) >= 2)
    else:
        tops = [f['top'] for f in F]
        gate('J1', 'take-off squash: head drops >= 0.15 H (7 px) in frames 2-3', max(tops[1:3]) - tops[0], max(tops[1:3]) - tops[0] >= 0.15 * H)
        gate('J2', 'apex (frame 6): feet >= 16 px above ground after world offset', 53 - F[5]['bot'] - JUMP_WORLD_Y[5], 53 - F[5]['bot'] - JUMP_WORLD_Y[5] >= 16)
        gate('J3', 'landing: head drops >= 0.1 H (5 px) in frames 9-10', max(tops[8:10]) - tops[0], max(tops[8:10]) - tops[0] >= 0.1 * H)
        rear = [round(F[i]['rear'], 1) for i in range(5, 9)]
        gate('J6', 'trailing leg tucked in frames 6-9: eye x - rearmost low pixel <= 14 px', rear, max(rear) <= 14)
    out = dict(sheet=o.sheet, kind=o.kind, gates=g,
               frames=[{k: (v if k != 'colours' else len(v)) for k, v in f.items()} for f in F])
    for x in g: print(('PASS ' if x['pass_'] else 'FAIL ') + x['id'], x['rule'], '->', x['value'])
    if o.json: json.dump(out, open(o.json, 'w'), indent=1)
    sys.exit(0 if all(x['pass_'] for x in g) else 1)

main()
