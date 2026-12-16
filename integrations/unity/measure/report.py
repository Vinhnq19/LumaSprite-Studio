"""Build the T15 standards page from the Play Mode results and the player probe.

python -I -B integrations/unity/measure/report.py
Reads .cache/t15, writes out/review/t15 (both ignored by Git, they hold Ranger pixels).
"""
import csv
import html
import json
import shutil
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
CACHE = ROOT / '.cache/t15'
DATA = CACHE / 'unity/Assets/Resources/T15'
RESULTS = CACHE / 'results'
OUT = ROOT / 'out/review/t15'
GROUND_ROW = 208 - 48  # first ground row of a capture, top down
OUTLINES = {(0x13, 0x12, 0x2b), (0x12, 0x00, 0x22)}

manifest = json.loads((DATA / 'manifest.json').read_text('utf-8'))
rows = json.loads((RESULTS / 'measure.json').read_text('utf-8'))
probe = json.loads((CACHE / 'probe/probe.json').read_text('utf-8-sig'))
clips = {c['id']: c for c in manifest['clips']}
code = max(p.stat().st_mtime for p in Path(__file__).parent.rglob('*') if p.suffix in ('.cs', '.ts'))
measured, probed = (p.stat().st_mtime for p in (RESULTS / 'measure.json', CACHE / 'probe/probe.json'))
if not code < measured < probed:  # a full run writes them in this order
    raise SystemExit('Results and code are not from one full run. Run run-measure.ps1 without switches first.')
thrown = [r['id'] for r in rows if r['result'] == 'FAIL' and '/' not in r['id'] and r['id'][0].isupper()]
if thrown:  # a test that threw leaves its group incomplete, so no group verdict would be honest
    raise SystemExit(f'Tests threw, see results/playmode.xml: {thrown}')
esc = html.escape


def luma(c):
    return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]


def cell(clip_id, index=0):
    clip = clips[clip_id]
    sheet = Image.open(DATA / f"{clip['image']}.png").convert('RGBA')
    return sheet.crop((clip['w'] * index, 0, clip['w'] * (index + 1), clip['h']))


def info(actor, key):
    return next((r['value'] for r in rows if r['actor'] == actor and r['id'] == key), 'NOT_RUN')


def num(value, digits=1):
    try:
        text = f'{float(value):.{digits}f}'
        return (text.rstrip('0').rstrip('.') if digits else text).replace('.', ',')
    except ValueError:
        return value


def mean(values):
    values = list(values)
    return sum(values) / len(values)


def edge_contrast(capture, sprite, x0, y0):
    """Mean luma gap between the sprite and the background pixel touching it: outline, then body fill."""
    shot, art = capture.load(), sprite.load()
    w, h = sprite.size
    solid = {(x, y) for x in range(w) for y in range(h) if art[x, y][3] == 255}
    outline, outside = [], []
    for x, y in solid:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            px, py = x + dx + x0, y + dy + y0
            if (x + dx, y + dy) not in solid and 0 <= px < 320 and 0 <= py < GROUND_ROW:
                outline.append(abs(luma(art[x, y]) - luma(shot[px, py])))
                outside.append(luma(shot[px, py]))
    body = mean(luma(art[p]) for p in solid if art[p][:3] not in OUTLINES)
    return mean(outline), body - mean(outside), mean(outside)


def light(sprite):
    """Rough light check: luma of the 3 fill pixels next to the outline, left minus right and top minus bottom."""
    art, (w, h) = sprite.load(), sprite.size

    def gaps(lines):
        for line in lines:
            fill = [luma(art[p]) for p in line if art[p][3] == 255 and art[p][:3] not in OUTLINES]
            if len(fill) >= 6:
                yield mean(fill[:3]) - mean(fill[-3:])
    return (mean(gaps([[(x, y) for x in range(w)] for y in range(h)])),
            mean(gaps([[(x, y) for y in range(h)] for x in range(w)])))


def table(head, body, cls=''):
    cells = ''.join(f'<th>{h}</th>' for h in head)
    lines = ''.join('<tr>' + ''.join(f'<td>{c}</td>' for c in r) + '</tr>' for r in body)
    return f'<div class="scroll"><table class="{cls}"><thead><tr>{cells}</tr></thead><tbody>{lines}</tbody></table></div>'


def badge(result):
    return f'<b class="{result.lower()}">{result}</b>'


