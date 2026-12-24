# LumaSprite-Studio — Handoff

> Updated 2026-12-24 after T43. Goal: an app where **AI agents create game-quality pixel art** (characters, animation, tiles) exported to Unity.
> History before the cleanup is preserved at git tag `truoc-don-dep`.

## 1. Decisions that bind future work

| Decision (date) | What it means |
|---|---|
| **Agents only, no image models** (2026-12-11) | Only Claude, Antigravity and Codex create pixels. No diffusion, LoRA or video models, no GPU-cloud branches, and by default no hosted image generators (PixelLab, Retro Diffusion). Local GPU is a GTX 1650 (4 GB). |
| **Built-in image tools for concept and master** (2026-12-12) | Supersedes the ban above for those two stages only. Use Codex `image_gen` or built-in Antigravity. No local AI, paid APIs or external generation services. Use Forge locally for deterministic processing; agents only touch up pixelized art. |
| **The owner is the only judge** (r1–r3) | AI judges agree with each other (92%) but with the owner only 8–16% (v2 prompt: 72%/54% in-sample, 38% out of sample). Never use AI judges for acceptance or let an agent score its own work. The owner now judges on review pages, side by side. |
| **Warrior-V1.3 is licensed; Codex never sees it** (2026-12-12) | Corpus at `d:/Download/Knight pack/Warrior-V1.3/Warrior/Individual Sprite`. Never commit its pixels or copy its design. Derived numbers go in `test/fixtures/warrior-metrics.json`; scratch sheets go in gitignored `.cache/`. Claude may view it locally for experiments; Codex gets derived numbers only. Never send Ranger or Warrior pictures to image agents. |
| **Agent Sprite Forge scope** (2026-12-12) | Use only the local `pixel_look.py` request and extraction steps with the approved built-in generator. Never run its paid routing commands. |
| **Side-view scale and controls** (2026-12-16, T15) | 16 px tiles, PPU 32, 320×208 camera, 32×64 px door opening. Floor edge is pivot + 1 (Ranger 59, Knight 54). Jump apex stays at 15 px (Ranger) and 13 px (Knight) with a 260 ms launch, so a 16 px step cannot be climbed. Shallow water is walkable; deep water returns to the last safe ground. Ranger link frames on. Light from the upper left, 1 px dark outline. Both Hurts kept. |
| **Height changes** (T15, T16B) | 8 px steps that bodies walk up automatically (including dock ends) without jumping, and slopes rising 8 px per tile. |
| **Export IDs and Unity packages** (2026-12-16, T16A) | Export from a Production collection, never by asset name. `exportId` belongs to a version group and survives renames/versions. Only approved assets export; drafts go to `-draft`. Keep `exports.json` (carried in backups); never delete it. Details: [T16A](tasks/T16A-asset-data.md). |
| **Mistfen look** (T16B) | Cold fog palette; concept A for colour, grass and soil; concept B for water edges, reeds and wood. |
| **House and props** (T16C) | Stilt house in silver-grey wood with a mossy thatch roof. Doors face the viewer and open on a key press. New Mistfen props; older props stay as they are. |
| **Mistfen atmosphere** (T16D) | Concept A: flooded cypress forest. Backdrop layers are their own assets, exported as backdrop, never props. Night copies come only from the style profile's `nightPalette`; warm window and lamp colours keep their day colour. Rain starts off. Animated water is a separate 4-frame, 250 ms tileset; old water tiles keep their IDs. |
| **Agents propose edits, owner accepts** (T16A2) | One layer per handover, pixels only for agents. The owner may also change frame durations on the Animation desk (2026-12-24, T43). The owner's later pixels are kept unless the owner chooses the draft. |
| **Character proportions** (2026-12-19, T16E) | New side-view adults follow the ferryman's proportions at 56 px hat to sole (ferryman 60, Ranger ~53): head with hat ~1/3 height, face ≥ 8 px high and 9 px wide. Approved characters keep their size. Choose canvas separately with 2 px free after the widest frame; enlarge canvas, never shrink the figure. See `sprite-pipeline` skill, "Chuẩn tỉ lệ nhân vật". |
| **T17C limb drawing** (2026-12-20) | New characters draw limbs from joints (`sprite-pipeline` skill, section 8; reference rig in [`docs/tasks/T17C/rig.py`](tasks/T17C/rig.py)). |
| **Top-down walk** (2026-12-22, T26) | 50 px a second (1.5x the first trial), as fast up and down as sideways: `depth` 1 in the profile and in `LumaTopdownActor`. Run 100 px a second; short sword that shows only in the attack (T28). |
| **Top-down look** (2026-12-22, T34) | New top-down characters use `"style": "soft"`: tapered limbs with elbows and knees, limbs lit from the upper left in all 8 directions, ink only on the outside, the face and weapons. Hair, hat, beard and coat are shaded as rounded volumes and feet land on the heel (T38). Courier v6 and miner v4 replace the earlier versions. |
| **Unity game bar** (2026-12-20) | Good enough to show; faults that do not affect the task may stay. |
| **Licences** (2026-12-20) | Code: MIT with Commons Clause (use and change freely, do not sell it), [`LICENSE`](../LICENSE). Project art and sounds: all rights reserved, [`LICENSE-ART.md`](../LICENSE-ART.md). Knight base and old RPG props: CC0. Set origin and licence per asset and never guess one; a new asset stays `"Chưa rõ"` until the owner decides. |
| **Antigravity routing** (2026-12-20) | Call Antigravity only through `agy_task.py` with small packets. Codex Sol takes over only when the weekly quota is gone. |
| **Git** | One commit per phase straight to `main`, ending with a `Co-Authored-By` line. Do not push unless the owner asks. |

