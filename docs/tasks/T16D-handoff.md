# T16D · Bàn giao nền và không khí Mistfen · 18/12/2026

**Đã đóng theo yêu cầu của Owner sau kiểm tra kỹ thuật ngày 18/12/2026.** Owner chọn hướng A và duyệt hình bước 2. Phần Studio (T16D1a, T16D1b) và Unity (T16D2) đã xong về kỹ thuật. Asset nền mới vẫn là nháp, giấy phép "Chưa rõ". Chưa có xác nhận trải nghiệm chơi của Owner.

## Chơi thử

Chạy `D:\LumaSprite-Studio\.cache\t16d\play\LumaMarsh.exe`, giữ nguyên các thư mục cạnh EXE. Cảnh là nhà 10 ô (`house-5`) với bảy lớp nền: trời, rừng xa, sương xa, cây bách giữa, sương giữa, sậy gần, mưa.

| Phím | Tác dụng |
|---|---|
| N | Đổi ngày/đêm. Tile, đạo cụ và nền đổi cùng lúc, cửa sổ và đèn giữ màu ấm |
| M | Bật hoặc tắt mưa (mặc định tắt). Bảng phím trên màn hình chưa ghi phím này |
| Các phím T16C | A/D, E, Tab, Space, Shift, J, H, R, Esc như [bàn giao T16C](T16C-handoff.md) |

Nước nông và nước sâu chạy 4 khung, 250 ms mỗi khung. Nhân vật giữ màu ban ngày khi trời tối. Bản đồ nhà rộng đúng 320 px nên camera không cuộn ở cảnh này; cuộn nền được kiểm bằng test và bản xem bước 2.

## Xem trong Studio

Giải nén `out/review/t16d/step3/studio.zip`, chọn **Mở sao lưu**. Duyệt các asset mới trong Production nếu đồng ý (bảy lớp nền, "Nước động Mistfen"), rồi mở cảnh: ô **Đêm**, **Mưa**, thanh **Camera**, nút **Phát** cho nước và sương. Ảnh kiểm sẵn ở `out/review/t16d/step3/house-{5,6}-{day,night,rain,night-rain}.png`.

## Dựng lại

```powershell
node scripts/mistfen-backdrop.ts --final
node scripts/mistfen-atmosphere.ts
pwsh -NoProfile -File integrations/unity/marsh/run-marsh.ps1 -Atmosphere
```

Lệnh đầu dựng lại trang xem bước 2 từ các lớp đã sửa mối nối ở `.cache/t16d/layers/px/` (chạy lại `mistfen-backdrop-snap.py` sẽ xóa phần sửa mối nối). Lệnh hai chép dự án nháp T16C (`.cache/t16c/draft-7lnWBf`, giữ ID), thêm nền, nước động, bảng màu đêm và ghi gói Unity nháp vào `.cache/t16d/unity-in/`. Lệnh ba nhập vào Unity, chạy test và dựng EXE.

## Kết quả kiểm chứng

| Phép kiểm | Kết quả |
|---|---|
| npm run typecheck, npm run build | Đạt |
| npm test | 445 đạt, 0 lỗi, 2 TODO cũ |
| Playwright production và production-export | 26/26 khi lặp 2 lần, rồi 13/13 |
| Unity 6000.3.21f1, `run-marsh.ps1 -Atmosphere` | Links PASS, Setup PASS (giữ GUID và ID của sprite đêm, sprite nền, khung nước khi nhập lại), PlayMode 27/27, Build PASS |
| Vị trí nền Unity so với Studio | Khớp `backdropShift()` của Studio ở mọi camera từ -64 đến 960, ba thời điểm, mỗi lớp. Các bản nối liền, không hở, không chồng |
| Hồi quy đầm lầy T16B | Links, Setup PASS, PlayMode 20 đạt, 0 lỗi, 7 bỏ qua có chủ đích |
| Mở EXE | Chạy 10 giây, không có ngoại lệ trong log |

Codex review plan, các script và mã qua nhiều vòng; mọi điểm được sửa hoặc ghi lại dưới đây.

## Giới hạn còn lại

- Tốc độ nước trong Unity được đặt đúng 250 ms và 4 khung, nhưng chưa đo khung phát thật theo thời gian.
- Chưa thử nhập lại một gói đã đổi pixel của nền hoặc bảng màu đêm; nhập lại cùng gói giữ nguyên mọi ID.
- Nhân vật chưa có bản đêm. Sheet tách thân và tán cây (ySortSplit) không có bản đêm; đạo cụ Mistfen không dùng.
- Không chạy lại `-House` (sẽ tạo dự án T16C mới với ID mới), T15, T16A, Courtyard, Platformer và toàn bộ `test:studio-ui`.
- Bản xem cảnh trong Studio không gắn collection: nếu các collection của một asset có bảng màu đêm xung đột, Studio báo lý do thay vì chọn một bảng.
