# T16E · Nhân vật và sinh vật Mistfen

> **Đã đóng 19/12/2026** sau khi Owner chơi thử. Bản chơi: `.cache/t16e/play/LumaMarsh.exe`, dựng lại bằng `pwsh -NoProfile -File integrations/unity/marsh/run-marsh.ps1 -Actors`. Ông lái đò, cóc đầm, rương và đất phủ cỏ có trên Kệ Mẫu của Studio.

Trạng thái: **Owner chọn hướng A** (18/12/2026), bước 2 sẵn sàng cho phiên sau. Codex đã review hai vòng: 11 điểm vòng đầu được sửa, vòng hai và ba chỉ ra 8 chỗ còn thiếu, đã sửa vào bản này.

## Context

T16B đến T16D đã có địa hình, nhà sàn, đạo cụ, nền, nước động và bản đêm cho Mistfen. Trong cảnh chỉ có nhân vật người chơi: Ranger và Knight của T15, đi đường riêng qua `MeasureData`, không qua gói Studio. Mục tiêu nghiệm thu của roadmap cần Ranger "gặp NPC và sinh vật". Xong task này, cảnh Mistfen có một NPC (Idle, Walk, Talk) và một sinh vật (Move, React, Defeat). Cả hai được vẽ và dựng chuyển động trong Studio, có bản đêm, đi qua đường xuất T16A vào Unity mà vẫn giữ liên kết, và NPC mang một phụ kiện gắn vào tay để thử lớp trước/sau.

Giữ chuẩn T15: ô 16 px, PPU 32, camera 320×208, mép sàn là pivot + 1, sáng trên trái, viền tối 1 px, bảng màu `src/studio/mistfen-palette.ts`.

**Vai trò.** Claude điều phối và viết mã. Antigravity Neon (`gemini-4-neon-low`) tạo ảnh, mỗi lần gọi một ảnh. Khi Antigravity hết hạn mức thì dùng image_gen của Codex như T16D (ba ảnh mẫu của plan này đã phải làm vậy: HTTP 429 lúc 13:43). Codex review plan và mã ở chế độ chỉ đọc, kiểm lại cả các bản sửa. Owner là người duy nhất chấm hình và chuyển động. Không gửi ảnh Ranger hay Warrior cho agent tạo ảnh.

## Owner cần chốt

**18/12/2026:** Owner chọn hướng **A** (ông lái đò và cóc đầm). Bốn mục còn lại chưa có trả lời riêng, nên các bước sau làm theo cột Đề xuất; Owner có thể đổi ở mốc duyệt hình. Việc làm tiếp theo nằm ở [brief T16E](../tasks/T16E-brief.md).

| Mục | Đề xuất | Lựa chọn khác |
|---|---|---|
| Hướng nhân vật | Chọn một trong ba ảnh `out/review/t16e/A.png`, `B.png`, `C.png` (trang `index.html`). Mỗi ảnh là một cặp NPC và sinh vật. Lưu ý kỹ thuật: bướm của B được vẽ nhìn từ trên xuống, không phải nhìn ngang, nên chọn B thì phải tạo lại bướm | Ghép NPC của ảnh này với sinh vật của ảnh khác |
| Cách dựng chuyển động | Concept → master qua `sprite-pipeline`, key pose bằng Forge `ask-pose`/`pose`, rồi `scripts/animate.ts` với preset mới (`walk`, `talk` cho NPC; `creature-move`, `react`, `defeat` cho sinh vật). Mọi pixel của khung là bản sao pixel của key, cùng một bảng màu. Claude sửa cục bộ trên lưới | NPC dùng thư viện T11 (Blender, `retarget-motion.ts`) cho Walk: chân chạm đất chính xác hơn nhưng cần profile khớp, Blender và nhiều vòng sửa hơn. Sinh vật không dùng T11 vì không có khung xương người |
| Bản đêm cho nhân vật | NPC, sinh vật và phụ kiện có bản đêm qua `nightPalette` của profile Mistfen. Ranger và Knight của bản chơi cũng có bản đêm từ cùng bảng màu, chỉ trong bản chơi cục bộ | Chỉ NPC và sinh vật có bản đêm; Ranger và Knight giữ màu ban ngày như T16D |
| Talk | Đứng gần NPC và bấm E: NPC quay về phía người chơi, phát Talk, HUD hiện một dòng thoại tạm. Khung thoại thật thuộc T16F | Chỉ phát Talk, không có chữ |
| Sinh vật | Đi qua lại trong một đoạn đặt ở cảnh. Đòn J của nhân vật trúng hitbox thì React, trúng lần thứ ba thì Defeat và nằm yên tới khi bấm R. Mỗi lần vung chỉ tính một lần trúng. Sinh vật không gây sát thương: chiến đấu ngoài phạm vi | Defeat ngay lần trúng đầu |

