"""T11 Ranger Idle R4. Run after pack-motion, check-motion and the grid round trip."""
import json
import runpy
from pathlib import Path

import numpy as np
from PIL import Image

if not __debug__:
    raise SystemExit("Enable assertions")

kit = runpy.run_path("scripts/check-motion.py")
ui = runpy.run_path("docs/tasks/T11/review.py")
read, sha, gate = kit["read"], kit["sha"], kit["gate"]
cache = ui["src"].parent
reports = ui["ranger"].parent
src = cache / "idle-r4"
out = reports / "idle-r4"
dest = out / "Idle"
old = reports / "idle-r3/Idle"
first = reports / "animation/art/Idle"
ink = [19, 18, 43]


def save(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False), encoding="utf8")


def preserved():
    n = 0
    for folder in (reports, cache):
        for name in ("animation", "animation-r2", "idle-r3"):
            root = folder / name
            for line in (root / "SHA256.txt").read_text(encoding="utf-8-sig").splitlines():
                digest, path = line.split("  ", 1)
                assert sha(root / path.replace("\\", "/")) == digest.lower(), path
                n += 1
    assert sha(old / "sheet.png") == "9eafc88ddfd20d63262baf9975a64ec22c27aa0b6e8c12c2c83248d18a450f4d"
    assert sha(reports / "animation-r2/Run/sheet.png") == "c10bea11336e76f8150d7a3f62674f6faf54d6b1d453e8abe96775ab917cc584"
    return n


def material(frame):
    return (frame[:, :, 3] == 255) & (frame[:, :, :3] != ink).any(axis=2)


def join_width(frame, tags, side):
    # Only count exposed arm colour. A cape, torso or ink bridge can't hide a break.
    arm = np.zeros((64, 64), dtype=bool)
    arm.flat[tags["arm" + side]] = True
    arm &= material(frame)
    first_row = 28 if side == "N" else 26
    overlaps = arm[first_row:37] & arm[first_row+1:38]
    return int(overlaps.sum(axis=1).min())


