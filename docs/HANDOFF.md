# LumaSprite-Studio — Handoff

> Updated 2026-12-11. Goal: an app where **AI agents create game-quality pixel art** (characters, animation, tiles) exported to Unity.
>
> **Status:** the side-view platformer pipeline (Milestones 0–6, Flagship C1–C8) is complete. The quality track has moved from tuning a rule-based renderer to **AI agents painting pixels by hand**. Two pieces of evidence support the move:
>
> - Blind pairwise tests judged by the owner show Claude-painted frames beat the rig render on idle (9/12 and 8/8) and attack (2–0), and tie on run.
> - A Claude-painted attack is the first project sprite to take any judgment from the hand-drawn reference Warrior-V1.3 (1–1 overall).
>
> The painted frames are not yet wired into the export pipeline (see §6).

---

## 1. Decisions that bind future work

| Decision (date) | What it means |
|---|---|
| **Agents only, no image models** (2026-12-11) | Only Claude, Antigravity and Codex create pixels. No diffusion, LoRA or video models, no GPU-cloud branches, and by default no hosted image generators (PixelLab, Retro Diffusion). The local GPU is a GTX 1650 with 4 GB. Background research: [Track A report](<research/reports/Toàn cảnh AI tạo pixel art.md>), [research guide](plans/quality-research-guide.md). |
| **The owner is the only judge** (r1–r3) | Claude and Codex judges agree with each other (92%) but with the owner only 8–16%, and rank in reverse. An explicit-taste prompt v2 raised in-sample agreement to 72% and 54%, then fell to 38% out of sample. AI judges are **not** used for acceptance or as a direction check. Never let an agent score its own work. |
| **Acceptance by pairwise blind test (2AFC)** | This replaces the old "Layer 3 self-score ≥ 4.3" bar. Owner verdicts are collected in both A/B orders with `scripts/pairwise-review.ts`. Numeric gates (v1–v5) are hygiene filters only. |
| **Agent-painted keyframes are the primary art source** (gate G2 passed, r5/r6) | The Sculta rig supplies reference poses, timing and directions as an underlay. A Claude agent paints the frames as text grids. Codex writes code and tooling but paints worse (r5: lost every pair). |
| Warrior-V1.3 is the reference; its pixels are licensed | Corpus at `d:/Download/Knight pack/Warrior-V1.3/Warrior/Individual Sprite`. Never commit its pixels. Derived numbers go in `test/fixtures/warrior-metrics.json`, and mixed or blind sheets go in gitignored `.cache/`. |
| One commit per phase, straight to `main` | Commit messages end with the Co-Authored-By line. Nothing has been pushed yet. |

## 2. What the blind tests taught (do not relearn these)

All reports are in `docs/reports/quality-64/`.

- **Small parameter tweaks are invisible.** In [r2](reports/quality-64/pairwise-r2-knight-versions.md), eight Quality-64 commits gave 96 ties out of 108 judgments.
- **Matching reference metrics does not make sprites look better.**
  - The P1 idle matched Warrior's compactness and fill almost exactly and lost 12/12 ([r3](reports/quality-64/pairwise-r3-p1.md)).
  - Long held attack poses lost ([r4](reports/quality-64/pairwise-r4-attack.md)).
  - What won: the P1 run motion (stable torso, 0/1 px bob, 12/12) and thin broken smear arcs (r4).
- **Hand-painted beats rule-based polish.** Claude's text-grid idle beat the rig render ([r5](reports/quality-64/pairwise-r5-e1-idle.md) and [r6](reports/quality-64/pairwise-r6-e1b-idle.md), two sessions). Its attack beat the rig and tied Warrior once ([r7](reports/quality-64/pairwise-r7-e2-run-attack.md)).
- **Close pairs are noisy.** The same pair flipped 3 of 4 judgments between r5 and r6. The owner's self-agreement across sessions is 20/24, and every flip was between near-equal versions. Re-judge close results in a second session (`--session s2`) before acting on them.
- **The owner answers every criterion the same way within a clip,** so rounds can ask only `overall` and `motion`, which takes about 2–4 minutes per round.

## 3. Current state of the code (`main`)

- **Sallet Knight render (rig pipeline):**
  - Run comes from P1 (`294bcf9`).
  - Idle is the `c200146` version.
  - Attack uses the `c200146` timing (12 frames) with thin broken arc smears (`3bd9d0c`).
  - Gate v5 (run centroid travel, IoU and flicker) applies to the Knight only. The Halberdier is waived with `todo` tests for v4 and v5.
- **Agent-painted Knight frames (best art so far, not yet used by the exporter):** [`docs/reports/quality-64/p2-agent-paint/`](reports/quality-64/p2-agent-paint/). Each folder holds the text grids (`NN.txt`), the PNGs, `durations.json` and the painter's `notes.md`:
  - `e1-idle/` is the style model for the character;
  - `e1b-idle/` is idle with motion matched to the rig (ties `e1-idle`);
  - `e2-run/` ties the rig run;
  - `e2-attack/` beats the rig attack.

  The `*-sheet.png` files are 1x/4x/silhouette filmstrips.
