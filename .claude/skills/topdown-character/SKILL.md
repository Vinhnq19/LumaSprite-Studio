---
name: topdown-character
description: Tạo nhân vật pixel art nhìn từ trên xuống (top-down, 3/4), đi và đứng đủ 8 hướng, từ một mô tả. Dùng một concept 5 góc, pixel-harmony và bộ khớp scripts/topdown8.py. Dùng sprite-pipeline cho nhân vật nhìn ngang hoặc ảnh tĩnh một góc.
---

# topdown-character

Ví dụ: `/topdown-character subject="young courier, red scarf, blue tunic, leather backpack" name=courier`.

Vẽ 5 góc S, SE, E, NE, N. Ba góc NW, W, SW là bản lật gương, trễ nửa chu kỳ để cùng một chân dẫn ở mọi hướng. Đầu và thân chép nguyên pixel từ concept đã làm sạch. Tay chân do mã vẽ từ một bộ khớp chung, chiếu theo góc quay, nên nhịp bước khớp nhau giữa các hướng.

Theo luật chung của `sprite-pipeline` (công cụ tạo ảnh được phép, không API trả phí, không phóng to, không nearest). Dữ liệu chạy ở `.cache/sprites/<tên>/`, bản giao ở `out/review/<tên>/`. Chỉ Owner chấm mỹ thuật. Không commit hay nhập vào Studio trước khi được duyệt.

```powershell
$run='.cache/sprites/courier'
$forge='D:/LumaSprite-Tools/Agent-Sprite-Forge'
$py="$forge/.venv/Scripts/python.exe"
$td='scripts/topdown8.py'
```

## 1. Concept: một ảnh, 5 góc

Gọi Codex ImageGen như mục "Gọi tạo ảnh" của `sprite-pipeline`, đúng một ảnh khổ ngang, không ảnh tham chiếu. Tạo 5 góc trong **một** ảnh để giữ cùng thiết kế và cùng cỡ.

```text
pixel art sprite sheet, each pixel a clear square block, 1px dark outline, flat #FF00FF background, big flat shapes, max 3 tones per material.
One game character drawn five times in a single horizontal row, same size, same feet line, wide empty space between the figures. Each figure is about 100 pixels tall.
Character: {subject}. No weapon. Left-right symmetric outfit.
Camera: high three-quarter top-down view as in classic top-down action RPGs, camera tilted down about 40 degrees, the top of the head clearly visible, legs foreshortened. About 3 heads tall, large readable head, clear eyes.
The five figures show the same neutral standing pose turned in 45 degree steps, from left to right:
1 facing the viewer (south), 2 turned to the lower right (south-east), 3 facing right in profile (east), 4 turned to the upper right, seen from behind (north-east), 5 seen from behind (north).
No ground shadow, gradients, anti-aliasing, texture noise, text, labels or grid lines.
```

Kiểm: đúng 5 người, đúng thứ tự, góc 2–4 đều quay sang **phải**, đồ mặc đối xứng. Sai thì tạo lại. Đồ lệch một bên (kiếm, túi đeo chéo) sẽ đổi bên khi lật gương. Nhân vật như vậy cần 8 góc riêng, bộ dựng chưa hỗ trợ, phải báo Owner.

## 2. Làm sạch, giữ tỉ lệ 1:1

```powershell
& $py "$forge/skills/generate2dsprite/scripts/pixel_look.py" master --image "$run/concept.png" --proportions blocks --colors 32 --output-dir "$run/master"
& $py -I $td views "$run/master/master.png" --out "$run/views"
node scripts/pixel-harmony.ts analyze "$run/views" --out "$run/views/materials.json"
# Nhóm lại vật liệu như bước 3 của sprite-pipeline. Nhóm tự động hay gộp tóc, da và da thuộc làm một.
node scripts/pixel-harmony.ts render-clip "$run/views" --materials "$run/views/materials.json" --sizes <số do views in ra> --margin 4 --out "$run/render"
& $py -I $td stills "$run/render/<số đó>" --like "$run/views" --out "$run/still"
```

