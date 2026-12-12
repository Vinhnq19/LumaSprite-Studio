# Pairwise r9: the game-pixel-painter skill as the only variable (Knight run)

Ngày 2026-12-12. Brief: [agent-paint-brief-r9.md](../../plans/agent-paint-brief-r9.md). Bốn agent Claude mới, cùng cách vẽ M3 (thắng r8), cùng lớp lót. A1, A2 không có skill; B1, B2 đọc và làm theo `.claude/skills/game-pixel-painter/SKILL.md` (cố định ở `55ddd19`). Frame: [p4-r9-skill/](p4-r9-skill/). Chủ dự án chấm một phiên.

| Nguồn | Skill | Token | Phút | Lượt gọi tool |
|---|---|---:|---:|---:|
| A1 | không | 185 849 | 17,2 | 48 |
| A2 | không | 184 425 | 17,7 | 58 |
| B1 | có | 205 373 | 19,2 | 79 |
| B2 | có | 210 076 | 20,7 | 80 |

Nhóm B tốn hơn nhóm A khoảng 12 % token và khoảng 2,5 phút mỗi bản.

## Kết quả (seed 99, 60 lượt tính điểm + 4 warm-up)

| Nguồn | BT | Cả hai · W-T-L | Điểm | Overall | Motion |
|---|---:|---:|---|---:|---:|
| warrior | 0,617 | 20-0-0 | 1,00 [0,84; 1,00] | 10-0-0 | 10-0-0 |
| m3 (r8) | 0,222 | 16-0-4 | 0,80 [0,58; 0,92] | 8-0-2 | 8-0-2 |
| b1 | 0,096 | 12-0-8 | 0,60 [0,39; 0,78] | 6-0-4 | 6-0-4 |
| b2 | 0,036 | 6-2-12 | 0,35 [0,18; 0,57] | 2-2-6 | 4-0-6 |
| a1 | 0,014 | 1-3-16 | 0,13 [0,04; 0,33] | 1-1-8 | 0-2-8 |
| a2 | 0,014 | 0-5-15 | 0,13 [0,04; 0,33] | 0-3-7 | 0-2-8 |

### Theo cặp (overall · motion)

| Cặp | Overall | Motion |
|---|---:|---:|
| b1 vs a1 | 2-0-0 | 2-0-0 |
| b1 vs a2 | 2-0-0 | 2-0-0 |
| b2 vs a1 | 2-0-0 | 2-0-0 |
| b2 vs a2 | 0-2-0 | 2-0-0 |
| b1 vs b2 | 2-0-0 | 2-0-0 |
| a1 vs a2 | 1-1-0 | 0-2-0 |
| m3 vs mỗi nguồn a1, a2, b1, b2 | 2-0-0 | 2-0-0 |
| warrior vs mỗi nguồn | 2-0-0 | 2-0-0 |

Nhóm B vs nhóm A, gộp hai tiêu chí: 14-2-0.

### Luật đạt

| Điều kiện | Số | Đạt |
|---|---|---|
| b1 thắng nhiều hơn thua ở motion trước a1 + a2 | 4-0-0 | có |
| b2 thắng nhiều hơn thua ở motion trước a1 + a2 | 4-0-0 | có |
| Thắng-hoặc-hòa với Warrior của nhóm B không thấp hơn nhóm A | B 0/8, A 0/8 | có (bằng nhau ở 0) |

**Skill đạt.**

### Ghi chú điểm yếu (màn mới có giải thích tiếng Việt)

| Nguồn | Lý do | ms |
|---|---|---:|
| warrior | — | 3 192 |
| m3 | proportions | 10 440 |
| b1 | proportions | 9 292 |
| b2 | proportions, noisy-detail, weapon-smear | 40 842 |
| a1 | proportions, noisy-detail | 40 696 |
| a2 | proportions, weapon-smear | 24 299 |

Không chọn frame tệ nhất ở nguồn nào.

### Độ tự nhất quán

- Cặp chấm cả hai thứ tự: cùng kết quả 29/30; cặp không có Warrior 19/20.
- Thời gian trung vị 1 904 ms, nhỏ nhất 739 ms; 0 lượt < 300 ms; không có chuỗi cùng bên ≥ 6.

### Số đo `clip-metrics` (hygiene, không phải mục tiêu)

| Nguồn | dark | light | travel | IoU | flicker |
|---|---:|---:|---:|---:|---:|
| A1 | 0,45 | 0,13 | 0,66 | 0,69 | 0,06 |
| A2 | 0,45 | 0,11 | 0,68 | 0,73 | 0,48 |
| B1 | 0,42 | 0,12 | 0,70 | 0,69 | 0,38 |
| B2 | 0,42 | 0,13 | 0,43 | 0,73 | 0,41 |

## Ghi nhận

- m3 của r8 (cùng cách vẽ, không skill) thắng cả bốn bản r9 4-0. A1, A2 (cùng cách vẽ, không skill) chỉ được 0,13 điểm. Độ lệch giữa các lần vẽ cùng một cách là lớn.
- Brief r9 thêm luật "agent tự viết pixel, script không sinh hình". `notes.md` của m3 r8 ghi lưới được sinh từ một script part/pose trong scratchpad. Đây là khác biệt giữa m3 và r9; không phải khác biệt giữa A và B.
- A2 và B1 dùng script ghép part do chính chúng vẽ (luật r9 cho phép). B2 có pha bay ở frame 03 và 07.
- Một phiên, mỗi nhóm 2 bản.
