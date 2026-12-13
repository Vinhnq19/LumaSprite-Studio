#!/usr/bin/env python3
"""pixelharmony: clean a pixelized master sprite and export it at several sizes.

Pipeline (per target size):
  materials (auto or materials.json) -> tone ramps sized to the target ->
  noise cleanup at master size -> area-weighted label downscale (no nearest) ->
  1px outer outline -> cluster merge + lone interior line removal
  (eyes / face lines protected) -> hue-shifted ramps -> PNG.

Usage:
  python pixelharmony.py analyze master.png [-o materials.json]
  python pixelharmony.py render master.png --sizes 32,48,64 [--materials materials.json] [-o outdir]
"""
import argparse, json, math, os, re, sys
from collections import Counter, defaultdict
from PIL import Image, ImageDraw

# ---------------------------------------------------------------- colour math
def _lin(c):
    c /= 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def _gam(c):
    c = 12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055
    return max(0, min(255, round(c * 255)))

def oklab(rgb):
    r, g, b = (_lin(v) for v in rgb)
    l = 0.4122214708*r + 0.5363325363*g + 0.0514459929*b
    m = 0.2119034982*r + 0.6806995451*g + 0.1073969566*b
    s = 0.0883024619*r + 0.2817188376*g + 0.6299787005*b
    l, m, s = (math.copysign(abs(v) ** (1/3), v) for v in (l, m, s))
    return (0.2104542553*l + 0.7936177850*m - 0.0040720468*s,
            1.9779984951*l - 2.4285922050*m + 0.4505937099*s,
            0.0259040371*l + 0.7827717662*m - 0.8086757660*s)

def from_oklab(L, a, b):
    l = (L + 0.3963377774*a + 0.2158037573*b) ** 3
    m = (L - 0.1055613458*a - 0.0638541728*b) ** 3
    s = (L - 0.0894841775*a - 1.2914855480*b) ** 3
    r = 4.0767416621*l - 3.3077115913*m + 0.2309699292*s
    g = -1.2684380046*l + 2.6097574011*m - 0.3413193965*s
    bb = -0.0041960863*l - 0.7034186147*m + 1.7076147010*s
    return (_gam(r), _gam(g), _gam(bb))

def hx(c): return '#%02x%02x%02x' % tuple(c[:3])
def unhx(s): return tuple(int(s[i:i+2], 16) for i in (1, 3, 5))

