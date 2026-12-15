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

- Tối đa 3 bậc mỗi vật liệu và 1 điểm sáng có chủ ý. Giữ bậc khi mảng không xoay. Với Balanced Knight, lấy tập con bảng T08, thép tối/giữa/sáng, #fff1ce chỉ trên mũ, khăn 3 bậc, vàng 2 bậc và nâu. Gộp #222344 vào #353863.
- Viền ngoài 1 px liên tục. Chỉ giữ nét mực trong ở chỗ che nhau cần tách tay/thân hoặc chân gần/xa. Nối hai mảng cùng vật liệu bằng bậc tối. Gộp cụm ≤3 px theo bốn hướng vào mảng cùng chất liệu lớn nhất kề cạnh. Bảo vệ mắt và phản sáng. Nếu không có láng giềng phù hợp, ghi ngoại lệ để xử lý tại nguồn, không tự chuyển chất liệu.
- N1 tổng pixel thuộc cụm 1–3 px cùng màu, bốn hướng, trừ viền ≤18% pixel hiện. N2 #13122b ≤28% pixel hiện. N3 ba màu lớn nhất ≥40% pixel không viền. N4 không có #222344. Kiểm từng khung trên số chưa làm tròn, kể cả điểm nhấn. G2/G3 dùng tám hướng, trung bình ≤8%, tối đa ≤9%. Không ép về 0. Ghi tọa độ và lý do từng điểm giữ lại. Không lẫn với mảnh alpha rời (G5).

## Bảng nhịp theo H

Mốc T10 cho nhân vật nhìn phải H=47, ô 64×64, chân y=53. Dùng hợp đồng riêng khi khác nhân vật. Đổi pixel tính cả alpha và RGB hiện trên số pixel hiện trung bình của hai khung. Clip mới mặc định 100 ms/khung. Các tỷ lệ xấp xỉ không thay thế biểu thức kiểm chính xác của task.

| Clip | Khung | Mốc cần kiểm |
|---|---|---|
| Run | 8 × 80 ms, lặp | Cao 0,78–0,90 H, chênh ≤0,10 H, rộng 0,67–0,88 H, nghiêng ≥0,25 H. Bay 2–3 và 6–7, nhấc 0,06–0,10 H. Đầu nhún 0,08–0,13 H, cao nhất khi bay, thấp nhất khi đáp 4/8. Chân rộng ≥0,38 H ở 30% dưới. G8 ≥70%. |
| Jump | A 10 theo lịch gốc hoặc B 3+8+3 | Nén 2–3, đáp cuối. B bay 3 Jump lặp, 2 UptoFall, 3 Fall lặp. Cao ≤0,94 H, gối ≤160°, mắt cá lệch ≤3 px. Đi lên co chân, qua đỉnh thẳng thân, rơi mở gối thêm ≥20°, tay cao hơn vai, thân lùi 3–5 px. Đổi 7–25% kể cả hai mối lặp. |
| Idle | 6 lặp | Cao 0,94–1 H, rộng 0,55–0,61 H, đầu nhún 2–3 px, chân cố định, đổi 18–62%. |
| Attack | 2+3+2+1+1 | Ô 96×64, tâm 48, chân y=53. Cao nhất 1,12–1,27 H, lấy đà 0,97 H. Chém 60–80 ms, vệt liền rộng 1,45–1,52 H, tới 1–1,1 H trước tâm, khoảng 1,8 lần pixel Idle. Theo đà rộng 1,2 H, hồi 0,70 × 0,88 H. Đổi 68–145%, áp thêm G8 ≥70% theo T10. |
| Hurt | 4 | Cao 0,94–0,97 H, rộng 0,58–0,64 H, đầu lệch ≤1 px, không nhấc chân, đổi 70–120%, cho phép lóe. |
| Death | 11 | Hất 1–4 px ở 2–4, cao tới 1,27 H. Khung 7–11 còn 0,55–0,67 H, rộng khoảng 1,2 H. Ba khung cuối đổi 15–43%. |
| Crouch | 6 | Cao 0,88 H xuống 0,67–0,70 H sau một khung, giữ ba khung rồi đứng. Rộng 0,61–0,64 H. |
| Dash | 7 | Bốn khung đầu cao và rộng 0,85 H, đổi 17–30%. Ba khung cuối hồi cao 0,94 H. |
| Slide | 5 | Ba khung đầu cao 0,55 H, rộng khoảng 0,9 H, đổi 5–16%. Sau đó cao 0,64 rồi 0,85 H. |

## Chạy gate

Dùng Python có Pillow và NumPy. Ví dụ PowerShell tại gốc repo, đổi `.agents` thành `.claude` nếu dùng bản Claude. Đặt `$out` là thư mục có sheet và `$ref` là sheet bảng màu được phép của dự án.

```powershell
$gate='.agents/skills/sprite-animation/scripts/gate.py'
python -I -B $gate noise "$out/sheet.png" --cell-w 64 --cell-h 64 --json "$out/noise.json"
python -I -B $gate staged "$out/jump-after.png" --palette $ref --joints "$out/joints.json" --json "$out/staged.json"
```

`noise` chạy G0 và N1–N4 cho số khung bất kỳ, không cần mắt hay khớp. Đặt `--cell-w 96` với Attack. Các chế độ T10 `run`, `jump`, `air`, `staged` chạy thêm G và R/J cho 8, 10, 8, 14 khung. Luôn truyền bảng màu và với Jump truyền JSON mảng theo thứ tự Blender, trường `frame` (14–17 cho A, 21–28 cho B), `knee_deg_NF`, `ankle_row_NF` (cặp gần/xa), `hip_x` cho B. J12 đo trung bình x mắt trừ x hông của Jump trừ Fall. Mã thoát khác 0 hoặc số không hữu hạn là lỗi. Chế độ noise chưa kiểm nhịp các clip khác. Thêm cổng riêng khi bắt đầu từng clip.

