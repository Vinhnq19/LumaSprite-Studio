# Reads pieces.txt: the palette (one letter per colour) and the painted pieces (head, body). P[name] = (rows, anchor x, anchor y).
import re
from pathlib import Path
P, leg, _cur = {}, {}, None
for _l in Path(__file__).with_name('pieces.txt').read_text(encoding='utf-8').splitlines():
    if m := re.match(r'(\w) #(\w{6})$', _l):
        leg[m[1]] = tuple(bytes.fromhex(m[2])) + (255,)
    elif m := re.match(r'\[(\w+)\] (\d+)x(\d+) anchor (\d+) (\d+)$', _l):
        _cur = []; P[m[1]] = (_cur, int(m[4]), int(m[5]))
    elif _cur is not None and _l and _l[0] != '#':
        _cur.append(_l)
