# T16A2 · Agent đề xuất sửa đạo cụ và tile

Trạng thái: xong. Owner duyệt [plan](../plans/T16A2-agent-prop-tile-plan.md) ngày 16/12/2026. Claude viết, Antigravity `gemini-4-carbon-high` review chỉ đọc.

## Cách dùng

1. Trong Xưởng Vẽ, chọn layer. Khoanh vùng nếu chỉ giao một phần. Với tileset, vùng tự nới ra trọn ô.
2. Bấm **Nhờ agent sửa**. Trang giao việc mở đúng layer đó, dùng lại mọi chức năng của T14.5: phân vai, song song, khóa pixel, xem trước, hoàn tác.
3. Bấm **Đưa về Xưởng Vẽ**, xem trước và sau, rồi **Nhận vào layer**.

## Cách làm

| Việc | Cách xử lý |
|---|---|
| Nguồn | Studio chụp một layer thành nguồn cố định theo SHA, kèm ảnh ghép mọi layer để xem. `src/node/studio/agent-source.ts` |
| Cầu nối | Mỗi dự án Studio có dự án riêng trong cầu nối, mỗi bản giao một tệp, giữ 60 bản hoặc 200 MB gần nhất. `src/node/bridge/project-sources.ts` |
| Trang | Dựng trong `npm run build` thành `dist/studio/animation.html`, nên clone mới cũng chạy. Nguồn không có khớp thì ẩn phần khớp, nhịp và cấu trúc tự do |
| Ghi về | So ba bên từng pixel: lúc giao, hiện tại, bản nháp. Pixel Owner đã đổi sau khi giao được giữ, trừ khi Owner chọn dùng bản nháp. `src/studio/agent-return.ts` |
| Cel dùng chung | Tách ra khi các khung phải khác nhau, hoặc khi layer khác đang dùng cùng hình. Hộp xem trước báo số khung bị tách |
| Giới hạn giao | Vùng tối đa 128×128 px, 64 khung, tổng 524.288 pixel |

## Kiểm chứng

| # | Mục | Kết quả |
|---|---|---|
| 1 | Rương với Codex thật | PASS, 12 px vào layer `trim`, khung đóng và layer khác giữ nguyên |
| 2 | Tile với Claude thật | PASS, 7 px trong một ô, ô khác và tileset giữ nguyên |
| 3 | Nét của Owner sau khi giao | PASS, một nét vẽ trùng chỗ và một nét tẩy đều còn. Nét do script giả lập |
| 4 | Hoàn tác, lưu, mở lại | PASS, cả ở dự án vượt 64 MB bộ nhớ |
| 5 | Tình huống xấu | PASS: layer khóa, xóa, đổi cỡ, mất khung; tab khác lưu khi hộp nhận đang mở; mất kết nối; nhận hai lần |
| 6 | Nối với T16A | PASS: asset đã duyệt thành "đã đổi" sau khi nhận, mã xuất giữ nguyên. Nhãn "Đã cũ" của lần xuất dựa trên cùng SHA, đã thử ở T16A, không thử lại |
| 7 | Bản sao sạch không có `out/review/` | PASS: `npm ci`, rồi giao và nhận một đạo cụ |
| 8 | Clip Ranger và Knight | PASS, toàn bộ e2e cũ của trang giao việc |
| 9 | Ma trận kiểm kê | 30 PASS, 0 FAIL, 18 NOT_RUN. Trước đó 28, 2, 18 |
| 10 | Kiểm tra chung | typecheck 0, build 0, npm test 422/424 và 2 todo cũ, e2e 102/102. Không đổi mã C# nên không chạy lại Unity |

Ảnh trước và sau của lượt agent thật: `.cache/t16a2/live.png`. Chấm hồng là nét giả lập của Owner. PASS chỉ nói công cụ chạy đúng, không phải duyệt hình.

## Review của Carbon và Codex

- Lượt 1: 10 lỗi và 4 test chưa chứng minh đúng tên. Nặng nhất là bấm đưa về khi mất kết nối làm mất nét, và tab khác lưu khi hộp nhận đang mở.
- Lượt 2: xác nhận cả 10 đã đóng, tìm thêm 5 lỗi do bản sửa gây ra, trong đó Hoàn tác hỏng ở dự án lớn.
- Lượt 3: không có kết quả. Gemini hết hạn mức 5 giờ và trả về câu trả lời rỗng. **Năm bản sửa cuối chỉ được kiểm bằng test, Carbon chưa xác nhận.** Ba trong năm có test riêng: Hoàn tác ở dự án lớn, hai lần lưu liên tiếp và đóng hộp giữa chừng, nguồn bị xóa giữa hai lần đọc. Hai chỗ còn lại chưa có test riêng: đổi khung xem thử khi đang tải, và địa chỉ trỏ tới clip không có.

Owner đổi sang Codex (`gpt-6.3-astra`, chỉ đọc) để kiểm thay lượt 3:

- Lượt 1: năm bản sửa trên mới đóng 2, còn hở 3. Tìm thêm 6 lỗi, gồm vùng chọn rời nhau bị giao cả phần ở giữa, và Hoàn tác mất tác dụng khi nhận vào layer trống rất lớn.
- Lượt 2: đóng 7 trong 9, tìm thêm 2 lỗi do bản sửa.
- Lượt 3: đóng hết 4 điểm còn lại, tìm thêm 1 lỗi. Lỗi này có từ T14.5: một lần lưu hỏng làm mọi lần lưu sau bị bỏ qua.
- Lượt 4: đóng, không còn lỗi mới.

Khi lặp test nhiều lần, Claude tìm thêm 2 lỗi: trang hiện "Cầu nối" trước khi nối xong, và bản nháp lớn bị tính chậm.

## Giới hạn

- Vùng chọn không liền nhau vẫn giao được, agent không sửa được phần nằm ngoài vùng chọn.
- Bản nháp tạo hình mới quá lớn (trên 56 MB) bị từ chối, vì nhận vào sẽ không hoàn tác được.
- Mỗi lần giao một layer. Muốn sửa nhiều layer thì giao nhiều lần.
- Agent không thêm khung, không đổi nhịp, pivot hay va chạm.
- Ảnh ghép để xem là ảnh lúc giao. Vẽ thêm sau đó thì trang giao việc không cập nhật, nhưng lúc nhận về vẫn so với bản hiện tại.
- Bản cài từ gói npm chưa kèm cầu nối agent, như trước đây.

## Chạy lại

```powershell
npm run build
node --experimental-strip-types scripts/agent-layer-run.ts chest dry
node --experimental-strip-types scripts/agent-layer-run.ts tile claude
node --experimental-strip-types scripts/asset-audit.ts
```
