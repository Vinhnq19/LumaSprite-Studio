# Pairwise r8: five painting methods on the Knight run, plus the r7 attack replay

Ngày 2026-12-12. Chủ dự án chấm hai phiên: **s1** (`2026-12-12`) và **s2**. Vòng run chấm cả hai phiên; vòng attack replay chỉ s1. Brief: [agent-paint-brief-v2.md](../../plans/agent-paint-brief-v2.md). Frame của các cách vẽ: [p3-run-methods/](p3-run-methods/) (không có pixel Warrior).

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

## r8-run-methods, phiên s1 (seed 88, 112 lượt tính điểm + 4 warm-up)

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

### Ghi chú điểm yếu (phiên s1, 1 lần mỗi nguồn; s2 bỏ trống cả 8 nguồn, 246–12 323 ms)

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

## r8-run-methods, phiên s2 và gộp hai phiên

| Nguồn | s2 overall | s2 motion | s2 cả hai | Gộp overall | Gộp motion | Gộp cả hai · W-T-L | Gộp điểm | BT gộp |
|---|---:|---:|---:|---:|---:|---:|---|---:|
| warrior | 14-0-0 | 14-0-0 | 28-0-0 | 28-0-0 | 28-0-0 | 56-0-0 | 1,00 [0,94; 1,00] | 0,697 |
| m3 | 11-0-3 | 12-0-2 | 23-0-5 | 19-3-6 | 23-0-5 | 42-3-11 | 0,78 [0,65; 0,87] | 0,138 |
| m2 | 8-0-6 | 10-0-4 | 18-0-10 | 15-1-12 | 17-1-10 | 32-2-22 | 0,59 [0,46; 0,71] | 0,055 |
| m5 | 8-0-6 | 8-0-6 | 16-0-12 | 14-1-13 | 13-2-13 | 27-3-26 | 0,51 [0,38; 0,64] | 0,039 |
| m4 | 9-0-5 | 6-0-8 | 15-0-13 | 14-1-13 | 11-2-15 | 25-3-28 | 0,47 [0,35; 0,60] | 0,033 |
| m1 | 4-0-10 | 4-0-10 | 8-0-20 | 12-0-16 | 9-3-16 | 21-3-32 | 0,40 [0,28; 0,53] | 0,025 |
| b1 | 1-0-13 | 0-0-14 | 1-0-27 | 4-0-24 | 3-1-24 | 7-1-48 | 0,13 [0,07; 0,25] | 0,007 |
| b0 | 1-0-13 | 2-0-12 | 3-0-25 | 3-0-25 | 3-1-24 | 6-1-49 | 0,12 [0,06; 0,23] | 0,006 |

Gộp motion: m3 0,82 [0,64; 0,92], m2 0,63 [0,44; 0,78].

### m3 đối đầu (cả hai tiêu chí)

| Đối thủ | s1 | s2 | Gộp | Không thua s1 · s2 |
|---|---:|---:|---:|---|
| m2 | 2-1-1 | 4-0-0 | 6-1-1 | 3/4 · 4/4 |
| m5 | 2-1-1 | 4-0-0 | 6-1-1 | 3/4 · 4/4 |
| m4 | 3-1-0 | 3-0-1 | 6-1-1 | 4/4 · 3/4 |
| m1 | 4-0-0 | 4-0-0 | 8-0-0 | 4/4 · 4/4 |
| b0, b1 | 8-0-0 | 8-0-0 | 16-0-0 | 4/4 · 4/4 |
| warrior | 0-0-4 | 0-0-4 | 0-0-8 | 0/4 · 0/4 |

b1 vs b0: s1 2-1-1, s2 1-0-3, gộp 3-1-4.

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

| Đo | run s1 | run s2 | attack r8b |
|---|---|---|---|
| Cặp chấm cả hai thứ tự | 56 | 56 | 6 |
| Cùng kết quả | 37 (66 %) | 51 (91 %) | 6 (100 %) |
| Cặp không có Warrior: cùng kết quả | 23/42 (55 %) | 37/42 (88 %) | 2/2 |
| Cặp có Warrior: cùng kết quả | 14/14 | 14/14 | 4/4 |
| Warm-up khớp cả hai lượt tính điểm | 4/4 | — | 4/4 |
| Thời gian trung vị · nhỏ nhất | 2 754 · 708 ms | 1 871 · 578 ms | 1 336 · 685 ms |
| Cảnh báo của `score` | 0 lượt < 300 ms; chuỗi trái 6 (t064) và 9 (t074) | 0 lượt < 300 ms; chuỗi phải 7 (t041) | không |

Cùng lượt, s1 so với s2: 82/112 (73 %); cặp không có Warrior 54/84 (64 %). Attack r7 so với r8b: 9/12.

Cặp đổi người thắng ở s1:  b0~b1 overall, m2~m5 motion và overall, m2~m3 motion, b0~m2 overall, b1~m2 overall và motion, b0~m4 motion, b1~m4 overall, b1~m5 motion, m2~m4 motion.

## Kết luận

- Luật chọn (BT cao nhất, không thua ≥ 3/4 trước mọi nguồn dự án ở cả hai phiên): **m3 đạt**. BT gộp 0,138, kế tiếp m2 0,055. Đối đầu m3–m2 gộp 6-1-1.
- Wilson gộp hai tiêu chí: m3 [0,65; 0,87], m2 [0,46; 0,71], chồng nhau 0,06. Theo đối đầu và luật chọn, m3 là cách thắng; dùng cho r9.
- m5 (có xem Warrior) vs m3: 1-1-6 gộp; BT 0,039 vs 0,138.
- b1 (chỉ đổi value) vs b0: 3-1-4; tổng 7-1-48 vs 6-1-49.
- Mọi cách vẽ mới m1–m5 trên b0 và b1: 21–42 lượt thắng gộp, so với 6–7.
- Warrior: 56-0-0 run, 8-0-0 attack. Lượt hòa attack của r7 không lặp lại.
- Chi phí m3: 174 509 token, 14,8 phút; rẻ thứ ba sau m2 và m1.
