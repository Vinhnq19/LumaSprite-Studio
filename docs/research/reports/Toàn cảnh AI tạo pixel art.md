# Rig 3D giữ nhất quán, model học vẽ lại pixel

*Báo cáo tổng hợp Track A cho LumaSprite Studio. Ngày tổng hợp: 2026-12-11. Nguồn: bốn bộ ghi chú nghiên cứu trong `docs/research/research_notes/Toàn cảnh AI tạo pixel art/`, cùng `docs/HANDOFF.md` và `docs/plans/quality-research-guide.md`.*

> **Quy ước nhãn bằng chứng** (dùng xuyên suốt báo cáo):
> **[NCC]** là tuyên bố của nhà cung cấp, kể cả các bài "top tool" do chính vendor viết.
> **[ĐL]** là bằng chứng độc lập: review bên thứ ba, bài báo, devlog có số đo, hoặc tài liệu cộng đồng đọc trực tiếp từ API.
> **[SL]** là suy luận của người viết báo cáo, chưa ai kiểm chứng.
> **[Preprint]** là bài arXiv chưa qua bình duyệt (chưa có venue).

> **Quyết định của chủ dự án sau báo cáo (2026-12-11):** bỏ mọi hướng dùng model sinh ảnh (kiến trúc 1 và các nhánh diffusion/video/LoRA; mặc định coi kiến trúc 2 — dịch vụ sinh ảnh thương mại — cũng nằm ngoài phạm vi). Dự án **chỉ dùng AI agent (Claude, Antigravity, Codex)** để tạo pixel. Hướng được chọn là **kiến trúc 3 (agent-authored stamps)**; kế hoạch thực hiện ở [agent-pixel-plan.md](../../plans/agent-pixel-plan.md). Phần còn lại của báo cáo giữ nguyên làm tư liệu.

Tính đến tháng 12/2026, **chưa có công cụ, model mở hay bài báo nào tạo được nhân vật side-view 64px có animation đạt chất lượng vẽ tay mà không cần họa sĩ sửa lại**. Trần thực tế của ngành như sau. Nhân vật và hướng xoay khá nhất quán. Chuyển động thì cứng, và mọi đầu ra vẫn phải dọn tay. Đó cũng đúng là chỗ LumaSprite đang kẹt.

Trên thị trường, cách làm chiếm ưu thế đều tách ba việc ra.

1. **Chuyển động và tư thế lấy từ một nguồn có "trí nhớ".** Nguồn đó có thể là skeleton, video model, hoặc model 3D.
2. **"Nét vẽ" do một model học (learned model) đảm nhận.**
3. **Lưới và palette được ép bằng một bước tất định.** Bước này gồm snap về lưới, dùng một palette chung cho mọi frame, và lọc nhấp nháy.

Pipeline hiện tại của LumaSprite đã có phần (1) và (3) rất mạnh. Nó chỉ thiếu phần (2). Lớp "vẽ" hiện nay là stamp ASCII do người viết, nên mỗi nhân vật mới tốn công vẽ lại từ đầu. Bằng chứng cũng cho thấy thước đo của dự án lệch hướng.

- **Gate số đo chỉ là điều kiện cần.** Tài liệu học thuật nhiều lần ghi nhận metric tự động xếp hạng ngược với mắt người.
- **Mắt người cũng không đồng thuận cao.** Giữa các họa sĩ chuyên nghiệp chấm pixel art, Kendall τ_b chỉ khoảng 0,46.
- **Giám khảo VLM chỉ đáng tin khi được hiệu chỉnh.** Phải chấm theo cặp, xáo vị trí và đối chiếu với xếp hạng của người.

Báo cáo đề xuất ba kiến trúc cho bake-off.

| Kiến trúc | Ánh xạ nhánh | Ý tưởng chính |
|---|---|---|
| 1. Rig-anchored redraw | C3 | Render Sculta ở scale nguyên đã biết, rồi một model Apache-2.0 (FLUX.2 klein 4B hoặc Qwen-Image-Edit-2511) vẽ lại ở denoise thấp, rồi thu gọn lưới theo pitch đã biết và khóa palette chung. |
| 2. Commercial skeleton-conditioned | C4 + C2 | PixelLab được cấp keypoint lấy từ rig, palette và frame neo. Retro Diffusion là nhánh thương mại thứ hai. |
| 3. Agent-authored stamps | C1 + C5 | Agent viết stamp qua MCP thay cho người, có một lớp ổn định thời gian (temporal) tất định và một giám khảo theo cặp đã hiệu chỉnh. |

Mỗi kiến trúc có một thí nghiệm đầu tiên làm được trong 0,5–1 ngày.

---

## 1. Ngành đã hội tụ về bốn chiến lược, nhưng không chiến lược nào vượt được "cần dọn tay"

### Thương mại: hai vendor có model pixel riêng, cả nhóm còn lại là bộ tạo animation

Khoảng mười sản phẩm còn hoạt động cuối 2026 chia thành ba nhóm.

| Nhóm | Sản phẩm | Ghi chú |
|---|---|---|
| Vendor có model pixel riêng | PixelLab, Retro Diffusion | Coi output đúng lưới ở 32–64px là mục tiêu thiết kế cốt lõi [SL] |
| Công cụ animation sprite | Ludo, AutoSprite, God Mode AI, Sprixen, SpriteCook, Sprite AI, SpriteLab | "Phong cách pixel" chủ yếu là một tùy chọn xuất |
| Nền tảng studio đa năng | Scenario, Layer.ai | |

