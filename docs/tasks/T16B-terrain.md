# T16B · Địa hình Mistfen

Trạng thái: xong. Owner duyệt [plan](../plans/T16B-terrain-plan.md) ngày 16/12/2026. Claude tự làm, Antigravity chỉ tạo ảnh mẫu. Không có review độc lập.

| Mốc | Trạng thái |
|---|---|
| 1. Owner chọn ảnh mẫu | xong: kết hợp A và B |
| 2. Owner duyệt bộ tile | xong, duyệt qua chat ngày 16/12/2026 |
| 3. Owner chơi thử trong Unity | xong, Owner chọn tự bước lên bậc 8 px, không nêu lỗi nào khác |
| 4. Đóng | xong ngày 16/12/2026 |

Ảnh mẫu và bản xem nằm ngoài Git: `.cache/t16b/`, `out/review/t16b/`.

## Tiến độ

- Ảnh mẫu: `.cache/t16b/concept/concept-a.png` và `concept-b.png`, do Antigravity tạo từ mô tả bằng chữ. Ảnh thứ ba không tạo được vì hết hạn mức tạo ảnh.
- Studio: ô tileset có thêm `floor` (chiều cao mặt sàn ở mép trái và phải). Đất tự bỏ mép ở chỗ giáp dốc hoặc nửa bậc cùng nhóm. Trình sửa bản đồ nhập được hai số này và lớp xem va chạm vẽ đúng hình dốc. Test: `test/tile-floor.test.ts`, `studio/e2e/terrain-map.spec.ts`.
- Owner chọn bản kết hợp: màu, cỏ và lòng đất của A, viền nước, lau sậy và thớ gỗ của B.
- Bộ tile: `scripts/mistfen-art.ts` (lưới chữ và cách ghép), `scripts/mistfen-terrain.ts review` (dựng dự án, ảnh xem, bản sao lưu Studio). Hai tileset đất 47 ô nối cùng nhóm, một tileset 48 mảnh.
- Biến thể: lòng đất có hai kiểu, chọn theo vị trí. Mặt cỏ và bùn thay ba biến thể trong plan bằng mảnh trang trí rời (bụi cỏ, cỏ thưa, rễ, sỏi), vì tileset cố định 48 ô đã đầy.
- Giới hạn đã biết: ô "Dưới dốc" và "Dưới nửa bậc" phải đặt tay ở layer trang trí. Đừng đặt nửa bậc sát mép vực, vì ô đó che mất viền tường bên dưới.
- Tệp dùng ngoài Studio: `assets/tilesets/mistfen/`, ghi lại bằng `scripts/mistfen-terrain.ts assets`.
- Test: `test/mistfen-terrain.test.ts` gồm 47 ô × 2 mặt đất, mọi mảnh đứng được lệch mặt sàn tối đa 1 px (đầu mút 2 px), 200 bản đồ ngẫu nhiên không hở.

## Unity

- Nhập gói từ Studio bằng **LumaSprite → Import Studio Package...** giờ tạo thêm Tile asset (`Tiles/<tileset>/tile-NN.asset`) và prefab bản đồ (`Maps/<bản đồ>.prefab`) có Tilemap và va chạm. Chỉ áp dụng cho gói xuất từ Sản xuất; gói mẫu Courtyard và Platformer giữ cách cũ.
- `LumaTile` giữ ID ô, loại va chạm, độ cao mặt sàn và thuộc tính. Mã game đọc `tile.Get("depth")` để biết nước sâu.
- Layer thường dùng thứ tự vẽ 0, 1, 2…, layer "overhead" từ 100. Nhân vật đặt ở giữa hai khoảng này.
- Bộ điều khiển T15 có thêm địa hình (`integrations/unity/measure/Runtime/MeasureTerrain.cs`). Cảnh đo T15 không đổi đường chạy.

| Phép thử trên Unity 6000.3.21f1 | Kết quả |
|---|---|
| Hình so với Studio | 641 vị trí camera, 0 pixel lệch |
| Mặt đứng: Studio, collider, bộ điều khiển | 1.136 mặt trên 960 cột, collider lệch tối đa 0,003 px |
| Phím ngẫu nhiên | 20 chuỗi × 6.000 bước mỗi nhân vật, không kẹt, không lọt sàn, không rung |
| Chạy, lướt, trượt trên dốc; nhảy ở chân, giữa, đỉnh dốc | PASS |
| Bậc 8 px, xuống bến, nước sâu, khe giữa hai bến | PASS |
| Tự bước lên bậc 8 px và lên mép bến | PASS, hình dâng lên 1 px mỗi bước 10 ms, không giật |
| Đi hết bản đồ hai chiều | PASS, khoảng 10 giây mỗi chiều |
| Vẽ lại một ô, thêm một ô bến rồi nhập lại | Tile, sprite, prefab và ô tự vẽ tay vẫn trỏ đúng |

Số đo để Owner cân nhắc: đứng trên dốc, cổ chân lệch mặt dốc nhiều nhất 3,5 px (Ranger) và 2,5 px (Knight). Khi chạy, chân trụ dịch dọc 4 px giữa hai khung.

Chạy lại: `pwsh -File integrations/unity/marsh/run-marsh.ps1`. Bản chơi: `.cache/t16b/play/LumaMarsh.exe`.

## Giới hạn

- Không có review độc lập.
- Lấy đà 260 ms làm nhân vật đi thêm 26 px trước khi rời đất, nên phải bấm nhảy sớm ở khe giữa hai bến.
- Va chạm di chuyển vẫn tự viết như T15. Collider của Tilemap chỉ được đối chiếu, chưa thử với một nhân vật dùng Physics2D.
- Tilemap chưa hỗ trợ ô động, `drawOffset` và `lapPx`. Mặt nước động thuộc T16D.
- Chỉ thử với bộ render có sẵn, chưa thử Tilemap này trong URP.
- Bộ tile để giấy phép "Chưa rõ" tới khi Owner quyết.
