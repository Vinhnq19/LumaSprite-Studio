# T16C · Nhà sàn và đạo cụ Mistfen

Owner duyệt kế hoạch ngày 16/12/2026, chọn mẫu A và giao Codex làm tiếp ngày 17/12/2026. Owner yêu cầu đồng bộ nét, tăng độ tương phản và làm tiếp các bước còn lại. Đã triển khai Studio và Unity, đóng theo yêu cầu của Owner sau kiểm tra kỹ thuật ngày 17/12/2026. Xem [bàn giao](../tasks/T16C-handoff.md).

## Mục tiêu

Đặt được vào bản đồ Mistfen một căn nhà ghép từ từng mảnh và bảy đạo cụ có trạng thái. Trong Unity, nhân vật đi qua đúng lớp trước và sau, bấm nút thì cửa, rương và đèn đổi trạng thái. Đổi một cửa sổ hay một kiểu mái không phải vẽ lại nhà.

**Owner đã chốt ngày 16/12/2026**

| Mục | Quyết định |
|---|---|
| Kiểu nhà | Nhà sàn gỗ xám bạc trên cọc, mái tranh rêu, cùng loại gỗ với bến |
| Cửa | Ở mặt trước. Đi ngang qua trước nhà, bấm nút để mở. Trong nhà để task sau |
| Đạo cụ cũ | Giữ nguyên. Vẽ bộ mới theo tông Mistfen |
| Phân công | Claude làm, Codex Astra review chỉ đọc. Antigravity chỉ tạo ảnh mẫu |

Chuẩn T15 và T16B giữ nguyên: ô 16 px, PPU 32, camera 320×208, sáng trên trái, viền tối 1 px, cửa cao 64 px, bậc 8 px tự bước lên.

## Repo đang có gì và thiếu gì

| Việc | Hiện trạng |
|---|---|
| Ghép mảnh trên lưới, va chạm, đặt lại cả cụm | Có: tileset, layer bản đồ và Stamp trong `studio/pixel/map-editor.ts` |
| Tile và bản đồ sang Unity | Có: prefab Tilemap, layer "overhead" vẽ trước nhân vật |
| Đặt đạo cụ vào cảnh, chọn trạng thái bằng tag | Có trong Studio, nhưng **trạng thái bị mất khi xuất Unity** (`src/node/studio/production-worker.ts`) |
| Vùng va chạm | Mỗi đạo cụ chỉ có một hộp chung cho mọi trạng thái, chưa có vùng tương tác |
| Đạo cụ trong Unity | Chỉ nhập ảnh, chưa có prefab và chưa đặt theo cảnh |
| Xem cảnh trong Studio | Mọi đạo cụ nằm trên toàn bộ bản đồ, nên lan can phía trước không che được nhân vật |
| Tạo đạo cụ trong giao diện | Chỉ có một mẫu đèn đá. Tám đạo cụ cũ chưa có nút tạo (S3) |
| Rương | Nắp và thân chung layer, không có trạng thái rỗng (S4) |

## Cách làm nhà

| Cách | Được | Mất |
|---|---|---|
| **A. Tileset nhà và Stamp (đề xuất)** | Dùng lại trình sửa bản đồ, va chạm, đường xuất Unity. Đổi mảnh là tô đè vài ô. Sửa một ô thì mọi nhà cập nhật | Mảnh phải khớp lưới 16 px |
| B. Mỗi mảnh là một đạo cụ | Đặt tự do từng pixel | Mỗi nhà hơn mười lần đặt, dễ lệch mép, phải làm thêm chức năng gom nhóm |
| C. Trình dựng nhà riêng | Tiện nhất khi có nhiều nhà | Trái với roadmap: không xây editor riêng cho từng nhóm |

Theo cách A, nhà là hai phần: phần sau (mái, tường, cửa sổ, sàn hiên) ở layer thường, phần trước (cột hiên, lan can, mép mái) ở layer "overhead". Cửa là đạo cụ vì có trạng thái.

Sàn hiên cao 16 px so với đất, mỗi đầu có hai bậc 8 px. Nhân vật tự bước lên được, không cần nhảy.

