# T11 · Mốc duyệt thứ hai

Chủ dự án đã duyệt Knight Hurt v2, dáng đứng Ranger, Run R2 và Idle R4 của Ranger. Hurt của Ranger có kết quả ngang nhau, giữ cả hai bản thử nghiệm. Quyết định này chỉ áp dụng cho các clip riêng lẻ.

## Forest Ranger · bản đã duyệt ngày 15/12/2026

| Clip | Nguồn quyết định | Khung | Chu kỳ | SHA-256 sheet |
|---|---|---:|---:|---|
| Idle R4 | Chủ dự án duyệt trong chat | 16 | 2.620 ms | `8f68f6e94404b2ed8c4af27c6d3ea4d3273c82ce1578fcc63695f10960596e36` |
| Run R2 | Phiếu T11-Ranger-R2-owner.json, B | 8 | 640 ms | `c10bea11336e76f8150d7a3f62674f6faf54d6b1d453e8abe96775ab917cc584` |

Gói bổ sung `out/review/animation-kit/T11-Ranger-approved.zip` lưu hai clip ở ô 64×64, pivot (32,58). Mỗi clip có lưới, PNG, lịch, GIF và dữ liệu khớp. Tệp Blender của Run được lưu nguyên cảnh R2 nên còn chứa cả Idle cũ. Dùng riêng cảnh R4 cho Idle. Gói T11-Studio.zip và bảng thử nghiệm bên dưới vẫn giữ mốc so sánh đầu tiên.

## Mẫu Knight

78 khung từ 9 clip. Đối chiếu nguồn Blender và RGBA, lịch phát, GIF. Giữ nguyên các kết quả trượt lịch sử. Idle B8 dùng công thức I1–I4 của bài 6 khung trên đủ 8 khung, trượt I1 và I4. Run giữ bản gốc, trượt N1–N4. Hurt v2 trượt H1, H2. Death trượt D3. Jump B, Attack, Dash, Slide và Crouch đạt các cổng đã chạy. Dữ liệu gốc của Attack dùng cảnh v6, lớp đã chỉnh ở Finish-2. Jump B dùng khớp flight3 không đổi ở flight4.

## Ranger · thử nghiệm chuyển mẫu ban đầu

| Clip | Khung và ms | Mốc đã thay đổi | Khung khác pixel | Phần artist can thiệp |
|---|---|---|---|---|
| Idle | 8 · 1600 | 6/88 | 7/8 | Nhịp thở, chớp mắt, gấu áo, lông mũ |
| Run | 8 · 640 | 80/88 | 8/8 | Pha vung tay, hai chân, ủng, áo khi bay |
| Hurt | 4 · 400 | 27/44 | 4/4 | Dáng cúi, trễ của đầu và tay, hai key mũ riêng |

19/20 khung khác nhau. 113/220 vị trí khớp thay đổi sau chuyển. Sáu đoạn đều đạt N1–N4. Bản tự động có khung Idle trùng nhau, điều mà các cổng màu không phát hiện. Đây là so sánh sau khi đã vẽ bộ phận riêng cho Ranger. Chưa đo tiết kiệm lao động so với vẽ độc lập. Không suy rộng sang nhân vật có hướng nhìn hoặc giải phẫu khác.

Mốc y58, Run chạm ở 1, 4, 5, 8. Đo trên lưới ở 100 px/s, cặp khung chân trụ liên tiếp 4→5 và 8→1 lệch 0 px. Không suy ra trượt bằng 0 ở tốc độ khác hay ở mọi thời điểm giữa hai key. Idle và Hurt giữ RGBA hàng 55–58 của dáng đứng. Mỗi khung sau chỉnh có một khối liên thông. Chi tiết lớp chồng nằm trong journal.json. Cần chủ dự án kiểm tra tay, vạt áo và chuyển tiếp ở 1×.

Mỗi bản có nguồn, timeline, phép chiếu, góc gối và mắt cá trong thư mục `.cache/sprites/forest-ranger-new/animation/`. Bản đầu có đế Run hụt 1 px và chóp mũ tách khi Hurt. Đã thay neo ủng, vẽ lại hai góc mũ và sửa khe màu của lớp che khuất. Trang duyệt giữ thời lượng đồng bộ, cho đổi thứ tự A/B trước khi chọn. Chưa thử gameplay Unity ở mốc này.
