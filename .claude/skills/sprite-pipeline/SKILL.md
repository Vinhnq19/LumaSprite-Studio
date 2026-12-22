---
name: sprite-pipeline
description: Tạo sprite nhân vật pixel art từ một mô tả, nhiều kích thước trong một lần gọi. Dùng ImageGen, Agent Sprite Forge, pixel-harmony và sửa cục bộ trên grid. Xuất sheet và báo cáo chờ chủ dự án duyệt.
---

# sprite-pipeline

Gọi một lần, ví dụ `$sprite-pipeline subject="young male ranger, green hood, leather armor, brown boots, short bow" name=forest-ranger sizes=32,64,128`. Trong Claude Code dùng `/sprite-pipeline` với cùng đầu vào.

Nhân vật nhìn từ trên xuống cần di chuyển nhiều hướng: dùng skill `topdown-character`. Với ảnh tĩnh, chạy liền mạch tới sheet giao, không hỏi giữa chừng. Với clip, dừng ở các bước chờ Owner duyệt trong mục 8. Mặc định `view=side` (cũng có `top-down`), `sizes=32,64`, tên slug ASCII từ nhân vật, subject từ mô tả hoặc "young fantasy traveler". Ghi các mặc định. Chỉ dừng khi cùng một bước lỗi hai lần liên tiếp. Sau lỗi đầu, đọc lỗi, sửa nguyên nhân và thử lại vào thư mục mới. Nếu lỗi lần hai, ghi bước, lỗi, đường dẫn và kết quả dở vào report. Dấu hiệu hình ảnh cần sửa dẫn tới bước sửa bên dưới. Không lặp vô hạn.

## Chuẩn bị

PowerShell từ gốc repo. Thay ví dụ bằng dữ liệu đầu vào (với một size vẫn dùng chuỗi), xác thực tên chỉ gồm a-z, số và dấu gạch nối. Dùng hậu tố mới nếu đã có thư mục. Giữ dữ liệu chạy trong `.cache/sprites/` và sheet giao trong `out/review/`, cả hai đều được Git bỏ qua.

```powershell
$subject='young male ranger, green hood, leather armor, brown boots, short bow'
$view='side'
$sizes='32,64,128'
$run='.cache/sprites/forest-ranger'
$forge='D:/LumaSprite-Tools/Agent-Sprite-Forge'
$py="$forge/.venv/Scripts/python.exe"
$look="$forge/skills/generate2dsprite/scripts/pixel_look.py"
$cli='scripts/pixel-harmony.ts'
$targets=$sizes.Split(',') | ForEach-Object { [int]$_ }
$groups=[ordered]@{
  standard=($targets | Where-Object { $_ -gt 40 }) -join ','
  chibi=($targets | Where-Object { $_ -le 40 }) -join ','
}
New-Item -ItemType Directory -Path "$run/out","$run/fix","$run/standard","$run/chibi"
& $py $look master --help
```

Dùng Node >=22.18. Forge cần Pillow và NumPy. Kiểm tra mã thoát và file đầu ra từng lệnh. Chạy các bước 1–3 riêng cho từng nhóm có size, standard trước rồi chibi. Với mỗi nhóm đặt các biến sau.

```powershell
$group='standard' # hoặc 'chibi'
$batch=$groups[$group]
$d="$run/$group"
$m="$d/master"
$largest=($batch.Split(',') | ForEach-Object { [int]$_ } | Measure-Object -Maximum).Maximum
$height=$largest-2*[Math]::Max(1.0,[Math]::Round($largest*0.03))
```

## Gọi tạo ảnh

