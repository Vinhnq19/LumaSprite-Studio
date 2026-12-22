# Builds 8-direction top-down Idle and Walk clips from five painted views and one set of joints in world space.
# Needs Pillow and numpy. Profile format and full steps: skill topdown-character.
#   topdown8.py views  <master.png> --out <views>             cut one row of five figures (S SE E NE N), one canvas
#   topdown8.py stills <render-clip folder> --like <views> --out <stills>   put the rendered views back on that canvas
#   topdown8.py cut    <profile.json> --out <folder>          paint the bodies without arms and boots, from "cut" in each view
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


def foot_path(p, stride, lift, duty=0.5):
    """Forward position and height of a foot. It is on the ground for `duty` of the cycle (under half: a run), moving back at a constant speed."""
    p %= 1.0
    if p < duty:
        return stride * (1 - 2 * p / duty), 0.0
    q = (p - duty) / (1 - duty)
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

    def arm(self, grid, d, arm, swing, dy, bend=0, reach=None):
        k, yaw = self.p['depth'], math.radians(YAW[d])
        L, r = self.p['arm']['length'], self.p['arm']['radius']
        sx, sy = arm['shoulder'][0] + self.off[0], arm['shoulder'][1] + self.off[1] + dy
        def at(forward, down):
            return sx + forward * math.sin(yaw) + arm.get('out', 0), sy + down + forward * math.cos(yaw) * k
        if reach:  # a hand put somewhere by an attack
            whole, t, dx = self.capsule((sx, sy), reach, r)
        elif bend:  # upper arm and forearm of half the length each
            a, b = math.asin(swing / L), math.asin(swing / L) + math.radians(bend)
            ef, ed = L / 2 * math.sin(a), L / 2 * math.cos(a)
            elbow, hand = at(ef, ed), at(ef + L / 2 * math.sin(b), ed + L / 2 * math.cos(b))
            hand = near(hand[0]), near((hand[1] + elbow[1]) / 2 if math.cos(yaw) < -0.9 else hand[1])
            one, t1, dx1 = self.capsule((sx, sy), elbow, r)
            two, t2, dx2 = self.capsule(elbow, hand, r)
            if math.cos(yaw) < -0.1:
                two &= ~one  # the forearm points away from the viewer, behind the upper arm
            whole, t, dx = one | two, np.where(two, 0.5 + t2 / 2, t1 / 2), np.where(two, dx2, dx1)
        else:
            hx, hy = at(swing, math.sqrt(L * L - swing * swing))
            whole, t, dx = self.capsule((sx, sy), (near(hx), near(hy)), r)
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
        piece = self.foot(piece, pos, up)
        ph, pw = piece.shape[:2]
        x = near(fx - (pw - 1) / 2 + leg.get('toe', 0) * math.sin(yaw))
        y = near(fy) - ph + 1
        hip = (hx, floor + spread * 0.5 - leg['hip'] + dy)
        layer = np.zeros_like(grid)
        self.thigh_and_shin(layer, hip, (fx, min(y + 1, self.h)), y, d)
        self.blit(layer, piece, x, y)
        if far:
            self.away(layer)
        m = layer[:, :, 3] > 0
        grid[m] = layer[m]
        return x, y + ph - 1

    def foot(self, piece, pos, up):
        return piece

    def thigh_and_shin(self, layer, hip, ankle, y, d):
        r = self.p['leg']['radius']
        cloth, _, dx = self.capsule(hip, ankle, r)
        cloth &= self.yy <= y + 1
        layer[self.ring(cloth) & (self.yy <= y + 1)] = self.ink['line']
        layer[cloth] = self.ink['cloth']
        layer[cloth & (dx >= r - 1.2)] = self.ink['cloth_dark']

    def away(self, layer):
        self.shade(layer, layer[:, :, 3] > 0)

    def lean(self, d, px):
        """The body with its head (everything above the neck row) moved towards where it faces."""
        body = self.body[d]
        if not px:
            return body
        yaw, neck = math.radians(YAW[d]), self.p['neck'] + self.off[1]
        x, y = near(px * math.sin(yaw)), max(0, near(px * math.cos(yaw) / 2))
        out = body.copy()
        out[:neck] = 0
        self.blit(out, body[:neck], x, y)
        return out

    def blade(self, grid, hand, way, spec):
        """A sword from the hand outwards. `way` is its direction on the screen, shorter when it points into the picture."""
        tip = hand[0] + way[0] * spec['blade'], hand[1] + way[1] * spec['blade']
        steel, _, _ = self.capsule(hand, tip, 1.1)
        layer = np.zeros_like(grid)
        layer[self.ring(steel)] = self.ink['line']
        layer[steel] = self.ink['steel']
        n = math.hypot(*way) or 1
        ux, uy = way[0] / n, way[1] / n
        side = (self.xx - hand[0]) * -uy + (self.yy - hand[1]) * ux
        layer[steel & (side > 0.3)] = self.ink['steel_dark']
        guard, _, _ = self.capsule((hand[0] + ux * 3 - uy * 2.5, hand[1] + uy * 3 + ux * 2.5), (hand[0] + ux * 3 + uy * 2.5, hand[1] + uy * 3 - ux * 2.5), 0.8)
        layer[self.ring(guard)] = self.ink['line']
        layer[guard] = self.ink['guard']
        m = layer[:, :, 3] > 0
        grid[m] = layer[m]

    def pick(self, grid, hand, way, across, spec):
        """A pickaxe: a wooden shaft and a curved steel head that points along the cut."""
        tip = hand[0] + way[0] * spec['blade'], hand[1] + way[1] * spec['blade']
        wood, _, _ = self.capsule((hand[0] - way[0] * 4, hand[1] - way[1] * 4), tip, 1.0)
        steel = np.zeros((self.h, self.w), bool)
        for side in (1, -1):
            mid = tip[0] + across[0] * side * 4, tip[1] + across[1] * side * 4
            end = tip[0] + across[0] * side * spec['head'] - way[0] * 3, tip[1] + across[1] * side * spec['head'] - way[1] * 3
            steel |= self.capsule(tip, mid, 1.5)[0] | self.capsule(mid, end, 1.0)[0]
        layer = np.zeros_like(grid)
        layer[self.ring(wood)] = self.ink['line']
        layer[wood] = self.ink['wood']
        layer[self.ring(steel)] = self.ink['line']
        layer[steel] = self.ink['steel']
        layer[steel & ((self.xx - tip[0]) * way[0] + (self.yy - tip[1]) * way[1] < -0.3)] = self.ink['steel_dark']
        m = layer[:, :, 3] > 0
        grid[m] = layer[m]

    def strike(self, d, i, c):
        """One frame of a flat cut around the body. `sweep` is the angle of the sword: 0 ahead, 90 to the character's right."""
        yaw, spec, view = math.radians(YAW[d]), self.p['sword'], self.p['views'][d]
        arms = {a['side']: a for a in view['arms']}
        dy, foot = c['bob'][i], c['step'][i]
        shoulder = arms['right']['shoulder'][0] + self.off[0], arms['right']['shoulder'][1] + self.off[1] + dy
        raised = view.get('raise', 0)

        def way(deg):
            a = math.radians(deg)
            return (math.sin(yaw) * math.cos(a) - math.cos(yaw) * math.sin(a),
                    (math.cos(yaw) * math.cos(a) + math.sin(yaw) * math.sin(a)) * spec['tilt'])

        def hand_at(deg):
            w = way(deg)
            # The hand passes in front of the chest, so it circles a point between the shoulder and the middle of the body.
            cx = shoulder[0] + (view['mid'][0] + self.off[0] - shoulder[0]) * 0.5
            return cx + w[0] * spec['arm'], shoulder[1] + 4 - raised + w[1] * spec['arm']
        sweep = view.get('sweep', c['sweep'])
        deg = sweep[i]
        hand, out = hand_at(deg), way(deg)
        hand = near(hand[0]), near(hand[1])
        grid = np.zeros((self.h, self.w, 4), np.uint8)
        front = out[1] > -0.05
        # The near arm stays in sight when the weapon goes behind the body.
        over = spec.get('near_arm') and not front and arms['right']['layer'] == 'over'

        def weapon():
            if spec.get('kind') == 'pick':
                self.pick(grid, hand, out, way(deg + 90), spec)
            else:
                self.blade(grid, hand, out, spec)
            if not over:
                self.arm(grid, d, {**arms['right'], 'far': False}, 0, dy, reach=hand)
        left = arms['left']
        if left['layer'] == 'under':
            self.arm(grid, d, left, c['off_arm'][i], dy)
        if not front:
            weapon()
        diagonal = d not in 'SN'
        legs = [(math.sin(yaw) * side * 10 + math.cos(yaw) * pos, side, pos) for side, pos in ((1, -foot), (-1, foot))]
        for _, side, pos in sorted(legs):
            self.leg(grid, d, side, pos, 0, dy, diagonal and math.sin(yaw) * side < 0, bool(foot))
        body = np.roll(self.lean(d, c['lean'][i]), dy, axis=0)
        m = body[:, :, 3] > 0
        grid[m] = body[m]
        if left['layer'] == 'over':
            self.arm(grid, d, left, c['off_arm'][i], dy)
        if front:
            weapon()
        if over:
            self.arm(grid, d, {**arms['right'], 'far': False}, 0, dy, reach=hand)
        self.close(grid)
        sword = np.any([np.all(grid == self.ink[k], axis=2) for k in ('steel', 'steel_dark', 'guard', 'wood') if k in self.ink], axis=0)
        sword |= self.ring(sword)
        if c['trail'][i]:
            self.trail(grid, hand_at, way, sweep[i - 1], deg, spec, sword)
        return grid, {}

    def trail(self, grid, hand_at, way, start, end, spec, sword):
        """A thin arc behind the tip, thickest at the sword and broken near its tail. In front of the body only when it passes in front."""
        solid = grid[:, :, 3] > 0
        for n in range(161):
            q = n / 160
            if 0.18 < q < 0.26:
                continue
            deg = start + (end - start) * q
            hand, w = hand_at(deg), way(deg)
            for r in np.arange(0, 0.5 + 3.5 * q, 0.5):
                x, y = near(hand[0] + w[0] * (spec['blade'] + 1 - r)), near(hand[1] + w[1] * (spec['blade'] + 1 - r))
                if 0 <= x < self.w and 0 <= y < self.h and not sword[y, x] and (w[1] > 0 or not solid[y, x]):
                    grid[y, x] = self.ink['trail' if r < 0.5 + 2 * q else 'trail_dark']

    def close(self, grid):
        """The outline where parts meet."""
        solid = grid[:, :, 3] > 0
        inside = solid & ~np.all(grid == self.ink['line'], axis=2)
        grid[self.ring(inside) & ~solid] = self.ink['line']

    def frame(self, d, clip, i):
        c = self.p['clips'][clip]
        if 'sweep' in c:
            return self.strike(d, i, c)
        n = len(c['ms'])
        grid = np.zeros((self.h, self.w, 4), np.uint8)
        dy = c['bob'][i]
        feet, legs = {}, []
        air = c.get('air', 0) * math.sin(math.radians(YAW[d]))
        for side, name in ((1, 'right'), (-1, 'left')):
            phase = i / n + (0 if side == 1 else 0.5)
            pos, up = foot_path(phase, c['stride'], c['lift'], c.get('duty', 0.5)) if c.get('stride') else (0.0, 0.0)
            q = (phase % 1 - c.get('duty', 0.5)) / (1 - c.get('duty', 0.5))
            if air and q > 0:  # in the air the leg kicks back and reaches out, shown sideways only
                pos -= air * math.sin(2 * math.pi * q)
            feet[name] = (side, pos, up)
            legs.append((math.sin(math.radians(YAW[d])) * side * 10 + math.cos(math.radians(YAW[d])) * pos, name))
        arms = self.p['views'][d]['arms']

        def swing(a):
            return -c.get('arm', 0) * feet[a['side']][1] / c['stride'] if c.get('stride') else 0.0
        ady, bend = c.get('arm_bob', c['bob'])[i], c.get('elbow', 0)
        for a in arms:
            if a['layer'] == 'under':
                self.arm(grid, d, a, swing(a), ady, bend)
        info = {}
        diagonal = d not in 'SN'
        for depth, name in sorted(legs):
            side, pos, up = feet[name]
            far = diagonal and math.sin(math.radians(YAW[d])) * side < 0
            info[name] = {'at': self.leg(grid, d, side, pos, up, dy, far, bool(c.get('stride'))), 'down': up == 0}
        body = np.roll(self.lean(d, c.get('lean', 0)), dy, axis=0)
        m = body[:, :, 3] > 0
        grid[m] = body[m]
        for a in arms:
            if a['layer'] == 'over':
                self.arm(grid, d, a, swing(a), ady, bend)
        self.close(grid)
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


