# T10 · Balanced Knight · Run và Jump theo nhịp của mẫu tham chiếu

Cần: T09 (đã bàn giao). Nguồn duy nhất vẫn là Blender của T09 (`.cache/sprites/balanced-knight-02/`, bản sao `poses.blend`).
Không mở, không xem, không dùng ảnh Warrior. Mọi con số về mẫu dưới đây là số đo đã rút ra, không có pixel.

## Nhận xét của chủ dự án (13/12/2026)

> "Frame nhảy xảy ra hiện tượng nhảy lò cò" — muốn động tác giống mẫu Warrior.

## Vì sao T09 trông như nhảy lò cò (số đo, H = chiều cao dáng đứng)

| Đặc điểm | Mẫu tham chiếu (H = 33) | T09 (H = 47) |
|---|---|---|
| Khung bay của Run | **4/8**, thành 2 cặp liền nhau (2–3 và 6–7), nhấc 2–3 px (0,06–0,09 H) | 2/8, khung đơn (4 và 8), nhấc 4 px |
| Đầu nhấp nhô | 4 px = **0,12 H** | 9 px = 0,19 H |
| Chiều cao từng khung | 0,79–0,88 H, chênh 3 px (**0,09 H**): luôn thấp người, gần như không đổi | 0,81–0,94 H, chênh 6 px: đứng thẳng ở 1 và 5 rồi ngồi sụp ở 2 và 6 |
| Hai chân (bề ngang 30 % dưới) | luôn ≥ **0,39 H**: không khung nào khép chân | 7 px (0,15 H) ở khung 1 và 5: khép chân, đứng thẳng |
| Đầu cao nhất / thấp nhất | cao nhất lúc bay (6), thấp nhất lúc vừa chạm đất (4, 8) | cao nhất lúc bay (4), thấp nhất ở 2 và 6 |
| Jump trên không | hai chân co, song song, cùng độ cao; không chân nào duỗi thẳng | khung 4 và 7 cao 1,0 H: một chân duỗi thẳng chĩa xuống, chân kia co gối = dáng lò cò |

Tóm lại: Run của T09 bơm lên xuống (đứng thẳng ↔ ngồi sụp) và chỉ có một khung bay ngắn, nên trông như bật nảy.
Mẫu giữ người thấp suốt chu kỳ, hai chân luôn tách, bay hai khung liền và nhấc rất ít.

## Việc cần làm (sửa khớp trong Blender, chiếu lại, không vẽ đè)

1. **Run, tư thế chạm đất (1, 4, 5, 8) và bay (2, 3, 6, 7).** Đổi nhịp: chạm đất ở 1 → đẩy ở 2 → bay 2–3 → chạm 4 → nhận lực 5 → bay 6–7 → chạm 8
   (giữ 8 × 80 ms). Hai khung bay liền nhau, cả hai chân cách đất 3–5 px.
2. **Run, hạ người cố định.** Hông thấp và gối luôn gập: mọi khung cao 0,78–0,90 H (37–42 px), chênh nhau ≤ 5 px.
   Bỏ dáng đứng thẳng khép chân ở 1 và 5. Khung giữa bước (passing) vẫn tách chân ≥ 18 px.
3. **Run, đầu nhấp nhô 4–6 px**, cao nhất ở một khung bay, thấp nhất ở khung vừa chạm đất. Giữ nghiêng người như T09 (R2 đang qua).
4. **Jump, khung trên không (4–7): co cả hai chân.** Hai gối cùng gập, hai bàn chân chênh nhau ≤ 3 px theo chiều dọc,
   không chân nào duỗi thẳng (góc gối > 160°). Chiều cao hình ≤ 0,94 H. Giữ đà nén ở 2–3, đỉnh ở 6 và tiếp đất ở 9–10 như T09.
   Trước khi chiếu, đo trong Blender: góc hai gối và độ cao hai mắt cá ở khung 14–17, ghi vào nhật ký.
5. Giữ mọi luật đồ họa của T09 (18 màu, viền 1 px, không hạt rời, lone px giữ lý do).

## Tự kiểm (bắt buộc, tối đa 3 vòng sửa mỗi clip)

```
python -I docs/tasks/T10/gate.py run  <run-sheet.png>  --palette <T08 jump-68F97E sheet> --json out/review/balanced-knight-03/run-gate.json
python -I docs/tasks/T10/gate.py jump <jump-sheet.png> --palette <T08 jump-68F97E sheet> --json out/review/balanced-knight-03/jump-gate.json
```

`T10/gate.py` = gate T09 + các luật mới; mọi số đo NaN là FAIL; vị trí mắt chỉ tính trong 30 % trên của hình.

| Mã | Luật mới | T09 | Mẫu tham chiếu |
|---|---|---|---|
| R3 | đầu nhấp nhô 0,08–0,13 H (4–6 px) | 9 ✗ | 4 ✓ |
| R4 | đúng 4/8 khung bay, thành 2 cặp liền | [4, 8] ✗ | [2, 3, 6, 7] ✓ |
| R4b | độ nhấc khi bay 0,06–0,10 H (3–5 px) | 4 ✓ | 2–3 ✓ |
| R6 | đầu cao nhất khi bay, thấp nhất khi chạm đất | ✓ | ✓ |
| R5c | mọi khung 0,78–0,90 H, chênh ≤ 0,10 H | 0,81–0,94, 6 px ✗ | 0,79–0,88, 3 px ✓ |
| R7 | bề ngang chân ≥ 0,38 H mọi khung (18 px) | min 7 ✗ | min 13 (0,39 H) ✓ |
| J7 | khung trên không cao ≤ 0,94 H | 1,0 / 0,89 / 0,85 / 1,0 ✗ | — |

Đã kiểm: mẫu tham chiếu qua mọi luật nhịp R3–R7 (chạy cục bộ trên máy cloud, ảnh không vào repo).

## Bàn giao

Xuất vào `.cache/sprites/balanced-knight-03/` và `out/review/balanced-knight-03/` (frames, sheet, GIF, GIF T09 | T10 cạnh nhau,
`run-jump-run.gif`). Ghi LOG theo AGENTS.md với kết quả gate thật và commit id thật. Đặt `waiting-owner`. Agent không tự chấm mỹ thuật.
