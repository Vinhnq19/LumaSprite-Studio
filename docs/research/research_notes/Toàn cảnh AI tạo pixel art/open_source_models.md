# Open-source models, workflows and tools for AI pixel-art sprites (state as of Dec 2026)

Scope: open-weight models, LoRAs, ComfyUI nodes, grid/palette "unfake" tools, video-model animation pipelines and research relevant to 64x64 side-view platformer characters with animation clips. Research date: 2026-12-11. Older items (pre-2025) are flagged **[older]**. Wherever a model card or README states the license, it is given. Where I could not verify a license, the entry says "license not verified".

---

## 1. Which pixel-art checkpoints/LoRAs are best regarded for characters and sprite sheets, and which base models are used now?

### Takeaway
By late 2026, community pixel-art LoRAs have mostly moved from SD1.5/SDXL to **FLUX.2 [klein] 4B** (Apache-2.0, ~8-9 GB VRAM), **Z-Image Turbo** (Apache-2.0), **Qwen-Image / Qwen-Image-2512 / Qwen-Image-Edit-2511** (Apache-2.0) and **Krea 2** (custom community license). The sprite-sheet LoRAs that look most useful are *edit-style* LoRAs: you give them a reference character image and they produce a fixed grid of 32x32 or 32x48 frames. None is trained on side-view 64x64 platformer clips. All of them are creator-published, and I found no independent benchmark.

### Cited Findings

