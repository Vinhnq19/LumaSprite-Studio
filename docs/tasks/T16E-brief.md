# T16E · Brief cho phiên làm tiếp

Plan đầy đủ: [T16E-characters-creatures-plan.md](../plans/T16E-characters-creatures-plan.md). Brief này chỉ thêm phần thực thi cho từng bước và prompt để mở phiên mới. Khi plan và brief khác nhau, plan thắng.

## Đã chốt (18/12/2026)

- **Hướng A:** ông lái đò và cóc đầm. Ảnh mẫu cục bộ `out/review/t16e/A.png` (1774×887, Codex image_gen). Không có Ranger hay Warrior trong ảnh, nên được phép gửi làm ảnh tham chiếu cho agent tạo ảnh.
- Bốn mục còn lại của bảng "Owner cần chốt" theo cột Đề xuất: chuyển động bằng Forge key pose cộng `animate.ts`; bản đêm cho NPC, cóc, đèn và cả Ranger, Knight trong bản chơi cục bộ; Talk có một dòng thoại tạm; cóc React khi trúng đòn J, Defeat ở lần thứ ba. Owner có thể đổi ở mốc duyệt hình.

## Số đo từ ảnh A

Người lái đò cao khoảng 765 px ảnh (nón tới đế dép), cây sào nhô trên nón một chút. Cóc cao khoảng 275 px ảnh, đèn khoảng 100 px ảnh. Nếu NPC cao 58–60 px game thì cóc khoảng 21–22 px, đèn khoảng 8 px. Vùng va chạm khi đứng của Ranger cao 52 px, của Knight 45 px (`MeasureSim.cs:86`).

## Bước 2 · Hình tĩnh

Mục tiêu: ba sprite tĩnh ở đúng tỷ lệ game, có bản đêm, xem 1× trong cảnh Mistfen. Dừng ở mốc Owner duyệt hình.

1. **BOARD:** đặt T16E `in progress`, ghi tên agent và ngày.
2. **Ảnh tạo:** dùng skill `sprite-pipeline`, mỗi lần gọi một ảnh. Thử Antigravity Neon trước (`agy`, `gemini-4-neon-low`). Nếu lại gặp HTTP 429, chuyển sang Codex image_gen và không gọi lặp. Codex chỉ trả đường dẫn ảnh, Claude tự chép về. Gửi `out/review/t16e/A.png` làm ảnh tham chiếu nhận diện và màu.
   - **NPC** (`sizes=64`, nhóm standard): `elderly marsh ferryman, wide woven reed conical hat, grey hair bun and long white beard, oiled grey-green cape over a brown tunic with rope belt, rolled trousers, straw sandals, holding a long wooden punting pole upright in the front hand, the other hand empty and relaxed`. **Không có đèn** trong ảnh NPC, vì đèn là phụ kiện riêng. Sào nằm trong sprite NPC. Đặt canvas đủ cao để chứa đầu sào (khoảng 48×72), pivot ở mép sàn giữa hai chân.
   - **Cóc** (`sizes=24`, nhóm chibi, bắt buộc sửa tay trên grid): `squat moss-backed bog toad, warty mud-brown skin, moss and two grass sprigs on its back, pale throat, big round amber-ringed eyes`. Concept chibi riêng, không thu nhỏ từ master lớn.
   - **Đèn** khoảng 8×10 px: Claude vẽ thẳng trên grid bằng `scripts/pixel-harmony.ts from-grid`. Khung sắt tối, kính hổ phách `#e0a040 #f4d27a`, quai tròn. Pivot ở quai cầm. Không cần ảnh tạo.
3. **Bảng màu:** đối chiếu màu của ba sprite với `src/studio/mistfen-palette.ts`. Màu mới phải có màu đêm theo công thức T16D trong `scripts/mistfen-night.ts` (kéo về (10, 18, 34) với keep 0,45). Màu ấm của đèn giữ nguyên.
4. **Trang xem** `out/review/t16e/step2/index.html`:
   - NPC, cóc và đèn đặt trên ảnh cảnh `out/review/t16d/step3/house-5-day.png` và `-night.png`, ở 1× và phóng 4×, cả quay phải lẫn quay trái theo quy ước lật của plan.
   - Đèn gắn ở tay trống của NPC, một bản trước thân và một bản sau thân.
   - Đặt một khung Ranger đứng cạnh để so tỷ lệ, lấy từ bản xuất cục bộ của `integrations/unity/measure/export-data.ts`. Nếu không có bản xuất, dùng vạch cao 52 px (vùng va chạm của Ranger). Trang có Ranger chỉ để trên máy, không commit, không gửi cho agent.
   - Kèm bảng số đo: kích thước, số màu, % pixel lẻ, chiều cao thật.
5. **Kiểm kỹ thuật:** cổng của `sprite-pipeline` và `gate.py noise`. Chỉ báo số, không nhận xét đẹp xấu.
6. **Dừng:** BOARD `waiting-owner`, ghi LOG, commit tài liệu. Không commit pixel, không push.

## Bước 3 · Chuyển động

Làm sau khi Owner duyệt hình tĩnh.

