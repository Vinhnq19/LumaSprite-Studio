# T16F · Vật phẩm và giao diện game Mistfen

Trạng thái: **Owner đã duyệt plan** (19/12/2026), cả năm mục làm theo cột Đề xuất. Owner chọn **kiểu A** (ván gỗ bạc buộc dây thừng) và đã duyệt hình. T16F1, T16F2, T16F3 xong. **Đã đóng 19/12/2026** sau khi Owner chơi thử `.cache/t16f/play/LumaMarsh.exe`.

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

**Chốt cùng lúc duyệt hình (19/12/2026), theo đề xuất:**
- Đồng xu vẫn sáng ban đêm, vì dùng hai màu vàng của đèn. Chìa khóa và lọ thuốc tối theo cảnh.
- Chìa khóa nằm trong rương và dùng để mở bến đò, nên chú thích của nó là "Mở bến đò. Dùng một lần." (ảnh mẫu còn ghi câu cũ).
- Bốn câu thoại của ông lái đò, bấm E sang câu:
  1. "Sương xuống rồi. Muốn qua đầm thì cậu lấy chìa khóa bến trong rương kia đã."
  2. "Đừng đứng sát mép nước. Cóc đầm đói bụng từ chiều rồi đấy."
  3. "Lọ thuốc đỏ trên sàn, cậu cứ cầm lấy mà phòng thân."
  4. "Có chìa khóa rồi thì đợi tôi thắp đèn, ta đi."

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

Đã làm (T16F2), những điều T16F3 cần biết:
- Khung: `metadata.slice` có bốn lề tính bằng pixel. Quy tắc lát nằm ở `nineSlice` trong `src/studio/ui-assets.ts`: góc giữ nguyên, cạnh và lòng **lặp lại** từ trái và từ trên (kiểu Tiled của Unity, không kéo giãn). Hình khung gồm cả lề trong suốt cho đầu dây: 3 px ở khung lớn, 1 px ở khung nhỏ.
- Phông: `metadata.font`, mỗi khung hình là một ký tự. `layoutText` cùng file là quy tắc xuống dòng. Dấu của ấ, ế, ố được nhô 1 px sang ô sau.
- Vật phẩm: `iconId` trên dòng sản xuất. Icon là asset loại `ui`, phải được duyệt, và tự đi theo vật phẩm vào gói. Không ghim phiên bản riêng như phụ kiện, vì cả hai đều phải được duyệt khi xuất.
- Gói Unity: mỗi dòng `props` có thêm `slice`, `font` (theo tên khung xuất), `icon` (mã của icon), `unlit`.
- `unlit` nghĩa là không có sheet đêm. Asset loại `ui` không đặt trong cảnh luôn như vậy trong gói có đêm. Đây là ngoại lệ duy nhất của quy tắc "gói cũ không đổi": gói đêm nào từng có asset `ui` ngoài cảnh sẽ mất bản tối của nó. Các bản nháp Mistfen cũ không có trường hợp này.
- Dựng lại bản nháp: `node scripts/mistfen-ui.ts` (đọc `.cache/t16f/final/`, ghi dự án mới vào `.cache/t16f/draft-*`, gói vào `.cache/t16f/unity-in/`).

**T16F3 · Unity**
1. Bộ nhập dựng Sprite có viền 9 mảnh, phông và dữ liệu vật phẩm. Nhập lại giữ GUID.
2. Khung thoại chạy chữ từng ký tự, tự xuống dòng, bấm E sang câu.
3. Rương phát vật phẩm đúng một lần. Túi đồ và HUD cập nhật theo.
4. Bản chơi `run-marsh.ps1` thêm chế độ T16F. Dừng ở mốc Owner chơi thử.

Đã làm (T16F3):
- Bộ nhập: viền 9 mảnh trên Sprite (ảnh có viền từ Studio mang nhãn asset `LumaSlice`, nhãn này dành riêng cho bộ nhập: Studio bỏ lề thì viền và nhãn cùng mất), `Fonts/<id>.asset` (`LumaFont`), `Items/<id>.asset` (`LumaItem`), `LumaPickup` trên prefab của vật phẩm, bỏ qua sheet đêm của dòng `unlit`. Đổi tên, đổi pixel, đảo khung, thêm chữ hay thay phiên bản icon đều giữ GUID và ID.
- `LumaCanvas` vẽ khung và chữ theo đúng quy tắc của Studio. Không dùng SpriteRenderer kiểu Tiled, vì Unity lát từ dưới lên còn Studio lát từ trên xuống.
- Bản chơi: `marsh/Runtime/MarshInterface.cs`. E tương tác với thứ gần nhất, I mở túi, phím mũi tên chọn ô, E trong túi uống thuốc, R làm lại từ đầu, H bật bảng số đo của T15.
- Rương phát một chìa và 12 đồng xu. Lọ thuốc nằm trên sàn, một đồng xu nằm trên cỏ, cả hai đặt trong cảnh `house-5` của Studio.
- Thanh máu có 5 nấc: mỗi lần trúng đòn mất 1, lọ thuốc hồi 2. Owner đã biết các số này cùng số xu trong rương, chơi thử và không yêu cầu đổi.
- Dựng lại: `pwsh -NoProfile -File integrations/unity/marsh/run-marsh.ps1 -Interface`. Chữ trong `MarshInterface.cs` (bốn câu thoại, mô tả vật phẩm) là nội dung của bản chơi, Studio chưa có chỗ nhập.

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
