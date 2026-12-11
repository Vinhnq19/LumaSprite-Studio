# LumaSprite-Studio — Side-View Platformer Upgrade & Flagship Character Pass Handoff

> Status: Milestones 0–6 and the Flagship Character Art Pass (C1–C8) are complete on `main`. Legacy Blender rig tooling has been retired in favor of Sculta 3D + Hybrid Heavy-Stamp pixel craft; both top-down `topdown-4dir` Courtyard and side-view `sideview-platformer` Unity `6000.3.21f1` slices compile and pass all tests.
>
> **In progress (not yet accepted): Quality-64 Acceptance Pass** — making the side-view characters match or beat Warrior-V1.3 at a single 64px canvas before any other resolution. Sallet Knight passes every automated gate (v3 noise + v4 value structure) but has **not** passed the blind test or the `>= 4.3` Layer 3 bar. See §3.

---

## 1. Completed Milestones (0–6)

1. **Milestone 0 (`476ce7d`) — Calibrated Side-View Quality Gate:**
   - Added `src/workbench/sideview-quality.ts` (`WARRIOR_CALIBRATED_TARGETS`, `cropNormalizedSideview`, `measureSideviewFrame`, `evaluateSideviewClip`, `renderBlindABSheet`) and extended `lint_craft` in `src/workbench/session.ts` with `profile: 'sideview-platformer'`.
   - Quantitative gate calibrated without committing licensed assets (benchmark data stays in gitignored `.cache/warrior-benchmark/`).
2. **Milestone 1 (`05b98ba`) — Hybrid Sculta 3/4 Camera, Keyframe Poses & Craft Stamps:**
   - Added `src/workbench/sideview-poses.ts` (`SIDEVIEW_KEYFRAMES`, `evaluateSideviewPose`) and `src/workbench/sideview-stamps.ts` (`applySideviewCraftStamps`).
   - Updated `src/workbench/sculta-rasterizer.ts`, `src/workbench/pixel-polish.ts`, `src/workbench/sculta-bridge.ts`, and `src/workbench/session.ts`.
3. **Milestone 2 (`47783db`) — Warrior-V1.3 1:1 Parity Benchmark:**
   - Validated camera angle (`eye = [±4.8, 0.86, 3.5]`), binary alpha `0/255`, palette lock, silhouette leg separation, and blind A/B Codex visual review (`A_BETTER`, `0` critical defects).
4. **Milestone 3 (`8b2d939`) — Original Hero: Chibi Sallet Knight (8 Gameplay Clips):**
   - Added `tools/sculta-rig/knight-sideview.sculta` & `tools/sculta-rig/knight-sideview.glb`, `SALLET_KNIGHT_STAMPS`, and default routing for `viewProfile: 'sideview-platformer'`.
5. **Milestone 4 (`d441214`) — Second Character: Crypt Halberdier Enemy (5 Clips):**
   - Added `tools/sculta-rig/crypt-halberdier.sculta` & `tools/sculta-rig/crypt-halberdier.glb`, `CRYPT_HALBERDIER_STAMPS`, and `character: 'knight' | 'halberdier'` routing.
6. **Milestone 5 (`bca40c8`) — Platformer Macro-Tileset, 3-Layer Parallax & Contrast Gate:**
   - Added browser-safe `src/studio/platformer-environment.ts` (`PLATFORMER_ENV_PALETTE`, 14 `16x16` tiles in `buildPlatformerTileset`, `buildPlatformerParallaxLayers`, `measureFgBgContrastRatio`, `composePlatformerDiorama`).
7. **Milestone 6 (`d1b1767`) — Unity `6000.3.21f1` Platformer Vertical Slice & Legacy Blender Retirement:**
   - Added `buildPlatformerVerticalSlicePackage` in `src/node/studio/unity-export.ts`, `scripts/export-unity-platformer.ts`, `test/phase8-unity-platformer.test.ts`, Unity runtime/editor scripts under `integrations/unity/`, and Sculta compatibility routing in `src/workbench/blender-bridge.ts` keeping the 25-tool MCP surface intact (`docs/AGENT_GUIDE.md`).

---

## 2. Flagship Character Art Pass (Phases C1–C8)