1. **Key pose** bằng Forge `pixel_look.py ask-pose`/`pose` từ master đã duyệt, căn chung canvas.
   - NPC: Walk 4 key, Talk 2 key (tay không cầm sào giơ lên và hạ xuống, đầu gật).
   - Cóc: Move là một cú nhảy, 3 key (nén, bay, đáp). React 2 key (co người, nhắm mắt). Defeat 3 key (lật ngửa, nằm bẹp).
2. **Preset mới** trong `assets/motion-presets/`: `walk.json`, `talk.json`, `creature-move.json`, `react.json`, `defeat.json`, cùng định dạng `idle.json`. Preset là dữ liệu, được commit. Chạy `scripts/animate.ts --parts-only` rồi kiểm nhãn bộ phận trước khi animate. Riêng cóc dùng bộ phận `body`, `head`, `legs`, không dùng tay hay áo choàng.
3. **Dữ liệu:** đặt điểm `footN`/`footF` có `contact`, điểm `hand`, hộp `hurt` của cóc và `travelPx` của Walk và Move. Bước này lưu chúng trong JSON cạnh khung, vì trường metadata chỉ có từ T16E1. Đo trượt chân theo tọa độ thế giới.
4. **Trang xem** `out/review/t16e/step3/index.html`: GIF từng clip ở 1× và phóng, quay phải và quay trái, đèn ở đúng lớp, cạnh Ranger (chỉ trên máy), bảng số đo trượt chân và cổng nhiễu.
5. **Dừng:** Owner duyệt chuyển động.

## Bước 4–5 · Studio rồi Unity

Theo mục "Thay đổi mã" và "Kiểm chứng" của plan.
- Mỗi bước là một hàng BOARD riêng (T16E1, T16E2), một commit, Codex review chỉ đọc và kiểm lại cả bản sửa.
- Script dựng `mistfen-actors.ts` (file mới trong `scripts/`) chép dự án nháp mới nhất của T16D (`.cache/t16d/draft-tMAbWj`, giữ ID; nếu đã mất thì chạy lại `node scripts/mistfen-atmosphere.ts`).
- Bản chơi chạy bằng `run-marsh.ps1 -Actors`.

## Bẫy đã gặp

- **Antigravity hết hạn mức ảnh:** HTTP 429 ngày 18/12 lúc 11:12 và 13:43. Chuyển sang Codex image_gen. Codex nhận tối đa 2 việc cùng lúc.
- **Codex review:** cho phép lệnh shell chỉ đọc. Câu "không chạy tiến trình con" làm Codex không đọc được file. Codex không mở ảnh Warrior.
- **Context-mode** cắt output dài: dùng `ctx_execute` để đọc file lớn.
- **Python đọc rồi ghi file:** ghi bằng `write_bytes(s.encode())` để không đổi xuống dòng.
- **Playwright** phục vụ bản build cũ: chạy `npm run build` trước e2e.
- **Không chạy** `run-marsh.ps1 -House`: lệnh này tạo dự án T16C mới với ID mới.
- **Unity:** số thực dùng `double` để khớp làm tròn với Studio. `JsonUtility` thay cho kiểu `Json` internal.

## Prompt mở phiên mới

Bước 2:

```text
Đọc AGENTS.md, docs/HANDOFF.md §1 và §6, docs/tasks/BOARD.md, 10 mục cuối docs/tasks/LOG.md, docs/plans/T16E-characters-creatures-plan.md và docs/tasks/T16E-brief.md. Làm T16E bước 2 (hình tĩnh: ông lái đò, cóc đầm, đèn) đúng theo brief, rồi dừng ở mốc Owner duyệt hình. Dùng các skill sprite-pipeline, ponytail và trio-orchestrator. Antigravity Neon tạo ảnh, mỗi lần một ảnh; hết hạn mức thì dùng Codex image_gen. Codex review chỉ đọc. Không gửi ảnh Ranger hay Warrior cho agent. Không commit pixel. Cuối phiên ghi LOG và BOARD, commit tài liệu, không push.
```

Bước 3, sau khi Owner duyệt hình:

```text
Đọc AGENTS.md, HANDOFF §6, BOARD, LOG, plan T16E và docs/tasks/T16E-brief.md. Owner đã duyệt hình tĩnh T16E. Làm bước 3 (chuyển động NPC và cóc, preset mới, điểm, hộp, travelPx, trang xem) theo brief, dừng ở mốc Owner duyệt chuyển động. Dùng các skill sprite-animation, sprite-pipeline, ponytail và trio-orchestrator; Codex review chỉ đọc. Cuối phiên ghi LOG và BOARD, commit tài liệu và preset, không push.
```

Bước 4 và 5:

```text
Đọc AGENTS.md, HANDOFF, BOARD, LOG, plan T16E và docs/tasks/T16E-brief.md. Owner đã duyệt chuyển động T16E. Làm T16E1 (Studio) theo mục "Thay đổi mã" của plan, Codex review chỉ đọc và kiểm lại bản sửa, chạy typecheck, test, build, e2e, rồi commit. Sau đó làm T16E2 (Unity) tương tự và dừng ở mốc Owner chơi thử. Dùng các skill ponytail và trio-orchestrator. Không push.
```