## 2. What the owner's reviews taught

Full notes in [`docs/lessons/painting.md`](lessons/painting.md). For 8-direction characters, weapons and attacks: [`docs/lessons/topdown.md`](lessons/topdown.md).

- **Hand-painted beats rule-based polish**; matching reference numbers (compactness, fill) never makes sprites look better.
- **Small parameter tweaks are invisible** at 1x in the filmstrip. Fix motion before value.
- **Runs need a stable torso** (0–1 px bob, 2 max); put the life in limbs, plume and cloth instead.
- **Thin, broken smear arcs** beat base smears and long held attack poses (avoid wind-up > 50 ms on player attacks).
- **Sketch passes win** (silhouette → 3 value masses → outline/details); painting without the rig's poses beat painting over them.
- **A shiny, over-rendered or dark/muddy look loses**; keep shapes thin and clean with few highlights (old "dark mass as anchor" rule is retired).
- **Flicker and proportions are judged by eye**, not by metrics; close pairs flip easily, so treat 1-verdict margins as ties.
- **Two paintings with the same method vary a lot**; judge a method on multiple paintings, never one.

## 3. What is in the repo

- **Studio & pixel workbench:** [`pixel-harmony`](PIXEL_HARMONY.md) (`src/workbench/pixel-harmony.ts`, `scripts/pixel-harmony.ts`), `src/workbench/pixel-grid.ts` / `scripts/pixel-grid.ts`, and `src/studio/pixel/mistfen-samples.ts` (shelf includes Forest Ranger, ferryman, bog toad, chest, grass tileset, and `smith-64-side`).
- **Skills:** [`sprite-pipeline`](../.claude/skills/sprite-pipeline/SKILL.md) (mirrored at [`.agents/skills/sprite-pipeline/`](../.agents/skills/sprite-pipeline/SKILL.md)) defines the active sprite workflow. `topdown-character` (T23, trial approved 2026-12-22) makes 8-direction top-down characters with `scripts/topdown8.py`; `scripts/topdown8-studio.ts` puts them in a Studio project and the Unity importer builds a `LumaTopdownActor` prefab (T24) with collision and drawing order by foot (T25); test yard: `scripts/topdown8-yard.ts`.
- **Reference notes:** [`BOARD.md`](tasks/BOARD.md), [`LOG.md`](tasks/LOG.md), [`AGENT_GUIDE.md`](AGENT_GUIDE.md), [`animation/README.md`](animation/README.md), plus [`T16A`](tasks/T16A-asset-data.md), [`T16A2`](tasks/T16A2-agent-props-tiles.md), [`T16B`](tasks/T16B-terrain.md), [`T16C`](tasks/T16C-handoff.md) and [`T17C/`](tasks/T17C/rig.py).
- **Unity:** `integrations/unity/marsh`, `integrations/unity/measure` (Runtime and Editor used by `marsh`), and the importer test scripts (`run-courtyard.ps1`, `run-platformer.ps1`, `run-collection-links.ps1`, `t16a-acceptance.ts`, `export-unity-*.ts`).
- **Old reports, plans and pairwise rounds** were removed in T18; recover from tag `truoc-don-dep` if ever needed.

## 4. How to work here

- Start at [`AGENTS.md`](../AGENTS.md) and [`docs/tasks/BOARD.md`](tasks/BOARD.md).
- For new sprites, invoke `$sprite-pipeline` / `/sprite-pipeline` and follow [`PIXEL_HARMONY.md`](PIXEL_HARMONY.md). Keep trials in `.cache/sprites/` and review sheets in `out/review/` for owner approval.
- Commands: `npm run typecheck`, `npm test`, and `npm run build`.
- Agents cannot hear audio: measure sounds and let the owner listen and choose.
- Codex runs via the `codex` MCP server (`gpt-6.2-sol` writes, `gpt-6.2-astra` reviews read-only; sandbox blocks child processes, so re-run `npm test` yourself). Put long briefs in `.cache/briefs/<name>.md`.
- On Windows, tests deleting folders a child process may hold must `await rm` from `node:fs/promises` (`rmSync` ignores `maxRetries` on Node 22/24).

