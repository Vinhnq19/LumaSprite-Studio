# T16A · Dữ liệu chung và đường xuất Unity

## Context

T15 đã đóng: Owner duyệt tỷ lệ và điều khiển, quyết định nằm trong HANDOFF §1, BOARD và LOG (`e72a8a1`, cây làm việc sạch). Bậc 8 px và dốc chưa thử, đã giao cho T16B.

T16B đến T16G sẽ sinh nhiều asset. Trước đó mỗi asset cần một mã cố định, nguồn gốc, giấy phép và trạng thái xuất rõ ràng, để đổi tên hay sửa hình không làm đứt liên kết trong Unity. T14.6 cũng cho thấy Studio chưa xuất được gói Unity từ giao diện (S2).

**Owner đã chốt ngày 16/12/2026**
- Làm phần dữ liệu và xuất trước, rồi dừng. Phần agent đề xuất sửa đạo cụ và tile thành task **T16A2** có plan riêng.
- Không dùng Gemini hay Antigravity.
- Chạy ở phiên mới. Duyệt plan này là đủ, phiên đó không hỏi duyệt lại. Xong thì báo về phiên điều phối.

## Đã có và còn thiếu

| Yêu cầu của roadmap | Hiện trạng |
|---|---|
| ID, phiên bản, SHA, palette, kích thước, pivot | Đã có: `PixelAsset`, `getAssetLibraryInfo`, `versionOf` |
| Trạng thái duyệt: nháp, đã duyệt, đã đổi | Đã có: `productionCatalog` |
| Mã xuất cố định | Thiếu. Atlas đặt tên khung theo tên asset (`pixel-render.ts:31`) nên đổi tên là đứt liên kết |
| Nguồn, tác giả, giấy phép, PPU | Thiếu |
| Phụ thuộc | Rải rác ở reference, tileset, map, cảnh. Chưa có chỗ xem chung |
| Báo bản xuất đã cũ | Thiếu, không nơi nào ghi lần xuất trước |
| Tách nháp khỏi bản duyệt | Thiếu. Gói hiện tại trộn cả hai, chỉ gắn cờ |
| Xuất Unity từ Studio | Thiếu. `exportUnityPackage` chỉ nhận tám đạo cụ dựng sẵn |

Không tạo hệ thống mới song song. Mở rộng `ProductionAsset` và gói Production có sẵn. Dự án cũ vẫn mở được.

## Thiết kế

**1. Dữ liệu** (`src/studio/production.ts`)
- Thêm trường tùy chọn vào `ProductionAsset`: `exportId`, `ppu` (mặc định 32 theo T15), `origin` gồm nguồn, tác giả, giấy phép và ghi chú.
- Giấy phép: chưa rõ, riêng tư, CC0, khác. Mặc định **chưa rõ**. Ranger giữ "chưa rõ" cho tới khi Owner quyết.
- `exportId` sinh từ tên ở lần xuất đầu rồi giữ nguyên khi đổi tên. Các phiên bản cùng nhóm dùng chung một mã, nên thay v1 bằng v2 vẫn giữ liên kết. Mã trùng giữa hai nhóm thì báo lỗi.
- Sửa nguồn hay giấy phép không làm mất trạng thái duyệt hình.
- Hàm `assetDependencies(doc, id)` tính phụ thuộc từ dữ liệu có sẵn, không lưu thêm bản sao.

**2. Gói Unity** (`src/node/studio/unity-export.ts`, `production-worker.ts`, `pixel-api.ts`)
- Thêm thao tác `unity-package` cho một collection, có thể kèm cảnh. Dùng lại `exportUnityPackage` và `productionPackagePlan`.
- Nhận đạo cụ bất kỳ trong dự án. Đạo cụ không có trong bảng dựng sẵn dùng mặc định: xếp theo chân, không phát sáng, không phá được.
- Manifest ghi thêm khối nguồn cho từng asset: ID, phiên bản, SHA, trạng thái duyệt, giấy phép, phụ thuộc, và `publishable` kèm lý do. Chặn phát hành thật sự để T18 làm.
- Atlas trong gói Production đặt tên khung theo `exportId`.

