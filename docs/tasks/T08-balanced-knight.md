# T08 · Balanced Knight

[Kế hoạch đã duyệt](https://chatgpt.com/space/page_9e64f90079888191a3ed9fa694922f3b). Chủ dự án chọn nhiệm vụ này độc lập với T04, T06 và T07.

So sánh một nhân vật mới cao 44–48 px nhìn ngang, cùng mẫu, tỷ lệ, màu, mốc chân và nhịp trong từng động tác. Dựng độc lập bằng 2D, video người thật và Blender. Chỉ một lần tạo mẫu chung bằng ImageGen tích hợp. Không dùng Antigravity, mô hình cục bộ, API trả phí hay ảnh Warrior.

1. Kiểm tra phim thật, nguồn sử dụng và Blender. Ghi rõ đầu vào còn thiếu.
2. Khóa mẫu, bảng màu, hệ tọa độ và lịch phát. Run lặp 8 × 80 ms. Jump phát một lần 100, 100, 60, 70, 90, 100, 80, 60, 100, 140 ms.
3. Lưu ba bộ mốc, khung hình, tệp Blender và nhật ký. Tối đa một lượt sửa mỹ thuật 15 phút mỗi clip.
4. Xác minh 54 PNG, sáu GIF và sáu sheet tại 1×. Giữ tệp cục bộ trong `.cache/sprites/balanced-knight-01/` và `out/review/balanced-knight-01/`.
5. Chủ dự án xem ba cặp mỗi động tác, đổi bên, chấm riêng chuyển động và tổng thể. Giữ nguyên phiếu trống đến khi chủ dự án quyết định.

## Bàn giao cục bộ · 13/12/2026

Mở `out/review/balanced-knight-01/DOC-TRUOC.md`, xem 01–12 ở 100% trong `01-Xem-truoc`. Ghi T (trái), P (phải) hoặc H (hòa) vào `PHIEU.csv` theo thứ tự chuyển động rồi tổng thể. Có thể gửi 12 cặp ký tự trong chat. Jump chỉ chạy một lần. Mở lại để xem từ đầu. Đợi chấm xong mới xem sheet hoặc báo cáo.

Đã kiểm 54 PNG với GIF và sheet, 108 hình ghép, 198 mốc Blender. Có sai lệch mắt cá khi giả định nền dịch 6 px mỗi khung Run. Có khớp khuất trong phim và thay đổi vị trí vẽ chân xa tối đa 3 px để tách dáng. Báo cáo tại `BAO-CAO-KY-THUAT.md` trong thư mục duyệt. Tất cả hình và khóa chỉ lưu cục bộ, không có trong bản clone Git.

Sau khi nhận đủ phiếu mới đọc `.cache/sprites/balanced-knight-01/blind-key.json` và `NHAT-KY.md`. Đối chiếu hai lượt đổi bên cho từng tiêu chí. Chỉ ghi ưu tiên khi cùng bản được chọn cả hai lần. Hai lần hòa ghi hòa, còn lại chưa phân định. Giữ riêng Run và Jump, giữ nguyên vòng đối đầu nếu có. Chưa có quyết định mỹ thuật hoặc tích hợp game.

## Kết quả · 13/12/2026

Chủ dự án chấm qua trang GIF có ghi nguồn (bỏ vòng mù), chuyển động / tổng thể: A (2D) run 3/3, jump 3/3; B (phim) run 3/3, jump 2/2;
C (Blender) run 4/4, jump 3/3. Ghi chú: jump A và C "chân sau nên co lại". Quyết định: giữ Blender. Việc tiếp theo ở [T09](T09-balanced-knight-blender-fix.md).