- **Tools:**
  - [`scripts/pairwise-review.ts`](../scripts/pairwise-review.ts) with [`src/workbench/pairwise.ts`](../src/workbench/pairwise.ts) runs blind rounds.
  - [`scripts/pixel-grid.ts`](../scripts/pixel-grid.ts) with [`src/workbench/pixel-grid.ts`](../src/workbench/pixel-grid.ts) converts frames to and from text grids and runs preview, lint and diff.
  - `scripts/review-sideview.ts` renders review sheets and also writes raw frames to `.cache/quality-64/<run>/frames/`.
  - `measureSilhouetteShape` and `measureSideviewMotion` are in `sideview-quality.ts`.
- **Plans:** [agent-pixel-plan.md](plans/agent-pixel-plan.md) holds the phases and every result. [agent-paint-brief.md](plans/agent-paint-brief.md) is the shared painting brief.
- **Painter skill (installed 2026-12-12):** [`.claude/skills/game-pixel-painter/`](../.claude/skills/game-pixel-painter/README.md) packs animation craft (adapted from the MIT `with-pebbly/aseprite-ai-artist` rules) plus the owner's blind-round lessons. It passed r9 (14-2-0 with vs without). Paint briefs point to it ([agent-paint-brief-v3.md](plans/agent-paint-brief-v3.md)). The sources Codex found are listed in [pixel-skill-sources.md](research/reports/pixel-skill-sources.md).
- **Verification at the last code commit (`3bd9d0c`):**
  - `npm run typecheck` passes.
  - `npm test` gives 195 pass, 0 fail, 2 todo after the grid tool commit `0464f7b`.
  - **The Unity slices have not been re-run since P1** (`294bcf9`): run `run-platformer.ps1` and `run-courtyard.ps1` before closing the quality pass.

## 4. How to work in this repo

### Blind round (owner-judged)

```
node --experimental-strip-types scripts/pairwise-review.ts prepare --round <id> --source a=<dir> --source b=<dir> [--source warrior="d:/Download/Knight pack/Warrior-V1.3/Warrior/Individual Sprite"] --clips idle,run,attack --criteria overall,motion --seed N
node --experimental-strip-types scripts/pairwise-review.ts serve --round <id> --judge owner [--session s2]   # http://127.0.0.1:4777  ← A  → B  ↓/Space tie  Backspace undo
node --experimental-strip-types scripts/pairwise-review.ts score --round <id> --subject a --opponent b
```

- Each source directory has one subfolder per clip containing `NN.png` and an optional `durations.json`.
- Round data lives in `.cache/pairwise/<id>/`, which is gitignored.
- With 3 or more sources, per-pair tallies are easiest to read with a short script over `round.json` and `verdicts/*.jsonl`; earlier sessions did this inline.
- Write each round's result to `docs/reports/quality-64/pairwise-<id>.md` as numbers only.

### Agent painting

1. Render the underlay with `review-sideview.ts --run <id>`, then convert it with `pixel-grid.ts to-grid --palette knight`.
2. Spawn one Claude subagent per clip. Point it at `docs/plans/agent-paint-brief.md`, the underlay folder, and the style model `docs/reports/quality-64/p2-agent-paint/e1-idle/00.txt`.
3. Outputs go to `.cache/p2/...`. After each one, check `lint` (offPalette must be 0) and `preview`.

A clip takes about 15–20 minutes and about 200k subagent tokens. Long jobs can hit the 5-hour usage limit; resume the same agent with SendMessage instead of restarting it.

### Codex as code executor

Codex runs through the `codex` MCP server (`gpt-6.2-sol`), using the `codex-orchestrator` skill:

- Write long briefs to `.cache/briefs/<name>.md` and submit a one-line prompt pointing to the file. A very long inline prompt made `submit_task` fail once.
- Codex's sandbox blocks child processes (`EPERM`), so about 10 tests fail inside it, and it blocks `git` inside `review-sideview.ts`. Always re-run `npm test` yourself. Verify claimed byte-equality yourself with `cmp` on the frames.

### Other commands

- Typecheck: `npm run typecheck`
- Tests: `npm test`
- Unity: `powershell -ExecutionPolicy Bypass -File integrations/unity/run-platformer.ps1`, and the same with `run-courtyard.ps1`.
- Review sheets: `node --experimental-strip-types scripts/review-sideview.ts --character knight|halberdier --run <id>`
- Knowledge graph: `& "C:\Users\Vinh\AppData\Roaming\uv\tools\graphifyy\Scripts\graphify.exe" update . --force`

## 5. Pairwise results so far (owner)