## Nội dung

**Tileset `mistfen-house`**, tối đa 48 ô:

- Mái tranh: mép trái, giữa, mép phải, nóc, hai kiểu rêu.
- Tường ván: cạnh, giữa, hai kiểu ván, khung chừa chỗ cho cửa 32×64 px.
- Cửa sổ: đóng, mở, sáng đèn. Cùng cỡ nên thay cho nhau được.
- Sàn hiên, bậc 8 px, cọc trên đất và dưới nước, cột hiên, lan can.

**Đạo cụ**, mỗi món tách layer để sửa riêng từng phần:

| Đạo cụ | Cỡ ô vẽ | Trạng thái | Va chạm |
|---|---|---|---|
| Cửa | 32×64 | Đóng → đang mở → mở, và ngược lại | Không chặn, chỉ có vùng bấm |
| Rương | 32×32 | Đóng → đang mở → mở có đồ → rỗng | Không chặn |
| Đèn cột | 16×48 | Tắt, bật (lửa 3 khung lặp) | Không chặn |
| Thùng gỗ | 24×24 | Một | Mặt trên đứng được |
| Biển gỗ | 24×32 | Một, có vùng đọc | Không chặn |
| Cây đầm lầy | 64×96 | Một | Không chặn |
| Bụi | 32×16, hai kiểu | Một | Không chặn, đặt trước hoặc sau nhân vật |

Cao của thùng và cỡ cây có thể chỉnh sau khi Owner xem ảnh mẫu. Thùng cao hơn mức nhảy 15 px thì chỉ đứng được khi có bậc bên cạnh.

## Thay đổi mã

**Dữ liệu.** Mọi trường mới đều tùy chọn, nên dự án cũ không đổi SHA và không mất dấu duyệt.

- Mỗi tag của đạo cụ có thể ghi: hộp va chạm, vùng tương tác, trạng thái kế tiếp và lý do chuyển (bấm nút hoặc chạy hết khung). Tag không ghi gì thì dùng hộp chung như cũ.
- Mỗi lần đặt đạo cụ trong cảnh có thể chọn "trước nhân vật". Mặc định là sau.

**Studio**

- Phần "Trạng thái đạo cụ" trong bảng asset: chọn tag, lấy hộp từ vùng chọn, chọn trạng thái kế tiếp. Có nút bấm thử ngay trên khung xem.
- Xem cảnh vẽ theo thứ tự: bản đồ, đạo cụ phía sau, nhân vật, đạo cụ phía trước, layer "overhead". Phải kiểm cảnh cũ có layer "overhead" trước khi đổi.
- Kệ mẫu có thêm bộ đạo cụ Mistfen và tám đạo cụ cũ. Đóng S3 và S4.

**Unity**

- Gói xuất ghi thêm trạng thái của từng đạo cụ, trạng thái lúc đặt và lớp trước/sau.
- Bộ nhập tạo một prefab cho mỗi đạo cụ và một prefab cho cảnh, đặt tên theo ID để nhập lại vẫn giữ liên kết.
- Một component nhỏ giữ trạng thái, đổi khung, đổi hộp va chạm và phát sự kiện khi chuyển. T16G dùng sự kiện này cho âm thanh, T17 dùng để phát vật phẩm.
- Bản chơi Mistfen thêm nhà, đạo cụ và phím tương tác.

**Nguồn hình.** Vẽ bằng lưới chữ như T16B, dùng lại màu và cách vẽ gỗ trong `scripts/mistfen-art.ts`. Trước khi duyệt, mọi thứ nằm ở `.cache/t16c/` và `out/review/t16c/`.

## Thứ tự và điểm dừng

