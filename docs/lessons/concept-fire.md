# Concept lửa

Phần chỉ dùng cho nhân vật và hiệu ứng có lửa: bộ The Emberwatch và kiếm sĩ mồi lửa. Luật chung cho mọi nhân vật nằm ở [animation.md](animation.md), luật 8 hướng ở [topdown.md](topdown.md).

- Mã [N…], [R…] trỏ sang [animation-sources.md](animation-sources.md). **[Đ]** là số đo được, **[S]** là suy luận, chưa thử.
- Màu, câu chuyện và danh sách nhân vật: `D:\Emberwatch\THIET-KE.md`, ngoài repo.

## 1. Vẽ lửa

Nghĩ từng hạt: sinh ra, đi, nhỏ dần, tắt. Khói, nổ, bụi và cách làm vòng lặp xem mục 6 của [animation.md](animation.md).

| Loại | Hình và chuyển động | Màu | Nhịp |
|---|---|---|---|
| Ngọn lửa | Gốc đổi dáng nhưng **giữ khối lượng**; mảnh tách ra ở ngọn, thuôn nhọn. Nhanh nhất ở giữa đường | Sáng ở gốc, sẫm dần lên ngọn | Đợt mới sau mỗi 2–3 khung [N46] |
| Than hồng | Chỉ nhấp nháy, nhích 1 px | Đổi một bậc | Chậm, lệch nhau |
| Tia lửa | Một vệt dài, ngắn lại còn 1 px, chạm đất nảy một lần | Đầu sáng, đuôi sẫm | Nhanh |

- **Mép lửa chỉ đi lên.** Khung sau thấp hơn khung trước thì mắt mất dấu. Riêng gốc lửa được đổi tự do [N47].
- **Không cho mảng lửa biến mất đột ngột.** Cho nó sống thêm một khung nhỏ hơn [N47].
- **Khói từ lửa** chậm hơn lửa rõ rệt, sáng ở mặt gần lửa [N47].
- **Nổ lửa:** lửa tắt nhanh, khói tắt chậm [N46].

**Đã làm ở v26:** than trên tóc và kiếm có bốn mức sáng, đổi theo khung (`ember`); khi gục thì yếu dần rồi tắt ở khung cuối, sau cả đầu. Vệt chém lấy màu nóng của kiếm.

**Áp cho kiếm sĩ** [S], chưa thử:

- Lửa trên tóc cao vài pixel: gốc đứng yên theo tóc, mỗi lúc chỉ một mảnh tách ra. Mảnh rời đi ngược chiều chạy.
- `ember-burst`: khung tối, khung sáng, tia nhọn, rồi lửa tắt trước tro. Tàn than còn lại sau khi lửa hết.
- `dash-dust`: nằm lại chỗ đạp, không trượt theo người.

## 2. Kiếm sĩ mồi lửa: từng clip

**Chủ dự án chốt cả bộ ở v26 ngày 24/12/2026.** Hồ sơ ở `D:\Emberwatch\art\ember-swordsman\v26`. Các bản cũ đã vào Thùng rác. Cột cuối ghi bản mà clip đạt dáng hiện tại.

| Clip | Nhịp (ms) | Điều cần giữ | Từ bản |
|---|---|---|---|
| `walk` | (70, 60, 70) × 4 = 800 | Nhún 1 px, đầu không lắc ngang, phần rời trễ một khung | v16 |
| `run` | 60 × 8 = 480 | Nhún 2 px, đầu đi cùng thân, tóc có quán tính | v19 |
| `hurt` | 100, 50, 50, 100, 50 = 350 | Dáng mạnh nhất ở khung 0, khung cuối còn thấp | v19 |
| `dash` | 50, 50, 100, 50, 100, 50, 50 = 450 | Đi ngay từ khung 0, cú hãm giữ 100 ms, bụi và vệt gió | v19 |
| `attack1` | 50, 90, 40, **50**, 90, 90, 60, 50, 50 = 570 | Hai chân dang 31 px, ngực và hông vặn ngược khi lấy đà, tiến 16 px | v22 |
| `attack2` | 50, 70, 40, **50**, 90, 80, 60, 50, 50 = 540 | Như trên, đổi chân trước; tiến 18 px | v22 |
| `attack3` (mặc định) | 60, 160, 80, 140, 80, **50**, 140, 120, 90, 70, 60, 60 = 1110 | Hai tay, co một gối, kiếm ngả ra sau đầu ở đỉnh rồi mới bổ; bay 300 ms, tiến 36 px | v26 |
| `attack3_onehand` | 60, 160, 90, 120, 90, **50**, 140, 120, 90, 70, 60, 60 = 1110 | Một tay, hai chân xoạc khi bay. Cùng khung chạm và quãng tiến nên thay thẳng được | v22 |
| `death` | 80, 90, 60, 110, 170, 170, 200, 70, 90, 180, 260, 500 = 1980 | Cắm kiếm, bám kiếm lịm dần, đổ, nằm đất; kiếm đứng yên và tắt sau cùng. Không quỳ, không gượng dậy | v24 |
| `idle` | 120 × 8, hai khung 110 = 940 | Chân không đổi pixel nào | v16 |

Số in đậm là khung chạm. Ba đòn chạm ở 32%, 30% và 47% tổng thời lượng [Đ].

**Còn muốn thử** [S]:

- **`idle`:** thở chậm hơn, 240, 120, 120, 120, 240, 120, 120, 120 = 1200 ms, giữ ở hai đầu.
- **Phần rời của đòn đánh:** vạt áo `attack1` theo khung 0–8 là 0, trước 1, sau 2, sau 2, trước 1, 0, trước 1, trước 1, 0; tóc cùng nhịp, tối đa 3 px. `attack2` văng ngược chiều xoay hông rồi theo chiều chém. `attack3`: bật lên thì rủ xuống 2, rơi thì hất lên 1–2, khung 6 rủ xuống 1, khung 7 về chỗ nghỉ.

Ràng buộc khi xuất: ô 160 px, rộng tối đa 2048 px, tức 12 ô mỗi hàng. Đòn đánh xuất ở 20 fps: ở 16 fps, khung 40 và 90 ms cùng thành một ô nên mất tương phản. Vì vậy `attack3` tách tại khung chạm và `death` tách tại lúc đổ, mỗi clip hai tệp nối liền. `PLAN` trong `tools/unity_sheets.py` phải khớp số khung mới.

## 3. Câu hỏi còn mở

1. `idle`: có muốn thở chậm hơn không?
2. Hướng S và N: cho thử ủng to nhỏ, sáng tối và mặt xoay 1 px không? Phần khó đọc nhất của đòn đánh đã giải bằng cách dang chân sang hai bên.
