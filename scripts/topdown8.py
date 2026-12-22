# Builds 8-direction top-down Idle and Walk clips from five painted views and one set of joints in world space.
# Needs Pillow and numpy. Profile format and full steps: skill topdown-character.
#   topdown8.py views  <master.png> --out <views>             cut one row of five figures (S SE E NE N), one canvas
#   topdown8.py stills <render-clip folder> --like <views> --out <stills>   put the rendered views back on that canvas
#   topdown8.py build  <profile.json> --out <folder>          sheets, GIFs, index.html, checks
# Head and body are copied pixel for pixel from the views. Arms and legs are drawn from joints. West views are mirrored.
import argparse, base64, json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image

ORDER = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW']
YAW = {'S': 0, 'SE': 45, 'E': 90, 'NE': 135, 'N': 180}
MIRROR = {'NW': 'NE', 'W': 'E', 'SW': 'SE'}


def rgba(h):
    return tuple(bytes.fromhex(h.lstrip('#'))) + (255,)


def near(v):
    return math.floor(v + 0.5)  # round() sends .5 to even numbers and makes steps uneven


def foot_path(p, stride, lift):
    """Forward position and height of a foot. First half on the ground, moving back at a constant speed."""
    p %= 1.0
    if p < 0.5:
        return stride * (1 - 4 * p), 0.0
    q = (p - 0.5) * 2
    return -stride * math.cos(math.pi * q), lift * math.sin(math.pi * q)


