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

## R2 · Forest Ranger · 14/12/2026

Phiếu T11-Ranger-owner.json (SHA-256 79B647B838C785557B9F064B27E8FA988A53C8EF7AB467062B63B8204A9741E9) khớp sáu sheet. A là art, B là auto. Chủ dự án yêu cầu sửa Idle và Run, nghiêng về Idle A. Hurt ngang nhau, chưa chọn bản duy nhất. Giữ cả hai. R2 dùng A làm đối chứng chung để so đồng bộ và giữ nguyên hai lịch.

- Nguồn ở `.cache/sprites/forest-ranger-new/animation-r2/`. Xem keys.mjs, poses.blend, projected.json, paint.mjs, changes.json và layers.json. Hai lượt khớp, ba lượt dựng lưới. Các thử nghiệm trước nằm trong study. Không nhập lại vào thư viện trước khi duyệt.
- Idle ghim áo và khăn vào cổ, giữ đầu cách cổ 5 px theo y. Kiểm đầu tiếp giáp cổ qua ít nhất 8 cặp pixel, khoảng trống hai tay ở x27 và x39 qua y32–39. Giữ nguyên y42–58. Hàng 41 gồm cả viền găng mới.
- Run vẽ tám tư thế mỗi bên, lệch 4 khung. Trong 4 key chân sau, mắt cá đi qua y49,45,38,40 thay vì y44,42,44,44. Tại tốc độ nền 100 px/s, cặp 4→5 và 8→1 khớp hàng đế sau khi dịch 8 px. Kiểm trên lưới, chưa đo trong game.
- Kiểm lại bằng `python -I -B docs/tasks/T11/ranger-r2.py` sau khi chạy pack-motion, check-motion và khứ hồi lưới. Báo cáo ở `out/review/forest-ranger-new/animation-r2/index.html`. A/B được tráo khi tải, xem tên phiên bản trước khi phản hồi qua chat hoặc gửi T11-Ranger-R2-owner.json.
- SHA-256 của danh mục nguồn R2 là B0156FA67F4D4513455EDCEDEA31A82712E1B195F15A6141E7B3F5BC3A468754. Danh mục báo cáo là 57A783B08D0D7E87E5342E48E5282E2643EC3DA79EBC1E9911735F3D235D04FB.

## R3 · Forest Ranger · 15/12/2026

Phiếu `T11-Ranger-R2-owner.json` (SHA-256 F8420D68B4372D595A983EB752368D0B84B60A455A3BC95BC67077AF8BEF0CB4) khớp bốn sheet. Theo thứ tự trên phiếu, A là before và B là art.

- Chủ dự án chọn **Run B**. Khóa `out/review/forest-ranger-new/animation-r2/Run/sheet.png` (c10bea11336e76f8150d7a3f62674f6faf54d6b1d453e8abe96775ab917cc584), 8 khung, 640 ms. Giữ cả hai bản Hurt và ZIP T11 hiện có.
- Sửa **Idle A** từ `out/review/forest-ranger-new/animation/art/Idle/sheet.png` (6c3980635470349a28b4b2541a887c43c844b3e7689bc34de8c9d27434839843). Nguồn R3 ở `.cache/sprites/forest-ranger-new/idle-r3/` gồm breathe.mjs, poses.blend, projected.json và ba lượt dựng lưới. Dùng idle-v3.mjs cho bản trình duyệt.
- R3 thử 16 khung trong 2.620 ms, đầu đi theo ngực 1 px, gấu áo và tay đi sau, mắt khép 90 ms. Giữ RGBA của A từ y42 trở xuống. Lịch gốc 8 khung trong 1.600 ms vẫn có trong báo cáo. Chế độ cùng chu kỳ chỉ điều chỉnh phát lại trên trang.
- Chạy `python -I -B docs/tasks/T11/idle-r3.py` sau khi đóng gói, chạy check-motion và khứ hồi lưới. Kiểm hai GIF, 376 tệp đối chứng, tiếp xúc cổ, khoảng hở tay và chân cố định. Báo cáo ở `out/review/forest-ranger-new/idle-r3/index.html`. Chờ phiếu `T11-Ranger-R3-owner.json` cho riêng Idle. SHA-256 sheet R3 là 9eafc88ddfd20d63262baf9975a64ec22c27aa0b6e8c12c2c83248d18a450f4d.
- SHA-256 danh mục nguồn R3 là 32AE5C4A0A29EB6F7B4976DA81BE2EA891A69E0758A54C439213E54D4EC2A39E. Danh mục báo cáo là 628D0EFAC4C6F7E250DE14B3F62CD571160EF810C9A4F5B7908B7F31CF270C69.

