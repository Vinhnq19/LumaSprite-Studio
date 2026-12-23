---
name: sprite-animation
description: Dựng, sửa và kiểm clip pixel art nhân vật LumaSprite từ tư thế Blender, sheet hoặc khung native. Dùng cho nhịp chuyển động, giảm nhiễu và duyệt animation. Dùng sprite-pipeline cho concept hoặc ảnh tĩnh.
---

# Animation nhân vật LumaSprite

## Dùng thư viện T11 trong Studio

- Đọc `docs/animation/README.md` khi chuyển tư thế sang nhân vật mới. Dùng `assets/animation-library/<Clip>.json` với hai profile và `scripts/retarget-motion.ts`. Giữ một bản tự động trước khi sửa. Lưu profile theo tỉ lệ thật, thứ tự lớp, neo áo và bảng màu riêng.
- Dùng `scripts/motion-scene.py` để dựng, mở lại, đo và lấy khớp đã sửa. Kiểm pha chạm theo từng chân. Chỉ áp dịch chuyển thế giới một lần ngoài ô. Ghi độ trượt theo vận tốc đã nêu. Đo cả đế sau khi vẽ vì khớp đúng vẫn có thể thiếu một hàng pixel.
- Dùng `scripts/pack-motion.ts` rồi `scripts/check-motion.py` và kiểm đặc thù từng nhân vật. Bài T10 dùng màu mắt và tỉ lệ Knight. Các số đó không mặc nhiên áp cho dự án khác. N1–N4 không đo được khung trùng hoặc tương phản giữa hai pha. Luôn xem vòng nối và kiểm hình tại 1×.
- Chỉ kế thừa nhịp và khớp. Vẽ lại lớp che khuất, mép áo, bàn tay, bàn chân và chuyển động phụ theo nhân vật. So sánh hai bản đồng bộ, ghi số mốc và khung thực sự thay đổi. Không duyệt thay chủ dự án.

Đọc AGENTS.md, task, phiếu của chủ dự án và `docs/lessons/animation.md` từ gốc repo. Xác định đúng phiên bản được duyệt, clip cần sửa, số vòng còn lại và điểm dừng. Không mở, sao chép hay đưa ảnh tham chiếu có bản quyền vào skill. Chỉ dùng số đo được cung cấp. Không gọi mô hình hoặc API để tạo khung.

## Từ tư thế đến bàn giao

1. Khóa SHA nguồn, H (chiều cao dáng đứng), mốc chân, tâm người, góc máy, bảng màu và thời lượng. Sao chép cảnh Blender, chỉnh khớp và key ở bản sao. Mở lại, đối chiếu phép chiếu, đo hai gối và hai mắt cá trước khi chiếu. Nếu chỉ sửa màu, dùng lại phép chiếu đã khóa, không thay khớp.
2. Chiếu trực giao lên lưới native. Phân biệt dịch chuyển trong thế giới với tư thế trong ô. Dùng `scripts/pixel-harmony.ts` theo `sprite-pipeline` để kiểm master hoặc chuyển PNG ↔ grid. Dựng từ lưới và bảng màu chung, không vẽ đè PNG, không nội suy hay đổi kích thước. Lưu các phiên bản riêng trong `.cache/sprites/`.
3. Khử nhiễu theo luật dưới. So trước/sau ở 1×, phóng đại chỉ để xem. Khi sửa màu, so mọi alpha, tọa độ khớp, lịch, toàn bộ pixel ngoài vùng sửa và từng khung ngoài phạm vi.
4. Luôn chạy N1–N4 trên từng đoạn và toàn bộ bản ghép, gồm cả nén và đáp. Chạy thêm cổng chuyển động của task, kiểm mối nối, giải mã GIF đối chiếu PNG và thời lượng. Chỉ báo kết quả các mã thực sự chạy. Không hạ ngưỡng. Dừng khi hết số vòng hoặc đến mốc duyệt.
5. Xuất PNG, sheet ngang một hàng, lịch, GIF, so sánh đồng bộ và báo cáo vào `out/review/`. Không commit pixel. Ghi BOARD và LOG gồm kết quả, số vòng, ngoại lệ, commit và bước tiếp. Chỉ chủ dự án chấm mỹ thuật. Sau mỗi clip được duyệt, ghi lỗi → nguyên nhân → phép đo → cách sửa vào bài học, đồng bộ hai bản skill và nêu lý do trong LOG. Không tự thay bản đã được chọn.

## Vật liệu và cổng chung

- Sau khi phần bay đạt, kiểm cả pha nén và tiếp đất bằng `staged`. Nếu chỉ trượt N2, đếm số pixel mực vượt ngưỡng theo từng khung. Giữ biên ngoài và alpha, thay nét thừa nằm trong cùng khối bằng bậc tối có sẵn rồi so toàn bộ chênh lệch với phạm vi cho phép.

- Tối đa 3 bậc mỗi vật liệu và 1 điểm sáng có chủ ý. Giữ bậc khi mảng không xoay.
- Viền ngoài 1 px liên tục. Chỉ giữ nét mực trong ở chỗ che nhau cần tách tay/thân hoặc chân gần/xa. Nối hai mảng cùng vật liệu bằng bậc tối. Gộp cụm ≤3 px theo bốn hướng vào mảng cùng chất liệu lớn nhất kề cạnh. Bảo vệ mắt và phản sáng. Nếu không có láng giềng phù hợp, ghi ngoại lệ để xử lý tại nguồn, không tự chuyển chất liệu.
- N1 tổng pixel thuộc cụm 1–3 px cùng màu, bốn hướng, trừ viền ≤18% pixel hiện. N2 #13122b ≤28% pixel hiện. N3 ba màu lớn nhất ≥40% pixel không viền. N4 không có #222344. Kiểm từng khung trên số chưa làm tròn, kể cả điểm nhấn. G2/G3 dùng tám hướng, trung bình ≤8%, tối đa ≤9%. Không ép về 0. Ghi tọa độ và lý do từng điểm giữ lại. Không lẫn với mảnh alpha rời (G5).