def validate():
    stats = dict(preserved=preserved(), frames=[], merges=0)
    track = read(dest / "motion.json")
    assert track == read(src / "Idle.json")
    ms = read(dest / "durations.json")
    assert ms == read(old / "durations.json") and len(ms) == 16 and sum(ms) == 2620
    assert read(dest / "checks.json")["failed"] == []
    prev = gate["cells"](old / "sheet.png")
    frames = gate["cells"](dest / "sheet.png")
    kit["verify_gif"](dest / "clip.gif", frames, ms, True)
    kit["verify_gif"](old / "clip.gif", prev, ms, True)
    assert np.array_equal(np.hstack(frames), np.array(Image.open(src / "v4/roundtrip.png")))
    poses = read(src / "projected.json")["Idle"]
    layers = read(src / "v4/layers.json")
    earlier = read(cache / "idle-r3/v3/layers.json")
    baseline = gate["cells"](first / "sheet.png")
    stats["A_chin_ink"] = [int(np.all(a[19, 31:37, :3] == ink, axis=1).sum()) for a in baseline]
    singles = []
    notes = dict(armN="Nếp tay áo hoặc găng gần", armF="Mép tay áo hoặc găng xa",
                 neck="Bóng dưới cằm", collar="Nếp khăn vàng", head="Mắt hoặc tóc dưới mũ",
                 mantle="Nếp vải trên vai", tunic="Vạt áo hoặc khóa đai", feather="Mép lông mũ",
                 cape="Góc gấp của áo choàng", seam="Bóng chồng lớp ở hông", edge="Góc chéo",
                 legs="Quần hoặc ủng giữ theo dáng đứng")
    for i, (frame, before, pose, layer, prior, key) in enumerate(
            zip(frames, prev, poses, layers, earlier, track["frames"], strict=True)):
        s = gate["frame"](frame)
        assert s["parts"] == 1 and not s["outline_breaks"] and s["bot"] == 58 and s["lone_pct"] <= 9, i
        assert np.array_equal(frame[42:], baseline[0][42:]) and np.array_equal(frame[:20], before[:20])
        assert not frame[:, [0, -1], 3].any() and not frame[[0, -1], :, 3].any()
        j = pose["joints"]
        assert j == key["joints"] and len(j) == 11 and all(frame[y, x, 3] for x, y in j.values())
        tags = layer["layers"]
        for side in "NF":
            arm = set(tags["arm" + side])
            for name in ("elbow", "hand"):
                x, y = j[name + side]
                assert y * 64 + x in arm and material(frame)[y, x], (i, side, x, y)
                assert x == poses[0]["joints"][name + side][0]
                assert abs(y - poses[i-1]["joints"][name + side][1]) <= 1
        # 6-column centre from chin to scarf. Count material, not just alpha.
        assert material(frame)[19:25, 31:37].all(), i
        near, far = [join_width(frame, tags, side) for side in "NF"]
        assert near >= 3 and far >= 2, (i, near, far)
        delta = gate["change_pct"](frames[i-1], frame)
        assert delta > 0, i
        stats["frames"].append(dict(index=i+1, near=near, far=far, neck=6,
            nearR3=join_width(before, prior["layers"], "N"), farR3=join_width(before, prior["layers"], "F"),
            changedVsR3=int((before != frame).any(axis=2).sum()), changePct=round(delta, 2)))
        stats["merges"] += len(layer["merges"])
        for x, y in s["lone_xy"]:
            part = next(name for name, group in tags.items() if y * 64 + x in group)
            singles.append(dict(frame=i+1, xy=[x,y], layer=part, why=notes[part],
                                color="#" + bytes(frame[y,x,:3]).hex()))
    stats["singles"] = len(singles)
    save(dest / "singles.json", singles)
    save(out / "metrics.json", stats)
    print(stats["preserved"], "preserved,", len(frames), "checked,", len(singles), "singles,", stats["merges"], "merges")
    return stats