## R4 · Forest Ranger · 15/12/2026

Chủ dự án phản hồi qua chat về chỗ đứt tay, khoảng hở dưới đầu và chuyển động tay ở bản sửa. Không có số khung cụ thể nên đã rà toàn bộ A và R3. Khung 4–5 của A có 4 pixel viền trong 6 cột giữa cằm ở y19. Tay xa R3 có lúc chỉ nối bằng một cột màu sau khi loại viền, áo choàng và thân.

- Giữ lịch 16 khung, 2.620 ms, nhịp đầu và chớp mắt R3. Dựng lại khuỷu và bàn tay từ bản sao cảnh R3, đặt tay gần xuôi về trước, cho bàn tay theo sau khuỷu 1 px theo chiều dọc. Vẽ lại tay áo, găng, chỗ nối cằm và khăn. Giữ nguyên chân từ y42, Run R2, Hurt và ZIP cũ.
- Nguồn ở `.cache/sprites/forest-ranger-new/idle-r4/` gồm keys.mjs, poses.blend, projected.json, changes.json và bốn lượt dựng lưới. V3 nội bộ vẫn còn một cột màu ở tay xa. Dùng idle-v4.mjs và v4 cho bản bàn giao. SHA-256 sheet là 8f68f6e94404b2ed8c4af27c6d3ea4d3273c82ce1578fcc63695f10960596e36.
- Từ thư mục Studio, sau pack-motion, check-motion và khứ hồi pixel-harmony, chạy `python -I -B docs/tasks/T11/idle-r4.py`. Kiểm độ nối màu giữa hai hàng kề nhau trên từng lớp tay, dải dưới cằm, khớp và mối lặp. Các vùng đo chỉ áp dụng cho Ranger ở dáng Idle này.
- Xem `out/review/forest-ranger-new/idle-r4/index.html`. Chọn Cổ và vai hoặc Hai tay để xem đồng bộ. Nhấn Ghi khung vào phiếu để đánh dấu, tải T11-Ranger-R4-owner.json hoặc trả lời qua chat. Chưa duyệt Idle.
- SHA-256 danh mục nguồn R4 là F332B245576998D61AAF636FC5DF8AFD2794BD34142EEED8D56E2B41E0F195C0. Danh mục báo cáo là D696A76D148A1004E9A7FECAE237204AE2A3E0C505D436CB658BE3AD78ACC292.

## Chốt T11 · 15/12/2026

Chủ dự án duyệt Idle R4 trong chat. Dùng quyết định này thay trạng thái chờ ở trên, không sửa phiếu gốc. Run R2 đã chọn qua phiếu, Hurt ngang nhau. Giữ cả hai bản Hurt trong thử nghiệm chuyển mẫu, chưa có bản mặc định. [Kết quả](../animation/T11-results.md) ghi rõ phạm vi duyệt từng clip. Gói bổ sung cục bộ `out/review/animation-kit/T11-Ranger-approved.zip` có SHA-256 `bccb3225604c84f1add8dc066b9635da6a167f31a1e3a15db50c2b201788161f`. Giữ nguyên ZIP Studio gốc. Chưa duyệt chuyển trạng thái hay gameplay.