- **Key Commits on `main`:**
  - `085c0cd` — `feat(sideview): craft flagship Sallet Knight heavy-stamps and cleave smears`
  - `3fd5c0f` — `feat(sideview): craft flagship Crypt Halberdier heavy-stamps and polearm moveset`
  - Plus C6–C8 follow-up commits for Phase 8 alignment, Halberdier solo contrast lift, foreground weapon `'stack'` fix, cleanup, and documentation.
- **Architecture & Craft Upgrades:**
  - **Hybrid Heavy-Stamp Core (`src/workbench/sideview-stamps.ts`, `src/workbench/stamps/sallet-knight.ts`, `src/workbench/stamps/crypt-halberdier.ts`):** per-action `headVariants` (`idle` breathing/plume sway, `run` wind-stream, `attack` windup/impact tilt, `hurt`/`death`/airborne states), multi-state `bodyClusters` + `capeClusters`, per-frame `framePatches` (`windup` / `impact`), and foreground `'stack'` stacking mode so solid blades draw over stamped torso clusters without cutting holes into thin edges (`headWeaponOverlapPx = 0`).
  - **Per-Character Palette Specs (`src/workbench/sideview-palettes.ts`):** `SALLET_KNIGHT_PALETTE_SPEC` (`outline: 0x1b081bff`, silver-steel + crimson cloth + gold crest/trim) and `CRYPT_HALBERDIER_PALETTE_SPEC` (`outline: 0x0b0f1bff`, `cryptSteel` / `cryptCloth` / `cryptVisor` cyan eyes & frost crest; solo diorama contrast lifted from `0.2030` to `0.2722` in C6, duel contrast `0.2901`).
  - **Swept Weapon Smears (`src/workbench/sideview-smear.ts`):** `profile: 'arc' | 'cleave' | 'thrust'` supporting piecewise 2-segment Knight cleaves, piercing Halberdier thrusts (`+5px` lance extension), tip-lock, and 8-connected stray fragment cleanup.
  - **Polearm Choreography (`src/workbench/sideview-poses.ts`):** `HALBERDIER_SIDEVIEW_KEYFRAMES` (vertical guard idle, low halberd charge run, overhead cleave combo → piercing thrust, heavy stagger/collapse) separating weapon tracks from Knight (`idle: 104.45° / 28.95px`, `run: 9.04° / 11.28px`, `attack: 50.31° / 18.82px`).
  - **Gate v2 Metrics (`src/workbench/sideview-quality.ts`):** added `measureRecenteredHeadVariants`, `measureSmearTipGapPx`, `compareClipPoseTracks`, `renderFilmstripComparisonSheet`, per-character `roles`, and `lint_craft` optional `character`.
- **Honest Verification & Codex Layer 3 Summary (`gpt-6.2-sol`, strict `>= 4.3` / `0-defect` bar):**
  - **Sallet Knight core (`idle`/`run`/`attack`, C3):** Layer 1 pass across both directions (`attackPeakWidthRatio = 1.6538`, `offPalette = 0`, `singlePixelHighlightNoise = 0`, `headWeaponOverlapPx = 0`). Codex Layer 3 scored `4.0833/5` (`FAIL` — `static_head`, `compass_smear`, `flat_cuirass`, clipping, and stray pixels cleared; `stiff_limbs` on single-bone arm remained).
  - **Sallet Knight extras (`jump`/`fall`/`dash`/`hurt`/`death` + 3 head styles, C4):** Layer 1 pass (`offPalette = 0`, `headWeaponOverlapPx = 0`). Codex pre-fix scored `3.6/5` (`FAIL`); all 3 reported defects (`death` flat cuirass f1–3, `hurt` f3 blade overlap, `death` f6–8 identical cape settle) were fixed and visually re-checked without a second Codex call.
  - **Crypt Halberdier (5 clips, C5 + C6 polish):** Layer 1 pass (`attackPeakWidthRatio = 1.6667`, `smearTipGaps = 0px`, `soloHalberdierContrastRatio = 0.2722` after C6 lift). Codex Layer 3 on `3fd5c0f` scored `4.20/5` (`FAIL` — `static_head`, `flat_cuirass`, and clipping cleared; notes remained on sharp smear corner in peaks 3–4 and middle-row knee stance; C6 palette lift & `'stack'` fix occurred afterwards following user approval to proceed).
  - **Unity `6000.3.21f1`:** `run-platformer.ps1` passed (`BatchImport PASS`, `EditMode PASS 1/1`, `PlayMode PASS 1/1`, refreshed URP screenshots verified); `run-courtyard.ps1` passed (`BatchImport PASS`, `EditMode PASS 6/6`, `PlayMode PASS 6/6`).
