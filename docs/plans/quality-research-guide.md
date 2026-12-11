# Hướng dẫn nghiên cứu: hướng nâng chất lượng pixel art do AI tạo

> Mục tiêu cuối: một ứng dụng giúp AI tạo pixel art **dùng được trong game** (nhân vật + animation + tile, xuất Unity).
> Tài liệu này hướng dẫn chủ dự án tự chạy một vòng nghiên cứu ~2–3 tuần để chọn hướng, thay vì tiếp tục tinh chỉnh từng tham số.
> Viết ngày 2026-12-11, dựa trên `docs/HANDOFF.md` (commit `bac7215`).
>
> **Cập nhật 2026-12-11:** mảng A đã xong ([báo cáo](<../research/reports/Toàn cảnh AI tạo pixel art.md>)). Chủ dự án quyết định **chỉ dùng AI agent (Claude, Antigravity, Codex)**, bỏ các nhánh sinh ảnh C2, C3, C4. Các mục §3.B và §3.D vẫn áp dụng; §3.C được thay bằng kế hoạch agent-pixel-plan.md trong cùng thư mục.

---

## 0. Tình hình hiện tại — chẩn đoán ngắn

**Pipeline hiện tại:** Sculta 3D (`.sculta`/`.glb`) → raster 3/4 side-view → toon quantizer + palette lock → **stamp ASCII vẽ tay cho từng nhân vật** (`src/workbench/stamps/sallet-knight.ts`, ~500 dòng, ~300 hàng pixel) → `pixel-polish.ts` → gate đo lường → review.

**Kết quả:** Layer 3 tự chấm `3.08 → 3.79` sau 8 commit Quality-64, vẫn dưới `4.3`. Blind test của chủ dự án: Warrior thắng 5/6 tiêu chí, Knight chỉ thắng "cảm giác vẽ tay" — và cảm giác đó đến từ **stamp vẽ tay**, không phải từ phần tự động.

Ba vấn đề gốc (đây là lý do cần nghiên cứu chứ không chỉ sửa tiếp):

1. **Trần chất lượng của kiến trúc.** Phần "đẹp" là phần vẽ tay; phần tự động (raster 3D + luật polish) tạo ra phần "trông như máy làm". Sửa luật giúp tăng dần từng chút nhưng chưa có bằng chứng là chạm được mức Warrior.
2. **Không mở rộng được.** Mỗi nhân vật mới cần một bộ stamp ASCII + palette spec + pose riêng. Đó là "người/agent vẽ tay qua code", chưa phải "AI tạo". Halberdier đang kẹt vì cần thiết kế lại palette/stamp, không chỉnh tham số được.
3. **Thước đo chưa đáng tin.** Gate v1–v4 đều pass mà blind test vẫn thua; tự chấm của Claude lạc quan. Đang tối ưu theo một tham chiếu duy nhất (Warrior) → rủi ro Goodhart: đạt số mà không đẹp hơn.

→ Câu hỏi đúng không phải "chỉnh tham số nào tiếp", mà là **"kiến trúc nào cho phép AI tạo sprite đạt chất lượng game với chi phí thấp cho mỗi nhân vật mới?"**

---

## 1. Câu hỏi nghiên cứu (RQ)

| # | Câu hỏi | Vì sao quan trọng | Trả lời bằng |
|---|---|---|---|
| RQ1 | Pipeline hiện tại có trần ở đâu? Nếu dồn thêm 2 tuần thì đạt blind test không? | Quyết định tiếp tục hay đổi hướng | Thí nghiệm "vẽ tay mục tiêu" (§3.C1) |
| RQ2 | Các hướng tạo ảnh khác (diffusion pixel-art, hybrid 3D + diffusion, LLM vẽ pixel) cho chất lượng/độ nhất quán ra sao ở 64px? | Có thể có hướng trần cao hơn hẳn | Quét thị trường + bake-off (§3.A, §3.C) |
| RQ3 | Đo chất lượng thế nào cho rẻ mà tương quan với mắt người? | Không có thước đo tốt thì mọi vòng lặp đều mù | Bộ benchmark + hiệu chỉnh metric theo blind test (§3.B) |
| RQ4 | Vai trò của AI agent nên là gì: *họa sĩ* (đặt từng pixel), *đạo diễn* (chọn pose/palette/brief, gọi công cụ), hay *người sửa* (cleanup sau khi model ảnh vẽ)? | Quyết định thiết kế MCP/Studio | Bake-off + đo số lần sửa tay |
| RQ5 | "Chất lượng game" cụ thể là gì với người dùng mục tiêu? (indie dev? chính bạn làm game?) Độ nhất quán giữa frame, đọc được ở 1×, palette chung với tile… quan trọng hơn hay "đẹp từng frame" quan trọng hơn? | Tránh tối ưu sai tiêu chí | Tự viết 1 trang product brief (§2) |

