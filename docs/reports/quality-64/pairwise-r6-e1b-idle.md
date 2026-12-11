# Pairwise r6 — E1b: Claude idle with rig-matched motion

Ngày 2026-12-11. E1b: Claude giữ keyframe E1 và dựng lại frame 01–05 sao cho từng bộ phận dịch đúng số pixel như render rig (pixel đổi mỗi bước 72–170, rig 86–192; E1 là 63–102 và có hai frame trùng nhau). Bản vẽ nằm trong `.cache/p2/e1b/claude/`, không commit.

Vòng `r6-e1b-idle` (seed 53): rig, Claude E1, Claude E1b, Warrior; clip idle; *overall* + *motion*; 24 lượt. Chủ dự án chấm.

## Kết quả

| Cặp | Overall | Motion |
|---|---|---|
| Claude E1 vs rig | **E1 2–0** | **E1 2–0** |
| Claude E1b vs rig | **E1b 2–0** | **E1b 2–0** |
| E1 vs E1b | E1 2–0 | E1 2–0 |
| rig / E1 / E1b vs Warrior | Warrior 2–0 mỗi cặp | Warrior 2–0 mỗi cặp |

Thứ hạng: Warrior > Claude E1 > Claude E1b > rig.

## Đối chiếu với r5 (cùng hai file Claude E1 và rig)

| Lần chấm | Overall | Motion |
|---|---|---|
| r5 | 1–1 | rig 2–0 |
| r6 | E1 2–0 | E1 2–0 |
| Cộng dồn | E1 3–1 | 2–2 |

Ba trên bốn lượt đã đổi chiều giữa hai lần chấm. Hai nguyên nhân có thể: ngữ cảnh của vòng (ở r6 có thêm E1b, ở r5 có thêm Codex) và độ nhiễu thật của người chấm khi hai bên gần nhau. Khác với các vòng có chênh lệch lớn (Warrior luôn 100%, r3 53/54 nhất quán).

## Kết luận

- **Agent vẽ tay ít nhất ngang rig, có thể hơn**: cộng dồn r5 + r6, Claude E1 thắng rig 5/8 (62,5%), E1b thắng 4/4 — vượt ngưỡng G2 (≥ 60%) trên giấy, nhưng mẫu nhỏ và không ổn định giữa hai lần chấm.
- **Thêm chuyển động bám rig không giúp**: E1b thua E1 4/4. Nhịp idle nhẹ của E1 được ưa hơn chuyển động nhiều bộ phận.
- **Khoảng cách với Warrior vẫn nguyên**: mọi bản thua 100%.
- **Với các cặp sát nhau, 2 lượt mỗi ô là không đủ.** Cần chấm lại (phiên thứ hai) để đo độ ổn định trước khi coi G2 là đạt.

## Phiên 2 (cùng vòng, chấm lại)

| Cặp | Overall | Motion |
|---|---|---|
| Claude E1 vs rig | E1 2–0 | E1 2–0 |
| Claude E1b vs rig | E1b 2–0 | E1b 2–0 |
| E1 vs E1b | **E1b 2–0** (đổi chiều) | **E1b 2–0** (đổi chiều) |
| vs Warrior | Warrior thắng hết | Warrior thắng hết |

Tự đồng ý giữa hai phiên: **20/24 (83%)**; cả 4 lượt lệch đều ở cặp E1 vs E1b.

## Kết luận cuối E1

- **G2 đạt.** Tổng ba lần chấm (r5, r6 phiên 1, r6 phiên 2): Claude E1 thắng rig **9/12 (75%)**, Claude E1b thắng rig **8/8**. Idle do agent vẽ bằng lưới chữ tốt hơn idle render từ rig trong mắt chủ dự án.
- E1 và E1b ngang nhau (4–4 qua hai phiên): mức chuyển động nhẹ hay bám rig đều được.
- Theo kế hoạch: **keyframe do agent vẽ trở thành nguồn chính; rig lo pose tham chiếu, timing và hướng.** Bước tiếp là áp cách này cho run và attack.
- Codex chưa vẽ được ở mức này (r5 thua mọi bản); dùng Claude làm tác giả.
- Warrior vẫn thắng mọi bản 100%: khoảng cách chất lượng còn lớn.
