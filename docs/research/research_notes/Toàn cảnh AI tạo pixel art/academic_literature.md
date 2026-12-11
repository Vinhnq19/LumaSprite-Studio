# Academic and technical literature: pixel art generation, sprite animation, and pixel art quality evaluation (to Dec 2026)

Scope note: annotated bibliography for an app that generates 64x64 side-view platformer characters with animation clips. Relevance tags: **(a)** generating consistent 64px animated sprites, **(b)** converting 3D renders or images to pixel art, **(c)** measuring pixel art quality. "Code" means a public implementation or weights were confirmed (GitHub API checked on 2026-12-11 where noted). Model names such as "GPT-6 Astra", "GPT-6.1 Sol", "Claude Opus 5" are reported exactly as the cited papers name them.

## Q1. Pixelization / image-to-pixel-art (Gerstner 2012 → Han 2018 → MYOS 2022 → 2023–2026)

### Takeaway
The classic line (PIA 2012 → DUP 2018 → MYOS 2022) is learned or optimization-based downscaling with palette reduction; the 2024–2026 state of the art moved to diffusion-prior methods that enforce grid + palette during generation (SD-πXL 2024, PAPify Nov 2026). For path (b) the strongest recent evidence is that projecting onto a fixed grid/palette *inside* the denoising loop (PAPify) beats post-hoc pixelization, and that perspective 3D renders need special handling to keep pixels stable (Texel Splatting 2026).