**Base models and their licenses (current generation)**
- FLUX.2 [klein] license split: the 4B models (distilled and Base) are Apache-2.0. The 9B models (distilled and Base) are under the FLUX.2-dev **Non-Commercial** License — [BFL blog](https://bfl.ai/blog/flux2-klein-towards-interactive-visual-intelligence); [HF FLUX.2-klein-4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B)
- FLUX.2 klein VRAM figures differ by source. One says the 4B "fits in ~13GB VRAM" (RTX 3090/4070+), another says ~8 GB. BFL's table lists 8.4 GB (4B distilled), 9.2 GB (4B Base), 19.6 GB (9B distilled) and 21.7 GB (9B Base). FP8 saves up to 40% and NVFP4 up to 55% — [BFL blog](https://bfl.ai/blog/flux2-klein-towards-interactive-visual-intelligence); [HF FLUX.2-klein-4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B); [BFL 9B nvfp4](https://huggingface.co/black-forest-labs/FLUX.2-klein-9b-nvfp4)
- SpriteKiln, an open ComfyUI suite modelled on Retro Diffusion/PixelLab, chose FLUX.2 klein **4B over 9B "because it is Apache-2.0 and has the pixel-art LoRA ecosystem"**. It uses Z-Image Turbo for the fastest text-to-image (8 steps). Its model-stack table lists Z-Image Turbo, FLUX.2 klein 4B, Wan 2.2 I2V-14B and Qwen-Image-Edit-2511 as Apache-2.0 — [SpriteKiln README](https://github.com/brunocpf/spritekiln)
- Krea 2 (RAW + Turbo, ~12B, June 2026): the inference code is Apache-2.0, but the **weights are under the "Krea 2 Community License"** ("permissive use"). Commercial licenses are sold via opensource@krea.ai. Press reports a seat threshold (>50 seats) that I could not confirm, and say deployers must implement content moderation. LoRAs are trained on RAW and applied to Turbo — [krea-ai/krea-2 README](https://github.com/krea-ai/krea-2); [VentureBeat](https://venturebeat.com/technology/enterprise-grade-ai-image-generation-in-2-seconds-is-here-krea-2-raw-and-turbo-available-as-open-weights-under-custom-license); [ComfyUI docs](https://docs.comfy.org/tutorials/image/krea/krea-2)
- MiniMax H3 (open weights, late 2026) uses the "MiniMax H3 Community License", which is not OSI open source. It **excludes the US, EU, UK and South Korea** from its grant. Commercial use there requires a paid license sold through Comfy, with plans "from $5,000 / month" — [NYU Shanghai RITS](https://rits.shanghai.nyu.edu/ai/minimax-ships-h3-weights-with-the-us-and-eu-excluded/); [Comfy MiniMax license](https://comfy.org/minimax/license); [Comfy blog](https://blog.comfy.org/p/comfy-is-now-the-only-official-reseller)

**Sprite-sheet LoRAs (most relevant)**
- **svntax-dev/pixel_spritesheet_4walk_small_lora_v1**. Base: FLUX.2-klein-**base-4B**. License: **Apache-2.0**. Output: 32x32 characters in a 4x4 grid (3 walk frames per direction x 4 directions, plus arms-raised, jump L/R and lying-down frames), trained at 512x512. It works with both the text-to-image and the **edit (reference image)** workflow. The author says it does not work with the distilled 4B: it "ruins the quality of the pixels and the consistency", so use the Base model. Known issues: hair or headwear cut off, bad non-human anatomy, and an inconsistent back-view row (e.g. a scarf goes missing). The training sheets derive from a CC BY 4.0 OpenGameArt template — [HF model card](https://huggingface.co/svntax-dev/pixel_spritesheet_4walk_small_lora_v1); [Civitai 2356302](https://civitai.com/models/2356302); [sandbox tool](https://github.com/svntax/pixel-art-spritesheet-sandbox)
- **pixel_spritesheet_4walk_combat_32x48_v1** (svntax-dev, mirrored at Leon1000). Base: **Qwen-Image-Edit-2511**. License: **Apache-2.0**. Output: 32x48 characters in a 6x4 grid (3 walk + 2 arm-swing attack + 1 hurt frame per direction), trained at 768x768. Prompt pattern: "Create a pixel art spritesheet of the character in the image. Keep the appearance the same…" — [HF Leon1000 mirror](https://huggingface.co/Leon1000/pixel_spritesheet_4walk_combat_32x48_v1)
- **Mystic07/flux-lora-spritesheet**. Base: FLUX.2-klein-**base-9B**. Trained on ~18,700 LPC-style sheets, 3,000 steps, rank 32, trigger `gmsspritesheet`, 1024x1024. The card's license is **"flux-1-dev-non-commercial-license"** (it inherits from the 9B base), so it is **not commercial-safe**. The card also contradicts itself by mentioning an Apache 4B base — [HF model card](https://huggingface.co/Mystic07/flux-lora-spritesheet)
- **Limbicnation/pixel-art-lora**. Base: FLUX.2-klein-4B. License: **Apache-2.0**. Trained on 1,010 CC0 images ("Limbicnation/pixel-art-character" dataset). It targets game sprites on transparent backgrounds, with LoRA strength 0.85–1.4. The training code is SpriteForge (Limbicnation) — [HF model card](https://huggingface.co/limbicnation/pixel-art-lora)
- **SpriteForge (tantk)**. Built on Qwen-Image-Edit-2511. It is a "character swap" LoRA for fighting-game sprite sheets that outputs a 4x4 grid of 16 frames from a character image. It was made for a ModelScope competition. License not verified — [SpriteForge blog](https://tantk.github.io/spriteforge-pipeline/blog)

**General pixel-art style LoRAs**
- Z-Image Turbo: "Pixel Art Style Z Image Turbo" (tarn59) is reported as the default LoRA in ComfyUI's official Z-Image template, with trigger "Pixel art style". SpriteKiln lists it as Apache-2.0. Other options are elusarca's pixel-art LoRA and "Hard Edge Pixel Art" (Civitai). Older SDXL pixel LoRAs do not carry over to Z-Image — [Comfy hub](https://comfy.org/hub/models/local/pixel-art-style-z-image-turbo/); [HF elusarca](https://huggingface.co/reverentelusarca/elusarca-pixel-art-style-lora-zimage-turbo); [Lilting.ch test](https://lilting.ch/en/articles/z-image-pixel-art-conversion); [SpriteKiln](https://github.com/brunocpf/spritekiln)
- Qwen-Image: PIXELART-REDMOND-QWENIMAGE (artificialguybr, built on Qwen-Image-2512, trigger "Pixel Art, PixArFK"). A pixel-portrait LoRA (svntax-dev) exists for the original Qwen-Image. License not verified for REDMOND — [HF REDMOND](https://huggingface.co/artificialguybr/PIXELART-REDMOND-QWENIMAGE/blob/main/README.md); [HF svntax portrait](https://huggingface.co/svntax-dev/pixel_portrait_lora_v1-lora)
- Krea 2: "k2-pixel32" / "k2-pixel64" LoRAs are used by the pixel-video-sprites pipeline (one art pixel = 32 image px, i.e. 2x2 Krea tokens). I found no model card or license for these LoRAs — [pixel-video-sprites README](https://github.com/cueqzapper/pixel-video-sprites)
- **[older, FLUX.1-dev, 2024]** gokaygokay/Flux-2D-Game-Assets-LoRA (trigger GRPZA, items and characters on white). The LoRA card says Apache-2.0, but the base FLUX.1-dev is non-commercial. UmeAiRT Modern Pixel Art (FLUX.1-dev). prithivMLmods Retro-Pixel-Flux-LoRA (FLUX.1-dev non-commercial, "still in training") — [HF gokaygokay](https://huggingface.co/gokaygokay/Flux-2D-Game-Assets-LoRA); [HF UmeAiRT](https://huggingface.co/UmeAiRT/FLUX.1-dev-LoRA-Modern_Pixel_art); [HF prithivMLmods](https://huggingface.co/prithivMLmods/Retro-Pixel-Flux-LoRA)
- **[older, SDXL, 2023]** nerijs/pixel-art-xl. License creativeml-openrail-m (commercial use allowed with use restrictions). Its guidance is "Downscale 8 times to get pixel perfect images (use Nearest Neighbors)" plus a fixed VAE, and it works with LCM-LoRA — [HF model card](https://huggingface.co/nerijs/pixel-art-xl)

### Inferences
- For a commercial Windows product, the safe-license stack is FLUX.2 klein **4B** (not 9B), Z-Image Turbo, the Qwen-Image family and Wan 2.2. Krea 2 needs a license review, and MiniMax H3 is effectively excluded for US/EU/UK/KR distribution.
- The existing sprite-sheet LoRAs target top-down RPG layouts (4 directions, 3-frame walks) at 32x32 or 32x48, not side-view 64x64 platformer clips. A custom LoRA trained on our own rig renders would probably be needed.

### Gaps
- No independent quality comparison of these LoRAs at 32–64px. All quality claims come from the creators.
- Licenses for the k2-pixel LoRAs, the REDMOND Qwen LoRA, SpriteForge and the Civitai Hard Edge LoRA were not verified.
- I could not confirm the exact Krea 2 commercial threshold.

---

## 2. ComfyUI nodes/workflows for pixel art and for consistent sprite sheets, multi-view and pose-controlled animation

### Takeaway
Pixel-art post-processing in ComfyUI is mature: grid collapse, OKLab palettes, a shared palette across a batch, Lospec-style palette loaders and dithering all exist as nodes. For animation, the 2026 consensus in open pipelines is **video model (Wan 2.2 I2V-A14B, or LTX-2.5) for motion, then a pixel re-draw or downscale, then one shared grid and palette for all frames**. Per-frame image generation with ControlNet is reported to flicker.

### Cited Findings

**Post-processing node packs**
- **ComfyUI-PixelArt-Detector** (dimtoneff, v1.7.3). Six nodes: Detector (+Save), Detector (Image->), Palette Converter, Palette Loader (many built-in palettes plus grid previews), Palette Generator and AddDitherPattern. Quantizers: PIL Image.quantize (MEDIANCUT, MAXCOVERAGE — the author says "MAXCOVERAGE seems to produce cleaner pixel art", FASTOCTREE "fast and bad"), OpenCV k-means and NP.quantize. It also has a pixel "clean up" pass — [GitHub README](https://github.com/dimtoneff/ComfyUI-PixelArt-Detector)
- **ComfyUI-Krea2-Pixel-Art-Refiner** (envy-ai). Six nodes (Krea 2 Refiner, MiniMax H3 Refiner, H3 Autorefiner, Perceptual Palette Reduce, Pixel Grid Collapse, …). It selects palettes by **weighted OKLab clustering**, and each cell takes its **modal 8-bit RGB color**, with OKLab center-pixel tie-breaking. It supports a `shared_palette` across a batch or video and a `palette_image` input. `align_palette_lightness` estimates **one OKLab L offset for the whole batch** "to avoid per-frame color flicker". `direction_count` detects grids per row region for 4-direction sheets. The mesh detector is adapted from proper-pixel-art (Canny + morphological closing + probabilistic Hough + line clustering, with the requested resolution used as a hint). License not verified — [GitHub README](https://github.com/envy-ai/ComfyUI-Krea2-Pixel-Art-Refiner)
- **ComfyUI-Unfake-Pixels** (tauraloke) wraps unfake.js as a node ("Pixel Art Scaler (Edge-Aware Auto-Scale)") — [GitHub](https://github.com/tauraloke/ComfyUI-Unfake-Pixels)
- **comfyui-properpixelart** wraps proper-pixel-art (MIT) — [comfy.icu](https://comfy.icu/node/ComfyUI_ProperPixelArt_Pixelate)
- Other quantize nodes: flycarl ComfyUI-Pixelate (2–256 colors, palettes from reference images, libimagequant), GrenKain PixelArt Processing Nodes, GlitchNodes 8-bit (Fixed Palette or Adaptive K-Means), MKRShift Pixel Palette Reduce (2–256, default 16), PixydustQuantizer (1990s 16-color PC style), and the core `ImageQuantize` node — [flycarl](https://awesome.ecosyste.ms/projects/github.com%2Fflycarl%2FComfyUI-Pixelate); [GrenKain](https://comfy.icu/extension/GrenKain__PixelArt-Processing-Nodes-for-ComfyUI); [GlitchNodes](https://www.runcomfy.com/comfyui-nodes/GlitchNodes/pixel8-bit); [MKRShift](https://comfy.icu/node/MKRPixelPaletteReduce); [Pixydust](https://www.runcomfy.com/comfyui-nodes/ComfyUI-PixydustQuantizer); [ImageQuantize docs](https://docs.comfy.org/built-in-nodes/ImageQuantize.md)

**End-to-end sprite and animation workflow repos (2026)**
- **SpriteKiln** (brunocpf). A ComfyUI node pack (41 nodes) plus 30 workflows, a CLI and a web UI. Covers pixel and HD sprites, rotations, animations, spritesheets, tilesets, rig parts (SAM 3.1) and normal maps (MoGe-2). Models: Z-Image Turbo, FLUX.2 klein 4B, BiRefNet, Wan 2.2 I2V-14B GGUF Q4 with Lightning 4-step LoRAs plus the styly pixel-animate LoRA, and Qwen-Image-Edit-2511 with the fal Multiple-Angles LoRA for rotations. Hardware: tested with a **24 GB GPU (RTX 4090) and 44 GB RAM**, ~73 GB of models for core+anim. Every output goes through background removal → true grid snap → palette reduce or lock → cleanup → optional outline. Wan 2.2 TI2V-5B was "tested and rejected" (colour corruption on MPS, and slower at 702 s vs ~450 s for 14B Q4 + Lightning) — [SpriteKiln README](https://github.com/brunocpf/spritekiln)
- **pixel-video-sprites** (cueqzapper). Takes a sprite ≤64 px, places it on a key colour and nearest-upscales it to 384². **Wan 2.2 I2V A14B** generates 33 frames (high-noise stage without the lightx2v speed LoRA at CFG 3.5, low-noise stage with it). The pipeline picks one motion period, re-draws with **Krea 2 Turbo + k2-pixel32 img2img at denoise 0.4**, then runs the MiniMax H3 Pixel Art Refiner with "exact grid, ONE shared palette for all frames". Timing on an RTX 4090: ~2.1 min for 6 frames, ~3.1 min for 12. Lessons: lightx2v on the high-noise stage "damps motion; legs only shuffle"; use a green screen rather than white; "Shrinking the video gives mush; Krea + k2-pixel at low denoise keeps the pose." Licensing caveat: it depends on Krea 2 and H3 licenses — [GitHub README](https://github.com/cueqzapper/pixel-video-sprites)
- **comfy-sprite-lab** (themessie). Targets 48x64, 4-direction walk sheets. Steps: Qwen-Image 2.1 design sheet (4 standing views, "simple style" with thick outlines and flat colours so it survives the shrink) → Wan 2.2 I2V walk loop per direction on a magenta canvas → frames generated at exactly 8x and downscaled with **k-centroid per 8x8 block** → one 32-colour palette per sheet → rule-based cleanup (outline thinning to 1 px, speck merge, spike/notch fixes, **"head lock"** copying the standing head into stride frames, selective outline). Exports include Aseprite-style JSON and an indexed PNG. The "Wan route" (Qwen-Image 2.1 + Wan 2.2, Apache-2.0) is "good, and shareable anywhere". The "H3 route" (MiniMax H3 + SD1.5 + 8bitdiffuser) is "better: crisper, exact poses", but its license bars showing outputs in the EU/UK/KR/US — [GitHub README](https://github.com/themessie/comfy-sprite-lab)
- **Pixel Studio ComfyUI workflows** (bunnyUFO-lab, MIT; models carry their own licenses). Docker plus workflows. Includes a sprite-from-motion-prompt workflow using **LTX-2.5**, "about twice as fast as Wan 2.2 Remix, simpler game-like motion", with first frame = last frame for loops. Krea 2 paints and the H3 refiner collapses to the exact grid — [GitHub README](https://github.com/bunnyUFO-lab/pixel-studio-comfyui-workflows)
- Other repos found but not reviewed: steven2711/pixel-sprite-lab and mor-o/comfyui-2d-character-pipeline — [pixel-sprite-lab](https://github.com/steven2711/pixel-sprite-lab); [comfyui-2d-character-pipeline](https://github.com/mor-o/comfyui-2d-character-pipeline)

**Video-model LoRAs for sprite animation**
- **styly-agents/Wan2-2-pixel-animate**. A LoRA for Wan2.2-I2V-A14B. License **Apache-2.0**. Rank 256, ~2.3 GB, bf16. It turns static pixel art into sprite animations. Use strength 1.0 with the PainterI2V node; a 4-step distillation LoRA is recommended — [HF model card](https://huggingface.co/styly-agents/Wan2-2-pixel-animate)
- **Civitai "wan2.2 lora, walk animation, side view sprite animation, pixel style"**. For Wan 2.2 I2V-A14B. Use weight 0.7–0.9, 24 frames at 16 fps, and both the high- and low-noise LoRAs for pixel style. License not verified — [Civitai 2172038](https://civitai.com/models/2172038/wan22-lora-walk-animation-side-view-sprite-animation-pixel-style)

**ControlNet / 3D-guided per-frame approaches (older pattern)**
- One ComfyUI tutorial builds a 3D model (e.g. from Tencent's Hunyuan3D), renders an RGB sheet, depth map and pose map, and generates consistent views — [TawusGames tutorial](https://tawusgames.itch.io/ai-gen-sprite-tutorial)
- **[older, 2023]** An HN thread proposes rendering a 3D dummy in Blender as ControlNet input, generating frame by frame, then downscaling. A commenter says making the depth input "look like something helps a ton" — [HN 36295227](https://news.ycombinator.com/item?id=36295227)
- **[older, FLUX.1]** An OpenArt Flux workflow generates multi-frame grids from one prompt ("In the first frame… In the second frame…") with ControlNet Tile, which the author prefers over pose or depth — [OpenArt workflow](https://openart.ai/workflows/nomadoor/combine-the-power-of-flux-which-creates-consistent-frames-using-only-prompts-with-controlnet/ymZAWjzCKjPTjiSf7ivm)

### Inferences
- Our existing 3D rig fits the "video model for motion" pattern in two ways. Rig renders could be the I2V start frame, or the rig could stand in for the video model entirely by supplying motion, with the AI layer acting only as a low-denoise "re-draw" pass (like Krea + k2-pixel at denoise 0.4) followed by a shared-grid, shared-palette collapse.
- The Wan 14B pipelines need ~24 GB VRAM (or GGUF Q4 at reduced speed). FLUX.2 klein 4B and Z-Image Turbo are the realistic choices for 8–12 GB consumer GPUs.

### Gaps
- I found no maintained IP-Adapter or reference-only workflow specifically for pixel sprites in 2026. These seem to have been displaced by edit models (Qwen-Image-Edit-2511, FLUX.2 klein edit), but that is not directly confirmed.
- No sources were found on HunyuanVideo-based pixel-sprite pipelines or on AnimateDiff in 2026. AnimateDiff appears legacy, which is an inference.

---

## 3. Tools that convert AI "fake pixel art" into true pixel art on a grid

### Takeaway
There are three mature, MIT-licensed open tools: **unfake.js / unfake-core** (Rust/WASM plus CLI, handles fractional and elastic grids), **proper-pixel-art** (Python; Canny + Hough mesh, with a shared grid and palette for animations) and **Sprite Fusion Pixel Snapper** (Rust/WASM/CLI with fixed-palette support). Each detects the pseudo-pixel pitch, snaps to a grid, takes a modal or dominant colour per cell and quantizes. Astropulse **pixeldetector** is an older MIT tool. No head-to-head accuracy benchmark exists.

### Cited Findings
- **unfake.js** (jenissimo, MIT). The core is now **`unfake-core`, a headless Rust crate compiled to WASM** for the browser and to a native CLI (`unfake detect / snap / downscale / quantize`, fixed palettes, a reserved chroma colour, JSON pipeline manifest), with "no OpenCV". Scale detection is runs-based or edge-aware and handles **fractional grids** ("200 cells at 2048 px = 10.24 px per cell") and **elastic grids** that fit jittering hand-drawn cells. Downscaling options are `dominant` / `median` / `mode` / `mean` / `qvote` / content-adaptive. Quantization uses libimagequant, with morphological and jaggy cleanup and alpha binarization. A scale-detection eval runs on a "bghira corpus" — [GitHub README](https://github.com/jenissimo/unfake.js); [dev.to write-up](https://dev.to/jenissimo/how-to-tame-your-ai-pixel-art-3pk5)
- Ports and wrappers: the Python port `unfake` on PyPI (painebenjamin/unfake.py, Rust-accelerated, "10-20% speedup") and the ComfyUI node — [PyPI](https://pypi.org/project/unfake/); [unfake.py](https://github.com/painebenjamin/unfake.py); [ComfyUI-Unfake-Pixels](https://github.com/tauraloke/ComfyUI-Unfake-Pixels)
- Gigazine covered the Unfaker browser demo (Dec 2025): 16–256 colours, and a 1024px corgi became a 53x53 16-colour sprite — [Gigazine](https://gigazine.net/gsc_news/en/20251202-unfaker-fix-ai-pixel-art)
- **proper-pixel-art** (KennethJAllen, MIT; `pip install proper-pixel-art`, CLI `ppa`, web UI, HF Space). Algorithm:
  1. Trim, and replace alpha <50% with the background (a workaround for GPT-4o's imperfect transparency).
  2. Upscale 2x nearest.
  3. Canny edges.
  4. Morphological closing.
  5. Hough lines.
  6. Estimate the pitch from the median line gap, profile peaks or autocorrelation, **validated by within-cell colour variance (catches locking onto 2x the true pitch)**, then complete the mesh by subdivision snapped to profile peaks.
  7. Quantize.
  8. Take the most common quantized colour (or the dominant colour by offset binning) per cell, and merge near-duplicates by agglomerative clustering.

  For **video and GIFs**, mesh detection and the palette are computed **once over sampled frames** and applied to every frame, so "the result stays consistent frame-to-frame with no flicker" — [GitHub README](https://github.com/KennethJAllen/proper-pixel-art); [PyPI](https://pypi.org/project/proper-pixel-art/)
- **Sprite Fusion Pixel Snapper** (Hugo-Dz, MIT). Rust CLI (`cargo install spritefusion-pixel-snapper`), WASM and web. Usage is `<INPUT> <OUTPUT> [COLOR_COUNT]` with `--pixel-size` override, `--palette "hex,…"` for a fixed palette, and batch directories. The author says it "preserves as much details as possible like dithering". There is a Python binding `pixel-snapper` on PyPI — [GitHub README](https://github.com/Hugo-Dz/spritefusion-pixel-snapper); [PyPI pixel-snapper](https://pypi.org/project/pixel-snapper/)
- **perfectPixel** (theamusing / harjeb fork). Grid size comes from the FFT magnitude or peak detection, with a manual grid override — [harjeb/perfectPixel](https://github.com/harjeb/perfectPixel); [docs index](https://docsearch.algolia.com/mcp/docs/repo/theamusing/perfectpixel)
- **[older, last push Apr 2024]** **Astropulse pixeldetector** (MIT, ~372 stars): "Downscale and restore pixel art images that have been resized or corrupted", with a `--palette` auto-reduce option. Astropulse's separate **K-Centroid** downscaler (Aseprite) splits the image into tiles and k-means clusters each tile (default 2 centroids) to pick the dominant colour — [pixeldetector](https://github.com/Astropulse/pixeldetector); [K-Centroid itch](https://astropulse.itch.io/k-centroid); [Retro Diffusion docs](https://astropulse.gitbook.io/retro-diffusion/aseprite-extension/retro-diffusion-scripts/k-centroid-resize-menu)
- Other tools: fast-pixelizer (npm, periodicity detection), DeAI PixelKit (an Aseprite extension that snaps fake grids and removes backgrounds), Phaser "tidy pixel art" — [fast-pixelizer](https://socket.dev/npm/package/fast-pixelizer/overview/1.3.9); [DeAI PixelKit](https://onlyjasoncando.itch.io/deai-pixelkit); [Phaser tidy-pixel-art](https://phaser.io/tools/tidy-pixel-art)
- Practitioner caveat: **k-centroid darkens**. "A block half outline, half fill goes wholly to the winner, so outlines and dark areas grow." Using true colours plus outline thinning undoes most of it. "Direct ÷8 beats every pixel-pass variant" on Wan frames of a simple design, and an SD1.5 + 8bitdiffuser pass "only adds noise" — [comfy-sprite-lab](https://github.com/themessie/comfy-sprite-lab)

### Inferences
- If the generator is conditioned on our own rig render at a known integer scale (e.g. 64px × 8 = 512px), grid detection becomes unnecessary: a known-pitch modal or k-centroid collapse, as in comfy-sprite-lab, is simpler and more robust. The detect-grid tools matter mainly when the model resamples its canvas (fractional pitch).

### Gaps
- No published accuracy comparison across unfake, proper-pixel-art and Pixel Snapper. I did not retrieve Pixel Snapper's internal algorithm description.

---

## 4. Palette quantization and dithering approaches used in practice

### Takeaway
In practice, pipelines reduce each sprite or animation to **one shared palette** (perceptual OKLab clustering or libimagequant). Optionally they map to a fixed user or Lospec-style palette with a global lightness alignment, and they use **modal colour per cell** rather than averaging. Dithering is usually avoided or added deliberately as a separate pattern node.

### Cited Findings
- Weighted **OKLab clustering**, modal colour per cell, one batch-wide OKLab L offset when matching a supplied palette (to avoid per-frame flicker), and exact RGB output from the supplied palette — [envy-ai refiner README](https://github.com/envy-ai/ComfyUI-Krea2-Pixel-Art-Refiner)
- **libimagequant** quantization plus a fixed custom palette option in unfake-core — [unfake.js README](https://github.com/jenissimo/unfake.js)
- A shared palette across all frames of an animation (proper-pixel-art for video, pixel-video-sprites with "ONE shared palette", comfy-sprite-lab with one 32-colour palette per sheet plus "temporal hold") — [proper-pixel-art](https://github.com/KennethJAllen/proper-pixel-art); [pixel-video-sprites](https://github.com/cueqzapper/pixel-video-sprites); [comfy-sprite-lab](https://github.com/themessie/comfy-sprite-lab)
- Fixed-palette mapping via hex lists in Pixel Snapper (its example palette is an 8-colour retro ramp) — [Pixel Snapper](https://github.com/Hugo-Dz/spritefusion-pixel-snapper)
- PIL MAXCOVERAGE / MEDIANCUT / FASTOCTREE, OpenCV k-means, built-in palette sets with grid previews, and an ordered dither-pattern node — [PixelArt-Detector](https://github.com/dimtoneff/ComfyUI-PixelArt-Detector)
- Quantization alone does not make pixel art: diffusion outputs have "a 'limited' palette that is secretly a few thousand colors" and off-grid pseudo-pixels — [Civitai pixel grid helper article](https://civitai.com/articles/23699); [unfake dev.to](https://dev.to/jenissimo/how-to-tame-your-ai-pixel-art-3pk5)
- Low counts (8–16) read as retro pixel art, while higher counts look like a posterized photo — [MKRShift node](https://comfy.icu/node/MKRPixelPaletteReduce)

### Inferences
- Our existing OKLab palette lock is in line with the 2026 state of the art. The main idea worth adopting is the **batch-wide lightness offset when matching a fixed palette**, which reduces clip flicker.

### Gaps
- No quantitative study comparing OKLab k-means, libimagequant and median-cut at 64px was found. Direct Lospec API integration in open tools was not confirmed.

---

## 5. Open projects doing 3D-render-to-pixel-art with learned models, or end-to-end sprite-sheet generation

### Takeaway
Non-learned 3D→pixel renderers are common. Learned 3D→pixel work is mostly academic (Voxify3D, CVPR 2026, which produces voxel art rather than sprites). End-to-end learned sprite-sheet generation exists as research (Sprite Sheet Diffusion, 2024/25) and as 2026 ComfyUI suites (SpriteKiln, comfy-sprite-lab, pixel-video-sprites).

### Cited Findings
- **Voxify3D** (CVPR 2026; arXiv 2512.07834). A differentiable two-stage framework that turns a 3D mesh into voxel art: orthographic pixel-art supervision, patch-based CLIP alignment and palette-constrained Gumbel-Softmax quantization (2–8 colours, 20x–50x resolutions). It reports 77.90% user preference. The arXiv paper is CC BY 4.0; code release not confirmed — [arXiv](https://arxiv.org/abs/2512.07834); [CVPR paper](https://openaccess.thecvf.com/content/CVPR2026/papers/Huang_Voxify3D_Pixel_Art_Meets_Volumetric_Rendering_CVPR_2026_paper.pdf)
- **Sprite Sheet Diffusion** (CMU, arXiv 2412.03685, Dec 2024, revised Mar 2025) **[older]**. Adapts Animate Anyone to generate action sequences from a reference character plus a pose sequence. It notes that off-the-shelf pose estimators fail on sprites (exaggerated proportions, occluding costumes), and the authors built their own dataset with detected or manual poses — [arXiv](https://arxiv.org/html/2412.03685v2); [project page](https://chenganhsieh.github.io/spritesheet-diffusion)
- A University of Surrey (CVMP 2025) poster reports that **applying pixelate stylisation after animation generation** scored best on SSIM, PSNR, LPIPS and subject consistency — [poster PDF](https://marcovolino.github.io/docs/posters/2025-wong-cvmp.pdf)
- Non-learned 3D→pixel tools: Pixel Renderer (Godot 4.4, open source), spritec (Rust, prototype), blender-sprite-render — [80.lv](https://80.lv/articles/free-open-source-3d-to-pixel-art-toolkit-for-godot); [bukkbeek itch](https://bukkbeek.itch.io/pixel-renderer); [spritec](https://github.com/ProtoArt/spritec); [blender-sprite-render](https://github.com/coreway-labs/blender-sprite-render)
- End-to-end open suites: SpriteKiln (rotations via Qwen-Image-Edit-2511 + Multiple-Angles LoRA, animations via Wan 2.2, rig parts via SAM 3.1, normal maps via MoGe-2), comfy-sprite-lab (design sheet → Wan walk → 48x64 sheet → Aseprite JSON), pixel-video-sprites — [SpriteKiln](https://github.com/brunocpf/spritekiln); [comfy-sprite-lab](https://github.com/themessie/comfy-sprite-lab); [pixel-video-sprites](https://github.com/cueqzapper/pixel-video-sprites)

### Inferences
- I found no open project that combines a *learned* drawing layer with depth, normal or pose renders from a 3D rig into true 64px pixel sprites. Our planned design (rig render → low-denoise img2img or edit with a pixel LoRA → known-pitch collapse → shared palette) appears to be a gap, not an existing tool.

### Gaps
- Voxify3D code availability was not checked. No learned 3D→2D sprite model with released weights was found.

---

## 6. Practical reports: does frame-to-frame consistency hold for 8-frame walk/attack cycles at 64px?

### Takeaway
Reports agree that **per-frame image generation (SD1.5/SDXL + ControlNet, FLUX.2 klein + walk LoRA, whole-sheet-in-one-image) does not give consistent motion**. Single frames look fine, but the animation flickers. Usable results come from video models (Wan 2.2) followed by a shared grid, palette and cleanup, plus manual or rule-based fixes such as a head lock. Even so, the examples are 4–12 frames at 32–64px, and back and front views remain weak.

### Cited Findings
- pixel-video-sprites authors: "We tried 42 approaches with image models first: per-frame edits, skeletons, silhouettes, run-cycle templates, whole sprite sheets in one image, SD 1.5/SDXL with ControlNet, FLUX.2 Klein with a walk LoRA. The single frames looked good, the motion never did. **Image models have no memory across frames**." — [pixel-video-sprites README](https://github.com/cueqzapper/pixel-video-sprites)
- comfy-sprite-lab measured walk quality (lift, splay, arms, bob, colour **drift** in Lab vs the first frame). Front walks were "the weak spot". Seed choice halved the drift, frame *picking* "matters as much as generating", and 49 frames gave less colour drift than 33 "but no better poses". The pipeline keeps 4 frames per direction at 48x64 and needs a "head lock" plus a temporal palette hold — [comfy-sprite-lab README](https://github.com/themessie/comfy-sprite-lab)
- In sprite-sheet LoRAs, back-view rows lose details (e.g. a missing scarf) — [svntax 4walk card](https://huggingface.co/svntax-dev/pixel_spritesheet_4walk_small_lora_v1)
- Frame-by-frame ControlNet "will have jitter between frames unless you post-process with optical flow smoothing" — [theneuralbase](https://theneuralbase.com/controlnet/learn/intermediate/video-controlnet-applications/)
- Fixing one grid and palette across all frames removes flicker at the quantization stage (though not pose or identity drift) — [proper-pixel-art](https://github.com/KennethJAllen/proper-pixel-art)
- Manual keyframe editing in animation software is still necessary for production-grade sprite animation (a general overview, lower-quality source) — [makeaipixelart](https://makeaipixelart.com/ai-pixel-art-makers-explained/)

### Inferences
- For a pipeline that already has a 3D rig supplying exact poses, the evidence suggests using the AI layer as a **per-frame re-draw at low denoise, anchored to the rig render**, not as a pose generator. Then enforce consistency deterministically: shared palette, known pitch, head and part locks copied across frames, and our existing rule-based cleanup. This is an inference: no source tested exactly this at 64px with 8 frames.

### Gaps
- **No source reports results specifically for 8-frame walk or attack cycles at 64x64 side view.** The closest are 4 frames per direction at 48x64 (comfy-sprite-lab), 6–12 frames at ≤64px (pixel-video-sprites) and 3-frame walks at 32x32 or 32x48 (svntax LoRAs).
- No r/StableDiffusion or r/PixelArt threads were retrieved (search returned none), so community sentiment there is unverified.
