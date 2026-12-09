# LumaSprite Studio — Agent Guide

Hướng dẫn ngắn gọn cho Coding Agent làm việc với MCP Workbench, pipeline nhân vật/animation và xuất gói sang Unity (`v1.0.0`).

## 1. Quy Trình Sửa Pixel Bằng MCP (`src/workbench/session.ts`)

Luôn giữ thứ tự **đọc chính xác → khóa bảng màu → kiểm lỗi nhịp nét → kiểm tra trực quan**, thay vì đoán tọa độ hay ép bộ lọc cứng nhắc:

1. **Đọc vùng cần sửa bằng `get_pixels`** (định dạng `grid_ruler` kèm thước X và tiền tố `y|`).
2. **Vẽ lại bằng `draw_pixels` / `draw_batch`** với `paletteLock: true` (snap màu đục về palette khóa, giữ nguyên `A = 0` khi xóa; truyền thẳng các dòng `y|` hoặc dùng `'.': 'transparent'`).
3. **Kiểm tra chất lượng nét bằng `lint_craft`** (xem thêm `measureLineRegularity` trong `src/studio/pixel/craft-linter.ts`) và tỉa nhẹ viền thừa bằng `clean_mixels` (`thinOutline: true` giữ nguyên nhánh 1 px).
4. **Nghiệm thu bằng `render_inspection`** hoặc xuất GIF/PNG trước khi chốt.

## 2. Nhân Vật, Animation & Hậu Kỳ Blender

- **2D Rig (`src/rig/animator.ts`, `src/rig/rotsprite.ts`):** dùng `generateRigCycle` với `squashStretch: true` (neo đáy chân `y = 51`), `afterimage: true` và `BackIn` / `BackOut` trên chuỗi `slash`.
- **Sculta Hybrid 3D-to-Pixel Bake (`tools/sculta-rig/`, `src/workbench/sculta-bridge.ts`):** thay thế hoàn toàn legacy Blender CLI (`blender_bake` giữ alias tương thích chạy qua Sculta), hỗ trợ cả `topdown-4dir` và `sideview-platformer` (`Sallet Knight`, `Crypt Halberdier`) với binary alpha `0/255`, selective outline & smear arcs.

## 3. Xuất & Kiểm Chứng Unity (`6000.3.21f1`, từ source checkout)

Các script dưới đây chạy từ thư mục gốc repository nguồn (không đóng gói kèm tarball npm):

- **Đóng gói Knight Courtyard Vertical Slice (`knight` 4 hướng `Idle`/`Walk`/`Slash` + normal map + `TintBase`, 4 biome + `water-foam` động, `round-tree` tách collider/canopy, cấu trúc `stone-bridge`/`courtyard-gate`, `wooden-barrel`/`wooden-crate`, `brazier`/`wall-torch`):**
  - Chạy `scripts/export-unity-courtyard.ts` để tạo file `.zip` (`lumasprite-unity-v1`).
- **Import & dựng scene playable `Assets/LumaCourtyard.unity`:**
  - Qua `integrations/unity/Editor/LumaSpriteUnityImporter.cs` (`BatchImportCourtyard` hoặc menu Editor `LumaSprite/Courtyard/Create & Open Playable Scene`): bảo toàn GUID `.meta`, `spriteID`, `ISpriteNameFileIdDataProvider`, `WriteIfChanged`, tạo URP 2D Renderer asset (`Renderer2DData` + `Sprite-Lit-Default` qua `integrations/unity/Runtime/LumaSpritePackage.cs`), và gắn `LumaCourtyardBehaviour` (trong `integrations/unity/Runtime/LumaCourtyardWorld.cs`) + orthographic camera để chạy ngay trong Editor hoặc Player.
- **Kiểm định tự động Unity (`EditMode` + `PlayMode`):**
  - `powershell -ExecutionPolicy Bypass -File integrations/unity/run-courtyard.ps1`
