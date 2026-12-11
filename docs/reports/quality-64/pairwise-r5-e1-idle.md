# Pairwise r5 — E1: agents repaint the Knight idle

Ngày 2026-12-11. Thí nghiệm E1 của [agent-pixel-plan.md](../../plans/agent-pixel-plan.md): Claude (Opus 5.5, agent riêng) và Codex (`gpt-6.2-sol`) mỗi bên vẽ lại độc lập 6 frame idle 64×64 bằng [`scripts/pixel-grid.ts`](../../../scripts/pixel-grid.ts), theo [agent-paint-brief.md](../../plans/agent-paint-brief.md), dùng render rig hiện tại (`3bd9d0c`, idle = `c200146`) làm lớp lót. Bản vẽ nằm trong `.cache/p2/e1/` (không commit).

Vòng `r5-e1-idle` (seed 41): 4 nguồn (rig, Claude, Codex, Warrior), clip idle, tiêu chí *overall* và *motion*, 6 cặp × 2 × 2 thứ tự = 24 lượt. Chủ dự án chấm, xem animation.

## Kết quả

| Cặp | Overall | Motion |
|---|---|---|
| Claude vs rig | **1–1** | rig 2–0 |
| Codex vs rig | rig 2–0 | rig 2–0 |
| Claude vs Codex | Claude 2–0 | Claude 2–0 |
| rig / Claude / Codex vs Warrior | Warrior 2–0 mỗi cặp | Warrior 2–0 mỗi cặp |

Thứ hạng: Warrior (12 thắng) > rig (7) ≥ Claude (5) > Codex (0).

| | Claude | Codex | Rig |
|---|---|---|---|
| Thời gian vẽ | ~20 phút | ~10 phút | — |
| Pixel đổi giữa frame | gần như chỉ 1 px theo từng phần | 36–160 | theo rig |
| Centroid travel / IoU (lint) | 0,19 px / 0,96 | — | — |

## Kết luận

- **Cổng G2 chưa đạt:** E1 cần agent thắng rig ≥ 60%; Claude đạt 1/4 lượt, Codex 0/4.
- **Nhưng hình tĩnh của Claude đã ngang rig** (overall 1–1) dù vẽ hoàn toàn bằng lưới chữ, không dùng stamp hay luật polish. Điểm thua là chuyển động: Claude giữ gần như đứng yên (chỉ dịch 1 px vài bộ phận), trong khi rig có nhịp thở rõ hơn.
- **Codex vẽ kém hơn cả hai** ở mọi lượt; ảnh tối và phẳng nhưng các frame thay đổi nhiều pixel không có chủ đích (dễ "sôi").
- Mẫu nhỏ (2 lượt mỗi ô); chỉ một clip.

## Bước tiếp đề xuất

E1b: Claude vẽ lại idle lần hai, giữ cách vẽ tĩnh của mình nhưng **bám biên độ chuyển động của rig** (các bộ phận dịch cùng số pixel như lớp lót ở từng frame). Nếu bản này thắng rig, agent vẽ keyframe + rig cấp chuyển động là hướng chính cho P3.
