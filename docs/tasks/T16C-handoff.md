# T16C · Bàn giao nhà sàn Mistfen · 17/12/2026

**Đã đóng theo yêu cầu của Owner sau kiểm tra kỹ thuật ngày 17/12/2026.** Owner chọn mẫu A, yêu cầu chỉnh chi tiết, tăng độ tương phản và làm tiếp Studio cùng Unity. Chưa có xác nhận trải nghiệm chơi của Owner hoặc review mã độc lập. Bộ mới giữ trạng thái nháp và giấy phép chưa rõ.

## Mở trên máy của Vinh

- Chạy `D:\LumaSprite-Studio\.cache\t16c\play\LumaMarsh.exe`. Giữ nguyên các thư mục cạnh EXE. Cảnh chơi là nhà 10 ô, mã `house-5`. Nhà 12 ô có trong trang xem, bản sao lưu và gói Unity riêng.
- Mở `D:\LumaSprite-Studio\out\review\t16c\index.html` để xem hai căn ở 1× và phóng to. Bật Va chạm để xem mặt đứng màu xanh và vùng bấm màu vàng. Có thể ẩn nhân vật hoặc hiên và đổi từng trạng thái. Các khung vàng lấy từ metadata.
- Giải nén `out/review/t16c/studio.zip`. Trong Studio chọn **Mở sao lưu** và chọn thư mục chứa `pxl.project.json`. Giữ cả thư mục ẩn `.pxl` và `exports.json` nếu có. Dự án có 11 tài sản, hai bản đồ và hai cảnh trong collection Mistfen. Chỉ duyệt trong Production sau khi Owner đồng ý.
- Hai gói nháp là `.cache/t16c/unity-in/house-5.zip` và `house-6.zip`. Cùng dùng mã collection `village-draft`. Nhập vào hai đích riêng nếu cần giữ cả hai bản xuất độc lập.

## Chơi thử

| Phím | Tác dụng |
|---|---|
| A/D hoặc ←/→ | Đi ngang, tự lên bậc 8 px |
| E | Đứng gần để mở hoặc đóng cửa, mở rương rồi chuyển sang rỗng, bật hoặc tắt đèn |
| Tab | Đổi Ranger và Knight |
| Space, Shift, J | Nhảy, lướt và đánh |
| H, N, R, Esc | Ẩn bảng thông tin, đổi nền ngày/đêm, đặt lại nhân vật, thoát |

Đi từ bờ trái qua hiên sang phải rồi quay lại. Từ bên phải, đi lên hai bậc cạnh thùng để lên mặt thùng 24 px. Đèn ở bậc cao. Khi đứng trong vùng bấm giao nhau, phím E chọn vật gần chân nhất. Bấm trong lúc cửa hoặc rương đang mở không khởi động lại hoạt ảnh. Cửa chưa dẫn vào nội thất. Rương đổi hình, chưa cấp vật phẩm. Biển có vùng đọc, chưa có nội dung hội thoại. Phím N dùng nền đêm tạm của cảnh đo, phần nền động và ánh sáng riêng thuộc T16D.

## Nguồn chỉnh sửa

- `scripts/mistfen-house.ts` ghép 46 ô 16 × 16 px thành hai căn bằng Stamp. Mỗi căn có lớp sau và lớp hiên overhead. Cửa 32 × 64 px, sàn cao 16 px. Căn nhỏ có thêm hai bậc cạnh thùng. Gỗ, nước và cỏ dùng bảng màu T16B từ `src/studio/mistfen-palette.ts`. Mẫu xem ở `scripts/mistfen-house.html`.
- `src/studio/mistfen-props.ts` chứa lưới chữ và lớp riêng cho cửa, rương, đèn, thùng, biển, cây, bụi. Khóa rương, đai thùng và mũi tên có điểm sáng riêng. Đèn đã được tách khỏi cột hiên. Tám mẫu RPG cũ vẫn giữ hình và dữ liệu gốc.
- Trong **Production → Thư viện → Kệ đạo cụ**, thêm mẫu rồi mở **Trạng thái đạo cụ**. Nhập vùng bằng bốn số nguyên x, y, rộng, cao từ góc trên trái ảnh. Va chạm để trống thì kế thừa, dấu trừ để tắt. Chọn tag đích, tác nhân chuyển và lưu. Nút thử cho xem khung đầu của tag đích. Khi bố trí cảnh, chọn tag ban đầu và lớp trước nếu cần.
- `src/studio/types.ts` và `validation.ts` định nghĩa, kiểm tra `metadata.states`. `production-worker.ts`, `unity-export.ts` trong `src/node/studio/` giữ tên xuất ổn định của các tag, vùng bấm, va chạm và lớp trước. `src/studio/scene-preview.ts` ghép sprite sau, lớp overhead, sprite trước.
- `integrations/unity/Editor/LumaPropBuilder.cs` tạo prefab và đặt instance. `Runtime/LumaStateProp.cs` đổi khung, collider và phát Changed, Interacted. `marsh/Runtime/MarshBoot.cs` chọn mục tiêu cho phím E. Bộ điều khiển đo của Mistfen đọc mặt đứng của thùng khi khởi tạo. Nếu sau này thêm vật đổi chiều cao khi chuyển trạng thái, cần cập nhật cả mặt đứng trong MeasureTerrain lúc trạng thái đổi.