- Trong Codex dùng skill `$imagegen` ở `D:/CodexData/codex-home/skills/.system/imagegen/SKILL.md` với công cụ tích hợp `image_gen`. Concept đầu không đính kèm ảnh. Nếu đã có concept standard, truyền riêng đường dẫn tuyệt đối của ảnh đó cho chibi sau khi xem bằng `view_image`. Chỉ tham khảo nhận diện và màu sắc. Khi redraw, đọc từng PNG bằng `view_image`, rồi truyền **cả hai** đường dẫn tuyệt đối theo thứ tự trong `referenced_image_paths`, không dùng đồng thời `num_last_images_to_include`. Nền đặc ở cả hai lần. Sao chép PNG công cụ vừa trả về từ thư mục generated_images vào đích, kiểm tra được ảnh. Không đoán file mới nhất.
- Từ Claude Code đọc skill người dùng `~/.claude/skills/trio-orchestrator/SKILL.md`, nhánh Codex trong `references/codex.md`. Repo không có skill tạo ảnh riêng. Dùng `ToolSearch` với `select:mcp__codex__submit_task,mcp__codex__get_task`. Gọi `mcp__codex__submit_task(workspace="D:/LumaSprite-Studio", sandbox="workspace-write", wait_seconds=25, prompt=...)`. Gửi đúng một việc tạo ảnh mỗi lần. Nếu running, gọi `mcp__codex__get_task(task_id=..., wait_seconds=30)` đến trạng thái cuối. Kiểm tra file đích. MCP nhận đường dẫn trong prompt, không có tham số images.
- Mẫu prompt cho Codex từ Claude (điền đường dẫn tuyệt đối, không tham chiếu thì bỏ hai dòng về ảnh, chibi có tham chiếu thì chỉ gửi một ảnh standard, hai ảnh chỉ dùng cho redraw dự phòng):

```text
Dùng $imagegen, chỉ image_gen tích hợp. Đọc nguyên văn <prompt.txt> làm prompt.
Xem lần lượt <ruler/reference.png> rồi <ruler/design.png> bằng view_image và truyền
referenced_image_paths=["<ruler/reference.png>","<ruler/design.png>"] đúng thứ tự.
Sao chép PNG kết quả tới <đích>, xác nhận kích thước và đường dẫn. Không sửa gì khác,
không gọi pipeline con, không dùng API, không commit.
```

- Nếu đã chọn Antigravity trong Claude Code, dùng nhánh `references/antigravity.md` của cùng skill. Chạy từ repo với CLI chính thức và phiên đăng nhập có sẵn. Đặt `$task` theo mẫu trên, thay chỉ dẫn Codex bằng yêu cầu dùng tạo ảnh tích hợp của Antigravity, đọc hai file theo thứ tự, truyền cả hai làm ảnh tham chiếu khi redraw. Kiểm tra status, response và PNG thật. Nếu môi trường không nhận được cả hai ảnh, thử lại bằng nhánh Codex. Không tự bật chế độ điều phối phát triển.

```powershell
& "$HOME/.gemini/bin/agy.exe" --print $task --mode accept-edits --output-format json --print-timeout 600s
```

Không dùng AI local, API trả phí, CLI image_gen.py hoặc lệnh route_media.py gợi ý trong JSON của Forge.

## Chuẩn tỉ lệ nhân vật (Owner chọn 19/12/2026)

Giữ **tỉ lệ** của ông lái đò T16E, thu về chiều cao chuẩn **56 px**. Đây là mức thấp nhất mà mặt theo tỉ lệ đó vẫn làm tròn được 8 px, cao hơn Ranger (khoảng 53 px) một chút nên còn chỗ cho animation. Mặc định cho người lớn nhìn ngang ở cỡ game 64, trừ khi Owner yêu cầu khác. Không áp cho nhánh chibi ≤40 px. Không tự đổi cỡ nhân vật đã duyệt.

| Mục | Ông lái đò (mẫu) | Chuẩn |
|---|---|---|
| Cao từ đỉnh mũ tới đế, không tính gậy hay vũ khí | 60 px | 56 px |
| Đầu từ đỉnh mũ tới hết râu hoặc cằm | 21 px | khoảng 20 px, 1/3 chiều cao |
| Mặt từ lông mày tới miệng | 8 px | 8 px, tối thiểu 8 |
| Mặt từ tai tới mũi | 10 px | 9 px, tối thiểu 9 |
| Mắt | rộng 3 px | rộng 3 px, có mí hoặc lông mày và một điểm sáng |

1. **Prompt concept**: thêm `Adult about 5 heads tall excluding headwear, large readable head; head with headwear is one third of the total height; big clear face and eye. Not realistic 7-8 head proportions.`
2. **Trước khi render**: đo đầu và mặt trên master rồi nhân với 56 / (chiều cao người trên master). Mặt dưới 7,5 px thì tạo lại concept, không phóng riêng cái đầu.
3. **Render**: `--sizes 64 --margin 4` cho người cao 56 px. Nếu có đồ cầm nhô quá đầu, render người và đồ cầm riêng hoặc giảm lề, rồi đo lại người.
4. **Sau khi render**: vẽ lại mắt, tai, miệng trên grid, đo lại bảng trên và ghi vào report.
5. **Trang duyệt**: đặt nhân vật mới cạnh ông lái đò và Ranger ở 1×, chung mép sàn, chỉ trên máy. Chỉ báo số, Owner chấm.

