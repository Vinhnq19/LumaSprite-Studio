# LumaSprite-Studio — Handoff

> Updated 2026-12-20. Goal: an app where **AI agents create game-quality pixel art** (characters, animation, tiles) exported to Unity.
>
> **Now:** work follows the [T14.6–T18 roadmap](plans/T14.6-T18-game-asset-roadmap.md). T14.6 to T17 are done. T16C and T16D were closed by the owner after technical checks, T16E and T16F after play tests. The owner has since played T16G and approved it. T17 ([plan](plans/T17-stage-assembly-plan.md), stage assembly) was played, approved and closed on 2026-12-20. T17C (blacksmith, three clips) was approved and closed the same day. T18 has no plan yet. Resume at §6. The status below, §0 and parts of §3 to §5 describe the character-quality work before that roadmap.
>
> **Status on 2026-12-13:** the side-view platformer pipeline (Milestones 0–6, Flagship C1–C8) is complete. Phase A now uses **ImageGen master + pixel-harmony + manual agent touch-ups**. The owner judges art in blind pairwise rounds.
>
> - Painted frames beat the rig render on idle, run and attack (r5–r8). In the historical hand-painted rounds, no project sprite took a verdict from Warrior-V1.3 after r7's single tie (r8: 0/56, r9: 0/20).
> - The `game-pixel-painter` skill is installed (`.claude/skills/`) after it beat the same brief without it 14-2-0 (r9).
> - `r10-proportions` was prepared and remains optional. Hand-painting experiments stop here. In the idle still round, Knight tied Warrior and Chibi in both swaps, and Warrior beat Chibi 2–0 (§6).
> - The painted frames are not yet wired into the export pipeline.

## 0. Earlier master plan (before the T14.6–T18 roadmap)

Kept for its decisions on character quality. The current order of work is in the [roadmap](plans/T14.6-T18-game-asset-roadmap.md).

The product is reached in this order. Each phase ends at an owner gate; nothing later starts until the gate before it passes, except the plumbing in phase B, which may run in parallel.

| Phase | Goal | Gate (owner, blind pairwise unless stated) | State |
|---|---|---|---|
| **A. Quality bar on one character** | Knight idle, run and attack that read as hand-made game art | **G3:** each core clip takes ≥ 1/4 non-loss against Warrior in two sessions, *or* the owner declares it shippable | in progress with ImageGen master + pixel-harmony + manual agent touch-ups |
| **B. Productise the painted art** | Painted clips flow through the exporter into Unity | Unity slices re-run with painted idle/run/attack; owner accepts the in-game look | not started (owed since P1) |
| **C. Complete the character** | Jump, fall, dash, hurt, death; left-facing rule (mirror or paint) | each new clip beats the rig render; G3 for at least one action clip | not started |
| **D. Repeatable for new characters** | Crypt Halberdier, then an unarmoured character, from a text brief with `sprite-pipeline` | ≤ 1 agent-day and ≤ 1 owner-hour for 8 clips; clips beat the rig | not started |
| **E. Studio workflow** | Agent-paint panel / MCP tool around `pixel-grid.ts`; paint-over layer for owner touch-ups; built-in blind rounds | owner can produce a clip end to end inside the Studio | not started |
| **F. World art** | Side-view environments and Sculta props, resolution tiers (32/48/96/128), top-down Track B, Phase 9 content | per-asset blind rounds against a licensed reference | parked |

**Phase A after the 2026-12-12 decision**

1. Start with a brief and an original pixel art concept. Use a built-in image tool and Agent Sprite Forge for each master. Sizes ≤40 px get their own chibi concept and master. Hand-authored text grids plateaued against Warrior. Stop new hand-painting skill rounds (r11 onward).
2. Use pixel-harmony to group colours by material, clean at master resolution, downsample by area and rebuild the outline. Agents edit local defects on the resulting grids. Grid edits are mandatory at ≤40 px.
3. Check technical hygiene at every size. The owner alone judges quality in blind rounds. A still comparison guides the next animation pass. G3 still requires the clips or explicit owner acceptance.

---