## Đã có, dùng lại

- **Dữ liệu asset:** `AssetMetadata` có `pivot`, `hitbox` (một hộp cho cả asset), `events: {frame, name}[]` theo chỉ số khung (`src/studio/types.ts` dòng 9-14). Bộ kiểm `validateMetadata` chỉ nhận bốn khóa này (`src/studio/validation.ts` dòng 6). Nhân đôi, xóa khung đổi lại `events` (`src/studio/pixel/model.ts` dòng 141-171), đổi thứ tự trong Xưởng Vẽ cũng vậy (`studio/pixel/timeline.ts` dòng 129). Đổi canvas dời `pivot` và `hitbox` (`model.ts:178-200`). `removeTag` chỉ dọn `states` và thoát sớm khi asset không có `states` (`model.ts:153-160`).
- **Xuất nhân vật:** Production có kind `character` và `animation` (`production.ts:7`). `unity-export.ts:303-340` dựng clip từ tag. Hộp theo khung chỉ đến từ tham số `clipFrameMeta` lúc xuất; gói Production không truyền nó (`production-worker.ts:453`). Bộ nhập tạo `AnimationClip` có `AnimationEvent` gọi `OnLumaAnimationEvent` (`LumaSpriteUnityImporter.cs:376-434`). `LumaPlatformerWorld.cs` đã chạy hai nhân vật theo clip và kiểm hộp đòn đánh, là mẫu cho runtime mới.
- **Cảnh:** `ScenePlacement` (`production.ts:27`) nhận asset `character`, nhưng gói Unity chỉ lấy nhân vật đầu tiên làm điểm xuất hiện, các nhân vật khác bị bỏ qua kèm lý do (`production-worker.ts:460-472`). Placement được ghi ở hai nơi: Production trong Studio (`studio/pixel/production-workspace.ts` dòng 660) và Agent API (`src/node/studio/agent-api.ts` dòng 278).
- **Bản đêm:** `nightPixels()` và `addImage()` của T16D (`unity-export.ts:412-415`) áp cho đạo cụ, tileset và nền. Sheet nhân vật ghi bằng `addPayload` (`:441`) nên chưa có bản đêm. `LumaNight.Set()` đổi tile, đạo cụ và nền cùng lúc.
- **Nhân vật người chơi:** `MeasureFrame` đã có mắt cá hai chân và cờ chạm đất theo khung (`integrations/unity/measure/Runtime/MeasureData.cs` dòng 7-13), nhưng không có vùng đánh của đòn J. J là đòn đánh trong `MeasureView.cs:35`.
- **Chuyển động:** `scripts/animate.ts` tách bộ phận và áp preset JSON ở `assets/motion-presets/`, báo khung bị TORN, màu mới hay hai khung trùng nhau. Preset chỉ lật hướng của độ dời (`src/workbench/motion-preset.ts` dòng 29-31), không lật hình. Thư viện T11 ở `assets/animation-library/` và `docs/animation/README.md`. Cổng nhiễu `gate.py` của skill `sprite-animation`.
- **Bản chơi:** `integrations/unity/marsh/` (`MarshBoot.cs` nạp prefab bản đồ, `run-marsh.ps1 -Atmosphere`), phím E đã dùng cho cửa, rương, đèn.

## Tài sản

| Tài sản | Nội dung |
|---|---|
| NPC | Cao khoảng 56–60 px trong canvas 64×64, vẽ quay phải, pivot ở mép sàn. Tag `Idle` (lặp), `Walk` (lặp, 6–8 khung), `Talk` (lặp). Event `step` ở khung chạm chân của Walk, `talk` ở khung đầu Talk. Điểm `hand` cho phụ kiện, `footN`/`footF` có cờ chạm đất |
| Sinh vật | Cao 20–32 px, cùng tỷ lệ pixel. Tag `Move` (lặp), `React` (một lần, về lại Move), `Defeat` (một lần, giữ khung cuối). Event `step`, `hit` ở khung đầu React, `defeated` ở khung cuối Defeat. Hộp `hurt` theo khung, điểm chạm đất theo khung |
| Phụ kiện | Một asset riêng, ví dụ đèn, giỏ hay bẫy theo hướng đã chọn, có pivot là điểm cầm. Gắn vào điểm `hand` của NPC. Ít nhất một clip đặt phụ kiện sau thân |
| Bảng màu đêm | Thêm các màu mới vào `nightPalette` của profile Mistfen. Màu ấm của đèn giữ nguyên như T16D |

