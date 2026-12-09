# LumaSprite-Studio — Side-View Platformer Upgrade Handoff (Milestones 0–6 Complete)

> Status: Milestones 0 through 6 of the side-view platformer art & vertical-slice upgrade are implemented, verified, and committed on `main`. Legacy `tools/blender-rig/` has been retired; both top-down `topdown-4dir` Courtyard and side-view `sideview-platformer` Unity `6000.3.21f1` slices compile and pass all tests.

---

## 1. Completed Milestones (0–6)

1. **Milestone 0 (`476ce7d`) — Calibrated Side-View Quality Gate:**
   - Added `src/workbench/sideview-quality.ts` (`WARRIOR_CALIBRATED_TARGETS`, `cropNormalizedSideview`, `measureSideviewFrame`, `evaluateSideviewClip`, `renderBlindABSheet`) and extended `lint_craft` in `src/workbench/session.ts` with `profile: 'sideview-platformer'`.
   - Quantitative gate calibrated without committing licensed assets (benchmark scripts stay in gitignored `.cache/warrior-benchmark/`).
2. **Milestone 1 (`05b98ba`) — Hybrid Sculta 3/4 Camera, Keyframe Poses & Craft Stamps:**
   - Added `src/workbench/sideview-poses.ts` (`SIDEVIEW_KEYFRAMES`, `evaluateSideviewPose`) and `src/workbench/sideview-stamps.ts` (`applySideviewCraftStamps`, declarative ASCII head stamps + pixel-crisp weapons & slash smears).
   - Updated `src/workbench/sculta-rasterizer.ts`, `src/workbench/pixel-polish.ts`, `src/workbench/sculta-bridge.ts`, and `src/workbench/session.ts` (`sculta_bake` with `viewProfile: 'sideview-platformer'`).
3. **Milestone 2 (`47783db`) — Warrior-V1.3 1:1 Parity Benchmark:**
   - Validated camera angle (`eye = [±4.8, 0.86, 3.5]`), binary alpha `0/255`, palette lock, silhouette leg separation, and blind A/B Codex visual review (`A_BETTER`, `0` critical defects).
4. **Milestone 3 (`8b2d939`) — Original Hero: Chibi Sallet Knight (8 Gameplay Clips):**
   - Added `tools/sculta-rig/knight-sideview.sculta` & `tools/sculta-rig/knight-sideview.glb`, `SALLET_KNIGHT_STAMPS`, and default routing for `viewProfile: 'sideview-platformer'`.
   - Verified all 8 gameplay clips (`idle` 6f, `run` 8f, `attack` 12f, `jump` 4f, `fall` 3f, `dash` 6f, `hurt` 4f, `death` 8f) pass Layer 1–3 gates.
5. **Milestone 4 (`d441214`) — Second Character: Crypt Halberdier Enemy (5 Clips):**
   - Added `tools/sculta-rig/crypt-halberdier.sculta` & `tools/sculta-rig/crypt-halberdier.glb`, `CRYPT_HALBERDIER_STAMPS`, gunmetal-cobalt material ramps (`halberdierRamps`), and `character: 'knight' | 'halberdier'` selection across `sculta_bake`.
   - Verified `idle`, `run`, `attack`, `hurt`, and `death` pass Layer 1–3 gates with distinct silhouette & weapon separation from hero.
6. **Milestone 5 (`bca40c8`) — Platformer Macro-Tileset, 3-Layer Parallax & Contrast Gate:**
   - Added browser-safe `src/studio/platformer-environment.ts` (`PLATFORMER_ENV_PALETTE`, 14 `16x16` tiles in `buildPlatformerTileset`, seamless moonlit gothic `buildPlatformerParallaxLayers`, `measureFgBgContrastRatio`, and `composePlatformerDiorama`).
   - Verified zero `#120022` internal terrain mortar, binary alpha `0/255`, `fgBgContrastRatio >= 0.22` (`~0.30`), and Layer 3 Codex visual pass (`4/5` across all 6 rubric axes).
7. **Milestone 6 — Unity `6000.3.21f1` Platformer Vertical Slice & Legacy Blender Retirement:**
   - Added `buildPlatformerVerticalSlicePackage` in `src/node/studio/unity-export.ts` + `scripts/export-unity-platformer.ts` + `test/phase8-unity-platformer.test.ts` (exporting `sallet_knight` 8 clips + hitboxes, `crypt_halberdier` 5 clips + hitboxes, `16x16` tileset, `sky/far/mid/near` parallax layers, and `map.json` with solid ground & one-way ledges).
   - Added `integrations/unity/Runtime/LumaPlatformerWorld.cs`, `integrations/unity/Runtime/LumaPlatformerBehaviour.cs`, `BatchImportPlatformer` in `integrations/unity/Editor/LumaSpriteUnityImporter.cs`, `integrations/unity/Tests/EditMode/LumaPlatformerEditModeTests.cs`, `integrations/unity/Tests/PlayMode/LumaPlatformerPlayModeTests.cs`, and `integrations/unity/run-platformer.ps1`.
   - Retired `tools/blender-rig/` cleanly (`src/workbench/blender-bridge.ts` routes `blender_bake` compatibility calls via Sculta while keeping the 25-tool MCP surface intact; see `docs/AGENT_GUIDE.md`).

---

## 2. Verification Commands

- TypeScript & Vite Studio bundle: `npm run typecheck`, `npm run build`
- Full Node test suite: `npm test` (`test/**/*.test.ts`, including `test/repo-invariants.test.ts`, `test/phase8-*.test.ts`)
- Unity `6000.3.21f1` Platformer slice: `powershell -ExecutionPolicy Bypass -File integrations/unity/run-platformer.ps1`
- Unity `6000.3.21f1` Courtyard slice: `powershell -ExecutionPolicy Bypass -File integrations/unity/run-courtyard.ps1`

---

## 3. Recommended Next-Phase Roadmap

1. **Interactive Boss Encounter & Hazard Kit:** Add a heavy crypt boss rig (e.g., staggerable shield/telegraph phase + shockwave VFX tiles) plus spike/pit hazards reusing `evaluateSideviewClip` and `LumaPlatformerWorld`.
2. **Biome #2 Tilemap Set & Slope Support:** Extend `src/studio/platformer-environment.ts` with a second biome (e.g., Ember Catacombs / Candlelit Chapel), 45-degree slope tiles, animated torches/waterfalls, and foreground parallax silhouettes.
3. **Pixel Studio UI Side-View Timeline & Live Preview:** Surface `viewProfile: 'sideview-platformer'` controls, 1x/4x silhouette toggle, onion-skinning, and directional hitbox preview directly in `studio/pixel/`.
4. **Playable Windows/Web Vertical-Slice Build:** Wire audio SFX hooks onto `OnLumaAnimationEvent` (`attack_hit`, footsteps, jump/dash), title screen HUD, and automated `E8Build.cs` standalone Windows executable build verification.