- **Project Cleanup (C7):**
  - Removed unused `luma8` import in `src/workbench/blender-bridge.ts`; replaced hardcoded Blender executable lookup in `src/node/studio/pixel-api.ts` and placeholder text in `studio/pixel/ui/project-hub.ts` with Sculta GLB readiness (`"Sculta 3D sẵn sàng"` while keeping JSON `capabilities.blender`).
  - Removed retired legacy Unity runner scripts (`run-e85.ps1`, `run-e10-component.ps1`, `E10ComponentSmoke.cs` under integrations/unity), temporary Unity caches (phase6-courtyard-unity `1,465.78 MB` & unity-platformer-project `1,449.93 MB`), and untracked scratch clutter (`examples/out`, `projects/be19c5a0-...`), freeing `2,915.76 MB` total while preserving `.cache/warrior-benchmark/`, `.cache/phase6-courtyard/`, and `.cache/unity-platformer-slice/`.

---

## 3. Quality-64 Acceptance Pass *(in progress — not accepted)*

Goal: make one resolution (64px canvas) look hand-drawn — clear silhouette, clean outline, no colour noise, not recognisably machine-made — before scaling to other resolutions. Plan: `C:\Users\Vinh\.claude\plans\vi-t-b-n-k-ho-ch-ethereal-curry-of-7f50c365-9959-4c54-b919-f0bea8fcc8f2.md`.

- **Locked decisions:** 64px canvas; Warrior-V1.3 is the only reference (corpus `d:/Download/Knight pack/Warrior-V1.3/Warrior/Individual Sprite`, licensed — never commit its pixels, only derived numbers in `test/fixtures/warrior-metrics.json`; mixed sheets live in gitignored `.cache/quality-64/`); Knight first, Halberdier after; real elbow joints in `.sculta`; shading fixed smallest-step-first and measured before escalating; Unity Pixel Perfect Camera deferred; one commit per phase straight to `main`. Codex CLI is not installed, so Layer 3 is scored by Claude with the fixed rubric, and the owner's blind test is the deciding judge.
- **Acceptance bar (Definition of Done):** Layer 1 + gate v3/v4 pass both directions; Layer 3 mean `>= 4.3`, `0` critical defects, two consecutive runs; owner blind test cannot pick out the generated sprite; then the same for the Halberdier; `npm run typecheck`, `npm test`, `run-platformer.ps1` and `run-courtyard.ps1` pass.
- **Commits on `main` (baseline `97b3ffb`):**
  - `01e413f` — review harness `scripts/review-sideview.ts`, fixed rubric `docs/reports/quality-64/codex-prompt.md`, baseline sheets in `docs/reports/quality-64/baseline-97b3ffb/`.
  - `4316f4c` — Layer 3 baseline for the Knight: `3.08/5`.
  - `5d1c6bd` — **gate v3** in `sideview-quality.ts`: `smallClusterRatio` (per-frame max `0.19`) and `outlineDoublesRatio` (per silhouette length, clip mean max `0.015`); `consolidateStampRows` in `sideview-stamps.ts`; redrawn Knight/Halberdier plate and cape stamps; `dropOutlineCrumbs`, pixel-perfect L-corner pass and `cleanSideviewRampSingles` in `pixel-polish.ts`.
  - `36a8169` — **elbow joints**: `knight-sideview.sculta`/`.glb` split into `part_arm_*` + `part_forearm_*`; `KNIGHT_ELBOWS` per clip in `sideview-poses.ts` (hilt, weapon, shield ride the forearm); `forearm_` layer routing in `sculta-rasterizer.ts`. Halberdier keeps `[0, 0]`.
  - `f189f7f` — upright sword carry in `run` so the silhouette clears the cape.
  - `406a715` — 4-step armour ramp (`salletSteel.slice(0, 4)`), tasset value gradient.
  - `a84ad1d` — per-palette sel-out (`SideviewPaletteSpec.selOut`; Knight `{ inkShare: 0.24, darkenRim: true }`).
  - `b291683` — owner blind test on `a84ad1d` (`docs/reports/quality-64/blind-a84ad1d/`): Warrior won silhouette, outline, colour, form shading and motion; the Knight only won "hand-made feel"; the owner identified the Knight correctly. Lesson: Claude's self-scores were optimistic and gate v3 does not measure "good colour".
  - `010bf71` — gap analysis `docs/reports/quality-64/warrior-gap-analysis.md`. Main cause: no dark anchor mass. Warrior's palette has a value gap (nothing between OKLab L `0.31` and `0.39`).
  - `c200146` — **gate v4** value structure (`darkShare`, `lightShare`, `lowerDarkShare`; clip means `>= 0.30`, `<= 0.30`, `>= 0.38`; dark `L < 0.35`, light `L > 0.70`). Knight value pass: two mid-gap palette colours moved below the gap (`#292f45`, `#561427`), `valueBias` per material, shading never lands on the ink colour, darker helm/plate stamps, mid-steel sword body with a bright edge only.
