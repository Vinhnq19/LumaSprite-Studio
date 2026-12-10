# Kế Hoạch Mũi Nhọn B (Thực Hiện Sau Mũi Nhọn A) — Nâng Cấp Mỹ Thuật Môi Trường, Terrain & Props

> [!NOTE]
> File này lưu kế hoạch **Mũi nhọn B (Phase 7B — Environment Art Craft)** để triển khai sau khi **Mũi nhọn A** (Nhân vật & Animation với Sculta + Pixel Polish) hoàn tất và được nghiệm thu visual.

> [!IMPORTANT]
> **Trạng thái hiện tại: Deferred → Next Track 2.** Sau khi hoàn thành Flagship Character Art Pass (C1–C8), ưu tiên kế tiếp là **Next Track 1** (môi trường & thư viện Sculta 3D props cho `sideview-platformer`), sau đó sẽ tái sử dụng chính thư viện Sculta 3D props đó khi triển khai lại Track B cho top-down Courtyard (xem [HANDOFF.md](../HANDOFF.md)).

## 1. Mục tiêu
Khử cảm giác lặp ô vuông, hình học cứng và "dán nổi" (sticker effect) ở nền đất, tường đá, mặt nước và đạo cụ trong [`terrain-biomes.ts`](../../src/studio/terrain-biomes.ts) và [`rpg-props.ts`](../../src/studio/rpg-props.ts), để cảnh **Knight Courtyard** trong Unity đạt độ hòa hợp ánh sáng & chất liệu ngang chuẩn game pixel indie thương mại.

## 2. Các hạng mục chính

### B.1 Tách tương phản Foreground vs Background & Art Direction Presets
- **Vấn đề hiện tại:** Nền cỏ/gạch đá và nhân vật dùng chung độ tương phản cao từ `KNIGHT_20_PALETTE`, khiến nhân vật không bật rõ ở tỷ lệ 1×.
- **Giải pháp:**
  - Tạo hệ thống **Environment Palette Ramps** trong `src/studio/art-direction.ts` / `src/workbench/palette-snapper.ts` với 3 preset: *Courtyard Dusk*, *Sunlit Meadow*, *Crypt Torchlight*.
  - Áp dụng **Value & Saturation Compression** cho các lớp `floor` (thu hẹp biên độ sáng/tối giữa các pixel nền, tránh dùng `#120022` cho rãnh gạch nội bộ).
  - Bổ sung chỉ số định lượng `fgBgContrastRatio` vào [`rubrics.ts`](../../src/studio/art-review/rubrics.ts).

### B.2 Phá vỡ sự lặp Terrain bằng Macro-Tile 2×2 / 3×3 & Organic Cluster Stamps
- **File trọng tâm:** [`terrain-biomes.ts`](../../src/studio/terrain-biomes.ts), [`tilemap-render.ts`](../../src/studio/tilemap-render.ts).
- **Thay đổi:**
  - Thay mặt gạch `16×8` đều tăm tắp và noise `hash(x, y, seed)` bằng **Macro-Substrate 32×32 / 48×48** (viên đá to/nhỏ xen kẽ, mẻ cạnh 1px bất đối xứng, vữa rêu loang qua ranh giới tile).
  - Bổ sung **Cluster Stamps** hữu cơ (ụ cỏ 3–5px có bóng chân, cụm đá cuội, lá rụng, vũng ẩm) thay vì rải pixel rời rạc.
  - Mép chuyển tiếp (`grass-overhang`, `cliff-plateau`, `water-foam`) thêm overhang 2–3px có bóng đổ xuống vách/nước và phản chiếu mềm gần bờ.

### B.3 Nâng cấp RPG Props & Baked Structures bằng Sculta + `pixel-polish.ts`
- **File trọng tâm:** [`rpg-props.ts`](../../src/studio/rpg-props.ts), thư mục props dự kiến bên dưới `tools/sculta-rig`.
- **Thay đổi:**
  - Các prop/structure 3D (`wooden-barrel`, `wooden-crate`, `treasure-chest`, `brazier`, `ancient-monolith`, `stone-bridge`, `courtyard-gate`) dựng khối gốc bằng **Sculta** (đai sắt vát, nan gỗ cong, miệng chậu lửa vát, vòm cổng đá mẻ cạnh) rồi chạy qua `pixel-polish.ts` (Sel-Out + Depth Crease + Cluster Cleaner).
  - Tán cây `round-tree` xây theo **layered leaf clusters** có bóng hắt giữa tầng trên–dưới và giữ nguyên `ySortSplit` (`trunk-collider` + `canopy-ysort`).
  - **Contact AO & Ground Tint:** bóng tiếp đất ăn màu theo nền thay vì hình bầu dục 1 màu cứng.

### B.4 Kiểm chứng trong Unity Courtyard
- Export lại `knight-courtyard-unity.zip` bằng [`export-unity-courtyard.ts`](../../scripts/export-unity-courtyard.ts).
- Chạy [`run-courtyard.ps1`](../../integrations/unity/run-courtyard.ps1) (BatchImport + EditMode + PlayMode) và xuất ảnh so sánh **Before / After Courtyard Scene (1× và 3×)**.

## 3. Điều kiện tiên quyết
- Hoàn thành và nghiệm thu **Mũi nhọn A** (`sculta-rasterizer.ts`, `pixel-polish.ts`, `sculta-bridge.ts`) để tái sử dụng toàn bộ tầng **G-Buffer + Sel-Out + Cluster Cleaner** cho props/structures mà không trùng lặp logic.
