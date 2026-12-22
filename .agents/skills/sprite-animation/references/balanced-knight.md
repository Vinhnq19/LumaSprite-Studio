# Số đo của Balanced Knight

Các số ở đây đo trên một nhân vật (T08, T10). Nhân vật khác cần số riêng. `$py`, `$gate`, `$out`, `$ref` khai báo như mục "Chạy gate" trong `SKILL.md`.

## Bảng màu

Lấy tập con bảng T08, thép tối/giữa/sáng, #fff1ce chỉ trên mũ, khăn 3 bậc, vàng 2 bậc và nâu. Gộp #222344 vào #353863.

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

## Cổng riêng

Với Idle T10, chạy `& $py -I -B $gate idle "$out/sheet.png" --palette $ref --json "$out/gate.json"`. Đo I1 bằng biên độ y trung bình của màu mắt trong 30% trên của hình. I2 kiểm cao và rộng từng ô. I3 cần hai khoảng đế giày tách nhau ở y=53 và alpha hai hàng cuối chân cố định. Kiểm thêm tọa độ chân ở nguồn. I4 đo cả mối nối 6→1. Kiểm riêng thời lượng 6 × 100 ms trên GIF. Khi so nguồn, giữ bản chuyển trực tiếp đã khóa, ghi thời gian chuẩn bị và lần chỉnh riêng.

### Idle đã duyệt và thay đổi lịch phát

B8 của Balanced Knight được chủ dự án duyệt riêng với 8 tư thế, nhún đầu 1 px. Giữ nguyên I1 và I4 cho bài 6 khung. Khi chủ dự án yêu cầu sửa riêng thời gian, giữ bản gốc và số khung. Đổi lịch phát GIF và trang xem cùng lúc. B8 dùng 200, 160, 160, 170, 270, 200, 220, 220 ms. Giải mã GIF, kiểm từng thời lượng, tổng chu kỳ, pixel RGBA và mối nối 8 → 1. Chạy noise và đối chiếu SHA của sheet đã duyệt.

Khi chi tiết chớp, căn vùng theo khớp rồi đo vị trí đổi màu hoặc alpha. Tách chuyển động có chủ ý khỏi đổi màu khi các lớp che nhau. Đếm A → B → A qua ba khung hiện màu kể cả mối lặp để tìm vị trí cần xem. Không tự xoá các điểm này.

### Kiểm Attack của T10

Chạy `& $py -I -B $gate attack "$out/sheet.png" --cell-w 96 --palette $ref --idle-sheet "$out/../idle-final/sheet.png" --trail "$out/trail.png" --timing "$out/durations.json" --json "$out/gate.json"`. Dùng đúng B8, 8 ô 64 × 64. Mặt nạ lấy từ lớp hiệu ứng đã chiếu, cùng 9 ô 96 × 64, alpha dương chỉ tại vệt hiện ở khung 6 và 7. Kiểm cả ảnh trước khi xuất, chỉ cho viền chạm cột 95.

A1 kiểm hai pha đầu. A2 đo bề rộng, độ vươn và tính liền khối 4 hướng của vệt. A3 so số pixel hiện với trung bình Idle, mốc 1,8 lần có dung sai tương đối 10%. A4 kiểm hai khoảng chạm đất và kích thước hồi. Các kích thước xấp xỉ dùng dung sai 2 px. A5 kiểm thời lượng và mức đổi 8 cặp liên tiếp trong nhát đơn. Giữ G8 ≥70%, N1–N4 tính cả vệt. Kiểm độc lập GIF đã giải mã và hai mối nối với Idle. Không tự duyệt mỹ thuật.

Kiểm cả chuỗi khung. Khi một pha cần chuyển động liên tục, theo dõi số lần đảo chiều sau khi bỏ bước nhảy góc ±180°. Với hiệu ứng kéo dài, kiểm phần giao của hai mặt nạ liên tiếp. Ghi số đo theo clip, tránh đặt một tỷ lệ giao chung cho mọi động tác.

Sau khi duyệt động tác, giữ nguồn chiếu và lịch bất biến cho vòng sửa màu. Đối chiếu vùng vật liệu với Idle ở 1×. So khớp, alpha, thời lượng và lớp hiệu ứng từng khung với bản đã duyệt. Xuất chênh lệch RGB kèm mặt nạ, giữ bản cũ.

### Năm clip tiếp theo của T10

Chọn một trong `hurt`, `death`, `crouch`, `dash`, `slide` làm `$kind`. Dùng `& $py -I -B $gate $kind "$out/sheet.png" --palette $ref --timing "$out/durations.json" --json "$out/gate.json"`. Ô 64×64, H=47, chân y=53. T1 kiểm 100 ms từng khung. T2 kiểm chạm đất trừ Death. Giữ G0–G7 và N1–N4.

- H1–H4 kiểm kích thước Hurt, mắt và đỉnh đầu, hai đế giày và độ đổi giữa các khung. Phát một lần nếu có nháy sáng.
- D1–D4 kiểm nhấc chân, trần chiều cao, dáng nằm và hai cặp cuối. Ghi cả đỉnh thực. Mốc chân y=53 chỉ cho phép tối đa 50 hàng khi nhấc 4 px. Từ khung 6 tìm màu mắt riêng trên toàn thân vì mũ xoay xuống, thiếu mắt vẫn trượt G0. Giữ khung cuối.
- C1–C2 kiểm hạ, giữ, đứng lên và chiều rộng cố định. DA1–DA3 và S1–S3 kiểm kích thước, mức đổi trong đoạn giữ và các khung hồi. Kiểm mối nối với Idle riêng, căn theo tâm ô và mốc chân, không kéo giãn.

Khi có yêu cầu nối thêm ba khung phanh sau Dash hoặc Slide, chạy cùng lệnh với `--brake` trên sheet nhân vật 10 hoặc 8 khung. BR1 kiểm nhịp nén và đứng dậy, BR2 kiểm đầu lùi rồi trở về. Các cổng hình và tiếp đất vẫn đo toàn bộ cơ thể qua mọi khung. Giữ riêng lớp bụi và gió để bật tắt, kiểm alpha và bảng màu khi ghép. Chạy `noise` trên cả bản ghép. Không dùng hạt bụi để đo bề rộng thân hay mốc chân.
