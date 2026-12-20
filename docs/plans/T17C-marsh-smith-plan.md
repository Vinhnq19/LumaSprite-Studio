# T17C · Nhân vật khác dáng Ranger: thợ rèn đầm

Trạng thái: **đã đóng, Owner duyệt ba clip bản 2 ngày 20/12/2026**. Owner trả lời phỏng vấn ngày 20/12/2026.

## Owner đã chốt

| Mục | Chốt |
|---|---|
| Nhân vật | Thợ rèn đầm: thấp đậm, vai rộng, chân ngắn, tạp dề da, búa đeo lưng |
| Cách dựng | Concept do Antigravity tạo, pixel hóa qua `sprite-pipeline`, sửa trên lưới. Thay luật "không dùng model tạo ảnh" của T17 cho riêng task này |
| Người làm | Neon làm toàn bộ phần sáng tạo: thiết kế, ảnh, nhóm màu, sửa lưới, tư thế. Claude chỉ chạy lệnh, đo, kiểm và báo cáo, không sửa pixel |
| Mốc duyệt | Duyệt hình đứng yên trước, rồi mới làm chuyển động |
| Kết quả | Idle, Run, Jump và trang duyệt. Không đưa vào Unity |

## Kích thước

Người lớn chuẩn của dự án cao 56 px. Nhân vật này thấp đậm nên cao **48 px** từ đỉnh đầu tới đế, đầu khoảng 1/3, mặt từ lông mày tới miệng ít nhất 8 px, vai rộng khoảng 26–30 px. Nhìn ngang, quay phải. Bảng màu Mistfen.

## Các bước

1. **T17C1 · Hình.** Neon viết ba hướng thiết kế A/B/C. Antigravity tạo mỗi hướng một ảnh. Claude chạy Forge lấy master, đặt cạnh ông lái đò và Ranger ở 1× và phóng to (bản có Ranger chỉ giữ cục bộ), đo số màu, pixel lẻ, tỉ lệ. **Dừng: Owner chọn một hướng và ghi điều muốn sửa.**
2. **T17C2 · Bản tĩnh.** Neon nhóm màu và sửa lưới hướng đã chọn. Claude đo theo bảng chuẩn của `sprite-pipeline`.
3. **T17C3 · Chuyển động.** Idle, Run, Jump. Một bảng màu, cùng canvas và pivot. Claude đo nhiễu, trượt chân, lề canvas, mảnh rời. Trang duyệt có GIF và đặt cạnh Ranger. **Dừng: Owner duyệt.**

**Đã làm (T17C1), Owner chọn hướng A ngày 20/12/2026**

- Trang chọn: `out/review/t17c/chon-hinh.png`. Tệp làm việc ở `.cache/t17c/` (`a`, `b`, `c`), không commit.
- Cả ba master sạch, ô đều 8 px, cao 104–108 hàng. Forge từ chối vì sát ngưỡng ô, nên dùng `npc_master.py` của T16E.

| Hướng | Cỡ ở 48 px | Màu | Pixel lẻ | Lệch đề bài |
|---|---|---|---|---|
| A đầu trọc, râu vuông | 28×48 | 13 | 2,84% | Búa cầm ngang hông, không đeo lưng (thiết kế của Neon) |
| B mũ len, ria mép | 25×48 | 9 | 2,41% | Không |
| C mũ trùm, găng, túi hông | 27×48 | 12 | 3,38% | Mũ trùm xanh gần với Ranger hơn hai hướng kia |

- **Chưa đạt chuẩn tỉ lệ, cả ba:** đầu khoảng 1/5 chiều cao thay vì 1/3, mặt từ lông mày tới miệng khoảng 5 px ở cỡ 48 trong khi chuẩn tối thiểu là 8. Vì vậy mắt mất khi thu nhỏ. Theo `sprite-pipeline` phải tạo lại concept của hướng được chọn với đầu to hơn, không phóng riêng cái đầu.
- Neon: hai lượt chữ (293 và 519 giây), ba ảnh trong khoảng 3 phút, 0 lượt lỗi, 0 lần trả lại. Hạn mức Gemini từ 18% xuống 14% tuần. Claude không sửa pixel nào.

**Đã làm (T17C2, T17C3), chờ Owner duyệt**

