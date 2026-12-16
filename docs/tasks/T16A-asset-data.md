# T16A · Dữ liệu chung và đường xuất Unity

Trạng thái: xong. Owner đóng task qua chat ngày 16/12/2026. Owner duyệt [plan](../plans/T16A-asset-data-plan.md) ngày 16/12/2026.

Phần agent đề xuất sửa đạo cụ và tile đã tách thành T16A2, cần plan riêng. Không dùng Gemini hay Antigravity.

## Có gì mới

Trong Studio, mở **Sản xuất**:
- Mỗi asset có thêm mã xuất, PPU, nguồn, tác giả, giấy phép, ghi chú và danh sách phụ thuộc.
- Nút **Xuất gói Unity**, ô **Xuất bản nháp** và danh sách **Lần xuất gần đây** với nhãn "Còn khớp" hoặc "Đã cũ" kèm lý do.

Trong Unity, menu **LumaSprite → Import Studio Package...** nhập gói vào `Assets/Resources/LumaSprite/<mã collection>`.

| Việc | Cách xử lý |
|---|---|
| Mã xuất | `exportId` gắn với nhóm phiên bản. Sinh từ tên ở lần xuất đầu rồi giữ khi đổi tên hoặc thay phiên bản. Collection cũng có mã riêng vì tên thư mục Unity lấy từ đó |
| Mã đã dùng | `exports.json` trong thư mục dự án nhớ vĩnh viễn mã nào của asset nào. Hoàn tác, xuất qua API hay xóa phiên bản cũ không làm đổi mã |
| Mã khung và tag | Mỗi khung nhận một số, mỗi tag nhận một tên clip ở lần xuất đầu rồi giữ nguyên. Chèn, xóa, đổi thứ tự khung hay đổi tên tag không làm liên kết trỏ sang hình khác. Số của khung đã xóa không cấp lại: Unity báo thiếu hình thay vì lặng lẽ hiện hình khác |
| Sao lưu | `exports.json` đi theo bản sao lưu và bản sao. Tệp này hỏng thì vẫn sao lưu và khôi phục được ảnh, chỉ lần xuất sau báo lỗi |
| Nháp | Mặc định chặn cả gói Production lẫn gói Unity và liệt kê tên. Bản nháp có đuôi `-draft` ở tên tệp và thư mục. Unity từ chối nhập nháp vào thư mục chính và ngược lại |
| Bản cũ | Mỗi lần xuất lưu dấu của mọi đầu vào (asset, phụ thuộc, tileset, bản đồ, cảnh, thành viên collection), rồi tính lại để so. Đổi tên, duyệt, sửa nguồn hay sửa asset ngoài gói không làm bản xuất cũ đi |
| Phát hành | `publishable` chỉ đúng khi asset và mọi phụ thuộc đã duyệt và có giấy phép CC0. Giấy phép "Khác" vẫn cần Owner xác nhận. Việc chặn thật để T18 làm |
| PPU | Một gói Unity chỉ dùng một PPU. Trộn PPU thì báo lỗi và liệt kê |
| Đạo cụ | Đạo cụ bất kỳ đều xuất được. Chỉ dùng bảng dựng sẵn khi trùng mã và trùng kích thước khung |
| Ảnh tham chiếu style | Ghi trong phụ thuộc, không đưa vào gói Unity |

Không đổi cách tính SHA của asset và bản đồ, nên trạng thái duyệt cũ giữ nguyên.

## Kiểm chứng