class SoftRig(Rig):
    """Profile "style": "soft". Limbs taper, bend at the elbow and knee, and are lit from the upper left in every direction.
    Ink stays on the outside of the figure and around the eyes; where parts meet inside it, a dark tone of the material is used."""
    def __init__(self, path):
        super().__init__(path)
        self.repaint()
        self.now = {}
        self.light = 1  # -1 while drawing a view that will be mirrored, so that it is lit from the upper left afterwards
        tones = {tuple(int(v) for v in c) for d in YAW for g in (self.body[d], self.boot[d]) for c in g[g[:, :, 3] > 0]}
        tones |= {c for k, c in self.ink.items() if not k.startswith('trail')} | set(self.far.values())
        tones |= {rgba(f[k]) for f in self.p.get('form', {}).values() for k in ('base', 'light', 'dark') if k in f}
        given = {rgba(a): rgba(b) for a, b in self.p.get('seam', {}).items()}
        self.seam = {c: given.get(c) or self.darker(c, tones) for c in tones if c != self.ink['line']}
        self.metal = {self.ink[k] for k in ('steel', 'steel_dark', 'guard', 'wood', 'trail', 'trail_dark') if k in self.ink}
        self.tool, self.chin = np.zeros((self.h, self.w), bool), 0
        self.face = {self.ink['skin'], self.ink['skin_dark']} | {rgba(c) for c in self.p.get('face', [])}
        self.lit = {light: {d: self.model(d, light) for d in YAW} for light in (1, -1)} if 'form' in self.p else {}

    def repaint(self):
        """Colours swapped everywhere ("recolour"), then single pixels of a body ("patch": [x, y, colour] on the still)."""
        swap = [(rgba(a), rgba(b)) for a, b in self.p.get('recolour', {}).items()]
        for pictures in (self.body, self.boot):
            for g in pictures.values():
                before = g.copy()
                for a, b in swap:
                    g[np.all(before == a, axis=2)] = b
        for d, pixels in self.p.get('patch', {}).items():
            for x, y, c in pixels:
                self.body[d][y + self.off[1], x + self.off[0]] = rgba(c)

    def model(self, d, light):
        """The body with every "form" shaded as a rounded volume lit from above and the left. Most of it keeps the base tone;
        the share of light and dark is fixed, so that a small form does not turn into stripes."""
        g = self.body[d].copy()
        for spec in self.p['form'].values():
            if d not in spec['views']:
                continue
            x0, y0, x1, y1 = spec['views'][d]
            cx, cy = (x0 + x1) / 2 + self.off[0], (y0 + y1) / 2 + self.off[1]
            nx, ny = (self.xx - cx) / ((x1 - x0) / 2 + 0.5), (self.yy - cy) / ((y1 - y0) / 2 + 0.5)
            own = (np.abs(nx) <= 1) & (np.abs(ny) <= 1) & np.any([np.all(self.body[d] == rgba(c), axis=2) for c in spec['colours']], axis=0)
            if not own.any():
                raise SystemExit(f'{d}: a form has no pixels in its box')
            facing = -0.45 * light * nx - 0.75 * ny + 0.5 * np.sqrt(np.clip(1 - nx * nx - ny * ny, 0, 1))
            low, high = np.quantile(facing[own], [spec.get('dark_share', 0.2), 1 - spec.get('light_share', 0.14)])
            g[own] = rgba(spec['base'])
            if 'dark' in spec:
                g[clusters(own & (facing < low), 4)] = rgba(spec['dark'])
            if 'light' in spec:
                g[clusters(own & (facing > high), 4)] = rgba(spec['light'])
        return g

    def foot(self, piece, pos, up):
        """Seen from the side a foot lands on its heel and leaves on its toe: the other end is 1 px higher."""
        reach = pos / self.now['stride'] if self.now.get('stride') and self.p.get('roll') else 0
        if abs(reach) < 0.6 or self.side < 0.5:
            return piece
        half, out = piece.shape[1] // 2, piece.copy()
        part = slice(half, None) if reach > 0 else slice(0, half)
        out[:-1, part], out[-1, part] = piece[1:, part], 0
        return out

    def darker(self, c, tones):
        """The tone of the palette closest to a 45% darker version of this one. Ink when there is none."""
        want = [v * 0.55 for v in c[:3]]
        found = [t for t in tones if luma(t) < luma(c) * 0.8]
        return min(found, key=lambda t: sum((a - b) ** 2 for a, b in zip(t, want)), default=self.ink['line'])

    def limb(self, a, b, r0, r1):
        """A capsule that tapers from r0 to r1, and how much each pixel faces the light (-1 to 1)."""
        vx, vy = b[0] - a[0], b[1] - a[1]
        t = np.clip(((self.xx - a[0]) * vx + (self.yy - a[1]) * vy) / (vx * vx + vy * vy or 1e-6), 0, 1)
        dx, dy, r = self.xx - a[0] - t * vx, self.yy - a[1] - t * vy, r0 + (r1 - r0) * t
        return dx * dx + dy * dy <= r * r, (-0.62 * self.light * dx - 0.78 * dy) / r

    def tone(self, layer, mask, facing, name):
        layer[mask] = self.ink[name]
        for part, key in ((facing < -0.38, name + '_dark'), (facing > self.p.get('shine', 0.55), name + '_light')):
            if key in self.ink:
                layer[clusters(mask & part, 4)] = self.ink[key]

    def away(self, layer):
        """The far limb: no light tone, everything one step darker."""
        for name in ('sleeve', 'skin', 'cloth'):
            if name + '_light' in self.ink:
                layer[np.all(layer == self.ink[name + '_light'], axis=2)] = self.ink[name]
        self.shade(layer, layer[:, :, 3] > 0)

    def arm(self, grid, d, arm, swing, dy, bend=0, reach=None):
        k, yaw = self.p['depth'], math.radians(YAW[d])
        length, r = self.p['arm']['length'], self.p['arm']['radius']
        sx, sy = arm['shoulder'][0] + self.off[0], arm['shoulder'][1] + self.off[1] + dy

        def at(forward, down):
            return sx + forward * math.sin(yaw) + arm.get('out', 0), sy + down + forward * math.cos(yaw) * k
        if reach:  # a hand put somewhere by an attack; the elbow hangs a little
            elbow, hand = ((sx + reach[0]) / 2, (sy + reach[1]) / 2 + 1.5), reach
        else:
            turn = math.radians(max(bend, 14 if swing > 0 else 4))
            a = math.asin(max(-1, min(1, swing / length))) - (0 if bend else turn / 3)
            ef, ed = length / 2 * math.sin(a), length / 2 * math.cos(a)
            elbow, hand = at(ef, ed), at(ef + length / 2 * math.sin(a + turn), ed + length / 2 * math.cos(a + turn))
            hand = near(hand[0]), near((hand[1] + elbow[1]) / 2 if bend and math.cos(yaw) < -0.9 else hand[1])
        upper, f1 = self.limb((sx, sy), elbow, r + 0.35, r)
        lower, f2 = self.limb(elbow, hand, r, r - 0.35)
        fist, f3 = self.limb(hand, hand, r + 0.15, r + 0.15)
        layer, sleeve = np.zeros_like(grid), upper | lower
        self.tone(layer, sleeve, np.where(upper, f1, np.minimum(f2, 0.5)), 'sleeve')  # the light tone stays on the upper arm
        layer[self.ring(fist) & sleeve] = self.ink['sleeve_dark']
        self.tone(layer, fist, f3, 'skin')
        if arm.get('far'):
            self.away(layer)
        # No line over the shoulder where it lies on the body: the sleeve belongs to the coat.
        joined = ((self.xx - sx) ** 2 + (self.yy - sy) ** 2 <= (r + 1.6) ** 2) & (self.yy <= sy + 0.5) & (grid[:, :, 3] > 0)
        layer[self.ring(sleeve | fist) & ~joined] = self.ink['line']
        m = layer[:, :, 3] > 0
        grid[m] = layer[m]

    def thigh_and_shin(self, layer, hip, ankle, y, d):
        """Both parts together are 12% longer than the standing leg, so the knee bends forward when the foot comes closer."""
        r, forward = self.p['leg']['radius'], math.sin(math.radians(YAW[d]))
        whole = 1.12 * (self.p['leg']['hip'] - self.boot[d].shape[0] + 2)
        vx, vy = ankle[0] - hip[0], ankle[1] - hip[1]
        n = math.hypot(vx, vy) or 1e-6
        out = min(3.5, math.sqrt(max(0, whole * whole - n * n)) / 2) * forward
        knee = (hip[0] + ankle[0]) / 2 + out * vy / n, (hip[1] + ankle[1]) / 2 - out * vx / n
        thigh, f1 = self.limb(hip, knee, r + 0.2, r)
        shin, f2 = self.limb(knee, ankle, r, r - 0.3)
        cloth = (thigh | shin) & (self.yy <= y + 1)
        layer[self.ring(cloth) & (self.yy <= y + 1)] = self.ink['line']
        self.tone(layer, cloth, np.where(shin, f2, f1), 'cloth')

    def held(self, grid, before):
        self.tool |= np.any(grid != before, axis=2)

    def blade(self, grid, *rest):
        before = grid.copy()
        super().blade(grid, *rest)
        self.held(grid, before)

    def pick(self, grid, *rest):
        before = grid.copy()
        super().pick(grid, *rest)
        self.held(grid, before)

    def frame(self, d, clip, i):
        c, self.tool[:] = self.p['clips'][clip], False
        self.now, self.side = c, math.sin(math.radians(YAW[d]))
        lean = c.get('lean', 0)
        lean = lean[i] if isinstance(lean, list) else lean
        # The last row in which ink next to skin belongs to the face. It moves with the head.
        self.chin = self.p['neck'] + self.off[1] + 3 + c['bob'][i] + max(0, near(lean * math.cos(math.radians(YAW[d])) / 2))
        grid, info = super().frame(d, clip, i)
        return grid, {**info, 'ink': inner_ink(grid, self.ink['line'], self.tool)}

    def close(self, grid):
        super().close(grid)
        solid, ink, src = grid[:, :, 3] > 0, np.all(grid == self.ink['line'], axis=2), grid.copy()
        pad = np.pad(solid, 1)
        inside = solid & pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:]
        done = []
        for y, x in zip(*np.nonzero(inside & ink)):
            around = [tuple(int(v) for v in src[b, a]) for b in (y - 1, y, y + 1) for a in (x - 1, x, x + 1) if solid[b, a] and not ink[b, a]]
            if not around or (self.tool[y, x] and self.metal & set(around)) or (y <= self.chin and self.face & set(around)):
                continue  # weapons, eyes and the face keep their ink
            grid[y, x] = min((self.seam[c] for c in around if c in self.seam), key=luma, default=self.ink['line'])
            done.append((y, x))
        for y, x in done:  # a seam pixel left alone takes the tone beside it
            beside = [tuple(int(v) for v in grid[b, a]) for b, a in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1))]
            if tuple(int(v) for v in grid[y, x]) not in beside:
                grid[y, x] = min((c for c in beside if c != self.ink['line']), key=luma, default=self.ink['line'])

    def clip(self, d, clip):
        self.light = -1 if d in MIRROR else 1
        self.body = self.lit.get(self.light, self.body)
        return super().clip(d, clip)


