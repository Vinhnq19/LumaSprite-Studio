# LumaSprite-Studio — Side-View Platformer Upgrade & Flagship Character Pass Handoff

> Status: Milestones 0–6 and the Flagship Character Art Pass (C1–C8) are complete on `main`. Legacy Blender rig tooling has been retired in favor of Sculta 3D + Hybrid Heavy-Stamp pixel craft; both top-down `topdown-4dir` Courtyard and side-view `sideview-platformer` Unity `6000.3.21f1` slices compile and pass all tests.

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

## 3. Verification Commands

- TypeScript & Vite Studio bundle: `npm run typecheck`, `npm run build`
- Full Node test suite: `npm test` (`test/**/*.test.ts`, including `test/repo-invariants.test.ts` and `test/phase8-*.test.ts`)
- Unity `6000.3.21f1` Platformer slice: `powershell -ExecutionPolicy Bypass -File integrations/unity/run-platformer.ps1`
- Unity `6000.3.21f1` Courtyard slice: `powershell -ExecutionPolicy Bypass -File integrations/unity/run-courtyard.ps1`
- Refresh knowledge graph: `& "C:\Users\Vinh\AppData\Roaming\uv\tools\graphifyy\Scripts\graphify.exe" update . --force`

---

## 4. Next-Step Roadmap (Priority Order)

1. **Next Track 1 *(Priority)* — Side-View Environment & Sculta 3D Props (`4.5/10 -> 8+/10`):**
   - Replace the flat `sin`-wave mountains/sky in `src/studio/platformer-environment.ts` with dithered moonlit sky gradients, cloud layers, weathered Gothic silhouettes, and non-repeating `48x48` macro-stonework.
   - Build a reusable Sculta 3D + `pixel-polish.ts` prop library (animated torches/braziers paired with warm URP `Light2D`, hanging chains, wooden barrels/crates, chests, gravestones, and floating dust motes).
2. **Next Track 2 — Sync Original Track B (Top-Down Courtyard):**
   - Reuse the Track 1 Sculta 3D props inside `src/studio/rpg-props.ts`, upgrade `src/studio/terrain-biomes.ts` to `32x32`/`48x48` macro-substrates, add 3 environment palette presets, and wire `fgBgContrastRatio` into `src/studio/art-review/rubrics.ts` (see [track-b-environment-art.md](./plans/track-b-environment-art.md)).
3. **Next Track 3 — Phase 9 Gameplay Content & Studio UI:**
   - Add a heavy Crypt Boss (Hybrid Heavy-Stamp + telegraph/stagger phases), Biome #2 with 45-degree slope tiles, `sideview-platformer` live preview (`1x`/`6x`, silhouette, hitbox inspector) inside `studio/pixel/`, SFX hooks on `OnLumaAnimationEvent`, and standalone Windows player build verification.
4. **Next Track 4 *(Optional)* — Backport Heavy-Stamp to `topdown-4dir`:**
   - Port cloth-fold stamps, per-character sel-out, and multi-state head variants to the 4-directional top-down generator if shipping both camera modes together.
