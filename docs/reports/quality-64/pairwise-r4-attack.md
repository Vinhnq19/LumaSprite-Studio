# Pairwise r4 — tách biến attack của P1

Ngày 2026-12-11. Vòng `r4-attack` (seed 31), chỉ clip attack, tiêu chí *overall* và *motion*, 3 cặp × 2 tiêu chí × 2 thứ tự = 12 lượt. Chủ dự án chấm, xem animation. Biến thể render từ code `6c7fc5c` (frame trong `.cache/quality-64/p1b/`).

| Biến thể | Timing | Smear |
|---|---|---|
| `base` (= `c200146`) | 12 frame, 65–105 ms | Mảng cung đặc |
| `holds` | 11 frame P1: lấy đà giữ 240 ms, chém 55–60 ms, theo đà giữ 160–230 ms | Mảng cung đặc |
| `thin` | Như `base` | Cung mảnh, đứt đoạn của P1 |

## Kết quả

| Cặp | Overall | Motion |
|---|---|---|
| `thin` vs `base` | `thin` 2/2 | `thin` 2/2 |
| `thin` vs `holds` | `thin` 2/2 | `thin` 2/2 |
| `base` vs `holds` | `base` 2/2 | `base` 2/2 |

Thứ hạng: **`thin` > `base` > `holds`**, nhất quán ở cả hai thứ tự.

## Kết luận

- Smear cung mảnh đứt đoạn được ưa thích → đưa vào code chính, giữ timing `c200146`.
- Khung giữ kiểu P1 là nguyên nhân attack P1 thua ở r3 (11/12). Không dùng lại các khung giữ dài; nếu thử lại timing thì với mức nhẹ hơn và chấm riêng.
- Idle P1 thua 12/12 nhưng chưa tách biến (dáng đứng hẹp, kiếm sát chân, nhịp thở chậm); để sau.
