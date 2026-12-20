# Bài học khi vẽ và chấm sprite

Tổng hợp từ các vòng Owner tự chấm (chỉ giữ điều còn dùng được khi vẽ tay hoặc xem duyệt):

- **Vẽ tay thắng chỉnh luật:** sửa tham số bằng thuật toán không tạo cảm giác vẽ tay.
- **Đừng chạy theo số đo của ảnh mẫu:** khớp độ đặc hay tỉ lệ lấp đầy không làm sprite đẹp hơn.
- **Chỉnh nhỏ không thấy được ở cỡ 1x:** thay đổi phải nhìn rõ trong dải hình 1x mới có ý nghĩa.
- **Sửa chuyển động trước, sửa sắc độ sau:** chỉ đổi sáng tối khi động tác chưa ổn gần như không tạo khác biệt.
- **Chạy cần thân ổn định:** thân chỉ nhấp nhô 0–1 px (tối đa 2 px); sức sống đặt ở tay, chân, lông mũ và vạt áo.
- **Đòn chém dùng vệt quét mỏng và đứt đoạn:** thắng vệt đặc và thắng kiểu giữ tư thế quá lâu.
- **Đòn đánh người chơi không lấy đà lâu:** bỏ lấy đà hoặc chỉ một frame ≤ 50 ms.
- **Vẽ không đè lên pose cứng của rig:** phác dáng theo bước (bóng dáng toàn bộ frame → 3 mảng sáng tối → viền và chi tiết) cho kết quả tốt nhất.
- **Đừng lạm dụng bóng loáng:** quá nhiều highlight và trung gian trông rối hơn hình dáng gọn, ít điểm sáng.
- **Tránh mảng tối nặng làm nền:** tỉ lệ vùng tối cao (0.44–0.59) khiến nhân vật xỉn và khó đọc; giữ vùng tối ở mức thấp vừa phải.
- **Tránh nhấp nháy và chi tiết vụn:** nhấp nháy được nhận ra bằng mắt thường, không phải bằng chỉ số đo.
- **Kiểm tra kỹ tỉ lệ nhân vật:** đây là lỗi hay bị chấm lại nhất ở các bản chạy tự vẽ.
- **Giữ chuyển động phụ và biên độ đủ rõ:** tránh để phần thân giữa đứng yên giống hệt qua nhiều frame, tránh idle quá tĩnh hoặc tầm chém ngắn.
- **Xem mẫu gốc không đảm bảo vẽ đẹp hơn:** đừng mặc định nhìn ảnh tham chiếu sẽ tự nâng chất lượng.
- **Hai bản vẽ cùng phương pháp vẫn lệch nhiều:** muốn đánh giá một cách làm phải thử ít nhất hai bản, không dựa vào một mẫu.
- **Chênh lệch nhỏ rất dễ lật ý:** các cặp sát nút thường đổi kết quả khi xem lại, nên coi cách biệt 1 phiếu là hòa.