Ảnh trước khi duyệt nằm ở `.cache/t16e/` và `out/review/t16e/`. Nguồn ghi "Codex image_gen" hoặc "Antigravity", giấy phép "Chưa rõ" tới khi Owner quyết.

## Quy ước hướng

Mọi khung vẽ quay phải. Quay trái là lật quanh cột pivot: `x' = 2·pivotX − x` cho pixel, điểm và hộp (hộp lật cả bề rộng). Studio và Unity dùng cùng một hàm và cùng phép làm tròn. Preset của `animate.ts` vẫn chỉ tạo khung quay phải, nên không có khung quay trái nào được vẽ riêng.

## Thay đổi mã

**Studio · dữ liệu**
- Dữ liệu theo khung mới gắn với **frame ID**, không theo chỉ số, để đổi thứ tự khung không phải đánh số lại. Xóa khung thì xóa mục của khung đó, nhân đôi khung thì chép mục sang khung mới.
  - `AssetMetadata.points?: { frameId, name, x, y, front?, contact? }[]`: `hand` cho phụ kiện (`front` đặt phụ kiện trước hay sau thân), `footN`/`footF` với `contact` cho phép đo trượt chân.
  - `AssetMetadata.boxes?: { frameId, kind: 'hurt' | 'hit', x, y, w, h }[]`: hộp theo khung. `hitbox` cũ giữ nguyên và vẫn là mặc định khi khung không có hộp riêng.
  - `AssetMetadata.actions?: { action, tagId, travelPx? }[]` với `action` thuộc `idle | walk | talk | move | react | defeat`. Unity chọn clip theo action, không theo tên tag hiển thị. Ledger xuất ghi thêm tên clip theo action, dưới một khóa dành riêng cho clip mà bộ kiểm ID của ledger (`export-ledger.ts:21,42`, `asset-library.ts:44`) phải chấp nhận, chứ không chỉ theo tag ID, vì phiên bản mới của asset có tag ID mới (`production.ts:114-121`); nhờ vậy đổi tên tag hay thay phiên bản vẫn giữ tên clip. `travelPx` là quãng đường một vòng clip.
- Sửa mọi nơi chạm vào metadata: whitelist của `validation.ts:6`, bộ đọc dự án, `model.ts` (nhân đôi, xóa khung, đổi canvas dời điểm và hộp, đổi kích thước kiểu co giãn thì nhân cả điểm, hộp và `travelPx` theo tỷ lệ, `removeTag` dọn `actions` cả khi không có `states`), đổi thứ tự trong `timeline.ts`. Trường vắng thì không ghi khóa, để dự án cũ giữ SHA.

**Studio · cảnh và xuất**
- `ScenePlacement.role?: 'npc' | 'creature'`, `range?: number` (px đi qua lại mỗi bên) và `accessories?: { assetId, stamp, tagId, point }[]`. Nhân vật không có `role` vẫn là điểm xuất hiện như cũ. Cả hai đường lưu (`production-workspace.ts:660`, `agent-api.ts:278`) giữ và kiểm ba trường này.
- Phụ kiện là phụ thuộc của cảnh như placement và lớp nền: tính vào kiểm nguồn cảnh, danh sách nơi dùng, chặn xóa (`asset-library.ts:300`), cờ `used`, duyệt, chọn tài sản khi xuất, tách nháp và dấu xuất `scene:` (chỉ thêm khóa khi có). Ngân sách bản xem tính cả khung của phụ kiện ở `agent-api.ts:59-66` và `production-worker.ts:114-132`.
- Gói Unity: placement có `role` thành `UnitySceneInstance` kind `actor` gồm `refId`, `role`, `action` khởi đầu, `range`, phụ kiện. Manifest nhân vật thêm `points` và `boxes` gắn theo tên khung thật trong gói (`rect.name`, lấy từ số khung ổn định của ledger `exportNames.frames`, `unity-export.ts:280`), không theo chỉ số trong sheet hay trong clip, và bảng action → `{ clip, travelPx }`. Chỉ nhân vật được đặt làm actor và phụ kiện của chúng mới có `_night.png`, để gói cũ có bảng màu đêm không đổi và không bị dừng vì nhân vật thiếu màu. Màu thiếu trong bảng đêm dừng xuất và nêu tên tài sản, khung, màu như T16D.
- Bản xem cảnh vẽ actor theo action đang chọn, có phụ kiện ở đúng lớp, cả ngày lẫn đêm. Không làm editor riêng cho điểm và hộp: đặt bằng script dựng hoặc Agent API; công cụ trong Xưởng Vẽ để sau nếu Owner cần.
- Script dựng `mistfen-actors.ts` (file mới trong `scripts/`): chép dự án nháp T16D, thêm NPC, sinh vật, phụ kiện, điểm, hộp, action, hai placement có `role`, cập nhật bảng màu đêm, ghi bản sao lưu và gói Unity nháp.