def prepare():
    shutil.rmtree(OUT, ignore_errors=True)
    (OUT / 'img').mkdir(parents=True)
    for shot in RESULTS.glob('shots/*.png'):
        shutil.copy(shot, OUT / 'img')
    shutil.copytree(RESULTS / 'csv', OUT / 'csv')
    for shot in (CACHE / 'probe').glob('*.png'):
        shutil.copy(shot, OUT / 'img')
    shutil.copy(RESULTS / 'measure.json', OUT)
    shutil.copy(CACHE / 'probe/probe.json', OUT)
    for actor in ('Ranger', 'Knight'):
        frames = [Image.open(p).convert('RGB') for p in sorted((RESULTS / f'shots/demo_{actor}').glob('*.png'))]
        half = len(frames) // 2
        for light_name, part in (('night', frames[:half]), ('day', frames[half:])):
            part[0].save(OUT / f'img/demo_{actor}_{light_name}.webp', save_all=True, append_images=part[1:],
                         duration=50, loop=0, lossless=True, quality=60, method=3)


def ruler():
    """Everything on one ground line, drawn at native pixels inside an SVG that only scales the view."""
    ground, parts = 112, []

    def put(name, image, x, y):
        image.save(OUT / f'img/rule_{name}.png')
        parts.append(f'<image href="img/rule_{name}.png" x="{x}" y="{y}" width="{image.width}" height="{image.height}"/>')

    def note(x, text, y=ground + 10, cls=''):
        parts.append(f'<text x="{x}" y="{y}" class="{cls}">{text}</text>')

    for i in range(8):
        y = ground - i * 16
        parts.append(f'<path d="M0 {y}H520" class="grid"/><text x="2" y="{y - 1.5}" class="dim">{i * 16}</text>')
    x = 40
    for actor in ('Ranger', 'Knight'):
        for clip, index, label in (('Idle', 0, 'đứng'), ('Crouch', 2, 'hạ người'), ('Slide', 1, 'trượt')):
            data = clips[f'{actor}/{clip}']
            frame = data['frames'][index]
            put(f'{actor}_{clip}', cell(f'{actor}/{clip}', index), x - data['pivotX'], ground - data['soleEdge'])
            height = data['soleEdge'] - frame['top']
            note(x, f'{actor} {label}')
            note(x, f'{height} px', ground + 17, 'strong')
            x += 46
    put('chest', Image.open(DATA / 'chest_closed.png'), x - manifest['chestPivotX'], ground - manifest['chestPivotY'])
    left, top, right, bottom = Image.open(DATA / 'chest_closed.png').convert('RGBA').getchannel('A').point(
        lambda a: 255 if a == 255 else 0).getbbox()  # without the soft shadow
    note(x, 'Rương')
    note(x, f'{right - left}×{bottom - top} px', ground + 17, 'strong')
    x += 42
    put('door_back', Image.open(DATA / 'door_frame_back.png'), x - 24, ground - 72)
    put('door_front', Image.open(DATA / 'door_frame_front.png'), x - 24, ground - 72)
    note(x, 'Cửa TẠM')
    note(x, 'lọt lòng 32×64', ground + 17, 'strong')
    x += 48
    for height, label in ((16, 'bậc 16'), (32, 'bậc 32'), (40, 'nhảy 40')):
        parts.append(f'<rect x="{x - 10}" y="{ground - height}" width="20" height="{height}" class="{"jump" if height == 40 else "step"}"/>')
        note(x, label)
        x += 32
    return f'<svg viewBox="0 0 520 134" class="ruler" role="img" aria-label="Thước tỷ lệ theo pixel">{"".join(parts)}<path d="M0 {ground}H520" class="floor"/></svg>'