## 1. Decisions that bind future work

| Decision (date) | What it means |
|---|---|
| **Agents only, no image models** (2026-12-11) | Only Claude, Antigravity and Codex create pixels. No diffusion, LoRA or video models, no GPU-cloud branches, and by default no hosted image generators (PixelLab, Retro Diffusion). The local GPU is a GTX 1650 with 4 GB. Background research: [Track A report](<research/reports/Toàn cảnh AI tạo pixel art.md>), [research guide](plans/quality-research-guide.md). |
| **Built-in image tools for concept and master** (2026-12-12, owner approved) | Supersedes the image-model ban in “Agents only, no image models” for these two stages only. Use Codex `image_gen` or built-in Antigravity, via the existing Claude Code executor skill when starting there. No local AI, paid APIs or external generation services. Use Forge locally for deterministic processing. Agents only touch up pixelized art. |
| **The owner is the only judge** (r1–r3) | Claude and Codex judges agree with each other (92%) but with the owner only 8–16%, and rank in reverse. An explicit-taste prompt v2 raised in-sample agreement to 72% and 54%, then fell to 38% out of sample. AI judges are **not** used for acceptance or as a direction check. Never let an agent score its own work. |
| **Acceptance by pairwise blind test (2AFC)** | This replaces the old "Layer 3 self-score ≥ 4.3" bar. Owner verdicts are collected in both A/B orders with `scripts/pairwise-review.ts`. Numeric gates (v1–v5) are hygiene filters only. |
| **Historical source through r10, agent-painted keyframes** (gate G2 passed, r5/r6) | The Sculta rig supplies reference poses, timing and directions as an underlay. A Claude agent paints the frames as text grids. Codex writes code and tooling but paints worse (r5: lost every pair). |
| Warrior-V1.3 is the reference; its pixels are licensed | Corpus at `d:/Download/Knight pack/Warrior-V1.3/Warrior/Individual Sprite`. Never commit its pixels. Derived numbers go in `test/fixtures/warrior-metrics.json`, and mixed or blind sheets go in gitignored `.cache/`. |
| **Claude painters may view Warrior locally; Codex never** (2026-12-12) | Viewing for an experiment only; nothing committed, design not copied. r8 m5 showed viewing it did not help (lost to m3 1-1-6). Codex gets derived numbers only. |
| **Historical hand-painting method through r10, `game-pixel-painter` and M3** (2026-12-12, r8 + r9) | Sketch passes (silhouette → 3 values → outline/details). Brief: [agent-paint-brief-v3.md](plans/agent-paint-brief-v3.md). Painters author pixels; scripts may stamp, shift or recolour painted shapes but not generate body shapes. |
| **Agent Sprite Forge scope** (2026-12-12) | The earlier rejection applied to its image API route. Use the local `pixel_look.py` request and extraction steps with the approved built-in generator. Never run its paid routing commands. |
| **Side-view scale and control standard** (2026-12-16, T15) | 16 px tiles, PPU 32, 320×208 camera, 32×64 px door opening. Floor edge is pivot + 1 (Ranger 59, Knight 54). Jump apex stays at the authored 15 px (Ranger) and 13 px (Knight) with the 260 ms launch, so a 16 px step cannot be climbed. Levels change height with 8 px steps and slopes, tested in Unity in T16B. Slopes rise 8 px per tile. Bodies walk up 8 px steps and onto dock ends without a jump (2026-12-16). Shallow water is walkable, deep water returns to the last safe ground. Ranger link frames on. Light from the upper left, 1 px dark outline. Both Hurts kept. Details: [T15](tasks/T15-unity-measure.md). |
| **Export IDs and Unity packages** (2026-12-16, T16A) | Export game assets from a Production collection, never by asset name. `exportId` belongs to a version group and stays through renames and new versions. Only approved assets are exported; drafts go to a separate `-draft` package and folder. Set origin and license per asset; never guess one. Frames and tags also keep their export names (`exports.json`, carried in backups); never delete that file. Details: [T16A](tasks/T16A-asset-data.md). |
| One commit per phase, straight to `main` | Commit messages end with the Co-Authored-By line. Do not push unless the owner asks. |
| **Side-view scale** (T15, 2026-12-16) | 16 px tiles, PPU 32, camera 320×208, 64 px doors, light from the top left, 1 px dark outline. Jump height stays at 15 px (Ranger) and 13 px (Knight) with a 260 ms wind-up |
| **Height changes** (T15, T16B) | 8 px steps that characters climb by themselves, and slopes rising 8 px per tile |
| **Mistfen look** (T16B) | Cold fog palette, concept A for colour, grass and soil, concept B for water edges, reeds and wood |
| **House and props** (T16C) | Stilt house in silver-grey wood with a mossy thatch roof. Doors face the viewer and open on a key press. New Mistfen props, the older props stay as they are |
| **Mistfen atmosphere** (T16D) | Concept A: flooded cypress forest. Backdrop layers are their own assets, exported as backdrop, never as props. Night copies come only from the style profile's `nightPalette`; only the warm window and lamp colours keep their day colour. Rain exists but starts off. Animated water is a separate 4-frame, 250 ms tileset; the old water tiles keep their IDs |
| **Agents may propose edits, the owner accepts** (T16A2) | One layer per handover, pixels only. The owner's later pixels are kept unless the owner chooses the draft |
| **Character proportions** (2026-12-19, T16E) | New side-view adults take the ferryman's proportions at 56 px hat to sole (ferryman 60, Ranger about 53): head with hat about 1/3 of the height, face at least 8 px high and 9 px wide. Approved characters keep their size. Canvas is chosen separately from the clips planned, with 2 px free after the widest frame; enlarge the canvas, never shrink the figure. Numbers and steps: `sprite-pipeline` skill, "Chuẩn tỉ lệ nhân vật" |

