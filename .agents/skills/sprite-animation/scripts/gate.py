"""Check any single-row sheet for noise, or use a Balanced Knight motion profile.

Usage: python -I gate.py noise|run|jump|air|staged|idle|attack|hurt|death|crouch|dash|slide SHEET.png [--palette REF.png] [--json OUT.json] [--joints JOINTS.json] [--H 47 --ground 53 --cell-h 64 --cell-w 64]
air checks Jump (3) + UptoFall (2) + Fall (3) in playback order, including the two loop seams.
staged also applies every graphics gate to the three lead-in and three landing frames.

T10 = T09 gate + rhythm rules taken from the licensed reference run (numbers only, see T10 task file).
Any NaN measurement is a FAIL.

Measures only. It never judges art; the owner does that. Needs Pillow and NumPy.
H = height of the standing frame (47 px for Balanced Knight 01).
"""
import argparse, json, math, sys
from collections import deque
import numpy as np
from PIL import Image

OUTLINE = (19, 18, 43)
EYE = {(54, 244, 255), (106, 235, 206)}
GROUND = 53          # lowest row of the standing pose inside the 64x64 cell
H = 47
CELL_H = 64
JUMP_WORLD_Y = [0, 0, 0, -4, -10, -13, -9, 0, 0, 0]

def cells(path, width=64):
    im = np.array(Image.open(path).convert('RGBA'))
    if im.shape[0] != CELL_H or im.shape[1] % width:
        raise ValueError('expected a single row of complete cells')
    return [im[:CELL_H, i * width:(i + 1) * width] for i in range(im.shape[1] // width)]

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

def frame(a, noise_only=False, fallen=False):
    m = a[..., 3] > 0
    rgb = a[..., :3]
    ys, xs = np.nonzero(m)
    if not len(xs):
        raise ValueError('empty frame')
    if noise_only:
        return noise(rgb, m)
    top, bot = int(ys.min()), int(ys.max())
    h = bot - top + 1
    eye = [x for y, x in zip(ys, xs) if tuple(rgb[y, x]) in EYE and (fallen or y < top + 0.3 * h)]  # cyan eyes on a fallen head may be below the top band
    ex = float(np.mean(eye)) if eye else float('nan')
    feet = xs[ys >= bot - 5]
    low = xs[ys >= top + 0.6 * h]
    legs = xs[ys >= top + 0.7 * h]
    # lone pixel: no 8-neighbour of the same colour
    lone = 0; lone_xy = []
    for y, x in zip(ys, xs):
        c = rgb[y, x]; ok = False
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == dx == 0: continue
                yy, xx = y + dy, x + dx
                if 0 <= yy < CELL_H and 0 <= xx < a.shape[1] and m[yy, xx] and (rgb[yy, xx] == c).all(): ok = True
        if not ok:
            lone += 1
            if tuple(c) not in EYE: lone_xy.append([int(x), int(y)])
    edge = 0; edge_dark = 0; breaks = []
    for y, x in zip(ys, xs):
        if any(not (0 <= y + dy < CELL_H and 0 <= x + dx < a.shape[1]) or not m[y + dy, x + dx] for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1))):
            edge += 1
            if tuple(rgb[y, x]) == OUTLINE: edge_dark += 1
            else: breaks.append([int(x), int(y)])
    d = m & np.all(rgb == OUTLINE, -1)
    visible = int(m.sum())
    clumps = int((d[:-1, :-1] & d[1:, :-1] & d[:-1, 1:] & d[1:, 1:]).sum())
    parts = components(m, diag=False)
    return dict(top=top, bot=bot, h=h, w=int(xs.max() - xs.min() + 1), n=visible, eye_x=ex,
                **noise(rgb, m),
                lean=ex - float(np.mean(feet)), rear=ex - float(low.min()),
                lone_pct=100 * lone / int(m.sum()), lone_xy=lone_xy,
                outline_pct=100 * edge_dark / edge, outline_breaks=breaks, dark_clumps=clumps,
                legspan=int(legs.max() - legs.min() + 1),
                parts=len(parts), specks=[s for s in parts if s < max(parts)],
                colours={'#%02x%02x%02x' % tuple(c) for c in rgb[m]})

