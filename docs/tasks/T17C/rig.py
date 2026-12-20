import math
from collections import Counter
import numpy as np
from PIL import Image
from pieces import P, leg

W = H = 64
XX, YY = np.meshgrid(np.arange(W) + 0.5, np.arange(H) + 0.5)
DARK = np.array([0.6, 0.8])
FAR_A = {'g': 'h', 'i': 'g', 'f': 'd'}
FAR_L = {'n': 'h', 'j': 'f', 'f': 'd'}
SEP = {'g': 'h', 'i': 'h', 'b': 'c', 'j': 'd', 'f': 'd', 'n': 'h'}


def _paint(grid, own, mask, col, tag, shift=None):
    if not np.any(mask):
        return
    if isinstance(col, str):
        c = shift.get(col, col) if shift else col
        grid[mask] = c
    else:
        vals = col[mask]
        if shift:
            vals = np.array([shift.get(v, v) for v in vals], dtype='<U1')
        grid[mask] = vals
    own[mask] = tag


def _capsule(grid, own, tag, a, b, ra, rb, col_fn, shift=None, clip_floor=False):
    ax, ay = a
    bx, by = b
    vx, vy = bx - ax, by - ay
    L = math.hypot(vx, vy) or 1e-6
    ux, uy = vx / L, vy / L
    nx, ny = -uy, ux
    if nx * DARK[0] + ny * DARK[1] < 0:
        nx, ny = -nx, -ny
    t = np.clip(((XX - ax) * vx + (YY - ay) * vy) / (L * L), 0.0, 1.0)
    dx = XX - (ax + t * vx)
    dy = YY - (ay + t * vy)
    r = ra + t * (rb - ra)
    m = (dx * dx + dy * dy) <= r * r
    if clip_floor:
        m &= YY < 57.0
    side = dx * nx + dy * ny
    dark = side >= (r - 1.6)
    _paint(grid, own, m, col_fn(t, side, dark), tag, shift)


def _piece(grid, own, tag, name, pos):
    rows, ax, ay = P[name]
    px, py = int(pos[0]), int(pos[1])
    for j, row in enumerate(rows):
        Y = py + j - ay
        if 0 <= Y < H:
            for i, c in enumerate(row):
                X = px + i - ax
                if c != '.' and 0 <= X < W:
                    grid[Y, X] = c
                    own[Y, X] = tag


def _ik(hip, ank, l1=5.0, l2=5.0):
    hx, hy = hip
    ax, ay = ank
    dx, dy = ax - hx, ay - hy
    d = math.hypot(dx, dy)
    if d < 1e-6:
        ux, uy, d = 0.0, 1.0, 1e-6
    else:
        ux, uy = dx / d, dy / d
    if d > l1 + l2:
        d = l1 + l2
        ax, ay = hx + ux * d, hy + uy * d
    dc = max(abs(l1 - l2) + 1e-4, min(d, l1 + l2 - 1e-4))
    ca = max(-1.0, min(1.0, (l1 * l1 + dc * dc - l2 * l2) / (2.0 * l1 * dc)))
    sa = math.sqrt(max(0.0, 1.0 - ca * ca))
    kx = hx + l1 * (ca * ux + sa * uy)
    ky = hy + l1 * (ca * uy - sa * ux)
    return (kx, ky), (ax, ay)


def _hammer(grid, own, fist, ang):
    ha = math.radians(round(ang / 22.5) * 22.5)
    ux, uy = math.cos(ha), -math.sin(ha)
    px, py = -math.sin(ha), -math.cos(ha)
    fx, fy = fist
    s = (XX - fx) * ux + (YY - fy) * uy
    v = (XX - fx) * px + (YY - fy) * py
    hm = (s >= -3.0) & (s <= 8.5) & (np.abs(v) <= 1.0)
    _paint(grid, own, hm, np.where(v >= 0.0, 'j', 'f'), 'hammer')
    hd = (s >= 6.5) & (s <= 10.5) & (np.abs(v) <= 3.5)
    lit = (s >= 8.5) if (ux * (-1.0) + uy * (-1.0)) >= 0.0 else (s <= 8.5)
    _paint(grid, own, hd, np.where(lit, 'k', 'l'), 'hammer')