Đưa **cả hàng** vào Forge một lần để 5 góc chung một lưới. `views` in ra cỡ render giữ 1:1. `stills` dừng nếu hình bị co giãn. Cỡ nhân vật là số hàng ImageGen thực vẽ (người mẫu yêu cầu 100, ra 57). Muốn cỡ khác thì tạo lại concept.

## 3. Thân không tay chân

Viết hồ sơ khớp (mục 4) trước, thêm `cut` vào từng góc rồi chạy:

```powershell
& $py -I $td cut "$run/<tên>.json" --out "$run"   # ghi body/<góc>.png và bodies.png để xem
```

```json
"cut": {"seeds": [[20, 39], [20, 47], [33, 56]], "hem": 52, "fill": [[33, 20, 38], [53, 20, 38]], "side": "right", "erase": [[15, 30, 20, 33]]}
```

- `seeds`: một điểm trong mỗi mảng màu của tay áo, bàn tay và giày. Lệnh lan trong cùng một màu, nên mảng khác màu cần điểm riêng.
- `hem`: hàng cuối của thân. Mọi thứ bên dưới bị xóa, viền tự khép.
- `fill`: chỗ tay đè lên thân được vá bằng màu bên cạnh, nhìn về phía `side`. Mỗi dòng là `[hàng, cột trái, cột phải]`. Góc S và N thường không cần.
- `erase`: xóa mẩu thừa. Còn sót thì sửa lưới bằng `to-grid` và `from-grid`.

## 4. Hồ sơ khớp

`$run/<tên>.json`, đường dẫn tính từ thư mục chứa file. Tọa độ theo still, `offset` dời lên canvas đích. Số dưới đây là của người mẫu cao 57 px, dùng làm điểm bắt đầu.

```json
{
 "canvas": [64, 72], "offset": [0, 4], "pivot": [32, 63], "depth": 1,
 "colours": {"line": "#..", "sleeve": "#..", "sleeve_dark": "#..", "skin": "#..", "skin_dark": "#..", "cloth": "#..", "cloth_dark": "#.."},
 "far": {"#màu": "#màu tối hơn một bậc, cho tay chân phía xa"},
 "arm": {"length": 10, "radius": 2.3, "cuff": 0.8},
 "leg": {"spread": 5, "hip": 11, "radius": 2.6, "toe": 1},
 "clips": {
  "idle": {"ms": [260, 180, 260, 180], "bob": [0, 0, 1, 1], "arm_bob": [0, 0, 0, 1]},
  "walk": {"ms": [60, 60, 60, 60, 60, 60, 60, 60], "stride": 6, "lift": 3, "arm": 4, "bob": [1, 0, 0, 0, 1, 0, 0, 0]}
 },
 "views": {
  "S":  {"still": "still/00.png", "body": "body/S.png",  "boot": [23, 53, 30, 59], "mid": [31.5, 59], "arms": [{"side": "right", "shoulder": [21, 34], "layer": "over"}, {"side": "left", "shoulder": [42, 34], "layer": "over"}]},
  "SE": {"still": "still/01.png", "body": "body/SE.png", "boot": [24, 53, 32, 59], "mid": [31.5, 59], "walk_spread": 0.5, "arms": [{"side": "left", "shoulder": [39, 33], "layer": "under", "far": true}, {"side": "right", "shoulder": [25, 35], "layer": "over"}]},
  "E":  {"still": "still/02.png", "body": "body/E.png",  "boot": [27, 53, 37, 59], "mid": [31.5, 59], "arms": [{"side": "left", "shoulder": [31, 35], "layer": "under", "far": true}, {"side": "right", "shoulder": [30, 35], "layer": "over"}]},
  "NE": {"still": "still/03.png", "body": "body/NE.png", "boot": [30, 53, 39, 59], "mid": [31.5, 59], "walk_spread": 0.5, "arms": [{"side": "left", "shoulder": [25, 35], "layer": "under", "far": true}, {"side": "right", "shoulder": [37, 35], "layer": "over"}]},
  "N":  {"still": "still/04.png", "body": "body/N.png",  "boot": [23, 53, 30, 59], "mid": [31.5, 59], "arms": [{"side": "left", "shoulder": [21, 34], "layer": "under"}, {"side": "right", "shoulder": [42, 34], "layer": "under"}]}
 }
}
```