def palettes():
    ranger = json.loads((ROOT / 'assets/characters/forest-ranger/profile.json').read_text('utf-8'))['palette']
    names = {'ink': 'Viền', 'pine': 'Vải xanh', 'leather': 'Da thuộc', 'tunic': 'Áo đỏ', 'skin': 'Da người',
             'scarf': 'Khăn vàng', 'trousers': 'Quần', 'feather': 'Lông mũ', 'eye': 'Mắt'}
    groups = [('Ranger (theo profile đã duyệt)', [(names[k], v) for k, v in ranger.items()]),
              ('Knight (tôi nhóm từ khung Idle)', [
                  ('Viền', ['#13122b']), ('Thép', ['#353863', '#515885', '#96aeca', '#cfdde7']),
                  ('Vải lam', ['#084553', '#087776', '#19acaa']), ('Vàng kim', ['#bf7023', '#f4ad33']),
                  ('Da người', ['#ebac7f', '#fff1ce']), ('Mắt sáng', ['#6aebce', '#36f4ff'])]),
              ('Cảnh (theo mã dựng tile và rương)', [
                  ('Đá', ['#252c3a', '#2e3645', '#3b4557', '#4c586e']), ('Rêu', ['#29463d', '#3c6352']),
                  ('Gỗ sàn', ['#302728', '#483834', '#614b41']),
                  ('Gỗ rương', ['#542e29', '#7d311a', '#b05f28', '#ce8845', '#f2bf57']),
                  ('Sắt rương', ['#232836', '#455163']), ('Viền rương', ['#120022'])])]

    def swatches(tones):
        tones = sorted(tones, key=lambda t: luma([int(t[i:i + 2], 16) for i in (1, 3, 5)]))
        return '<div class="ramp">' + ''.join(
            f'<span><i style="background:{t}"></i><code>{t}</code></span>' for t in tones) + '</div>'
    return ''.join(f'<h3>{title}</h3>' + table(('Vật liệu', 'Từ tối đến sáng'),
                                               [(name, swatches(t)) for name, t in group]) for title, group in groups)


def contrast():
    body = []
    for light_name, label in (('day', 'Ngày'), ('night', 'Đêm')):
        for actor in ('Ranger', 'Knight'):
            clip = clips[f'{actor}/Idle']
            shot = Image.open(RESULTS / f'shots/{actor}_{light_name}_start.png').convert('RGB')
            body.append((label, actor, *edge_contrast(shot, cell(f'{actor}/Idle'), 80 - clip['pivotX'],
                                                      GROUND_ROW - clip['soleEdge'])))
        chest = Image.open(DATA / 'chest_closed.png').convert('RGBA')
        shot = Image.open(RESULTS / f'shots/Ranger_{light_name}_start.png').convert('RGB')
        body.append((label, 'Rương', *edge_contrast(shot, chest, 176 - manifest['chestPivotX'],
                                                   GROUND_ROW - manifest['chestPivotY'])))
        tiles = Image.open(DATA / 'tiles.png').convert('RGBA')
        tile = next(t for t in manifest['tiles'] if t['name'] == 'ground_top_m0')
        top = tiles.crop((tile['x'], tile['y'], tile['x'] + 16, tile['y'] + 16))
        fill = mean(luma(c) for c in (top.getpixel((x, y)) for x in range(16) for y in range(16)) if c[3] == 255)
        near = mean(luma(shot.getpixel((x, GROUND_ROW - 1))) for x in range(100, 140))
        body.append((label, 'Mặt sàn', None, fill - near, near))
    return table(('Cảnh', 'Vật', 'Độ sáng nền sát vật', 'Viền lệch nền', 'Thân lệch nền'),
                 [(s, o, num(n, 0), '–' if e is None else num(e, 0), f'{f:+.0f}') for s, o, e, f, n in body])


GROUPS = (
    ('Nhập ảnh', 'ppu import pixels', 'Point, không mipmap, RGBA32, PPU 32, băm pixel khớp manifest', 'results/playmode.xml · Import'),
    ('Pivot và sàn', 'pivot', 'Đế chạm sàn lệch 0 px. Ô 64, Attack 96 và mẫu Ranger 96×64 cùng vị trí, cả hai hướng', 'results/playmode.xml · Pivot'),
    ('Phát lại chuỗi input', 'replay', 'Hai lượt giống nhau ở mọi bước 10 ms', 'results/playmode.xml · Replay'),
    ('Lịch khung 30/60/120/144 Hz (mô phỏng)', 'accumulator', 'Trạng thái giống nhau ở cùng thời điểm', 'results/playmode.xml · Accumulator'),
    ('Nhảy', 'jump', 'Đúng đỉnh, đúng thứ tự trạng thái, không cộng dy', 'results/playmode.xml · JumpPhysics'),
    ('Chạy, hạ người, lịch clip, quãng đường', 'run crouch clock travel', 'Đúng thời lượng gốc, travel áp một lần', 'results/measure.json'),
    ('Ngắt động tác', 'interrupt', 'Hurt và Death ngắt mọi trạng thái, trừ Death giữ khung cuối', 'results/playmode.xml · Interruptions'),
    ('Chuỗi T13, ghép trực tiếp và có khung nối', 'Ranger_direct Ranger_links Knight_direct', 'Đủ trạng thái đúng thứ tự', 'csv/'),
    ('Va chạm', 'collision gap', '20 chuỗi ngẫu nhiên × 6.000 bước không lọt sàn, không xuyên tường, ra được khe thấp', 'results/playmode.xml'),
    ('Tương tác', 'interact', 'Rương và cửa mở ở 24 px, không mở ở 25 px', 'results/measure.json'),
    ('Che khuất', 'occlusion', 'Đúng lớp ở rương, khung cửa trước và sau, cọc tiền cảnh', 'img/*_occlusion_*.png'),
    ('Camera', 'camera', '320×208, vị trí luôn nguyên pixel, không có màu pha lạ', 'results/playmode.xml · CameraGridAndPalette'),
)


