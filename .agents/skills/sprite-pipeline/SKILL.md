---
name: sprite-pipeline
description: Tạo sprite nhân vật pixel art từ một mô tả, nhiều kích thước trong một lần gọi. Dùng ImageGen, Agent Sprite Forge, pixel-harmony và sửa cục bộ trên grid. Xuất sheet và báo cáo chờ chủ dự án duyệt.
---

# sprite-pipeline

Gọi một lần, ví dụ `$sprite-pipeline subject="young male ranger, green hood, leather armor, brown boots, short bow" name=forest-ranger sizes=32,64,128`. Trong Claude Code dùng `/sprite-pipeline` với cùng đầu vào.

Chạy liền mạch, không hỏi giữa chừng. Mặc định `view=side` (cũng có `top-down`), `sizes=32,64`, tên slug ASCII từ nhân vật, subject từ mô tả hoặc "young fantasy traveler". Ghi các mặc định. Chỉ dừng khi cùng một bước lỗi hai lần liên tiếp. Sau lỗi đầu, đọc lỗi, sửa nguyên nhân và thử lại vào thư mục mới. Nếu lỗi lần hai, ghi bước, lỗi, đường dẫn và kết quả dở vào report. Dấu hiệu hình ảnh cần sửa dẫn tới bước sửa bên dưới. Không lặp vô hạn.

## Chuẩn bị

PowerShell từ gốc repo. Thay ví dụ bằng dữ liệu đầu vào (với một size vẫn dùng chuỗi), xác thực tên chỉ gồm a-z, số và dấu gạch nối. Dùng hậu tố mới nếu đã có thư mục. Giữ mọi đầu ra trong vùng bỏ qua của Git.

```powershell
$subject='young male ranger, green hood, leather armor, brown boots, short bow'
$view='side'
$sizes='32,64,128'
$run='.cache/sprites/forest-ranger'
$forge='D:/LumaSprite-Tools/Agent-Sprite-Forge'
$py="$forge/.venv/Scripts/python.exe"
$look="$forge/skills/generate2dsprite/scripts/pixel_look.py"
$cli='scripts/pixel-harmony.ts'
$largest=($sizes.Split(',') | ForEach-Object { [int]$_ } | Measure-Object -Maximum).Maximum
$height=$largest-2*[Math]::Max(1.0,[Math]::Round($largest*0.03))
$r="$run/ruler"
$m="$run/master"
New-Item -ItemType Directory -Path "$run/concept","$run/out","$run/fix"
& $py $look ask-redraw --help
& $py $look redraw --help
```

Dùng Node >=22.18. Forge cần Pillow và NumPy. Kiểm tra mã thoát và file đầu ra từng lệnh. Để Forge tự tạo thư mục ruler và master.

## Gọi tạo ảnh cho cả hai bước

- Trong Codex dùng skill `$imagegen` ở `D:/CodexData/codex-home/skills/.system/imagegen/SKILL.md` với công cụ tích hợp `image_gen`. Concept không đính kèm ảnh. Khi redraw, đọc từng PNG bằng `view_image`, rồi truyền **cả hai** đường dẫn tuyệt đối theo thứ tự trong `referenced_image_paths`, không dùng đồng thời `num_last_images_to_include`. Nền đặc ở cả hai lần. Sao chép PNG công cụ vừa trả về từ thư mục generated_images vào đích, kiểm tra được ảnh. Không đoán file mới nhất.
- Từ Claude Code đọc skill người dùng `~/.claude/skills/trio-orchestrator/SKILL.md`, nhánh Codex trong `references/codex.md`. Repo không có skill tạo ảnh riêng. Dùng `ToolSearch` với `select:mcp__codex__submit_task,mcp__codex__get_task`. Gọi `mcp__codex__submit_task(workspace="D:/LumaSprite-Studio", sandbox="workspace-write", wait_seconds=25, prompt=...)`. Gửi đúng một việc tạo ảnh mỗi lần. Nếu running, gọi `mcp__codex__get_task(task_id=..., wait_seconds=30)` đến trạng thái cuối. Kiểm tra file đích. MCP nhận đường dẫn trong prompt, không có tham số images.
- Mẫu prompt cho Codex từ Claude (điền đường dẫn tuyệt đối, bỏ dòng ảnh ở bước concept và ghi rõ không có tham chiếu):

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