**Chừa chỗ cho animation.** Thiếu chỗ thì mở canvas, không thu nhỏ người và không cắt mũ, tay hay vũ khí.

- Liệt kê mọi clip dự kiến trước khi chốt canvas. Mọi clip của một asset dùng chung canvas và pivot.
- Chỉ đứng, đi, nói: 64×64, pivot (32, 58). Đế như Ranger, phía trên còn 3 hàng cho nhịp nhún.
- Có chạy, chém, ngã, lướt: 96×64, pivot (48, 58). Clip ngã của Ranger rộng 58 px, theo tỉ lệ thành khoảng 61 px ở người 56 px nên bề ngang 64 quá sát.
- Vũ khí giơ quá đầu hoặc đồ cầm cao hơn đầu: thêm hàng phía trên, ví dụ 96×80, pivot (48, 74).
- Đặt sprite lên canvas lớn bằng dịch pixel nguyên theo pivot. Tăng `--sizes` sẽ phóng to cả người.
- Sau khi dựng clip, đo khung bao của mọi khung, cả vũ khí, phụ kiện và bản quay trái (`x' = 2·pivotX − x`). Cần còn ít nhất 2 px trống ở trên, trái và phải. Nếu thiếu, mở canvas, dời pivot, điểm và hộp cùng lượng rồi dựng lại.
- Độ cao nhảy do game dời nhân vật, không vẽ vào ô.

## 1. Concept pixel art trực tiếp

Lưu prompt đã điền vào `$d/prompt.txt`, tạo `$d/concept.png`. Dùng nguyên câu đầu làm mặc định cho cả hai nhánh.

```text
pixel art sprite, each pixel a clear square block, about 100 pixels tall, 1px dark outline, flat #FF00FF background, big flat shapes, max 3 tones per material
One full-body game character: {subject}. {view} view, standing neutral pose, whole silhouette visible
with empty space around it. Clear eyes. No ground shadow, gradients, anti-aliasing, texture noise, text or grid lines.
```

- **Standard (>40 px)**. Nếu vùng vẽ lớn gần hoặc vượt 100 px, tăng số hàng yêu cầu ngay trong prompt lên khoảng 1,3 lần `$height` (ví dụ 156 hàng cho 128 px). Vẫn kiểm tra kích thước thật.
- **Chibi (≤40 px)**. Bắt buộc tạo concept mới, kể cả khi chỉ yêu cầu 32 px. Thêm `Redesign as a chibi, about 2.5 heads tall excluding headwear, oversized head, thick short limbs, chunky hands and feet, bold silhouette, one or two tones per material, omit small trim. Keep identity, pose and colours only.` Không dùng master standard để render size nhỏ.

## 2. Master riêng từ từng concept

```powershell
& $py $look master --image "$d/concept.png" --proportions blocks --colors 32 --output-dir $m
```

Khối pixel ImageGen không đều. Dùng Forge như trên hoặc lấy màu đa số theo diện tích vùng, tuyệt đối không lấy mẫu điểm theo lưới cố định. Không thu bằng nearest, không phóng to sprite. Chỉ phóng đại để xem. Kiểm tra master.png, master-review.png và master-grounds.png, dáng, mắt và cạnh dài thực ≥ `$height` (30/60/120 cho 32/64/128). Nếu thiếu, tạo lại concept cùng nhánh với nhiều hàng pixel hơn và dùng thư mục mới. Không coi size bị bỏ qua là thành công.

## 3. Chất liệu và xuất ảnh

```powershell
node $cli analyze "$m/master.png" --out "$m/materials.json"
```

Xem master và nhóm lại từng màu đúng một lần, tối đến sáng theo chất liệu. Gộp các nhóm bị tách, tách các chất liệu bị trộn. Khai báo `metal` là danh sách tên nhóm kim loại, ví dụ `"metal":["steel","gold"]`. Tách vải trắng khỏi kim loại. Ở size nhỏ dành gần trắng cho điểm lóe, dùng tông sáng kế tiếp cho mảng giáp. Đặt tên dễ hiểu, cập nhật `line`, danh sách `skin`, `protect` cho mắt/điểm nhấn và `max_tones` bằng 2 cho vải phẳng. Không bảo vệ cả mảng lớn. Nếu mắt dùng chung màu viền, chỉ bảo vệ màu phản sáng riêng nếu có, kiểm tra và sửa mắt trên grid. Khi nhóm tự động gộp cả da thuộc, vải và quần, đối chiếu vị trí trên master để tách. Có thể ghim `ramps` theo số tông để giữ nhận diện giữa các master. Lưu JSON trước khi chạy tiếp.