def results():
    body, used = [], set()
    for label, keys, rule, evidence in GROUPS:
        keys = tuple(keys.split())
        hit = [r for r in rows if r['id'].split('/')[0].startswith(keys)]
        used |= {r['id'].split('/')[0] for r in hit}
        passed, failed = (sum(r['result'] == k for r in hit) for k in ('PASS', 'FAIL'))
        state = 'FAIL' if failed else 'PASS' if passed else 'NOT_RUN'
        body.append((label, badge(state), f'{passed}/{passed + failed}', rule, f'<code>{evidence}</code>'))
    missed = {r['id'].split('/')[0] for r in rows if r['result'] != 'INFO'} - used
    for key in sorted(missed):
        body.append((esc(key), badge('FAIL'), '–', 'Nhóm đo chưa được khai báo trong report.py', '<code>measure.json</code>'))
    for run in probe['runs']:
        cap = run['requestedMode']
        target = float(run['displayRefreshHz'] if cap == 'VSync' else cap)
        # A run passes when the simulation matches every other run and the machine holds 95% of the requested rate.
        same = all(r['stepSnapshotSha256'] == run['stepSnapshotSha256'] for r in probe['runs'] if r['actor'] == run['actor'])
        held = run['averageFps'] >= .95 * target
        lag = max(abs(run['minClipClockLagMs']), abs(run['maxClipClockLagMs']))
        late = lag > 1000 / target  # the approved limit is one displayed frame
        state = 'NOT_RUN' if not held else 'FAIL' if not same or late or run['droppedMs'] > 0 else 'PASS'
        body.append((f"FPS thật, {run['actor']}, {cap}", badge(state),
                     f"{num(run['averageFps'])} FPS", f"Lệch nhịp {num(lag)} ms, cho phép {num(1000 / target)} ms · trạng thái từng bước "
                     f"{'giống' if same else 'KHÁC'} các lượt kia · 1% thấp {num(run['onePercentLowFps'])} FPS · "
                     f"khung dài nhất {num(run['longestFrameMs'])} ms · bỏ {num(run['droppedMs'])} ms", '<code>probe.json</code>'))
    for label, why in (('Tay cầm', 'Chỉ làm bàn phím'), ('Tích hợp vào bản production', 'Ngoài phạm vi T15'),
                       ('Cảm giác điều khiển và tỷ lệ', 'Chờ Owner chơi thử')):
        body.append((label, badge('NOT_RUN'), '–', why, '–'))
    return table(('Phép đo', 'Kết quả', 'Số đo', 'Điều kiện', 'Bằng chứng'), body)


def facts():
    def both(key, unit='px'):
        return tuple(f'{num(info(a, key))} {unit}' for a in ('Ranger', 'Knight'))
    jump = 'jump/False/False/'
    reach = tuple(f"{max(int(r['value']) for r in rows if r['actor'] == a and r['id'].startswith('attack/reach/'))} px"
                  for a in ('Ranger', 'Knight'))
    slide = [tuple(' / '.join(sorted({num(r['value']) for r in rows if r['actor'] == a and r['id'].startswith(key)})) + ' px'
                   for a in ('Ranger', 'Knight')) for key in ('foot-slide/frame-change', 'foot-slide/within-frame')]
    lines = (
        ('Tầm Attack tính từ tâm thân', *reach, 'Khung 5–6, tính cả vệt chém'),
        ('Đỉnh nhảy, mức đề xuất', *both(jump + 'apex'), 'Bay 600 ms. Đỉnh cao hơn mặt bậc 32 là 8 px'),
        ('Đỉnh nhảy, mức gốc trong clip', *both('jump/True/False/apex'), 'Không lên được bậc 16'),
        ('Nhấn nhảy tới lúc rời đất', *both(jump + 'latency/liftoff', 'bước'), '0 bước nghĩa là ngay trong bước 10 ms đó'),
        ('Như trên, có lấy đà', *both('jump/False/True/latency/liftoff', 'bước'), '26 bước = 260 ms'),
        ('Chân vẽ cao hơn thân vật lý khi bay', *both(jump + 'drawn-feet-above-body'), 'Do chân co lên trong ô gốc'),
        ('Hình nhảy bậc lúc chạm đất', *both(jump + 'landing-pop'), 'Âm là hình hạ xuống trong một bước'),
        ('Trượt chân giữa hai khung trụ', *slide[0], 'Ba chu kỳ, cả hai chân. Mốc T13: Ranger 0/0, Knight 2/3'),
        ('Trôi trong lúc một khung đứng yên', *slide[1], 'Khung giữ 80 ms trong khi thân đi 8 px'),
    )
    return table(('Số đo', 'Ranger', 'Knight', 'Ghi chú'), lines)