---

## 2. Bước 0 (nửa ngày) — chốt khung trước khi nghiên cứu

1. **Làm ngay blind test `c200146`** (sheet đã có trong `.cache/quality-64/p4-value/`). Ghi kết quả như `blind-a84ad1d`. Đây là điểm dữ liệu rẻ nhất: value pass có giúp thật không.
2. **Viết product brief 1 trang** (trả lời RQ5): người dùng là ai, đầu vào là gì (prompt? concept art? model 3D?), đầu ra bắt buộc (bộ clip nào, kích thước nào, xuất Unity), "đủ tốt" nghĩa là gì, ngân sách thời gian cho một nhân vật mới (ví dụ: ≤ 1 giờ công người).
3. **Chọn 3–5 tham chiếu thay vì 1.** Warrior-V1.3 + 2–4 pack khác phong cách gần (side-view 48–64px, chibi/knight). Chỉ lưu số đo đã trích xuất, không commit pixel (giống quy tắc hiện tại).
4. **Khóa tiêu chí quyết định** (§5) *trước* khi xem kết quả thí nghiệm, để không tự thiên vị.

---

## 3. Bốn mảng nghiên cứu

### A. Quét bối cảnh (3–4 ngày) — "người khác đã giải bài này thế nào?"

Lập ma trận so sánh. Với mỗi mục, ghi: cách tạo ảnh, cách giữ nhất quán giữa frame, cách ra đúng lưới pixel/palette, chất lượng ở 64px, giấy phép, có API/MCP không, chi phí.

Danh sách khởi đầu (kiến thức đến giữa 2026 — **phải xác minh lại**, thị trường đổi nhanh):

- **Công cụ thương mại AI pixel art:** PixelLab (có animation theo skeleton, xoay hướng, inpaint, có MCP server), Retro Diffusion (model pixel riêng, plugin Aseprite), Scenario, Ludo.ai, God Mode AI. Mục đích: biết **trần hiện tại của ngành** và họ dùng kiến trúc gì.
- **Mã nguồn mở:** LoRA/checkpoint pixel art cho SD/FLUX, node ComfyUI cho pixel art, công cụ "snap" ảnh AI về lưới pixel thật (ví dụ unfake.js, proper-pixel-art), các bộ lượng tử hóa palette.
- **Bài báo nên đọc** (tìm bản mới nhất):
  - *Pixelated Image Abstraction* (Gerstner et al., 2012) — nền tảng chuyển ảnh → pixel art.
  - *Deep Unsupervised Pixelization* (Han et al., 2018) và *Make Your Own Sprites: Aliasing-Aware and Cell-Controllable Pixelization* (Wu et al., SIGGRAPH Asia 2022).
  - *SD-πXL: Generating Low-Resolution Quantized Imagery via Score Distillation* (SIGGRAPH Asia 2024) — tạo ảnh lượng tử, palette cố định.
  - *Sprite Sheet Diffusion* (arXiv 2024–2025) — sinh sprite sheet nhân vật nhất quán.
  - Hướng pose-guided animation (Animate Anyone, AnimateDiff + ControlNet) — giữ danh tính nhân vật giữa các frame.