### Cited Findings
**Gerstner et al., "Pixelated Image Abstraction" (PIA), NPAR 2012**
- Problem: convert a photo/image into a low-res, limited-palette pixel image automatically. Method: iterative joint optimization of superpixel-like cell assignment and palette (deterministic annealing / SLIC-style). Used as a baseline by every later paper. — [Princeton project page](https://gfx.cs.princeton.edu/pubs/Gerstner_2012_PIA/)
- Still competitive on *fidelity*: in SD-πXL's user study PIA received the most first-place "fidelity" votes (49.3% vs 47.1% for SD-πXL-K-means). — [SD-πXL arXiv HTML](https://arxiv.org/html/2410.06236v1)
- Limits: no semantic understanding, no outline/shading conventions. Code: reimplementations exist; relevance (b) baseline.

**Han et al., "Deep Unsupervised Pixelization" (DUP), ACM TOG / SIGGRAPH Asia 2018**
- Problem: image→pixel art without paired data. Method: unpaired GAN-style translation (cited by PAPify as "learns this transformation without paired training examples"; Kuang et al. later used CycleGAN). — [PAPify related-work section](https://arxiv.org/html/2611.40102)
- Code: [csqiangwen/Deep-Unsupervised-Pixelization](https://github.com/csqiangwen/Deep-Unsupervised-Pixelization) (MIT license, 28 stars, last push Feb 2025).
- Limits: generalization bounded by training data (PAPify's critique). — [PAPify](https://arxiv.org/html/2611.40102). Relevance (b).

**Wu et al., "Make Your Own Sprites: Aliasing-Aware and Cell-Controllable Pixelization" (MYOS), ACM TOG / SIGGRAPH Asia 2022**
- Method: explicitly models aliasing and pixel-cell structure for sharper, controllable cell size (PAPify description). — [PAPify](https://arxiv.org/html/2611.40102); [Bath research portal](https://researchportal.bath.ac.uk/en/publications/make-your-own-sprites-aliasing-aware-and-cell-controllable-pixeli/); [Cardiff ORCA](https://orca.cardiff.ac.uk/id/eprint/152816/)
- Code + weights: [WuZongWei6/Pixelization](https://github.com/WuZongWei6/Pixelization) (452 stars, license field "NOASSERTION" — check before commercial use; last push June 2024).
- Used by Voxify3D (CVPR 2026) as the pixel-art generator applied to *mesh renderings*, the closest published analogue to this project's 3D→pixel path; the Voxify3D authors report naive downsampling of renders gives blurry textures while the MYOS stylization gives clearer edges. — [Voxify3D arXiv](https://arxiv.org/html/2512.07834v1)
- Relevance: (b) high — directly usable as a render→64px converter or as a baseline.

**PixelOE: "Detail-Oriented Pixelization based on Contrast-Aware Outline Expansion" (open-source, 2024, actively maintained)**
- Method: contrast-aware outline expansion before downscaling; README shows it improving MYOS output. Non-learned, fast. — [GitHub KohakuBlueleaf/PixelOE](https://github.com/KohakuBlueleaf/PixelOE) (Apache-2.0, 625 stars, last push Sep 2026)
- Relevance: (b) high, (a) indirect — outline preservation at very low res is exactly the failure mode of render→downscale pipelines. Not a peer-reviewed paper (gray literature).

**Texel Splatting: Perspective-Stable 3D Pixel Art (Ebert, arXiv 2603.14587, Mar 2026, 3-page note)**
- Problem: when rendering 3D as pixel art, pixels "swim" as the camera moves; grid snapping works under orthographic projection but not perspective. Method: render geometry into a cubemap from a fixed point and splat each texel as a world-space quad; grid-snap the origin for translation invariance. Limit: fixed origin cannot see all geometry (disocclusion). — [arXiv 2603.14587](https://arxiv.org/abs/2603.14587)
- Relevance: (b)/(a) — for a side-view orthographic character camera, the paper confirms that simple grid snapping is sufficient; temporal pixel stability across animation frames is the relevant concern.

**Voxify3D: Pixel Art Meets Volumetric Rendering (Huang et al., CVPR 2026; arXiv 2512.07834)**
- Two-stage differentiable framework: orthographic pixel-art supervision (no perspective distortion), patch-based CLIP alignment for semantics under extreme discretization, palette-constrained Gumbel-Softmax quantization (2–8 colors). Reports 37.12 CLIP-IQA and 77.90% user preference. — [arXiv abstract](https://arxiv.org/abs/2512.07834)
- Relevance: (b) — demonstrates *orthographic* render + learned pixelization + palette quantization as a working recipe; output is voxel art, not sprites.

**PAPify (also generation; see Q2)** — evaluated against seven pixelization baselines and wins on average with VLM-judge win rates 55.0% (vs GPT-Image) to 91.7% (vs AOP); GPT-Image beat PAPify at 128x128 pixelization. — [arXiv HTML](https://arxiv.org/html/2611.40102)

**PixelBench (Zhang et al., arXiv 2611.02540, Nov 2026)** — in its image-to-pixel task, the strongest multimodal LLMs, emitting a palette plus an index grid as text, *outperform palette-matched downsampling and specialized pixelization algorithms at low resolutions*. — [arXiv 2611.02540](https://arxiv.org/abs/2611.02540)

**Other related (lower relevance):** Kopf & Lischinski "Depixelizing Pixel Art" (SIGGRAPH 2011) is the inverse problem — [project page](https://johanneskopf.de/publications/pixelart/). "Analysis and Compilation of Normal Map Generation Techniques for Pixel Art" (arXiv 2212.09692, 2022) covers lighting pixel sprites — [arXiv](https://arxiv.org/abs/2212.09692).

### Inferences
- The project's "3D render → low-res → stamps → rule cleanup" chain matches the pattern the literature calls naive downsampling + post-processing, which recent papers (Voxify3D, PAPify) explicitly show losing to methods that put a learned or diffusion prior *before* or *during* quantization.
- A cheap experiment: run MYOS and PixelOE on the project's orthographic renders as baselines before investing in new stamps/rules.

### Gaps
- No paper found that targets pixelization specifically at 64x64 *character sprites with animation coherence* (all pixelization work is single-image).
- Exact venue/year details of Kuang et al. (CycleGAN pixelization) and "An art-oriented pixelation method for cartoon images" (2024) were seen only as citations, not verified.

## Q2. Generation under quantized / low-res constraints (SD-πXL and successors; pixel-art diffusion)

### Takeaway
SD-πXL (SIGGRAPH Asia 2024) established differentiable palette sampling (Gumbel-softmax) + score distillation; PAPify (arXiv, Nov 2026) is the current training-free state of the art, projecting onto grid + palette during denoising of off-the-shelf diffusion models, and reports that general-purpose generators (GPT-Image, FLUX, SD3.5) ignore requested grid size and color count.

### Cited Findings
**SD-πXL: Generating Low-Resolution Quantized Imagery via Score Distillation (Binninger & Sorkine-Hornung, ETH Zurich; SIGGRAPH Asia 2024 conference paper; arXiv 2410.06236)**
- Method: score distillation sampling with a differentiable image generator; palette colors sampled via Gumbel-softmax so the result is crisp and exactly on-palette; optional high-res reference image for init/spatial control; applications to brick mosaics, beading, embroidery. Compared to PIA, MYOS, VectorFusion. — [arXiv](https://arxiv.org/abs/2410.06236); [DOI via Crossref](https://api.crossref.org/works/10.1145%2F3680528.3687570)
- Evaluation: user study with fidelity / prompt-similarity / aesthetics sections at 32x32, 48x48, 64x64. SD-πXL-K-means led on semantics (36.2% rank-1), PIA led on fidelity (49.3%), SD-πXL-palette led on aesthetics (30.5%). The authors note a *discrepancy between the perceptual study and the quantitative metrics for VectorFusion* — i.e., automated scores mis-ranked a method that humans ranked last (90.4% rank-4 on fidelity). — [arXiv HTML](https://arxiv.org/html/2410.06236v1)
- Code: [AlexandreBinninger/SD-piXL](https://github.com/AlexandreBinninger/SD-piXL) (MIT, 70 stars); README recommends 24 GB VRAM. — [search summary of repo](https://worker-github.shheric.workers.dev/AlexandreBinninger/SD-piXL)
- Limits: per-image optimization (slow), single images only, no animation. Relevance: (a) low-medium, (b) medium (reference-image mode), (c) medium (evidence that metrics disagree with humans).

**PAPify: "Image Diffusion Models Are Training-Free Pixel Art Generators If Constrained" (A. de Senneville & A. de Senneville, arXiv 2611.40102, 29 Nov 2026)**
- Problem: general diffusion models imitate pixel-art style (outlines, simplified shading, dithering) but fail grid alignment, grid size and palette requirements. Method: training-free; projects intermediate predictions onto a fixed grid and palette ("PAP") during denoising, with noise-scale adaptation; implemented on SD3.5 Medium and SDXL. — [arXiv abstract](https://arxiv.org/abs/2611.40102)
- Results: text-to-pixel-art average win rates 65.7% (vs GPT-Image) to 93.3% (vs SD3.5 Medium); 87.0% vs direct PAP post-projection for pixelization; SDXL version strong vs SD-πXL and VectorFusion. Observed that GPT-Image, FLUX and SD3.5 produce *similar apparent resolutions regardless of the requested grid size* and do not respect requested color counts. — [arXiv HTML §5.6](https://arxiv.org/html/2611.40102)
- Evaluation method: pairwise comparisons judged by a VLM (GPT-6.1 Sol) with pixel-art-specific criteria, positions randomized; CLIPScore dropped because differences were marginal. Protocol inspired by the Visual Aesthetic Benchmark. — [arXiv HTML §5.2](https://arxiv.org/html/2611.40102)
- Limits: VLM-judge rather than human panel; single images, no animation consistency. Code availability: not confirmed in the text I read. Relevance: (a) medium (could generate keyframes on a fixed 64px grid/palette), (b) high, (c) medium.

**PixDiff-PIG: Palette-Informed Diffusion for Pixel Art Generation (ResearchGate, ~2025; venue not confirmed)**
- Compact TinyUNet DDPM with k-means palette quantization and OKLab color modeling; post-generation snapping to nearest palette entry; argues photo-trained diffusion fails to keep discrete palettes and crisp silhouettes. — [ResearchGate](https://www.researchgate.net/publication/398825200_PixDiff-PIG_Palette-Informed_Diffusion_for_Pixel_Art_Generation)
- Limits: venue and quantitative results unverified. Relevance (a) low-medium.

**Palette Aligned Image Diffusion / Palette-Adapter (Aharoni, Porat, Lischinski, Shamir; arXiv 2509.02000, Sep 2025)**
- Conditions T2I diffusion on a palette treated as a sparse histogram, with entropy and palette-to-histogram distance controls and a negative-histogram mechanism; user study reports better palette adherence and image quality. Not pixel-art specific. — [arXiv](https://arxiv.org/abs/2509.02000)
- Relevance: (a) low-medium — useful for enforcing a character's fixed palette across frames before pixel quantization.

**Pixel VQ-VAE (Saravanan & Guzdial, EXAG workshop 2022; arXiv 2203.12130)** — a VQ-VAE specialized for pixel art, motivated by the observation that individual pixels matter; better embeddings and downstream performance than generic models. — [arXiv](https://arxiv.org/abs/2203.12130). Relevance (c) low: a possible pixel-art-aware feature space for metrics.

**The Five-Dollar Model (Merino et al., AIIDE 2023; arXiv 2308.04052)** — lightweight text-to-image model for low-dimensional images (pixel maps, sprites, emoji) trained on small datasets; evaluated only with CLIP cosine similarity. — [arXiv](https://arxiv.org/abs/2308.04052)

### Inferences
- The project's numeric gates (color-cluster noise, value share) resemble the constraint checks that PAPify enforces *by construction*; the literature treats these as necessary conditions, while aesthetic quality is judged separately (by humans or a pairwise VLM). Passing constraint gates therefore should not be expected to predict preference.
- Grid size and palette in commercial generators are unreliable (PAPify); any pipeline using them needs a projection step.

### Gaps
- No public code link confirmed for PAPify or PixDiff-PIG.
- I found no peer-reviewed pixel-art diffusion model trained specifically on game sprites with released weights (commercial tools such as Retro Diffusion exist but were not part of this academic search).

## Q3. Sprite sheet / character animation generation

### Takeaway
Pixel-art-specific animation research is thin: Sprite Sheet Diffusion (arXiv 2024/25) adapts Animate Anyone to sprites with mixed results; the 2026 work from Alonso & Patow does deterministic in-betweening / extrapolation of pixel sprites from only 280 triplets. General pose-guided animation (Animate Anyone family) preserves identity in natural images but needs fine-tuning and fails on exaggerated sprite proportions.

### Cited Findings
**Sprite Sheet Diffusion: Generate Game Character for Animation (Hsieh, Zhang, Yan — CMU; arXiv 2412.03685, Dec 2024, v2 Mar 2025; no peer-reviewed venue found)**
- Task: reference image + pose sequence → action sequence. Method: fine-tuned Animate Anyone (ReferenceNet + Pose Guider + Motion Module); dataset of 150+ reference/pose/target triples from public sprite collections. — [arXiv](https://arxiv.org/abs/2412.03685); [project page](https://chenganhsieh.github.io/spritesheet-diffusion)
- Results: fine-tuned model improves SSIM, PSNR, LPIPS over baselines and over vanilla weights (vanilla Animate Anyone was trained on realistic video); IP-Adapter baselines "fail to accurately replicate the reference image, producing only stylistically similar outputs". — [arXiv HTML v2](https://arxiv.org/html/2412.03685v2)
- Limits: pose estimators struggle with sprites' exaggerated proportions, occluding costumes and non-standard poses. A third-party review notes its subject-consistency metric does not clearly support the consistency claim (fine-tuned Animate Anyone scores below fine-tuned SD-IPCN). — [search summary of arXiv HTML](https://arxiv.org/html/2412.03685v2); [Pith review](https://pith.science/paper/2412.03685)
- Code: project page repo has 0 stars and no license; no weights confirmed — [GitHub](https://github.com/chenganhsieh/spritesheet-diffusion). Relevance (a) high (closest task match), but output is not pixel-exact.

**Neural Controlled Directional Frame Generation for Sprite Animation (Alonso & Patow, arXiv 2610.27253, Oct 2026)**
- Three U-Net experts (previous / middle / next frame from two frames) with RGBA-aware processing, multi-scale flow refinement, pixel-shuffle upsampling and alpha-gated blending; trained on only 280 curated sprite triplets; FLIP ≈ 0.26–0.27 on 42 test triplets with no significant degradation for extrapolation. Aims to keep single-pixel edges, input palette and binary alpha. — [arXiv](https://arxiv.org/abs/2610.27253)
- Companion: "Low-Cost Deep Learning for Automated Keyframe Interpolation in Sprite Animation" (same authors, arXiv 2610.16423, Oct 2026) — sprite in-betweening; notes photoreal VFI introduces smoothing artifacts on sharp edges and limited palettes. — [arXiv](https://arxiv.org/abs/2610.16423)
- Relevance: (a) high — directly addresses in-betweening/extrapolation of pixel sprites with palette and alpha preservation; code availability not confirmed.

**GAN-based sprite pose/direction generation (Coutinho & Chaimowicz)**
- "Generating Pixel Art Character Sprites using GANs" (SBGames 2022; arXiv 2208.06413): Pix2Pix to generate a character facing a target direction from a source pose; evaluated with FID and visual inspection. — [arXiv](https://arxiv.org/abs/2208.06413)
- "A Missing Data Imputation GAN for Character Sprite Generation" (SBGames 2024; arXiv 2409.10721): generates the missing direction from the other three; equal or better than SOTA when more inputs exist. — [arXiv](https://arxiv.org/abs/2409.10721)
- Relevance (a) medium: small-data, pixel-exact sprite generation; 4-direction RPG sprites rather than side-view platformer clips.

**SketchBetween (Loftsdóttir & Guzdial, FDG 2022; arXiv 2209.00185)** — maps keyframes + sketched in-betweens to rendered sprite animation; formulated around animators' workflow. — [arXiv](https://arxiv.org/abs/2209.00185). Relevance (a) medium.

**APES: Articulated Part Extraction from Sprite Sheets (Xu et al., CVPR 2022; arXiv 2206.02015)** — infers head/torso/limb parts from a few poses in a sprite sheet for 2D puppet rigging; code and data on project page. — [arXiv](https://arxiv.org/abs/2206.02015). Relevance (a) medium: a rig-based alternative to per-frame generation.

**General pose-guided character animation (not pixel-art specific)**
- Animate Anyone (Hu et al., CVPR 2024; arXiv 2311.17117) — base of Sprite Sheet Diffusion. — [arXiv](https://arxiv.org/abs/2311.17117)
- StableAnimator (Tu et al., CVPR 2025): identity-preserving human animation. — [CVF open access](https://openaccess.thecvf.com/content/CVPR2025/papers/Tu_StableAnimator_High-Quality_Identity-Preserving_Human_Image_Animation_CVPR_2025_paper.pdf)
- Animate-X++ (arXiv 2508.09454, 2025): universal "X" (incl. non-human, anthropomorphic) character animation; authors' blind user study favors identity preservation. — [arXiv](https://arxiv.org/html/2508.09454v1)
- LatentMan (arXiv 2312.07133): consistent animated characters from image diffusion. — [arXiv](https://arxiv.org/pdf/2312.07133)
- Relevance (a) medium: they generate at hundreds of pixels with continuous color; output would still need pixelization (Q1) with temporal stability.

### Inferences
- No surveyed method delivers pixel-exact, palette-locked, temporally consistent 64px side-view clips end to end. The most promising hybrid in the literature is: keep a pose/skeleton source (the project's 3D rig), generate or pixelize keyframes with a constrained method, and use sprite-specific in-betweening (Alonso & Patow) that preserves palette and alpha.
- The project's 3D rig is an asset many papers lack: Sprite Sheet Diffusion's main failure (pose estimation on sprites) does not apply when poses come from the rig.

### Gaps
- Feature-aware pixel art animation work (e.g., Kuo et al., Pacific Graphics 2016) was recalled but not verified in this pass.
- No 2025–2026 paper found that targets multi-view / multi-direction *pixel art* identity consistency with diffusion.
- Quantitative results tables for Sprite Sheet Diffusion (exact SSIM/LPIPS values) were not extracted.

## Q4. LLMs / VLMs producing or editing pixel art via code/tools, and their pixel-level judgment

### Takeaway
Two Nov 2026 benchmarks (both named "PixelBench") show frontier LLMs can create pixel art either by emitting palette+index grids directly or by calling drawing tools in an agent loop, and that pixel-understanding ability correlates with generation ability. A calibrated VLM judge can reach agreement with human rankings inside the human inter-rater range (τ_b 0.554 vs raters 0.465–0.649), but only after protocol calibration, and aesthetic judgment by frontier models in general remains weak (VAB, ICML 2026).

### Cited Findings
**PixelBench: Evaluating Language Models for Pixel-Art Creation (Hong et al., arXiv 2611.20628, Nov 2026)**
- Task: text-to-pixel-art and instruction-guided editing on integer canvases up to 256x256; LLM agents invoke drawing tools through code. 12 frontier model configurations; GPT-6 Astra best on judge score and human rank, and 9 of 10 raters individually rank it first. Releases tasks, all artworks, human rankings and judge protocol. — [arXiv](https://arxiv.org/abs/2611.20628)
- Human study: ten raters with professional art backgrounds ranked all 1,200 artworks (1,000 ranking lists); mean pairwise rater Kendall τ_b = 0.459; median ~70 s per task; initial card order had little effect (τ_b 0.10). — [arXiv HTML](https://arxiv.org/html/2611.20628)
- Judge agreement: per-task τ_b 0.557 vs rater consensus; leave-one-out 0.554, inside the raters' 0.465–0.649 range and above three raters; model-level leaderboard Spearman ρ = 0.958. Repeat scoring: two passes agree at τ_b 0.748 and strictly reverse order in 9.7% of within-task pairs. Three judge models compared (one being Claude Opus 5); judge prompt was iteratively calibrated (Table 1, Appendix C). — [arXiv HTML](https://arxiv.org/html/2611.20628)
- Relevance: (c) very high — the most directly applicable published methodology for validating an automated pixel-art judge against humans; (a) medium for agentic code-based drawing.

**PixelBench: Can LLMs Understand and Generate Images Pixel by Pixel? (Zhang et al., arXiv 2611.02540, Nov 2026)**
- Models output an RGB palette then a grid of palette indices (no image tokenizer). Text-to-pixel: strongest models produce recognizable images. Image-to-pixel: strongest models beat palette-matched downsampling and specialized pixelization at low resolutions. Performance often improves then declines as resolution rises. Pixel Reconstruction Tuning post-trains Molmo2-4B and improves 16 visual benchmarks. — [arXiv](https://arxiv.org/abs/2611.02540)
- A secondary summary says it uses Gemini 3.5 Flash as a 0–100 judge over subject identity, structure, detail, pixel-art execution and palette (not verified in primary text). — [search result / Bytez](https://bytez.com/docs/arxiv/2611.02540/paper)
- Relevance: (b) medium, (c) medium.

**Visual Aesthetic Benchmark: Can Frontier Models Judge Beauty? (Xu et al., ICML 2026; arXiv 2605.12684)**
- 400 comparative-selection tasks, 1,195 images, fine art / photography / illustration; best of 20 frontier MLLMs + 6 reward models picks both best and worst correctly across three order permutations in only 26.5% of tasks; strong position sensitivity; illustration is the hardest domain. Data CC-BY-NC 4.0 with 13K+ expert judgments. — [ICML 2026 page](https://icml.cc/virtual/2026/68543); [HF dataset](https://huggingface.co/datasets/BakeLab/Visual-Aesthetic-Benchmark/blob/main/README.md)
- Relevance (c) high: explains why the project's LLM self-scores were optimistic; mandates order randomization / multiple permutations.

### Inferences
- The project's observation that LLM self-scores were optimistic is consistent with VAB's finding and with PixelBench needing explicit calibration against human rankings. Self-grading (the generator judging its own output) was not validated in any paper found.
- Using a VLM as a *pairwise* or *ranking* judge with randomized positions, repeated passes, and calibration against a small human-ranked set (PixelBench method) is the best-supported approach.

### Gaps
- No study found that measures VLM accuracy on *pixel-level* defects (stray pixels, jaggies, banding, orphan pixels) at 64x64 specifically.
- "Nemotron-Labs-VisualCreation: Pixel as Code for Agentic Visual Creation" (arXiv 2611.31358) and "Code as Pixels" (arXiv 2612.17346) appeared in an arXiv listing but were not read.

## Q5. Pixel art quality assessment: metrics, human-rated datasets, learned scorers, VLM-as-judge, pairwise methodology

### Takeaway
There is no established learned pixel-art aesthetic scorer or large human-rated pixel-art aesthetics dataset in the literature; papers evaluate with user studies, pairwise VLM judges, or generic metrics (FID, CLIP, SSIM/LPIPS, FLIP), and several report that those generic metrics disagree with human perception. The PixelBench human rankings (1,200 artworks, 10 professional raters) are the closest thing to a public human-rated pixel-art dataset.

### Cited Findings
- SD-πXL reports a discrepancy between its perceptual study and its quantitative metrics (VectorFusion). — [arXiv HTML](https://arxiv.org/html/2410.06236v1)
- PAPify dropped CLIPScore because it barely separated methods and used pairwise VLM preference with pixel-art-specific criteria and randomized positions instead. — [arXiv HTML](https://arxiv.org/html/2611.40102)
- Voxify3D reports both CLIP-IQA (37.12) and user preference (77.90%). — [arXiv](https://arxiv.org/abs/2512.07834)
- Sprite in-betweening work uses the FLIP perceptual metric (0.26–0.27). — [arXiv 2610.27253](https://arxiv.org/abs/2610.27253)
- Sprite Sheet Diffusion relies on SSIM/PSNR/LPIPS against ground-truth frames plus a subject-consistency metric whose support for consistency claims is questioned. — [arXiv HTML](https://arxiv.org/html/2412.03685v2); [Pith review](https://pith.science/paper/2412.03685)
- Coutinho & Chaimowicz use FID; Five-Dollar Model uses CLIP similarity only. — [arXiv 2208.06413](https://arxiv.org/abs/2208.06413); [arXiv 2308.04052](https://arxiv.org/abs/2308.04052)
- PixelBench human ranking + judge protocol: inter-rater τ_b 0.459; judge leave-one-out 0.554; released rankings and protocol. — [arXiv HTML](https://arxiv.org/html/2611.20628)
- General aesthetic datasets are photo-centric: AVA (~250k photos, ~210 ratings each) with NIMA — [Google Research blog](https://research.google/blog/introducing-nima-neural-image-assessment/); DEAR (2025) pairwise human preference on rendering aesthetics, where existing IQA methods perform poorly — [arXiv 2512.05209](https://arxiv.org/abs/2512.05209); VAB (ICML 2026) for MLLM aesthetic judgment — [ICML](https://icml.cc/virtual/2026/68543).
- A gray-literature "AI Pixel Art Benchmark: 12 Models Ranked by Human Artists" exists but is not academic; methodology unverified. — [agentspulse](https://agentspulse.github.io/tutorials/ai-pixel-art-benchmark/)

### Inferences
- Human inter-rater agreement for pixel art ranking is only moderate (τ_b ≈ 0.46), so a single blind test against one hand-drawn reference is a noisy signal; multiple raters and multiple references are needed before concluding a metric "fails".
- A practical evaluation stack supported by the literature: (1) hard constraint checks (grid, palette, alpha) as gates; (2) pairwise preference with randomized order, by humans and by a calibrated VLM judge; (3) report agreement as Kendall τ_b vs a human consensus with leave-one-out comparison to individual raters.

### Gaps
- No learned pixel-art aesthetic regressor (NIMA-style) found in peer-reviewed literature.
- No study of temporal/animation quality metrics specific to pixel sprites (flicker, pixel swim, silhouette stability) beyond FLIP on single frames.

## Q6. Pixel art datasets and licensing

### Takeaway
Research datasets are small and mostly derived from the Liberated Pixel Cup (LPC), which is dual-licensed CC-BY-SA 3.0 / GPL 3.0 (share-alike); many Kaggle pixel-art sets have "Unknown" or questionable licenses.

### Cited Findings
- TinyHero: 3,648 images at 64x64 from LPC sprites, CC BY-SA 3.0; LPC submissions dual-licensed GPL 3.0 and CC-BY-SA 3.0. — [GitHub AgaMiko/pixel_character_generator](https://github.com/AgaMiko/pixel_character_generator); [project page](https://amikolajczyk.netlify.app/project/tiny-hero/)
- LPC-derived 4-view diffusion dataset on Hugging Face requires attribution and share-alike. — [HF carlosuperb/lpc-4view-pixel-art-diffusion](https://huggingface.co/datasets/carlosuperb/lpc-4view-pixel-art-diffusion)
- Kaggle sets with unclear rights: Pixel Characters Dataset (license "Unknown", extracted from a sprite database with owner permission), others "Unknown" or Apache 2.0 on game-ripped images. — [Kaggle Pixel Characters](https://www.kaggle.com/datasets/volodymyrpivoshenko/pixel-characters-dataset); [Kaggle Pixel Art](https://www.kaggle.com/datasets/ebrahimelgazar/pixel-art); [Kaggle pixelart-data](https://www.kaggle.com/datasets/dremovd/pixelartdata)
- 128x128 idle sprites (CC BY-SA 4.0) intended for AI research. — [Kaggle](https://www.kaggle.com/datasets/ayhantasyurt/pixel-art-2dgame-charecter-sprites-idle)
- Sprite Sheet Diffusion built 150+ samples from public sprite collections; Alonso & Patow use 280 curated triplets (release status not confirmed). — [arXiv 2412.03685](https://arxiv.org/abs/2412.03685); [arXiv 2610.27253](https://arxiv.org/abs/2610.27253)
- PixelBench (2611.20628) releases tasks, artworks and human rankings (license not checked). VAB data is CC-BY-NC 4.0. — [arXiv](https://arxiv.org/abs/2611.20628); [HF VAB](https://huggingface.co/datasets/BakeLab/Visual-Aesthetic-Benchmark/blob/main/README.md)

### Inferences
- Training or fine-tuning on LPC-derived data likely imposes share-alike obligations on derived datasets; whether model weights count as derivatives is unsettled and should be checked with counsel before shipping a commercial model.

### Gaps
- No large (>10k) licensed, animation-annotated side-view platformer sprite dataset was found.
- Licenses of PixelBench releases and the Alonso & Patow dataset were not verified.
