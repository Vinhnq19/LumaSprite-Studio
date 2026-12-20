# LumaSprite Studio — Agent Guide

Hướng dẫn ngắn gọn cho Coding Agent làm việc với MCP Workbench, pipeline nhân vật/animation và xuất gói sang Unity (`v1.0.0`).

## 1. Quy Trình Sửa Pixel Bằng MCP (`src/workbench/session.ts`)

Luôn giữ thứ tự **đọc chính xác → khóa bảng màu → kiểm lỗi nhịp nét → kiểm tra trực quan**, thay vì đoán tọa độ hay ép bộ lọc cứng nhắc:

1. **Đọc vùng cần sửa bằng `get_pixels`** (định dạng `grid_ruler` kèm thước X và tiền tố `y|`).
2. **Vẽ lại bằng `draw_pixels` / `draw_batch`** với `paletteLock: true` (snap màu đục về palette khóa, giữ nguyên `A = 0` khi xóa; truyền thẳng các dòng `y|` hoặc dùng `'.': 'transparent'`).
3. **Kiểm tra chất lượng nét bằng `lint_craft`** (xem thêm `measureLineRegularity` trong `src/studio/pixel/craft-linter.ts`) và tỉa nhẹ viền thừa bằng `clean_mixels` (`thinOutline: true` giữ nguyên nhánh 1 px).
4. **Nghiệm thu bằng `render_inspection`** hoặc xuất GIF/PNG trước khi chốt.

### Sửa bản đồ ghép ô

1. `get_map` không tham số: danh sách bản đồ, layer, tileset. `get_map` với `tileset`: ID, va chạm và vị trí từng ô trong ảnh. `get_map` với `map` (thêm `x, y, w, h` nếu chỉ cần một vùng): mỗi layer là các hàng ký tự kèm ảnh.
2. Ký tự: `.` trống, `#` đất tự ghép cạnh (chỉ ở layer `autotile`), ký tự khác tra trong `legend`. Dấu cách trong `rows` là giữ nguyên ô đó.
3. `edit_map` với `action: "paint"`: gửi `rows` từ góc `x, y`, hoặc `cells` là các khối chữ nhật với `tile` là ID, `"terrain"` hoặc `"empty"`. Không tự chọn ID mép đất, Studio tính lại. Một lệnh là một revision. Sai một ô thì không ô nào đổi.
4. Đất và cỏ thường nằm ở hai layer: đào hố thì xóa ở cả hai. Xem ảnh trả về để kiểm, rồi kiểm đồ vật còn chỗ đứng không.
5. Cảnh trong Sản xuất giữ bản bản đồ đã xác nhận. Sau khi sửa, chủ dự án bấm xác nhận cập nhật bản đồ trong cảnh.

### Khi được giao việc từ Studio (T16A2)

Chủ dự án có thể giao một layer qua cầu nối thay vì để agent ghi thẳng bằng MCP. Gói việc ghi rõ layer, vùng, khung và bảng màu được dùng. Chỉ gửi lệnh `paint`, màu `0` là tẩy. Nếu gói có phần "Selection" thì chỉ được vẽ ở chỗ ghi `#`, vẽ ra ngoài sẽ bị từ chối. Phần "Reference" là ảnh ghép mọi layer, chỉ để xem. Với tile, pixel ở mép vẫn phải khớp ô bên cạnh. Chi tiết: [T16A2](tasks/T16A2-agent-props-tiles.md).

## 2. Nhân Vật, Animation & Hậu Kỳ

- **2D Rig (`src/rig/animator.ts`, `src/rig/rotsprite.ts`):** dùng `generateRigCycle` với `squashStretch: true` (neo đáy chân `y = 51`), `afterimage: true` và `BackIn` / `BackOut` trên chuỗi `slash`.
- **Sculta Hybrid 3D-to-Pixel Bake (`tools/sculta-rig/`, `src/workbench/sculta-bridge.ts`):** lệnh MCP `sculta_bake`, hỗ trợ cả `topdown-4dir` và `sideview-platformer` (`Sallet Knight`, `Crypt Halberdier`) với binary alpha `0/255`, selective outline & smear arcs.

