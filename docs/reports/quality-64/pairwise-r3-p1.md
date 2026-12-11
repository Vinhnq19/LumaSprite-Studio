# Pairwise r3 — Knight P1 (`294bcf9`) vs `c200146` vs Warrior-V1.3

Ngày 2026-12-11. Vòng `r3-p1` (seed 23), 108 lượt = 3 cặp × 3 clip × 6 tiêu chí × 2 thứ tự. Chủ dự án xem animation; Codex chấm sheet tĩnh với [prompt v2](./judge-prompt-v2.md). Đây là lần đầu v2 được kiểm tra trên dữ liệu chủ dự án chưa chấm.

## Chủ dự án

| Cặp | Thắng / hòa / thua (bên trái) |
|---|---|
| P1 vs `c200146` | 13 / 0 / 23 |
| P1 vs Warrior | 0 / 0 / 36 |
| `c200146` vs Warrior | 0 / 0 / 36 |

P1 vs `c200146` theo clip (mọi tiêu chí trong một clip đều cùng kết quả):

| Clip | P1 thắng | P1 thua | Thay đổi P1 trong clip |
|---|---|---|---|
| **Run** | **12** | 0 | Lean cố định, nhún 0/1 px, tay/kiếm/áo choàng ít lắc, lọc nhấp nháy |
| **Idle** | 0 | **12** | Đứng hẹp, kiếm hạ sát chân, silhouette gọn (compactness 7,91 → 4,46), thở chậm có khung giữ, lọc nhấp nháy |
| **Attack** | 1 | **11** | 11 frame, khung giữ lấy đà 240 ms, chém 55–60 ms, smear cung mảnh đứt đoạn |

Tự nhất quán hai thứ tự: 53/54.

## Codex v2 (kiểm tra ngoài mẫu)

- Đồng ý với chủ dự án **41/108 (38%)** — thấp hơn trong mẫu (r1 72%, r2 54%) và xa chuẩn (≥ 93%, theo 53/54 của chủ dự án).
- Chọn P1 hơn Warrior 24/36 và P1 hơn `c200146` ở cả ba clip; chỉ đúng chiều ở run.
- **Kết luận: bỏ giám khảo agent khỏi vòng lặp, kể cả vai trò "kiểm tra chiều".** Chủ dự án là giám khảo duy nhất.

## Bài học

1. **Khớp số đo của tham chiếu ≠ đẹp hơn.** Idle P1 khớp compactness/fill của Warrior gần như tuyệt đối mà vẫn thua 12/12; smear "mảnh, đứt đoạn như tham chiếu" cũng thua. Các mục tiêu số đo lấy từ một tham chiếu không chuyển được thành khẩu vị.
2. **Run là thắng lợi thật đầu tiên** của dự án trong blind test (12/12). Giữ nó.
3. **Chủ dự án là giám khảo rất nhất quán** (53/54) và trả lời giống nhau cho mọi tiêu chí trong một clip, nên các vòng sau có thể chỉ hỏi *tổng thể* theo từng clip để rút từ ~15 phút xuống vài phút.
4. Chưa biết phần nào của attack bị ghét (khung giữ hay smear mảnh) và phần nào của idle (dáng đứng, kiếm sát chân hay nhịp thở): cần tách biến.