## 2. What the blind tests taught (do not relearn these)

All reports are in `docs/reports/quality-64/`.

- **Small parameter tweaks are invisible.** In [r2](reports/quality-64/pairwise-r2-knight-versions.md), eight Quality-64 commits gave 96 ties out of 108 judgments.
- **Matching reference metrics does not make sprites look better.**
  - The P1 idle matched Warrior's compactness and fill almost exactly and lost 12/12 ([r3](reports/quality-64/pairwise-r3-p1.md)).
  - Long held attack poses lost ([r4](reports/quality-64/pairwise-r4-attack.md)).
  - What won: the P1 run motion (stable torso, 0/1 px bob, 12/12) and thin broken smear arcs (r4).
- **Hand-painted beats rule-based polish.** Claude's text-grid idle beat the rig render ([r5](reports/quality-64/pairwise-r5-e1-idle.md) and [r6](reports/quality-64/pairwise-r6-e1b-idle.md), two sessions). Its attack beat the rig and tied Warrior once ([r7](reports/quality-64/pairwise-r7-e2-run-attack.md)).
- **Close pairs are noisy.** The same pair flipped 3 of 4 judgments between r5 and r6. The owner's self-agreement across sessions is 20/24, and every flip was between near-equal versions. Re-judge close results in a second session (`--session s2`) before acting on them.
- **Painting without the rig's poses beats painting over them; sketch passes win** ([r8](reports/quality-64/pairwise-r8-run-methods.md), two sessions). A value-only fix was invisible (3-1-4).
- **The skill helps, but single paintings vary a lot** ([r9](reports/quality-64/pairwise-r9-skill.md)): with skill 14-2-0 against without, yet the r8 m3 painting beat all four r9 paintings 4-0.
- **Weakness notes need explanations on screen.** With Vietnamese labels and hints (r9) the owner filled them in; "proportions" was ticked on every project run.
- **The owner answers every criterion the same way within a clip,** so rounds can ask only `overall` and `motion`, which takes about 2–4 minutes per round.

## 3. Current state of the code (`main`)