N4 = ((1, 0), (-1, 0), (0, 1), (0, -1))
N8 = [(dx, dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy]

# ---------------------------------------------------------------- analyze
def load(path):
    im = Image.open(path).convert('RGBA')
    return im, im.load()

def auto_materials(im):
    """First guess at material groups. An agent should review and edit the JSON."""
    cnt = Counter(p[:3] for p in im.get_flattened_data() if p[3] > 127)
    total = sum(cnt.values())
    lab = {c: oklab(c) for c in cnt}
    line = [c for c in cnt if lab[c][0] < 0.2 and math.hypot(*lab[c][1:]) < 0.04]
    rest = [c for c in cnt if c not in line]
    skin = [c for c in rest if lab[c][0] > 0.75 and 0.05 < math.hypot(*lab[c][1:]) < 0.11
            and 50 <= math.degrees(math.atan2(lab[c][2], lab[c][1])) % 360 <= 80]
    rest = [c for c in rest if c not in skin]
    neutral = [c for c in rest if math.hypot(*lab[c][1:]) < 0.03 and lab[c][0] > 0.38]
    rest = [c for c in rest if c not in neutral]
    # accents: tiny, saturated colours (eyes, gems) stay their own group
    accent = [c for c in rest if cnt[c] / total < 0.004 and math.hypot(*lab[c][1:]) > 0.09]
    rest = [c for c in rest if c not in accent]
    # single-link clustering in the a/b plane (lightness ignored: ramps vary in L)
    groups = [[c] for c in rest]
    def d(c1, c2): return math.dist(lab[c1][1:], lab[c2][1:])
    TH = 0.032
    merged = True
    while merged:
        merged = False
        for i in range(len(groups)):
            for j in range(i + 1, len(groups)):
                if min(d(a, b) for a in groups[i] for b in groups[j]) < TH:
                    groups[i] += groups.pop(j); merged = True; break
            if merged: break
    mats = {}
    if line: mats['line'] = line
    if skin: mats['skin'] = skin
    if neutral: mats['neutral'] = neutral
    for k, g in enumerate(sorted(groups, key=lambda g: -sum(cnt[c] for c in g))):
        mats[f'm{k}'] = g
    for k, c in enumerate(accent):
        mats[f'accent{k}'] = [c]
    out = {name: sorted((hx(c) for c in cs), key=lambda h: oklab(unhx(h))[0]) for name, cs in mats.items()}
    return {
        'materials': out,
        'line': 'line',
        'skin': ['skin'] if skin else [],
        'protect': [f'accent{k}' for k in range(len(accent))],
        'note': 'Rename/move colours between groups as needed. Colours in one group = one material ramp, dark to light.',
    }, cnt

def cmd_analyze(a):
    im, _ = load(a.master)
    spec, cnt = auto_materials(im)
    out = a.output or os.path.splitext(a.master)[0] + '.materials.json'
    json.dump(spec, open(out, 'w'), indent=2)
    for name, cs in spec['materials'].items():
        print(f'{name:10s}', ' '.join(f'{c}({cnt[unhx(c)]})' for c in cs))
    print('wrote', out)

# ---------------------------------------------------------------- render
def tones_for(height, share, ncolors, is_line):
    if is_line: return 1
    base = 2 if height <= 40 else 4 if height <= 80 else 5
    if share < 0.03: base = min(base, 1 if height <= 40 else 2)
    return max(1, min(base, ncolors))

def build_ramps(spec, cnt, height, hue_shift=True):
    """Return label map colour->(mat, tone) and output ramp colours per material."""
    total = sum(cnt.values())
    cmap, ramps = {}, {}
    for name, cs in spec['materials'].items():
        cols = [unhx(c) for c in cs if unhx(c) in cnt]
        if not cols: continue
        material_pixels = sum(cnt[c] for c in cols)
        share = material_pixels / total
        k = tones_for(height, share, len(cols), name == spec.get('line'))
        if name in spec.get('max_tones', {}): k = max(1, min(k, spec['max_tones'][name]))
        labs = {c: oklab(c) for c in cols}
        cols.sort(key=lambda c: labs[c][0])
        # As in buildRamps, reserve white for sparse glints with a spare tone.
        metal = (name in spec['metal'] if 'metal' in spec else
                 re.search(r'(^|[-_ ])(steel|metal|iron|silver|armou?r|gold|neutral)($|[-_ ])', name, re.I))
        if height <= 40 and k <= 2 and metal and name != spec.get('line'):
            white = [c for c in cols if labs[c][0] >= 0.88 and math.hypot(*labs[c][1:]) <= 0.06]
            body = [c for c in cols if c not in white]
            glints = sum(cnt[c] for c in white)
            if glints and body and (len(body) >= k or glints * 20 > material_pixels):
                for c in white: labs[c] = labs[body[-1]]
                cols.sort(key=lambda c: labs[c][0])
        # 1-D weighted k-means on lightness
        cent = [labs[cols[round(i * (len(cols) - 1) / max(1, k - 1))]][0] for i in range(k)] if k > 1 else [0]
        for _ in range(20):
            assign = {c: min(range(k), key=lambda i: abs(labs[c][0] - cent[i])) for c in cols}
            for i in range(k):
                mem = [c for c in cols if assign[c] == i]
                if mem: cent[i] = sum(labs[c][0] * cnt[c] for c in mem) / sum(cnt[c] for c in mem)
        order = sorted(range(k), key=lambda i: cent[i])
        rank = {i: r for r, i in enumerate(order)}
        tone_cols = []
        for i in order:
            mem = [c for c in cols if assign[c] == i] or [min(cols, key=lambda c: abs(labs[c][0] - cent[i]))]
            # use the dominant real colour of the tone (averaging muddies hues)
            dom = max(mem, key=lambda c: cnt[c])
            if i == order[-1] and len(order) > 1:
                # top tone: lightest member that is still common keeps highlights bright
                big = [c for c in mem if cnt[c] >= 0.5 * cnt[dom]]
                dom = max(big, key=lambda c: labs[c][0])
            tone_cols.append(list(labs[dom]))
        if hue_shift and name not in spec.get('protect', []):
            mid = (k - 1) / 2
            for r, (L, A, B) in enumerate(tone_cols):
                t = (r - mid) / max(1, mid) if k > 1 else 0          # -1 shadow .. +1 light
                C = math.hypot(A, B); h = math.atan2(B, A)
                target = math.radians(305) if t < 0 else math.radians(75)
                lim = math.radians(14 if t < 0 else 8) * abs(t)
                dh = math.atan2(math.sin(target - h), math.cos(target - h))
                dh = max(-lim, min(lim, dh)); amt = 1.0
                if C < 0.03:  # neutrals: tint instead of rotate
                    A += math.cos(target) * 0.012 * abs(t); B += math.sin(target) * 0.012 * abs(t)
                else:
                    h += dh * amt; A, B = C * math.cos(h), C * math.sin(h)
                tone_cols[r] = [L, A, B]
        if name == spec.get('line'):
            L, A, B = tone_cols[0]; tone_cols[0] = [L, A + 0.006, B - 0.012]  # violet-black outline
        ramps[name] = [from_oklab(*t) for t in tone_cols]
        pinned = spec.get('ramps', {}).get(name, {}).get(str(k))
        if pinned:  # owner-approved colours for this tone count
            ramps[name] = [unhx(c) for c in pinned]
        for c in cols:
            cmap[c] = (name, rank[assign[c]] if k > 1 else 0)
    return cmap, ramps

def components(L, W, H):
    seen = set()
    for y in range(H):
        for x in range(W):
            if L[y][x] is None or (x, y) in seen: continue
            st = [(x, y)]; seen.add((x, y)); comp = []
            while st:
                a, b = st.pop(); comp.append((a, b))
                for dx, dy in N4:
                    p = (a + dx, b + dy)
                    if 0 <= p[0] < W and 0 <= p[1] < H and p not in seen and L[p[1]][p[0]] == L[y][x]:
                        seen.add(p); st.append(p)
            yield L[y][x], comp

def clean_native(L, W, H, line, protect):
    for _ in range(2):
        new = [r[:] for r in L]
        for y in range(H):
            for x in range(W):
                l = L[y][x]
                if l is None or l[0] == line or l[0] in protect: continue
                nb = [L[y+dy][x+dx] for dx, dy in N4 if 0 <= x+dx < W and 0 <= y+dy < H]
                if l in nb: continue
                same = [n for n in nb if n and n[0] == l[0]]
                if len(same) >= 2: new[y][x] = Counter(same).most_common(1)[0][0]
        L = new
    return L

def downscale(L, W, H, s, line, protect, LT=0.45):
    TW, TH = max(1, round(W * s)), max(1, round(H * s))
    out = [[None] * TW for _ in range(TH)]
    for ty in range(TH):
        for tx in range(TW):
            x0, x1, y0, y1 = tx / s, (tx + 1) / s, ty / s, (ty + 1) / s
            wts = defaultdict(float)
            for y in range(int(y0), min(H, int(math.ceil(y1)))):
                oy = min(y1, y + 1) - max(y0, y)
                for x in range(int(x0), min(W, int(math.ceil(x1)))):
                    ox = min(x1, x + 1) - max(x0, x)
                    if ox > 0 and oy > 0: wts[L[y][x]] += ox * oy
            tot = sum(wts.values()); trans = wts.pop(None, 0)
            if not wts or trans > tot * 0.5: continue
            acc = {k: v for k, v in wts.items() if k[0] in protect}
            if acc and sum(acc.values()) >= min(0.2, 0.6 * s * s) * tot:
                out[ty][tx] = max(acc, key=acc.get); continue
            if sum(v for k, v in wts.items() if k[0] == line) >= LT * tot:
                out[ty][tx] = (line, 0); continue
            mw = defaultdict(float)
            for k, v in wts.items():
                if k[0] != line: mw[k[0]] += v
            if not mw: out[ty][tx] = (line, 0); continue
            m = max(mw, key=mw.get)
            lv = sum(k[1] * v for k, v in wts.items() if k[0] == m) / mw[m]
            out[ty][tx] = (m, int(lv + 0.5))
    return out, TW, TH

def outline_and_clean(L, W, H, line, skin, protect, maxc, small=False):
    # silhouette edge -> outline
    for y in range(H):
        for x in range(W):
            if L[y][x] is None: continue
            if any(not (0 <= x+dx < W and 0 <= y+dy < H) or L[y+dy][x+dx] is None for dx, dy in N4):
                if L[y][x][0] not in protect: L[y][x] = (line, 0)
    # interior line pixels mostly surrounded by one material -> that material
    for y in range(H):
        for x in range(W):
            if L[y][x] != (line, 0): continue
            nb = [L[y+dy][x+dx] if 0 <= x+dx < W and 0 <= y+dy < H else None for dx, dy in N4]
            if None in nb: continue
            c = Counter(n for n in nb if n[0] != line).most_common(1)
            if c and c[0][1] >= 3: L[y][x] = c[0][0]
            elif small:
                # at small sizes keep an inner line only where it separates two materials
                l, r, u, d = nb[1], nb[0], nb[3], nb[2]
                sep = (l[0] != line and r[0] != line and l[0] != r[0]) or (u[0] != line and d[0] != line and u[0] != d[0])
                if not sep and c and c[0][1] >= 2: L[y][x] = c[0][0]
    # protected zone: around accents (eyes) and lines touching skin
    keep = set()
    for y in range(H):
        for x in range(W):
            l = L[y][x]
            if not l: continue
            if l[0] in protect:
                keep |= {(x+dx, y+dy) for dx in range(-2, 3) for dy in range(-2, 3)}
            elif l[0] == line and any(0 <= x+dx < W and 0 <= y+dy < H and L[y+dy][x+dx]
                                       and L[y+dy][x+dx][0] in skin for dx, dy in N4):
                keep.add((x, y))
    orig = [r[:] for r in L]

    def merge_small():
        for lab, comp in list(components(L, W, H)):
            if lab[0] == line or lab[0] in protect or len(comp) > maxc: continue
            bord = Counter()
            for a, b in comp:
                for dx, dy in N4:
                    if 0 <= a+dx < W and 0 <= b+dy < H:
                        n = L[b+dy][a+dx]
                        if n and n != lab and n[0] == lab[0]: bord[n] += 1
            if bord:
                t = bord.most_common(1)[0][0]
                for a, b in comp: L[b][a] = t

    def mode_filter():
        new = [r[:] for r in L]
        for y in range(1, H - 1):
            for x in range(1, W - 1):
                l = L[y][x]
                if not l or l[0] == line or l[0] in protect: continue
                c = Counter(L[y+dy][x+dx] for dx, dy in N8 if L[y+dy][x+dx] and L[y+dy][x+dx][0] == l[0]).most_common(1)
                if c and c[0][0] != l and c[0][1] >= 6: new[y][x] = c[0][0]
        return new

    def lone():
        new = [r[:] for r in L]
        for y in range(1, H - 1):
            for x in range(1, W - 1):
                l = L[y][x]
                if not l or l[0] in protect: continue
                n4 = [L[y+dy][x+dx] for dx, dy in N4]
                if None in n4 or l in n4: continue
                if l[0] == line and any(L[y+dy][x+dx] == l for dx, dy in N8): continue
                c = Counter(n for n in n4 if n[0] != line).most_common(1)
                if c and c[0][1] >= 2: new[y][x] = c[0][0]
        return new

    def merge_cross(limit):
        # tiny specks of another material (trim, rivets) inside one material
        for lab, comp in list(components(L, W, H)):
            if lab[0] == line or lab[0] in protect or lab[0] in skin or len(comp) > limit: continue
            bord = Counter()
            for a, b in comp:
                for dx, dy in N4:
                    if 0 <= a+dx < W and 0 <= b+dy < H:
                        n = L[b+dy][a+dx]
                        if n and n != lab: bord[n] += 1
            nonline = Counter({k: v for k, v in bord.items() if k[0] != line})
            if nonline and len({k[0] for k in nonline}) == 1:
                t = nonline.most_common(1)[0][0]
                for a, b in comp: L[b][a] = t

    for _ in range(3): merge_small()
    if small: merge_cross(2)
    L[:] = mode_filter()
    merge_small()
    for _ in range(2): L[:] = lone()
    merge_small()
    for x, y in keep:
        if 0 <= x < W and 0 <= y < H: L[y][x] = orig[y][x]
    return L

def orphan_rate(img):
    w, h = img.size; px = img.load(); tot = o = 0
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            p = px[x, y]
            if p[3] == 0: continue
            tot += 1
            if all(px[x+dx, y+dy] != p for dx, dy in N4): o += 1
    return o / max(1, tot)

def render_size(spec, cnt, base_L, W, H, canvas, margin, hue_shift):
    line = spec.get('line', 'line'); skin = set(spec.get('skin', [])); protect = set(spec.get('protect', []))
    avail = canvas - 2 * margin
    s = min(avail / H, avail / W)
    if s > 1:
        return None, f'{canvas}px: master is only {W}x{H}; a bigger size needs a bigger master (re-pixelize the source at a finer grid)'
    target_h = round(H * s)
    cmap, ramps = build_ramps(spec, cnt, target_h, hue_shift)
    L = [[cmap.get(c) if c else None for c in row] for row in base_L]
    L = clean_native(L, W, H, line, protect)
    if s < 1:
        L, TW, TH = downscale(L, W, H, s, line, protect, LT=0.45 + max(0, 0.8 - s) * 0.5)
    else:
        TW, TH = W, H
    small = TH <= 40
    maxc = 2 if small else 2 if TH <= 48 else 3
    L = outline_and_clean(L, TW, TH, line, skin, protect, maxc, small)
    img = Image.new('RGBA', (canvas, canvas), (0, 0, 0, 0))
    ox, oy = (canvas - TW) // 2, canvas - margin - TH
    for y in range(TH):
        for x in range(TW):
            if L[y][x]:
                m, i = L[y][x]
                r = ramps[m]
                img.putpixel((ox + x, oy + y), r[min(i, len(r) - 1)] + (255,))
    return img, None

def sheet(results, path):
    S = 6; pad = 20
    wsum = sum(im.width * S for _, im in results) + pad * (len(results) + 1)
    hmax = max(im.height for _, im in results) * S
    c = Image.new('RGB', (max(wsum, 520), hmax + 140), (190, 192, 200)); d = ImageDraw.Draw(c)
    x = pad
    for n, im in results:
        bg = Image.new('RGBA', im.size, (190, 192, 200, 255)); bg.alpha_composite(im)
        c.paste(bg.resize((im.width * S, im.height * S), Image.NEAREST), (x, 40))
        d.text((x, 5), f'{n}px', fill=(0, 0, 0))
        d.text((x, 20), f'{len(set(p for p in im.get_flattened_data() if p[3]))} colours, {orphan_rate(im):.1%} lone px', fill=(0, 0, 0))
        x += im.width * S + pad
    x = pad
    for n, im in results:
        for col in [(190, 192, 200), (40, 44, 56), (120, 150, 90)]:
            b = Image.new('RGBA', im.size, col + (255,)); b.alpha_composite(im)
            c.paste(b, (x, hmax + 60)); x += im.width + 8
        x += pad
    c.save(path)

def cmd_render(a):
    im, px = load(a.master)
    W, H = im.size
    if a.materials:
        spec = json.load(open(a.materials))
    else:
        spec, _ = auto_materials(im)
    cnt = Counter(p[:3] for p in im.get_flattened_data() if p[3] > 127)
    base_L = [[px[x, y][:3] if px[x, y][3] > 127 else None for x in range(W)] for y in range(H)]
    known = {unhx(c) for cs in spec['materials'].values() for c in cs}
    missing = [hx(c) for c in cnt if c not in known]
    if missing:
        sys.exit(f'colours not in any material: {missing} (edit the materials JSON)')
    os.makedirs(a.output, exist_ok=True)
    stem = os.path.splitext(os.path.basename(a.master))[0]
    results = []
    for size in [int(v) for v in a.sizes.split(',')]:
        margin = a.margin if a.margin is not None else max(1, round(size * 0.03))
        img, err = render_size(spec, cnt, base_L, W, H, size, margin, not a.no_hue_shift)
        if err: print('skip', err); continue
        p = os.path.join(a.output, f'{stem}-{size}.png'); img.save(p)
        print(f'{p}: {len(set(q for q in img.get_flattened_data() if q[3]))} colours, {orphan_rate(img):.1%} lone px')
        results.append((size, img))
    if results:
        sp = os.path.join(a.output, f'{stem}-sheet.png'); sheet(results, sp); print('sheet', sp)

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    p = sub.add_parser('analyze'); p.add_argument('master'); p.add_argument('-o', '--output')
    p.set_defaults(f=cmd_analyze)
    p = sub.add_parser('render'); p.add_argument('master'); p.add_argument('--sizes', default='32,48,64')
    p.add_argument('--materials'); p.add_argument('-o', '--output', default='out')
    p.add_argument('--margin', type=int); p.add_argument('--no-hue-shift', action='store_true')
    p.set_defaults(f=cmd_render)
    a = ap.parse_args(); a.f(a)

if __name__ == '__main__':
    main()
