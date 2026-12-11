# Game pipelines and craft rules for high-quality pixel art characters (perspective: December 2026)

Scope note: notes gathered 2026-12-11. Every source carries its publication date where one could be found. "Vendor" marks sources written by companies selling AI or sprite tools; treat their framing as interested. All content is paraphrased.

## 1. 3D-to-pixel pipelines in shipped games: what they did, what hand work they needed, what limits they reported

### Takeaway
The best-documented shipped case (Dead Cells) used 3D only to get animation speed and cheap retakes, and openly traded away pixel-level detail and frame stability to do so; they accepted flickering pixels and "disappointing" detail rather than clean them by hand. Everything newer (Kidbash, t3ssel8r-style renderers, 2026 Blender bakers) adds the same fixes: one palette per animation, grid/camera snapping, majority-vote downsampling, single-frame flicker removal, and depth/normal-based 1px outlines. None of them claims to produce hand-drawn character sprite quality without hand work.

### Cited Findings
**Dead Cells (Motion Twin), Thomas Vasseur, Game Developer / Gamasutra Deep Dive, 2018-01-25**
- Pipeline: a basic 2D pixel model sheet is drawn first, then used as a base to build a crude 3D model and skeleton in 3DS Max, exported as FBX. Vasseur says the modeling is deliberately crude because the in-game character is only about 50 px tall. — [Game Developer, 2018-01-25](https://www.gamedeveloper.com/production/art-design-deep-dive-using-a-3d-pipeline-for-2d-animation-in-i-dead-cells-i-)
- A homebrew tool renders the mesh at very small size with no anti-aliasing to get the pixel look; each frame is exported to PNG with a normal map, and volume is rendered with a basic toon (cel) shader. — [same](https://www.gamedeveloper.com/production/art-design-deep-dive-using-a-3d-pipeline-for-2d-animation-in-i-dead-cells-i-)
- Animation is authored like 2D: key poses first, timed with the fewest frames possible; interpolation frames are added only before or after keys, never as in-betweens, so attacks are essentially pose-to-pose and VFX carry the sense of motion and impact. — [same](https://www.gamedeveloper.com/production/art-design-deep-dive-using-a-3d-pipeline-for-2d-animation-in-i-dead-cells-i-)
- Main benefits reported: no redraw per frame, reuse of animations across models, attaching new gear (e.g., armor) to old models, reuse of old assets for new monsters ("hundreds of hours" saved), and retakes of timing "dozens of times in minutes". Animations hit 30 fps. — [same](https://www.gamedeveloper.com/production/art-design-deep-dive-using-a-3d-pipeline-for-2d-animation-in-i-dead-cells-i-)
- In the earlier prototype (ScarKrow, Ludum Dare 32, 2015) shadows had to be hand-drawn on every frame; Dead Cells avoided that with a lighting system, plus a dedicated "pixelate" tool. — [same](https://www.gamedeveloper.com/production/art-design-deep-dive-using-a-3d-pipeline-for-2d-animation-in-i-dead-cells-i-)
- Reported limits: no solution was found for flickering pixels (they could be cleaned by hand, but that defeats the purpose, so they chose not to), and Vasseur calls the level of detail disappointing and says it "always will be" an issue, a trade-off accepted in favor of animation. — [same](https://www.gamedeveloper.com/production/art-design-deep-dive-using-a-3d-pipeline-for-2d-animation-in-i-dead-cells-i-)
- Context: Vasseur was the only artist for about a year, self-described as not an expert animator and a newcomer to pixel art; he says not being tied to old-school pixel conventions shaped the look. Inspirations named: King of Fighters, BlazBlue, Guilty Gear. — [same](https://www.gamedeveloper.com/production/art-design-deep-dive-using-a-3d-pipeline-for-2d-animation-in-i-dead-cells-i-)

**Kidbash: Super Legend (Authentic Remixes, published by Acclaim), 80.lv interview, 2026-08-06**
- All visuals are modeled, animated and rendered in Blender, converted to sprite sheets in Aseprite, then assembled in Unity; explicitly modeled on Donkey Kong Country's pre-render workflow. Described as a "technical shortcut" for an animation studio new to Unity. The look is clay/toy pre-rendered, not classic low-res pixel art. — [80.lv, 2026-08-06](https://80.lv/articles/interview-how-kidbash-super-legend-adapts-retro-style-graphics-with-a-modern-art-pipeline)
- Readability was reached by constant trial and error and repeated adjustment after playtests, not by a one-pass render. — [same](https://80.lv/articles/interview-how-kidbash-super-legend-adapts-retro-style-graphics-with-a-modern-art-pipeline)

**Eastward (Pixpil), Game Developer interview, 2021-10-11** (contrast case: 2D-first)
- Characters and assets are drawn by hand in Aseprite first; only afterwards are assets split into parts, rebuilt in 3D and given hand-painted bump maps for in-engine lighting. The 3D is a lighting layer on top of hand pixels, not the source of the pixels. — [Game Developer, 2021-10-11](https://www.gamedeveloper.com/art/eastward-s-creators-share-insights-on-making-pixel-art-adventures)

**t3ssel8r-style real-time 3D pixel art (environment-focused)**
- David Holland (2024-09-24) reports t3ssel8r's ~2020 videos showed pixel-perfect procedural outlines with highlights only on convex edges, which he reproduced in Godot with an edge-detection shader on depth and normal buffers, using only the 4 orthogonal neighbors so lines stay one pixel thick; depth drives silhouette outlines, normals drive edge highlights, and convex edges are isolated with cross products plus hand-tuned heuristics. Lighting is ordinary toon lighting, with smoothed attenuation and optional normal noise to fight shadow flicker/popping. — [David Holland, 2024-09-24](https://davidholland.netlify.app/articles/3d-pixel-art-rendering)
- Camera at low resolution produces swimming, creeping and jittering pixels; fix is to snap the camera to a texel-sized grid and then shift the output back by the snap error in screen space for smooth motion. — [David Holland, 2024-09-24](https://davidholland.netlify.app/articles/3d-pixel-art-rendering)
- A 2026 paper (Texel Splatting) notes the single-snap trick only works under orthographic projection; under perspective, pixels at different depths drift at different rates so no single snap fixes them all. — [arXiv 2603.14587, March 2026](https://arxiv.org/abs/2603.14587)
- t3ssel8r also published a video on making animations convincing for 3D pixel art games (iterating poses quickly in-engine); the 80.lv summary gives no technical details. — [80.lv (undated news post)](https://80.lv/articles/tips-on-convincing-animations-for-3d-pixel-art-games)

**2026 Blender 3D-to-sprite bakers (vendor devlogs, itch.io) — the most quantitative evidence on what raw renders get wrong**
- A plain downscale of one walk frame of a 3D model to 64 px produced 3,974 distinct colors and 2,104 semi-transparent pixels. Spritewright instead renders 4x larger, picks each output pixel by majority vote, maps to one palette, and binarizes alpha, giving 16 colors and a 1px outline in a darker shade of each part. — [Rasterloom / Spritewright devlog, ~Nov 2026, vendor](https://rasterloom.itch.io/spritewright/devlog/1786597/how-spritewright-keeps-3d-to-pixel-art-sprites-from-turning-to-mush)
- Same source: on an 8-direction 64 px walk, 6.5% of pixels flicker with plain downscale vs 0.19% after one-palette-per-export, grid snapping and single-frame speck removal. Stated limit: details thinner than ~1.5 px change width between frames. — [same](https://rasterloom.itch.io/spritewright/devlog/1786597/how-spritewright-keeps-3d-to-pixel-art-sprites-from-turning-to-mush)
- Pixel Sprite Baker: per-frame palette quantization used 118 colors across an 8-frame loop for what should be one set; fix is one palette built from all frames/directions/animations. Averaging at edges invents colors (e.g., cloth/steel boundary becoming a pinkish grey); fix is map sub-samples to palette first, then majority vote. A character translating through the scene lands on different sub-pixel offsets so static parts (helmet outline) wobble; fix is "in place" rendering with root motion stripped and exported separately, camera snapped to whole pixels, one scale for all animations. Even after that ~90 single-frame boundary flips per loop remained; a temporal filter (pixel differs from previous frame while previous and next agree, and no neighbor does the same) fixed 89. — [seo-tom / Pixel Sprite Baker devlog, ~Dec 2026, vendor](https://seo-tom.itch.io/pixel-sprite-baker/devlog/1825363/why-3d-to-pixel-art-sprites-shimmer-and-four-fixes)
- Godot issue: 3D sprites ripple/flicker at low resolution unless movement is exactly one pixel per step. — [godotengine/godot #91819](https://github.com/godotengine/godot/issues/91819)

### Inferences
- The shipped evidence says 3D-to-pixel buys animation throughput and retake speed, not pixel-level authorship. Dead Cells is the reference success, and it is also the reference admission that detail and frame-to-frame cleanliness were sacrificed. A pipeline targeting "beats a hand-drawn pack in a blind test" is aiming above what Dead Cells itself claimed.
- The LumaSprite pipeline already contains most of the documented fixes (toon quantization, outlines, cleanup). The remaining documented gaps are temporal: one locked palette per character, in-place rendering with root motion stripped, whole-pixel snapping, and a temporal single-frame-flip filter. These are cheap, measurable, and directly address "run torso not stable".
- Dead Cells' "keys first, interpolate only before/after keys, never in-between" is a directly transferable rule: it keeps poses as strong held drawings rather than continuous 3D tweens, which is a common machine-made tell (see section 4).
- Detail thinner than ~1.5 px swimming between frames (Spritewright limit) is a structural limit of rendering; at 64 px this hits weapons, fingers, plume, belt, i.e. exactly where hand stamps are used. Hand-authored stamps for sub-2px features are the right call.

### Gaps
- No primary written description from t3ssel8r himself was found (his material is on YouTube); method details above come from a third party (Holland).
- No primary source for other shipped character pipelines using 3D-baked low-res sprites 2020–2026 with per-character numbers (e.g., per-frame hours) was found; the Siege and the Sandfox "about three man-months" for hand-painted normal maps on 32x32 tilesets appeared only in a search snippet of [Game Developer](https://gamedeveloper.com/art/adding-depth-to-2d-with-hand-drawn-normal-maps-in-i-the-siege-and-the-sandfox-i-) and was not verified.
- No Motion Twin follow-up (e.g., for Windblown or later Dead Cells DLC) on whether flicker/detail problems were later solved was found.

## 2. Hybrid workflows: 3D/rig base plus hand paint-over, rotoscoping, pose reference; time and cost

### Takeaway
Studios use 3D in two distinct ways: as the pixel source with accepted imperfection (Dead Cells, Kidbash) or as a support layer under hand-drawn pixels (Eastward's lighting, normal maps). Hard per-frame production times from studios are rarely published; the market prices for hand pixel animation are roughly $2–10 per frame at 32–64 px (freelance listings), and veterans warn that hand pixel art for a full game takes years.

### Cited Findings
- Dead Cells: 3D used as the pixel source; reuse of rigs/animations across monsters cited as the single biggest time saver ("hundreds of hours"). — [Game Developer, 2018-01-25](https://www.gamedeveloper.com/production/art-design-deep-dive-using-a-3d-pipeline-for-2d-animation-in-i-dead-cells-i-)
- Eastward: hand-drawn sprites, then 3D rebuild plus hand-painted bump maps for lighting; "everything bespoke", over 6 years of development for a two-person core team. — [Game Developer, 2021-10-11](https://www.gamedeveloper.com/art/eastward-s-creators-share-insights-on-making-pixel-art-adventures)
- Derek Yu (Spelunky, UFO 50) warns that pixel-art Metroidvanias planned for one year often take closer to six; high-level pixel art needs painstaking pixel placement on every frame, while 3D models can be rotated, deformed and have animations copied between them. — [Derek Yu, Pixel Art Tutorial: Basics (page references the UFO 50 palette, so revised c. 2024 or later; exact date not shown)](https://www.derekyu.com/makegames/pixelart.html)
- Freelance price points (individual listings, not a survey): about $3/frame at 32x32, $5 at 48x48, $8 at 64x64 on one Fiverr listing; other sellers price $2–6+/frame by size; one commission form (May 2023) prices $10/frame unshaded, $20/frame shaded. An Aseprite community post advises pricing sketching, palette work, exports and revisions too. — [Fiverr listing](https://fiverr.com/sansh_pixel/create-a-pixel-art-background-or-environment-for-your-game); [Aseprite community](https://community.aseprite.org/t/a-simple-pricing-sanity-check-for-pixel-art-commissions/28697); [commission form, 2023-05](https://form.jotform.com/223061084472046)
- Indie dev reports on itch.io and Warpips describe starting from 3D renders as reference or normal-map sources and painting over by hand. — [Game World Observer, 2022-12-23](https://gameworldobserver.com/2022/12/23/warpips-how-to-create-retro-3d-graphics-skirmish-mode-games)

### Inferences
- For a 6-animation 64x64 set (idle, run, attack, jump, hurt, death, roughly 30–50 frames), the listed freelance rates imply roughly $250–500 of hand animation. That is the cost bar an AI pipeline competes with; quality equal to a commercial pack at a fraction of that is the value proposition.
- The workflow evidence supports a "3D for pose and timing, hand rules for pixels" split: the rig delivers key poses and timing, while silhouette-level and pixel-level decisions (dark mass, outline breaks, smear shapes) get a separate authored layer.

### Gaps
- No studio published per-character or per-frame hour figures for hybrid 3D-plus-paint-over at 64 px in 2020–2026 that I could verify.
- No primary source on rotoscoping practice in modern pixel games was found in this pass.

## 3. Hand-drawn craft rules that matter at 32–64 px

### Takeaway
Recognized practitioners converge on: silhouette first, then a limited, hue-shifted palette with strong value contrast; consistent line segments (few jaggies); selective outline instead of uniform black; no pillow shading; no outer anti-aliasing on game sprites; few, fast smear frames that follow the motion arc; held anticipation and impact poses; exaggeration over realism. Sources for the specific "40% dark mass" and "stable torso" findings are weak; those are better treated as project-measured targets.

### Cited Findings
**Lines, shading, outlines (Derek Yu, Pixel Art Tutorial: Basics and Common Mistakes, revised c. 2024+)**
- Jaggies are single pixels or short segments that break a line's consistency; on curves, jaggies appear when segment lengths don't grow or shrink consistently. They can't be avoided entirely; the goal is to minimize them. — [Derek Yu, Basics](https://www.derekyu.com/makegames/pixelart.html)
- Don't anti-alias the outside of a game sprite, because the background color is unknown and the AA will show on other backgrounds. — [Derek Yu, Basics](https://www.derekyu.com/makegames/pixelart.html)
- Selective outlining (selout): replace much of the black outline with lighter colors, lighter toward the lit side, to soften harsh segmentation and bring out form; a pure black outline gives a cartoony look and over-segments body parts. — [Derek Yu, Basics](https://www.derekyu.com/makegames/pixelart.html)
- Banding: thick, uniform parallel bands of color make the eye read the boundaries instead of the colors; dithering is one remedy. — [Derek Yu, Basics](https://www.derekyu.com/makegames/pixelart.html)
- Pillow shading (shading from the outline inward, as if lit from everywhere) looks blurry and indistinct and usually comes with "too many similar colors"; the fix is fewer colors with more contrast and a single light direction. — [Derek Yu, Common Mistakes](https://www.derekyu.com/makegames/pixelart2.html)
- At 32x32, he blocks the sketch with colored shapes rather than outlines because color carries more definition than lines at that size; small sprites are about compromises (an outline costs room for shading; well-defined limbs force a smaller head). — [Derek Yu, Basics](https://www.derekyu.com/makegames/pixelart.html)

**Palette (Raymond Schlitter / Slynyrd, Pixelblog 1, 2018-01-10)**
- A good ramp uses hue shifting (hue moves across the ramp as brightness changes); "straight ramps" that only change brightness and saturation lack interest and are hard to harmonize with other ramps. He sets the middle color of a ramp as the most saturated. — [Slynyrd, 2018-01-10](https://www.slynyrd.com/blog/2018/1/10/pixelblog-1-color-palettes)

**Attacks, smears, timing (Slynyrd, Pixelblog 9: Melee Attacks, 2018-09-08)**
- Smear frames are non-key frames that stretch/blur the motion; they are essential for a smooth feel with few frames, usually one is enough, and they should always be few and fast. The smear must follow a natural path from stance to follow-through; color gradation inside a smear can add smoothness without extra frames. — [Slynyrd, 2018-09](https://slynyrd.com/blog/2018/9/8/pixelblog-9-melee-attacks)
- Hold anticipation poses and strong impact frames a few extra frames ("freeze time"); too much anticipation feels like input lag, too much recovery feels sticky. Most pixel games keep attacks snappier than his examples. — [same](https://slynyrd.com/blog/2018/9/8/pixelblog-9-melee-attacks)
- Exaggerate: fully realistic poses feel stiff in pixels; he elongates arms/weapon slightly at max extent. Overshoot goes on the recovery frame; a 1px stance shift for one frame after recovery adds bounce. Heavier weapons get slower anticipation and recovery. — [same](https://slynyrd.com/blog/2018/9/8/pixelblog-9-melee-attacks)
- A 2026 combat-FX guide recommends one smear on the weapon arc or limb for melee, a second only for charged attacks. — [GamineAI blog, 2026-04-09](https://gamineai.com/blog/pixel-art-combat-fx-hitstop-smear-frames-impact-timing-2026)

**Readability and value**
- Silhouette test: fill the whole shape with one flat tone before coloring; give the character's signature feature the strongest contrast and a place in the silhouette so it survives as a black shape; larger sprites soften outlines with selout. — [the-pixel.art, 2026-10-01](https://the-pixel.art/articles/pixel-art-character-design/)
- Value planning: put the strongest value contrast at the focal point (usually the face); options include light-on-dark, dark-on-light, or mid-value body with one high-contrast focal cluster. — [Coartist, 2025-10-15](https://coartist.net/blog/character-design-readability-silhouette-shape-language-contrast)
- Pixel Logic (Michael Azzi) has chapters on readability and anti-aliasing; a third-party excerpt attributes to it the advice not to sub-pixel facial features because viewers look at the face first. Not verified against the book. — [upcarta listing](https://upcarta.onrender.com/resources/53069-pixel-logic-a-guide-to-pixel-art)

**Run cycles**
- Community tutorials: a 1px vertical bob between contact and passing poses at small sizes; half the frames high, half low; head height otherwise kept constant while legs carry the motion; frame counts disputed (4 frames at ~150 ms reads at 16x16; 6 frames often cited as a minimum for mid sizes). — [Pixel Asset Lab](https://pikanim.com/learn/how-to-make-a-pixel-art-walk-cycle); [Thomas Palef, Medium](https://medium.com/@thomaspalef/how-to-make-a-run-cycle-in-pixel-art-e72fb9c0b812); [yarrninja tutorial ch.15](http://www.yarrninja.com/pixeltutorial/chapter15.htm)

### Inferences
- Each finding in the project's blind test maps onto a documented rule: dark value mass maps to value planning and selout (lit outline lighter, shadow outline dark); compact idle maps to the silhouette-first rule and keeping the signature contrast inside the silhouette; stable run torso maps to the 1px bob rule (torso moves in whole-pixel steps, not continuous 3D drift); thin broken smear arcs map to Slynyrd's "few, fast, follows the arc, gradation inside" rule. A filled-slab smear breaks the "follows a natural path" and gradation guidance.
- A 3D toon render tends to produce a "lit from the light direction" value structure, which avoids pillow shading, but auto outlines are uniform (pure dark everywhere) unless selout is explicitly computed from the light side. Holland's convex-edge highlight logic is one route.
- Hue shifting is easy to enforce in a palette generator and should be a hard constraint: a toon ramp that only darkens the base color is a "straight ramp".

### Gaps
- I could not retrieve specific tutorials by Pedro Medeiros (saint11), Brandon James Greer, or MortMort in this pass (their saint11.art index page loaded but individual tutorial pages were not reached; much of their material is image/video). No source was found for a "percentage of very dark pixels" rule; one search summary mentioned a 60/30/10 dark/mid/light split but I could not trace it to a page, so it is unverified.
- No authoritative written source on sub-pixel animation technique (moving color, not position, to imply sub-pixel motion) was retrieved; the Pixel Logic book covers it but its content wasn't verifiable online.
- No primary source on "stable torso in run" specifically; it rests on community tutorials above.

## 4. Tells of AI/machine-made pixel art, and how the indie community perceives AI sprites (2025–2026)

### Takeaway
The commonly named tells of diffusion-made "pixel art" are mixels (inconsistent pixel size / off-grid), color bloat (unchosen in-between shades, no shared palette), and mushy self-anti-aliased edges. 3D-render tells are different: flicker/shimmer, per-frame palette drift, wobbling outlines on static parts, and detail that changes width between frames. Developer sentiment against generative AI kept rising through 2026, and Steam still requires disclosure of player-facing AI content.

### Cited Findings
**Tells**
- Three tells named: mixels (outlines wandering 1–3 cells thick, curves drifting half a cell), color bloat (extra shades nobody chose, no palette shared between assets), and mush (edges that anti-alias themselves, halos). The cause given: a large soft image (512 px+) is downscaled and quantized; prompting "crisp, limited palette" doesn't fix averaging. They credit Retro Diffusion's 16 px mode with real grid snapping. — [SpriteForge blog, updated 2026-11-21, vendor](https://www.spriteforge.tech/blog/why-ai-pixel-art-looks-bad)
- A Hacker News commenter notes AI images typically need palette reduction and square-grid alignment before looking like real pixel art. — [Hacker News](https://news.ycombinator.com/item?id=50488244)
- An itch.io buyer comment flags a specific asset pack for non-uniform pixel sizes. — [itch.io post](https://itch.io/post/17208029)
- 3D-render tells (shimmer, palette drift between frames, wobbling outlines on static parts, single-frame flips): see section 1. — [Pixel Sprite Baker devlog, ~Dec 2026](https://seo-tom.itch.io/pixel-sprite-baker/devlog/1825363/why-3d-to-pixel-art-sprites-shimmer-and-four-fixes); [Dead Cells, 2018](https://www.gamedeveloper.com/production/art-design-deep-dive-using-a-3d-pipeline-for-2d-animation-in-i-dead-cells-i-)

**Community perception**
- July 2025: an AI-generated first-person pixel fantasy game concept drew 145K+ likes on X; commenters disputed calling the style "AI-invented", pointing to existing hand-made games (Cultic, Wizordum, Felvidek and others). — [Creative Bloq, 2025-07-25](https://www.creativebloq.com/3d/video-game-design/3-indie-games-that-look-better-than-viral-ai-pixel-art-mush)
- Panache apologized in June 2026 after players found apparently AI-generated art in the 1666: Amsterdam prologue, saying unfinished AI-assisted placeholders were not swapped out. — [indiebug.dev (secondary)](https://indiebug.dev/articles/ai-generated-assets-indie-pipelines)
- Game Developer Collective/Omdia: developers saying gen-AI will lower game quality rose from 34% (2024) to 47% (2025); positive view fell from 17% to 11%. Brandon Sheffield (Necrosoft) argues it makes games more generic. — [Game Developer, 2025-09-16](https://www.gamedeveloper.com/business/devs-are-more-worried-than-ever-that-generative-ai-will-lower-the-quality-of-games)
- GDC State of the Game Industry 2026: 52% say gen-AI has a negative impact on the industry (30% the year before, 18% before that); 36% use gen-AI at work. — [GDC, Jan 2026](https://gdconf.com/article/gdc-2026-state-of-the-game-industry-reveals-impact-of-layoffs-generative-ai-and-more/); a later 2026 GDC report (reported Nov 2026) gives 55% negative and 40% using it. — [80.lv](https://80.lv/articles/gdc-2026-survey-55-of-developers-consider-ai-s-impact-on-games-negative/); [PC Gamer](https://pcgamer.com/software/ai/40-percent-of-game-developers-use-generative-ai-according-to-a-new-report-but-more-than-half-reckon-the-technology-has-a-negative-impact-on-the-games-industry)

**Steam policy**
- January 2026 rewrite of the AI disclosure form: focus is AI content "consumed by players" (art, sound, narrative, store assets), not efficiency tools used in development such as code assistants. Two categories remain: pre-generated content (same rules as other content) and live-generated content (must describe guardrails against illegal output). Disclosures still show on the store page. — [PC Gamer, 2026-01-16](https://www.pcgamer.com/software/ai/steam-updates-ai-disclosure-form-to-specify-that-its-focused-on-ai-generated-content-that-is-consumed-by-players-not-efficiency-tools-used-behind-the-scenes/); [VGC](https://www.videogameschronicle.com/news/valve-has-significantly-rewritten-steams-rules-for-how-developers-much-disclose-ai-use); original 2024 policy: [Steam news](https://store.steampowered.com/news/group/4145017/view/3862463747997849618)

### Inferences
- Sprites produced by LumaSprite would be pre-generated, player-facing content and would likely need Steam disclosure by the games that ship them. That is a product-positioning fact to tell users; given 52–55% negative developer sentiment, "visibly AI" output is a commercial liability, so avoiding tells is a hard requirement, not polish.
- LumaSprite's rig-render pipeline avoids the diffusion tells (it is on-grid, palette-controlled by construction) but is exposed to the 3D-render tells (temporal shimmer, uniform machine outlines, tween-y motion, sub-2px detail swimming). Blind-test losses on motion and outline fit that profile.

### Gaps
- No systematic study of what players (not artists) actually detect in AI sprites was found; most "tells" lists come from vendors or comments.
- Reddit r/PixelArt and Lospec AI policies for 2025–2026 were not retrieved in this pass.
- The original Steamworks wording page could not be fetched (connection refused); policy details come from press coverage.

## 5. Which rules can be measured automatically vs needing human/learned judgment

### Takeaway
Most pixel-hygiene and temporal-stability rules are directly measurable (the 2026 bakers already report numbers for them). Silhouette compactness, value distribution, outline/selout structure and run torso stability are measurable as proxies. Appeal, exaggeration, pose clarity, and smear shape quality need human judgment or a learned critic trained against hand-made references.

### Cited Findings
- Measured in shipped tools: distinct color count per frame/animation, semi-transparent pixel count, percentage of flickering pixels between frames (6.5% vs 0.19%), count of single-frame boundary flips (~90 per loop, 89 fixed). — [Spritewright devlog](https://rasterloom.itch.io/spritewright/devlog/1786597/how-spritewright-keeps-3d-to-pixel-art-sprites-from-turning-to-mush); [Pixel Sprite Baker devlog](https://seo-tom.itch.io/pixel-sprite-baker/devlog/1825363/why-3d-to-pixel-art-sprites-shimmer-and-four-fixes)
- Operational definitions that translate into checks: jaggies as inconsistent segment lengths along a line or curve; banding as parallel uniform color boundaries; no outer AA; pillow shading as shading that follows the outline rather than a light direction. — [Derek Yu, Basics](https://www.derekyu.com/makegames/pixelart.html); [Derek Yu, Common Mistakes](https://www.derekyu.com/makegames/pixelart2.html)
- Mixel and color-bloat checks: every mark on one grid; palette shared across assets; color count "computed from the actual pixels". — [SpriteForge, 2026-11-21, vendor](https://www.spriteforge.tech/blog/why-ai-pixel-art-looks-bad)
- Judgment-heavy rules as stated by artists: smear shape "experiment to find the right motion and expression"; exaggeration to avoid stiffness; stance chosen to fit weapon weight and character. — [Slynyrd, 2018-09](https://slynyrd.com/blog/2018/9/8/pixelblog-9-melee-attacks)

### Inferences
Suggested classification for the LumaSprite gate (inference, built on the definitions above):
- **Automatic, hard gates:** grid conformity / no mixels; palette lock across all animations; zero outer semi-transparent or AA pixels; per-animation color count; flicker rate and single-frame flips; hue-shift present in each ramp (hue delta between ramp steps); outline continuity (1px, 4-connected).
- **Automatic, scored against the reference pack (proxies):** dark-value mass fraction and value histogram (the project's ~40% very-dark observation); silhouette compactness (fill ratio, raggedness/perimeter-to-area) on idle; run torso centroid shift per frame and silhouette overlap (already in HANDOFF metrics); jaggy score (variance of run lengths along outline segments); banding score (parallel boundary length between adjacent ramp colors); selout ratio (share of outline pixels lighter on the lit side than the shadow side); smear "thinness" (smear-pixel area relative to arc length, number of disconnected streaks).
- **Human or learned judgment:** appeal and exaggeration of key poses; whether a smear reads as the right motion; whether anticipation/hold timing feels responsive; face/signature-feature readability; overall "hand-made" impression. A pairwise preference model (blind A/B like the one already run) trained on hand-made packs vs pipeline output is the plausible way to automate part of this.

### Gaps
- No published, validated metric links jaggy/banding scores to human preference for pixel art; thresholds will need calibration against the project's own blind tests.
- No source found for automatically judging smear or anticipation quality.