class Rig:
    def __init__(self, path):
        base = Path(path).resolve().parent
        self.p = p = json.loads(Path(path).read_text(encoding='utf-8'))
        self.w, self.h = p['canvas']
        self.off = p.get('offset', [0, 0])
        self.ink = {k: rgba(v) for k, v in p['colours'].items()}
        self.far = {rgba(a): rgba(b) for a, b in p.get('far', {}).items()}
        self.xx, self.yy = np.meshgrid(np.arange(self.w), np.arange(self.h))
        self.body, self.boot = {}, {}
        for d in YAW:
            v = p['views'][d]
            self.body[d] = self.load(base / v['body'])
            x0, y0, x1, y1 = v['boot']  # box on the still, outline included, floor row last
            still = np.array(Image.open(base / v['still']).convert('RGBA'))
            self.boot[d] = still[y0:y1 + 1, x0:x1 + 1].copy()

    def load(self, path):
        im = Image.open(path).convert('RGBA')
        out = Image.new('RGBA', (self.w, self.h))
        out.paste(im, tuple(self.off))
        return np.array(out)

    def blit(self, grid, piece, x, y):
        for j, i in zip(*np.nonzero(piece[:, :, 3])):
            if 0 <= y + j < self.h and 0 <= x + i < self.w:
                grid[y + j, x + i] = piece[j, i]

    def capsule(self, a, b, r):
        vx, vy = b[0] - a[0], b[1] - a[1]
        n = vx * vx + vy * vy or 1e-6
        t = np.clip(((self.xx - a[0]) * vx + (self.yy - a[1]) * vy) / n, 0, 1)
        dx, dy = self.xx - a[0] - t * vx, self.yy - a[1] - t * vy
        return dx * dx + dy * dy <= r * r, t, dx

    def ring(self, mask):
        m = np.pad(mask, 1)
        return (m[:-2, 1:-1] | m[2:, 1:-1] | m[1:-1, :-2] | m[1:-1, 2:]) & ~mask

    def shade(self, grid, mask):
        for a, b in self.far.items():
            grid[mask & np.all(grid == a, axis=2)] = b

    def arm(self, grid, d, arm, swing, dy):
        k, yaw = self.p['depth'], math.radians(YAW[d])
        L, r = self.p['arm']['length'], self.p['arm']['radius']
        sx, sy = arm['shoulder'][0] + self.off[0], arm['shoulder'][1] + self.off[1] + dy
        drop = math.sqrt(L * L - swing * swing)
        hx = near(sx + swing * math.sin(yaw) + arm.get('out', 0))
        hy = near(sy + drop + swing * math.cos(yaw) * k)
        whole, t, dx = self.capsule((sx, sy), (hx, hy), r)
        layer = np.zeros_like(grid)
        layer[self.ring(whole)] = self.ink['line']
        layer[whole] = self.ink['sleeve']
        layer[whole & (dx >= r - 1.2)] = self.ink['sleeve_dark']
        cut = self.p['arm']['cuff']
        layer[whole & (t >= cut - 0.1) & (t < cut)] = self.ink['sleeve_dark']
        hand = whole & (t >= cut)
        layer[hand] = self.ink['skin']
        layer[hand & (dx >= r - 1.2)] = self.ink['skin_dark']
        if arm.get('far'):
            self.shade(layer, layer[:, :, 3] > 0)
        m = layer[:, :, 3] > 0
        grid[m] = layer[m]

    def leg(self, grid, d, side, pos, up, dy, far, walking):
        k, yaw, leg = self.p['depth'], math.radians(YAW[d]), self.p['leg']
        mx, floor = self.p['views'][d]['mid'][0] + self.off[0], self.p['views'][d]['mid'][1] + self.off[1]
        rx, rd = -math.cos(yaw) * side, math.sin(yaw) * side
        wide = self.p['views'][d].get('walk_spread', leg['spread']) if walking else leg['spread']
        hx, spread = mx + rx * wide, rd * wide * 0.4
        fx = hx + pos * math.sin(yaw)
        fy = floor + spread + pos * math.cos(yaw) * k - up
        piece = self.boot[d]
        if d in 'SN' and rx > 0:
            piece = piece[:, ::-1]
        ph, pw = piece.shape[:2]
        x = near(fx - (pw - 1) / 2 + leg.get('toe', 0) * math.sin(yaw))
        y = near(fy) - ph + 1
        hip = (hx, floor + spread * 0.5 - leg['hip'] + dy)
        cloth, _, dx = self.capsule(hip, (fx, min(y + 1, self.h)), leg['radius'])
        cloth &= self.yy <= y + 1
        layer = np.zeros_like(grid)
        layer[self.ring(cloth) & (self.yy <= y + 1)] = self.ink['line']
        layer[cloth] = self.ink['cloth']
        layer[cloth & (dx >= leg['radius'] - 1.2)] = self.ink['cloth_dark']
        self.blit(layer, piece, x, y)
        if far:
            self.shade(layer, layer[:, :, 3] > 0)
        m = layer[:, :, 3] > 0
        grid[m] = layer[m]
        return x, y + ph - 1

    def frame(self, d, clip, i):
        c = self.p['clips'][clip]
        n = len(c['ms'])
        grid = np.zeros((self.h, self.w, 4), np.uint8)
        dy = c['bob'][i]
        feet, legs = {}, []
        for side, name in ((1, 'right'), (-1, 'left')):
            phase = i / n + (0 if side == 1 else 0.5)
            pos, up = foot_path(phase, c['stride'], c['lift']) if c.get('stride') else (0.0, 0.0)
            feet[name] = (side, pos, up)
            legs.append((math.sin(math.radians(YAW[d])) * side * 10 + math.cos(math.radians(YAW[d])) * pos, name))
        arms = self.p['views'][d]['arms']

        def swing(a):
            return -c.get('arm', 0) * feet[a['side']][1] / c['stride'] if c.get('stride') else 0.0
        ady = c.get('arm_bob', c['bob'])[i]
        for a in arms:
            if a['layer'] == 'under':
                self.arm(grid, d, a, swing(a), ady)
        info = {}
        diagonal = d not in 'SN'
        for depth, name in sorted(legs):
            side, pos, up = feet[name]
            far = diagonal and math.sin(math.radians(YAW[d])) * side < 0
            info[name] = {'at': self.leg(grid, d, side, pos, up, dy, far, bool(c.get('stride'))), 'down': up == 0}
        body = np.roll(self.body[d], dy, axis=0)
        m = body[:, :, 3] > 0
        grid[m] = body[m]
        for a in arms:
            if a['layer'] == 'over':
                self.arm(grid, d, a, swing(a), ady)
        solid = grid[:, :, 3] > 0
        inside = solid & ~np.all(grid == self.ink['line'], axis=2)
        grid[self.ring(inside) & ~solid] = self.ink['line']  # close the outline where parts meet
        return grid, info

    def clip(self, d, clip):
        n = len(self.p['clips'][clip]['ms'])
        src = MIRROR.get(d, d)
        out = [self.frame(src, clip, i) for i in range(n)]
        if d in MIRROR:
            # Mirrored about the pivot. Half a cycle later, so the same leg leads in every direction.
            shift = n // 2 if self.p['clips'][clip].get('stride') else 0
            px = self.p['pivot'][0]
            flipped = []
            for g, info in out[shift:] + out[:shift]:
                f = np.zeros_like(g)
                for x in range(self.w):
                    if 0 <= 2 * px - x < self.w:
                        f[:, 2 * px - x] = g[:, x]
                    elif g[:, x, 3].any():
                        raise SystemExit(f'{d}: mirrored frame does not fit')
                flipped.append((f, info))
            out = flipped
        return out