```powershell
node $cli render "$m/master.png" --materials "$m/materials.json" --sizes $batch --out "$run/out"
```

Kiểm tra đủ từng master-N.png và mã thoát. `skip` do thiếu độ phân giải cần quay lại bước master. Lưu bản trước sửa vào thư mục riêng. Nếu nhóm màu sai, sửa JSON và render lại trước khi sửa grid. Không ghi đè ảnh sửa tay bằng render.

## 4. Kiểm tra và sửa trên lưới

Giới hạn mỗi vật liệu ở ba bậc và một điểm sáng có chủ ý, giữ giới hạn chặt hơn cho chibi. Dùng bậc tối cùng vật liệu cho đường nối. Chỉ dùng mực bên trong để tách các khối che nhau. Với cụm cùng màu 1–3 px theo bốn hướng, ưu tiên nối với mảng cùng chất liệu lớn nhất kề bên. Giữ mắt và điểm lóe có chức năng, ghi tọa độ và lý do, không ép tỷ lệ pixel lẻ về 0.

Với bảng màu T10, kiểm thêm bằng `& $py -I -B .agents/skills/sprite-animation/scripts/gate.py noise <PNG> --cell-w <rộng> --cell-h <cao>` từ gốc repo. Với Claude có thể dùng đường dẫn tương ứng dưới `.claude/`. N1 đo cụm bốn hướng, khác phép đo điểm lẻ của review. Xem `docs/lessons/animation.md` và dùng skill `sprite-animation` cho clip dựng từ Blender.

Mỗi lần render chỉ tạo sheet của nhóm vừa chạy. Sau khi đủ PNG của các nhóm, chạy `node $cli review master --sizes $sizes --out "$run/out"` để xem chung trước khi sửa.

**Mỗi size ≤40 px bắt buộc sửa tay trên grid**, kể cả khi tỷ lệ pixel lẻ đã đạt. Lưu grid trước và sau, so sánh thay đổi thật ở mắt, viền, tay chân hoặc cụm màu. Với size lớn sửa các vùng bị lỗi.

Xem master-sheet.png ở mức phóng đại và 1× trên nền sáng, tối, cỏ. Từng size phải có pixel lẻ ≤ 8%, viền ngoài 1 px liền, không chập đôi, mắt và mặt rõ, giáp/vải không lấm tấm, dáng đọc được trên ba nền. Với ≤ 40 px chỉ 1–2 tông mỗi chất liệu, khoảng ≤ 14 màu, bỏ viền trang trí và nét trong thừa.

```powershell
$n=32 # lặp cho mọi size nhỏ và từng size lớn cần sửa
node $cli to-grid "$run/out/master-$n.png" --out "$run/fix/master-$n-raw.txt"
Copy-Item "$run/fix/master-$n-raw.txt" "$run/fix/master-$n.txt"
# Sửa vùng lỗi bằng ký tự có sẵn trong legend, dấu chấm là trong suốt.
node $cli from-grid "$run/fix/master-$n.txt" --out "$run/out/master-$n.png"
```

Giữ nguyên kích thước, chỉ sửa cục bộ trên nền đã pixel hóa. Nếu 32 px vẫn rối sau sửa, dùng **concept chibi** để tạo master riêng bằng thước 30 hàng. Tách nền trước khi gửi cho Forge.

```powershell
$d="$run/chibi"
$r="$run/ruler32"
$m="$run/master32"
& $py -c "from PIL import Image; import sys,numpy as np; a=np.array(Image.open(sys.argv[1]).convert('RGBA')); a[:,:,3]=np.where(np.max(abs(a[:,:,:3].astype(int)-[255,0,255]),axis=2)<=60,0,255); im=Image.fromarray(a); assert im.getbbox(); im.crop(im.getbbox()).save(sys.argv[2])" "$d/concept.png" "$d/cutout.png"
& $py $look ask-redraw --design "$d/cutout.png" --subject $subject --height 30 --ruler pixel --output-dir $r
Get-Content -Raw "$r/request.json","$r/prompt.txt"
# Kiểm tra heightMade, lowered. Gửi prompt kèm reference.png rồi design.png như hướng dẫn trên, lưu generated.png.
& $py $look redraw --image "$r/generated.png" --request $r --output-dir $m
```

