# T16D · Nền và không khí Mistfen

Trạng thái: **bản nháp chờ Owner duyệt** (18/12/2026). Theo roadmap, task chỉ bắt đầu làm sau khi Owner duyệt plan. Codex đã review hai vòng: 12 điểm vòng đầu được xác nhận đã sửa, 4 điểm vòng hai đã sửa vào bản này.

## Context

T16B và T16C đã có địa hình, nhà sàn và đạo cụ Mistfen. Cảnh chơi vẫn dùng nền Gothic đêm của T15, ghi nhãn TẠM. Nước đứng yên, không có sương, mưa hay ánh sáng ngày/đêm riêng. Xong task này, cảnh Mistfen có nền ba lớp của chính nó, nước động, sương, mưa và hai phiên bản ngày/đêm, đi được từ Studio sang Unity bằng đường xuất T16A mà vẫn giữ liên kết.

Giữ chuẩn T15: ô 16 px, PPU 32, camera 320×208, sáng trên trái, viền tối 1 px, bảng màu `src/studio/mistfen-palette.ts`.

**Vai trò.** Claude điều phối và viết mã. Antigravity Neon (`gemini-4-neon-low`) tạo ảnh mẫu và ảnh gốc từng lớp, mỗi lần gọi một ảnh. Codex review plan và mã ở chế độ chỉ đọc, kiểm lại cả các bản sửa. Owner là người duy nhất chấm hình.

## Owner cần chốt

| Mục | Đề xuất | Lựa chọn khác |
|---|---|---|
| Hướng nền | Chọn một trong ba ảnh `out/review/t16d/A.png`, `B.png`, `C.png` | Ghép phần của hai ảnh |
| Cách làm lớp nền | Antigravity tạo ảnh gốc từng lớp trên nền một màu, `pixel-harmony` gom màu và thu nhỏ theo diện tích về bảng màu Mistfen, Claude sửa đường nối và lỗi cục bộ trên lưới | Claude vẽ bằng mã như ô T16B. Đều và dễ sửa hơn nhưng dáng cây kém tự nhiên |
| Ban đêm | Bảng đổi màu theo vật liệu, xuất sẵn ảnh đêm. Cửa sổ và đèn giữ màu ấm. Pixel sạch, đúng bảng màu | Đèn 2D của URP. Có quầng sáng động nhưng làm nhòe màu pixel và cần thêm pipeline URP 2D |
| Mưa | Có, tắt mặc định, bật bằng phím trong bản chơi | Bỏ mưa khỏi T16D |

## Đã có, dùng lại

- **Parallax:** `MeasureView.cs:71-75,137-171` đã vẽ bốn lớp `sky/far/mid/near` với hệ số 0 · 0,2 · 0,45 · 0,7, mỗi lớp hai bản nối nhau, đổi ảnh `_day/_night` bằng phím N. `buildPlatformerParallaxLayers()` và `LumaPlatformerWorld.BuildParallax()` là bản cũ cho Gothic. Bộ nhập Unity chỉ đặt wrap Repeat cho PNG trong `tilesets/` có chữ `parallax` (`LumaSpriteUnityImporter.cs:137-145`), nên ảnh nền mới phải được cấu hình riêng.
- **Đổi màu ngày/đêm:** `integrations/unity/measure/export-data.ts` đã đổi màu theo bảng và báo lỗi khi gặp màu chưa có trong bảng. Dùng lại cách này.
- **Ô động:** Studio có `frameDurationMs` cho tileset và `frameIds` cho từng ô (`src/studio/tilemaps.ts`, `tilemap-render.ts:65-90`). Khi tileset có `frameDurationMs`, mọi ô không có `frameIds` chạy theo toàn bộ frame của asset. Gói Unity đã đọc `frameDurationMs` và `animationFrameIds` cấp tileset (`LumaSpritePackage.cs:672-675`) nhưng không phát: `LumaTilemapBuilder.cs:24,41,55` chỉ cắt atlas gốc và gán một sprite, `LumaTile` không có hoạt ảnh. `TileBase.GetTileAnimationData` có sẵn trong Tilemap gốc.
- **Cảnh và xuất:** `ProductionScene` (`src/studio/production.ts`), `scene-preview.ts`, đường xuất T16A trong `src/node/studio/unity-export.ts`, `LumaTilemapBuilder.cs`, `LumaPropBuilder.cs`, `LumaStateProp.cs`, bản chơi `integrations/unity/marsh/`.
- **Đo độ tương phản:** `measureFgBgContrastRatio()` trong `platformer-environment.ts`.

## Tài sản