| Round | Question | Result |
|---|---|---|
| r1 | Knight `c200146` vs Warrior | Warrior 36/36. Claude and Codex judges picked the Knight in about 90% of trials. |
| r2 | Three Quality-64 versions | 96/108 ties; `c200146` slightly ahead. |
| r3 | P1 vs `c200146` vs Warrior | P1 run 12/12; P1 idle 0/12; P1 attack 1/12. Warrior won all. |
| r4 | Attack variants | Thin smear > base > long holds. |
| r5 + r6 (2 sessions) | Claude/Codex idle repaint vs rig | Claude E1 beat the rig 9/12 and E1b 8/8; Codex lost everything; gate G2 passed. |
| r7 | Claude run and attack repaint | Attack: beat the rig 2–0 and tied Warrior 1–1 overall. Run: tied the rig. |

## 6. Next steps (priority order)

> **Superseded on 2026-12-12 by [post-r7-plan.md](plans/post-r7-plan.md)** (Claude + Codex cross-review). It replays r7 first, lifts the rotoscope lock on run and attack, and tests a value-overshoot fix. Items 3–5 below wait until the core clips win repeatably. Item 1's plumbing runs in parallel.
>
> **r8 (2026-12-12, sessions s1 + s2):** [pairwise-r8-run-methods.md](reports/quality-64/pairwise-r8-run-methods.md). Sketch passes (m3) win the run: 42-3-11, at least 3/4 non-loss against every other method in both sessions. Viewing Warrior (m5) and a value-only fix (b1) did not help. Warrior still 56-0-0. Next: r9 tests the `game-pixel-painter` skill as the only variable, with m3 as the method.
> **r9 (2026-12-12):** [pairwise-r9-skill.md](reports/quality-64/pairwise-r9-skill.md). The `game-pixel-painter` skill passed: with skill 14-2-0 against without (motion 8-0-0). The r8 m3 painting still beat all four r9 paintings, so painter variance is large; proportions are the common complaint.

1. **Wire painted frames into the product.** Add a "painted clip" source so `buildPlatformerVerticalSlicePackage` and the Studio can use the grids in `p2-agent-paint/` instead of the rig render for idle and attack (and run, if a repaint wins). Decide where the canonical painted assets live, for example `assets/characters/sallet-knight/<clip>/`. Then re-run both Unity slices (owed since P1).
2. **Run repaint v2.** Keep the leaning torso and per-frame upper-body variation of the rig run, which the owner liked, instead of the rigid copied torso. Judge it against the rig run and `e2-run`. Optionally re-judge r7 in a second session first.
3. **Remaining Knight clips and facing:** paint jump, fall, dash, hurt and death. Decide whether left-facing is mirrored (the usual practice for side-view pixel art) or painted, and check the asymmetric details (sword hand, plume).
4. **Cost per new character (P3):** paint the Crypt Halberdier, and then a third, unarmoured character, from a text brief plus a rig underlay, using `e1-idle` as the style reference. Measure agent time and owner time per character. The plan's target is ≤ 1 agent-day and ≤ 1 owner-hour for 8 clips.
5. **Studio workflow (P4):** an agent-paint panel or MCP tool around `pixel-grid.ts`, and a paint-over layer for owner touch-ups.
6. Later, unchanged from before:
   - Unity Pixel Perfect Camera and pixel-grid snapping.
   - Resolution tiers (32/48/96/128).
   - Side-view environment and Sculta props: replace the flat `sin`-wave mountains in `src/studio/platformer-environment.ts`, build a prop library.
   - Top-down Track B sync ([track-b-environment-art.md](plans/track-b-environment-art.md)).
   - Phase 9 gameplay content (Crypt Boss, Biome #2, live preview in `studio/pixel/`).
   - An optional `topdown-4dir` backport.

## 7. History (compressed)

- **Milestones 0–6 (`476ce7d` … `d1b1767`):**
  - Warrior-calibrated side-view gate.
  - Sculta 3/4 camera, poses and craft stamps.
  - Sallet Knight (8 clips) and Crypt Halberdier (5 clips).
  - Platformer tileset and 3-layer parallax.
  - Unity `6000.3.21f1` vertical slice.
  - Legacy Blender retired.
- **Flagship pass C1–C8 (`085c0cd`, `3fd5c0f`, …):**
  - Heavy stamps with head, body and cape variants.
  - Per-character palettes.
  - Swept smears (arc/cleave/thrust).
  - Polearm choreography.
  - Gate v2.
- **Quality-64 (baseline `97b3ffb` → `c200146`):**
  - Review harness, gate v3 (noise), elbow joints, value pass, gate v4 (value structure) and the Warrior gap analysis ([warrior-gap-analysis.md](reports/quality-64/warrior-gap-analysis.md)).
  - Self-scores rose from 3.08 to 3.79, but the blind tests showed the owner barely saw the changes.
- **This session (2026-12-11):**
  - Track A research (`1c74612`).
  - Agents-only plan (`9bec1ee`).
  - Pairwise tool P0.2 (`0446c42`) and judge calibration P0.3 (`200938c`, `472c786`, `753f068`).
  - P1 motion layer (`294bcf9`), P1b combine (`6c7fc5c`) and P1c thin smears (`3bd9d0c`).
  - Grid tool and paint brief (`0464f7b`), E1/E1b/E2 painting with rounds r5–r7.