def report(stats):
    form = dict(task="T11", revision="R4", choice={"Idle": None}, note="", frames=[],
                hashes=dict(previous=sha(old/"sheet.png"), revision=sha(dest/"sheet.png")))
    save(out / "owner.json", form)
    data = dict(form=form, ms=read(dest/"durations.json"), rows=stats["frames"],
                images=[ui["image"](d/"sheet.png") for d in (old, dest, first)],
                original=read(first/"durations.json"))
    page = """<!doctype html><html lang=vi><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>Forest Ranger · Idle R4</title><style>STYLE
#strip{display:grid;grid-template-columns:repeat(16,1fr);gap:3px;margin:12px 0}
#strip button{padding:3px 0;min-width:0;font:13px/1.5 Consolas,monospace}
#strip button canvas{width:100%}#strip .active{background:#29493d;box-shadow:inset 0 -3px var(--accent)}
#strip .marked{color:#ffca80;border-color:#ffca80}
#clock{font-variant-numeric:tabular-nums}#caption{min-height:23px}
.stage>div{padding:0 1px}.native{background:transparent;padding:0}
.native canvas{background:var(--stage);border-radius:6px}
@media(max-width:760px){#strip{grid-template-columns:repeat(8,1fr)}}
</style><body><main>
<nav><span>LumaSprite · T11 / Forest Ranger</span><a href="../idle-r3/index.html">Vòng trước ↗</a></nav>
<header><h1>Idle · Cổ và cánh tay</h1><small>R4 · 16 khung · 2,62 giây</small></header>
<p>Hai bản dùng cùng nhịp thở. Xem toàn thân ở 1× hoặc chọn vùng cần soi. Bấm vào một khung để dừng cả hai bản.</p>
<div class=tools>
<button class=main id=play>Tạm dừng</button>
<button id=prev aria-label="Khung trước">◀</button><button id=next aria-label="Khung kế">▶</button>
<span id=clock></span>
<select id=speed aria-label="Tốc độ"><option value=1>1× tốc độ</option><option value=.5>0,5×</option><option value=.25>0,25×</option></select>
<select id=focus aria-label="Vùng xem"><option>Toàn thân</option><option>Cổ và vai</option><option>Hai tay</option></select>
<select id=zoom aria-label="Phóng đại"><option>1</option><option selected>4</option><option>6</option><option>8</option><option>12</option><option>16</option></select>×
<select id=bg aria-label="Nền"><option value="#223141">Đêm</option><option value="#efe6ce" selected>Sáng</option><option value="#59704b">Cỏ</option></select>
<button id=swap>Đổi bên</button></div>
<div id=screens></div>
<div id=strip></div>
<div class=row><button id=mark>Ghi khung vào phiếu</button><span id=marked>Chưa đánh dấu</span></div>
<p id=caption></p>
<details><summary>Đối chiếu với A gốc · dưới cằm ở khung 4 và 5</summary>
<p>Ở hàng y19 của A, nét tối xen vào giữa các pixel màu ngay dưới cằm. A dùng 8 khung. Bấm vào một hình để so R4 ở thời điểm tương ứng trong chu kỳ.</p>
<div class=row id=original></div></details>
<details><summary>Thay đổi và kiểm tra kỹ thuật</summary>
<p>R4 giữ thời lượng của R3. Đầu nhấc 1 px. Cổ áo ôm dưới cằm. Hai khuỷu hạ gần sườn, bàn tay gần hơi đưa về trước. Giữ vị trí ngang của khuỷu và bàn tay, cho cổ tay lên xuống 1 px sau khuỷu. Dùng bóng ở mép găng thay khe nền giữa găng và hông.</p>
<p>Đo độ nối bằng số cột pixel màu cùng thuộc tay ở hai hàng kề nhau, bỏ viền, áo choàng và thân áo. Lấy mức thấp nhất từ y28–37 cho tay gần và y26–37 cho tay xa. Mỗi khung có dải màu liên tục từ cằm tới khăn ở x31–36, y19–24. Chân từ y42 trở xuống khớp A. G0 và N1–N4 đạt trên cả 16 khung.</p>
<p><a href="metrics.json">Số đo</a> · <a href="Idle/checks.json">Kết quả kiểm</a> · <a href="Idle/singles.json">Pixel đơn</a> · <a href="../animation-r2/Run/clip.gif">Run R2 đã duyệt</a></p>
</details>
<h2>Duyệt riêng Idle</h2>
<select id=choice aria-label="Quyết định"><option value="">Chưa quyết định</option><option value=revision>Duyệt R4</option><option value=revise>Cần sửa tiếp</option><option value=previous>Giữ R3</option></select>
<textarea id=note rows=2 placeholder="Ghi chú về cổ, cánh tay hoặc nhịp thở…" aria-label="Ghi chú"></textarea>
<button class=main id=save>Tải phiếu JSON</button>
</main><script>
const {form,ms,rows,images,original}=DATA
const $=id=>document.getElementById(id),el=tag=>document.createElement(tag)
const boxes=[[0,0,64,64],[21,12,23,19],[20,21,26,23]]
const starts=ms.map((_,i)=>ms.slice(0,i).reduce((s,t)=>s+t,0)),duration=starts.at(-1)+ms.at(-1)
let now=0,running=true,index=-1,last=0
const pics=images.map(url=>{const img=new Image();img.src=url;return img})
function paint(c,id,i,[x,y,w,h]=boxes[0],z=1){
 c.width=w;c.height=h;c.style.width=w*z+'px'
 c.getContext('2d').drawImage(pics[id],64*i+x,y,w,h,0,0,w,h)
}
function marked(){
 $('mark').textContent=form.frames.includes(index+1)?'Bỏ dấu khung này':'Ghi khung vào phiếu'
 $('marked').textContent=form.frames.length?'Khung đã ghi · '+form.frames.join(', '):'Chưa đánh dấu'
 Array.from($('strip').children).forEach((b,i)=>{
   b.classList.toggle('marked',form.frames.includes(i+1));b.classList.toggle('active',index===i)
 })
}
function show(force=false){
 const k=starts.findLastIndex(t=>t<=now)
 if(!force&&k===index)return
 index=k
 for(let id=0;id<2;id++){
  paint($('big'+id),id,k,boxes[$('focus').selectedIndex],Number($('zoom').value))
  paint($('native'+id),id,k)
 }
 $('clock').textContent=(k+1)+' / 16 · '+ms[k]+' ms'
 const r=rows[k]
 $('caption').textContent='Độ nối tối thiểu R3 → R4 ở khung '+(k+1)+' · Tay gần '+r.nearR3+' → '+r.near+' px · Tay xa '+r.farR3+' → '+r.far+' px'
 marked()
}
function toggle(value){running=value;last=performance.now();$('play').textContent=value?'Tạm dừng':'Phát'}
function seek(k){toggle(false);now=starts[(k+ms.length)%ms.length];show(true)}
function tick(t){
 if(running){now=(now+Math.max(0,t-last)*Number($('speed').value))%duration;show()}
 last=t;requestAnimationFrame(tick)
}
async function init(){
 await Promise.all(pics.map(img=>img.decode()))
 for(const [id,title] of ['R3 · Trước','R4 · Sửa cổ và tay'].entries()){
  const fig=el('figure'),path=id?'Idle':'../idle-r3/Idle'
  fig.innerHTML='<div class=label><b>'+title+'</b><small>64 × 64</small></div><div class=stage><div><canvas id=big'+id+'></canvas></div></div><div class=label><div class=native>1×<canvas id=native'+id+'></canvas></div><a href="'+path+'/clip.gif">GIF</a><a href="'+path+'/sheet.png">Sheet PNG</a></div>'
  $('screens').append(fig)
 }
 ms.forEach((_,k)=>{
  const b=el('button'),c=el('canvas');paint(c,1,k);c.style.width='100%'
  b.append(c,k+1);b.onclick=()=>seek(k);$('strip').append(b)
 })
 for(const k of [3,4]){
  const b=el('button'),c=el('canvas');paint(c,2,k,boxes[1],10)
  b.append(c,'A · '+(k+1));b.onclick=()=>{
    $('focus').selectedIndex=1;$('focus').onchange()
    const phase=original.slice(0,k).reduce((a,b)=>a+b,0)/original.reduce((a,b)=>a+b)
    seek(starts.findLastIndex(t=>t<=phase*duration))
  };$('original').append(b)
 }
 $('prev').onclick=()=>seek(index-1);$('next').onclick=()=>seek(index+1)
 $('play').onclick=()=>toggle(!running)
 $('mark').onclick=()=>{
  toggle(false);const k=index+1
  form.frames=form.frames.includes(k)?form.frames.filter(i=>i!==k):[...form.frames,k].sort((a,b)=>a-b)
  marked()
 }
 $('swap').onclick=()=>$('screens').append($('screens').firstElementChild)
 $('bg').onchange=()=>document.body.style.setProperty('--stage',$('bg').value)
 $('bg').onchange()
 $('focus').onchange=()=>{$('zoom').value=$('focus').selectedIndex?'12':'4';show(true)}
 $('zoom').onchange=()=>show(true)
 $('save').onclick=()=>{
  form.choice.Idle=$('choice').value||null;form.note=$('note').value
  const a=el('a');a.download='T11-Ranger-R4-owner.json'
  a.href=URL.createObjectURL(new Blob([JSON.stringify(form,null,2)],{type:'application/json'}))
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)
 }
 show(true);toggle(true);requestAnimationFrame(tick)
}
init().catch(e=>{$('caption').textContent=String(e);throw e})
</script></body></html>"""
    (out / "index.html").write_text(page.replace("STYLE", ui["css"]).replace("DATA", json.dumps(data)), encoding="utf8")


if __name__ == "__main__":
    report(validate())