- **Current numbers (Knight, `c200146`, right-facing):** dark share `0.38–0.45` (Warrior `0.36–0.41`), light share `0.20–0.29` (Warrior `0.14–0.25`), lower-body dark share `0.47–0.48` (Warrior `0.47–0.52`); diorama contrast gate passes. Layer 3 self-score trend `3.08 → 3.79` (still `FAIL`, below `4.3`). Latest review: `docs/reports/quality-64/p4-value/` (filmstrips, 4× GIFs, `knight-metrics.json`, `review-knight.json` with verdict `PENDING_BLIND_TEST`).
- **Known remaining gaps (Knight):** attack smears are filled slabs where Warrior uses thin broken arcs; idle silhouette is busy (raggedness `7.91` vs Warrior `4.51`, frame fill `0.47` vs `0.66`); run is less stable (centroid shift `2.9px/frame` vs `1.7`, silhouette overlap `0.50` vs `0.62`).
- **Halberdier status:** gate v4 is waived for it in `test/phase8-characters.test.ts` (filter on `GATE_V4_VALUE`) with a visible `todo` test, because darkening drops crypt diorama contrast to `~0.207` (< `0.22`); also fails gate v3 on left-facing attack (`~0.206`). Needs a palette/stamp redesign plus its own elbows (Phase 5), not parameter tuning.
- **Verification at `c200146`:** `npm run typecheck` PASS; `npm test` 182 pass / 0 fail / 1 todo. Unity `run-platformer.ps1` / `run-courtyard.ps1` **not re-run** since the sprite changes.

---

## 4. Verification Commands

- TypeScript & Vite Studio bundle: `npm run typecheck`, `npm run build`
- Full Node test suite: `npm test` (`test/**/*.test.ts`, including `test/repo-invariants.test.ts` and `test/phase8-*.test.ts`)
- Unity `6000.3.21f1` Platformer slice: `powershell -ExecutionPolicy Bypass -File integrations/unity/run-platformer.ps1`
- Unity `6000.3.21f1` Courtyard slice: `powershell -ExecutionPolicy Bypass -File integrations/unity/run-courtyard.ps1`
- Side-view quality review (filmstrips, 4× GIFs, metrics; blind sheets go to gitignored `.cache/quality-64/` when the Warrior corpus is present): `node --experimental-strip-types scripts/review-sideview.ts --character knight|halberdier --run <id>`
- Pairwise (2AFC) blind review, P0.2 of [agent-pixel-plan.md](plans/agent-pixel-plan.md); everything lands in gitignored `.cache/pairwise/<round>/`:
  - `review-sideview.ts` now also writes raw 64px frames + `durations.json` to `.cache/quality-64/<run>/frames/<character>/<action>/`.
  - Prepare a round (each source dir has one subfolder per clip): `node --experimental-strip-types scripts/pairwise-review.ts prepare --round <id> --source knight=.cache/quality-64/<run>/frames/knight --source warrior=<reference dir> [--seed N]` (two sources → 36 trials: 3 clips × 6 criteria × both orders). Also writes anonymous agent-judge sheets and `agent/prompt.md`.
  - Owner judges in the browser: `... pairwise-review.ts serve --round <id> --judge owner` → `http://127.0.0.1:4777` (← A, → B, ↓/Space tie, Backspace undo; resumes per session).
  - Score: `... pairwise-review.ts score --round <id> --subject knight --opponent warrior` (win-or-tie rate with Wilson 95% CI, position bias, order consistency, judge and self agreement; writes `report.json`/`report.md`).