- **Pipeline game thật dùng 3D → pixel:** Dead Cells (Motion Twin: mô hình 3D render thấp phân giải, toon shading, không khử răng cưa) — bài học về giới hạn và cách họ bù bằng art direction.
- **Lý thuyết vẽ tay** (để biết metric nào có ý nghĩa): sách/bài của các họa sĩ pixel về value grouping, sel-out, cluster, smear frame, animation 12 nguyên tắc ở độ phân giải thấp.

**Đầu ra:** báo cáo trong `docs/research/reports/` — ma trận + 3 kiến trúc ứng viên có lý do.

Cách làm nhanh: dùng Claude với skill `deep-research` để tổng hợp, hoặc giao Codex đọc từng nguồn ("tóm tắt cách X giữ nhất quán frame, 10 dòng, kèm link"). Tự mở thử các công cụ thương mại có bản miễn phí bằng tay — đừng chỉ đọc quảng cáo.

### B. Thước đo & benchmark (2–3 ngày, làm song song với A) — trả lời RQ3

1. **Bộ benchmark cố định:** 3 brief nhân vật (knight, enemy cầm vũ khí dài, một nhân vật không giáp — để tránh overfit vào giáp thép) × 3 clip (idle, run, attack) ở 64px, right-facing.
2. **Giao thức blind test chuẩn:**
   - So sánh cặp (2AFC) từng clip, thứ tự ngẫu nhiên, trộn với tham chiếu **cùng phong cách nhưng khác nhân vật** để giảm việc nhận ra thiết kế.
   - Ngoài bạn, nhờ thêm 2–3 người (dev game, người chơi). Ghi file JSON như `blind-a84ad1d`.
   - Chỉ số chính: **tỉ lệ thắng / hòa so với tham chiếu**, không phải điểm tuyệt đối 1–5.
3. **Hiệu chỉnh metric:** gom mọi kết quả blind test (cũ + mới), tính tương quan của từng metric gate (darkShare, raggedness, IoU run…) với thắng/thua. Giữ metric có tương quan, bỏ metric không. Gate chỉ nên là **bộ lọc rác**, không phải tiêu chí nghiệm thu.
4. **Giám khảo AI kiểu so sánh cặp:** thử cho model thị giác (Claude, GPT, Gemini) chọn A/B trên cùng cặp blind test, đo mức đồng ý với người. Nếu ≥ 80% → dùng làm vòng lặp nhanh; nếu không → chỉ dùng người.

**Đầu ra:** một tài liệu giao thức đánh giá trong `docs/research/` + script tạo sheet blind ngẫu nhiên (mở rộng `scripts/review-sideview.ts`).

### C. Bake-off — thí nghiệm có hộp thời gian (5–7 ngày) — trả lời RQ1, RQ2, RQ4

Cùng một brief ("knight 64px, idle/run/attack, palette ≤ 20 màu"), mỗi nhánh **tối đa 1–2 ngày**, đo cùng thước §B.

| Nhánh | Mô tả | Đo gì |
|---|---|---|
| C1. Trần pipeline hiện tại | Vẽ tay (hoặc chỉnh tay trong Studio) **1 frame idle mục tiêu** đạt chuẩn Warrior, rồi xem pipeline có tái tạo được nó không. Phần không tái tạo được = trần kiến trúc. | Bao nhiêu % pixel phải sửa tay |
| C2. Diffusion pixel-art + snap | Model/LoRA pixel art (hoặc công cụ thương mại) → snap lưới → lượng tử palette → `pixel-polish.ts`. | Chất lượng từng frame; độ nhất quán giữa frame |
| C3. Hybrid 3D → diffusion | Dùng Sculta render depth/normal/pose làm điều khiển (ControlNet) → diffusion vẽ → snap/palette → polish. 3D giữ nhất quán, diffusion lo "nét vẽ tay". | Nhất quán + chất lượng; khó cài đặt cỡ nào |
| C4. Mốc trên (upper bound) | Chạy cùng brief qua công cụ thương mại tốt nhất từ §A. Không phải để dùng, mà để biết khoảng cách. | Tỉ lệ thắng vs Warrior |
| C5. LLM làm "đạo diễn + người sửa" | Lấy đầu ra tốt nhất của C2/C3, cho agent sửa qua MCP (`get_pixels`/`draw_pixels`/`lint_craft`) theo nhận xét blind test. | Agent sửa có làm tốt lên không, mất bao lâu |