- **[pixel-harmony](PIXEL_HARMONY.md)** in [the workbench](../src/workbench/pixel-harmony.ts) and [CLI](../scripts/pixel-harmony.ts) provides material ramps, area reduction, grid edits and final PNG review. Amber fixtures cover 32/48/64 px. The earlier nearest 70→58 reduction broke outlines and 24 proximity-based colours left speckles. The approved 64 px version has 17 colours and 5.0% lone pixels (previously 10.6%), the 32 px version 12 and 5.2%.
- **[sprite-pipeline for Claude Code](../.claude/skills/sprite-pipeline/SKILL.md)** and [the identical agent skill](../.agents/skills/sprite-pipeline/SKILL.md) start with direct pixel art. Sizes ≤40 px require a separate chibi concept and grid edits. Keep trials in `.cache/sprites/` and review sheets in `out/review/` pending owner approval.

- **Sallet Knight render (rig pipeline):**
  - Run comes from P1 (`294bcf9`).
  - Idle is the `c200146` version.
  - Attack uses the `c200146` timing (12 frames) with thin broken arc smears (`3bd9d0c`).
  - Gate v5 (run centroid travel, IoU and flicker) applies to the Knight only. The Halberdier is waived with `todo` tests for v4 and v5.
- **Agent-painted Knight history (outside the exporter):** [`docs/reports/quality-64/p2-agent-paint/`](reports/quality-64/p2-agent-paint/). The cleanup retained notes. Retrieve earlier frame PNGs from `19c1870` into the ignored cache when needed.
  - `e1-idle/` is the style model for the character;
  - `e1b-idle/` is idle with motion matched to the rig (ties `e1-idle`);
  - `e2-run/` ties the rig run;
  - `e2-attack/` beats the rig attack.

  Historical `*-sheet.png` files were 1x/4x/silhouette filmstrips.
- **Tools:**
  - [`scripts/pairwise-review.ts`](../scripts/pairwise-review.ts) with [`src/workbench/pairwise.ts`](../src/workbench/pairwise.ts) runs blind rounds.
  - [`scripts/pixel-grid.ts`](../scripts/pixel-grid.ts) with [`src/workbench/pixel-grid.ts`](../src/workbench/pixel-grid.ts) converts frames to and from text grids and runs preview, lint and diff.
  - `scripts/review-sideview.ts` renders review sheets and also writes raw frames to `.cache/quality-64/<run>/frames/`.
  - `measureSilhouetteShape` and `measureSideviewMotion` are in `sideview-quality.ts`.
- **More painted runs:** [p3-run-methods/](reports/quality-64/p3-run-methods/) (r8 m1–m5, b1; **m3 is the best run so far**), [p4-r9-skill/](reports/quality-64/p4-r9-skill/), [p5-r10-proportions/](reports/quality-64/p5-r10-proportions/) (Codex-painted).
- **Plans:** [agent-pixel-plan.md](plans/agent-pixel-plan.md) (phases P0–P4), [post-r7-plan.md](plans/post-r7-plan.md) (diagnosis after r7). Briefs: v1 [agent-paint-brief.md](plans/agent-paint-brief.md), v2 (methods, r8), r9, v3 (historical), r10 (coordinator-only).
- **Tools added 2026-12-12:** `pairwise-review.ts prepare --warmup N`, blind weakness notes with Vietnamese hints, `score --rank` (Bradley–Terry, matrices, notes tally, warnings); `pixel-grid.ts skeleton` and `compose`; `scripts/clip-metrics.ts` (one line per clip).
- **Painter skill (installed 2026-12-12):** [`.claude/skills/game-pixel-painter/`](../.claude/skills/game-pixel-painter/README.md) packs animation craft (adapted from the MIT `with-pebbly/aseprite-ai-artist` rules) plus the owner's blind-round lessons. It passed r9 (14-2-0 with vs without). Paint briefs point to it ([agent-paint-brief-v3.md](plans/agent-paint-brief-v3.md)). The sources Codex found are listed in [pixel-skill-sources.md](research/reports/pixel-skill-sources.md).
- **Historical verification (`c3df647`):**
  - `npm run typecheck` passes; `test/pairwise.test.ts` 10/10.
  - Full `npm test` at `0b83667`: 204 tests, 202 pass, 0 fail, 2 todo.
  - **The Unity slices have not been re-run since P1** (`294bcf9`): run `run-platformer.ps1` and `run-courtyard.ps1` before closing the quality pass.

