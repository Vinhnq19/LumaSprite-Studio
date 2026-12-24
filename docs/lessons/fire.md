# Vẽ lửa

Dùng cho mọi nhân vật và hiệu ứng có lửa. Luật chung cho mọi nhân vật nằm ở [animation.md](animation.md), luật 8 hướng ở [topdown.md](topdown.md).

- Mã [N…], [R…] trỏ sang [animation-sources.md](animation-sources.md).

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
- **Than trên tóc, vũ khí:** bốn mức sáng, đổi theo khung; khi nhân vật gục thì yếu dần rồi tắt ở khung cuối.
- **Vệt chém có lửa** lấy đúng các màu nóng của vũ khí.
