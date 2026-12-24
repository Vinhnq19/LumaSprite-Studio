# Task board

States: `ready` · `in progress` · `waiting-owner` · `blocked` · `done`. One row per task; the task file has the details.
Agents: update your row at the start and end of every session (see AGENTS.md).

Old task files are preserved at git tag `truoc-don-dep`.

| ID | Task | Agent · date | Result |
|---|---|---|---|
| T01 | Blind round: knight still vs Warrior vs hand-painted | Claude · 2026-12-13 | pass: beat E1 2–0, tied Warrior and Chibi |
| T02 | pixel-harmony: one shared palette for a whole clip | Claude · 2026-12-13 | done: render-clip, harmonizeClip(), 5 tests |
| T03 | Animate idle from the master | Claude · 2026-12-13 | done: owner approved v2c idle |
| T05 | One animation pipeline for every character | Claude · 2026-12-13 | done: scripts/animate.ts idle presets verified |
| T08 | Balanced Knight · Run và Jump | Codex · 2026-12-13 | done: owner kept Blender run and jump |
| T10 | Balanced Knight · nhịp chuyển động | Codex · 2026-12-14 | done: owner approved Hurt B |
| T11 | Animation Toolkit · Knight và Forest Ranger | Codex · 2026-12-15 | done: approved Idle R4, Run R2; Hurt tied |
| T13 | Forest Ranger và chuyển trạng thái · gồm T12 | Codex · 2026-12-15 | done: approved six clips and transitions |
| T14 | Animation Workbench | Codex · 2026-12-15 | done: workbench ready for review |
| T14.5 | Chỉnh animation cùng ba agent trong Studio | Claude, Antigravity, Codex · 2026-12-15 | done: three-agent edits merge, undo; owner approved |
| T14.5.1 | Gom mảng màu khi sửa ảnh | Claude · 2026-12-15 | done: colour tidy tool; owner picked Medium |
| T14.6A | Độ tin cậy của cầu nối agent | Claude, Codex, Antigravity · 2026-12-16 | done: env filter, fallback, unsaved guards passed |
| T14.6B | Kiểm kê đường đi của từng loại asset | Claude, Antigravity, Codex, Gemini · 2026-12-16 | done: 28 PASS; fixed prop export metadata |
| T14.6C | Thử sửa rương với agent thật | Claude, Codex, Gemini · 2026-12-16 | done: real agents edited chest lid, 8/8 |
| T15 | Đo tỷ lệ và chuyển động trong Unity | Codex, Claude · 2026-12-16 | done: owner approved scale, jump, 8 px steps |
| T16A | Dữ liệu chung và đường xuất Unity | Claude, Codex · 2026-12-16 | done: stable export IDs, drafts, stale warning |
| T16A2 | Agent đề xuất sửa đạo cụ và tile | Claude, Antigravity, Codex · 2026-12-16 | done: one-layer handoff, 30 PASS, 0 FAIL |
| T16B | Địa hình Mistfen: bùn, cỏ, nước, bến gỗ, dốc | Claude · 2026-12-16 | done: owner approved terrain; 0 px mismatch |
| T16C | Nhà sàn và đạo cụ Mistfen | Codex · 2026-12-17 | done: Studio 103/103, Unity 23/23 |
| T16D | Nền và không khí Mistfen | Claude, Codex · 2026-12-18 | done: backdrop, fog, rain, animated water, night |
| T16E | Nhân vật và sinh vật Mistfen | Claude, Antigravity, Codex · 2026-12-19 | done: ferryman, bog toad, play build approved |
| T16F | Vật phẩm và giao diện game | Claude, Codex · 2026-12-19 | done: style A UI, chest, HUD approved |
| T16G | Hiệu ứng và âm thanh | Claude · 2026-12-19 | done: cue table, effects, sounds approved |
| T17 | Lắp đoạn chơi Mistfen hai khu | Claude, Neon, Codex · 2026-12-20 | done: two areas, boat, music, stage approved |
| T17C | Nhân vật khác dáng Ranger: thợ rèn đầm | Neon, Claude · 2026-12-20 | done: design A idle, run, jump approved |
| T18 | Dọn dự án, trưng bày game | Helium, Claude · 2026-12-20 | done: 163 old files, 21 GB local data removed |
| T19 | Giấy phép, lệnh sửa bản đồ cho agent | Claude · 2026-12-20 | done: MIT + Commons Clause, get_map, edit_map |
| T20 | Studio và README tiếng Anh | Helium, Claude · 2026-12-20 | done: 3,335 texts, EN button, README.en.md |
| T21 | Sao lưu dữ liệu, bản chơi web, phát hành v1.1.0 | Claude · 2026-12-20 | done: backup with restore script, GitHub Pages demo, release workflow |
| T22 | Dọn dữ liệu trên máy | Helium, Claude · 2026-12-20 | done: 1,149 MB to 426 MB, game rebuild checked |
| T23 | Nhân vật top-down 8 hướng | Claude · 2026-12-22 | done: skill topdown-character, scripts/topdown8.py; owner approved courier idle and walk |
| T24 | Courier vào Studio và Unity | Claude · 2026-12-22 | done: 16 clips in Studio, prefab walks in 8 directions, Unity 4/4; package is a draft until the owner approves |
| T25 | Va chạm và thứ tự vẽ cho nhân vật top-down | Claude · 2026-12-22 | done: walls, props and characters block, slide along edges, drawn by foot; Unity 11/11 |
| T26 | Bản chơi thử top-down trên máy | Claude · 2026-12-22 | done: owner played and chose 1.5x, same speed up and sideways |
| T27 | Nhịp chân courier theo tốc độ đã chọn | Claude · 2026-12-22 | done: owner approved walk v2, 50 px/s in every direction; Studio project updated |
| T28 | Courier chạy và chém | Claude · 2026-12-22 | done: owner approved run (100 px/s) and sword cut in 8 directions |
| T29 | Chạy và chém trong Studio và Unity | Claude · 2026-12-22 | done: Studio r3 with 32 clips, Unity actor runs, attacks and reports the hit; Unity 13/13 |
| T30 | Nhân vật top-down thứ hai: thợ mỏ lùn | Codex (concept), Claude · 2026-12-22 | done: owner approved the miner, in Studio; new `cut` command and pickaxe; Unity 13/13 |
| T31 | Sao lưu mới, dọn dữ liệu tạm, push | Claude · 2026-12-22 | done: backup 216 MB restored and checked, 923 MB to 426 MB, main pushed |
| T32 | Courier trên README | Claude · 2026-12-22 | done: four GIFs in both READMEs, local Unity build removed |
| T33 | Rà và sửa AGENTS.md, các skill | Claude · 2026-12-22 | done: 8 of 10 findings fixed, hand-editing rule for 40 px and under kept by the owner |
| T34 | Cách vẽ mới cho tay chân và viền top-down, sửa tay cầm kiếm courier | Claude · 2026-12-22 | done: owner chose the new look (`"style": "soft"`); courier r4 and miner r2 in Studio; Unity 13/13 each |
| T35 | Giấy phép và gói Unity chính thức cho courier, thợ mỏ | Claude · 2026-12-22 | done: all rights reserved like the other project art; courier r5 and miner r3 approved in Studio, non-draft packages exported |
| T36 | Tóc, khăn, balô, râu trễ nhịp; đứng 6 tư thế | Claude · 2026-12-22 | done: owner kept the rhythm in use (T34); trial and patch kept in `out/review/topdown-lag` |
| T37 | Bảng quy chuẩn hình chung và lệnh kiểm | Claude · 2026-12-22 | done: `docs/ART_STANDARD.md`, `scripts/art-check.ts`, 5 tests; eight characters measured, approved ones listed as exceptions |
| T38 | Hình khối, ánh sáng, bàn chân cho courier và thợ mỏ | Claude · 2026-12-22 | done: owner chose the new look; courier r7 and miner r5 approved in Studio, official packages exported, Unity 13/13 each |
| T39 | GIF courier mới trên README | Claude · 2026-12-22 | done: four GIFs redrawn from courier v6 in the same frames and timing |
| T40 | Sao lưu mới, push | Claude · 2026-12-22 | done: `LumaSprite-sao-luu-2026-12-22-b.zip`, 217 MB, restored and checked; main pushed |
| T41 | Nhắc khung có đầu nhấp nháy hoặc lệch cổ | Claude · 2026-12-23 | done: `scripts/art-check.ts` compares neighbouring frames of looping clips and takes side-view sheets with `--cell`; reminders only |
| T42 | Chỉnh animation mở đúng nhân vật và động tác đang chọn | Claude · 2026-12-24 | done: the button hands over the open layer with the frames of the chosen tag, and the draft comes back to those frames only; "Nhờ agent sửa" follows the tag too |
| T43 | Đổi thời lượng khung trong trang Chỉnh animation | Claude · 2026-12-24 | done: the owner sets each frame's duration there and it comes back with the draft in one undo step; agents still edit pixels only |
| T44 | Bài học top-down từ kiếm sĩ mồi lửa | Claude · 2026-12-24 | done: `docs/lessons/topdown.md`, linked from both copies of the `topdown-character` skill; the character itself (owner approved v11) lives in `D:\Emberwatch`, not in this repo |
| T45 | Bài học top-down: combo, gục chống kiếm, sheet Unity | Claude · 2026-12-24 | done: `docs/lessons/topdown.md` follows the final v27 of the ember swordsman; its itch pack and the next characters: `D:\Emberwatch\HANDOFF.md` |
| T46 | Hướng dẫn làm animation, nghiên cứu từ nhiều nguồn | Claude · 2026-12-24 | done: merged into `docs/lessons/animation.md`, side view in `docs/lessons/sideview.md`, fire concept and the ember swordsman in `docs/lessons/concept-fire.md`, sources in `docs/lessons/animation-sources.md`: general rules, swordsman rules, one table per clip, sources; the timings are proposals until the owner approves them on the character |