def noise(rgb, m):
    # Count every non-outline colour, including intentional glints. Four-neighbour components.
    counts = {}
    tiny = 0
    for colour in np.unique(rgb[m], axis=0):
        key = tuple(colour)
        if key == OUTLINE:
            continue
        region = m & (rgb == colour).all(axis=-1)
        counts[key] = int(region.sum())
        tiny += sum(n for n in components(region, diag=False) if n <= 3)
    fill = sum(counts.values())
    visible = int(m.sum())
    return dict(tiny_pct=100*tiny/fill if fill else float('nan'), tiny_visible_pct=100*tiny/visible,
                ink_pct=100*(visible-fill)/visible, banned=counts.get((34,35,68), 0),
                top3_pct=100*sum(sorted(counts.values(), reverse=True)[:3])/fill if fill else float('nan'))

def change_pct(a, b):
    ma, mb = a[..., 3] > 0, b[..., 3] > 0
    diff = (ma != mb) | (ma & mb & (a[..., :3] != b[..., :3]).any(-1))
    return 100 * diff.sum() / ((ma.sum() + mb.sum()) / 2)

def idle_checks(gate, frames, measurements, changes):
    from fractions import Fraction
    # Track the visor, so a moving scarf alone cannot count as head motion.
    rows = []
    for a, f in zip(frames, measurements):
        mask = (a[..., 3] > 0) & (np.arange(a.shape[0])[:, None] < f['top'] + .3*f['h'])
        eyes = mask & np.logical_or.reduce([(a[..., :3] == colour).all(-1) for colour in EYE])
        ys = np.nonzero(eyes)[0]
        rows.append(Fraction(int(ys.sum()), len(ys)) if len(ys) else None)
    # Subtract before conversion: e.g. 52/3 minus 46/3 is exactly two pixels.
    bob = float(max(rows) - min(rows)) if None not in rows else float('nan')
    gate('I1', 'head bob 2-3 px at H=47 (visor)',
         dict(rows=[float(r) if r is not None else float('nan') for r in rows], bob=bob), 2 <= bob <= 3)
    sizes = [[f['h'], f['w']] for f in measurements]
    gate('I2', 'height 0.94-1.00 H, width 0.55-0.61 H', sizes,
         all(.94*H <= h <= H and .55*H <= w <= .61*H for h,w in sizes))
    soles = [np.flatnonzero(a[GROUND,:,3]).tolist() for a in frames]
    contacts = [len(components(a[GROUND:GROUND+1,:,3]>0, False)) for a in frames]
    boots = [a[GROUND-1:GROUND+1,:,3] for a in frames]
    gate('I3', 'two stationary sole contacts and fixed bottom two alpha rows', soles,
         all(f['bot']==GROUND for f in measurements) and all(n==2 for n in contacts)
         and all(np.array_equal(b, boots[0]) for b in boots))
    gate('I4', '18-62% pixel change including last to first',
         [round(float(x),2) for x in changes], len(changes)==6 and all(18<=x<=62 for x in changes))

