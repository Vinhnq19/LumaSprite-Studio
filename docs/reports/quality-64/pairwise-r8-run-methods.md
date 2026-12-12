# Pairwise r8: five painting methods on the Knight run, plus the r7 attack replay

Ngày 2026-12-12. Chủ dự án chấm, **phiên 1 (`2026-12-12`)**; chưa có phiên 2. Brief: [agent-paint-brief-v2.md](../../plans/agent-paint-brief-v2.md). Frame của các cách vẽ: [p3-run-methods/](p3-run-methods/) (không có pixel Warrior).

| Nguồn | Cách | Token | Phút |
|---|---|---:|---:|
| warrior | tham chiếu có giấy phép | — | — |
| b0 | `e2-run` (r7, vẽ trên lớp lót rig) | — | — |
| b1 | b0 đổi value (dark 0,58 → 0,44), cùng hình | 0 | — |
| m1 | frame by frame, không lớp lót | 164 727 | 14,9 |
| m2 | khung xương, **pixel do script `paint.mjs` của agent sinh ra quanh que, không tô tay** | 163 418 | 13,7 |
| m3 | sketch theo lượt (silhouette → 3 tông → outline) | 174 509 | 14,8 |
| m4 | cắt ghép part + sửa tay | 207 788 | 21,5 |
| m5 | m3 + xem sheet run Warrior | 175 592 | 15,7 |

## r8-run-methods (seed 88, 112 lượt tính điểm + 4 warm-up)

Điểm = (thắng + hòa/2) / n; không thua = (thắng + hòa) / n; ngoặc là Wilson 95 %. Bradley–Terry từ `score --rank`.

| Nguồn | BT | Cả hai · W-T-L | Điểm | Không thua | Overall W-T-L | Motion W-T-L |
|---|---:|---:|---|---|---:|---:|
| warrior | 0,552 | 28-0-0 | 1,00 [0,88; 1,00] | 1,00 [0,88; 1,00] | 14-0-0 | 14-0-0 |
| m3 | 0,152 | 19-3-6 | 0,73 [0,55; 0,86] | 0,79 [0,60; 0,90] | 8-3-3 | 11-0-3 |
| m2 | 0,075 | 14-2-12 | 0,54 [0,36; 0,70] | 0,57 [0,39; 0,73] | 7-1-6 | 7-1-6 |
| m1 | 0,071 | 13-3-12 | 0,52 [0,34; 0,69] | 0,57 [0,39; 0,73] | 8-0-6 | 5-3-6 |
| m5 | 0,056 | 11-3-14 | 0,45 [0,28; 0,63] | 0,50 [0,33; 0,67] | 6-1-7 | 5-2-7 |
| m4 | 0,050 | 10-3-15 | 0,41 [0,25; 0,59] | 0,46 [0,30; 0,64] | 5-1-8 | 5-2-7 |
| b1 | 0,026 | 6-1-21 | 0,23 [0,11; 0,41] | 0,25 [0,13; 0,43] | 3-0-11 | 3-1-10 |
| b0 | 0,017 | 3-1-24 | 0,13 [0,05; 0,29] | 0,14 [0,06; 0,31] | 2-0-12 | 1-1-12 |

### Theo cặp: overall (hàng thắng-hòa-thua trước cột)

| | warrior | b0 | b1 | m1 | m2 | m3 | m4 | m5 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| warrior | | 2-0-0 | 2-0-0 | 2-0-0 | 2-0-0 | 2-0-0 | 2-0-0 | 2-0-0 |
| b0 | 0-0-2 | | 1-0-1 | 0-0-2 | 1-0-1 | 0-0-2 | 0-0-2 | 0-0-2 |
| b1 | 0-0-2 | 1-0-1 | | 0-0-2 | 1-0-1 | 0-0-2 | 1-0-1 | 0-0-2 |
| m1 | 0-0-2 | 2-0-0 | 2-0-0 | | 0-0-2 | 0-0-2 | 2-0-0 | 2-0-0 |
| m2 | 0-0-2 | 1-0-1 | 1-0-1 | 2-0-0 | | 0-1-1 | 2-0-0 | 1-0-1 |
| m3 | 0-0-2 | 2-0-0 | 2-0-0 | 2-0-0 | 1-1-0 | | 1-1-0 | 0-1-1 |
| m4 | 0-0-2 | 2-0-0 | 1-0-1 | 0-0-2 | 0-0-2 | 0-1-1 | | 2-0-0 |
| m5 | 0-0-2 | 2-0-0 | 2-0-0 | 0-0-2 | 1-0-1 | 1-1-0 | 0-0-2 | |

### Theo cặp: motion

| | warrior | b0 | b1 | m1 | m2 | m3 | m4 | m5 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| warrior | | 2-0-0 | 2-0-0 | 2-0-0 | 2-0-0 | 2-0-0 | 2-0-0 | 2-0-0 |
| b0 | 0-0-2 | | 0-1-1 | 0-0-2 | 0-0-2 | 0-0-2 | 1-0-1 | 0-0-2 |
| b1 | 0-0-2 | 1-1-0 | | 0-0-2 | 1-0-1 | 0-0-2 | 0-0-2 | 1-0-1 |
| m1 | 0-0-2 | 2-0-0 | 2-0-0 | | 0-1-1 | 0-0-2 | 1-1-0 | 0-1-1 |
| m2 | 0-0-2 | 2-0-0 | 1-0-1 | 1-1-0 | | 1-0-1 | 1-0-1 | 1-0-1 |
| m3 | 0-0-2 | 2-0-0 | 2-0-0 | 2-0-0 | 1-0-1 | | 2-0-0 | 2-0-0 |
| m4 | 0-0-2 | 1-0-1 | 2-0-0 | 0-1-1 | 1-0-1 | 0-0-2 | | 1-1-0 |
| m5 | 0-0-2 | 2-0-0 | 1-0-1 | 1-1-0 | 1-0-1 | 0-0-2 | 0-1-1 | |

