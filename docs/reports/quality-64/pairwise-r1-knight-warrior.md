# Pairwise r1 — Knight `c200146` vs Warrior-V1.3 (P0.2/P0.3)

Ngày 2026-12-11. Công cụ: `scripts/pairwise-review.ts` (vòng `r1-knight-warrior`, seed 7; dữ liệu vòng và frame tham chiếu nằm trong `.cache/pairwise/`, không commit).
36 lượt = 3 clip (idle, run, attack) × 6 tiêu chí × 2 thứ tự A/B. Chỉ số: tỉ lệ thắng-hoặc-hòa của Knight, khoảng tin cậy Wilson 95%.

## Kết quả

| Giám khảo | Cách xem | Knight thắng/hòa | KTC 95% | Nhất quán 2 thứ tự | Chọn bên trái |
|---|---|---|---|---|---|
| Chủ dự án | Trang chấm, animation 4x + 1x | **0/36 (0,0%)** | 0,0–9,6% | 18/18 | 50,0% |
| Codex (`gpt-6.2-sol`) | Sheet tĩnh 4 frame (1x, 4x, silhouette) | 33/36 (91,7%) | 78,2–97,1% | 17/18 | 52,8% |
| Claude (Opus 5.5, agent riêng) | Sheet tĩnh như Codex | 32/36 (88,9%) | 74,7–95,6% | 18/18 | 50,0% |

Mức đồng ý: Claude–Codex **91,7%**; Claude–chủ dự án **11,1%**; Codex–chủ dự án **8,3%**.

## Diễn giải

1. **Knight hiện tại còn rất xa tham chiếu trong mắt chủ dự án:** thua cả 36 lượt, ở mọi tiêu chí và mọi clip, chọn nhất quán ở cả hai thứ tự. Tiến bộ của Quality-64 (self-score `3.08 → 3.79`) chưa đổi được kết quả này.
2. **Hai giám khảo AI có cùng một khẩu vị, ngược với chủ dự án.** Không phải chọn ngẫu nhiên (nhất quán ≥ 94%, không thiên vị vị trí). Ghi chú của Codex khen highlight theo hướng sáng, chất liệu tách bạch, cụm pixel "polished" — tức thưởng cho vẻ "render" nhiều chi tiết, đúng thứ tham chiếu vẽ tay không làm.
3. **Hệ quả cho dự án:** các vòng Layer 3 trước đây do Claude/Codex chấm (`4.08`, `4.20`, `3.79`) đo khẩu vị của AI, không đo khẩu vị của chủ dự án. Không thể dùng giám khảo AI với prompt hiện tại làm vòng lặp nhanh (P0.3: đồng ý 8–11%, quá xa mức tự-nhất-quán 100% của chủ dự án).

## Lưu ý về độ tin cậy

- Chủ dự án biết thiết kế của cả hai nhân vật, nên lượt chấm không hoàn toàn mù (đã ghi nhận ở `blind-a84ad1d`). Cần thêm ít nhất một người chấm khác để tách "khẩu vị của chủ dự án" khỏi "nhận ra nhân vật".
- Giám khảo AI chỉ xem 4 frame tĩnh; chủ dự án xem animation. Tiêu chí *motion* vì thế không so sánh ngang được; nhưng AI cũng chọn Knight ở silhouette, color, shading và outline, nên khác biệt không chỉ do cách xem.
- Vòng này một chiều (một bên luôn thắng), nên không dùng để hiệu chỉnh giám khảo. Vòng `r2-knight-versions` (3 phiên bản Knight: `01e413f`, `a84ad1d`, `c200146`; 108 lượt) được tạo cho việc đó.

## Bước tiếp theo

- Chủ dự án chấm `r2-knight-versions`; Claude và Codex chấm cùng vòng; đo đồng ý trên các cặp khó.
- Thử prompt giám khảo v2 có "khẩu vị" rút từ gap analysis (khối tối làm điểm neo, silhouette gọn, highlight hiếm, ít chi tiết) và kiểm trên nửa dữ liệu giữ lại; chỉ dùng giám khảo AI nếu đồng ý ≥ mức tự-nhất-quán của chủ dự án trừ 5 điểm %.
- Tìm thêm một người chấm thứ hai.
