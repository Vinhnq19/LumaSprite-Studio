# Thành phần bên thứ ba

Các dependency phát triển và kiểm thử npm đi kèm giấy phép trong từng gói. Tên và phiên bản được khóa trong `package-lock.json` của checkout nguồn. Gói Studio sử dụng Node.js để chạy máy chủ và worker cục bộ.

## Font chữ nhúng ngoại tuyến (SIL Open Font License 1.1)

Các bộ font `.woff2` trong `studio/pixel/fonts/` được phân phối ngoại tuyến kèm giao diện Studio theo giấy phép **SIL Open Font License 1.1 (OFL-1.1)**:

- **Be Vietnam Pro** (Regular 400, Medium 500, SemiBold 600, Bold 700 — hỗ trợ đầy đủ tiếng Việt)
- **Handjet** (Medium 500, Bold 700 — hỗ trợ đầy đủ tiếng Việt)
- **VT323** (Regular 400 — hỗ trợ đầy đủ tiếng Việt)
- **JetBrains Mono** (Regular 400, SemiBold 600 — hỗ trợ đầy đủ tiếng Việt)

## Khuôn mẫu Base Kit khởi tạo (`src/studio/pixel/starter-kits.ts`, `assets/base-kit/`, `tools/blender-rig/`)

Các khuôn mẫu nhân vật 2D tách khớp (`assets/base-kit/mannequin-64-topdown-4dir.pxl`, `assets/base-kit/mannequin-rig.json`), các base kit trong `src/studio/pixel/starter-kits.ts` và rig 3D cơ sở (`tools/blender-rig/base-humanoid-rig.blend`) đều được sinh hoàn toàn lập trình (procedural) trong nội bộ dự án LumaSprite-Studio theo quy chuẩn CC0 / Public Domain tương đương cho sản phẩm game xuất ra, không sử dụng tài nguyên bản quyền của bên thứ ba.
