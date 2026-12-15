# T13 · Forest Ranger và chuyển trạng thái (gồm T12)
Giữ Idle R4, Run R2 và hai Hurt. Dựng Jump, Attack, Crouch, Dash, Slide, Death qua Blender và lưới. Kiểm trên Knight và Ranger các đoạn Idle → Run → Idle, Run → Jump → Fall → Run, Run → Hurt → Idle, Idle → Attack → Idle. Nền gameplay mô phỏng, xem từng khung và tốc độ thật. Ghi QA và dừng chờ chủ dự án.

## Bàn giao · 15/12/2026

- Mở `out/review/forest-ranger-new/t13/index.html`. Bắt đầu với Run → Jump → Fall → Run. Dùng nút Đến chỗ chuyển, bật tắt khung nối, thử hai bản Hurt. Dừng và ghi số khung trước khi gửi T13-owner.json. Chưa duyệt các clip mới hay chuyển động nối. Chỉ Ranger có khung nối mới, Knight là đối chứng nguyên bản.
- Nguồn trong `.cache/sprites/forest-ranger-new/t13`. Chuyển sáu track bằng retarget-motion.ts vào auto, chỉnh qua keys.mjs và dựng Blender lượt 1. Crouch chạm y59, vệt Attack có mảnh rời và N3 trượt. adjust.mjs sửa gối, tay và thêm Links, dựng lại ở adjusted với motion-scene.py build và project. Lưới v2 trượt N1 ở Attack khung 6 (18,38%). render.mjs final giảm số dải màu cung sáng. Lưu v1 và v2. Sáu clip cuối và Links đạt G0 N1–N4, dùng ô 64, riêng Attack dịch ngang 16 px trên ô 96 sau khi chiếu. Không áp ngưỡng tỉ lệ Knight cho Ranger.
- Thứ tự Links theo chỉ số từ 0 gồm lấy đà 0–1, hãm 2–3, vào Jump 4, về Run 5, vào Hurt 6, thoát Hurt 7, vào Attack 8, thoát Attack 9. Tư thế 8 hạ người nên bước dịch đầu cực đại tăng 1,41 → 2,24 px. Bảy chỗ còn lại giảm trên bản Hurt chỉnh tay. Không suy ra mức duyệt mỹ thuật.
- Sau pack-motion.ts, check-motion.py và pixel-harmony to-grid/from-grid (back.png trong final theo clip), chạy node .cache/sprites/forest-ranger-new/t13/sequences.mjs và python -I -B docs/tasks/T13.py. Script đọc nguồn Studio cục bộ, ghi QA và trang duyệt. T13-view.html chỉ là mẫu. Gói xem và nguồn chỉnh sửa `out/review/forest-ranger-new/T13-Ranger-review.zip` có 317 tệp kèm danh mục, SHA-256 81d48fc038242ec0388b7ea4133fe85f12088ddb9ca0c7d55000de37e0ec77d1. Mở review/index.html sau giải nén. Để dựng lại cần checkout Studio và cache bên trên.
- Nền cuộn Canvas, không chạy Unity. Ở 100 px/s độ lệch mắt cá theo x sau bù dịch nền tại 4→5 và 8→1 là 0/0 px Ranger, 2/3 px Knight. Chưa đo trượt toàn chu kỳ. Giữ nguyên ngoại lệ lịch sử T11.

## Chốt ngày 15/12/2026

T13-owner.json có SHA-256 2D4C7DFFAE6FB8E83926E6A10D45DCB0AAA983F945B9181A79C72E45B56ED9BE. Khớp đủ 20 sheet. Chủ dự án duyệt Jump, Attack, Crouch, Dash, Slide, Death và chuyển trạng thái để làm tiếp. Hurt ngang nhau, không có khung đánh dấu. Ghi chú “Tạm ổn. Sau này sẽ cải thiện thêm”. Giữ hai Hurt và ngoại lệ lịch sử. Chưa nghiệm thu gameplay Unity.