| Tài sản | Nội dung |
|---|---|
| `mistfen-sky` | Dải trời 320×208 |
| `mistfen-far`, `mistfen-mid`, `mistfen-near` | Mỗi lớp rộng bội số của 16 và ít nhất 320 px, lặp ngang liền mạch. Lớp gần chỉ ở dưới đáy khung, không che vùng đứng của nhân vật |
| `mistfen-night-sky` | Trăng và sao, lớp chỉ hiện ban đêm |
| `mistfen-fog` | Hai dải sương có alpha, trôi chậm, nằm sau nhân vật |
| `mistfen-rain` | Bốn khung mưa lặp, nằm trước nhân vật, mật độ thấp |
| `mistfen-water` | Tileset mới cho mặt nước nông và sâu, bốn frame asset, `frameDurationMs`, để các mảnh khác không chạy theo. Ô nước cũ ở `mistfen-pieces` giữ nguyên ID và vị trí atlas. Lớp nước của hai bản đồ (`mistfen-terrain.ts:93,126,143`, `mistfen-house.ts:401,411-412,443`) chuyển sang tileset mới trong script dựng, collection thêm tileset này |
| Bảng màu đêm | Mỗi màu Mistfen có một màu đêm. Màu ấm của cửa sổ, đèn và quầng đèn giữ nguyên. Đây là nguồn duy nhất của bản đêm: không vẽ tag `night` riêng, phần chỉ có ban đêm là lớp riêng như `mistfen-night-sky` |

Mọi ảnh trước khi duyệt nằm ở `.cache/t16d/` và `out/review/t16d/`. Nguồn ghi "Antigravity, ảnh tạo sẵn", giấy phép "Chưa rõ" tới khi Owner quyết.

## Thay đổi mã

**Studio**
- `ProductionScene.backdrop?` là danh sách lớp từ sau ra trước: `{ assetId, stamp, factor, y, drift?, front?, only?: 'day' | 'night', weather?: 'rain' }`. `factor` từ 0 đến 1, `drift` là px/giây cho sương và mưa, `front` đặt lớp trước nhân vật, `weather` cho lớp chỉ hiện khi bật mưa, độc lập với ngày/đêm. `ProductionScene.time?: 'day' | 'night'` là trạng thái ban đầu.
- Bộ kiểm dữ liệu chặt trong `production.ts:236,264-274` phải nhận, kiểm và giữ các trường mới. Trường vắng thì không ghi khóa, để dự án và bản sao lưu cũ giữ nguyên SHA.
- Lớp nền là phụ thuộc của cảnh như placement: tính vào kiểm nguồn cảnh (`production.ts:116-125`), danh sách nơi dùng (`:401`), chọn tài sản khi xuất và tách nháp (`production-worker.ts:154-157`).
- Dấu xuất (`production-worker.ts:271-283`) thêm backdrop, `time` và bảng màu đêm, chỉ khi có, để bản xuất cũ được báo cũ khi một trong ba đổi.
- Bảng màu đêm lưu trong `StyleProfile.nightPalette?` dạng cặp màu. Xuất gói tạo bản đêm cho mọi tài sản của collection, cùng tên xuất tag và frame với bản ngày. Màu chưa có trong bảng thì dừng xuất và nêu tên tài sản, frame, màu.
- Bản xem cảnh hiện ghép địa hình thành một ảnh tĩnh (`production-worker.ts:137-144`, `scene-preview.ts:29-30`). Cần truyền thời điểm frame và vị trí camera để vẽ nước động và backdrop. Có nút Ngày/Đêm và Mưa trong trang xem cảnh. Không làm editor riêng cho nền.

**Unity**
- `LumaBackdrop.cs` (Runtime) đặt các lớp theo `factor`, lặp đủ bản để phủ camera, trôi theo `drift`, HUD không đổi.
- `SetNight(bool)` đổi sprite của backdrop và Tilemap sang bản đêm. `LumaTile` thêm sprite đêm. `LumaStateProp` đổi khung mỗi lần chạy hoạt ảnh (`LumaStateProp.cs:38-39,71-80`), nên nó phải tự chọn bộ khung ngày hoặc đêm ở mỗi khung và mỗi lần đổi trạng thái, giữ nguyên vị trí đang phát.
- Ô nước dùng hoạt ảnh cấp tileset. `LumaTilemapBuilder` cắt mọi atlas trong `frameImages` theo đúng thứ tự `animationFrameIds`, `LumaTile` giữ danh sách sprite ngày và đêm và trả `GetTileAnimationData` theo `frameDurationMs`.
- Bộ nhập đọc backdrop và bản đêm từ gói, đặt wrap, filter và nén cho ảnh nền một cách tường minh. Tên asset theo ID xuất nên nhập lại vẫn giữ liên kết.
- Bản chơi Marsh: `MarshBoot.cs:44` đang ép `Night = !House` và `MeasureView` luôn tạo lớp Gothic. Đọc `time` từ cảnh nhập trước khi bật View, tắt lớp Gothic khi cảnh có backdrop. N đổi ngày/đêm thật, M bật hoặc tắt các lớp `weather: 'rain'`.

