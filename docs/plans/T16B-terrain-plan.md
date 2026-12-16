# T16B · Địa hình Mistfen: bùn, cỏ, nước, bến gỗ, dốc

## Context

Owner đổi thứ tự ngày 16/12/2026: làm T16B trước, T16A2 lùi lại vì cần tile thật để thử. Claude tự làm tại phiên này, không giao Codex. Antigravity chỉ dùng để tạo ảnh mẫu.

Hiện repo chỉ có tile gạch đá Gothic cho góc nhìn ngang. T15 đã chốt đổi độ cao bằng bậc 8 px và dốc, nhưng Studio chưa biểu diễn được hai loại này và Unity chưa từng thử. Xong task này có một bộ tile dùng thật, bản đồ ghép được trong Studio, nhập vào Unity thành Tilemap có va chạm, và một bản chơi để thử.

**Owner đã chốt**

| Mục | Quyết định |
|---|---|
| Tông màu | Sương lạnh: bùn nâu xám, cỏ xanh rêu ngả lam, nước xanh đen, gỗ xám bạc |
| Cách vẽ | Antigravity tạo 2–3 ảnh mẫu, Owner chọn một, Claude tự vẽ từng ô 16 px theo mẫu |
| Mặt đất | Cỏ và bùn là hai mặt đất, có ô nối mềm |
| Dốc | Thoải, lên 8 px mỗi ô |
| Nước | Nông thì lội được, sâu thì về chỗ an toàn gần nhất |
| Unity | Tilemap thật và bản chơi exe |
| Mốc dừng | Ảnh mẫu → bộ tile → bản chơi |

Giữ chuẩn T15: ô 16 px, PPU 32, camera 320×208, sáng trên trái, viền tối 1 px, nhảy 15/13 px có lấy đà.

## Đã có, dùng lại

- **Nối cỏ và bùn:** `MapStroke` (`src/studio/map-commands.ts`) đã tính hàng xóm chung cho các tileset cùng `group`.
- **Atlas 8×6, 47 ô autotile:** `src/studio/terrain.ts`, `src/studio/tilemaps.ts`. Mỗi tileset cố định 48 ô, nên các mảnh đặc biệt nằm ở tileset riêng trên layer `regular`.
- **Stamp, va chạm theo ô, xem va chạm:** `studio/pixel/map-editor.ts`, `map-viewport.ts`. Va chạm hiện chỉ có trống, đặc, một chiều.
- **Render bản đồ:** `renderMapCells` (`src/studio/tilemap-render.ts`), dùng làm chuẩn để so với Unity.
- **Xuất gói và giữ liên kết:** đường T16A. Bộ nhập Unity hiện chỉ chép PNG và JSON của tileset.
- **Bộ điều khiển:** `integrations/unity/measure/Runtime/MeasureSim.cs`, đang gắn cứng các khối chữ nhật của cảnh đo.

## Bộ tile

| Tileset | Nội dung |
|---|---|
| `mistfen-grass` | 47 ô autotile, mặt cỏ trên thân bùn, 3 biến thể mặt trên |
| `mistfen-mud` | 47 ô autotile, mặt bùn trần, 3 biến thể mặt trên, cùng nhóm với cỏ |
| `mistfen-pieces` | Tối đa 48 mảnh: ô chuyển cỏ ↔ bùn, nửa bậc 8 px, dốc trái và phải cho cỏ và bùn, mặt và thân nước nông, nước sâu, mép nước, sàn bến, đầu bến, cọc trên nước và dưới nước, vài mảnh trang trí không va chạm |

Nước đứng yên. Mặt nước động, sương, nền mới và phiên bản ngày/đêm đầy đủ thuộc T16D. Cảnh thử dùng nền Gothic đêm sẵn có, ghi nhãn TẠM.

## Thay đổi mã

**Studio**
- `TerrainTile` thêm trường tùy chọn `floor: [trái, phải]`, là chiều cao mặt sàn từ 0 đến 16 px. Nửa bậc là `[8,8]`, dốc là `[0,8]` rồi `[8,16]` và hai bản ngược. Không có trường này thì như cũ, dự án cũ không đổi SHA.
- Ô dốc và nửa bậc trên layer `regular` cùng nhóm được tính là hàng xóm, để đất quanh dốc không tự vẽ mép thừa.
- Trình sửa bản đồ: chọn hình va chạm của ô, lớp xem va chạm vẽ đúng hình dốc.
- Nước ghi bằng thuộc tính ô `surface: water` và `depth`, dùng trường `attributes` có sẵn.

**Nguồn hình**
- Ô vẽ bằng lưới chữ qua `scripts/pixel-grid.ts`. Trước khi Owner duyệt, mọi thứ nằm ở `.cache/t16b/` và `out/review/t16b/`. Duyệt xong mới đưa vào `assets/tilesets/mistfen/` gồm PNG và một tệp mô tả ô.
- `scripts/mistfen-terrain.ts` dựng dự án Studio từ nguồn này và xuất bản sao lưu ZIP để Owner mở bằng **Mở sao lưu**. Không tự thêm vào `projects/`.

