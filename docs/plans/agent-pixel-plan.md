# Kế hoạch: AI agent tự vẽ pixel (Kiến trúc 3)

> Ngày 2026-12-11. Thay §3.C của [quality-research-guide.md](./quality-research-guide.md) sau quyết định của chủ dự án:
> **không dùng model sinh ảnh** (local hay dịch vụ); **chỉ AI agent — Claude, Antigravity, Codex — tạo pixel**.
> Cơ sở: [báo cáo Track A](<../research/reports/Toàn cảnh AI tạo pixel art.md>) mục 4–6, [HANDOFF](../HANDOFF.md) §3.

---

## 1. Câu hỏi trung tâm và giả thuyết

**Câu hỏi:** agent LLM có tạo được sprite 64px side-view đạt blind test, với chi phí cho mỗi nhân vật mới chấp nhận được, khi được hỗ trợ bởi rig Sculta, lớp hậu kỳ tất định và công cụ MCP phù hợp không?

Giả thuyết cần kiểm chứng (mỗi cái có thí nghiệm ở §4):

- **H1 — Chuyển động là lỗi timing/pose, không phải lỗi "nét vẽ".** Sửa tất định (giữ khung, nhún 1px, smear cung mảnh, lọc nhấp nháy) sẽ lấy lại phần lớn trận thua về chuyển động. Hiện mọi keyframe có `durationMs` 65–105ms gần đều nhau, không có khung giữ (`src/workbench/sideview-poses.ts`).
- **H2 — Agent vẽ tốt hơn luật.** Khi agent vẽ trực tiếp keyframe 64px (dùng render rig làm lớp lót), kết quả thắng output hiện tại của pipeline trong so sánh theo cặp.
- **H3 — Agent cần "mắt" bằng chữ và số.** Model thị giác đánh giá kém ở cấp pixel (báo cáo §4), nên agent làm tốt hơn khi nhận lưới ASCII, bản đồ value, silhouette và metric so với tham chiếu, thay vì chỉ nhìn ảnh.
- **H4 — Chi phí giảm theo thư viện.** Stamp viết theo module (mũ, thân, áo choàng, vũ khí, có vai trò màu) tái sử dụng được, nên nhân vật thứ 3 rẻ hơn hẳn nhân vật thứ 1.

---

## 2. Vai trò của từng agent

| Agent | Cách gọi | Vai trò chính |
|---|---|---|
| **Claude** (Claude Code, repo này) | Trực tiếp | Điều phối, viết code/tool, tác giả A |
| **Codex** (`gpt-6.2-sol`, đã cài và đăng nhập; gọi qua MCP `codex`) | Claude giao việc qua `submit_task` | Tác giả B, reviewer code, giám khảo theo cặp |
| **Antigravity** (Gemini) | Chủ dự án chạy tay theo file prompt có sẵn | Giám khảo C (khác họ model), tác giả C khi cần |

Luật cứng:

- **Không agent nào chấm tác phẩm của chính nó.** Điểm tự chấm 3,79/5 trong khi blind test thua 5/6 là bằng chứng.
- Giám khảo agent chỉ được dùng sau khi qua hiệu chỉnh ở P0.3.
- Nghiệm thu cuối cùng vẫn là chủ dự án chấm theo cặp.

---

## 3. Đổi thước nghiệm thu (cần chủ dự án duyệt)

Thay "Layer 3 tự chấm ≥ 4,3" trong HANDOFF §3 bằng:

1. **Gate (điều kiện cần):** Layer 1 + gate v3/v4 như hiện tại, thêm % nhấp nháy và lật biên một frame (P1).
2. **So sánh theo cặp (2AFC), chấm cả hai thứ tự A/B,** khoảng 100 phán quyết mỗi vòng, báo tỉ lệ thắng kèm khoảng tin cậy Wilson 95%.
3. **Mốc nghiệm thu đề xuất:** so với tham chiếu vẽ tay cùng phong cách (Warrior + 2–4 pack khác), sprite của dự án đạt **tỉ lệ thắng-hoặc-hòa ≥ 45%** với cận dưới khoảng tin cậy ≥ 35%. Nghĩa là "người chấm không phân biệt được rõ ràng", đúng tinh thần blind test hiện tại nhưng có số đo.

