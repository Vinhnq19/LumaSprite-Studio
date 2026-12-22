# Agent instructions (Claude Code, Codex, Antigravity)

This repo is worked on by several agents **in rotation**. Each session picks up where the last one stopped,
using files only. Follow this protocol every time.

## Start of a session

1. Read `docs/HANDOFF.md` §1 (binding decisions) and §6 (next steps).
2. Read `docs/tasks/BOARD.md`, then the last 10 entries of `docs/tasks/LOG.md`.
3. Take the **first task whose status is `ready`** (or the one the owner named). Set it to `in progress`,
   write your agent name and the date on its BOARD row. Read the task file fully before acting.
4. If the task says it needs the owner (blind judging, licensed files, approval), do every step up to that
   point, then stop: set the task to `waiting-owner` and say exactly what the owner must run.

## End of a session (always, even if unfinished)

Append to `docs/tasks/LOG.md`:

```
## YYYY-MM-DD HH:MM · <agent> · <task id>
- Done: <what changed, file paths, commit id>
- Checks: <commands run and their real results, e.g. "npm test 215/215 pass">
- State: <ready | in progress | waiting-owner | blocked | done> — <why>
- Next: <the exact next step for whoever comes next>
```

Update the task's row in BOARD.md to the same state. If the next agent needs a long brief, put it in the
task file, not in LOG.md.

## Rules that bind every agent

- **The owner is the only judge of art.** Never score, rank or describe the quality of sprites as a verdict,
  and never let an agent judge its own work. Technical checks (colours, lone-pixel %, outline) are allowed.
- **Warrior-V1.3 is licensed.** Never commit or upload its pixels. Derived numbers only in the repo.
  Codex never opens or views Warrior images.
- **Sprites:** use `sprite-pipeline` for stills and side-view characters, `sprite-animation` for clips from Blender
  poses, sheets or native frames, and `topdown-character` for characters that move in 8 directions. Clean pixels with
  `scripts/pixel-harmony.ts`. No nearest-neighbour resizing, no upscaling of pixelized art, no paid image/video APIs,
  no local AI models.
- **Art standard:** new characters follow [`docs/ART_STANDARD.md`](docs/ART_STANDARD.md). Run `node scripts/art-check.ts` before the owner
  reviews them. Never change approved art to fit it; record an exception in `assets/art-standard.json` instead.
- Generated sprites stay in `.cache/` (gitignored) and review sheets in `out/review/` until the owner approves.
- **Commits:** one commit per finished task, straight to `main`, message ends with the attribution line your
  tool requires. Do not push unless the owner asks.
- Run `npm run typecheck` and the relevant tests yourself; report real numbers. Codex's sandbox blocks child
  processes, so about 10 tests fail there: say so and leave the full run to a non-sandboxed agent.
- **Calling Antigravity** for a review or a code change: use the owner's runner, never an open request to the
  default `agy` agent (one such review took 26% of the weekly quota).
  `python ~/.claude/skills/trio-orchestrator/scripts/agy_task.py review|write --brief <text or file> --files <1-4 files, path:from-to>`
  One conversation per job, continued with `--resume <id>`. It reads no repo rules (pass them with `--rules`) and runs
  no tests (run them yourself). Generating pictures still uses `agy` directly, one picture per call. If the runner is
  missing or your sandbox blocks it, leave the step to another agent and say so.
- Keep tasks small. If a task grows, split it: add a new `docs/tasks/Tnn-*.md` and a BOARD row.
