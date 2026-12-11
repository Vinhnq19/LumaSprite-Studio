# Pairwise r7 — Claude repaints the Knight run and attack

Ngày 2026-12-11. Hai agent Claude, mỗi agent một clip, vẽ lại run (8 frame) và attack (12 frame) bằng [`scripts/pixel-grid.ts`](../../../scripts/pixel-grid.ts) theo [agent-paint-brief.md](../../plans/agent-paint-brief.md). Lớp lót là render rig hiện tại (`3bd9d0c`: run P1, attack `c200146` có smear mảnh). Mẫu nhân vật là keyframe idle E1 của Claude. Bản vẽ nằm trong `.cache/p2/e2/claude/`, lớp lót trong `.cache/p2/e2/underlay/`; không commit.

- **Run:** thân trên dùng lại mẫu idle, dịch theo pixel, giống hệt nhau ở mọi frame; chân, tay và váy vẽ lại từng frame; nhún 0/1 px như rig.
- **Attack:** giữ timing và pose của rig; smear là nét cung 1 px đứt đoạn, sáng dần về đầu nhát chém. Gate v3/v4 báo nhiều pixel lẻ, chủ yếu do smear và lưỡi kiếm 1 px; agent để nguyên có chủ ý.

Vòng `r7-e2-run-attack` (seed 61): rig, Claude, Warrior; clip run và attack; *overall* + *motion*; 24 lượt. Chủ dự án chấm.

## Kết quả

| Clip | Cặp | Overall | Motion |
|---|---|---|---|
| Attack | Claude vs rig | **Claude 2–0** | hòa, hòa |
| Attack | Claude vs Warrior | **1–1** | Warrior 2–0 |
| Attack | rig vs Warrior | Warrior 2–0 | Warrior 2–0 |
| Run | Claude vs rig | 1–1 | 1–1 |
| Run | Claude vs Warrior | Warrior 2–0 | Warrior 2–0 |
| Run | rig vs Warrior | Warrior 2–0 | Warrior 2–0 |

## Kết luận

- **Lần đầu một sprite của dự án lấy được lượt từ Warrior:** attack của Claude, tiêu chí *overall*, 1–1. Mọi vòng trước, mọi bản đều thua Warrior 100%.
- **Attack do Claude vẽ thắng rig** (overall 2–0, motion hòa).
- **Run do Claude vẽ ngang rig** (1–1 ở cả hai tiêu chí, đổi chiều theo thứ tự A/B). Run rig vốn đã là phần thắng của P1; thân trên đứng thẳng và giống hệt nhau ở mọi frame có thể làm run của Claude bớt sức sống.
- Kết hợp với E1: idle và attack do agent vẽ ≥ rig; run ngang. Mẫu nhỏ (2 lượt mỗi ô), chưa chấm lại phiên 2.