def pieces(mask):
    left, count = set(zip(*np.nonzero(mask))), 0
    while left:
        count += 1
        todo = [left.pop()]
        while todo:
            y, x = todo.pop()
            for n in [(y + a, x + b) for a in (-1, 0, 1) for b in (-1, 0, 1)]:
                if n in left:
                    left.remove(n)
                    todo.append(n)
    return count


def check(rig, clips):
    """Technical checks only. How the art looks is for the owner to judge."""
    line, bad, rows = np.array(rig.ink['line']), [], []
    allowed = {tuple(c) for d in YAW for g in (rig.body[d], rig.boot[d]) for c in g[g[:, :, 3] > 0]}
    allowed |= set(rig.ink.values()) | set(rig.far.values())
    for (clip, d), frames in clips.items():
        lone, edge, gap = [], 99, 0
        for i, (g, info) in enumerate(frames):
            m = g[:, :, 3] > 0
            ys, xs = np.nonzero(m)
            edge = min(edge, xs.min(), ys.min(), rig.w - 1 - xs.max(), rig.h - 1 - ys.max())
            if set(map(tuple, g[m])) - allowed:
                bad.append(f'{clip} {d} {i}: new colour')
            if pieces(m) != 1:
                bad.append(f'{clip} {d} {i}: {pieces(m)} loose pieces')
            pad = np.pad(g, ((1, 1), (1, 1), (0, 0)))
            mid = pad[1:-1, 1:-1]
            near = [pad[:-2, 1:-1], pad[2:, 1:-1], pad[1:-1, :-2], pad[1:-1, 2:]]
            lone.append((m & ~np.any([np.all(n == mid, axis=2) for n in near], axis=0)).sum() / m.sum())
            open_ = np.any([n[:, :, 3] == 0 for n in near], axis=0)
            gap += int((m & open_ & ~np.all(g == line, axis=2)).sum())
            if len(frames) > 1 and rig.p['clips'][clip].get('stride') and np.array_equal(g, frames[(i + 1) % len(frames)][0]):
                bad.append(f'{clip} {d} {i}: same as the next frame')
        if edge < 2:
            bad.append(f'{clip} {d}: only {edge} px free at the canvas edge')
        if gap:
            bad.append(f'{clip} {d}: {gap} outline px open')
        if max(lone) > 0.08:
            bad.append(f'{clip} {d}: lone px {max(lone):.1%}')
        slip, spec = 0.0, rig.p['clips'][clip]
        if spec.get('stride'):
            step, yaw = 4 * spec['stride'] / len(frames), math.radians(YAW[MIRROR.get(d, d)])
            want = (-step * math.sin(yaw), -step * math.cos(yaw) * rig.p['depth'])
            for name in ('right', 'left'):
                for i in range(len(frames)):
                    a, b = frames[i][1][name], frames[(i + 1) % len(frames)][1][name]
                    if a['down'] and b['down']:
                        slip = max(slip, *(abs(b['at'][k] - a['at'][k] - want[k]) for k in (0, 1)))
            if slip > 1:
                bad.append(f'{clip} {d}: planted foot slips {slip:.1f} px')
        rows.append(f'{clip:5} {d:2}  free {edge:2} px  lone max {max(lone):.1%}  open outline {gap}  foot slip {slip:.1f} px')
    return rows, bad


def cut_views(master, out, canvas):
    im = Image.open(master).convert('RGBA')
    m = np.array(im)[:, :, 3] > 0
    xs = np.flatnonzero(m.any(0))
    parts = np.split(xs, np.flatnonzero(np.diff(xs) > 3) + 1)
    if len(parts) != 5:
        raise SystemExit(f'expected 5 separate figures, found {len(parts)}: make the concept again with wider gaps')
    boxes = []
    for i, part in enumerate(parts):
        x0, x1 = int(part[0]), int(part[-1]) + 1
        ys = np.flatnonzero(m[:, x0:x1].any(1))
        feet = np.flatnonzero(m[ys[-1] - 8:ys[-1] + 1, x0:x1].any(0))
        o = Image.new('RGBA', (canvas, canvas))
        x, y = near(canvas / 2 - (feet[0] + feet[-1] + 1) / 2), canvas - 5 - int(ys[-1])
        o.paste(im.crop((x0, 0, x1, im.height)), (x, y))
        if (np.array(o)[:, :, 3] > 0).sum() != m[:, x0:x1].sum():
            raise SystemExit(f'view {i} does not fit a {canvas} px canvas: use a larger --canvas')
        o.save(out / f'{i:02d}.png')
        boxes.append(o.getbbox())
        print(ORDER[i], 'box', o.getbbox())
    tall = max(b[3] for b in boxes) - min(b[1] for b in boxes)
    wide = max(b[2] for b in boxes) - min(b[0] for b in boxes)
    print(f'keep 1:1 -> render-clip --sizes {max(tall, wide) + 8} --margin 4')