## 1. Concept

Lưu prompt đã điền vào `concept/prompt.txt`, tạo `concept/concept.png`.

```text
Full-body game character concept: {subject}. {view} view, standing neutral pose, whole body visible
with empty space around it. Flat solid magenta background #FF00FF, no shadow on the ground.
Simple readable design: big shapes, few overlapping layers, at most 3 flat tones per material
(cel shading), dark clean outline, no gradients, no blur, no glow, no texture noise, no text.
```

Chọn hình đủ toàn thân, mắt rõ, dáng dễ nhận. Tách nền và cắt sát theo alpha bằng Python của Forge.

```powershell
& $py -c "from PIL import Image; import sys,numpy as np; a=np.array(Image.open(sys.argv[1]).convert('RGBA')); a[:,:,3]=np.where(np.max(abs(a[:,:,:3].astype(int)-[255,0,255]),axis=2)<=60,0,255); im=Image.fromarray(a); assert im.getbbox(); im.crop(im.getbbox()).save(sys.argv[2])" "$run/concept/concept.png" "$run/concept/cutout.png"
```

## 2. Master

```powershell
& $py $look ask-redraw --design "$run/concept/cutout.png" --subject $subject --height $height --ruler pixel --output-dir $r
Get-Content -Raw "$r/request.json","$r/prompt.txt"
```

Kiểm tra `heightMade` và `lowered`. Cần `--subject` khi dùng PNG. Đọc size và references từ request. Gọi tạo ảnh theo mục trên với prompt của Forge, ảnh 1 là `reference.png` (thước pixel và vị trí), ảnh 2 là `design.png` (nhân vật). Lưu `$r/generated.png`.

```powershell
& $py $look redraw --image "$r/generated.png" --request $r --output-dir $m
```

Chờ lệnh hoàn tất kể cả khi chưa in gì trong vài phút. Xem master.png, master-review.png và master-grounds.png trong thư mục master. Kiểm tra mắt, dáng, thiết kế và kích thước thực. Cần cạnh dài ít nhất bằng vùng vẽ (30/60/120 cho 32/64/128). Nếu mất mắt, cắt thân hay sai thiết kế, tạo lại ảnh từ hai tham chiếu. Nếu Forge hạ thước hoặc master thiếu kích thước, thử lại với thước lớn hơn từ concept. Với yêu cầu vượt giới hạn thước, lần thử thứ hai dùng ảnh đơn mới từ ImageGen. Dùng concept làm một tham chiếu, yêu cầu một nhân vật trên nền magenta phẳng, lưới pixel vuông rõ, ít nhất H hàng pixel thật. Lưu vào `$run/large.png` và chạy `& $py $look master --image "$run/large.png" --proportions blocks --output-dir "$run/master-large"`. Đặt `$m="$run/master-large"`, kiểm tra lại kích thước thực, báo lỗi nếu vẫn thiếu. Không tính một size bị bỏ qua là thành công. Không ép trần 140, không phóng to, không resize bằng nearest. Phóng đại chỉ để xem trên sheet.

## 3. Chất liệu và xuất ảnh

```powershell
node $cli analyze "$m/master.png" --out "$m/materials.json"
```