- `boot`: khung `x0, y0, x1, y1` của một chiếc giày trên still, gồm cả viền, là chiếc bên trái ở S và N, chiếc gần ở các góc khác.
- `depth`: bước dọc dài bằng bao nhiêu phần bước ngang. Owner chọn ngày 22/12/2026: `1` (đi dọc nhanh bằng đi ngang) và tốc độ 50 px mỗi giây (bước 6, 60 ms mỗi khung).
- `walk_spread` ở SE và NE phải hẹp. Để rộng như lúc đứng thì chân gần che hết chân xa ở lúc bước dài nhất.
- Đầu nhảy qua lại khi quay hướng: `views` căn theo bàn chân, nên người to ngang bị lệch. Dời still để tâm đầu của 5 góc thẳng hàng trước khi viết hồ sơ.
- Chân ngắn thì bước ngắn. Thợ mỏ dùng `stride` 4, 50 ms: đi 40, chạy 80 px mỗi giây. Bước dài làm chân sau khuất sau bụng.
- `out` ở từng tay đẩy bàn tay ra ngoài, cho người vai rộng.
- Pivot X phải là số nguyên. Thiếu chỗ thì mở canvas, không thu nhỏ người.

### Cách vẽ `soft` (Owner duyệt 22/12/2026, T34)

Dùng cho nhân vật mới: thêm `"style": "soft"` vào hồ sơ. Không ghi thì vẽ kiểu cũ (`plain`), để hồ sơ trước T34 dựng ra giống từng pixel. Làm hồ sơ mới thay vì sửa hồ sơ đã duyệt. Mẫu: `topdown-test/courier-v6.json`, `miner/miner-v4.json` trong `.cache/sprites`.

- Tay chân thuôn, có khuỷu và đầu gối, sáng từ trên-trái ở cả 8 hướng (hướng tây cũng vậy, dù là bản lật). Chỗ nối vai không kẻ viền.
- Mực chỉ ở viền ngoài, quanh mắt, mặt và vũ khí. Chỗ khác bên trong đổi sang tông tối của vật liệu. Lệnh tự chọn tông tối trong bảng màu. Muốn chỉ định thì thêm `"seam": {"#màu": "#tông tối"}`.
- `face`: các màu của mắt và má ngoài `skin`, `skin_dark`, để giữ nét mặt. Cần có `neck`.
- `colours` có thể thêm `sleeve_light`, `skin_light`, `cloth_light`. Ưu tiên màu đã có trong bảng.
- Bước kiểm có thêm mực bên trong trung bình mỗi clip ≤ 6%, không tính vũ khí. Trượt thì xem `seam` và `face` trước, đừng nới ngưỡng.
- Luôn bật `near_arm` cho vũ khí. Thiếu nó, courier v3 mất tay cầm kiếm ở khung 3–6 khi đánh ngang.

**Hình khối (Owner duyệt 22/12/2026, T38).** Chỉ có ở `soft`.

- `form`: tô mũ, tóc, râu, áo thành khối tròn sáng từ trên-trái. Mỗi mục có `colours` (màu thay thế), `base`, `light`, `dark`, `light_share`, `dark_share` và khung theo góc: `"helmet": {"colours": ["#918f89"], "base": "#85848a", "light": "#b0afad", "dark": "#5d5b62", "light_share": 0.18, "dark_share": 0.24, "views": {"S": [20, 13, 46, 26]}}`. Khung là hộp bao của vật thể, không phải của mảng màu.
- `recolour`: đổi màu ở mọi góc, dùng để gộp màu cặn. `patch`: sửa từng pixel `[x, y, màu]` theo góc.
- `shine`: ngưỡng điểm sáng trên tay chân, thấp hơn thì sáng nhiều hơn (mặc định 0.55).
- `roll`: bàn chân đặt xuống bằng gót, rời đất bằng mũi khi nhìn ngang và chéo.

### Chạy và chém (thêm vào `clips`)

