# T16A2 · Agent đề xuất sửa đạo cụ và tile

Trạng thái: chờ Owner duyệt. Viết ngày 16/12/2026, chưa sửa mã. T16B đã xong nên có tile thật để thử.

## Mục tiêu

Trong Xưởng Vẽ, bạn chọn một layer của rương hoặc vài ô trong tileset, ghi yêu cầu rồi giao cho agent. Bạn xem bản nháp, chọn phần muốn giữ, và phần đó về đúng layer, đúng khung. Một lần Hoàn tác là trở lại như cũ.

Xong task này, hai ô FAIL cuối cùng trong ma trận T14.6 thành PASS. T16B và T16C cần chức năng này để sản xuất tile và đạo cụ.

## Đã có và còn thiếu

| Cần | Hiện trạng |
|---|---|
| Giao việc, phân vai, chạy song song, dự phòng, chọn vùng, khóa pixel, xử lý xung đột, hoàn tác | Đã có ở trang Chỉnh animation (T14.5, T14.6) |
| Nguồn cho agent | Nạp một lần từ `out/review/t14/sources.json` khi cầu nối khởi động (`scripts/studio-bridge.ts:49`). Chỉ có các clip Ranger và Knight |
| Trang giao việc | Nguồn nhúng cứng vào HTML (`studio/animation/editor.ts:73`). Bản clone mới thiếu ảnh nguồn nên trang báo 503 |
| Khớp xương | Trang và prompt giả định khung nào cũng có khớp. Đạo cụ và tile không có |
| Ghi về layer | Chưa có. Bản thử rương T14.6C gộp các layer làm một rồi dừng ở đó |

Công cụ MCP (`draw_pixels`, `draw_batch`) đã sửa được mọi asset, nhưng ghi thẳng vào dự án, không có bản nháp để duyệt. Task này không đổi chúng.

## Cách làm

**Chọn: dùng lại trang và cầu nối T14.5, thêm hai đầu nối với dự án.**

Không làm bảng giao việc riêng trong Xưởng Vẽ: phải viết lại khoảng 3.000 dòng giao diện đã qua nhiều vòng review, và roadmap yêu cầu không xây editor riêng cho mỗi nhóm. Cũng không thêm lệnh sửa pixel vào Agent API v1, vì lệnh đó ghi thẳng, bỏ qua bước duyệt.

### 1. Lấy nguồn từ dự án

- Nút **Nhờ agent sửa** trong Xưởng Vẽ, dùng cho layer đang chọn. Với tileset thì chọn thêm các ô.
- Studio yêu cầu lưu dự án trước, rồi chụp một bản nguồn cố định: ID dự án, asset, layer, khung, vùng cắt, revision và SHA của từng cel. Cầu nối đọc nguồn này theo yêu cầu, không cần khởi động lại.
- Mỗi lần giao sửa **một layer**. Ảnh ghép đủ các layer được gửi kèm để xem, ghi rõ là chỉ đọc.
- Tile được cắt theo các ô đã chọn. Vùng gửi đi tối đa 128×128 pixel mỗi khung, lớn hơn thì báo chọn nhỏ lại.
- Màu cho phép là bảng màu của asset cộng màu đang có trong layer.
- Layer khóa, nhóm layer và asset rỗng thì không giao được, có lý do.

### 2. Trang giao việc không cần khớp xương

- Nguồn không có khớp thì ẩn điều khiển khớp, prompt bỏ mục khớp và mẫu lệnh `joint`. Lệnh `joint` gửi tới bị từ chối.
- Đạo cụ và tile chỉ sửa pixel trên các khung có sẵn. Không đổi số khung, thời lượng, pivot, va chạm.
- Trang được dựng sẵn trong `npm run build` và nạp nguồn qua cầu nối, nên bản clone mới cũng mở được. Các clip Ranger và Knight vẫn hiện khi máy có ảnh nguồn.
- Với tile, xem thử ô lặp 3×3 và báo số pixel đổi ở bốn cạnh. Đây là số đo, không phải kết luận đẹp xấu.

### 3. Đưa về đúng layer

- Sau khi bạn nhận bản nháp, bấm **Đưa về Xưởng Vẽ**. Việc ghi đi qua `session.change` của Xưởng Vẽ, nên chỉ là một bước Hoàn tác và dùng lại cơ chế lưu, báo xung đột có sẵn.
- So ba bên trên từng pixel: lúc giao, hiện tại, bản nháp. Pixel bạn đã sửa sau khi giao thì được giữ và liệt kê để bạn chọn.
- Khung dùng chung cel liên kết: mặc định tách liên kết ở khung được sửa, để sửa nắp mở không làm đổi nắp đóng. Trang báo trước khi tách.
- Asset hoặc layer đã bị xóa, đổi cỡ hay khóa thì dừng, giữ nguyên bản nháp và nói lý do.
- Đưa về hai lần không ghi hai lần.
- Trạng thái duyệt của asset tự thành "Bản chỉnh sửa" và bản xuất cũ thành "Đã cũ", nhờ T16A. Agent không tự duyệt.