**Unity**
- `LumaSpritePackage.cs` đọc và kiểm các trường mới. Hiện bộ đọc bỏ qua trường lạ (`:498,550,633`), nên phải thêm vào cả phần đọc lẫn phần kiểm đường dẫn sheet đêm. Bộ nhập cắt sheet đêm của nhân vật, dựng prefab actor và đặt actor vào prefab bản đồ cùng chỗ với đạo cụ (`LumaTilemapBuilder.cs`), vì `MarshBoot` chỉ nạp prefab bản đồ. Nhập lại giữ GUID và local ID của sprite ngày, sprite đêm và prefab actor.
- `LumaActor.cs` (Runtime): phát clip theo khung từ dữ liệu gói, không dùng Animator, giống `LumaStateProp`. Lật theo quy ước hướng, đổi bản đêm theo `LumaNight`, giữ đúng khung khi đổi đêm. Gửi event đúng một lần mỗi khi khung bắt đầu, kể cả khi lặp, bị ngắt hay bỏ khung. Đặt phụ kiện ở điểm `hand` từng khung, `sortingOrder` thân ± 1 theo `front`.
- Hành vi NPC: Idle, đi dạo Walk trong `range` với tốc độ `travelPx / thời lượng clip`, E khi đứng gần thì quay về phía người chơi và phát Talk. Hành vi sinh vật: Move qua lại, React khi hộp `hit` của người chơi chạm hộp `hurt` của khung đang hiện, lần thứ ba thì Defeat.
- Đòn J: `integrations/unity/measure/export-data.ts` xuất thêm hộp đánh theo khung của clip Attack (số đo suy ra, không phải pixel), `MeasureSim` cho biết hộp đang bật và mã lượt vung để mỗi lượt chỉ trúng một lần. Kiểm va chạm ở từng bước mô phỏng, vì một khung hình có thể chạy nhiều bước (`MeasureView.cs:242-248`) và bỏ qua khung đánh ngắn.
- `MarshBoot` nối E với NPC gần nhất và J với sinh vật. Bảng phím trên màn hình thêm M (mưa) còn thiếu từ T16D. `run-marsh.ps1 -Actors`.
- Nếu Owner chọn bản đêm cho Ranger và Knight: `export-data.ts` xuất thêm sheet đêm từ cùng bảng màu, `MeasureView` đổi theo N. Ảnh này chỉ nằm trong bản chơi cục bộ.

## Thứ tự làm

1. **Plan và ảnh mẫu (phiên này).** Ba ảnh mẫu từ chữ, mỗi ảnh một NPC và một sinh vật. Codex review plan. **Dừng: Owner duyệt plan, chọn hướng và trả lời bảng "Owner cần chốt".**
2. **Hình tĩnh.** Concept riêng cho NPC, sinh vật và phụ kiện ở đúng tỷ lệ, master qua `sprite-pipeline`, sửa lưới, xem 1× cạnh Ranger trong cảnh Mistfen ngày và đêm (chỉ bản cục bộ có Ranger). **Dừng: Owner duyệt hình.**
3. **Chuyển động.** Key pose, preset mới, `animate.ts`, cổng nhiễu. Đặt điểm chân, điểm tay, hộp và `travelPx` ngay ở bước này, vì phép đo trượt chân cần chúng. Trang xem có từng clip ở 1× và phóng, quay phải và quay trái, cạnh Ranger, kèm số đo trượt chân. **Dừng: Owner duyệt chuyển động.**
4. **Studio (T16E1).** Dữ liệu, kiểm dữ liệu, thao tác khung, cảnh và phụ thuộc, dấu xuất, bản xem, gói Unity, script dựng. Codex review, kiểm lại bản sửa. Một commit.
5. **Unity (T16E2, xong 19/12/2026).** Bộ đọc và bộ nhập, `LumaActor`, hành vi NPC và sinh vật, hộp đòn J, bản chơi. Codex review, kiểm lại bản sửa. Một commit. **Dừng: Owner chơi thử.**
6. **Đóng.** Sửa theo góp ý, tài liệu, `scripts/asset-audit.ts`, một commit.