## 3. Xuất Gói Unity Từ Studio (T16A)

Đây là đường xuất chính cho asset của game. Các gói mẫu ở mục 4 chỉ dùng để kiểm chứng.

1. Asset phải nằm trong một collection của **Sản xuất** và đã được chủ dự án duyệt. Agent không tự duyệt thay.
2. Liên kết trong Unity dựa vào `exportId` của nhóm phiên bản, không dựa vào tên. Đổi tên hay tạo phiên bản mới thì giữ nguyên mã. Không sửa tay `exports.json` trong thư mục dự án.
3. Điền nguồn, tác giả và giấy phép. Không biết thì để "Chưa rõ", không tự gán.
4. Một gói chỉ dùng một PPU, mặc định 32. Tỷ lệ chuẩn cho game nhìn ngang ở `docs/HANDOFF.md` §1.
5. Asset nháp chỉ xuất được khi bật **Xuất bản nháp**, vào thư mục `-draft` riêng.

Trong Unity, chép `integrations/unity/Runtime` và `integrations/unity/Editor` vào `Assets/`, rồi dùng menu **LumaSprite → Import Studio Package...**. Giới hạn đã biết: [T16A](tasks/T16A-asset-data.md).

Trong Production → Thư viện, chọn **Kệ đạo cụ** để thêm mẫu RPG hoặc Mistfen. Đặt vùng bấm, va chạm và tag đích trong **Trạng thái đạo cụ**. Khi bố trí cảnh, chọn tag khởi đầu và bật **Trước nhân vật và lan can** nếu cần. Gói Unity của collection có prefab riêng cho mỗi đạo cụ, cùng các instance trong prefab bản đồ. Xem [T16C](tasks/T16C-handoff.md).

Tileset thành `LumaTile` và bản đồ của cảnh thành prefab Tilemap. Dốc và nửa bậc đặt bằng trường `floor` của ô (chiều cao mép trái, mép phải). Mẫu đầy đủ và cách kiểm: [T16B](tasks/T16B-terrain.md).

Kiểm lại liên kết: `npm run build`, `node --experimental-strip-types scripts/t16a-acceptance.ts`, rồi `pwsh -File integrations/unity/run-collection-links.ps1`.

## 4. Gói Mẫu & Kiểm Chứng Unity (`6000.3.21f1`, từ source checkout)

Các script dưới đây chạy từ thư mục gốc repository nguồn (không đóng gói kèm tarball npm):

- **Đóng gói Knight Courtyard Vertical Slice (`knight` 4 hướng `Idle`/`Walk`/`Slash` + normal map + `TintBase`, 4 biome + `water-foam` động, `round-tree` tách collider/canopy, cấu trúc `stone-bridge`/`courtyard-gate`, `wooden-barrel`/`wooden-crate`, `brazier`/`wall-torch`):**
  - Chạy `scripts/export-unity-courtyard.ts` để tạo file `.zip` (`lumasprite-unity-v1`).
- **Import & dựng scene playable `Assets/LumaCourtyard.unity`:**
  - Qua `integrations/unity/Editor/LumaSpriteUnityImporter.cs` (`BatchImportCourtyard` hoặc menu Editor `LumaSprite/Courtyard/Create & Open Playable Scene`): bảo toàn GUID `.meta`, `spriteID`, `ISpriteNameFileIdDataProvider`, `WriteIfChanged`, tạo URP 2D Renderer asset (`Renderer2DData` + `Sprite-Lit-Default` qua `integrations/unity/Runtime/LumaSpritePackage.cs`), và gắn `LumaCourtyardBehaviour` (trong `integrations/unity/Runtime/LumaCourtyardWorld.cs`) + orthographic camera để chạy ngay trong Editor hoặc Player.
- **Kiểm định tự động Unity (`EditMode` + `PlayMode`):**
  - `powershell -ExecutionPolicy Bypass -File integrations/unity/run-courtyard.ps1`