Kiểm tra kích thước, lặp bước 3 với `$batch='32'` và thư mục xuất riêng. Sửa grid của bản này, so sánh và giữ bản sạch hơn trong `$run/out/master-32.png`.

Sau mỗi lần sửa hoặc thay bản 32, dựng lại sheet từ **PNG cuối**. Tham số `master` ở đây là tiền tố tên file. Dùng lại đúng danh sách kích thước, kể cả khi trộn hai master.

```powershell
node $cli review master --sizes $sizes --out "$run/out"
```

`review` kiểm tra file và kích thước, tính lại số màu và % pixel lẻ (pixel đục không trùng màu với bất kỳ láng giềng trên, dưới, trái, phải trong vùng đo). Dấu `(check)` dựa trên số chưa làm tròn. Kiểm tra lại viền và mắt trực quan, đếm tông theo chất liệu bằng legend và JSON. Kể cả khi tỷ lệ thấp, mắt mất hoặc đường viền hỏng vẫn phải sửa. Nếu lần kiểm tra cuối vẫn chưa đạt, sửa đúng vùng đó rồi kiểm tra lại một lần. Báo rõ size chưa đạt nếu vẫn lỗi.

## 5. Giao kết quả

Trước khi giao, đối chiếu `docs/ART_STANDARD.md`.

Tổng hợp cả concept đã dùng và PNG cuối ở 1× và phóng lớn trên nền sáng, tối, kèm số màu và % pixel lẻ từng size vào `out/review/<tên>-sheet.png`. Ghi report.md trong thư mục chạy và trả sheet cuối, bảng size / màu / % pixel lẻ / đạt kỹ thuật, mặc định, lý do chọn concept, chiều cao master, thay đổi nhóm màu, vùng sửa tay từng size, lỗi và điểm cần xem lại. Chủ dự án là người duyệt thẩm mỹ duy nhất. Không import vào LumaSprite, ghi đè asset hay commit sprite trước khi được duyệt.

## 6. Clip nhiều frame (một bảng màu chung)

Khi đã có các frame của một động tác (idle, run, attack), không render từng frame riêng bằng `render`, vì mỗi frame sẽ có bảng màu và vị trí khác nhau và clip bị nháy. Đặt các frame đã căn chung một canvas vào một thư mục `NN.png` (`00.png`, `01.png`...), thêm `durations.json` nếu có, rồi chạy:

```powershell
$clip="$run/clip-idle" # thư mục chứa 00.png, 01.png..., durations.json
node $cli analyze $clip --out "$clip/materials.json"
# Nhóm màu như bước 3, lưu JSON, rồi:
node $cli render-clip $clip --materials "$clip/materials.json" --sizes $sizes --out "$run/out-clip"
```

Kết quả `<out>/<size>/NN.png`, `durations.json` và `sheet.png`. Bảng màu dựng từ số màu của mọi frame, cùng tỉ lệ và vị trí, nên phần không đổi giữ đúng pixel giữa các frame. Kiểm tra số màu chung in ra cuối mỗi size, xem sheet ở 1× và phóng lớn. Sửa grid từng frame như bước 4 nếu cần, nhưng sửa giống nhau ở những vùng không chuyển động.

## 7. Idle từ một master, hoặc clip đã có key được duyệt (`scripts/animate.ts`)

Nhân vật mới cần chạy, nhảy hoặc đánh: dùng mục 8. Không dùng công cụ tạo ảnh để làm khung chuyển động, công cụ đó chỉ dành cho concept và master.

Lệnh này tự tách bộ phận, áp một preset chuyển động có sẵn, xuất clip một bảng màu. Không vẽ lại và không resample: mọi pixel của frame là bản sao pixel của key, chỉ dời nguyên khối theo pixel nguyên, chỗ khớp được kéo giãn để không hở.

Preset nằm ở `assets/motion-presets/` (`idle`, `run`, `attack`), là dữ liệu JSON: mỗi frame có `key`, `ms` và độ dời theo bộ phận chung `body`, `head`, `arm`, `tail` (lông vũ, tóc), `cape`, `legs`. Đơn vị dời = 1 px cho mỗi 40 px chiều cao nhân vật (64 px → 2, 128 px → 3), `dx > 0` luôn là về phía trước nên preset tự lật khi nhân vật quay trái.

- `idle` cần 1 key: master. Thân lên trước, đầu và tay trễ một frame, đuôi và áo choàng trễ thêm một frame. Chân đứng yên.
- `run` cần 4 key, `attack` cần 3 key (thứ tự ghi trong `note` của preset). Chỉ dùng khi đã có key được duyệt, căn chung canvas trong thư mục `NN.png`. Preset chỉ thêm nhịp nhún, độ trễ và quán tính, dáng chân lấy từ key.