def sequences():
    items = []
    for path in sorted((RESULTS / 'csv').glob('*_idle*.csv')) + sorted((RESULTS / 'csv').glob('*_fall_run.csv')):
        with open(path, encoding='utf-8-sig') as handle:
            steps = list(csv.DictReader(handle))
        strip = Image.open(RESULTS / f'shots/{path.stem}.png')
        marks = [f"{s['state']} · {s['clip']} khung {s['frame']}" for s in steps[::4]][:strip.width // 160]
        items.append({'id': path.stem, 'n': strip.width // 160, 'marks': marks})
    return items


ACTORS = ('Ranger', 'Knight')
SPOTS = (('start', 'Bắt đầu'), ('chest', 'Rương'), ('steps', 'Bậc'), ('platform', 'Sàn một chiều'), ('gap', 'Khe thấp'), ('door', 'Cửa'))


def page():
    shots = ''.join(
        f'<figure><img src="img/{{a}}_{light_name}_{key}.png" width="320" height="208" alt="{label}, {name}">'
        f'<figcaption>{label} · {name}</figcaption></figure>'
        for light_name, name in (('day', 'ngày'), ('night', 'đêm')) for key, label in SPOTS)
    gallery = ''.join(f'<h3>{a}</h3><div class="shots">{shots.replace("{a}", a)}</div>' for a in ACTORS)
    demos = ''.join(
        f'<figure><img class="big" src="img/demo_{a}_{n}.webp" loading="lazy" alt="Phát lại {a} {t}"><figcaption>{a} · {t}</figcaption></figure>'
        for a in ACTORS for n, t in (('night', 'đêm'), ('day', 'ngày')))
    lights = table(('Vật', 'Trái trừ phải', 'Trên trừ dưới'), [
        (label, *(f'{v:+.0f}' for v in light(image))) for label, image in (
            ('Ranger', cell('Ranger/Idle')), ('Knight', cell('Knight/Idle')),
            ('Rương', Image.open(DATA / 'chest_closed.png').convert('RGBA')))])
    questions = (
        ('scale', 'Tỷ lệ nhân vật, cửa 64 px và tile 16 px', ('Đạt', 'Nhân vật quá lớn', 'Nhân vật quá nhỏ', 'Đổi kích thước cửa')),
        ('jump', 'Độ cao nhảy', ('40 px', 'Mức gốc 15/13 px', 'Mức khác')),
        ('launch', 'Lấy đà trước khi nhảy', ('Nhảy ngay', 'Có lấy đà 260 ms')),
        ('links', 'Khung nối của Ranger', ('Bật', 'Tắt', 'Không thấy khác')),
        ('feel', 'Cảm giác điều khiển chung', ('Đạt', 'Cần chỉnh')),
        ('light', 'Hướng sáng trên trái, viền tối 1 px làm chuẩn', ('Đồng ý', 'Cần đổi')))
    form = ''.join(
        f'<fieldset><legend>{q}</legend>' + ''.join(
            f'<label><input type="radio" name="{key}" value="{esc(o)}">{o}</label>' for o in options) + '</fieldset>'
        for key, q, options in questions)
    body = (Path(__file__).with_name('report.html')).read_text('utf-8')
    for key, value in {
        'ruler': ruler(), 'facts': facts(), 'gallery': gallery, 'demos': demos, 'palettes': palettes(),
        'lights': lights, 'contrast': contrast(), 'results': results(), 'form': form,
        'sequences': json.dumps(sequences(), ensure_ascii=False).replace('<', '\\u003c'),
        'machine': esc(f"{probe['graphicsDeviceName']}, màn hình {num(probe['runs'][0]['displayRefreshHz'], 0)} Hz, Unity {probe['unityVersion']}"),
    }.items():
        body = body.replace(f'<!--{key}-->', value)
    (OUT / 'index.html').write_text(body, 'utf-8')


prepare()
page()
print(OUT / 'index.html')