Đọc `docs/lessons/topdown.md` từ gốc repo trước khi vẽ vũ khí hoặc đòn đánh: thứ tự làm, kiếm nối dài cẳng tay, mũi kiếm dùng chung, nhịp chém và vệt lửa đã duyệt.

```json
"run": {"ms": [50, 50, 50, 50, 50, 50, 50, 50], "stride": 5, "duty": 0.25, "air": 5, "lift": 6, "arm": 5, "elbow": 70, "lean": 2, "bob": [0, 1, -1, -2, 0, 1, -1, -2]},
"attack": {"loop": false, "ms": [50, 40, 40, 70, 80, 80], "sweep": [120, 70, -10, -70, -80, -60], "trail": [0, 1, 1, 1, 0, 0],
  "step": [0, 2, 4, 4, 3, 0], "lean": [-1, 1, 2, 2, 1, 0], "off_arm": [2, 0, -3, -4, -3, -1], "bob": [0, 0, 1, 1, 1, 0]}
```

- Cả hai cần canvas lớn hơn: mẫu dùng `"canvas": [96, 96], "offset": [16, 9], "pivot": [48, 68]` cho mọi clip, và `"neck": 30` (hàng nối đầu với thân trên still, dùng cho `lean`).
- `duty` là phần chu kỳ bàn chân chạm đất, dưới 0.5 thì có pha bay. Muốn chạy nhanh thì giảm `duty`, đừng tăng `stride`: bước quá dài làm chân kéo giãn khi chạy lên xuống. `air` vung chân thêm trên không, chỉ thấy khi nhìn ngang.
- Chém cần `"sword": {"blade": 17, "arm": 8, "tilt": 0.75}` và màu `steel`, `steel_dark`, `guard`, `trail`, `trail_dark`. `sweep` là góc kiếm mỗi khung: 0 thẳng phía trước, 90 bên phải nhân vật.
- Thêm `"hit": 2` vào `attack`: khung kiếm chạm (đếm từ 0). Studio lưu thành sự kiện `hit`.
- Cuốc chim: `"sword": {"kind": "pick", "blade": 17, "head": 9, "arm": 11, "tilt": 0.75, "near_arm": true}` và màu `wood` thay `guard`. `near_arm` giữ tay gần luôn thấy khi vũ khí ra sau người, nên bật cho nhân vật mới.
- Góc nào kiếm khuất sau người thì đặt `sweep` riêng trong `views`, và `raise` để nâng tay. Mẫu: E `[120, 70, -5, -35, -40, -25]`, NE `[120, 75, 0, -15, -20, -10]` với `raise` 5, N `raise` 12.

## 5. Dựng, kiểm, giao

Trước khi giao, đối chiếu `docs/ART_STANDARD.md` và chạy `node scripts/art-check.ts "out/review/<tên>"`.

```powershell
& $py -I $td build "$run/<tên>.json" --out "out/review/<tên>"
```

Ra `idle.png`, `walk.png` (mỗi hàng một hướng: S, SE, E, NE, N, NW, W, SW), GIF, `index.html` để điều khiển bằng WASD, và `topdown8.json` (pivot, thời lượng, tốc độ mặt đất).

Lệnh thoát lỗi khi có màu lạ, mảnh rời, hở viền, pixel lẻ trên 8%, hai khung liền nhau giống hệt, còn dưới 2 px lề, hoặc bàn chân đang chạm đất trượt quá 1 px. **Số đo đạt chưa đủ:** mở `walk-view.png`, xem từng khung của SE và NE (hai chân phải thấy được khi bước dài nhất), tay có rời vai không, chỗ tay vừa rời có lộ mảng sai không.

Trong game, dời nhân vật đúng `groundPxPerSecond` thì chân không trượt. Muốn nhanh hơn thì tăng tốc độ phát clip cùng tỉ lệ. Với `depth` 1, tốc độ đi dọc và đi ngang bằng nhau.

Báo cáo cho Owner: đường dẫn `index.html`, bảng số đo, phần sửa tay, điểm chưa làm. Owner chấm.

## 6. Vào Studio và Unity (sau khi Owner duyệt hình)