- **Two languages:** the Studio is written in Vietnamese. `studio/i18n/language.ts` swaps the texts on the page for the English ones in `studio/i18n/en.json` (EN button, or `?lang=en`). After adding or changing a Vietnamese text in `studio/` or `src/`, run `node scripts/studio-words.ts` to list what has no English and add it to `en.json`; `test/studio-english.test.ts` fails otherwise. Text drawn on a canvas needs `t()`. Keep `README.md` and `README.en.md` in step. CLI and MCP messages are Vietnamese only.

## 5. The Mistfen game in Unity

- **Source:** `integrations/unity/marsh`, `integrations/unity/measure` (Runtime and Editor are used by `marsh`), and `scripts/mistfen-*`.
- **Build & test:** `pwsh -NoProfile -File integrations/unity/marsh/run-marsh.ps1 -Areas`. Requires Unity `6000.3.21f1` and local data in `.cache/t16c` through `.cache/t17` (not in git, so a fresh clone cannot build the game).
- **Play build:** `.cache/t17/play/LumaMarsh.exe`. **One Unity Editor at a time** (the PC is short of RAM).
- **Backup:** the local data (`.cache`, `out`, `projects`, character media) is in no repository. The owner keeps `LumaSprite-sao-luu-2026-12-20.zip` outside the repo, with a git bundle, checksums and `khoi-phuc.ps1`. Restore with that script only: the game build takes the newest `draft-*` folder by its time, which a plain unzip loses. It holds Ranger art, so it is never published. The newest is `LumaSprite-sao-luu-2026-12-22-b.zip` (courier v6, miner v4 and their Studio projects, restored and checked). Keep all three: only the one of 2026-12-20 holds the files deleted in T22 and `LumaMarsh.exe`. Make a new one after work that adds local sources.
- **What the game build needs locally** (checked 2026-12-20 by a rebuild from an empty Unity project): the source drafts `.cache/t16c/draft-7lnWBf`, `t16d/draft-tMAbWj` and `layers`, `t16e/draft-mlVO4c`, `t16f/draft-Fto4my`, `t16g/draft-6dae7C` with `fix`, `wav` and `picks.json`, and `t17/draft-2ZaNZv` with `wav`, `picks.json` and `boats.json`, plus `out/review`. Old takes, reference videos and listening pages were deleted in T22 and exist only in the zip of 2026-12-20, so never overwrite that zip. After a build, `.cache/t17/unity` (about 1.3 GB) may be deleted.
- **Browser build:** `run-marsh.ps1 -Areas -Web` writes `.cache/t17/play-web` (needs Web Build Support in the Unity Hub). The page is `integrations/unity/marsh/web/index.html`. The published copy is the single commit of the branch `gh-pages`, served at https://vinhnq19.github.io/LumaSprite-Studio/. The owner approved publishing this build with its Ranger art and sounds (2026-12-20).
- **Release:** pushing a tag `v*` runs `.github/workflows/release.yml`, which publishes `docs/releases/<tag>.md`.
- **Film a run:** set `LUMA_STAGE_FILM=<folder>` and pass `-Filter FilmOfTheWholeStage`.
- **Stage rules:** two scrolling areas joined by the boathouse door (`house-6`); the chest key opens it, lighting the lamp in area 2 ends the stage. Studio keeps layout and door links; Unity keeps the rules. State lives only in memory during play, never on disk.
- **Runtime notes:** `LumaActor` plays clips without an Animator, advancing on the 10 ms simulation step and raising each frame event once (`Raised`); blows are tested after every step. NPCs rest two Idle passes, turn, then walk. A clip with `stepPx` (the toad's hop) only starts if it lands inside `range`. The J strike box is derived from weapon columns beyond Idle in the two longest-reaching frames. Doors lead where their Studio link says (`LumaDoor`).

## 6. Next steps (where to resume)

T18 (cleanup), T19 (licences, map tools for agents), T20 (English Studio and README) T21 (backup, browser demo, v1.1.0) T22 (local data cleanup), T23 to T33 (top-down characters: courier and miner, Unity actor, backup) and T34 to T40 (their new look, licences, the art standard, new backup) and T41 (head and neck reminders in `art-check`) and T42 (the Animation desk opens the chosen tag of the open character) and T43 (frame durations there) are done. Nothing is planned; **the owner names the next task.**

Open points:
- Assets inside local Studio projects still say `"Chưa rõ"` in their licence field.
- The marsh blacksmith (`smith-64-side`) has no night colours and is not in Unity yet.
- Agents edit map cells with `get_map` / `edit_map` (MCP), but have no command to place props and characters in a scene.
- Studio has no place to enter talk lines or item descriptions (currently in `MarshInterface.cs`).