def attack_checks(gate, fr, stats, changes, idle, trail, ms):
    h = [s['h'] for s in stats]
    w = [s['w'] for s in stats]
    # Approximate poses allow two pixels, approximate area allows 10%.
    gate('A1', 'lift and windup H47', dict(heights=h, widths=w),
         all(1.12*H <= x <= 1.27*H for x in h[:2]) and max(h) <= 1.27*H
         and all(abs(v-.97*H) <= 2 for v in h[2:5])
         and all(.82*H <= v <= .88*H for v in w[2:5]))
    arcs = []
    for i in (5, 6):
        m = trail[i][:,:,3] > 0
        x = np.nonzero(m)[1]
        arcs.append(dict(width=int(np.ptp(x))+1 if x.size else 0,
                         reach=int(x.max())-48 if x.size else 0,
                         parts=len(components(m, False)),
                         outside=int((m & (fr[i][:,:,3] == 0)).sum())))
    gate('A2', 'visible connected arc, width 1.45-1.52 H, reach 1-1.1 H', arcs,
         all(v['parts']==1 and not v['outside'] and 1.45*H<=v['width']<=1.52*H
             and H<=v['reach']<=1.1*H for v in arcs)
         and all(1.45*H<=v<=1.52*H for v in w[5:7])
         and all(not a[:,:,3].any() for i,a in enumerate(trail) if i not in (5,6)))
    ref = float(np.mean([np.count_nonzero(a[:,:,3]) for a in idle]))
    ratio = [v['n']/ref if ref else float('nan') for v in stats[5:7]]
    gate('A3', 'slash area 1.8x mean idle +/-10%', ratio, all(1.62<=v<=1.98 for v in ratio))
    contacts = [len(components(a[GROUND:GROUND+1,:,3]>0,False)) for a in fr]
    gate('A4', 'grounded, follow width ~1.2 H, recovery ~0.70 x 0.88 H',
         dict(contacts=contacts, follow=w[7], recovery=[w[8],h[8]]),
         contacts==[2]*9 and all(s['bot']==GROUND for s in stats)
         and abs(w[7]-1.2*H)<=2 and abs(w[8]-.7*H)<=2 and abs(h[8]-.88*H)<=2)
    gate('A5', '9 frames, 60-80 ms slash, 100 ms others, 68-145% change',
         dict(ms=ms, changes=[round(float(v),2) for v in changes]),
         len(ms)==9 and all(type(t) is int and (60<=t<=80 if i in (5,6) else t==100)
                            for i,t in enumerate(ms)) and len(changes)==8
         and all(68<=v<=145 for v in changes))

EXTRA = {'hurt':4, 'death':11, 'crouch':6, 'dash':7, 'slide':5}