## Dựng và kiểm tra lại

Chạy từ gốc repo với Node 26.13.1. Mẫu xem cần nguồn nhân vật cục bộ. Lệnh đầu dựng lại nguồn từ dữ liệu đã duyệt. Không đưa file có Ranger vào commit.

```powershell
node scripts/animation-workbench.ts build
node scripts/mistfen-house.ts --review-only
node scripts/mistfen-house.ts
pwsh -NoProfile -File integrations/unity/marsh/run-marsh.ps1 -House
```

Dùng `--review-only` để chỉ làm lại trang xem. Hai lệnh cuối mỗi lệnh tạo dự án nháp mới với ID mới và ghi lại ZIP. Giữ bản sao dự án đã chỉnh trong Studio ở nơi riêng. Bản dùng để dựng EXE nằm ở `.cache/t16c/draft-7lnWBf/`. Không thay dự án đang sử dụng bằng bản mới nếu cần giữ ID cũ.

## Kết quả kiểm chứng

| Phép kiểm | Kết quả |
|---|---|
| npm run typecheck, kiểm kiểu script riêng, npm run build | Đạt |
| npm test | 427 đạt, 0 lỗi, 2 TODO cũ |
| Giao diện Chrome | Lượt đầu 102/103. Ca vẽ lại bản đồ quá giờ. Chạy lại cùng T16C ba lần đạt 6/6. Lượt đầy đủ cuối đạt 103/103. |
| node scripts/asset-audit.ts | 30 PASS, 0 FAIL, 18 NOT_RUN. S3 và S4 không còn được xác nhận với bộ mới |
| Khôi phục studio.zip rồi xuất lại | Hai cảnh giữ mã băm, trạng thái, lớp và toàn bộ 36 PNG |
| Unity 6000.3.21f1 (c02631ffc030), Windows x64 | Dùng Editor batch, CLI 1.0.0 không liệt kê Editor. Sprite và Tilemap 1.0.0, URP 17.3.0, Test Framework 1.6.0. Chưa thử pipeline URP riêng |
| Mistfen | Giữ GUID cửa và ID sprite khi nhập lại, 8 instance. PlayMode 23/23 gồm 100 chu kỳ và 2 × 20 × 6.000 bước. Build Windows đạt |
| Hồi quy Unity | T16A 6/6, T15 35/35, Courtyard EditMode 6/6 và PlayMode 6/6, Platformer 1/1 và 1/1 |
| Mở EXE | Chạy ẩn 10 giây, không có ngoại lệ. D3D12 báo không truy vấn được info queue rồi tiếp tục khởi tạo |

Log và ảnh chụp Unity nằm ở `.cache/t16c/results/`. Log khởi động ở `.cache/t16c/player-check.log`. Mọi bản chơi, ảnh và sao lưu chỉ nằm cục bộ. Không có thao tác push.

**Kiểm tra khi đóng.** Mã triển khai ở commit 97884a6. Typecheck và 27/27 kiểm thử liên quan đạt. Khôi phục lại hai cảnh giữ nguyên 36 PNG, dấu phiên bản, tag và lớp. Cả 33 tệp C# và asmdef được đối chiếu khớp dự án Unity đã chạy 23/23 PlayMode. Không phát hiện lỗi chặn đóng. Tiếp theo là lập kế hoạch T16D theo roadmap.