---

## 4. Các giai đoạn

### P0 — Nền đo lường (tuần 1, bắt buộc trước khi kết luận gì)

| Bước | Việc | Ai | Xong khi |
|---|---|---|---|
| P0.1 | Blind test `c200146` (sheet sẵn trong `.cache/quality-64/p4-value/`) | Chủ dự án | Có JSON như `blind-a84ad1d` |
| P0.2 | Công cụ chấm theo cặp: tạo cặp ngẫu nhiên (cả hai thứ tự), trang HTML cục bộ để bấm A/B/hòa nhanh, lưu JSON, tính tỉ lệ thắng + CI. Mở rộng `scripts/review-sideview.ts` | Claude, Codex review | Một vòng 100 cặp chấm trong ~15 phút |
| P0.3 | Hiệu chỉnh giám khảo agent: cùng bộ cặp cho Claude, Codex, Antigravity; đo mức đồng ý với chủ dự án. Chủ dự án chấm lại 20 cặp sau vài ngày để có mức tự-đồng-ý làm chuẩn người–người | Claude điều phối, chủ dự án chấm lại | Mỗi giám khảo có số đồng ý; giám khảo nào ≥ mức tự-đồng-ý của chủ dự án trừ 5 điểm % thì được dùng cho vòng lặp nhanh |
| P0.4 | Thêm 2–4 pack tham chiếu side-view 48–64px (giấy phép hợp lệ), chỉ lưu số đo vào `test/fixtures/` | Chủ dự án cung cấp, Claude đo | Ngưỡng gate v4 được đo lại trên nhiều tham chiếu |

### P1 — Lớp chuyển động và thời gian tất định (tuần 1–2, song song P0)

Kiểm H1. Không phụ thuộc agent vẽ giỏi hay không, nên làm trước.

- **Timing:** giữ khung anticipation và impact (×2–3 thời lượng), rút ngắn khung chuyển tiếp; idle nhịp thở chậm hơn.
- **Run:** thân nhún đúng 1px, đầu giữ độ cao; mục tiêu centroid ≤ 2,0 px/frame, IoU ≥ 0,58 (HANDOFF §5 mục 0d).
- **Smear:** thêm kiểu cung mảnh đứt đoạn, có chuyển màu bên trong, 1–2 frame (HANDOFF §5 mục 0b).
- **Idle gọn:** fill ≥ 0,6, raggedness ≤ 5,5, giữ attack peak width ratio ≥ 1,65 (mục 0c).
- **Lớp temporal:** đo và lọc lật biên chỉ tồn tại một frame; "part lock" cho chi tiết dưới 2px (lưỡi kiếm, chùm lông mũ); thêm % nhấp nháy vào gate.

**Cổng G1:** chủ dự án chấm theo cặp, tiêu chí chuyển động, bản P1 so với `c200146` thắng ≥ 60%. Nếu không đạt, H1 sai một phần, ghi lại và vẫn chuyển sang P2.

### P2 — Thí nghiệm agent vẽ (tuần 2–3, cốt lõi)

**P2.0 Công cụ "mắt cho agent"** (kiểm H3), thêm vào MCP workbench (`src/workbench/session.ts`):

- `stamp_preview`: ghép một stamp/frame ứng viên vào nhân vật, trả về lưới ASCII theo ký tự palette, bản đồ value (L lượng tử 0–9), silhouette, diff với frame trước, và metric so với tham chiếu (dark share, fill, raggedness, cluster nhỏ).
- File brief chuẩn cho agent: luật tay nghề ở báo cáo §5 (silhouette trước, selout, ramp dịch hue, không pillow shading, khối tối làm điểm neo, smear theo cung), viết thành checklist kiểm được.

**Ba thí nghiệm, mỗi cái có hộp thời gian:**