| # | Mục | Kết quả | Bằng chứng |
|---|---|---|---|
| 1 | Giữ liên kết trong Unity 6000.3.21f1 | PASS | `run-collection-links.ps1` 6/6, mỗi chặng một lần mở Editor: nhập và tạo prefab, đổi tên, thay rương và Ranger bằng v2, nhập nháp, chèn khung và đổi tên tag, xóa khung đang liên kết. Prefab vẫn trỏ đúng sprite và clip, sprite mang pixel mới. Khung bị xóa thì báo thiếu |
| 2 | Xuất hai lần giống từng byte | PASS | `scripts/t16a-acceptance.ts`, cả khi sửa một asset ngoài gói (test Node) |
| 3 | Bản xuất cũ | PASS | Sửa một pixel rương thì "Đã cũ", sửa asset ngoài gói thì không |
| 4 | Nháp | PASS | Bị chặn 409 kèm tên. Nháp vào thư mục riêng, mọi tệp và `.meta` của bản chính giữ nguyên |
| 5 | Dự án cũ | PASS | Dự án do mã `e72a8a1` tạo: mở, lưu, sao lưu không mất gì, vẫn giữ trạng thái duyệt |
| 6 | `scripts/asset-audit.ts` | PASS | S2 hết. Ma trận vẫn 28 PASS, 2 FAIL, 18 NOT_RUN, không ô nào đổi |
| 7 | Kiểm tra chung | PASS | typecheck và build exit 0. Node 406/408 và 2 todo cũ. e2e 90/90. Courtyard 6/6 và 6/6, Platformer 1/1 và 1/1. Đã mở bản build, bấm xuất thật: bản nháp bị chặn, xuất nháp ra ZIP, lịch sử hiện đúng |

Baseline trước khi sửa: Node 363/365 và 2 todo, e2e 89/89.

## Giới hạn

- Hai FAIL trong ma trận là agent chưa sửa được đạo cụ và tile, thuộc T16A2.
- Tên clip trong Unity giữ theo tên tag ở lần xuất đầu, kể cả khi đổi tên tag. Xóa tag rồi tạo tag mới cùng tên thì dùng lại clip cũ.
- Đổi loại asset (đạo cụ sang nhân vật) vẫn đổi đường dẫn và làm đứt liên kết.
- Xuất bản v2 vẽ lại trước, rồi mới thay bằng v1 chưa từng xuất: Unity báo thiếu hình, phải gán lại.
- Thay tileset bằng phiên bản mới chưa được thử giữ liên kết trong Unity (NOT_RUN). Tileset nằm theo ID tileset, không theo mã xuất.
- Unity chỉ nhận một điểm xuất hiện và đạo cụ trong cảnh. Các bố trí khác nằm trong `skippedPlacements` của gói kèm lý do.
- Bản đồ dùng một tileset chỉ qua stamp: sửa thuộc tính tileset đó làm bản xuất "Đã cũ", nhưng không bắt xác nhận lại cảnh, vì đổi cách tính SHA bản đồ sẽ làm hỏng cảnh cũ.
- Hai gói xuất lần đầu cùng lúc qua API thì gói sau nhận 409 và phải xuất lại.
- Phía máy chủ, hai asset có ảnh giống hệt dùng chung một mảng pixel khi nạp. Mã nào sửa trực tiếp mảng đó phải sao ra trước. Giao diện không bị ảnh hưởng.
- Owner chốt ngày 16/12/2026: Ranger giữ giấy phép "Chưa rõ". Gói có Ranger vẫn xuất được để thử nhưng `publishable` là sai.

## Chạy lại

```powershell
npm run build
node --experimental-strip-types scripts/t16a-acceptance.ts
pwsh -File integrations/unity/run-collection-links.ps1
```

## Sửa thêm ngày 16/12/2026

Owner yêu cầu sửa hai chỗ hở về khung và tag ngay trong T16A. Codex Sol viết phần Studio, Claude viết phần Unity và sửa theo review, Codex Astra review hai lượt.

## Phân công

Codex Sol viết gói 1–3, Claude review và chạy test. Claude viết gói 0, 4 và sửa quy tắc chống trùng mã khi hai gói xuất cùng lúc, Codex Astra review qua năm lượt. Các lỗi đã báo đều đóng, trừ hai giới hạn về tileset dùng qua stamp và xuất cùng lúc ghi ở trên. Ba sửa nhỏ cuối cùng chưa qua Astra: dòng trạng thái khi xuất hỏng, chỗ đặt các ô thông tin xuất, sao mảng pixel trong kịch bản thử.