```powershell
$anim="$run/anim-idle"
# 1. Render key ở size đích (cùng bảng màu với render-clip) và tách bộ phận, chưa animate:
node scripts/animate.ts "$run/standard/master/master.png" --size 42 --margin 1 --materials "$run/standard/master/materials.json" --preset idle --out $anim --parts-only
# 2. Mở $anim/parts-00.png (vàng đầu, hồng đuôi, xanh dương thân, cam tay, xanh lá áo choàng, xám chân).
#    Nếu sai (ví dụ cán kiếm bị gán vào chân), sửa ký tự trong $anim/parts-00.txt: h đầu, t đuôi, b thân, a tay, c áo choàng, l chân.
# 3. Animate với nhãn đã sửa:
node scripts/animate.ts "$run/standard/master/master.png" --size 42 --margin 1 --materials "$run/standard/master/materials.json" --preset idle --out $anim --parts $anim
```

Với run hoặc attack, thay đường dẫn master bằng thư mục key và `--preset run` hoặc `attack`, tách bộ phận cho từng key (`parts-NN.txt`). Nếu đầu vào đã là frame ở size đích (grid đã sửa tay), bỏ `--size` và `--materials`.

Lệnh in số màu, % pixel lẻ, số lỗ kín và số mảnh rời của từng frame so với key, và dừng lỗi khi có màu mới, hai frame liền nhau giống hệt, hoặc frame bị **TORN** (một bộ phận tách khỏi phần đứng yên): sửa nhãn ở chỗ đó rồi chạy lại. Kết quả `NN.png`, `NN.txt`, `durations.json`, `sheet.png` dùng thẳng cho `stage-still.ts` và trang duyệt. Muốn đổi nhịp thì sao chép preset thành file mới và truyền `--preset <file.json>`; chỉ đổi theo ý chủ dự án trên trang duyệt, không theo cảm nhận của agent.

## 8. Nhân vật mới có chạy và nhảy: dựng theo khớp (bài học T17C, 20/12/2026)

Áp cho nhân vật chưa có tư thế Blender. Mẫu chạy được: `docs/tasks/T17C/` (`rig.py` vẽ tay chân theo khớp, `pieces.txt` giữ đầu và thân, `build.py` xuất mẫu Studio và GIF). Chép thư mục này, đổi `pieces.txt`, cỡ khớp, màu và `CLIPS`.

1. **Thứ tự.** Duyệt hình đứng yên, rồi dựng ba clip Idle, Run, Jump cho Owner xem trước khi mở thêm clip.
2. **Chỉ vẽ tay phần ít biến dạng:** đầu và thân. Mảnh thân không có viền và không có tay. Vẽ cả phần bị tay che, vì lúc chạy sẽ lộ.
3. **Tay, chân, vũ khí do mã vẽ từ khớp.** Đừng vẽ vài mảnh tay chân rồi đổi qua lại: Owner đã trả lại cả ba clip vì cách này.
4. **Viền vẽ sau cùng quanh cả người.** Chỗ tay đè thân dùng tông tối của chính vật liệu. Quanh vai không vẽ đường ngăn để tay áo liền với áo.
5. **Đo trước khi ghi số vào đề bài.** Tổng đùi và cẳng chân bằng khoảng hông tới cổ chân lúc đứng cộng 10–25%. Khi chạy nhìn ngang, hai hông cách nhau khoảng 3 px, lúc đứng 8 px.
6. **Chân chạm sàn** đặt bằng tọa độ bàn chân (IK), lùi đều mỗi khung. Nắm tay dùng một khuôn tròn cố định, đặt vào tâm pixel để không rung.
7. **Run 10 khung, Jump 10 khung** ở cỡ 64 đủ mượt. Đo: 0 pixel hở viền, 0 mảnh rời, 0 khung trùng, pixel lẻ dưới 8%. Số đo đạt không có nghĩa là chuyển động đạt. Xem từng khung phóng to và chờ Owner.
8. **Giao Neon:** `gemini-4-neon-medium` viết mã khớp và vẽ mảnh tới khoảng 24×25 tốt, 27–155 giây mỗi lượt. Đừng giao viết lại cả hình lớn, Neon đếm lệch cột. `gemini-pro-orchestrator-neon` từng chạy 15 phút không trả gì.