## 4. How to work in this repo

### Blind round (owner-judged)

```
node --experimental-strip-types scripts/pairwise-review.ts prepare --round <id> --source a=<dir> --source b=<dir> [--source warrior="d:/Download/Knight pack/Warrior-V1.3/Warrior/Individual Sprite"] --clips idle,run,attack --criteria overall,motion --seed N --warmup 4
node --experimental-strip-types scripts/pairwise-review.ts serve --round <id> --judge owner [--session s2]   # http://127.0.0.1:4777  ← A  → B  ↓/Space tie  Backspace undo
node --experimental-strip-types scripts/pairwise-review.ts score --round <id> --rank
```

- Each source directory has one subfolder per clip containing `NN.png` and an optional `durations.json`.
- Round data lives in `.cache/pairwise/<id>/`, which is gitignored.
- `score --rank` prints Bradley–Terry strengths, per-pair W-T-L for each criterion, the weakness-notes tally and verdict warnings (< 300 ms, same-side runs ≥ 6). Wilson intervals and session-to-session agreement were computed with a scratch script in r8–r9.
- Write each round's result to `docs/reports/quality-64/pairwise-<id>.md` as numbers only.

### Current sprite workflow

Invoke `$sprite-pipeline` or `/sprite-pipeline` once with the subject, name, view and sizes. Follow [Pixel harmony](PIXEL_HARMONY.md). Technical review is allowed. Keep acceptance blind and separate. Never import or commit the generated sprites before owner approval.

### Agent painting (historical r1–r10 protocol only)

1. Point each painter at [agent-paint-brief-v3.md](plans/agent-paint-brief-v3.md); the skill does the rest. Give each its own output folder in `.cache/` and its own scratch folder. For an A/B test, keep the round brief coordinator-only and put the one B-only line in the B prompts.
2. After each painter: `from-grid` from its grids must reproduce its PNGs, `lint` offPalette 0, 8 frames, durations, no frame copied from the one before, `preview`. Check transcripts for forbidden reads. Never look at or rate the art yourself.
3. Record tokens and minutes in a `costs.json` next to the outputs.

Costs so far per run (8 frames): Claude Opus subagent about 165–210k tokens and 14–21 minutes; Codex `gpt-6.2-sol` (effort medium) about 1.1–1.3M input tokens (95 % cached), 9–10k output, about 4 minutes. Codex lost every pair as an idle painter in r5; r10 is its first test with the skill.

### Codex as code executor

Codex runs through the `codex` MCP server: `gpt-6.2-sol` writes, `gpt-6.2-astra` reviews read-only (`gpt-6.3-astra` is listed but refused for a ChatGPT account, checked twice on 2026-12-12):

- Write long briefs to `.cache/briefs/<name>.md` and submit a one-line prompt pointing to the file. A very long inline prompt made `submit_task` fail once.
- At most two Codex tasks run at once; a third `submit_task` errors. A task can also fail at start with `CreateProcessAsUserW` error 5: check each task's status with `get_task`, not only its output files.
- Codex's sandbox blocks child processes (`EPERM`), so about 10 tests fail inside it, and it blocks `git` inside `review-sideview.ts`. Always re-run `npm test` yourself. Verify claimed byte-equality yourself with `cmp` on the frames.

### Other commands

- Typecheck: `npm run typecheck`
- Tests: `npm test`
- Unity: `powershell -ExecutionPolicy Bypass -File integrations/unity/run-platformer.ps1`, and the same with `run-courtyard.ps1`.
- Review sheets: `node --experimental-strip-types scripts/review-sideview.ts --character knight|halberdier --run <id>`
- Knowledge graph: `& "C:\Users\Vinh\AppData\Roaming\uv\tools\graphifyy\Scripts\graphify.exe" update . --force`

## 5. Pairwise results so far (owner)

- [idle-03](reports/quality-64/pairwise-idle-03.md): Knight beat E1 2–0 on overall and motion. Warrior beat Knight 2–0 on both criteria.

