# Task board

States: `ready` · `in progress` · `waiting-owner` · `blocked` · `done`. One row per task; the task file has the details.
Agents: update your row at the start and end of every session (see AGENTS.md).

| ID | Task | Needs | State | Agent · date | Result |
|---|---|---|---|---|---|
| T01 | [Blind round: knight still vs Warrior vs hand-painted](T01-still-blind-round.md) | — | done | Claude (project thread) · 2026-12-13 | **pass**: Knight beat E1 2–0, tied Warrior 2 ties, tied Chibi; [report](../reports/quality-64/pairwise-still-02.md) |
| T02 | [pixel-harmony: one shared palette for a whole clip](T02-clip-shared-palette.md) | — | done | Claude (project thread) · 2026-12-13 | `render-clip` + `harmonizeClip()`; 5 new tests; both sprite-pipeline SKILL.md copies have the render-clip step (PR #4) |
| T03 | [Animate idle from the master](T03-animate-idle.md) | T01 pass, T02 done | done | Claude (project thread) · 2026-12-13 | **approved by owner** (GIF review): v2c = v2b motion + new sword colours; frames in `assets/characters/red-plume-knight/idle/` |
| T04 | [Phase B: approved clips into the Unity exporter](T04-phase-b-export.md) | T03 approved by owner | ready | | idle approved; run/attack follow later |
| T05 | [One animation pipeline for every character](T05-generic-animate.md) | T02 done | done | Claude (project thread) · 2026-12-13 | `scripts/animate.ts`: auto parts + presets idle/run/attack; idle checked on knight 42/64/128 and Amber 42/64 (0 new colours, 0 torn). Run/attack wait for pose keys (T06/T07) |
| T08 | [Balanced Knight · Run và Jump](T08-balanced-knight.md) | T02, T05 | done | Codex · 2026-12-13 | Chủ dự án chấm (GIF, không mù): Blender run 4/4 cao nhất, jump 2D = Blender 3/3, phim yếu nhất. Giữ Blender → T09 |
| T09 | [Balanced Knight · sửa Run và Jump từ Blender](T09-balanced-knight-blender-fix.md) | T08 | waiting-owner | Codex · 2026-12-13 | Run PASS 14/14, Jump PASS 12/12. Xem thêm cảnh chạy → nhảy → chạy ở đầu `out/review/balanced-knight-02/index.html`. |
| T10 | [Balanced Knight · nhịp chuyển động](T10-balanced-knight-rhythm.md) | T09 | done | Codex · 2026-12-14 | Chủ dự án duyệt Hurt B qua chat. Giữ nguyên ngoại lệ H1 H2 và nguồn đã duyệt. |
| T11 | [Animation Toolkit · Knight và Forest Ranger](T11-animation-toolkit.md) | T10 | done | Codex · 2026-12-15 | Đã duyệt Idle R4 và Run R2. Hurt ngang nhau. [Kết quả và gói bổ sung](../animation/T11-results.md). |
| T13 | [Forest Ranger và chuyển trạng thái · gồm T12](T13-ranger.md) | T11 | done | Codex · 2026-12-15 | Đã duyệt sáu clip và chuyển trạng thái. Hurt ngang nhau. |
| T14 | [Animation Workbench](T14-workbench.md) | T13 | done | Codex · 2026-12-15 | Mở out/review/t14/index.html. T15 mới đề xuất, chưa chạy Unity. |
| T14.5 | [Chỉnh animation cùng ba agent trong Studio](T14.5-agents.md) | T14 | done | Claude, Antigravity viết · Codex Astra review · 2026-12-15 | Ba phương án thật ghép và hoàn tác đúng. Cả ba agent chạy trực tiếp được. Phân vai và giết cầu nối PASS trên mã cuối. Chủ dự án duyệt qua chat ngày 15/12/2026. |
| T14.5.1 | [Gom mảng màu khi sửa ảnh](T14.5.1-colour-tidy.md) | T14.5 | done | Claude · 2026-12-15 | Nút, cọ và ô khi nhập PNG. Mặc định mức Vừa do chủ dự án chọn. |
| T14.6B | [Kiểm kê đường đi của từng loại asset](T14.6-reliability-audit.md) | T14.5 | done | Claude, Antigravity viết · Codex, Gemini review · 2026-12-16 | 28 PASS, 2 FAIL, 18 NOT_RUN. Sửa gói Unity bỏ qua pivot, tên và va chạm đã chỉnh của đạo cụ. |
| T14.6A | [Độ tin cậy của cầu nối agent](T14.6-reliability-audit.md) | T14.6B | done | Claude, Codex, Antigravity viết, review chéo · 2026-12-16 | Lọc môi trường, chuyển dự phòng cho bước dùng mã, hỏi trước khi đè nét, tải và nạp nét chưa lưu. Ba agent thật chạy đạt. |
| T14.6C | [Thử sửa rương với agent thật](T14.6-reliability-audit.md) | T14.6A | done | Claude, Codex viết · Gemini review · 2026-12-16 | Antigravity và Codex thật sửa nắp rương, đạt 8/8. Qua bộ chuyển tạm, hỗ trợ chính thức ở T16A. |
| T15 | [Đo tỷ lệ và chuyển động trong Unity](T15-unity-measure.md) | T14.6C | done | Codex, Claude viết, review chéo · 2026-12-16 | Owner duyệt tỷ lệ và cảm giác điều khiển. Nhảy mức gốc 15/13 px, có lấy đà, bật khung nối. Đổi độ cao bằng bậc 8 px và dốc, thử ở T16B. |
| T16A | [Dữ liệu chung và đường xuất Unity](T16A-asset-data.md) | T15 | done | Claude, Codex viết, review chéo · 2026-12-16 | Xuất gói Unity từ Studio, đổi tên hay thay phiên bản vẫn giữ liên kết, tách nháp, báo bản xuất cũ. Bảy mục kiểm chứng PASS. Owner giữ Ranger ở giấy phép "Chưa rõ". Owner đóng task ngày 16/12/2026. |
| T16B | [Địa hình Mistfen: bùn, cỏ, nước, bến gỗ, dốc](T16B-terrain.md) | T16A | done | Claude · 2026-12-16 | Owner duyệt hình và chọn tự bước lên bậc 8 px. Tileset Studio thành Tilemap có va chạm trong Unity, hình khớp 0 pixel lệch. Không có review độc lập. |
| T16A2 | [Agent đề xuất sửa đạo cụ và tile](T16A2-agent-props-tiles.md) | T16B | done | Claude viết, Antigravity Carbon và Codex review · 2026-12-16 | Giao một layer hoặc vài ô tile cho agent từ Xưởng Vẽ, nhận về đúng layer trong một bước Hoàn tác. Codex và Claude thật chạy đạt. Ma trận 30 PASS, 0 FAIL. Codex Astra xác nhận các bản sửa cuối. |
| T16C | [Nhà sàn và đạo cụ Mistfen](../plans/T16C-building-props-plan.md) | T16A2 | done | Codex · 2026-12-17 | Owner yêu cầu đóng sau kiểm tra kỹ thuật. Studio 103/103, Unity 23/23. [Bàn giao](T16C-handoff.md). |
| T16D | [Nền và không khí Mistfen](../plans/T16D-background-atmosphere-plan.md) | T16C | waiting-owner | Claude điều phối, Codex tạo ảnh và review · 2026-12-18 | Hướng A. T16D1a, T16D1b xong, T16D2 chờ Owner chơi thử. [Bàn giao](T16D-handoff.md). |
| T16D1a | [Dữ liệu nền, thời điểm, bảng màu đêm](../plans/T16D-background-atmosphere-plan.md) | T16D | done | Claude viết, Codex review · 2026-12-18 | Kiểm dữ liệu, phụ thuộc, dấu xuất, cách ly nháp. 11 test mới, npm test 438 đạt. |
| T16D1b | [Bản xem cảnh có nền, nước động, ngày/đêm](../plans/T16D-background-atmosphere-plan.md) | T16D1a | done | Claude viết, Codex review · 2026-12-18 | Đêm, Mưa, Camera trong Studio. Cảnh Mistfen có nền ở out/review/t16d/step3/studio.zip, chờ Owner duyệt asset. npm test 444 đạt. |
| T16D2 | [Unity: nền, nước động, đêm, bản chơi](T16D-handoff.md) | T16D1b | waiting-owner | Claude viết, Codex review · 2026-12-18 | PlayMode 27/27, Build PASS. Owner chạy .cache/t16d/play/LumaMarsh.exe, N đêm, M mưa. |
