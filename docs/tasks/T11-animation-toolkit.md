# T11 · Bộ công cụ animation phụ thuộc LumaSprite Studio

Chủ dự án đã duyệt B ở T10. Lưu B làm bản đối chứng. Hai lần duyệt mỹ thuật, không thay thế bằng kết quả kiểm kỹ thuật.

1. Xác minh chín clip Knight, nguồn, lịch và dấu SHA. Dựng biến thể Hurt có độ trễ và trọng lượng từ Blender, giữ đế chân, 4 × 100 ms. Báo cả ngoại lệ H1/H2. So B và bản sửa ở 1×, phóng đại và giữa hai đoạn Idle.
2. Sau mốc 1, đóng gói mẫu Knight theo lựa chọn của chủ dự án, tách thông số nhân vật, tư thế tương đối, thời lượng, lớp hình, hiệu ứng và quy tắc chuyển trạng thái.
3. Tái sử dụng Studio, kiểm tra tự động và chỉnh mỹ thuật theo từng khung. Kiểm thử hồi quy mẫu, tái tạo từ dữ liệu nguồn và kiểm lỗi đầu vào.
4. Làm sớm dáng đứng Forest Ranger mới, 64×64, cao 52–54 px, chân y58, tâm x32, 11 khớp, ghim áo, bảng màu và thứ tự che khuất.
5. Sau mốc 1 mới tạo 20 tư thế Ranger cho Idle, Run và Hurt. So bản tự động với bản chỉnh tay và kiểm tiếp xúc, nhịp, lỗi màu, chênh lệch từng khung.
6. Bàn giao công cụ, bài học, tài liệu cho agent, mẫu có thể sửa và báo cáo kiểm thử. Không lưu pixel chưa duyệt vào Git. Dọn tệp tạm của lần chạy, giữ chứng cứ và nguồn.

**Mốc 1** sau bước 1 và phần tĩnh bước 4. Chủ dự án chọn bản Hurt và quyết định dáng Ranger. Dừng ở waiting-owner.
**Mốc 2** sau khi có ba clip, ví dụ và hướng dẫn. Chờ chủ dự án đánh giá kết quả chuyển mẫu trước khi chốt.

## Bàn giao mốc 1 · 14/12/2026

- Mở `out/review/balanced-knight-03/hurt-refine/index.html`. B trong `hurt-3/B` vẫn là nguồn được duyệt. Bản thử là `.cache/sprites/balanced-knight-03/hurt-refine/v2/poses.blend` khung 31–34. Cảnh v1 lưu dấu sai khác một pixel ở (40,48), cảnh v2 sửa gối xa khung 2.
- Mở `out/review/forest-ranger-new/standing/index.html`. Nguồn `.cache/sprites/forest-ranger-new/` gồm concept, master, bản tự động raw, các lượt chỉnh revisions, lưới standing-64.txt và profile.json. Chỉ có dáng tĩnh. Tọa độ y hướng xuống. Đo cả lông mũ khi xét biên nhưng dùng khớp thật để chuyển độ dài chi.
- Phản hồi trong chat hoặc gửi hai JSON từ cuối trang. Phiếu chưa điền. Không thay B hoặc bắt đầu chuyển tư thế khi chưa nhận quyết định.
- Từ gốc Studio chạy `python -I -B docs/tasks/T11/audit.py` với Pillow. Script chỉ đọc và xuất JSON ra stdout. So với inventory.json trong hurt-refine của cache. Jump dùng khớp flight4 trùng flight3 và cảnh Blender flight3. Attack lấy hình và dữ liệu ở finish-2/r2, giữ cảnh v6 cho chuyển động gốc. Kiểm tra lại các cổng theo từng clip khi đóng gói.
- Bước sau duyệt dùng thư viện ở assets/animation-library và mẫu ở assets/characters/balanced-knight. Đối chiếu scripts/animate.ts, src/rig và docs/tasks/T10/apply_idle.py. Thử chuyển Knight sang chính nó trước Ranger. Giữ riêng dịch chuyển thế giới, hiệu ứng và khớp. Không khóa chân đang bay.

SHA-256 của các danh mục cục bộ, theo thứ tự thư mục ở trên.

| Tệp | SHA-256 |
|---|---|
| Hurt nguồn · SHA256.txt | 0F332A46B2C25A6EA5081E1660E55612D514B034AD72FB70BD6D339FBEDA2C52 |
| Hurt báo cáo · SHA256.txt | 92CB54C43AB217B5E92C42E0F2ED74D9D724BDA1966E930FA67DF6B37FB1A430 |
| Ranger nguồn · SHA256.txt | E17A204252C291776EB75B027CA86F9D64BB1C0F80D59A373A131882A60B2AC9 |
| Ranger báo cáo · SHA256.txt | 59AF4965BADED575BC815B2BCCF4C78CDBB6CC5AF772DE1EED190AFBA9F1BFFD |

## Mốc 2 · 14/12/2026

Mốc 1 đã được chủ dự án duyệt qua chat. Chọn Hurt tinh chỉnh v2 và dáng đứng Forest Ranger. Quyết định này thay phần chờ chọn trước đó. Giữ nguyên B làm đối chứng lịch sử.

- Duyệt ba clip tại `out/review/forest-ranger-new/animation/index.html`. Đổi thứ tự A/B trước khi chọn hoặc bật Xem phương pháp. Gửi phiếu T11-Ranger-owner.json hoặc ghi rõ tên bản từng clip khi phản hồi. Không dựa riêng vào chữ A/B sau khi mở lại.
- Mẫu Knight tại `out/review/balanced-knight-03/library/index.html`. Hướng dẫn ở [docs/animation/README.md](../animation/README.md). Gói cục bộ `out/review/animation-kit/T11-Studio.zip` có 79 tệp và danh mục SHA. Git chỉ giữ công cụ, track, profile, bài kiểm và tài liệu. ZIP cần đi cùng khi đổi máy.
- Đã dựng lại ở thư mục thử chỉ có gói ZIP và sáu phụ thuộc nguồn Studio cùng package.json. Không nạp cache cũ. Replay trả 0. So đủ 78 khung Knight và 40 khung Ranger. Sáu sheet Ranger trùng từng byte. Đã xóa bản giải nén thử và thư mục roundtrip sau khi xác minh. Giữ replay.log, tests.txt và các nguồn.
- Mốc 2 bắt đầu khoảng 20:26 và hoàn tất kiểm chứng khoảng 20:43 theo đồng hồ máy. Đo chung cả thiết kế khớp, thao tác công cụ, chỉnh pixel, xuất và thử nghiệm. Không suy ra thời gian tiết kiệm từ số khớp đổi.

| Đối tượng | SHA-256 |
|---|---|
| ZIP | C538B13B69055552389E1F93AAC6ABE6CED805707CF6E3573AB3C45F15126939 |
| SHA256.txt của nguồn Ranger animation | DCB22CA6B159F84C7FA91A1631A30A0A90DFD40B41323E70FB8D369A228BE2C2 |
| SHA256.txt của trang duyệt Ranger | 892547CE9F12DEA2C2A7FFF47A6A28DDB87013CD5A7FED6B00CACAE26822DAE8 |
| SHA256.txt của thư viện Knight | 59E56B3CF1827328B7AB79AD43FD86C4BD0E647BCBC498C101165D8D55BE0CF2 |