| Round | Question | Result |
|---|---|---|
| r1 | Knight `c200146` vs Warrior | Warrior 36/36. Claude and Codex judges picked the Knight in about 90% of trials. |
| r2 | Three Quality-64 versions | 96/108 ties; `c200146` slightly ahead. |
| r3 | P1 vs `c200146` vs Warrior | P1 run 12/12; P1 idle 0/12; P1 attack 1/12. Warrior won all. |
| r4 | Attack variants | Thin smear > base > long holds. |
| r5 + r6 (2 sessions) | Claude/Codex idle repaint vs rig | Claude E1 beat the rig 9/12 and E1b 8/8; Codex lost everything; gate G2 passed. |
| r7 | Claude run and attack repaint | Attack: beat the rig 2–0 and tied Warrior 1–1 overall. Run: tied the rig. |
| r8 + r8b (2 sessions) | Five painting methods on run; r7 attack replay | m3 (sketch passes) 42-3-11, first in both sessions; m5 (saw Warrior) and b1 (value only) did not help; Warrior 56-0-0. Attack replay: Warrior 4-0, painted beat rig 4-0. |
| r9 | Skill as one variable (run, 2+2 paintings) | With skill 14-2-0 against without; m3 (r8) beat all four; Warrior 20-0-0. Skill installed. |
| r10 | Crouched-run rule (Codex painters, 2+2) | **Prepared, not judged.** |

## 6. Next steps (where to resume)