def _arm(grid, own, dots, tag, sh, ang, far, hammer_ang=None):
    shift = FAR_A if far else None
    u_deg, bend = ang
    bend = max(5.0, min(140.0, float(bend)))
    u = math.radians(u_deg)
    f = math.radians(u_deg + bend)
    el = (sh[0] + 8.0 * math.sin(u), sh[1] + 8.0 * math.cos(u))
    wr = (el[0] + 7.0 * math.sin(f), el[1] + 7.0 * math.cos(f))
    fs = (wr[0] + 2.0 * math.sin(f), wr[1] + 2.0 * math.cos(f))
    cx, cy = int(round(fs[0] - 0.5)), int(round(fs[1] - 0.5))
    fs = (cx + 0.5, cy + 0.5)
    _capsule(grid, own, tag, sh, el, 4.2, 3.4, lambda t, s, d: np.where(
        t <= 0.40, np.where(d, 'h', 'g'),
        np.where(t <= 0.65, np.where(s < 0.0, 'i', 'h'), np.where(d, 'c', 'b'))), shift)
    _capsule(grid, own, tag, el, wr, 3.4, 2.9, lambda t, s, d: np.where(
        t <= 0.35, np.where(d, 'c', 'b'),
        np.where(d, 'd', 'f') if far else np.where(d, 'f', 'j')), shift)
    if hammer_ang is not None:
        _hammer(grid, own, fs, hammer_ang)
    ftag = 'far_fist' if far else 'fist'
    dx, dy = XX - fs[0], YY - fs[1]
    ax, ay = np.abs(dx), np.abs(dy)
    fm = (ax <= 3.0) & (ay <= 3.0) & ((ax + ay) <= 4.0)
    fd = (dx * DARK[0] + dy * DARK[1]) >= 1.8
    _paint(grid, own, fm, np.where(fd, 'c', 'b'), ftag, shift)
    for oy in (-1, 1):
        px, py = cx + 1, cy + oy
        if 0 <= px < W and 0 <= py < H and fm[py, px]:
            grid[py, px] = 'd'
            own[py, px] = ftag
            dots[py, px] = True


def _boot_mask(an, pr):
    fx, fy = math.cos(pr), -math.sin(pr)
    dx, dy = math.sin(pr), math.cos(pr)
    s = (XX - an[0]) * fx + (YY - an[1]) * fy
    v = (XX - an[0]) * dx + (YY - an[1]) * dy
    qs = np.maximum(np.abs(s - 1.5) - 2.5, 0.0)
    qv = np.maximum(np.abs(v - 1.15) - 0.75, 0.0)
    bm = (qs * qs + qv * qv) <= 2.25
    return bm, v


def _leg(grid, own, tag, hip, foot, far):
    shift = FAR_L if far else None
    ax, ay, pitch = foot
    pr = math.radians(pitch)
    bm0, _ = _boot_mask((ax + 0.5, ay + 0.5), pr)
    if np.any(bm0):
        low = int(np.where(bm0)[0].max())
        if low > 56:
            ay -= (low - 56)
    kn, an = _ik(hip, (ax + 0.5, ay + 0.5))
    tr = lambda t, s, d: np.where(d, 'h', 'n')
    _capsule(grid, own, tag, hip, kn, 4.2, 3.8, tr, shift, True)
    _capsule(grid, own, tag, kn, an, 3.8, 3.2, tr, shift, True)
    bm, v = _boot_mask(an, pr)
    bm &= YY < 57.0
    bc = np.where(v >= 2.4, 'd', np.where(v < 0.4, 'j', 'f'))
    _paint(grid, own, bm, bc, tag if far else 'near_boot', shift)


def draw_pose(pose):
    grid = np.full((H, W), '.', dtype='<U1')
    own = np.full((H, W), '', dtype='<U10')
    dots = np.zeros((H, W), dtype=bool)
    bx, by = pose['body']
    n_sh, f_sh = (bx - 5 + 0.5, by + 3 + 0.5), (bx + 6 + 0.5, by + 3 + 0.5)
    hd = pose.get('hips', 4)
    n_hp, f_hp = (bx - hd + 0.5, by + 18 + 0.5), (bx + hd + 0.5, by + 18 + 0.5)
    _arm(grid, own, dots, 'far_arm', f_sh, pose['far_arm'], True)
    _leg(grid, own, 'far_leg', f_hp, pose['far_foot'], True)
    _leg(grid, own, 'near_leg', n_hp, pose['near_foot'], False)
    _piece(grid, own, 'body', 'body', pose['body'])
    if pose.get('arm_behind_head'):
        _arm(grid, own, dots, 'near_arm', n_sh, pose['near_arm'], False, pose['hammer'])
        _piece(grid, own, 'head', 'head', pose['head'])
    else:
        _piece(grid, own, 'head', 'head', pose['head'])
        _arm(grid, own, dots, 'near_arm', n_sh, pose['near_arm'], False, pose['hammer'])
    adj_b = np.zeros((H, W), dtype=bool)
    bmask = own == 'body'
    adj_b[1:] |= bmask[:-1]
    adj_b[:-1] |= bmask[1:]
    adj_b[:, 1:] |= bmask[:, :-1]
    adj_b[:, :-1] |= bmask[:, 1:]
    far_sh = np.hypot(XX - n_sh[0], YY - n_sh[1]) > 4.5
    sep_m = adj_b & (~dots) & (
        ((own == 'near_arm') & far_sh) | (own == 'fist') | (own == 'near_leg'))
    for y, x in zip(*np.where(sep_m)):
        if own[y, x] == 'fist':
            grid[y, x] = 'c'
        elif grid[y, x] in SEP:
            grid[y, x] = SEP[grid[y, x]]
    for mask_o, dst_o in ((own == 'far_leg', 'near_boot'), (own == 'hammer', 'body')):
        adj = np.zeros((H, W), dtype=bool)
        adj[1:] |= mask_o[:-1]
        adj[:-1] |= mask_o[1:]
        adj[:, 1:] |= mask_o[:, :-1]
        adj[:, :-1] |= mask_o[:, 1:]
        grid[(own == dst_o) & adj] = 'd'
    snap = grid.copy()
    for y in range(H):
        for x in range(W):
            c = snap[y, x]
            if c == '.' or own[y, x] == 'head' or dots[y, x]:
                continue
            nb = [snap[ny, nx] for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1))
                  if 0 <= ny < H and 0 <= nx < W]
            if c not in nb:
                filled = [n for n in nb if n != '.']
                if filled:
                    grid[y, x] = Counter(filled).most_common(1)[0][0]
    filled_na = (grid != '.') & (grid != 'a')
    touch = np.zeros((H, W), dtype=bool)
    touch[1:] |= filled_na[:-1]
    touch[:-1] |= filled_na[1:]
    touch[:, 1:] |= filled_na[:, :-1]
    touch[:, :-1] |= filled_na[:, 1:]
    grid[(grid == '.') & touch] = 'a'
    arr = np.zeros((H, W, 4), dtype=np.uint8)
    for c, rgba in leg.items():
        arr[grid == c] = rgba
    return Image.fromarray(arr, 'RGBA')