Số đo, bảng nhịp và cổng riêng của Balanced Knight nằm ở `references/balanced-knight.md`. Đọc khi sửa nhân vật đó, hoặc cần một mẫu để viết cổng cho nhân vật khác.

## Chạy gate

Dùng Python của Forge (có Pillow và NumPy) cho mọi lệnh gate, `python` mặc định của máy không có NumPy. Ví dụ PowerShell tại gốc repo, đổi `.agents` thành `.claude` nếu dùng bản Claude. Đặt `$out` là thư mục có sheet và `$ref` là sheet bảng màu được phép của dự án.

```powershell
$py='D:/LumaSprite-Tools/Agent-Sprite-Forge/.venv/Scripts/python.exe'
$gate='.agents/skills/sprite-animation/scripts/gate.py'
& $py -I -B $gate noise "$out/sheet.png" --cell-w 64 --cell-h 64 --json "$out/noise.json"
& $py -I -B $gate staged "$out/jump-after.png" --palette $ref --joints "$out/joints.json" --json "$out/staged.json"
```

`noise` chạy G0 và N1–N4 cho số khung bất kỳ, không cần mắt hay khớp. Đặt `--cell-w 96` với Attack. Các chế độ T10 `run`, `jump`, `air`, `staged` chạy thêm G và R/J cho 8, 10, 8, 14 khung. Luôn truyền bảng màu và với Jump truyền JSON mảng theo thứ tự Blender, trường `frame` (14–17 cho A, 21–28 cho B), `knee_deg_NF`, `ankle_row_NF` (cặp gần/xa), `hip_x` cho B. J12 đo trung bình x mắt trừ x hông của Jump trừ Fall. Mã thoát khác 0 hoặc số không hữu hạn là lỗi. Chế độ noise chưa kiểm nhịp các clip khác. Thêm cổng riêng khi bắt đầu từng clip.

Với Idle, Walk, Run, Talk, chạy thêm `node scripts/art-check.ts --cell 64x64 "$out/run.png"` (tên file là tên clip). Dòng "nên xem lại" chỉ ra khung có đầu nhấp nháy hoặc trượt khỏi ngực. Mở đúng các khung đó mà xem, không coi là trượt và không sửa clip đã duyệt vì nó.

### Chuyển tiếp và duyệt từng clip

- Với Idle, kiểm phần màu dưới cằm và từng cánh tay ở mọi khung. Loại viền và các lớp che khuất rồi đo số cột màu của cùng một tay nối hai hàng kề nhau. Một hình liền alpha vẫn có thể trông như bị cắt. Khi thở, thử giữ khuỷu gần sườn, cho cổ tay theo sau vai và so trước/sau cùng nhịp. Chọn vùng đo theo nhân vật. Ghi số khung và phiên bản vào phiếu.
- Với Run, tách các pha đạp, thu gót và đưa chân về trước. Đo biên độ dọc của từng mắt cá trong pha thu chân rồi so hai bên lệch nửa chu kỳ. Kiểm riêng góc ủng và dải đế ở cặp khung chống chân sau khi bù dịch chuyển nền. Chọn biên độ theo dáng người và nhịp chạy của nhân vật.
- Với chuyển động giữ chân, so cả dải đế giày với Idle ở hai mối nối. Tọa độ mắt cá trùng nhau vẫn có thể đi kèm đế giày đổi bề ngang. Đối chiếu RGBA khi cần giữ cả màu và alpha.
- Với Hurt, thử giữ lịch phát của đối chứng và tách nhịp vai, đầu, hông và găng. Xem từ Idle qua phản ứng rồi về Idle. So dải giày ở từng khung sau khi tạo viền và khử nhiễu. Nếu mắt cá đứng yên mà mép giày đổi, kiểm đường chiếu của gối và cẳng chân. Xác định dải theo hồ sơ từng nhân vật.
- Với dáng nằm, kiểm tra nhịp hạ riêng của khớp gối và phần giáp nhô ra trên đường bao. Khi chủ dự án duyệt dáng khác mốc đo, giữ nguyên kết quả cổng và ghi đúng phiên bản được duyệt. Không dùng ngoại lệ của một clip để nới ngưỡng chung.
- Giữ nguyên những clip đã duyệt trong phiếu nhiều mục. Chỉ đưa các mục còn chờ vào phiếu mới. Tách nhịp lặp khi xem và chế độ phát một lần của GIF hành động. Kiểm tốc độ bằng thời gian thực, gồm cả lựa chọn mặc định 1×.

### T14 · Animation Workbench

- Đọc docs/tasks/T14-workbench.md. Chạy `node scripts/animation-workbench.ts build` từ Studio. Xem khung trước/sau ở 1×, kiểm thời lượng, pivot và đế khi đổi clip. Kiểm cả gối và gấu áo khi đo hàng thấp nhất, cả nhóm màu hiệu ứng khi chạy N1–N4.
- Nháp JSON khóa SHA của sheet và track, dùng số khung từ 1. Sửa mốc khớp riêng không vẽ lại hình. Muốn dịch cả hình phải chỉ rõ vùng hoặc chỉnh lưới. So trước/sau vì vùng có thể chứa cả lớp khác. Xuất vào thư mục mới qua lệnh export rồi chạy check-motion.py. Khi cần thay tư thế lớn, quay lại cảnh Blender. Giữ nguyên clip đã duyệt và mọi ngoại lệ gốc.