Với mỗi nhánh ghi: **tỉ lệ thắng blind test, thời gian/chi phí cho nhân vật mới, số pixel sửa tay, độ nhất quán (IoU silhouette, độ lệch palette giữa frame), giấy phép model/dữ liệu.**

Lưu ý: chạy model ảnh cục bộ cần GPU — kiểm tra máy trước; nếu không đủ, dùng dịch vụ cloud cho thí nghiệm (không đẩy tài sản có bản quyền lên dịch vụ ngoài).

### D. Chi phí mở rộng (1 ngày) — câu hỏi kinh doanh

Ước lượng (hoặc đo thật) thời gian tạo **nhân vật thứ 3** theo từng kiến trúc: rig/model, palette, stamp/pose hay prompt, sửa tay. Một kiến trúc thắng blind test nhưng tốn 3 ngày/nhân vật vẫn không đạt mục tiêu "AI tạo".

---

## 4. Lịch gợi ý

| Tuần | Việc |
|---|---|
| 1 | Bước 0 · §A quét bối cảnh · §B dựng benchmark + giao thức blind |
| 2 | §C bake-off C1–C4 (mỗi nhánh 1–2 ngày) · blind test cuối tuần |
| 3 | C5 · §D · tổng hợp, ra quyết định, viết lại roadmap trong HANDOFF |

Trong lúc nghiên cứu, **dừng tinh chỉnh tham số Quality-64** (trừ blind test `c200146`), để không tốn công vào hướng có thể bị bỏ.

---

## 5. Ma trận quyết định (chốt trọng số trước khi xem kết quả)

| Tiêu chí | Trọng số gợi ý |
|---|---|
| Tỉ lệ thắng/hòa blind test vs tham chiếu (64px, 3 clip) | 35% |
| Chi phí cho nhân vật mới (giờ công người + tiền) | 25% |
| Nhất quán giữa frame & giữa hướng (dùng được cho animation game) | 20% |
| Giấy phép & khả năng phát hành thương mại | 10% |
| Mức tận dụng được code hiện có (Sculta, polish, MCP, xuất Unity) | 10% |

Kết quả hợp lý có thể là: giữ Sculta làm "xương" (pose, nhất quán, xuất Unity), thay lớp "vẽ" bằng model ảnh, giữ `pixel-polish` + palette lock + MCP làm lớp dọn dẹp, và thêm paint-over trong Studio. Nhưng **để dữ liệu quyết định**, đừng chốt trước.

---

## 6. Bẫy cần tránh

- **Tối ưu theo một tham chiếu.** Warrior là một phong cách; đánh giá trên 3–5 tham chiếu.
- **Tin điểm tự chấm.** Lịch sử dự án cho thấy self-score 3.79 trong khi người chấm thua 5/6. Chỉ blind test (hoặc AI judge đã kiểm chứng đồng ý với người) mới là nghiệm thu.
- **Bản quyền.** Không train/fine-tune trên pack có giấy phép hạn chế; kiểm tra giấy phép model (một số checkpoint cấm thương mại) và điều khoản đầu ra của dịch vụ.
- **Demo đẹp ≠ dùng được.** Ảnh AI đơn lẻ đẹp nhưng animation 8 frame nhảy chi tiết là không dùng được; luôn đánh giá theo clip.
- **Kéo dài thí nghiệm.** Mỗi nhánh có hộp thời gian; hết giờ thì ghi kết quả dở dang và chuyển nhánh.

---

## 7. Claude/Codex giúp được gì

- `deep-research`: tổng hợp §A thành báo cáo có nguồn.
- Codex (`mcp__codex__submit_task`): đọc từng repo/bài báo, dựng nhanh prototype nhánh C2/C3, review script benchmark.
- Claude trong repo này: mở rộng `scripts/review-sideview.ts` thành công cụ blind test ngẫu nhiên, tính tương quan metric ↔ blind test, nối đầu ra model ảnh vào `pixel-polish.ts`/palette lock.
- Bạn: blind test, product brief, chốt trọng số, quyết định cuối.