- Refresh knowledge graph: `& "C:\Users\Vinh\AppData\Roaming\uv\tools\graphifyy\Scripts\graphify.exe" update . --force`

---

## 5. Next-Step Roadmap (Priority Order)

0. **Direction decided 2026-12-11 — agents author pixels, no image models.** Track A research is in [the report](<research/reports/Toàn cảnh AI tạo pixel art.md>) and [quality-research-guide.md](plans/quality-research-guide.md). The owner ruled out every image-generation route (local FLUX/Qwen redraw, diffusion/video models, and by default hosted services such as PixelLab); only Claude, Antigravity and Codex create pixels. The local GPU is a GTX 1650 (4 GB). Codex CLI is now installed and logged in (`gpt-6.2-sol`, reachable through the `codex` MCP server), so the "Codex CLI is not installed" note in §3 is outdated. Work now follows [agent-pixel-plan.md](plans/agent-pixel-plan.md): P0 pairwise (2AFC) evaluation and agent-judge calibration, P1 deterministic timing/temporal layer, P2 agent-drawing experiments E1–E3 with gate G2, P3 module stamp library + Halberdier + a third character. The plan proposes replacing the Layer 3 `>= 4.3` bar with a pairwise win-or-tie rate (pending owner approval). The candidate steps below are folded into P0/P1/P3.
   **Finish the Quality-64 Acceptance Pass:**
   - Candidate next steps: (a) owner blind test of `c200146` — sheets ready in `.cache/quality-64/p4-value/`, answers unopened; (b) thin, broken attack smear arcs; (c) tidier idle silhouette plus a raggedness/fill metric in the gate (targets raggedness `<= 5.5`, fill `>= 0.6`, keep attack peak width ratio `>= 1.65`); (d) steadier run (centroid shift `<= 2.0px`, overlap `>= 0.58`); (e) Halberdier Phase 5 (elbows in `crypt-halberdier.sculta`, two-handed grip, value pass that keeps diorama contrast `>= 0.22`, left-facing attack noise, Layer 3).
   - Before closing: re-run both Unity slices, then rewrite this section as an accepted pass with before/after scores and blind-test results.
1. **Pixel Perfect Camera & pixel-grid snapping in Unity** (deferred from Quality-64).
2. **Resolution tiers (32/48/96/128):** ratio-based thresholds and a mixed-density metric, only after 64px is accepted.
3. **Paint-over layer in Studio** for hand touch-ups on generated frames.
4. **Next Track 1 — Side-View Environment & Sculta 3D Props (`4.5/10 -> 8+/10`):**
   - Replace the flat `sin`-wave mountains/sky in `src/studio/platformer-environment.ts` with dithered moonlit sky gradients, cloud layers, weathered Gothic silhouettes, and non-repeating `48x48` macro-stonework.
   - Build a reusable Sculta 3D + `pixel-polish.ts` prop library (animated torches/braziers paired with warm URP `Light2D`, hanging chains, wooden barrels/crates, chests, gravestones, and floating dust motes).
5. **Next Track 2 — Sync Original Track B (Top-Down Courtyard):**
   - Reuse the Track 1 Sculta 3D props inside `src/studio/rpg-props.ts`, upgrade `src/studio/terrain-biomes.ts` to `32x32`/`48x48` macro-substrates, add 3 environment palette presets, and wire `fgBgContrastRatio` into `src/studio/art-review/rubrics.ts` (see [track-b-environment-art.md](./plans/track-b-environment-art.md)).
6. **Next Track 3 — Phase 9 Gameplay Content & Studio UI:**
   - Add a heavy Crypt Boss (Hybrid Heavy-Stamp + telegraph/stagger phases), Biome #2 with 45-degree slope tiles, `sideview-platformer` live preview (`1x`/`6x`, silhouette, hitbox inspector) inside `studio/pixel/`, SFX hooks on `OnLumaAnimationEvent`, and standalone Windows player build verification.
7. **Next Track 4 *(Optional)* — Backport Heavy-Stamp to `topdown-4dir`:**
   - Port cloth-fold stamps, per-character sel-out, and multi-state head variants to the 4-directional top-down generator if shipping both camera modes together.