Một bảng so sánh do Ludo viết ghi rằng **"MCP support has become standard"**. Bảng này nêu chín sản phẩm có MCP server chính thức, với giá từ $7,99 đến $29/tháng [NCC] ([Ludo](https://ludo.ai/compare/best-ai-sprite-generators)). Vì Ludo tự xếp mình hạng nhất, bảng giá có thể tin, còn thứ hạng thì không.

**PixelLab** có bề mặt API hợp nhất với bài toán của dự án.

- API REST v2 có các endpoint model riêng, như `create-image-pixflux`, `bitforge`, `pixen`, `generate-8-rotations-v3`, `animate-with-text-v3` và `animate-pixminimax` ([PixelLab llms.txt](https://api.pixellab.ai/v2/llms.txt)).
- **Đường skeleton:** `estimate-skeleton` trích keypoint. `animate-with-skeleton-v3` nhận chuỗi 3–15 pose, `color_image` làm palette, cùng các neo `custom_start_frame`/`end_frame`. Kích thước hỗ trợ là 16/32/64/128/256 [ĐL, repo nghiên cứu cộng đồng] ([Shilo/pixellab-pip](https://github.com/Shilo/pixellab-pip/blob/main/docs/pixellab/pixellab-skeleton-template-animation-research.md)).
- **Bộ dọn hậu kỳ riêng:** `correct_pixelart`, `reduce_colors(max_colors=16)` và `unzoom_image` ([PixelLab MCP](https://www.pixellab.ai/mcp)).
- Chế độ PixMiniMax xuất hiện từ 2026-10-05. Tên gợi ý PixelLab đã bọc một video model MiniMax, nhưng không nguồn nào xác nhận [SL].

**Retro Diffusion** có ba điểm đáng chú ý.

- Vendor nói model được huấn luyện trên tài sản có phép của "over 30 consenting pixel artists" [NCC] ([Gumroad](https://astropulse.gumroad.com/l/RetroDiffusion); [Medium](https://medium.com/curiouserinstitute/ai-art-profiles-cody-claus-retro-diffusion-8cb9f45e939a)).
- Có MCP host với 33 tool. Có style `rd_lite__platformer` giá **$0,05/ảnh** ([api-examples](https://github.com/Retro-Diffusion/api-examples)).
- Vendor tuyên bố animate "on the pixel grid itself, so every frame uses the same pixel size, the same outline and the same colours" [NCC] ([RD animation](https://retrodiffusion.ai/ai-pixel-art-animation-generator)).

Có một mâu thuẫn chưa giải quyết. Podcast năm 2024 mô tả RD là nhánh rẽ của Stable Diffusion, trong khi marketing về sau nói model "built from the ground up" ([Whiz Pill](https://whizpill.substack.com/p/whiz-pill-podcast-42-astro-pulse)).

**Ludo, Sprixen và Retro Diffusion low-poly** dùng đúng họ cách làm của LumaSprite: render nhiều hướng từ một model 3D. Ludo nói rõ "The style is drawn on top of the model, so changing it never changes the character underneath" [NCC] ([Ludo Directional Sprites](https://ludo.ai/features/directional-sprites)).

Bằng chứng độc lập về chất lượng rất mỏng. Bài test duy nhất có ngày cụ thể là RespawnStack chạy bản dùng thử PixelLab ngày 2026-10-22. Kết quả: **"8-direction characters came out clean and consistent, the walk cycle was stiff"** [ĐL] ([RespawnStack](https://respawnstack.com/tools/pixellab)). Cũng nguồn này tóm tắt các thread Reddit, nhưng đây là tóm tắt thứ cấp.

- PixelLab là công cụ pixel tốt nhất hiện có, nhưng "not production quality".
- Mọi sprite đều cần sửa tay.
- Chi tiết bị lệch giữa các hướng: áo choàng biến mất khi nhìn hướng đông bắc, ba lô tách khỏi người.

Cinevva tự thừa nhận "This guide has no measured animation-quality winner" ([Cinevva](https://app.cinevva.com/guides/ai-pixel-art-generators)).

**Kết luận về mảng thương mại** [SL]: ngay cả vendor pixel-native cũng phát hành endpoint dọn hậu kỳ (`correct_pixelart`, Pixel Fixer, Pixel Snapper). Điều đó nghĩa là output thô của họ vẫn đủ thường xuyên lệch lưới hoặc có pixel nhiễu để cần thêm một lượt dọn. Lượt dọn này chính là tầng LumaSprite đã có sẵn.

### Mã nguồn mở: base model đổi thế hệ, hậu kỳ lưới/palette đã chín, nhưng chưa ai ghép rig 3D với lớp vẽ học được

Cuối 2026, cộng đồng pixel-art đã bỏ SD1.5/SDXL. Các base model đang được dùng như sau.

| Base model | Giấy phép | Ghi chú |
|---|---|---|
| FLUX.2 [klein] 4B | Apache-2.0 | 8,4–9,2 GB VRAM theo bảng của BFL. Bản 9B dùng giấy phép **Non-Commercial** ([BFL](https://bfl.ai/blog/flux2-klein-towards-interactive-visual-intelligence)) |
| Z-Image Turbo | Apache-2.0 | |
| Qwen-Image / Qwen-Image-Edit-2511 | Apache-2.0 | |
| Krea 2 | Community License tùy chỉnh | Cần rà giấy phép ([krea-2](https://github.com/krea-ai/krea-2)) |

SpriteKiln chọn bản 4B **"because it is Apache-2.0 and has the pixel-art LoRA ecosystem"** ([SpriteKiln](https://github.com/brunocpf/spritekiln)).

Các LoRA sprite-sheet đáng chú ý nhất đều thuộc kiểu "edit": nhận ảnh nhân vật tham chiếu và trả ra một lưới frame. Hai ví dụ:

- `svntax-dev/pixel_spritesheet_4walk_small_lora_v1` (FLUX.2 klein base-4B, Apache-2.0, 32×32) ([HF](https://huggingface.co/svntax-dev/pixel_spritesheet_4walk_small_lora_v1)).
- Bản 32×48 combat trên Qwen-Image-Edit-2511 ([HF](https://huggingface.co/Leon1000/pixel_spritesheet_4walk_combat_32x48_v1)).

Tuy nhiên, **không LoRA nào được huấn luyện cho clip side-view 64×64**. Tất cả nhắm bố cục RPG top-down, và mọi tuyên bố chất lượng đều do chính tác giả đưa ra.

Mảng hậu kỳ thì đã chín. Có ba công cụ MIT trưởng thành.

| Công cụ | Điểm mạnh |
|---|---|
| **unfake.js / unfake-core** | Rust/WASM. Xử lý được lưới phân số và lưới "co giãn" ([unfake.js](https://github.com/jenissimo/unfake.js)) |
| **proper-pixel-art** | Dùng Canny + Hough. Với video, tính lưới và palette *một lần* trên các frame lấy mẫu nên "no flicker" ([proper-pixel-art](https://github.com/KennethJAllen/proper-pixel-art)) |
| **Sprite Fusion Pixel Snapper** | Có tùy chọn palette cố định ([Pixel Snapper](https://github.com/Hugo-Dz/spritefusion-pixel-snapper)) |

Chưa có benchmark so sánh độ chính xác giữa ba công cụ này. Node ComfyUI của envy-ai bổ sung một ý tưởng đáng học: **ước lượng một độ lệch OKLab L duy nhất cho cả batch** khi khớp vào palette cho trước, để "avoid per-frame color flicker" ([envy-ai refiner](https://github.com/envy-ai/ComfyUI-Krea2-Pixel-Art-Refiner)).

Về animation, đồng thuận năm 2026 của các pipeline mở là: **video model cho chuyển động, rồi vẽ lại hoặc downscale, rồi một lưới và một palette chung**. Lý do có số đo đi kèm. Nhóm pixel-video-sprites viết họ đã thử **"42 approaches with image models first... The single frames looked good, the motion never did. Image models have no memory across frames"** ([pixel-video-sprites](https://github.com/cueqzapper/pixel-video-sprites)). Pipeline của họ như sau:

- Wan 2.2 I2V A14B sinh 33 frame.
- Krea 2 Turbo kết hợp LoRA k2-pixel32 vẽ lại ở **denoise 0,4**.
- Lưới chính xác với một palette chung.
- Thời gian khoảng 2,1 phút cho 6 frame trên RTX 4090.

comfy-sprite-lab đo được bốn điều ([comfy-sprite-lab](https://github.com/themessie/comfy-sprite-lab)):

- Chọn seed tốt giảm một nửa độ trôi màu.
- Khâu chọn frame "matters as much as generating".
- Thu nhỏ trực tiếp ÷8 tốt hơn mọi biến thể pass pixel.
- k-centroid làm tối hình, vì một ô nửa outline nửa fill sẽ thuộc trọn về bên thắng.

Pipeline này còn cần "head lock": chép đầu ở tư thế đứng sang các frame bước chân.

**Khoảng trống quan trọng nhất cho LumaSprite:** ghi chú nguồn mở không tìm thấy dự án nào ghép một lớp vẽ *học được* với render depth/normal/pose từ rig 3D để ra sprite 64px thật. Hướng C3 của dự án vì vậy là một khoảng trống, chưa phải công cụ có sẵn [SL].

### Học thuật: ràng buộc lưới/palette nên nằm *trong* vòng khử nhiễu, và animation pixel vẫn là vùng mỏng

Dòng pixelization cổ điển là PIA 2012, rồi Deep Unsupervised Pixelization 2018, rồi MYOS (SIGGRAPH Asia 2022). Dòng này đã nhường chỗ cho các phương pháp đặt prior diffusion trước hoặc trong bước lượng tử hóa.

**SD-πXL** (SIGGRAPH Asia 2024, đã bình duyệt) dùng Gumbel-softmax trên palette kết hợp score distillation. Kết quả nằm đúng palette, nhưng phải tối ưu riêng từng ảnh, cần 24 GB VRAM, và không có animation ([arXiv 2410.06236](https://arxiv.org/abs/2410.06236)).

**PAPify** [Preprint, 29/11/2026] chiếu dự đoán trung gian lên lưới và palette cố định *trong lúc* khử nhiễu SD3.5/SDXL mà không cần huấn luyện. Kết quả:

- Tỉ lệ thắng 65,7% trước GPT-Image và 93,3% trước SD3.5 Medium.
- **Thắng 87,0% trước cách chiếu lên lưới sau khi đã sinh xong.**
- GPT-Image, FLUX và SD3.5 cho "độ phân giải biểu kiến" gần như giống nhau bất kể yêu cầu lưới bao nhiêu.
- Ngoại lệ: GPT-Image thắng PAPify ở bài pixelization 128×128.

([arXiv 2611.40102](https://arxiv.org/html/2611.40102)). Chưa xác nhận PAPify có công bố code.

**Voxify3D** (CVPR 2026, đã bình duyệt) là phép tương tự gần nhất với đường 3D sang pixel. Phương pháp kết hợp render orthographic, MYOS làm bộ tạo pixel art, và lượng tử palette 2–8 màu. Đạt **77,90% user preference**. Tác giả cho biết thu nhỏ render một cách ngây thơ làm texture mờ ([arXiv 2512.07834](https://arxiv.org/abs/2512.07834)). Đầu ra là voxel, không phải sprite.

**PixelOE** (Apache-2.0, tài liệu xám) mở rộng outline theo độ tương phản trước khi downscale. Phương pháp không cần học và nhắm thẳng lỗi "mất outline ở độ phân giải thấp" ([PixelOE](https://github.com/KohakuBlueleaf/PixelOE)).

Về animation, **Sprite Sheet Diffusion** [Preprint, CMU 2024/25] tinh chỉnh Animate Anyone với khoảng 150 mẫu sprite. Thất bại chính là **pose estimator hỏng trên tỉ lệ cường điệu của sprite** ([arXiv 2412.03685](https://arxiv.org/html/2412.03685v2)). Một review bên thứ ba nhận xét metric nhất quán của bài không thực sự ủng hộ kết luận ([Pith](https://pith.science/paper/2412.03685)). Lỗi pose này *không áp dụng* cho LumaSprite, vì pose lấy thẳng từ rig [SL].

**Alonso & Patow** [Preprint, 10/2026] sinh frame ở giữa hoặc ngoại suy frame cho sprite pixel. Phương pháp chỉ cần 280 bộ ba frame, giữ được cạnh 1px, palette đầu vào và alpha nhị phân, đạt FLIP khoảng 0,26–0,27 ([arXiv 2610.27253](https://arxiv.org/abs/2610.27253)). Chưa xác nhận có code.

Mảng LLM vẽ pixel tiến nhanh. **PixelBench (Zhang)** [Preprint, 11/2026] cho thấy các LLM mạnh nhất xuất palette cộng lưới chỉ số và **vượt cả downsampling khớp palette lẫn thuật toán pixelization chuyên dụng ở độ phân giải thấp** ([arXiv 2611.02540](https://arxiv.org/abs/2611.02540)). **PixelBench (Hong)** [Preprint, 11/2026] cho agent LLM gọi công cụ vẽ trên canvas tối đa 256×256 ([arXiv 2611.20628](https://arxiv.org/abs/2611.20628)). Đây là bằng chứng gián tiếp cho vai trò "agent làm họa sĩ" qua MCP của dự án [SL].

### Pipeline game thật: 3D mua tốc độ animation, không mua tay nghề từng pixel

**Dead Cells** vẫn là ca 3D sang pixel được ghi chép kỹ nhất (Game Developer, 2018) ([Dead Cells deep dive](https://www.gamedeveloper.com/production/art-design-deep-dive-using-a-3d-pipeline-for-2d-animation-in-i-dead-cells-i-)).

- **Kỹ thuật:** model 3D thô (nhân vật trong game chỉ cao khoảng 50px), render nhỏ không khử răng cưa, toon shader, kèm normal map.
- **Cách tạo animation:** key pose trước, frame nội suy chỉ thêm *trước hoặc sau* key, **không bao giờ làm in-between**.
- **Lợi ích:** tiết kiệm "hundreds of hours" nhờ tái sử dụng rig.
- **Giới hạn thừa nhận công khai:** không giải được pixel nhấp nháy. Sửa tay thì mất ý nghĩa nên họ chấp nhận. Mức chi tiết "disappointing", và tác giả nói sẽ "always will be" như vậy.

Eastward làm ngược lại: vẽ tay trước, 3D chỉ là lớp ánh sáng ([Game Developer](https://www.gamedeveloper.com/art/eastward-s-creators-share-insights-on-making-pixel-art-adventures)).

Các devlog Blender năm 2026 cho số đo cụ thể nhất (nguồn là vendor, nhưng có số liệu).

| Devlog | Vấn đề đo được | Cách sửa và kết quả |
|---|---|---|
| Spritewright ([devlog](https://rasterloom.itch.io/spritewright/devlog/1786597/how-spritewright-keeps-3d-to-pixel-art-sprites-from-turning-to-mush)) | Thu nhỏ thẳng một frame walk 64px cho **3.974 màu và 2.104 pixel bán trong suốt**. Walk 8 hướng có **6,5% pixel nhấp nháy** | Còn **0,19%** sau khi dùng một palette mỗi lần export, snap lưới và xóa đốm chỉ tồn tại một frame. Giới hạn còn lại: chi tiết mảnh hơn khoảng 1,5px đổi độ dày giữa các frame |
| Pixel Sprite Baker ([devlog](https://seo-tom.itch.io/pixel-sprite-baker/devlog/1825363/why-3d-to-pixel-art-sprites-shimmer-and-four-fixes)) | Lượng tử theo từng frame dùng **118 màu** cho một vòng 8 frame | Render tại chỗ (bỏ root motion), snap camera theo pixel nguyên, và lọc thời gian. Lọc này sửa 89/90 lần lật biên chỉ tồn tại một frame |

So với mục tiêu "thắng Warrior trong blind test", **LumaSprite đang nhắm cao hơn cả mức Dead Cells tự nhận** [SL].

---

## 2. Ma trận so sánh: generation, nhất quán, lưới/palette, bằng chứng, giấy phép, chi phí

| Hệ / phương pháp | Cách sinh ảnh | Giữ nhất quán frame/hướng | Lưới & palette | Bằng chứng chất lượng | Giấy phép / thương mại | API / MCP | Chi phí / phần cứng |
|---|---|---|---|---|---|---|---|
| **PixelLab** | Model in-house (pixflux, bitforge, pixen, Pro), base không công bố; PixMiniMax có thể dựa trên video model [SL] | Skeleton v3 + ảnh nhân vật làm neo danh tính; `custom_start_frame`/`end_frame`; template animation | `color_image`, `reduce_colors`, `correct_pixelart`, `unzoom_image` (tool riêng, không phải giới hạn N màu cứng) | [ĐL] 1 review: xoay 8 hướng sạch, walk cứng; cộng đồng: cần sửa tay, lệch giữa hướng | Người dùng sở hữu output; **cấm dùng output để train model khác** | MCP `api.pixellab.ai/mcp`, REST v2, SDK Python/JS, Aseprite | $12/$24/$50 mỗi tháng cho 2k/5k/10k gen; nhân vật 2 gen, walk 3 gen ([RespawnStack](https://respawnstack.com/tools/pixellab)); cloud |
| **Retro Diffusion** | Model riêng, huấn luyện trên dữ liệu có phép [NCC]; nguồn gốc SD còn mâu thuẫn | Animate "trên lưới pixel" từ sprite cho trước [NCC] | "1 px Grid-locked", "same palette frame to frame" [NCC]; tool Pixel Fixer | Không có review độc lập ở 64px | Output dùng thương mại; model không được phân phối lại | MCP host 33 tool, REST v2, `check_cost` miễn phí | RD Lite $0,05/ảnh; RD Pro $0,18 ([api-examples](https://github.com/Retro-Diffusion/api-examples)); cloud |
| **Ludo / Sprixen** | Video/animation model (Hydra, Forge Pixel); render 8 hướng từ một model 3D | Render từ 3D; tối đa 3 keyframe; "New Direction" | "Pixel Art export mode" [NCC] | Chưa có review độc lập | Ludo: "You own the assets" | MCP; xuất JSON cho Unity | Ludo $20/tháng; Sprixen chưa rõ |
| **God Mode AI** | Auto-rig (Spine/3D) + pixel model [NCC] | Auto-rig | Canvas xuống tới 16×16 [NCC] | Vendor tự thừa nhận "quality varies" | Có thương mại, nhưng gói $29/tháng **bắt chia sẻ công khai** mọi lần sinh | MCP, REST | $29/tháng ([God Mode facts](https://www.godmodeai.co/facts)) |
| **Scenario** | Host model bên thứ ba (có model animation của RD) | Theo model được host | Có Pixel Snapper | Không có | Chưa lấy được chính sách dữ liệu train | MCP | $15/tháng; train model riêng từ $45 |
| **FLUX.2 klein 4B + pixel LoRA** | Text-to-image và edit có ảnh tham chiếu | Không có trí nhớ giữa frame; neo bằng ảnh tham chiếu hoặc img2img | Hậu kỳ: snap + lượng tử | Chỉ tác giả LoRA tự đánh giá | **Apache-2.0** (4B); bản 9B Non-Commercial | Cục bộ (ComfyUI) | ~8–13 GB VRAM |
| **Qwen-Image-Edit-2511 + LoRA sheet** | Edit: "Keep the appearance the same" | Neo bằng ảnh tham chiếu; hàng hướng sau lưng hay mất chi tiết | Hậu kỳ | Chỉ tác giả tự đánh giá | Apache-2.0 | Cục bộ | GPU lớn |
| **Wan 2.2 I2V + pixel LoRA (pixel-video-sprites, SpriteKiln, comfy-sprite-lab)** | Video model sinh chuyển động, rồi vẽ lại hoặc downscale | Có tính liên tục thời gian của video; head lock; chọn frame | Một lưới + một palette chung; modal/k-centroid | [ĐL, repo] 4–12 frame ở ≤64px; walk nhìn thẳng yếu | Wan/Qwen Apache-2.0; nhánh Krea 2/MiniMax H3 vướng giấy phép | Cục bộ | RTX 4090 24 GB; SpriteKiln cần ~73 GB model |
| **unfake / proper-pixel-art / Pixel Snapper** | Không sinh; chỉ chuyển "pixel giả" thành lưới thật | proper-pixel-art: một lưới + palette cho cả video | Phát hiện pitch, lấy màu mode của từng ô, lượng tử | Chưa có benchmark so sánh | MIT | CLI / WASM / PyPI | CPU |
| **PAPify** [Preprint] | Khử nhiễu SD3.5/SDXL kèm chiếu lên lưới + palette trong vòng lặp | Từng ảnh đơn | Đúng lưới và palette theo cấu tạo | Thắng 65,7–93,3% (giám khảo VLM) | Code chưa xác nhận | — | GPU |
| **SD-πXL** (SIGGRAPH Asia 2024) | Score distillation + palette Gumbel-softmax | Từng ảnh đơn | Đúng palette theo cấu tạo | User study ở 32/48/64px | MIT | — | 24 GB; chậm |
| **MYOS / PixelOE** | Pixelization (MYOS học được; PixelOE theo luật) | Từng ảnh đơn | Kiểm soát kích thước ô; giữ outline | Voxify3D dùng MYOS trên render | MYOS "NOASSERTION"; PixelOE Apache-2.0 | Cục bộ | Nhẹ |
| **Alonso & Patow** [Preprint] | U-Net sinh in-between / ngoại suy frame | Từ hai frame cạnh nhau | Giữ palette và alpha nhị phân | FLIP ~0,26 trên 42 bộ ba | Code chưa xác nhận | — | Nhẹ (280 mẫu) |
| **LLM vẽ trực tiếp (PixelBench)** [Preprint] | Xuất palette + lưới chỉ số, hoặc gọi tool vẽ | Không có cơ chế riêng | Đúng lưới theo cấu tạo | Vượt pixelization ở độ phân giải thấp (Zhang) | Theo model | MCP của LumaSprite | Token API |
| **3D bake (Dead Cells, Spritewright, Pixel Sprite Baker, LumaSprite hiện tại)** | Render rig, toon shading | Rig là nguồn sự thật; render tại chỗ, snap camera | Một palette mỗi lần export, majority vote, lọc thời gian | Nhấp nháy 6,5% xuống 0,19% (vendor có số đo); Dead Cells thừa nhận mất chi tiết | Tùy công cụ | LumaSprite có 25 tool MCP | CPU |

**Đọc ma trận** [SL]. Mọi đường đi đều cần cùng một tầng cuối: lưới + palette chung + lọc thời gian + polish. Tầng này LumaSprite đã có và chỉ cần bổ sung thêm. Các đường đi khác nhau ở hai câu hỏi. Ai cung cấp chuyển động: rig, skeleton hay video? Ai cung cấp "nét vẽ": stamp, model học hay agent?

---

## 3. Bốn bài toán kỹ thuật, và mỗi họ phương pháp giải chúng thế nào

**Nhất quán giữa frame** có bốn chiến lược đang chạy trong sản phẩm thật.

1. **Sinh có điều kiện skeleton hoặc keypoint từ sprite tham chiếu** (PixelLab). Rủi ro là pose estimator hỏng trên tỉ lệ cường điệu của sprite, như Sprite Sheet Diffusion ghi nhận. LumaSprite tránh được rủi ro này nhờ rig [SL].
2. **Neo frame đầu cho text hoặc video animation** (PixelLab v3/PixMiniMax, Ludo keyframe, Wan I2V). Cách này cho chuyển động tự nhiên hơn. Bù lại, danh tính trôi theo thời gian và phải chọn frame thủ công.
3. **Render từ 3D** (Ludo, Sprixen, RD low-poly, Dead Cells, LumaSprite). Nhất quán hình học gần như tuyệt đối, nhưng dính "dấu hiệu render 3D": nhấp nháy, outline đều như máy, chuyển động kiểu tween, chi tiết dưới 2px bơi giữa các frame ([Pixel Sprite Baker](https://seo-tom.itch.io/pixel-sprite-baker/devlog/1825363/why-3d-to-pixel-art-sprites-shimmer-and-four-fixes)).
4. **Sinh khóa lưới từ sprite nguồn** (RD, mới chỉ là tuyên bố [NCC]).

Ở chiều ngược lại, sinh từng frame bằng image model độc lập (có hoặc không có ControlNet) **thất bại nhất quán**, theo cả pixel-video-sprites lẫn comfy-sprite-lab.

**Lưới pixel thật** cũng có ba cách đạt được.

- **Đúng theo cấu tạo:** render 3D ở scale nguyên, PAPify, SD-πXL, LLM xuất lưới chỉ số.
- **Phát hiện pitch rồi snap:** unfake, proper-pixel-art, Pixel Snapper.
- **Pitch đã biết rồi thu gọn:** comfy-sprite-lab sinh đúng 8× rồi ÷8.

Nếu model được điều kiện hóa bằng render rig ở scale nguyên đã biết (ví dụ 64px × 8 = 512px), **thì không cần phát hiện lưới**. Một phép thu gọn theo mode của từng ô với pitch đã biết vừa đơn giản vừa bền hơn [SL, dựa trên ghi chú nguồn mở]. Cần lưu ý PAPify cho thấy chiếu sau khi sinh thua chiếu trong vòng lặp (87,0%). Vì vậy thu gọn hậu kỳ là đủ để có lưới đúng, nhưng chưa chắc tối ưu về thẩm mỹ.

**Palette khóa** theo thực hành tốt năm 2026 gồm bốn điểm ([envy-ai](https://github.com/envy-ai/ComfyUI-Krea2-Pixel-Art-Refiner); [proper-pixel-art](https://github.com/KennethJAllen/proper-pixel-art)):

- Một palette chung cho toàn nhân vật, tính trên mọi frame, hướng và clip.
- Phân cụm OKLab.
- Lấy màu mode của từng ô thay vì trung bình. Trung bình ở biên sẽ đẻ ra màu mới, như biên vải/thép thành xám hồng.
- Một độ lệch L chung cho cả batch.

Palette lock OKLab của LumaSprite đã ngang mức này. Điều nên thêm là độ lệch L chung cho cả batch [SL]. Riêng về hue shift: Slynyrd khuyên ramp phải dịch hue và màu giữa ramp bão hòa nhất. Một ramp toon chỉ làm tối màu gốc là "straight ramp" ([Slynyrd](https://www.slynyrd.com/blog/2018/1/10/pixelblog-1-color-palettes)).

**Chất lượng "vẽ tay"** là bài toán *chưa* phương pháp tự động nào giải được với bằng chứng độc lập. Mọi đường đi hoặc dựa vào sửa tay (Dead Cells chấp nhận thua, PixelLab cần cleanup), hoặc dựa vào lớp do người viết (stamp của LumaSprite, head lock của comfy-sprite-lab). Ứng viên học được gần nhất là model vẽ lại ở denoise thấp có LoRA pixel, và agent LLM vẽ trực tiếp. Cả hai đều chưa được kiểm chứng ở 64px có animation.

---

## 4. Đo chất lượng: gate là bộ lọc rác, preference theo cặp mới là thước nghiệm thu

### Metric tự động lệch khỏi mắt người, có bằng chứng lặp lại

Có ít nhất ba bài ghi nhận metric tự động không theo kịp mắt người.

- **SD-πXL** (bình duyệt) ghi nhận *"discrepancy between the perceptual study and the quantitative metrics"*. Metric tự động xếp VectorFusion cao, trong khi 90,4% người chấm xếp nó hạng chót về độ trung thực ([arXiv HTML](https://arxiv.org/html/2410.06236v1)).
- **PAPify** [Preprint] bỏ CLIPScore vì metric này gần như không phân biệt được các phương pháp ([arXiv](https://arxiv.org/html/2611.40102)).
- Các bài sprite còn lại dùng SSIM/PSNR/LPIPS, FID, CLIP hoặc FLIP. Không bài nào chứng minh các metric này tương quan với sở thích thẩm mỹ pixel art.

**Chưa có bộ chấm điểm thẩm mỹ pixel-art học được (kiểu NIMA) nào đã qua bình duyệt.** Cũng chưa có metric thời gian dành riêng cho sprite, ngoài FLIP trên từng frame. Những gì đo được tự động đáng tin nhất vẫn là các chỉ số vệ sinh do devlog công bố: số màu, pixel bán trong suốt, % pixel nhấp nháy, số lần lật biên chỉ tồn tại một frame.

Hàm ý cho LumaSprite [SL]: **gate v1–v4 pass mà blind test thua là kết quả đúng như tài liệu dự báo, không phải lỗi cài đặt.** Gate kiểm tra điều kiện cần. Nó không đo được sở thích.

### Giám khảo VLM chỉ đạt mức người khi được hiệu chỉnh, và tự chấm chưa từng được kiểm chứng

**PixelBench (Hong)** [Preprint] là phương pháp áp dụng được trực tiếp nhất ([arXiv HTML](https://arxiv.org/html/2611.20628)).

- 10 người chấm có nền tảng mỹ thuật chuyên nghiệp xếp hạng 1.200 tác phẩm.
- Đồng thuận giữa người với người chỉ ở mức **τ_b = 0,459**.
- Giám khảo VLM, *sau khi prompt đã được hiệu chỉnh nhiều vòng*, đạt τ_b leave-one-out **0,554**. Con số này nằm trong khoảng của người (0,465–0,649) và cao hơn ba người chấm.
- Bảng xếp hạng cấp model đạt Spearman ρ = 0,958.
- Chính giám khảo đó chấm hai lần chỉ đồng ý τ_b 0,748, và **đảo ngược hẳn thứ tự ở 9,7% số cặp**.
- Claude Opus 5 là một trong ba model giám khảo được so sánh.

**Visual Aesthetic Benchmark** (ICML 2026, bình duyệt) thì bi quan hơn ([ICML](https://icml.cc/virtual/2026/68543)).

- Model tốt nhất trong 20 MLLM và 6 reward model chỉ chọn đúng cả ảnh đẹp nhất lẫn xấu nhất qua ba hoán vị thứ tự ở **26,5%** task.
- Model nhạy mạnh với vị trí ảnh.
- Tranh minh họa là miền khó nhất.

Chưa bài nào kiểm chứng việc *model sinh tự chấm output của chính nó*. Điểm tự chấm lạc quan 3,79/5 của Claude khớp với các phát hiện này [SL].

### Giao thức đề xuất cho dự án

Kết hợp các bằng chứng trên [SL], giao thức gồm ba tầng.

**Tầng một: ràng buộc cứng làm gate.** Gồm lưới, palette, alpha, % nhấp nháy, lật biên một frame, và có hue shift trong mỗi ramp.

**Tầng hai: preference theo cặp 2AFC.**

- Xáo vị trí ngẫu nhiên, và **chấm cả hai thứ tự** cho mỗi cặp để triệt thiên lệch vị trí.
- Trộn tham chiếu *cùng phong cách nhưng khác nhân vật*.
- Có ít nhất 3 người chấm.
- Báo cáo tỉ lệ thắng kèm khoảng tin cậy.

Một phép tính đơn giản cho thấy quy mô cần thiết: muốn ước lượng tỉ lệ thắng quanh 50% với sai số ±10% ở mức tin cậy 95%, cần khoảng **96 phán quyết** (1,96·√(0,25/n) ≈ 0,1). Một blind test 6 tiêu chí với một người chấm như `blind-a84ad1d` là tín hiệu rất nhiễu.

**Tầng ba: giám khảo VLM theo cặp, hiệu chỉnh trên tập người đã chấm.** Ngưỡng "≥ 80% đồng ý" trong `quality-research-guide.md` nhiều khả năng *không đạt được ngay cả giữa hai người*. Tiêu chí hợp lý hơn là: **mức đồng ý giữa VLM và chủ dự án không thấp hơn mức đồng ý giữa hai người chấm.** Đây chính là logic leave-one-out của PixelBench.

Cuối cùng, nên tính tương quan của từng metric gate (darkShare, raggedness, IoU run…) với thắng/thua theo cặp, sau khi đã có đủ khoảng 100 phán quyết. Metric nào không tương quan thì giữ lại làm gate vệ sinh, hoặc bỏ đi.

---

## 5. Năm trận thua trong blind test ứng với năm luật tay nghề đã được ghi chép

Blind test `a84ad1d` cho kết quả Warrior thắng về silhouette, outline, màu, khối/đổ bóng và chuyển động. Knight chỉ thắng "cảm giác vẽ tay". Mỗi trận thua ứng với một luật mà họa sĩ pixel đã viết ra. Phần lớn các luật này đo được bằng proxy.

| Tiêu chí thua (số đo hiện tại) | Luật tay nghề | Dấu hiệu "máy làm" tương ứng | Kiến trúc 1 (redraw) | Kiến trúc 2 (thương mại) | Kiến trúc 3 (agent stamp) |
|---|---|---|---|---|---|
| **Silhouette** (raggedness idle 7,91 so với 4,51; fill 0,47 so với 0,66) | Silhouette trước tiên: tô kín bằng một tông phẳng, đặt đặc điểm nhận diện vào silhouette ([the-pixel.art](https://the-pixel.art/articles/pixel-art-character-design/)); ở kích thước nhỏ, khối màu định nghĩa hình tốt hơn nét ([Derek Yu](https://www.derekyu.com/makegames/pixelart.html)) | Silhouette bận rộn do chi tiết hình học 3D | Trung bình: model có thể gộp khối, nhưng denoise thấp giữ nguyên hình rig | Trung bình: model pixel-native học được silhouette gọn [SL] | Tốt nếu agent sửa theo metric fill/raggedness, vì đây là thứ đo được |
| **Outline** | Selective outline: viền sáng hơn ở phía có sáng, viền đen thuần làm cắt khúc cơ thể; không khử răng cưa mặt ngoài ([Derek Yu](https://www.derekyu.com/makegames/pixelart.html)) | Outline tự động đều đặn; outline tĩnh bị rung giữa các frame | Tốt: LoRA pixel học selout từ dữ liệu [SL]; vẫn giữ selout luật hiện có | Có `correct_pixelart` nhưng chưa có bằng chứng về selout | Trung bình: có thể sinh selout từ hướng sáng (logic cạnh lồi của [Holland](https://davidholland.netlify.app/articles/3d-pixel-art-rendering)) |
| **Màu** (gap analysis: thiếu khối tối làm điểm neo) | Ramp dịch hue, màu giữa bão hòa nhất ([Slynyrd](https://www.slynyrd.com/blog/2018/1/10/pixelblog-1-color-palettes)); ít màu, tương phản mạnh | Màu thừa không ai chọn; "straight ramp" | Palette do dự án khóa, nên giữ được những gì gate v4 đã cải thiện | Palette qua `color_image`; khó ép khoảng trống value | Tốt: là quy tắc tất định, có thể đặt thành ràng buộc cứng khi sinh palette |
| **Khối / đổ bóng** | Không pillow shading; một hướng sáng duy nhất; giảm số màu ([Derek Yu, Common Mistakes](https://www.derekyu.com/makegames/pixelart2.html)); không để dải màu song song đều nhau (banding) | Toon render tránh được pillow shading nhưng phẳng; cuirass phẳng | **Mạnh nhất**: đây chính là "nét vẽ" mà model học bổ sung [SL] | Mạnh nếu model đủ tốt, nhưng mới chỉ là tuyên bố [NCC] | Phụ thuộc năng lực vẽ của agent, chưa có bằng chứng ở 64px |
| **Chuyển động** (độ lệch tâm khi chạy 2,9 so với 1,7 px/frame; IoU 0,50 so với 0,62; smear dạng tấm đặc) | Key pose trước, không làm in-between ([Dead Cells](https://www.gamedeveloper.com/production/art-design-deep-dive-using-a-3d-pipeline-for-2d-animation-in-i-dead-cells-i-)); smear ít, nhanh, theo đường cung, có chuyển màu bên trong; giữ pose anticipation/impact; cường điệu ([Slynyrd](https://slynyrd.com/blog/2018/9/8/pixelblog-9-melee-attacks)); nhún 1px khi chạy, đầu giữ độ cao ([Pixel Asset Lab](https://pikanim.com/learn/how-to-make-a-pixel-art-walk-cycle)) | Chuyển động kiểu tween; nhấp nháy; chi tiết dưới 2px bơi | Không sửa được timing (vẫn là chuyển động của rig); sửa được nhấp nháy qua palette chung và lọc thời gian | Walk "stiff" theo review độc lập; skeleton từ rig giúp giữ timing | Timing là dữ liệu rig, sửa tất định được (giữ khung, nhún 1px, smear dạng cung) |
| **Cảm giác vẽ tay** (Knight thắng) | Đến từ stamp ASCII | — | Thay stamp bằng model, có thể mất lợi thế này | Thay bằng model vendor | Giữ cơ chế stamp, đổi người viết thành agent |

**Đọc bảng** [SL]. Chuyển động là trận thua *không kiến trúc sinh ảnh nào tự sửa được*. Nó nằm ở timing và pose của rig: key pose, khung giữ, đường cung smear, nhún 1px. Phần này nên làm song song và tất định, bất kể kiến trúc nào thắng bake-off. Ngược lại, khối/đổ bóng và outline là chỗ một lớp vẽ học được có lợi thế rõ nhất so với luật. Ngoài ra, giới hạn "chi tiết mảnh hơn ~1,5px đổi độ dày giữa frame" của Spritewright rơi đúng vào kiếm, ngón tay, chùm lông mũ và thắt lưng ở 64px. Đó chính là những chỗ stamp đang gánh. Ở mọi kiến trúc, nên giữ một lớp "part lock" cho chi tiết dưới 2px, kiểu head lock của comfy-sprite-lab.

---

## 6. Ba kiến trúc cho bake-off, mỗi cái có một thí nghiệm rẻ trong một ngày

Ba kiến trúc được chọn để *phủ ba giả thuyết khác nhau* về nguồn gốc của "nét vẽ": model mở cục bộ, model thương mại, hoặc agent LLM. Cả ba dùng chung chuyển động từ rig Sculta và chung tầng hậu kỳ tất định. Hai nhánh C1 và C5 trong guide được gộp vào kiến trúc 3. Nhánh C2 "diffusion thuần" và đường video model được đặt làm dự phòng, lý do ở cuối mục.

### Kiến trúc 1, "Rig-anchored redraw" (C3): rig lo pose và danh tính, model Apache-2.0 lo nét vẽ

**Lý do chọn.** Đây là khoảng trống mà nguồn mở chưa ai lấp, và nó nhắm thẳng vào trận thua về khối và outline. Bằng chứng chống lại "sinh từng frame" không áp dụng ở đây [SL]. Lý do pixel-video-sprites thất bại là "image models have no memory across frames". Ở kiến trúc này, trí nhớ nằm trong render rig, còn model chỉ vẽ lại ở denoise thấp. Đây cũng là cách pixel-video-sprites dùng Krea + k2-pixel ở denoise 0,4 để "keeps the pose". Kiến trúc giữ 20% trọng số nhất quán nhờ rig và 10% tái sử dụng code (rasterizer, palette lock, pixel-polish, gate). Nó cũng bỏ được stamp, là nguồn chi phí lớn nhất cho mỗi nhân vật mới.

**Thành phần cụ thể.**

1. **Render Sculta** ở 512px (8 × 64), in-place (bỏ root motion), camera snap. Xuất màu phẳng, depth và normal.
2. **Model vẽ lại**, dùng img2img hoặc edit có ảnh tham chiếu là frame idle đã duyệt:
   - **FLUX.2 [klein] 4B Base** (Apache-2.0) với **Limbicnation/pixel-art-lora** (Apache-2.0, huấn luyện trên 1.010 ảnh CC0) ([HF](https://huggingface.co/limbicnation/pixel-art-lora)).
   - Phương án B: **Qwen-Image-Edit-2511** (Apache-2.0), prompt kiểu "keep the appearance the same".
   - Để quét tham số nhanh: **Z-Image Turbo** với LoRA "Pixel Art Style" ([Comfy hub](https://comfy.org/hub/models/local/pixel-art-style-z-image-turbo/)).
   - Lưu ý svntax khuyên dùng bản Base, không dùng bản distilled, vì bản distilled "ruins the quality of the pixels and the consistency".
3. **Thu gọn theo pitch đã biết:** lấy màu mode của từng ô 8×8, tránh k-centroid vì nó làm tối. Dự phòng bằng proper-pixel-art (MIT).
4. **Palette:** OKLab lock hiện có, cộng độ lệch L chung cho cả batch.
5. **Lớp temporal:** một palette cho cả nhân vật, lọc lật biên chỉ tồn tại một frame, part lock cho chi tiết dưới 2px.
6. **Hậu kỳ:** `pixel-polish.ts` (selout, dọn cluster), rồi gate v1–v4.
7. **Nâng cấp tùy chọn về sau:** chiếu lên lưới và palette trong vòng khử nhiễu kiểu PAPify, nếu code được công bố.

**Rủi ro.** Đánh đổi denoise là rủi ro trung tâm.

- Denoise thấp giữ nguyên "dấu hiệu render 3D".
- Denoise cao làm trôi danh tính và pose giữa các frame.

Ngoài ra còn bốn rủi ro khác.

- Các LoRA hiện có được huấn luyện cho top-down 32px. Có thể cần LoRA riêng, và khi đó vướng bài toán dữ liệu (xem mục 7).
- VRAM của máy chủ dự án chưa xác định. Bản 4B cần khoảng 8,4–9,2 GB theo BFL, có nguồn nói khoảng 13 GB.
- **Chưa có nguồn nào thử đúng cấu hình này ở 64px với 8 frame.**
- Có thể mất lợi thế "cảm giác vẽ tay" mà stamp đang mang lại.

**Thí nghiệm rẻ đầu tiên (1 ngày).**

- **Đầu vào:** các frame Knight idle, run và attack của `c200146`, render ở 512px.
- **Lưới thử:** denoise {0,25; 0,35; 0,45} × 3 seed × 2 model (klein 4B Base + LoRA, và Qwen-Image-Edit-2511). Thu gọn ÷8 theo mode, rồi dùng palette chung.
- **Đo:** % nhấp nháy, IoU silhouette so với render rig, số màu, và 2AFC với Knight hiện tại và với Warrior (chủ dự án cộng giám khảo VLM, chấm cả hai thứ tự).
- **Ngưỡng tiếp tục** [SL]: thắng Knight hiện tại ≥ 60% số cặp *và* nhấp nháy ≤ 0,5%.

### Kiến trúc 2, "Commercial skeleton-conditioned" (C4 + C2): PixelLab với keypoint từ rig, Retro Diffusion làm nhánh đối chứng

**Lý do chọn.** Kiến trúc này vừa là mốc trên (C4) vừa là ứng viên "mua thay vì xây" thật sự. Bề mặt API của PixelLab khớp với bài toán:

- Side view ở 64px.
- Skeleton tùy chỉnh 3–15 frame.
- Palette qua `color_image`.
- Neo frame đầu và cuối.
- MCP chạy được ngay với Claude.

Điểm yếu lớn nhất của đường skeleton là pose estimator hỏng trên sprite. Kiến trúc này loại bỏ điểm yếu đó bằng cách **đưa keypoint chiếu từ khớp rig Sculta vào thay cho `estimate-skeleton`** [SL]. Chi phí cho mỗi nhân vật mới thấp nhất trong ba kiến trúc: khoảng 2 gen cho nhân vật, 3 gen cho walk, trên gói $12–50/tháng.

**Thành phần cụ thể.**

1. PixelLab REST v2 hoặc MCP:
   - `create_character` ở side view 64px.
   - `animate_with_skeleton_v3`, dùng keypoint từ rig và `color_image` là palette Knight.
   - `custom_start_frame` lấy idle đã duyệt.
   - `reduce_colors` và `correct_pixelart`.
2. Lớp temporal và `pixel-polish.ts` của LumaSprite.
3. Gate.
4. Nhánh đối chứng: Retro Diffusion `rd_lite__platformer` cộng model animation và Pixel Fixer, qua MCP 33 tool ([api-examples](https://github.com/Retro-Diffusion/api-examples)).

**Rủi ro.**

- **Hầu hết tuyên bố về chất lượng là [NCC].** Bằng chứng độc lập duy nhất nói walk bị cứng.
- Model đóng, base model không công bố. Phụ thuộc mạng và giá cả của vendor, đi ngược mục tiêu "ứng dụng cục bộ".
- Điều khoản PixelLab **cấm dùng output để huấn luyện model khác**, nên không thể dùng nó để sinh dữ liệu train LoRA cho kiến trúc 1.
- Định dạng keypoint của PixelLab phải ánh xạ từ khớp Sculta. Chưa rõ có khớp khuỷu hay không.
- Canvas cố định 16/32/64/128.
- Không được tải pixel của Warrior (tài sản có bản quyền) lên dịch vụ ngoài.

**Thí nghiệm rẻ đầu tiên (nửa ngày, dưới khoảng $25).**

- **Chạy cùng brief Knight** cho idle, run và attack qua PixelLab MCP theo hai cách: (a) template animation có sẵn, (b) keypoint xuất từ rig.
- **Chạy brief đó qua Retro Diffusion.**
- **Đưa cả ba bộ output** qua gate và cùng một bộ 2AFC với kiến trúc 1.
- **Ghi lại** số phút sửa tay cho mỗi clip.

Kết quả này đặt mốc trần thương mại cho quyết định build hay buy.

### Kiến trúc 3, "Agent-authored stamps" (C1 + C5): giữ cơ chế đã thắng "cảm giác vẽ tay", đổi người viết thành agent

**Lý do chọn.** Blind test cho thấy thứ duy nhất Knight thắng là "cảm giác vẽ tay", và nó đến từ stamp. Vấn đề không phải stamp kém. Vấn đề là stamp không mở rộng được. Kiến trúc này kiểm tra giả thuyết rẻ nhất: **agent LLM có viết được stamp cho một nhân vật mới qua 25 tool MCP sẵn có không?** Có hai bằng chứng gián tiếp ủng hộ:

- PixelBench (Zhang) [Preprint]: LLM mạnh vượt pixelization chuyên dụng ở độ phân giải thấp.
- PixelBench (Hong) [Preprint]: agent gọi công cụ vẽ được pixel art mà người chuyên nghiệp xếp hạng được.

Kiến trúc tái sử dụng gần 100% code. Nó không có model ảnh nên rủi ro giấy phép bằng không. Nó còn trả lời luôn RQ1 (trần của pipeline) và RQ4 (vai trò agent). Nếu agent không vượt được Knight do người viết stamp, đó chính là trần của kiến trúc hiện tại.

**Thành phần cụ thể.**

1. **Rig Sculta** với timing tất định theo luật tay nghề: key pose trước, giữ anticipation/impact, nhún 1px, đầu giữ độ cao, smear dạng cung mảnh có chuyển màu bên trong.
2. **Raster, toon và palette.** Palette dùng ramp có hue shift bắt buộc và khoảng trống value như gap analysis.
3. **Agent (Claude) viết stamp hoặc cluster** từ brief nhân vật, qua `get_pixels`/`draw_pixels`/`lint_craft`, có metric tham chiếu đi kèm.
4. **Lớp temporal tất định.**
5. **Giám khảo VLM theo cặp** đã hiệu chỉnh theo giao thức mục 4, làm vòng lặp nhanh trong lúc agent sửa.
6. **2AFC của người** để nghiệm thu.

**Rủi ro.**

- VAB cho thấy MLLM đánh giá thẩm mỹ kém, nên agent sửa theo giám khảo VLM có thể leo nhầm đồi (Goodhart).
- Chi phí token và thời gian của agent cho khoảng 300 hàng pixel stamp chưa biết.
- Trần của kiến trúc này chính là trần của pipeline hiện tại, kể cả khi stamp tốt.
- Chuyển động vẫn là chuyển động của rig.

**Thí nghiệm rẻ đầu tiên (1 ngày).**

- **Đề bài cho agent:** viết stamp cho một nhân vật *không mặc giáp* (brief thứ ba trong guide) trong ngân sách cố định 2 giờ hoặc N token. Một lựa chọn khác là làm lại Halberdier, đang kẹt về palette.
- **Chạy song song C1 của guide:** chủ dự án vẽ tay 1 frame idle mục tiêu để đo % pixel mà pipeline không tái tạo được.
- **So sánh 2AFC** với Knight có stamp do người viết.

### Điểm kỳ vọng theo ma trận quyết định (prior, không phải kết quả)

Bảng dưới là phỏng đoán [SL] trên thang 1–5. Mục đích là để khóa trọng số *trước* khi thấy dữ liệu, như guide yêu cầu. Bake-off phải thay toàn bộ các con số này.

| Tiêu chí (trọng số) | KT1 Rig-anchored redraw | KT2 PixelLab + keypoint rig | KT3 Agent-authored stamps |
|---|---|---|---|
| Tỉ lệ thắng blind test (35%) | 3 | 3,5 | 2 |
| Chi phí mỗi nhân vật mới (25%) | 4 (vẫn cần rig) | 5 | 3 |
| Nhất quán frame/hướng (20%) | 4 | 3 | 5 |
| Giấy phép / an toàn thương mại (10%) | 5 | 3 | 5 |
| Tái sử dụng code (10%) | 4 | 2 | 5 |
| **Tổng có trọng số** | **3,75** | **3,58** | **3,45** |

Chênh lệch giữa ba kiến trúc nhỏ hơn độ bất định của từng ô. Đó chính là lý do cần bake-off thay vì quyết định trên giấy.

### Vì sao không chọn video model hay diffusion thuần

**Đường video** gồm Wan 2.2 I2V + `styly-agents/Wan2-2-pixel-animate` (Apache-2.0) ([HF](https://huggingface.co/styly-agents/Wan2-2-pixel-animate)), hoặc LTX-2.5. Đây là đồng thuận của nguồn mở. Tuy nhiên có bốn lý do để chỉ giữ nó làm dự phòng.

- Cần GPU khoảng 24 GB.
- Chuyển động do video model tạo ra *thay vì* rig. Điều này bỏ mất tài sản lớn nhất của dự án.
- Kết quả công bố chỉ ở mức 4–12 frame. Bản thân pipeline ghi nhận "legs only shuffle" khi dùng speed LoRA.
- Nhánh chất lượng cao nhất (MiniMax H3) **loại trừ Mỹ, EU, Anh và Hàn Quốc** khỏi giấy phép ([NYU Shanghai RITS](https://rits.shanghai.nyu.edu/ai/minimax-ships-h3-weights-with-the-us-and-eu-excluded/)).

**Diffusion thuần text-to-sprite** (C2 không có rig) bị bằng chứng nhấp nháy loại khỏi vòng đầu.

Nếu cả ba kiến trúc đều thua ở tiêu chí chuyển động, đường video là ứng viên vòng hai.

---

## 7. Giấy phép quyết định model nào được ship, và Steam sẽ buộc khách hàng công bố

**Model và công cụ an toàn cho sản phẩm thương mại** (theo license đã kiểm trên model card hoặc README):

- FLUX.2 [klein] **4B** (Apache-2.0).
- Z-Image Turbo, họ Qwen-Image, Qwen-Image-Edit-2511, Wan 2.2 (Apache-2.0).
- Các LoRA Apache-2.0 của svntax-dev và Limbicnation.
- unfake, proper-pixel-art, Pixel Snapper (MIT).
- PixelOE (Apache-2.0).
- SD-πXL (MIT).

**Bẫy cụ thể** cần tránh:

| Bẫy | Vấn đề |
|---|---|
| FLUX.2 klein **9B** | FLUX.2-dev Non-Commercial License ([BFL](https://bfl.ai/blog/flux2-klein-towards-interactive-visual-intelligence)) |
| LoRA `Mystic07/flux-lora-spritesheet` | Kế thừa license phi thương mại ([HF](https://huggingface.co/Mystic07/flux-lora-spritesheet)) |
| Các LoRA FLUX.1-dev đời cũ | Base FLUX.1-dev là phi thương mại, dù card LoRA ghi Apache |
| Krea 2 | Community License riêng, bán giấy phép thương mại riêng ([krea-2](https://github.com/krea-ai/krea-2)) |
| MiniMax H3 | Loại trừ Mỹ/EU/Anh/Hàn; giấy phép thương mại "from $5,000 / month" ([Comfy](https://comfy.org/minimax/license)) |
| MYOS | Trường license "NOASSERTION" ([GitHub](https://github.com/WuZongWei6/Pixelization)) |

Một số giấy phép *chưa xác minh*: LoRA k2-pixel, REDMOND Qwen, SpriteForge, và LoRA Wan side-view trên Civitai.

**Về dữ liệu huấn luyện,** nếu kiến trúc 1 cần LoRA riêng:

- Phần lớn dataset sprite nghiên cứu lấy từ LPC, với giấy phép **CC-BY-SA 3.0 / GPL 3.0 (share-alike)** ([TinyHero](https://github.com/AgaMiko/pixel_character_generator)).
- Việc weight model có bị coi là tác phẩm phái sinh hay không vẫn chưa ngã ngũ, cần hỏi luật sư [SL].
- Output PixelLab không được dùng để train.
- Warrior-V1.3 là tài sản có bản quyền, nên chỉ được dùng số đo trích xuất.

Con đường sạch nhất [SL] là huấn luyện trên render rig của chính dự án, cộng các sprite do chủ dự án hoặc agent làm. Có thể thêm dữ liệu CC0 kiểu bộ của Limbicnation.

**Về vendor,** điều khoản output khác nhau:

| Vendor | Điều khoản output |
|---|---|
| PixelLab | Bạn sở hữu output, nhưng không được dùng output để train model khác ([RespawnStack](https://respawnstack.com/tools/pixellab)) |
| Ludo | "You own the assets you generate" |
| God Mode AI | Gói $29/tháng **bắt buộc chia sẻ công khai** mọi lần sinh ([God Mode](https://www.godmodeai.co/facts)) |
| Retro Diffusion | Lập trường về nguồn gốc dữ liệu sạch nhất (huấn luyện có đồng ý), nhưng đây vẫn là [NCC] |

**Steam.** Bản viết lại tháng 1/2026 của mẫu công bố AI tập trung vào nội dung AI "consumed by players" (art, âm thanh, cốt truyện, asset cửa hàng). Nó tách hai loại: nội dung sinh trước, và nội dung sinh trực tiếp lúc chơi ([PC Gamer](https://www.pcgamer.com/software/ai/steam-updates-ai-disclosure-form-to-specify-that-its-focused-on-ai-generated-content-that-is-consumed-by-players-not-efficiency-tools-used-behind-the-scenes/)). Sprite do LumaSprite tạo bằng model sinh ảnh (kiến trúc 1 và 2) là nội dung sinh trước, người chơi nhìn thấy. **Game dùng chúng gần như chắc chắn phải công bố** [SL].

Có một hệ quả định vị sản phẩm đáng xem xét [SL, cần xác minh]. Kiến trúc 3 không dùng model sinh ảnh, mà dùng rig do người tạo, luật tất định, và agent LLM đặt pixel qua tool. Nó *có thể* rơi vào vùng xám thay vì chắc chắn phải công bố. Tuy vậy, việc LLM đặt pixel rất có thể vẫn bị coi là "AI-generated content". Trang Steamworks gốc chưa lấy được, nên kết luận này chưa dùng được làm cam kết với khách hàng.

Bối cảnh thị trường làm việc tránh "dấu hiệu AI" trở thành yêu cầu cứng. GDC 2026 cho thấy **52%** nhà phát triển coi gen-AI có tác động tiêu cực, tăng từ 30% năm trước. Một báo cáo cuối 2026 ghi **55%** ([GDC](https://gdconf.com/article/gdc-2026-state-of-the-game-industry-reveals-impact-of-layoffs-generative-ai-and-more/); [80.lv](https://80.lv/articles/gdc-2026-survey-55-of-developers-consider-ai-s-impact-on-games-negative/)). Panache phải xin lỗi vì asset AI còn sót trong 1666: Amsterdam ([indiebug.dev](https://indiebug.dev/articles/ai-generated-assets-indie-pipelines)).

---

## 8. Khoảng trống cần xác minh trước hoặc trong bake-off

| Khoảng trống | Vì sao quan trọng | Cách lấp rẻ nhất |
|---|---|---|
| Chưa có benchmark độc lập nào so sánh các công cụ thương mại trên cùng một nhân vật 64px; không vendor nào công bố metric nhất quán | Thứ hạng hiện tại toàn là [NCC] | Chính thí nghiệm của kiến trúc 2 |
| **Không nguồn nào báo kết quả walk/attack 8 frame side-view 64×64** (gần nhất: 4 frame ở 48×64, 6–12 frame ở ≤64px) | Toàn bộ dự đoán cho kiến trúc 1 là suy luận | Thí nghiệm kiến trúc 1 |
| Base model của PixelLab (PixMiniMax), Retro Diffusion (RD Lite/Pro), Layer.ai, AutoSprite | Rủi ro giấy phép và độ bền của vendor | Hỏi vendor; đọc ToS |
| Code của PAPify và của Alonso & Patow chưa xác nhận | Hai thành phần nâng cấp tiềm năng (chiếu trong vòng lặp; in-between giữ palette) | Kiểm tra GitHub và arXiv định kỳ |
| Độ chính xác của VLM trên *lỗi cấp pixel* ở 64px (pixel lạc, răng cưa, banding) chưa được ai đo | Quyết định giám khảo VLM có dùng được cho kiến trúc 3 không | Hiệu chỉnh trên ~100 phán quyết của người |
| Ngưỡng 80% đồng ý VLM–người trong guide chưa có cơ sở | Có thể loại oan giám khảo VLM | Đo đồng ý người–người trước |
| ~~VRAM GPU của máy chủ dự án~~ **Đã kiểm tra 2026-12-11: NVIDIA GeForce GTX 1650, 4 GB VRAM** | Không đủ cho FLUX.2 klein 4B (~8–9 GB) hay Qwen-Image-Edit-2511 ở độ chính xác đầy đủ; Wan 2.2/SpriteKiln (24 GB) càng không | Thí nghiệm kiến trúc 1 chạy trên GPU thuê theo giờ (≥ 16–24 GB) hoặc dịch vụ ComfyUI cloud; bản lượng tử GGUF + offload CPU cục bộ chỉ hợp để thử chậm. Không đẩy tài sản có bản quyền (Warrior) lên dịch vụ ngoài |
| Giá API thực tế cho mỗi lệnh PixMiniMax ở 64×64 | Chi phí mỗi nhân vật cho kiến trúc 2 | Gọi thử với trial |
| Giấy phép LoRA k2-pixel, REDMOND, SpriteForge, LoRA Wan side-view; ngưỡng thương mại Krea 2; license dữ liệu PixelBench | Rủi ro thương mại | Đọc model card / hỏi tác giả |
| Văn bản gốc Steamworks về công bố AI | Định vị sản phẩm; vùng xám của kiến trúc 3 | Lấy trang Steamworks trực tiếp |
| Chưa có độ chính xác so sánh giữa unfake, proper-pixel-art và Pixel Snapper | Chọn công cụ dự phòng khi pitch không biết trước | Chạy cả ba trên cùng một bộ output |
| Chưa có nguồn chính thức cho các luật "khoảng 40% khối tối" và "thân giữ yên khi chạy"; tutorial của saint11, Brandon James Greer, MortMort chưa đọc được | Các ngưỡng gate v4 đang dựa trên số đo một tham chiếu | Đo thêm 2–4 pack tham chiếu như guide §2.3 |
| Chưa có nghiên cứu về điều *người chơi* (không phải họa sĩ) thực sự nhận ra ở sprite AI | Định nghĩa "đủ tốt" cho RQ5 | Thêm người chơi vào bộ chấm 2AFC |

---

## Kết luận

Bức tranh năm 2026 làm đổi cách đặt câu hỏi của dự án. Câu hỏi không còn là "3D hay diffusion". Toàn ngành, từ Ludo, Sprixen đến Dead Cells và các bộ bake Blender, đã ngầm đồng ý rằng *nguồn chuyển động phải có trí nhớ*. Rig Sculta của LumaSprite là một nguồn như vậy, và còn tốt hơn pose estimator trên sprite vốn là điểm yếu được ghi chép rõ trong tài liệu học thuật. Câu hỏi thật sự là *lớp nào gánh "nét vẽ"*, và lớp đó có mở rộng được sang nhân vật thứ ba không.

Ba kiến trúc ở trên là ba câu trả lời khả dĩ: model mở, model thương mại, hoặc agent. Bake-off phân xử chúng bằng cùng một thước 2AFC. Có hai việc không phụ thuộc vào kết quả bake-off và nên làm ngay.

- **Lớp temporal và timing tất định:** palette chung với độ lệch L theo batch, lọc lật biên một frame, part lock, key pose trước, giữ khung, smear dạng cung, nhún 1px. Đây là chỗ các trận thua về chuyển động và outline thực sự nằm.
- **Mở rộng giao thức đánh giá:** khoảng 100 phán quyết theo cặp, nhiều người chấm, nhiều tham chiếu, và giám khảo VLM được chấp nhận theo chuẩn "ngang mức người–người" thay vì 80%.

Không có hai việc này, mọi kết quả bake-off sẽ lại rơi vào đúng cái bẫy đã thấy: gate pass, tự chấm lạc quan, và blind test thua.