def action_checks(gate, kind, frames, stats, changes, ms, brake=False):
    h = [s['h'] for s in stats]
    w = [s['w'] for s in stats]
    lifts = [GROUND-s['bot'] for s in stats]
    def close(v, target, tolerance=1):
        return abs(v-round(H*target)) <= tolerance
    def between(values, low, high):
        return [round(float(v),2) for v in values], all(low<=v<=high for v in values)
    count = EXTRA[kind]
    gate('T1', '100 ms per frame', ms, ms == [100]*(count + (3 if brake else 0))
         and all(type(t) is int for t in ms))
    if kind != 'death':
        gate('T2', 'ground contact every frame', lifts, not any(lifts))
    if brake:
        # Measure the recovery after the reference action. Keep its original windows.
        end = h[count-1:]
        gate('BR1', 'compress, then two stages of recovery to standing', end,
             len(end)==4 and end[0]>end[1]<end[2]<end[3] and .94*H<=end[3]<=H)
        gate('BR2', 'head checks back, then recovers over the last two frames',
             [s['eye_x'] for s in stats[count-1:]],
             stats[count-1]['eye_x']>stats[count]['eye_x']<stats[count+1]['eye_x']<=stats[count+2]['eye_x'])
        h,w = h[:count],w[:count]
    if kind == 'hurt':
        gate('H1', 'height .94-.97 H, width .58-.64 H', [h,w],
             all(.94*H<=n<=.97*H for n in h) and all(.58*H<=n<=.64*H for n in w))
        eyes = [s['eye_x'] for s in stats]
        tops = [s['top'] for s in stats]
        gate('H2', 'head excursion <= 1 px', [eyes,tops],
             max(eyes)-min(eyes)<=1 and max(tops)-min(tops)<=1)
        soles = [np.flatnonzero(a[GROUND,:,3]).tolist() for a in frames]
        gate('H3', 'both feet planted', soles, all(s==soles[0] for s in soles)
             and len(components(frames[0][GROUND:GROUND+1,:,3]>0, False))==2)
        gate('H4', '70-120% between consecutive frames', *between(changes,70,120))
    elif kind == 'death':
        gate('D1', 'lift 1-4 px only on frames 2-4', lifts,
             all(1<=n<=4 if 1<=i<=3 else n==0 for i,n in enumerate(lifts)))
        gate('D2', 'height capped at 1.27 H, no clipping', h,
             max(h)<=1.27*H and all(s['top']>0 for s in stats))
        gate('D3', 'frames 7-11 height .55-.67 H, width ~1.2 H', [h[6:],w[6:]],
             all(.55*H<=n<=.67*H for n in h[6:]) and all(close(n,1.2,2) for n in w[6:]))
        gate('D4', '15-43% over 9->10 and 10->11', *between(changes[-2:],15,43))
    elif kind == 'crouch':
        gate('C1', 'three low frames and progressive rise', h,
             close(h[0],.88) and all(.67*H<=n<=.70*H for n in h[1:4])
             and h[3]<h[4]<h[5] and close(h[5],.88))
        gate('C2', 'fixed width .61-.64 H', w, len(set(w))==1 and .61*H<=w[0]<=.64*H)
    elif kind == 'dash':
        gate('DA1', 'four held frames .85 H high and wide', [h[:4],w[:4]],
             h[:4]==w[:4]==[round(.85*H)]*4)
        gate('DA2', '17-30% during hold', *between(changes[:3],17,30))
        gate('DA3', 'rise to .94 H', h[3:], h[3]<h[4]<h[5]<h[6]==round(.94*H))
    elif kind == 'slide':
        gate('S1', 'low .55 H, width ~.9 H', [h[:3],w[:3]],
             h[:3]==[round(.55*H)]*3 and all(close(n,.9,2) for n in w[:3]))
        gate('S2', '5-16% during slide', *between(changes[:2],5,16))
        gate('S3', 'rise to .64 H and .85 H', h[3:], h[3:]==[round(.64*H), round(.85*H)])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('kind', choices=['noise', 'run', 'jump', 'air', 'staged', 'idle', 'attack', *EXTRA]); ap.add_argument('sheet')
    ap.add_argument('--cell-w', type=int, default=64, help='cell width in noise mode')
    ap.add_argument('--idle-sheet'); ap.add_argument('--trail'); ap.add_argument('--timing')
    ap.add_argument('--joints', help='Blender joint measurements for jump, air or staged')
    ap.add_argument('--brake',action='store_true',help='three additional braking poses on the clean Dash or Slide body sheet')
    ap.add_argument('--palette'); ap.add_argument('--json')
    ap.add_argument('--H', type=int, default=47); ap.add_argument('--ground', type=int, default=53); ap.add_argument('--cell-h', type=int, default=64)
    o = ap.parse_args()
    if o.brake and o.kind not in ('dash','slide'):
        ap.error('--brake only applies to dash or slide')
    global H, GROUND, CELL_H
    H, GROUND, CELL_H = o.H, o.ground, o.cell_h
    if min(o.cell_w, CELL_H, H) < 1:
        ap.error('expected positive dimensions')
    if o.kind == 'attack':
        if (o.cell_w,CELL_H,H,GROUND)!=(96,64,47,53) or not all((o.palette,o.trail,o.timing,o.idle_sheet)):
            ap.error('attack requires 96x64 H47 y53, palette, idle-sheet, trail and timing')
        trail = cells(o.trail,96)
        idle = cells(o.idle_sheet)
        with open(o.timing, encoding='utf-8-sig') as fp:
            ms = json.load(fp)
        if len(trail)!=9 or len(idle)!=8 or not isinstance(ms,list):
            ap.error('expected nine masks, eight B8 frames and a duration list')
    elif o.kind != 'noise' and o.cell_w != 64:
        ap.error('T10 Run and Jump profiles require 64 px cells')
    if o.kind in EXTRA:
        if not o.timing or not o.palette or (CELL_H,H,GROUND)!=(64,47,53):
            ap.error('expected 64x64 H47 y53, --timing and --palette')
        with open(o.timing, encoding='utf-8-sig') as fp:
            ms = json.load(fp)
        if not isinstance(ms,list):
            ap.error('expected a duration list')
    fr = cells(o.sheet, o.cell_w)
    if o.kind != 'noise' and len(fr) != {'run': 8, 'jump': 10, 'air': 8, 'staged': 14, 'idle': 6, 'attack': 9, **EXTRA}[o.kind]+(3 if o.brake else 0):
        ap.error('unexpected number of frames for this action')
    if o.kind == 'idle' and not 1 <= GROUND < CELL_H:
        ap.error('idle ground outside the cell')
    if o.kind == 'staged' and not o.joints:
        ap.error('staged requires --joints for J9-J12')
    F = [frame(a, noise_only=o.kind == 'noise', fallen=o.kind=='death' and i>=5)
         for i,a in enumerate(fr)]
    ch = []
    if o.kind != 'noise':
        pal = set().union(*(frame(a)['colours'] for a in cells(o.palette))) if o.palette else None
        used = set().union(*(f['colours'] for f in F))
        ch = [change_pct(fr[i], fr[(i + 1) % len(fr)]) for i in range(len(fr) - (o.kind not in ('run','idle')))]
    g = []
    def finite(v):
        if isinstance(v, dict): return all(map(finite, v.values()))
        if isinstance(v, (list, tuple)): return all(map(finite, v))
        return not isinstance(v, (float, np.floating)) or math.isfinite(v)
    def gate(id, text, value, ok): g.append(dict(id=id, rule=text, value=value, pass_=bool(ok) and finite(value)))
    bad = [i+1 for i,f in enumerate(F) if not finite(f)]
    gate('G0', 'all measurements finite (invalid frame numbers)', bad, not bad and finite(ch))
    for code, key, text, ok in [
        ('N1','tiny_visible_pct','non-outline 1-3 px components <= 18% of visible pixels',lambda x: x <= 18),
        ('N2','ink_pct','#13122b <= 28% of visible pixels',lambda x: x <= 28),
        ('N3','top3_pct','top three cover >= 40% of non-outline pixels',lambda x: x >= 40),
        ('N4','banned','zero #222344 pixels',lambda x: x == 0)]:
        values = [f[key] for f in F]
        gate(code, text, [round(x,2) for x in values], all(map(ok, values)))
    if o.kind == 'noise':
        return report(o, g, F, finite)
    # ---- graphics
    gate('G1', 'palette: 0 colours outside the reference palette', sorted(used - pal) if pal else 'no --palette', pal is None or not (used - pal))
    gate('G2', 'mean lone px (8-dir) <= 8.0 %', round(float(np.mean([f['lone_pct'] for f in F])), 2), np.mean([f['lone_pct'] for f in F]) <= 8.0)
    gate('G3', 'max lone px in any frame <= 9.0 %', round(max(f['lone_pct'] for f in F), 2), max(f['lone_pct'] for f in F) <= 9.0)
    gate('G4', 'outer edge is 100 % outline colour (no breaks)', [len(f['outline_breaks']) for f in F], all(not f['outline_breaks'] for f in F))
    gate('G5', 'no detached specks (one 4-connected silhouette)', [f['specks'] for f in F], all(not f['specks'] for f in F))
    base = frame(cells(o.palette)[0])['dark_clumps'] if o.palette else F[0]['dark_clumps']
    gate('G6', f'2x2 outline clumps per frame <= standing pose ({base}) + 4', [f['dark_clumps'] for f in F], all(f['dark_clumps'] <= base + 4 for f in F))
    gate('G7', 'colours per frame within 3 of the clip median', [len(f['colours']) for f in F],
         max(abs(len(f['colours']) - np.median([len(x['colours']) for x in F])) for f in F) <= 3)
    if o.kind in ('run', 'attack'):
        gate('G8', 'pixel change between neighbour frames >= 70 % (min)', round(min(ch), 1), min(ch) >= 70)
    if o.kind == 'idle':
        idle_checks(gate, fr, F, ch)
    if o.kind == 'attack':
        attack_checks(gate, fr, F, ch, idle, trail, ms)
    if o.kind in EXTRA:
        action_checks(gate, o.kind, fr, F, ch, ms, brake=o.brake)
    if o.kind == 'run':
        tops = [f['top'] for f in F]
        gate('R2', 'mean lean (eye x - feet x) >= 0.25 H (12 px)', round(float(np.mean([f['lean'] for f in F])), 1), np.mean([f['lean'] for f in F]) >= 0.25 * H)
        bob = max(tops) - min(tops)
        gate('R3', 'head bob between 0.08 H and 0.13 H (47: 4-6 px)', bob, 0.08 * H <= bob <= 0.13 * H)
        air = [GROUND - f['bot'] for f in F]
        airf = [i for i, a in enumerate(air) if a >= 1]
        gate('R4', 'flight at 2,3,6,7 only, ground contact at 1,4,5,8', [i + 1 for i in airf],
             airf == [1,2,5,6] and all(air[i] == 0 for i in (0,3,4,7)))
        gate('R4b', 'flight lift between 0.06 H and 0.10 H (47: 3-5 px)', [air[i] for i in airf],
             bool(airf) and all(0.06 * H <= air[i] <= 0.10 * H for i in airf))
        gate('R6', 'head highest in a flight frame, lowest in a contact frame', [tops.index(min(tops)) + 1, tops.index(max(tops)) + 1],
             all(i in airf for i,t in enumerate(tops) if t == min(tops)) and
             all(i in (3,7) for i,t in enumerate(tops) if t == max(tops)))
        gate('R5', 'mean height <= 0.92 H', round(float(np.mean([f['h'] for f in F])) / H, 3), np.mean([f['h'] for f in F]) <= 0.92 * H)
        hs = [f['h'] for f in F]
        gate('R5c', 'every frame 0.78-0.90 H tall and height range <= 0.10 H (no stand-up / crouch pumping)', [round(min(hs) / H, 2), round(max(hs) / H, 2), max(hs) - min(hs)],
             min(hs) >= 0.78 * H and max(hs) <= 0.90 * H and max(hs) - min(hs) <= 0.10 * H)
        gate('R7', 'legs never together: leg span (lowest 30 %) >= 0.38 H in every frame (47: 18 px)', [f['legspan'] for f in F], min(f['legspan'] for f in F) >= 0.38 * H)
        widths = [f['w'] for f in F]
        gate('R8', 'width 0.67-0.88 H every frame', widths, all(0.67*H <= w <= 0.88*H for w in widths))
        gate('R5b', 'width varies >= 25 %', round(100 * (max(f['w'] for f in F) / min(f['w'] for f in F) - 1)), max(f['w'] for f in F) >= 1.25 * min(f['w'] for f in F))
        gate('R9', 'second half is not a copy of the first (head y or lean differs in >= 2 of 4 pairs)',
             sum(F[i]['top'] != F[i + 4]['top'] or abs(F[i]['lean'] - F[i + 4]['lean']) >= 1 for i in range(4)),
             sum(F[i]['top'] != F[i + 4]['top'] or abs(F[i]['lean'] - F[i + 4]['lean']) >= 1 for i in range(4)) >= 2)
    elif o.kind == 'jump':
        tops = [f['top'] for f in F]
        gate('J1', 'take-off squash: head drops >= 0.15 H (7 px) in frames 2-3', max(tops[1:3]) - tops[0], max(tops[1:3]) - tops[0] >= 0.15 * H)
        gate('J2', 'apex (frame 6): feet >= 16 px above ground after world offset', 53 - F[5]['bot'] - JUMP_WORLD_Y[5], 53 - F[5]['bot'] - JUMP_WORLD_Y[5] >= 16)
        gate('J3', 'landing: head drops >= 0.1 H (5 px) in frames 9-10', max(tops[8:10]) - tops[0], max(tops[8:10]) - tops[0] >= 0.1 * H)
        rear = [round(F[i]['rear'], 1) for i in range(5, 9)]
        gate('J6', 'trailing leg tucked in frames 6-9: eye x - rearmost low pixel <= 14 px', rear, max(rear) <= 14)
    if o.kind == 'jump':
        airj = [i for i, y in enumerate(JUMP_WORLD_Y) if y < 0 and i < len(F)]
        gate('J7', 'air frames: height <= 0.94 H (no single straight leg hanging down = hop look)', [round(F[i]['h'] / H, 2) for i in airj], all(F[i]['h'] <= 0.94 * H for i in airj))
        flight_changes = ch[3:6]
        gate('J8', 'changes during flight 4-5, 5-6, 6-7 between 7 and 25 %',
             [round(float(x), 2) for x in flight_changes], all(7 <= x <= 25 for x in flight_changes))
    if o.kind in ('air','staged'):
        start = 3 if o.kind == 'staged' else 0
        poses = F[start:start+8]
        flight = fr[start:start+8]
        changes = ch[start:start+7]
        gate('J7', 'air height <= 0.94 H', [f['h'] for f in poses], all(f['h'] <= 0.94*H for f in poses))
        gate('J8', 'air changes including both segment boundaries, 7-25 %',
             [round(float(x), 2) for x in changes], all(7 <= x <= 25 for x in changes))
        seams = [change_pct(flight[2], flight[0]), change_pct(flight[7], flight[5])]
        gate('J8b', 'Jump and Fall loop seams, 7-25 %', [round(float(x), 2) for x in seams],
             all(7 <= x <= 25 for x in seams))
    if o.joints and o.kind in ('jump', 'air', 'staged'):
        with open(o.joints, encoding='utf-8') as source:
            rows = json.load(source)
        expected = list(range(14,18) if o.kind == 'jump' else range(21,29))
        selected = [r for r in rows if r['frame'] in expected]
        angles = [r['knee_deg_NF'] for r in selected]
        ankles = [r['ankle_row_NF'] for r in selected]
        valid = [r['frame'] for r in selected] == expected and finite(selected)
        gate('J9', 'both knee angles <= 160 degrees', angles,
             valid and all(len(pair)==2 and all(0 < x <= 160 for x in pair) for pair in angles))
        gate('J10', 'ankle rows differ by <= 3 px', ankles,
             valid and all(len(pair)==2 and abs(pair[0]-pair[1]) <= 3 for pair in ankles))
        if o.kind in ('air','staged'):
            if valid and all(len(pair)==2 for pair in angles):
                gain = float(np.mean(angles[-3:]) - np.mean(angles[:3]))
                leans = [f['eye_x'] - r.get('hip_x', float('nan')) for f,r in zip(poses,selected)]
                shift = float(np.mean(leans[:3]) - np.mean(leans[-3:]))
            else:
                gain = shift = float('nan')
            gate('J11', 'mean Fall knee angle exceeds Jump by >= 20 degrees', round(gain,3), gain >= 20)
            gate('J12', 'mean eye minus hip moves back >= 3 px in Fall', round(shift,3), shift >= 3)
    report(o, g, F, finite)

def report(o, g, F, finite):
    out = dict(sheet=o.sheet, kind=o.kind, gates=g,
               frames=[{k: (v if k != 'colours' else len(v)) for k, v in f.items()} for f in F])
    for x in g: print(('PASS ' if x['pass_'] else 'FAIL ') + x['id'], x['rule'], '->', x['value'])
    if o.json:
        def clean(v):
            if isinstance(v, dict): return {k:clean(x) for k,x in v.items()}
            if isinstance(v, list): return [clean(x) for x in v]
            return v if finite(v) else None
        with open(o.json, 'w') as target:
            json.dump(clean(out), target, indent=1, allow_nan=False)
    sys.exit(0 if all(x['pass_'] for x in g) else 1)

if __name__ == '__main__':
    main()