**T17 is closed** (2026-12-20, after the owner's play test; [plan](plans/T17-stage-assembly-plan.md)). Next: T18, which needs an interview and a plan. **T17C is closed** too: a short stocky marsh blacksmith ([plan](plans/T17C-marsh-smith-plan.md)). Neon does all the creative work, Claude only runs commands, measures and reports. The owner picked design A; idle, run and jump were reworked after the first verdict (new trunk, limbs drawn from joints by `docs/tasks/T17C/rig.py`) and the owner approved them on `out/review/t17c/index.html`. They are on the Studio shelf (`smith-64-side`) and in the README, not in Unity, and have no night colours. The method for the next character is section 8 of the `sprite-pipeline` skill. What T17 left: T17A1 and T17A2 are done: the owner chose the boat, sounds and music, doors can lead to another scene (`ScenePlacement.link`), and area 1 is built from `scripts/mistfen-areas/area-1.txt` by `node scripts/mistfen-areas.ts`. Area 2 (T17B) was built from text by Neon; the owner approved both layouts. T17A3 is built: `run-marsh.ps1 -Areas` makes the stage (`MarshStage.cs`) and the play build `.cache/t17/play/LumaMarsh.exe`, which the owner approved. Films of a day and a night run are in `.cache/t17/film/`, local only. The owner said on 2026-12-20 that faults which do not affect the task may be left; play good enough to show is the goal.
  - Two scrolling areas joined by the door of a boathouse (the `house-6` building). The key from the chest opens it, and lighting the lamp in the second area ends the stage.
  - Studio keeps the layout and the door links, Unity keeps the rules. State is remembered during play only, never on disk.
  - The second area is built from text only by Antigravity's Neon Orchestrator, in small packets through `agy_task.py`; Codex Sol takes over only when the weekly quota is gone (owner, 2026-12-20). The rules for these calls are in the plan under "Phân vai". That is the T17B reuse test. T17C became a task of its own after T17.
  - Found while surveying: agents have no command that edits map cells, a Studio sound lasts 30 seconds at most, and the play build finds doors, chests and lamps by placement name, which breaks with two doors in one area.

**T16D is closed** (2026-12-18, owner's request after technical checks). Backdrop, fog, rain, animated water and night copies run in Studio and Unity; see the [T16D handoff](tasks/T16D-handoff.md) for the play build, rebuild commands and limits. The new backdrop assets are still drafts with licence "Chưa rõ". No play-test feedback from the owner yet.

**T16E and T16F are closed** (2026-12-19, after the owner's play tests). T16F: play build `.cache/t16f/play/LumaMarsh.exe`; the [plan](plans/T16F-items-ui-plan.md) says what each part does and how to rebuild it. **T16G (effects and sound) is closed too**; the owner played it and approved it. The T16G [plan](plans/T16G-effects-sound-plan.md) holds the owner's answers of 2026-12-19 and what can be taken from pixelfx. The owner approved it on 2026-12-19. After listening the owner said the sounds are fine and let Claude choose; the choices were made by measured rules and stand in the plan, and the owner can still swap any of them. T16G2 is done: sounds live in the project by hash, `production.cues` joins events to effects and sounds, and a collection with `cues: true` carries both in its Unity package. T16G3's play build is `.cache/t16g/play/LumaMarsh.exe`, rebuilt with `run-marsh.ps1 -Effects`. The owner confirmed look A on 2026-12-19. The player cannot reach water in that scene, so the splash is only proven by a test on the marsh map. Agents cannot hear: sounds are measured, the owner listens and chooses. The shelf in Studio now shows Forest Ranger, the ferryman, the bog toad, the chest and the grass tileset; the owner keeps the rights to this art and lets it be shown (`src/studio/pixel/mistfen-samples.ts`). Play build: `.cache/t16e/play/LumaMarsh.exe`, rebuilt with `pwsh -NoProfile -File integrations/unity/marsh/run-marsh.ps1 -Actors`. That run only reads the newest `.cache/t16e/draft-*`; `node scripts/mistfen-actors.ts` makes a new draft with new asset IDs. `scripts/mistfen-actors-check.ts` writes what the Unity tests compare against: Studio's own drawing of every clip frame in both directions, day and night, and a second package with renamed clips and repainted pixels.
  - `LumaActor` plays clips without an Animator and raises each frame event once (`Raised`), which T16G can use for footsteps. In the marsh it advances with the 10 ms simulation step, and blows are tested after every step.
  - An NPC rests two Idle passes, turns, then walks. A clip with `stepPx` (the toad's hop) only starts if it lands inside `range`.
  - The strike box of J is derived numbers: the columns the weapon covers beyond Idle in the two longest-reaching frames. Night sheets of Ranger and Knight exist only in the `-Actors` build.
  - The four talk lines and the item descriptions are in `MarshInterface.cs`. Studio has no place to enter them yet.
  - Studio keeps points, boxes and actions by frame ID, and a hopping toad slides 13 px at one even speed, hence `steps`. The assets in that draft still read licence "Chưa rõ"; the owner decided on 2026-12-19 that this is project art, shown but not free to reuse. Direction A was picked on 2026-12-18; the other choices follow the proposals in the [plan](plans/T16E-characters-creatures-plan.md). See also the [T16E brief](tasks/T16E-brief.md).

- T16E scope from the roadmap: reuse the motion library (`scripts/animate.ts`, `assets/motion-presets/`), one NPC with Idle, Walk, Talk and one creature with Move, React, Defeat, a front/back accessory test. Check facing, attach points, foot sliding, hitboxes and events. Do not force a creature onto a human skeleton.
- Carry over from T16D: characters and ySortSplit sheets have no night copy yet, so they keep day colours at night.
- Scale, tile and slope rules come from [T15](tasks/T15-unity-measure.md) and [T16B](tasks/T16B-terrain.md). Reuse `scripts/mistfen-art.ts` and `scripts/mistfen-terrain.ts`.
- Never send Ranger or Warrior pictures to image agents. Ranger keeps licence "Chưa rõ" and stays out of commits.
- Codex found real bugs in four review rounds on T16A2, some of them in fixes. Let the reviewer check the fixes too, and repeat new browser tests several times (`--repeat-each`).
- Tests that delete a folder a child process may still use must `await rm` from `node:fs/promises`. `rmSync` ignores `maxRetries` on Windows with Node 22 and 24, which kept CI red from 2026-12-15. A failed CI test is now named in the run's public annotations (`scripts/ci-reporter.js`).

### Earlier next steps (before T14)

> Work is split into task files for rotating agents: start at [docs/tasks/BOARD.md](tasks/BOARD.md) and follow [AGENTS.md](../AGENTS.md). Step 1 below is task T01.

1. **Idle still review complete.** In [still-02](reports/quality-64/pairwise-still-02.md), Knight tied Warrior twice, tied Chibi twice and beat E1 twice. Warrior beat Chibi 2–0. **T01 passes the pre-written rule** (Knight beat E1 in both orders; Knight vs Warrior not 0–2), so T03 (animate idle) may start. The [earlier run still](reports/quality-64/pairwise-knight-run-still-01.md) beat m3 2–0 and split 1–1 against Warrior. Both rounds evaluated still frames. For subsequent rounds, use matching poses and scales with [pairwise-review.ts](../scripts/pairwise-review.ts). Keep Warrior local and outside Codex's visual context.

   The 2026-12-13 standing trial used separate chibi (48×63) and standard (75×140) masters. The local sheet is at `out/review/red-plume-knight-sheet.png` and the retained prompts, masters, grids and final PNGs are in `.cache/sprites/red-plume-knight/`. These files are ignored by Git. Older preview PNGs and intermediate renders were removed. Run `$sprite-pipeline subject="red-plumed sallet knight, standing idle, facing right" name=red-plume-knight sizes=32,64,128` for a new sample on another machine.

   | Canvas | Colours | Lone pixels after edits |
   |---|---:|---:|
   | 32 px | 10 | 2.99% |
   | 64 px | 12 | 4.18% |
   | 128 px | 13 | 2.24% |

   The chibi needed manual eye and silhouette repairs despite passing the noise threshold. All three sizes passed technical checks. No asset import or art approval yet.

2. **Revise the Knight idle.** T03 missed its overall gate against Warrior in idle-03. The owner flagged stiffness. Revisit the idle and repeat the blind test before advancing. Animate from the master using Forge `pixel_look.py ask-pose` / `pose` and evaluate video2dsprite `pixel_motion.py` for motion processing. Preserve palette, framing, contact and timing. Test full clips with `overall,motion` against m3 (run) and Warrior. Complete the G3 checks for idle, run and attack.
3. **Optional historical r10 only.** The owner can still judge the prepared `r10-proportions` pool (88 trials including warm-ups). No r11+ hand-painting skill rounds. If the local round cache exists, use `node scripts/pairwise-review.ts serve --round r10-proportions --judge owner`, then `score --round r10-proportions --rank`. Otherwise recover the frame inputs below and prepare the pool per [the r10 brief](plans/agent-paint-brief-r10.md) with four warm-ups. A rebuilt pool has a new order unless the original seed is available.
4. After G3, connect the approved clips to `buildPlatformerVerticalSlicePackage` and Studio, then re-run both Unity slices before phases C–F.

To recover m3 and the optional r10 project sources after cleanup, extract **only** historical project frames to scratch space from the repo root. Use a fresh destination. No licensed reference is included.

```powershell
$dest = '.cache/pairwise-inputs'
New-Item -ItemType Directory -Path $dest
git archive -o "$dest/frames.zip" 19c1870 docs/reports/quality-64/p3-run-methods/m3 docs/reports/quality-64/p4-r9-skill/B1 docs/reports/quality-64/p5-r10-proportions
Expand-Archive "$dest/frames.zip" "$dest/history"
```

For a full run, copy each candidate's numbered PNGs into its own source's `run/` directory. Match timing across sources (the tool defaults to 100 ms per frame).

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
- **2026-12-12:**
  - Claude + Codex cross-review of r7 and the post-r7 plan (`c86512f`).
  - T0 tooling: warm-ups, weakness notes, warnings, Bradley–Terry (`e86165c`); Vietnamese reason hints (`c3df647`).
  - Skeleton/compose tools and brief v2 (`0b83667`); skill draft and source survey (`a4785c8`).
  - r8 methods round, two sessions (`836f21b`, `55ddd19`); r9 skill test (`0a4f849`, `5681d1c`).
  - Skill installed, brief v3, r10 prepared with Codex painters (`3cc3e70`).