**Unity**
- Bộ nhập (`LumaSpriteUnityImporter.cs`, `LumaSpritePackage.cs`) tạo Sprite và Tile asset cho từng ô, hình va chạm theo `floor`, và một prefab Grid + Tilemap cho mỗi bản đồ. Sàn một chiều nằm ở Tilemap riêng. Tên asset theo ID ô nên nhập lại giữ liên kết.
- `MeasureSim` nhận địa hình từ ngoài. Mặc định vẫn là cảnh T15 và các số đo cũ phải giữ nguyên.
- Cảnh thử Mistfen dài ba màn hình, dựng bản chơi `.cache/t16b/play/`.

## Cách nhân vật di chuyển

- Tốc độ ngang giữ nguyên trên dốc, nên nhịp bước chân của Run không đổi. Dash, Slide, Attack theo bảng quãng đường cũ. Xuống dốc thì bám mặt đất, không bay.
- Bến gỗ đi xuyên lên được, bấm Xuống + Nhảy để xuống.
- Bậc 8 px: mặc định phải nhảy. Bản chơi có phím bật tự bước lên để Owner so và chọn.
- Nước nông không đổi tốc độ. Nước sâu đưa về chỗ đứng an toàn cuối cùng.

## Thứ tự làm

1. **Ảnh mẫu.** Ghi task file, BOARD, chép plan vào `docs/plans/T16B-terrain-plan.md`. Gọi `agy` tạo 2–3 ảnh đầm lầy nhìn ngang, không nhân vật. Chỉ mô tả bằng chữ, không gửi ảnh Ranger hay Warrior. **Dừng: Owner chọn ảnh.**
2. **Bộ tile.** Viết phần Studio, test hỏng trước. Vẽ ô, ghép bản đồ thử. Trang xem có ảnh 1×, ảnh phóng, Ranger và Knight đứng trong cảnh, lớp va chạm. **Dừng: Owner duyệt hình.**
3. **Unity.** Bộ nhập Tilemap, bộ điều khiển dốc, test, bản chơi. **Dừng: Owner chơi thử.**
4. **Đóng.** Sửa theo góp ý, cập nhật tài liệu, README và `scripts/asset-audit.ts`, một commit, không push.

Claude còn 16% hạn mức tuần tới 02:00 ngày 18/12. Ba mốc dừng là chỗ ngắt tự nhiên. Nếu hết giữa chừng, ghi LOG rồi tiếp tục sau khi làm mới.

## Kiểm chứng

1. **Đường nối:** mọi cặp ô ghép hợp lệ không hở pixel trong suốt. 200 bản đồ ngẫu nhiên từ cùng bộ tile vẽ ra không có ô thiếu.
2. **Unity khớp Studio:** chụp Tilemap trong Unity tại từng vị trí camera qua ba màn hình, so với `renderMapCells`, lệch 0 pixel.
3. **Va chạm khớp hình:** dò mặt sàn từng cột pixel, collider Unity, bộ điều khiển và `floor` cho cùng độ cao.
4. **Di chuyển:** 20 chuỗi phím ngẫu nhiên × 6.000 bước cho mỗi nhân vật. Không kẹt góc, không lọt sàn, không rung trên dốc. Có ca riêng cho chạy, lướt, trượt, nhảy ở chân, giữa và đỉnh dốc, bậc 8 px, xuống bến, rơi nước sâu.
5. **Chân trên dốc:** đo trượt chân và độ hở từng bàn chân, báo số cho Owner, không tự kết luận đẹp xấu.
6. **Trang trí** không có va chạm.
7. **Giữ liên kết:** sửa pixel một ô rồi thêm ô vào bản đồ, nhập lại, Tile và prefab vẫn trỏ đúng.
8. **Không hỏng cái cũ:** `npm run typecheck`, `npm test` (hiện 404/406, 2 todo), `npm run build`, `npm run test:studio-ui` (hiện 90/90), `run-courtyard.ps1`, `run-platformer.ps1`, `run-collection-links.ps1`, số đo T15. Dự án cũ mở, lưu không đổi SHA.

## Giới hạn và ngoài phạm vi

- Không có review độc lập, vì Owner yêu cầu Claude tự làm. Báo cáo ghi rõ điều này.
- Giấy phép bộ tile để "Chưa rõ" tới khi Owner quyết. Bản chơi và ảnh có Ranger không commit.
- Không làm clip lội nước hay bơi, không xoay nhân vật theo dốc, không đụng Production Defaults.
- T16A2 giữ plan đã viết, làm sau T16B với bộ tile này.