- Trang duyệt: `out/review/t17c/index.html` (có Ranger, chỉ giữ trên máy). Bản xem nhanh không có Ranger: `out/review/t17c/tho-ren.gif`. Khung hình ở `.cache/t17c/anim/`.
- Concept đầu to: Antigravity hết hạn mức tạo ảnh, nên Owner cho Codex tạo đúng một ảnh bằng nguyên prompt của Neon.
- Bản tĩnh: 36×48 px, 14 màu, pixel lẻ 1,24%, viền kín. Đầu 19 px (chuẩn 1/3 chiều cao là 16), mặt 9 px, mắt 3 px.
- Chuyển động ghép từ mảnh: Neon vẽ thân, sáu thế tay, tám thế chân bằng chữ, rồi đặt vị trí từng khung. `compose.py` và `build.py` chỉ ghép và đo.

| Clip | Khung | Dài | Pixel lẻ cao nhất | Lề trái, trên, phải (canvas 64×64, pivot 32, 58) |
|---|---|---|---|---|
| Idle | 6 | 1.360 ms | 1,2% | 15, 9, 13 |
| Run | 8 | 640 ms | 2,2% | 11, 9, 6 |
| Jump | 8 | 740 ms | 3,3% | 10, 7, 5 |

- Không khung nào có mảnh rời hay trùng khung trước. Chân trụ lùi đều 5 px mỗi khung, ứng với 62,5 px/giây; Ranger chạy 100 px/giây.
- Còn lại: 10 trong 22 khung hở viền 1–3 px dưới râu. Chưa có bảng màu đêm cho nhân vật này.
- Neon: tám lượt chữ, một lượt hết 15 phút không trả gì (bản Orchestrator), hai lượt trả lại để sửa. Bản nhẹ và vừa trả lời trong 33 tới 226 giây. Hạn mức Gemini từ 14% xuống 10% tuần, cả task dùng 8%.
- Claude đụng vào hình một lần: ghép lại nửa mặt của bản render gốc sau khi Neon viết lệch cột. Không vẽ pixel mới.

### Vòng sửa theo góp ý của Owner (20/12/2026)

Owner yêu cầu: thân bỏ viền vuông vức, mắt bớt một pixel trắng, tay chân chạy và nhảy mượt hơn, tay lúc nhảy không được như sắp rời thân. Cách cũ đổi qua lại 3–4 mảnh tay chân vẽ rời nên bị giật.

- Neon vẽ lại thân (`anim/body.txt`, 24×23, không có viền trong mảnh) và viết `rig.py`: tay chân dựng theo khớp vai, khuỷu, hông, gối, viền vẽ quanh cả người sau cùng. `build2.py` dựng khung và đo.
- Idle 8 khung/1.360 ms, Run 10 khung/640 ms, Jump 10 khung/740 ms. 0 pixel hở viền, 0 mảnh rời, 0 khung trùng, pixel lẻ cao nhất 3,1%, 14 màu. Chân chạm sàn lùi đều 4 px mỗi khung (62,5 px/s).
- Năm lượt gọi Neon, 27–155 giây mỗi lượt. Lỗi đề bài của Claude: ghi chân dài 15 px trong khi hông cách cổ chân 8 px, phải trả lại một vòng. Claude bỏ một pixel trắng ở mắt theo đúng lời Owner.
- Bản cũ giữ ở `.cache/t17c/v1/`.
- **Owner duyệt bản này và đóng T17C.** Mã và mảnh vẽ ở `docs/tasks/T17C/`, dựng lại đúng từng pixel bằng `build.py`. Theo lời Owner, thợ rèn đã lên Kệ Mẫu (`smith-64-side`) và README. Chưa đưa vào Unity, chưa có màu đêm.
- Bài học: mục 8 của skill `sprite-pipeline` và bốn dòng cuối bảng `docs/lessons/animation.md`.

## Giao Neon

- Việc chữ và lưới qua `agy_task.py write`, mỗi gói 1–4 tệp, `--max-tools` thấp, đề bài nói rõ ghi tệp ngay. Ảnh gọi `agy` trực tiếp, mỗi lượt một ảnh.
- Xem `quota.py` trước mỗi lượt. Đầu task Gemini còn 18% tuần. Cạn 5 giờ thì chờ, cạn tuần thì chuyển Codex Sol và ghi LOG. Báo hết hạn mức thì dừng, không gọi lặp.
- Không gửi ảnh Ranger, Warrior hay bản chơi cho Neon. Ảnh tham chiếu duy nhất là ông lái đò, do Antigravity và dự án tự làm.
- Claude không chấm hình, chỉ báo số đo và lỗi kỹ thuật. Owner là người duyệt.

## Đo để báo cáo

Số lượt gọi Neon, thời gian, hạn mức, số lỗi Claude trả lại, số chỗ Claude phải tự sửa (mục tiêu 0). Ghi riêng, không gộp với điểm môi trường T17B.