## Ngoài phạm vi

- Tách layer nắp rương, thêm trạng thái rỗng, tạo đạo cụ mới trong giao diện: T16C.
- Vẽ tile bùn, cỏ, dốc, bậc 8 px và sửa luật autotile: T16B.
- Agent thêm khung, đổi pivot hay va chạm.
- Sửa nhiều layer trong một lần giao.

## Gói việc

| Gói | Nội dung | Viết → review |
|---|---|---|
| 0 | Task file, dòng BOARD, chạy baseline, chốt kiểu dữ liệu nguồn và brief | Claude → Codex Astra |
| 1 | Chụp nguồn từ dự án, cầu nối đọc nguồn theo yêu cầu, prompt không khớp | Codex Sol → Claude |
| 2 | Trang dựng trong build, ẩn khớp, xem tile 3×3 | Codex Sol → Claude |
| 3 | Nút giao việc, so ba bên, ghi về layer, tách liên kết | Codex Sol → Claude |
| 4 | Kịch bản đầu cuối, agent thật, cập nhật `scripts/asset-audit.ts` và README | Claude → Codex Astra |

Các gói chạy lần lượt vì chung tệp. Mỗi gói viết test hỏng trước. Người viết không tự xác nhận bản sửa của mình.

**Hạn mức lúc 16:45 ngày 16/12:** Codex còn 73% tuần và 19% khung 5 giờ, làm mới khoảng 18:20. Claude còn 16% tuần, làm mới 02:00 ngày 18/12. Vì vậy Codex viết phần lớn, Claude chỉ đọc diff và chạy kiểm tra. Claude còn dưới 8% thì dừng ở ranh giới gói, ghi LOG và chờ làm mới. Gemini và Antigravity không dùng để viết hay review, giống T15 và T16A.

## Kiểm chứng

Chạy trên dự án mới trong `.cache/t16a2/`, không đụng `projects/`.

1. **Rương:** agent thật thêm viền kim loại ở mép nắp, layer `trim`, chỉ khung mở. Khung đóng, layer khác, pivot, va chạm và thời lượng giữ nguyên từng byte.
2. **Tile:** agent thật sửa một ô trong tileset 48×48. Các ô khác, ID tile và dữ liệu va chạm giữ nguyên.
3. **Nét của Owner:** vẽ và tẩy ở cùng layer sau khi giao. Đưa về không mất nét nào. Nét do script giả lập.
4. **Hoàn tác:** một bước về đúng từng pixel, kể cả liên kết cel. Lưu, đóng, mở lại vẫn đúng.
5. **Tình huống xấu:** layer bị khóa hoặc xóa, asset đổi cỡ, dự án có revision mới, bấm hai lần, cầu nối chết giữa chừng. Không ca nào ghi sai hay mất bản nháp.
6. **Nối với T16A:** asset đã duyệt đổi sang "Bản chỉnh sửa", bản xuất cũ báo "Đã cũ", xuất lại giữ nguyên `exportId`.
7. **Clone mới:** `npm ci`, mở Studio, giao việc cho một đạo cụ mẫu mà không cần `out/review/`.
8. **Không hỏng cái cũ:** các clip Ranger và Knight vẫn giao, gộp, hoàn tác như trước.
9. Ma trận kiểm kê từ 28 PASS, 2 FAIL thành 30 PASS, 0 FAIL, không ô nào tụt. Script hiện xét theo lệnh của Agent API, phải đổi sang thử luồng thật, không chỉ đổi kết quả.
10. `npm run typecheck`, `npm test` (hiện 404/406 và 2 todo), `npm run build`, `npm run test:studio-ui` (hiện 90/90). Không đổi mã C# nên không chạy lại Unity, trừ khi gói xuất thay đổi.

Agent thật dùng Codex và Claude, mỗi bên một lượt rương hoặc tile. PASS chỉ nói công cụ chạy đúng. Owner tự xem hình trước và sau.

## Rủi ro

| Rủi ro | Cách giảm |
|---|---|
| Sửa trang dùng chung làm hỏng phần animation đã đóng | Chạy toàn bộ test agent và e2e sau từng gói, không chỉ ở cuối |
| Bản nháp và dự án là hai nơi lưu, dễ lệch | Nguồn cố định theo SHA, dự án chỉ đổi khi bấm Đưa về, có mã chống ghi lặp |
| Agent vẽ lệch vì chỉ thấy một layer | Gửi kèm ảnh ghép chỉ đọc, kiểm bằng lượt agent thật ngay sau gói 1 |
| Tile đẹp riêng lẻ nhưng hở khi ghép | Xem 3×3 và số pixel đổi ở cạnh, kiểm ghép đầy đủ ở T16B |

## Điểm dừng

Một commit lên `main`, không push. Cập nhật task file, BOARD, LOG. Báo số đo, phần NOT_RUN, giới hạn và ảnh trước/sau, rồi dừng để Owner xem. Không tự bắt đầu T16B.