Với Idle T10, chạy `python -I -B $gate idle "$out/sheet.png" --palette $ref --json "$out/gate.json"`. Đo I1 bằng biên độ y trung bình của màu mắt trong 30% trên của hình. I2 kiểm cao và rộng từng ô. I3 cần hai khoảng đế giày tách nhau ở y=53 và alpha hai hàng cuối chân cố định. Kiểm thêm tọa độ chân ở nguồn. I4 đo cả mối nối 6→1. Kiểm riêng thời lượng 6 × 100 ms trên GIF. Khi so nguồn, giữ bản chuyển trực tiếp đã khóa, ghi thời gian chuẩn bị và lần chỉnh riêng.

### Idle đã duyệt và thay đổi lịch phát

B8 của Balanced Knight được chủ dự án duyệt riêng với 8 tư thế, nhún đầu 1 px. Giữ nguyên I1 và I4 cho bài 6 khung. Khi chủ dự án yêu cầu sửa riêng thời gian, giữ bản gốc và số khung. Đổi lịch phát GIF và trang xem cùng lúc. B8 dùng 200, 160, 160, 170, 270, 200, 220, 220 ms. Giải mã GIF, kiểm từng thời lượng, tổng chu kỳ, pixel RGBA và mối nối 8 → 1. Chạy noise và đối chiếu SHA của sheet đã duyệt.

Khi chi tiết chớp, căn vùng theo khớp rồi đo vị trí đổi màu hoặc alpha. Tách chuyển động có chủ ý khỏi đổi màu khi các lớp che nhau. Đếm A → B → A qua ba khung hiện màu kể cả mối lặp để tìm vị trí cần xem. Không tự xoá các điểm này.

### Kiểm Attack của T10

Chạy `python -I -B $gate attack "$out/sheet.png" --cell-w 96 --palette $ref --idle-sheet "$out/../idle-final/sheet.png" --trail "$out/trail.png" --timing "$out/durations.json" --json "$out/gate.json"`. Dùng đúng B8, 8 ô 64 × 64. Mặt nạ lấy từ lớp hiệu ứng đã chiếu, cùng 9 ô 96 × 64, alpha dương chỉ tại vệt hiện ở khung 6 và 7. Kiểm cả ảnh trước khi xuất, chỉ cho viền chạm cột 95.

A1 kiểm hai pha đầu. A2 đo bề rộng, độ vươn và tính liền khối 4 hướng của vệt. A3 so số pixel hiện với trung bình Idle, mốc 1,8 lần có dung sai tương đối 10%. A4 kiểm hai khoảng chạm đất và kích thước hồi. Các kích thước xấp xỉ dùng dung sai 2 px. A5 kiểm thời lượng và mức đổi 8 cặp liên tiếp trong nhát đơn. Giữ G8 ≥70%, N1–N4 tính cả vệt. Kiểm độc lập GIF đã giải mã và hai mối nối với Idle. Không tự duyệt mỹ thuật.

Kiểm cả chuỗi khung. Khi một pha cần chuyển động liên tục, theo dõi số lần đảo chiều sau khi bỏ bước nhảy góc ±180°. Với hiệu ứng kéo dài, kiểm phần giao của hai mặt nạ liên tiếp. Ghi số đo theo clip, tránh đặt một tỷ lệ giao chung cho mọi động tác.

Sau khi duyệt động tác, giữ nguồn chiếu và lịch bất biến cho vòng sửa màu. Đối chiếu vùng vật liệu với Idle ở 1×. So khớp, alpha, thời lượng và lớp hiệu ứng từng khung với bản đã duyệt. Xuất chênh lệch RGB kèm mặt nạ, giữ bản cũ.

### Năm clip tiếp theo của T10

Chọn một trong `hurt`, `death`, `crouch`, `dash`, `slide` làm `$kind`. Dùng `python -I -B $gate $kind "$out/sheet.png" --palette $ref --timing "$out/durations.json" --json "$out/gate.json"`. Ô 64×64, H=47, chân y=53. T1 kiểm 100 ms từng khung. T2 kiểm chạm đất trừ Death. Giữ G0–G7 và N1–N4.

- H1–H4 kiểm kích thước Hurt, mắt và đỉnh đầu, hai đế giày và độ đổi giữa các khung. Phát một lần nếu có nháy sáng.
- D1–D4 kiểm nhấc chân, trần chiều cao, dáng nằm và hai cặp cuối. Ghi cả đỉnh thực. Mốc chân y=53 chỉ cho phép tối đa 50 hàng khi nhấc 4 px. Từ khung 6 tìm màu mắt riêng trên toàn thân vì mũ xoay xuống, thiếu mắt vẫn trượt G0. Giữ khung cuối.
- C1–C2 kiểm hạ, giữ, đứng lên và chiều rộng cố định. DA1–DA3 và S1–S3 kiểm kích thước, mức đổi trong đoạn giữ và các khung hồi. Kiểm mối nối với Idle riêng, căn theo tâm ô và mốc chân, không kéo giãn.

Khi có yêu cầu nối thêm ba khung phanh sau Dash hoặc Slide, chạy cùng lệnh với `--brake` trên sheet nhân vật 10 hoặc 8 khung. BR1 kiểm nhịp nén và đứng dậy, BR2 kiểm đầu lùi rồi trở về. Các cổng hình và tiếp đất vẫn đo toàn bộ cơ thể qua mọi khung. Giữ riêng lớp bụi và gió để bật tắt, kiểm alpha và bảng màu khi ghép. Chạy `noise` trên cả bản ghép. Không dùng hạt bụi để đo bề rộng thân hay mốc chân.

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
