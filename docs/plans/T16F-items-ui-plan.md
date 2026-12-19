# T16F · Vật phẩm và giao diện game Mistfen

Trạng thái: **Owner đã duyệt plan** (19/12/2026), cả năm mục làm theo cột Đề xuất. Owner chọn **kiểu A** (ván gỗ bạc buộc dây thừng). T16F1 đã vẽ đủ bộ, **chờ Owner duyệt hình** trước khi làm T16F2.

## Mục tiêu

Trong bản chơi Mistfen: lại gần ông lái đò bấm E thì hiện khung thoại thật có chân dung và chữ tiếng Việt. Mở rương thì nhận vật phẩm, vật phẩm bay vào túi đồ, HUD cập nhật số lượng. Mọi hình làm và sửa được trong Studio, đổi tên hay thay phiên bản không làm đứt liên kết trong Unity.

## Owner cần chốt

| Mục | Đề xuất | Lựa chọn khác |
|---|---|---|
| Phong cách giao diện | Khung gỗ bạc và dây thừng, cùng vật liệu với nhà sàn. Làm ba ảnh mẫu cả màn hình (thoại, túi đồ, HUD) để chọn | Khung tối phẳng, ít trang trí, dễ đọc hơn nhưng ít bản sắc |
| Phông chữ | Vẽ phông pixel riêng của dự án, đủ dấu tiếng Việt | Dùng phông có sẵn giấy phép OFL rồi chuyển thành phông pixel. Nhanh hơn, dấu có thể bị dính ở cỡ nhỏ |
| Vật phẩm đầu tiên | Chìa khóa, lọ thuốc, đồng xu theo roadmap | Thêm cá đầm lầy và dầu đèn để hợp với ông lái đò |
| Túi đồ | 12 ô, mở bằng phím I, chọn ô bằng phím mũi tên | Chỉ có thanh nhanh 4 ô, chưa có túi |
| Nội dung thoại | Ba đến bốn câu do Owner duyệt, bấm E sang câu | Giữ một câu như hiện tại |

## Đã có, dùng lại

- Loại asset `item` và `ui` trong Production (`src/studio/production.ts`), xuất như đạo cụ.
- Trạng thái của rương có sẵn `full` và `empty`. `LumaStateProp.Interacted` báo khi bấm.
- `LumaActor` có hành động Talk và sự kiện theo khung. `MarshBoot` đang giữ câu thoại tạm, sẽ thay.
- Bảng màu ngày và đêm, cùng công thức `scripts/mistfen-night.ts`.

## Việc cần làm

**T16F1 · Hình (dừng ở mốc Owner duyệt hình)**
1. Ba ảnh mẫu cả màn hình 320×208. Owner chọn một. Đã dựng ba kiểu cùng vật liệu gỗ bạc và dây thừng, mỗi kiểu ba màn hình: **A** khung ván dày buộc dây ở góc, **B** biển gỗ sáng treo dây (thoại nằm phía trên), **C** viền dây thừng mảnh.
2. Vẽ khung 9 mảnh, ô đồ, ô đang chọn, thanh máu, con trỏ, tooltip.
3. Vật phẩm: mỗi món hai hình, một hình ngoài cảnh và một icon riêng. Không thu nhỏ hình ngoài cảnh thành icon.
4. Chân dung ông lái đò, hai nét mặt (thường và nói).
5. Phông có đủ chữ tiếng Việt, kể cả chữ hai dấu như ế, ộ, ữ.

**T16F2 · Studio**
1. Asset `ui` có bốn lề 9 mảnh. Bản xem co giãn khung ở nhiều cỡ.
2. Phông là một asset: mỗi ký tự có ô và bề rộng riêng. Bản xem gõ thử một câu.
3. Vật phẩm nối hình ngoài cảnh với icon bằng ID, dùng cùng cơ chế phụ thuộc như phụ kiện của nhân vật.
4. Gói Unity mang theo lề, phông và cặp vật phẩm. Dự án và gói cũ không đổi một byte.

**T16F3 · Unity**
1. Bộ nhập dựng Sprite có viền 9 mảnh, phông và dữ liệu vật phẩm. Nhập lại giữ GUID.
2. Khung thoại chạy chữ từng ký tự, tự xuống dòng, bấm E sang câu.
3. Rương phát vật phẩm đúng một lần. Túi đồ và HUD cập nhật theo.
4. Bản chơi `run-marsh.ps1` thêm chế độ T16F. Dừng ở mốc Owner chơi thử.

## Kiểm chứng

- Khung co từ nhỏ nhất tới cả màn hình: góc giữ nguyên pixel, cạnh không hở, so với bản xem Studio lệch 0 pixel.
- Chữ: đủ 134 chữ có dấu thường và hoa của tiếng Việt, câu dài nhất không tràn khung, dấu không đè dòng trên.
- Icon xem ở 1× cạnh hình ngoài cảnh. Số lượng 1, 9, 99 đều đọc được.
- Rương mở 100 lần liên tiếp, đặt lại, đổi đêm giữa chừng: mỗi lần mở chỉ phát một lần.
- Đổi tên, thay phiên bản rồi nhập lại: liên kết vật phẩm, icon và phông giữ nguyên.
- Hồi quy Unity T16D, T16E và toàn bộ test Node, giao diện.

## Ngoài phạm vi

Cửa hàng, nhiệm vụ, chế đồ, thoại rẽ nhánh, lưu game. Hiệu ứng nhặt đồ và âm thanh thuộc T16G.

## Sau T16F

1. **T16G · Hiệu ứng và âm thanh:** bụi chân, nước bắn, tia trúng đòn, tiếng bước, dựa trên sự kiện theo khung đã có.
2. **T17 · Lắp màn chơi hai màn hình:** ghép mọi thứ từ T16B tới T16G thành một đoạn chơi trọn vẹn, rồi thử dựng khu vực thứ hai từ cùng bộ asset.
3. **T18 · Đóng gói:** hướng dẫn, bộ asset mẫu và quyết định giấy phép công khai.

Hai việc nhỏ có thể chen vào: công cụ đặt điểm và hộp của nhân vật ngay trong Xưởng Vẽ, và mở cả cảnh Mistfen thành một dự án mẫu trong Studio.