1. **Ảnh mẫu (đã xong).** Owner cho phép Codex tạo ba ảnh từ chữ bằng ImageGen và chọn **A** (`out/review/t16c/A.png`). Nhà mái đơn dốc, cửa giữa, hai cửa sổ sáng, lan can gỗ. Không gửi ảnh Ranger hay Warrior.
2. **Hình.** Codex vẽ tileset nhà và đạo cụ. Ghép hai căn khác nhau từ cùng bộ mảnh. Trang xem có ảnh 1×, ảnh phóng, Ranger và Knight đứng cạnh, từng trạng thái, lớp va chạm. **Dừng: Owner duyệt hình.**
3. **Studio.** Dữ liệu trạng thái, giao diện, xem cảnh, kệ mẫu. Viết test hỏng trước. Codex review.
4. **Unity.** Prefab, trạng thái, bản chơi. Codex review. **Dừng: Owner chơi thử.**
5. **Đóng.** Sửa theo góp ý, tài liệu, ma trận kiểm kê, một commit, không push.

**Hạn mức.** Claude còn khoảng 6% tuần, làm mới lúc 02:00 ngày 18/12. T16B và T16A2 mỗi task tốn khoảng 5%, và T16C có thêm phần trạng thái. Vì vậy chỉ nên làm bước 1 trước giờ đó, từ bước 2 làm sau. Gemini có lại hạn mức 5 giờ lúc 21:54 ngày 16/12, còn khoảng 26% tuần. Codex còn khoảng 68% tuần. Nếu hết giữa chừng thì dừng ở ranh giới bước và ghi LOG.

## Kiểm chứng

1. **Ghép mảnh:** hai căn nhà khác kích thước từ cùng tileset, không hở pixel. Đổi cửa sổ và kiểu mái chỉ thay các ô đó, ô khác giữ nguyên.
2. **Lớp trước/sau:** chụp nhân vật trước tường, sau cột hiên, sau bụi, trước cây. Unity khớp hình xem cảnh của Studio, lệch 0 pixel khi không có ánh sáng.
3. **Chân đế:** pivot của mỗi đạo cụ giống nhau ở mọi khung và mọi trạng thái, đáy chạm mặt đất lệch 0 px.
4. **Trạng thái:** đi hết mọi chuyển tiếp của cửa, rương, đèn. Bấm liên tục khi đang mở không nhảy trạng thái. Rương rỗng bấm nữa không mở lại. Mỗi lần chuyển phát đúng một sự kiện.
5. **Vùng tương tác:** bấm được ở mép trong, không bấm được ở 1 px ngoài mép. Hai vùng chồng nhau thì chọn cái gần hơn.
6. **Di chuyển:** 20 chuỗi phím ngẫu nhiên × 6.000 bước mỗi nhân vật, đi qua hiên, bậc và thùng. Không kẹt, không lọt sàn.
7. **Giữ liên kết:** vẽ lại một ô nhà, thêm một trạng thái, đổi tên đạo cụ rồi nhập lại. Prefab và đạo cụ đặt tay vẫn trỏ đúng.
8. **Agent:** giao layer nắp rương qua nút "Nhờ agent sửa", các trạng thái khác giữ nguyên.
9. **Không hỏng cái cũ:** `npm run typecheck`, `npm test` (hiện 422/424, 2 todo), `npm run build`, `npm run test:studio-ui` (hiện 102/102), Mistfen 20/20, số đo T15, Courtyard, Platformer. Dự án cũ mở rồi lưu không đổi SHA.
10. **Ma trận kiểm kê:** giữ 30 PASS và 0 FAIL, S3 và S4 chuyển sang đã xử lý.

Đạt các mục này chỉ chứng minh công cụ chạy đúng. Hình đẹp hay không do Owner quyết ở bước 2 và 4.

## Ngoài phạm vi

- Nội thất, chuyển cảnh khi qua cửa: T17. Ở đây cửa chỉ mở và phát sự kiện.
- Chìa khóa, cửa khóa, vật phẩm trong rương, khung đọc biển: T16F.
- Sương, mưa, ánh sáng ngày/đêm: T16D. Đèn chỉ có quầng sáng vẽ sẵn.
- Phá thùng, hiệu ứng và âm thanh: T16G.
- Không đụng `projects/`, đạo cụ cũ, Production Defaults. Giấy phép bộ mới để "Chưa rõ" tới khi Owner quyết. Không commit ảnh hay bản chơi có Ranger.