### Cặp quyết định (gộp hai tiêu chí, 4 phán quyết)

| Cặp | W-T-L | Chênh |
|---|---:|---:|
| m3 vs m2 (hạng 1 và 2 của dự án) | 2-1-1 | 1 |
| m3 vs m5 (không xem / có xem Warrior) | 2-1-1 | 1 |
| b1 vs b0 (chỉ đổi value) | 2-1-1 | 1 |

### Ghi chú điểm yếu (phiên 1, 1 lần mỗi nguồn)

| Nguồn | Lý do đã tick | Frame tệ nhất | ms |
|---|---|---|---:|
| warrior | — | — | 3 158 |
| b0 | silhouette, noisy-detail, weapon-smear | — | 12 020 |
| b1 | stiff, flicker, noisy-detail | 7 | 35 302 |
| m1 | flicker, noisy-detail, weapon-smear | — | 3 664 |
| m2 | dark-muddy, noisy-detail, weapon-smear | — | 3 509 |
| m3 | dark-muddy, noisy-detail, weapon-smear | — | 6 607 |
| m4 | dark-muddy, noisy-detail, weapon-smear | — | 2 714 |
| m5 | flicker, noisy-detail, weapon-smear | — | 3 386 |

Số đo `clip-metrics` của họa sĩ (không phải mục tiêu): dark 0,44–0,46; flicker m1 0,68, m2 0,36, m3 0,42, m4 0,33, m5 0,03; centroid travel 0,45–0,90 (Warrior 2,04).

## r8b-replay: attack của r7 (seed 81, 12 lượt + 4 warm-up)

| Nguồn | W-T-L | Điểm |
|---|---:|---|
| warrior | 8-0-0 | 1,00 [0,68; 1,00] |
| claude (`e2-attack`) | 4-0-4 | 0,50 [0,22; 0,78] |
| rig | 0-0-8 | 0,00 [0,00; 0,32] |

| Cặp · tiêu chí | r7 | r8b |
|---|---|---|
| claude vs warrior · overall | claude / warrior | warrior / warrior |
| claude vs warrior · motion | warrior / warrior | warrior / warrior |
| claude vs rig · overall | claude / claude | claude / claude |
| claude vs rig · motion | hòa / hòa | claude / claude |
| rig vs warrior · cả hai | warrior × 4 | warrior × 4 |

Trùng phán quyết r7 → r8b: 9/12. Ảnh lót rig của r8b giống byte với `base` của r7 (frame 00 đã so).

## Độ tự nhất quán của chủ dự án

| Đo | r8-run-methods | r8b-replay |
|---|---|---|
| Cặp chấm cả hai thứ tự | 56 | 6 |
| Cùng kết quả | 37 (66 %) | 6 (100 %) |
| Một lần hòa, một lần thắng | 8 (14 %) | 0 |
| Đổi người thắng | 11 (20 %) | 0 |
| Cặp có Warrior: cùng kết quả | 14/14 | 4/4 |
| Cặp không có Warrior: cùng kết quả | 23/42 (55 %) | 2/2 |
| Warm-up khớp cả hai lượt tính điểm | 4/4 | 4/4 |
| Thời gian trung vị · nhỏ nhất | 2 754 ms · 708 ms | 1 336 ms · 685 ms |
| Cảnh báo của `score` | 0 lượt < 300 ms; chuỗi bên trái dài 6 (từ t064) và 9 (từ t074) | không |

Cặp đổi người thắng: b0~b1 overall, m2~m5 motion và overall, m2~m3 motion, b0~m2 overall, b1~m2 overall và motion, b0~m4 motion, b1~m4 overall, b1~m5 motion, m2~m4 motion.

## Kết luận (phiên 1)

- Nguồn dự án đứng đầu: **m3**, BT 0,152, 19-3-6; motion 11-0-3, chỉ thua Warrior (2) và m2 (1).
- Hạng 2: m2, BT 0,075, 14-2-12. m3 vs m2 = 2-1-1, chênh 1 phán quyết; Wilson của m3 [0,55; 0,86] chồng Wilson của m2 [0,36; 0,70]. **Theo luật dừng: chưa chốt cách thắng, cần phiên s2.**
- m5 (có xem Warrior) vs m3: m5 BT 0,056 < m3 0,152; đối đầu m3 2-1-1. Phiên 1 không cho thấy xem Warrior giúp ích.
- Mọi cách vẽ mới (m1–m5) đều trên b0: 10–19 lượt thắng, b0 có 3.
- Đổi value riêng (b1 vs b0): 2-1-1, b1 tổng 6-1-21.
- Warrior: 28-0-0 run, 8-0-0 attack. Lượt hòa attack của r7 không lặp lại.