Bước 4 và 5 là hai hàng riêng trên BOARD khi bắt đầu làm.

## Kiểm chứng

1. **Đổi hướng:** ở mọi khung, pixel, điểm và hộp sau khi lật trong Unity khớp hàm lật của Studio, lệch 0 pixel. Phụ kiện lật cùng thân.
2. **Điểm gắn và lớp:** ở mọi khung, phụ kiện trong Unity khớp bản xem Studio lệch 0 pixel và đúng lớp trước/sau. Nhân đôi, xóa, đổi thứ tự khung (cả trong Xưởng Vẽ) và đổi canvas giữ điểm và hộp đúng khung, đúng vị trí.
3. **Trượt chân:** dùng điểm `footN`/`footF` có `contact`. Trong lúc chạm, vị trí chân tính theo tọa độ thế giới (không phải màn hình, để loại chuyển động camera) khi đi với tốc độ `travelPx / thời lượng` lệch không quá 1 px. Chỉ báo số đo.
4. **Hộp:** hộp theo khung khớp giữa Studio và Unity. Đòn J trúng đúng khung có hộp đánh, kể cả khi một khung hình chạy nhiều bước mô phỏng, không trúng ngoài tầm, mỗi lượt vung chỉ một lần, Defeat không nhận thêm đòn.
5. **Sự kiện:** ghi chuỗi (khung, event, thời điểm) qua nhiều vòng lặp, khi ngắt giữa clip, khi đổi đêm và khi bỏ khung, rồi so từng phần tử với chuỗi kỳ vọng tính từ dữ liệu clip: không thiếu, không lặp, đúng thứ tự. Đây là điều kiện T16G cần.
6. **Bản đêm:** mọi màu đục của actor và phụ kiện có trong bảng đêm, màu ấm không đổi. Đổi đêm giữa clip giữ đúng khung. Gói cũ có bảng màu đêm xuất ra byte giống trước.
7. **Giữ liên kết:** đổi pixel nhân vật, điểm, hộp, action, `role`, `range`, phụ kiện đều làm bản xuất cũ bị báo cũ. Đổi tên asset và tag, thay phiên bản, khôi phục bản sao lưu rồi nhập lại: test Unity so GUID và local ID của sprite ngày, sprite đêm, clip và prefab actor trước và sau.
8. **Không hỏng cái cũ:** chụp SHA dự án, bản sao lưu và gói xuất của các fixture hiện có trước khi sửa, rồi so sau khi sửa. Thêm fixture cảnh trộn: một nhân vật không `role` (điểm xuất hiện), một NPC, một sinh vật, và cảnh cũ chỉ có một nhân vật. `npm run typecheck`, `npm test` (hiện 445 đạt, 2 TODO), `npm run build`, `npm run test:studio-ui` (chạy lại ca mới với `--repeat-each`), `node scripts/asset-audit.ts`, `run-marsh.ps1 -Atmosphere` (27/27), hồi quy đầm lầy T16B, T15, T16A, Courtyard, Platformer.

## Giới hạn và ngoài phạm vi

- Không làm chiến đấu, máu, AI đuổi theo, hệ thoại nhiều nhánh hay nhiệm vụ. Khung thoại thật, chân dung và phông thuộc T16F; hiệu ứng và âm thanh bước chân thuộc T16G (T16E chỉ gửi event).
- Không ép sinh vật vào khung xương người, không dùng URP 2D Light, không đụng Production Defaults.
- Không làm công cụ đặt điểm và hộp trong Xưởng Vẽ trừ khi Owner yêu cầu.
- Ranger, Knight và Warrior không gửi cho agent tạo ảnh. Ảnh có Ranger và bản chơi không commit. Antigravity đang hết hạn mức ảnh; ảnh lỗi quota được ghi lại, không gọi lặp.