def luma(c):
    return c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11


def clusters(mask, least):
    """The mask without its 4-connected parts smaller than `least` pixels, which would read as noise."""
    out, left = mask.copy(), set(zip(*np.nonzero(mask)))
    while left:
        part, todo = [], [left.pop()]
        while todo:
            y, x = todo.pop()
            part.append((y, x))
            for n in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                if n in left:
                    left.remove(n)
                    todo.append(n)
        if len(part) < least:
            for p in part:
                out[p] = False
    return out


def inner_ink(g, line, tool=False):
    """Share of the figure that is ink away from its outside edge. A weapon keeps its outline, so its pixels do not count."""
    solid = g[:, :, 3] > 0
    pad = np.pad(solid, 1)
    inside = solid & pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:]
    return (inside & ~np.asarray(tool) & np.all(g == line, axis=2)).sum() / solid.sum()


def load_rig(path):
    style = json.loads(Path(path).read_text(encoding='utf-8')).get('style', 'plain')
    if style not in ('plain', 'soft'):
        raise SystemExit(f'unknown style {style}: use plain or soft')
    return SoftRig(path) if style == 'soft' else Rig(path)


def pieces(mask, ignore):
    """Connected parts of the figure. A part made of ignored pixels alone does not count."""
    left, count = set(zip(*np.nonzero(mask))), 0
    while left:
        todo, solid = [left.pop()], False
        while todo:
            y, x = todo.pop()
            solid |= not ignore[y, x]
            for n in [(y + a, x + b) for a in (-1, 0, 1) for b in (-1, 0, 1)]:
                if n in left:
                    left.remove(n)
                    todo.append(n)
        count += solid
    return count


