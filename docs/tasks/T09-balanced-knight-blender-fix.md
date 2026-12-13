# T09 · Balanced Knight · sửa Run và Jump từ nguồn Blender

Cần: T08 (đã chấm). Nguồn duy nhất: **C = Blender** (`.cache/sprites/balanced-knight-01/`, `poses.blend`, `guide.py`, `C.json`).
Bỏ nguồn A (2D) và B (phim) cho vòng này.

## Điểm chủ dự án cho T08 (13/12/2026, chuyển động / tổng thể, 1–5)

| Nguồn | Run | Jump | Ghi chú của chủ dự án |
|---|---|---|---|
| A · 2D đặt tay (run-310414, jump-85741F) | 3 / 3 | 3 / 3 | Run "ổn". Jump: chân sau nên co lại |
| B · phim người thật (run-BAFC24, jump-8C79AE) | 3 / 3 | 2 / 2 | |
| C · Blender (run-F18BD1, jump-68F97E) | **4 / 4** | 3 / 3 | Jump: chân sau nên co lại |

Quyết định: giữ Blender cho cả Run và Jump.

## Việc cần làm

1. **Jump: co chân sau.** Ở khung 6–9 chân sau đang duỗi thẳng ra sau (trông như đá hậu). Gập gối, kéo bàn chân về dưới hông.
   Sửa **khớp trong Blender** (`poses.blend` khung 14–17), chiếu lại, rồi vẽ lại. Không vẽ tay đè lên khung cũ.
2. **Run: nghiêng và hạ người.** Nghiêng thân tới trước để (x mắt − x chân) trung bình ≥ 12 px (đang 8,3). Ở khung down (2 và 6), hạ hông và đầu
   để đầu dao động ≥ 5 px (đang 3) và chiều cao trung bình ≤ 0,92 × 47 px (đang 0,957). Tay đánh rộng hơn nếu cần để bề rộng dao động ≥ 25 %.
   Sửa trong Blender, giữ lịch 8 × 80 ms và mốc chạm đất.
3. **Dọn đồ họa trên mọi khung, cả Run và Jump.** Lỗi T08 hay lặp lại: điểm màu lẻ (lone px 9,7–10,1 %, cao hơn mức 8 %),
   viền đen dày thành cụm 2 × 2 ở khớp gối, khuỷu tay khi chân tay chồng lên nhau, số màu tụt ở khung bay. Mỗi khung:
   - Xóa hoặc gộp điểm màu đứng một mình (không có hàng xóm 8 hướng cùng màu). Chỉ giữ mắt và điểm phản sáng có chủ ý, ghi tọa độ vào nhật ký.
   - Viền đen 1 px, liền, không cụm 2 × 2. Chỗ hai mảng tối chạm nhau thì dùng màu tối của chất liệu, không dùng thêm viền.
   - Chỉ dùng 18 màu của bảng T08, không thêm màu. Tô màu bằng render-clip / bảng chung, không lượng tử riêng từng khung.
   - Không tách mảnh: cả hình là một vùng liền 4 hướng, không có hạt rời.
   - Không thay đổi màu của cùng một mảng giữa hai khung liền nhau nếu mảng đó không xoay (tránh nhấp nháy).
4. **Tự kiểm trước khi bàn giao** (bắt buộc, chưa qua thì sửa tiếp, tối đa 3 vòng sửa mỗi clip):

   ```
   python -I docs/tasks/T09/gate.py run  <run-sheet.png>  --palette <T08 jump-68F97E sheet> --json out/review/balanced-knight-02/run-gate.json
   python -I docs/tasks/T09/gate.py jump <jump-sheet.png> --palette <T08 jump-68F97E sheet> --json out/review/balanced-knight-02/jump-gate.json
   ```

   Sheet: 64 × 64 mỗi ô, xếp ngang trái sang phải, như `Sau-khi-cham/*.png` của T08. Script chỉ cần Pillow và NumPy.
   Codex chạy được (không mở tiến trình con).

5. Xuất PNG từng khung, sheet và GIF vào `.cache/sprites/balanced-knight-02/` và `out/review/balanced-knight-02/`.
   Thêm GIF so sánh T08-C và T09 cạnh nhau. Không xem hay dùng ảnh Warrior. Đặt task `waiting-owner`.

## Cổng của `gate.py` (đều phải PASS)

Mức T08-C ghi trong ngoặc để thấy cần sửa bao nhiêu.

| Mã | Luật | T08-C |
|---|---|---|
| G1 | 0 màu ngoài bảng tham chiếu | 0 ✓ |
| G2 | lone px trung bình ≤ 8,0 % | 9,81 / 9,66 ✗ |
| G3 | lone px khung tệ nhất ≤ 9,0 % | 10,12 / 10,55 ✗ |
| G4 | mép ngoài 100 % màu viền | ✓ |
| G5 | không hạt rời | ✓ |
| G6 | cụm viền 2 × 2 mỗi khung ≤ dáng đứng + 4 (= 19) | max 21 / 20 ✗ |
| G7 | số màu mỗi khung lệch trung vị ≤ 3 | ✓ |
| G8 | ≥ 70 % pixel đổi giữa hai khung liền | ✓ |
| R2 | nghiêng TB ≥ 12 px (0,25 H) | 8,3 ✗ |
| R3 | đầu dao động ≥ 5 px, thấp nhất ở khung 2 hoặc 6 | 3 ✗ |
| R4 | ≥ 2/8 khung cả hai chân cách đất ≥ 2 px | 2 ✓ |
| R5 | cao TB ≤ 0,92 H | 0,957 ✗ |
| R5b | bề rộng dao động ≥ 25 % | 11 % ✗ |
| R9 | nửa sau không chép nửa đầu | ✓ |
| J1 | nén khi bật: đầu hạ ≥ 7 px ở khung 2–3 | 12 ✓ |
| J2 | đỉnh (khung 6): chân cách đất ≥ 16 px | 19 ✓ |
| J3 | đáp: đầu hạ ≥ 5 px ở khung 9–10 | 10 ✓ |
| J6 | chân sau co ở khung 6–9: x mắt − điểm thấp xa nhất phía sau ≤ 14 px | 19–27 ✗ |

H = 47 px (dáng đứng). Đây là kiểm tra kỹ thuật, chủ dự án vẫn là người chấm đẹp/xấu. Agent không tự chấm điểm mỹ thuật.

## Bàn giao

Ghi LOG theo AGENTS.md, kèm kết quả `gate.py` thật (PASS/FAIL từng mã), danh sách lone px giữ lại có lý do, và số vòng sửa.
Chủ dự án xem GIF trên trang chấm (không chấm mù).