| # | Thí nghiệm | Câu hỏi | Đo |
|---|---|---|---|
| E1 | **Rotoscope trên rig:** agent vẽ trọn 64px các keyframe chính (idle 1, run tiếp đất + chuyển tiếp, attack windup + impact) với render rig làm lớp lót | Agent vẽ trọn frame có thắng pipeline hiện tại không? (H2, cũng là "trần" C1) | Tỉ lệ thắng theo cặp vs `c200146`/P1; thời gian, token mỗi frame |
| E2 | **Stamp cho nhân vật mới:** từ brief chữ, agent viết bộ stamp cho một nhân vật *không mặc giáp* (ví dụ cung thủ trùm áo choàng) trong ngân sách cố định | Agent có thay được người viết stamp không? Tốn bao nhiêu? | Tỉ lệ thắng vs Knight; giờ agent + số lần chủ dự án phải can thiệp |
| E3 | **Vòng sửa có giám khảo:** agent sửa frame theo nhận xét của giám khảo đã hiệu chỉnh, tối đa 3 vòng | Sửa theo giám khảo có thật sự tốt lên với mắt người không, hay leo nhầm đồi? | Chủ dự án chấm theo cặp bản trước/sau |

**So sánh tác giả:** chạy E2 với cùng brief cho Claude và Codex (Antigravity nếu chủ dự án có thời gian), chấm chéo — không ai chấm bài mình.

**Cổng G2 — chọn cách vẽ:**

- E1 thắng ≥ 60% → keyframe do agent vẽ trở thành nguồn chính; rig lo in-between, timing và hướng.
- E1 không thắng nhưng E2 đạt → giữ kiến trúc stamp, đầu tư thư viện module (P3).
- Cả hai không đạt sau hộp thời gian → ghi trần thực tế, quay lại chủ dự án quyết định (có thể mở lại hướng dịch vụ sinh ảnh, hoặc chấp nhận mức chất lượng hiện tại + paint-over tay).

### P3 — Mở rộng (tuần 4–5, sau G2)

- **Thư viện stamp module** có vai trò màu (mũ, thân, áo choàng, vũ khí, tóc) và một **định dạng brief nhân vật** (JSON) để agent ráp nhân vật mới từ module + phần vẽ mới.
- **Halberdier làm lại** theo cách đã chọn: elbow, cầm hai tay, value pass giữ diorama contrast ≥ 0,22 (HANDOFF §5 mục 0e).
- **Nhân vật thứ 3** để đo chi phí thật. Mục tiêu đề xuất: ≤ 1 ngày agent và ≤ 1 giờ công chủ dự án cho 8 clip.

### P4 — Đưa vào sản phẩm (sau P3)

- Quy trình agent trong Studio: skill/prompt kit cho Claude, Codex, Antigravity dùng chung MCP workbench.
- Lớp paint-over trong Studio để chủ dự án chỉnh tay (HANDOFF §5 mục 3).
- Chạy lại `run-platformer.ps1` và `run-courtyard.ps1`; rồi mới tới Pixel Perfect Camera và các độ phân giải khác.

---

### Kết quả P0.2–P0.3 (2026-12-11)

- P0.2 xong: `scripts/pairwise-review.ts` (commit `0446c42`).
- [r1](../reports/quality-64/pairwise-r1-knight-warrior.md): Knight thua Warrior 36/36 trong mắt chủ dự án; Claude và Codex chọn Knight ~90%, đồng ý với nhau 92%, với chủ dự án 8–11%.
- [r2](../reports/quality-64/pairwise-r2-knight-versions.md): 96/108 lượt hòa — tinh chỉnh tham số gần như vô hình; Codex đồng ý 0/12 trên các lượt chủ dự án có chọn, xếp hạng ngược.
- Hệ quả: giám khảo AI với prompt hiện tại bị loại khỏi vòng lặp; mỗi vòng thử phải tạo thay đổi lớn, nhìn thấy được. [Prompt giám khảo v2](../reports/quality-64/judge-prompt-v2.md) (khẩu vị viết rõ) nâng đồng ý của Codex lên 72% (r1) và 54% (r2), xếp hạng đúng chiều chủ dự án, nhưng chưa đạt chuẩn (95% / 73%): chỉ dùng làm kiểm tra chiều rẻ trước khi chủ dự án chấm; nghiệm thu vẫn là chủ dự án.

### Kết quả P1 (2026-12-11)