def check(rig, clips):
    """Technical checks only. How the art looks is for the owner to judge."""
    line, bad, rows = np.array(rig.ink['line']), [], []
    allowed = {tuple(c) for d in YAW for g in (rig.body[d], rig.boot[d]) for c in g[g[:, :, 3] > 0]}
    allowed |= set(rig.ink.values()) | set(rig.far.values()) | set(getattr(rig, 'seam', {}).values()) | set(getattr(rig, 'seam', {}))
    for (clip, d), frames in clips.items():
        lone, dark, edge, gap = [], [], 99, 0
        for i, (g, info) in enumerate(frames):
            m = g[:, :, 3] > 0
            ys, xs = np.nonzero(m)
            trail = np.any([np.all(g == rig.ink[t], axis=2) for t in ('trail', 'trail_dark') if t in rig.ink] or [np.zeros_like(m)], axis=0)
            edge = min(edge, xs.min(), ys.min(), rig.w - 1 - xs.max(), rig.h - 1 - ys.max())
            if set(map(tuple, g[m])) - allowed:
                bad.append(f'{clip} {d} {i}: new colour')
            # The arc of a cut has no outline and may float, but it can also lie over the body.
            loose = pieces(m, trail)
            m &= ~trail
            if loose != 1:
                bad.append(f'{clip} {d} {i}: {loose} loose pieces')
            pad = np.pad(g, ((1, 1), (1, 1), (0, 0)))
            mid = pad[1:-1, 1:-1]
            near = [pad[:-2, 1:-1], pad[2:, 1:-1], pad[1:-1, :-2], pad[1:-1, 2:]]
            lone.append((m & ~np.any([np.all(n == mid, axis=2) for n in near], axis=0)).sum() / m.sum())
            dark.append(info.get('ink', inner_ink(g, line)))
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
        if isinstance(rig, SoftRig) and sum(dark) / len(dark) > 0.06:
            bad.append(f'{clip} {d}: inner ink {sum(dark) / len(dark):.1%}, soft style allows 6%')
        slip, spec = 0.0, rig.p['clips'][clip]
        if spec.get('stride'):
            step, yaw = 2 * spec['stride'] / spec.get('duty', 0.5) / len(frames), math.radians(YAW[MIRROR.get(d, d)])
            want = (-step * math.sin(yaw), -step * math.cos(yaw) * rig.p['depth'])
            for name in ('right', 'left'):
                for i in range(len(frames)):
                    a, b = frames[i][1][name], frames[(i + 1) % len(frames)][1][name]
                    if a['down'] and b['down']:
                        slip = max(slip, *(abs(b['at'][k] - a['at'][k] - want[k]) for k in (0, 1)))
            if slip > 1:
                bad.append(f'{clip} {d}: planted foot slips {slip:.1f} px')
        rows.append(f'{clip:5} {d:2}  free {edge:2} px  lone max {max(lone):.1%}  inner ink {sum(dark) / len(dark):.1%}  open outline {gap}  foot slip {slip:.1f} px')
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