```powershell
node scripts/topdown8-studio.ts "out/review/<tên>" --name "<Tên>" --id <mã xuất> --zip "out/review/<tên>/<tên>-unity.zip" --source "<nguồn hình>"
```

Tạo **dự án Studio mới** trong `projects/`: một asset, mỗi hướng một tag (`idle-S` … `walk-SW`), có collection và mã xuất. Không ghi đè dự án trùng tên. Đổi hình của nhân vật đã có thì dùng `--into <mã dự án>` thay cho `--name`: giữ nguyên asset và mã xuất, bản cũ còn trong lịch sử. Asset để "chưa duyệt" và giấy phép "Chưa rõ", nên gói là bản nháp (`-draft`). Owner duyệt trong Sản xuất rồi mới xuất bản chính.

Trong Unity: chép `integrations/unity/Runtime` và `Editor` vào `Assets/`, dùng **LumaSprite → Import Studio Package...**. Trình nhập tạo sẵn `TopdownPrefabs/<mã xuất>.prefab` với `LumaTopdownActor`. Kéo vào cảnh là đi được bằng WASD hoặc phím mũi tên (Input Manager cũ). Muốn điều khiển bằng mã thì tắt `readKeyboard` và gán `Move`. `rate` tăng tốc độ đi cùng nhịp chân. `depth` phải bằng `depth` trong hồ sơ khớp (mặc định 1) thì chân mới không trượt. Đừng sửa thẳng prefab, vì lần nhập sau ghi đè; hãy tạo Prefab Variant.

**Chạy và đánh.** Có đủ 8 hướng `run` và `attack` thì prefab dùng được luôn: giữ Shift để chạy, J để đánh, hoặc gán `Run` và gọi `Attack()`. Khi đánh nhân vật đứng lại. Sự kiện `Hit` báo đúng khung kiếm chạm, `Ahead(16)` cho điểm trước mặt để tìm mục tiêu (mẫu: `integrations/unity/topdown/Runtime/TopdownYard.cs`, chém vỡ thùng). Tốc độ chạy đi theo hành động `move` trong Studio.

**Va chạm.** Bàn chân là một hình viên nhộng 16×6 px quanh pivot. Nhân vật dừng trước ô chặn của bản đồ, hộp va chạm của đạo cụ và nhân vật `LumaTopdownActor` khác, đi chéo thì trượt dọc theo cạnh. Bỏ qua trigger và sàn một chiều của game nhìn ngang. `obstacles` chọn lớp vật lý được chặn, `Blocked` cho biết bước vừa rồi có vướng, `Teleport` đặt nhân vật tới chỗ mới. Lớp bản đồ phải bật va chạm và ô phải là "solid" trong Studio.

**Trước hay sau.** Ai có chân thấp hơn trên màn hình thì vẽ đè lên. Khi gói có nhân vật top-down, trình nhập tự gắn `LumaTopdownSort` cho đạo cụ có hộp va chạm. Đạo cụ không có hộp va chạm (thảm, vết bẩn) luôn nằm dưới chân. Phần cao của tường và mái đặt ở lớp bản đồ "overhead". Tự thêm vật vào cảnh thì gắn `LumaTopdownSort` và đặt sorting order 10. Camera giữ cách sắp mặc định.

Kiểm:

```powershell
node scripts/topdown8-yard.ts "out/review/<tên>" --id <mã xuất>   # sân thử có tường, ao, rương, thùng, cây
pwsh -File integrations/unity/run-topdown.ps1 -Zip .cache/t25/yard.zip   # mỗi lần một Unity Editor
pwsh -File integrations/unity/run-topdown.ps1 -Zip .cache/t25/yard.zip -Play   # dựng sân thử thành .exe để tự bấm phím
```

## Chưa có

Đồ mặc lệch bên. Ở NW, W, SW kiếm nằm ở tay trái vì là bản lật gương. Lệnh cũ `sculta_bake` và rig 2D chỉ có 4 hướng với hiệp sĩ dựng sẵn; `animate.ts` không có preset đi bộ và cần 4 key cho mỗi hướng.