def realign(src, like, out):
    for i in range(5):
        a, b = (Image.open(Path(f) / f'{i:02d}.png').convert('RGBA') for f in (src, like))
        box = b.getbbox()
        o = Image.new('RGBA', b.size)
        o.paste(a.crop(a.getbbox()), box[:2])
        diff = int(((np.array(o)[:, :, 3] > 0) != (np.array(b)[:, :, 3] > 0)).sum())
        o.save(out / f'{i:02d}.png')
        print(ORDER[i], 'silhouette px changed', diff)
        if diff:
            raise SystemExit('the render was scaled: use the size printed by "views"')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('command', choices=['views', 'stills', 'build'])
    ap.add_argument('input')
    ap.add_argument('--out', required=True)
    ap.add_argument('--like')
    ap.add_argument('--canvas', type=int, default=64)
    ap.add_argument('--zoom', type=int, default=3)
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    if a.command == 'views':
        return cut_views(a.input, out, a.canvas)
    if a.command == 'stills':
        if not a.like:
            ap.error('stills needs --like <views folder>')
        return realign(a.input, a.like, out)
    rig = Rig(a.input)
    clips = {(c, d): rig.clip(d, c) for c in rig.p['clips'] for d in ORDER}
    meta = {'cell': [rig.w, rig.h], 'pivot': rig.p['pivot'], 'directions': ORDER, 'clips': {}}
    for c, spec in rig.p['clips'].items():
        n = len(spec['ms'])
        sheet = Image.new('RGBA', (rig.w * n, rig.h * 8))
        for r, d in enumerate(ORDER):
            for i, (g, _) in enumerate(clips[c, d]):
                sheet.paste(Image.fromarray(g), (i * rig.w, r * rig.h))
        sheet.save(out / f'{c}.png')
        m = {'sheet': f'{c}.png', 'ms': spec['ms'], 'loop': True, 'rows': ORDER}
        if spec.get('stride'):  # ground speed at which planted feet do not slide
            step = 4 * spec['stride'] / n
            m['worldPxPerFrame'] = step
            m['groundPxPerSecond'] = {'horizontal': round(step * 1000 * n / sum(spec['ms']), 1),
                                      'vertical': round(step * rig.p['depth'] * 1000 * n / sum(spec['ms']), 1)}
        meta['clips'][c] = m
        z = a.zoom
        ground = tuple(bytes.fromhex('7f9a6a')) + (255,)
        shots = []
        for i in range(n):
            im = Image.new('RGBA', (rig.w * 4, rig.h * 2), ground)
            for r, d in enumerate(ORDER):
                im.alpha_composite(Image.fromarray(clips[c, d][i][0]), (r % 4 * rig.w, r // 4 * rig.h))
            shots.append(im.resize((im.width * z, im.height * z), Image.Resampling.NEAREST).convert('RGB').quantize(128, dither=0))
        shots[0].save(out / f'{c}.gif', save_all=True, append_images=shots[1:], duration=spec['ms'], loop=0, disposal=1)
        view = Image.new('RGBA', sheet.size, ground)
        view.alpha_composite(sheet)
        view.resize((sheet.width * 2, sheet.height * 2), Image.Resampling.NEAREST).save(out / f'{c}-view.png')
    (out / 'topdown8.json').write_text(json.dumps(meta, indent=2) + '\n', encoding='utf-8')
    page = (Path(__file__).with_name('topdown8.html')).read_text(encoding='utf-8')
    data = {c: 'data:image/png;base64,' + base64.b64encode((out / f'{c}.png').read_bytes()).decode() for c in rig.p['clips']}
    (out / 'index.html').write_text(page.replace('/*META*/', json.dumps(meta)).replace('/*SHEETS*/', json.dumps(data)), encoding='utf-8')
    rows, bad = check(rig, clips)
    colours = len({tuple(c) for fs in clips.values() for g, _ in fs for c in g[g[:, :, 3] > 0]})
    print('\n'.join(rows))
    print(f'{colours} colours in all clips')
    print('\n'.join(['FAILED:'] + bad) if bad else 'technical checks pass')
    sys.exit(bool(bad))


if __name__ == '__main__':
    main()