def _p(ms, body=(32, 27), head=(33, 28), na=(-8, 22), fa=(6, 18),
       ham=0, nf=(25, 53, 0), ff=(37, 53, 0), bh=False, hips=None):
    d = dict(ms=ms, body=body, head=head, near_arm=na, far_arm=fa,
             hammer=ham, near_foot=nf, far_foot=ff)
    if bh:
        d['arm_behind_head'] = True
    if hips is not None:
        d['hips'] = hips
    return d


def _idle():
    out = []
    for i in range(8):
        db = -1 if 1 <= i <= 4 else 0
        dh = -1 if 2 <= i <= 5 else 0
        s = math.sin(2.0 * math.pi * (i - 1) / 8.0)
        out.append(_p(170, (32, 27 + db), (33, 28 + dh),
                      (-8 + 2.5 * s, 22 + 2.0 * s), (6 - 2.5 * s, 18 + 2.0 * s), 2.0 * s))
    return out


def _run_foot(bx, k):
    if k < 4:
        return (bx + 6 - 4 * k, 53, [15, 0, 0, -25][k])
    knots = [(3, -6, 53, -25), (5, -7, 47, -45), (7, 0, 49, -10), (9, 7, 51, 12), (10, 6, 53, 15)]
    for (t0, x0, y0, p0), (t1, x1, y1, p1) in zip(knots, knots[1:]):
        if t0 <= k <= t1:
            u = (k - t0) / (t1 - t0)
            u = u * u * (3 - 2 * u)
            return (bx + x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, p0 + (p1 - p0) * u)
    return (bx + 6, 53, 15)


def _run():
    out = []
    for i in range(10):
        bx = 32
        by = 28 + round(math.cos(2.0 * math.pi * (i - 1) / 5.0))
        s = -math.cos(2.0 * math.pi * i / 10.0)
        na = (-4 + 38 * s, 70 + 15 * s)
        fa = (-4 - 38 * s, 70 - 15 * s)
        ham = 0.3 * ((na[0] + na[1]) - 40.0)
        out.append(_p(64, (bx, by), (bx + 3, by + 1), na, fa, ham,
                      _run_foot(bx, i), _run_foot(bx, (i + 5) % 10), hips=1.5))
    return out


def _jump():
    spec = [
        (70, (32, 27), (33, 28), (-8, 22), (6, 18), 0, (25, 53, 0), (37, 53, 0)),
        (60, (32, 29), (34, 30), (-22, 30), (-15, 28), -10, (25, 53, 0), (37, 53, 0)),
        (80, (33, 30), (35, 31), (-35, 38), (-35, 38), -20, (25, 53, 0), (37, 53, 0)),
        (60, (32, 24), (33, 25), (0, 58), (5, 55), 5, (26, 52, -15), (34, 52, -15)),
        (80, (32, 24), (33, 25), (0, 60), (45, 70), 0, (26, 50, -35), (39, 47, 5)),
        (90, (32, 23), (33, 24), (-8, 55), (40, 60), 0, (27, 48, -30), (38, 46, 5)),
        (80, (32, 25), (33, 26), (-18, 40), (30, 45), 0, (27, 52, -15), (38, 52, -5)),
        (60, (32, 28), (33, 29), (-12, 35), (15, 32), 0, (25, 53, 10), (37, 53, 5)),
        (80, (33, 30), (34, 31), (-20, 28), (-5, 25), -10, (25, 53, 0), (37, 53, 0)),
        (80, (32, 29), (33, 30), (-14, 25), (1, 22), -5, (25, 53, 0), (37, 53, 0)),
    ]
    return [_p(*row) for row in spec]


CLIPS = {
    'idle': {'loop': True, 'frames': _idle()},
    'run': {'loop': True, 'frames': _run()},
    'jump': {'loop': False, 'frames': _jump()},
}