- P1 commit `294bcf9`; [r3](../reports/quality-64/pairwise-r3-p1.md): so với `c200146`, run P1 thắng 12/12, idle thua 12/12, attack thua 11/12; cả hai vẫn thua Warrior 36/36.
- Codex v2 ngoài mẫu chỉ đồng ý 38%: giám khảo agent bị loại hẳn; chủ dự án là giám khảo duy nhất, các vòng sau chỉ hỏi tiêu chí *tổng thể* theo clip.
- Khớp số đo của tham chiếu (compactness, smear mảnh) không làm đẹp hơn: gate v5 chỉ giữ phần run.
- [r4](../reports/quality-64/pairwise-r4-attack.md) tách biến attack: smear cung mảnh > gốc > khung giữ dài. Code hiện tại: run P1 + idle `c200146` + attack `c200146` với smear mảnh. Idle P1 chưa tách biến.

### Kết quả P2 — E1 (2026-12-11)

- Công cụ [`scripts/pixel-grid.ts`](../../scripts/pixel-grid.ts) và [brief vẽ](./agent-paint-brief.md) (commit `0464f7b`).
- [r5](../reports/quality-64/pairwise-r5-e1-idle.md): idle vẽ lại bằng lưới chữ — Claude ngang rig về tổng thể (1–1) nhưng thua chuyển động (gần như đứng yên); Codex thua mọi bản. G2 chưa đạt. Bước tiếp: E1b — Claude vẽ lại, bám biên độ chuyển động của rig.
- [r6](../reports/quality-64/pairwise-r6-e1b-idle.md): Claude E1 và E1b đều thắng rig 4/4; E1b (chuyển động bám rig) thua E1. Cộng dồn với r5, Claude E1 thắng rig 5/8, nhưng 3/4 lượt đổi chiều giữa r5 và r6 → cần chấm lại phiên 2 trước khi coi G2 là đạt.
- **G2 đạt sau phiên 2** (tự đồng ý 20/24): Claude thắng rig 9/12 (E1) và 8/8 (E1b). Hướng chính: Claude vẽ keyframe bằng lưới chữ, rig cấp pose tham chiếu, timing và hướng. Bước tiếp: E1 cho run và attack.
- [r7](../reports/quality-64/pairwise-r7-e2-run-attack.md): Claude vẽ lại run và attack — attack thắng rig 2–0 và lần đầu hòa Warrior 1–1 (overall); run ngang rig. Bản vẽ lưu ở [p2-agent-paint](../reports/quality-64/p2-agent-paint/). Bước tiếp xem HANDOFF §6.
- E3 (sửa theo giám khảo agent) bị bỏ vì giám khảo agent đã bị loại sau r3.

## 5. Lịch và việc của chủ dự án

| Tuần | Agent làm | Chủ dự án làm |
|---|---|---|
| 1 | P0.2 công cụ chấm theo cặp; P1 timing/run/smear | P0.1 blind test; tìm 2–4 pack tham chiếu; duyệt §3 |
| 2 | P0.3 hiệu chỉnh giám khảo; P1 lớp temporal; P2.0 `stamp_preview` | Chấm ~100 cặp (≈15 phút); chấm lại 20 cặp; cổng G1 |
| 3 | E1, E2, E3 | Chấm theo cặp từng thí nghiệm; chạy Antigravity theo file prompt nếu có thời gian; cổng G2 |
| 4–5 | P3 | Duyệt nhân vật mới; chấm nghiệm thu |

## 6. Bẫy cần tránh

- **Tối ưu theo giám khảo agent** thay vì mắt người (E3 tồn tại để phát hiện điều này).
- **Kéo dài thí nghiệm:** hết hộp thời gian thì ghi kết quả dở dang và đi tiếp.
- **Lại tinh chỉnh tham số** khi chưa có công cụ chấm theo cặp: mọi thay đổi trước P0.2 đều không đo được.
- **Bản quyền:** không đưa pixel của pack tham chiếu vào prompt gửi agent bên ngoài máy nếu giấy phép không cho; chỉ gửi số đo, hoặc sheet đã được phép.

## 7. Bước tiếp theo ngay

1. Chủ dự án: làm blind test `c200146` và duyệt thước nghiệm thu mới (§3).
2. Claude: dựng công cụ chấm theo cặp (P0.2), Codex review.
3. Claude: bắt đầu P1 với timing giữ khung và run ổn định (thay đổi nhỏ, đo được ngay).
