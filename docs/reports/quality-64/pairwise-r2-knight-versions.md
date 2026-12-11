# Pairwise r2 — ba phiên bản Knight (P0.3)

Ngày 2026-12-11. Vòng `r2-knight-versions` (seed 11), 108 lượt = 3 cặp phiên bản × 3 clip × 6 tiêu chí × 2 thứ tự.
Phiên bản: `01e413f` (baseline Quality-64), `a84ad1d` (blind test lần 1), `c200146` (value pass, hiện tại). Frame của hai bản cũ được render lại từ worktree tạm bằng `scripts/review-sideview.ts` hiện tại.

## Chủ dự án (xem animation)

| Cặp | Thắng | Hòa | Thua | Nhất quán 2 thứ tự |
|---|---|---|---|---|
| `c200146` vs `a84ad1d` | 6 | 30 | 0 | 12/18 |
| `c200146` vs `01e413f` | 4 | 32 | 0 | 14/18 |
| `a84ad1d` vs `01e413f` | 0 | 34 | 2 | 16/18 |

96/108 lượt là hòa. Thứ tự theo chủ dự án: `c200146` > `01e413f` ≥ `a84ad1d`, nhưng khác biệt rất nhỏ.

## Codex (`gpt-6.2-sol`, sheet tĩnh, cùng prompt như r1)

| Cặp | Thắng | Hòa | Thua | Nhất quán 2 thứ tự |
|---|---|---|---|---|
| `c200146` vs `a84ad1d` | 2 | 12 | 22 | 18/18 |
| `c200146` vs `01e413f` | 18 | 4 | 14 | 18/18 |
| `a84ad1d` vs `01e413f` | 22 | 4 | 10 | 18/18 |

Số lần chọn là bên thắng: `a84ad1d` 44, `01e413f` 24, `c200146` 20, hòa 20. Đồng ý với chủ dự án: **17/108 (15,7%)**; trên 12 lượt chủ dự án *không* chọn hòa: **0/12**.

## Kết luận

1. **Tinh chỉnh tham số của Quality-64 gần như không nhìn thấy được.** Tám commit từ `01e413f` đến `c200146` chỉ tạo ra 10 lượt thắng trên 72 lượt có `c200146`. Phần thắng nhỏ đó đến từ value pass (khối tối), khớp với gap analysis. `a84ad1d` (sel-out, sáng hơn) hơi kém baseline.
2. **Codex nhất quán tuyệt đối (54/54 cặp) nhưng ngược khẩu vị chủ dự án.** Nó thích bản sáng và nhiều highlight nhất (`a84ad1d`) và xếp bản tối hơn, gần tham chiếu hơn (`c200146`) xuống cuối. Cùng hướng với r1, nơi Claude và Codex đều thích Knight hơn Warrior.
3. **Giám khảo AI với prompt hiện tại không dùng được**, kể cả làm vòng lặp nhanh. Một agent sửa sprite theo nhận xét của chúng sẽ kéo sprite *ra xa* khẩu vị của chủ dự án (đúng rủi ro "leo nhầm đồi" trong kế hoạch, E3).
4. **Hệ quả cho cách làm:** vì chủ dự án không thấy khác biệt của các thay đổi nhỏ, vòng lặp tiếp theo phải tạo ra thay đổi *lớn, nhìn thấy được* (vẽ lại keyframe, đổi timing), không phải tinh chỉnh tham số.

## Giới hạn

- Một người chấm; chưa có người thứ hai.
- AI xem 4 frame tĩnh, chủ dự án xem animation.
- Mức tự-nhất-quán của chủ dự án trên r2 (12–16/18 theo cặp) thấp hơn r1 vì phần lớn là hòa: khi hai bên gần như giống nhau, chọn hòa ở một thứ tự và chọn một bên ở thứ tự kia là bình thường.