def cut_bodies(path, out):
    """Bodies without limbs. "seeds" are points inside every sleeve, hand and boot. What they cover is taken out up to its outline;
    inside "fill" (rows of [y, left, right], straight lines between them) the gap takes the pixel beside it, looking to "side".
    Nothing stays under row "hem" or in an "erase" box."""
    base, p = Path(path).resolve().parent, json.loads(Path(path).read_text(encoding='utf-8'))
    line = np.array(rgba(p['colours']['line']))
    sheet = []
    for d in YAW:
        v, c = p['views'][d], p['views'][d]['cut']
        g = np.array(Image.open(base / v['still']).convert('RGBA'))
        h, w = g.shape[:2]
        solid, ink = g[:, :, 3] > 0, np.all(g == line, axis=2)
        gone = np.zeros((h, w), bool)
        for x, y in c['seeds']:
            if not solid[y, x] or ink[y, x]:
                raise SystemExit(f'{d}: seed {x},{y} is not on a limb')
            todo, colour = [(y, x)], tuple(g[y, x])
            while todo:
                a, b = todo.pop()
                if 0 <= a < h and 0 <= b < w and tuple(g[a, b]) == colour and not gone[a, b]:
                    gone[a, b] = True
                    todo += [(a + 1, b), (a - 1, b), (a, b + 1), (a, b - 1)]
        wide = lambda m: np.any([np.pad(m, 1)[1 + i:h + 1 + i, 1 + j:w + 1 + j] for i in (-1, 0, 1) for j in (-1, 0, 1)], axis=0)
        # Knuckles and shading inside a limb: small spots of another colour that touch nothing but it.
        left = set(zip(*np.nonzero(solid & ~ink & ~gone)))
        while left:
            spot, todo = [], [left.pop()]
            while todo:
                a, b = todo.pop()
                spot.append((a, b))
                for n in ((a + 1, b), (a - 1, b), (a, b + 1), (a, b - 1)):
                    if n in left:
                        left.remove(n)
                        todo.append(n)
            if len(spot) <= 6 and any(gone[a + i, b + j] for a, b in spot for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                for a, b in spot:
                    gone[a, b] = True
        kept = solid & ~ink & ~gone
        rows = c.get('fill', [])
        box = np.zeros((h, w), bool)
        if rows:
            ys = [q[0] for q in rows]
            for y in range(ys[0], ys[-1] + 1):
                box[y, near(np.interp(y, ys, [q[1] for q in rows])):near(np.interp(y, ys, [q[2] for q in rows])) + 1] = True
        rim = ink & wide(gone)  # the outline of a limb; where it also borders the body it stays, unless the gap is painted
        gone |= rim & (~wide(kept) | box)
        out_g = g.copy()
        out_g[gone] = 0
        step = 1 if c.get('side') == 'right' else -1
        for y, x in zip(*np.nonzero(gone & box)):
            n = x
            while 0 <= n < w and gone[y, n]:
                n += step
            if 0 <= n < w and solid[y, n]:
                out_g[y, x] = g[y, n + step] if ink[y, n] and 0 <= n + step < w and solid[y, n + step] else g[y, n]
        out_g[c['hem'] + 1:] = 0
        for x0, y0, x1, y1 in c.get('erase', []):
            out_g[y0:y1 + 1, x0:x1 + 1] = 0
        body = (out_g[:, :, 3] > 0) & ~np.all(out_g == line, axis=2)
        out_g[(out_g[:, :, 3] > 0) & ~body & ~wide(body)] = 0  # lines that border nothing any more
        pad = np.pad(body, 1)
        ring = (pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]) & (out_g[:, :, 3] == 0)
        out_g[ring] = line
        (base / v['body']).parent.mkdir(parents=True, exist_ok=True)
        Image.fromarray(out_g).save(base / v['body'])
        sheet.append(Image.fromarray(np.concatenate([g, out_g], axis=0)))
    view = Image.new('RGBA', (sum(i.width for i in sheet), sheet[0].height), (127, 154, 106, 255))
    for n, i in enumerate(sheet):
        view.alpha_composite(i, (n * i.width, 0))
    view.resize((view.width * 4, view.height * 4), Image.Resampling.NEAREST).save(out / 'bodies.png')
    print('look at', out / 'bodies.png')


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
    ap.add_argument('command', choices=['views', 'stills', 'cut', 'build'])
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
    if a.command == 'cut':
        return cut_bodies(a.input, out)
    rig = load_rig(a.input)
    clips = {(c, d): rig.clip(d, c) for c in rig.p['clips'] for d in ORDER}
    meta = {'cell': [rig.w, rig.h], 'pivot': rig.p['pivot'], 'directions': ORDER, 'clips': {}}
    for c, spec in rig.p['clips'].items():
        n = len(spec['ms'])
        sheet = Image.new('RGBA', (rig.w * n, rig.h * 8))
        for r, d in enumerate(ORDER):
            for i, (g, _) in enumerate(clips[c, d]):
                sheet.paste(Image.fromarray(g), (i * rig.w, r * rig.h))
        sheet.save(out / f'{c}.png')
        m = {'sheet': f'{c}.png', 'ms': spec['ms'], 'loop': spec.get('loop', True), 'rows': ORDER}
        if 'hit' in spec:  # the frame in which an attack lands
            m['hit'] = spec['hit']
        if spec.get('stride'):  # ground speed at which planted feet do not slide
            step = 2 * spec['stride'] / spec.get('duty', 0.5) / n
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