**3. Nháp và bản duyệt**
- Mặc định chỉ xuất asset đã duyệt. Còn nháp thì báo tên asset và dừng.
- Bật "Xuất bản nháp" mới lấy nháp. Tên tệp và thư mục Unity có đuôi `-draft`, không ghi đè bản chính.

**4. Bản xuất cũ**
- Mỗi lần xuất ghi vào `exports.json` trong thư mục dự án: thời điểm, collection, loại gói, SHA của gói, phiên bản và SHA từng asset. Tệp này không nằm trong Undo và không tăng revision. Giữ 50 lần gần nhất.
- Asset, map hoặc phụ thuộc đổi sau đó thì bản xuất hiện "Đã cũ" kèm lý do.

**5. Giao diện** (`studio/pixel/production-workspace.ts`)
- Ô mã xuất, PPU, nguồn, tác giả, giấy phép. Danh sách phụ thuộc. Nút "Xuất gói Unity", ô "Xuất bản nháp", danh sách lần xuất gần đây với nhãn cũ/mới.

## Phân công và thứ tự

Hạn mức tuần: Codex 86%, Claude 25%. Khung 5 giờ của Codex còn 12%, làm mới khoảng 13:20 ngày 16/12. Claude chuẩn bị trước, rồi chờ Codex trên 15% mới giao viết.

| Gói | Người viết → review |
|---|---|
| 0. Task file `docs/tasks/T16A-asset-data.md`, dòng BOARD cho T16A và T16A2, baseline, kiểu dữ liệu chung, brief | Claude → Codex Astra |
| 1. Dữ liệu, kiểm hợp lệ, phụ thuộc, dự án cũ | Codex Sol → Claude |
| 2. Gói Unity, nháp, tên khung atlas | Codex Sol → Claude |
| 3. `exports.json`, bản xuất cũ, giao diện | Codex Sol → Claude |
| 4. Kịch bản đầu cuối và test Unity | Claude → Codex Astra |

Các gói chạy lần lượt vì dùng chung tệp. Mỗi gói viết test FAIL trước. Người viết không tự xác nhận. Claude đọc diff, không chép mã vào hội thoại.

## Kiểm chứng

Chạy trên dự án mới trong `.cache/t16a/`, gồm rương, Ranger và một map nhỏ. Không đụng `projects/`.

1. **Giữ liên kết:** nhập gói vào Unity 6000.3.21f1, tạo prefab trỏ tới sprite rương và một clip Ranger. Đổi tên asset, xuất và nhập lại, rồi thay bằng phiên bản mới. Prefab vẫn trỏ đúng sprite và clip.
2. **Xuất hai lần** cùng một dự án đã lưu cho hai ZIP giống hệt từng byte.
3. **Bản cũ:** sửa một pixel rương thì lần xuất trước thành "Đã cũ". Sửa một asset ngoài gói thì không.
4. **Nháp:** collection có nháp bị chặn. Xuất nháp ra thư mục riêng, bản chính trong Unity không đổi.
5. **Dự án cũ:** mở, lưu và sao lưu dự án chưa có trường mới, không mất dữ liệu.
6. Cập nhật `scripts/asset-audit.ts`: S2 hết, không ô nào tụt trạng thái.
7. `npm run typecheck`, `npm test` (gần nhất 363/365 và 2 todo), `npm run test:studio-ui` (gần nhất 89/89), `npm run build`, `run-courtyard.ps1`, `run-platformer.ps1`. Mở bản build và bấm xuất thật.

## Điểm dừng

Một commit lên `main`, không push. Cập nhật task file, BOARD, LOG. Báo cáo gồm số đo, phần NOT_RUN và giới hạn, rồi dừng để Owner xem. Không tự bắt đầu T16A2 hay T16B, không tự gán giấy phép cho Ranger.