Xem master và nhóm lại từng màu đúng một lần, tối đến sáng theo chất liệu. Gộp các nhóm bị tách, tách các chất liệu bị trộn. Đặt tên dễ hiểu, cập nhật `line`, danh sách `skin`, `protect` cho mắt/điểm nhấn và `max_tones` bằng 2 cho vải phẳng. Không bảo vệ cả mảng lớn. Nếu mắt dùng chung màu viền, chỉ bảo vệ màu phản sáng riêng nếu có, kiểm tra và sửa mắt trên grid. Khi nhóm tự động gộp cả da thuộc, vải và quần, đối chiếu vị trí trên master để tách. Có thể ghim `ramps` theo số tông để giữ nhận diện giữa các master. Lưu JSON trước khi chạy tiếp.

```powershell
node $cli render "$m/master.png" --materials "$m/materials.json" --sizes $sizes --out "$run/out"
```

Kiểm tra đủ từng master-N.png và mã thoát. `skip` do thiếu độ phân giải cần quay lại bước master. Lưu bản trước sửa vào thư mục riêng. Nếu nhóm màu sai, sửa JSON và render lại trước khi sửa grid. Không ghi đè ảnh sửa tay bằng render.

## 4. Kiểm tra và sửa

Xem master-sheet.png ở mức phóng đại và 1× trên nền sáng, tối, cỏ. Từng size phải có pixel lẻ ≤ 8%, viền ngoài 1 px liền, không chập đôi, mắt và mặt rõ, giáp/vải không lấm tấm, dáng đọc được trên ba nền. Với ≤ 40 px chỉ 1–2 tông mỗi chất liệu, khoảng ≤ 14 màu, bỏ viền trang trí và nét trong thừa.

```powershell
$n=32 # thay bằng size cần sửa
node $cli to-grid "$run/out/master-$n.png" --out "$run/fix/master-$n.txt"
# Sửa vùng lỗi bằng ký tự có sẵn trong legend, dấu chấm là trong suốt.
node $cli from-grid "$run/fix/master-$n.txt" --out "$run/out/master-$n.png"
```

Giữ nguyên kích thước, chỉ sửa cục bộ trên nền đã pixel hóa. Không vẽ lại cả nhân vật từ trắng. Đo lại sau sửa bằng lệnh dưới. Nếu **32px** vẫn rối, lặp bước 2 với `--height 30` (đặt `$height=30`), dùng chung concept, đặt `$r="$run/ruler32"` và `$m="$run/master32"`, thay `--out "$run/out"` bằng `--out "$run/out32"` cho render và review riêng. Phân nhóm lại, render `--sizes 32`, kiểm tra và chép bản sạch hơn vào `out/master-32.png` và tạo lại grid từ bản đó nếu cần sửa thêm, ghi lý do và cả hai sheet.

Sau mỗi lần sửa hoặc thay bản 32, dựng lại sheet từ **PNG cuối**. Tham số `master` ở đây là tiền tố tên file. Dùng lại đúng danh sách kích thước, kể cả khi trộn hai master.

```powershell
node $cli review master --sizes $sizes --out "$run/out"
```

`review` kiểm tra file và kích thước, tính lại số màu và % pixel lẻ (pixel đục không trùng màu với bất kỳ láng giềng trên, dưới, trái, phải trong vùng đo). Dấu `(check)` dựa trên số chưa làm tròn. Kiểm tra lại viền và mắt trực quan, đếm tông theo chất liệu bằng legend và JSON. Kể cả khi tỷ lệ thấp, mắt mất hoặc đường viền hỏng vẫn phải sửa. Nếu lần kiểm tra cuối vẫn chưa đạt, sửa đúng vùng đó rồi kiểm tra lại một lần. Báo rõ size chưa đạt nếu vẫn lỗi.

## 5. Giao kết quả

Ghi report.md trong thư mục chạy và trả sheet cuối, bảng size / màu / % pixel lẻ / đạt kỹ thuật, mặc định, lý do chọn concept, chiều cao master, thay đổi nhóm màu, vùng sửa tay từng size, lỗi và điểm cần xem lại. Chủ dự án là người duyệt thẩm mỹ duy nhất. Không import vào LumaSprite, ghi đè asset hay commit sprite trước khi được duyệt.