## Thứ tự làm

1. **Plan và ảnh mẫu (phiên này).** Ba ảnh nền ban ngày từ chữ, không gửi ảnh Ranger hay Warrior. Codex review plan. **Dừng: Owner duyệt plan, chọn hướng và trả lời bảng "Owner cần chốt".**
2. **Hình.** Một ảnh mẫu ban đêm của hướng đã chọn. Ảnh gốc từng lớp, gom màu, nối lặp, bảng màu đêm, sương, mưa, nước động. Trang xem có ảnh 1×, ảnh phóng, cuộn qua hai màn hình, nút Ngày/Đêm và Mưa. Ranger và Knight chỉ hiện ở bản cục bộ. **Dừng: Owner duyệt hình.**
3. **Studio (T16D1).** Dữ liệu cảnh, kiểm dữ liệu, phụ thuộc, dấu xuất, bản đêm, bản xem có thời gian. Test hỏng trước. Codex review, kiểm lại bản sửa.
4. **Unity (T16D2).** Bộ nhập, `LumaBackdrop`, nước động, đổi đêm cho Tilemap và đạo cụ, bản chơi EXE. Codex review, kiểm lại bản sửa. **Dừng: Owner chơi thử.**

Bước 3 và 4 là hai hàng riêng trên BOARD khi bắt đầu làm, mỗi hàng một commit.
5. **Đóng.** Sửa theo góp ý, tài liệu, `scripts/asset-audit.ts`, một commit, không push.

## Kiểm chứng

1. **Đường nối:** quét mọi vị trí camera nguyên qua hai màn hình, cả ngày lẫn đêm, với pha hoạt ảnh cố định. Các bản của mỗi lớp nối nhau không hở và không chồng pixel. Unity khớp bản xem Studio lệch 0 pixel ở cùng vị trí và cùng đồng hồ.
2. **Tốc độ tương đối:** đo độ dời trên màn hình của từng lớp khi camera đi 320 px, sai khác với `factor` không quá 1 px. HUD và lớp `factor = 0` đứng yên.
3. **Không che nhân vật:** lớp trước chỉ phủ tối đa một tỷ lệ pixel cố định trong khung nhân vật. Độ tương phản nhân vật với nền đo bằng `measureFgBgContrastRatio` không thấp hơn số T15, cả ngày và đêm, có mưa và không mưa. Chỉ báo số, không kết luận đẹp xấu.
4. **Bảng màu đêm:** mọi màu đục của mọi tài sản đều có trong bảng, màu ấm không đổi. Bản ngày của dự án cũ giữ SHA.
5. **Nước động:** khung Unity tại cùng thời điểm khớp Studio, lặp không nhảy khung, va chạm và thuộc tính nước giữ nguyên. Ô ngoài `mistfen-water` không đổi qua mọi frame.
6. **Đêm trên đạo cụ:** mở cửa, mở rương, bật đèn trong lúc đổi ngày/đêm. Khung đang phát giữ đúng vị trí và đúng bộ màu.
7. **Giữ liên kết:** từng thay đổi riêng (pixel lớp nền, bảng màu đêm, backdrop, `time`) đều làm bản xuất cũ bị báo cũ. Đổi tên asset và tag, thay phiên bản, khôi phục bản sao lưu rồi nhập lại, prefab và sprite vẫn trỏ đúng.
8. **Không hỏng cái cũ:** dự án và bản sao lưu cũ mở, lưu, xuất giữ SHA. `npm run typecheck`, `npm test` (hiện 427 đạt, 2 TODO), `npm run build`, `npm run test:studio-ui` (hiện 103/103, chạy lại ca mới với `--repeat-each`), `node scripts/asset-audit.ts`, Mistfen PlayMode 23/23, T15 35/35, T16A 6/6, Courtyard, Platformer.

## Giới hạn và ngoài phạm vi

- Không đổi màu theo thời gian thực hay chu kỳ ngày đêm liên tục, chỉ hai trạng thái.
- Không làm hạt nước bắn, bụi chân hay âm thanh mưa, các phần này thuộc T16G.
- Không dùng URP 2D Light trừ khi Owner chọn. Không đụng Production Defaults.
- Ảnh có Ranger và bản chơi không commit. Antigravity còn khoảng 24% hạn mức Gemini tuần này, mỗi ảnh tốn khoảng 30k token. Ảnh lỗi quota được ghi lại, không gọi lặp.
