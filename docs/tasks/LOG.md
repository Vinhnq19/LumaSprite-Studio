# Hand-off log

Newest entries at the bottom. Format in AGENTS.md. Never rewrite old entries.

## 2026-12-13 · Claude (project thread) · setup
- Done: added AGENTS.md (+ CLAUDE.md, GEMINI.md pointers), docs/tasks/ (BOARD, LOG, T01–T04), scripts/stage-still.ts (64×44 blind-round still, feet on y=42).
- Checks: stage-still tested on e1-idle/00.txt (25×35 figure) and a 44 px pixel-harmony render (30×42); pairwise-review prepare accepts single-frame `idle` sources (3 sources → 6 trials + 4 warm-ups). Typecheck of the new script OK. Not run on the owner's machine yet.
- State: T01 ready, T02 ready.
- Next: on the owner's machine, any agent runs T01 steps 1–5, then the owner judges. T02 can be done by any agent meanwhile.

## 2026-12-13 · Claude (project thread) · T02
- Done: `harmonizeClip()` in src/workbench/pixel-harmony.ts (shared ramps from summed counts, union-bbox crop, one scale and placement; `harmonize()` now calls the same renderer and stays byte-identical); CLI `render-clip <frames-dir>` and `analyze <frames-dir>` in scripts/pixel-harmony.ts; test/pixel-harmony-clip.test.ts (5 tests); docs/PIXEL_HARMONY.md section "Clips".
- Checks: typecheck clean for the changed files; full suite 220 tests: 216 pass, 2 todo (Halberdier, known), 1 skipped, 1 fail = repo-invariants only because `.claude/` and `.agents/` were not in the uploaded copy (links to the skills); passes on the owner's repo if those folders exist. Amber fixtures unchanged.
- State: T02 done except syncing the sprite-pipeline skills (hidden folders not available here).
- Next: on the owner machine, add the `render-clip` step to `.claude/skills/sprite-pipeline/SKILL.md` and `.agents/skills/sprite-pipeline/SKILL.md` (animation section) and run `npm test`. The Python mirror in `.claude/skills/pixelharmony/` has no clip mode; leave it or port it.

## 2026-12-13 · Claude (project thread) · T01
- Done: Warrior idle height taken from test/fixtures/warrior-metrics.json (31–33 px, width 20), so Warrior does not need to leave the owner's machine.
- State: in progress, waiting for the owner to upload `.cache/sprites/red-plume-knight/` (standard master + materials JSON, final chibi 32 px).
- Next: stage knight/chibi/e1 under `.cache/pairwise-inputs/still-02/`; the owner then runs `prepare` with the local Warrior folder added, and `serve`.

## 2026-12-13 · Claude (project thread) · T01 staging
- Done: knight rendered from red-plume-knight/standard/master (pixel-harmony, size 42, margin 1: 21x40, 9 colours, 5.52% lone px, no grid edits); chibi = owner's final out/master-32.png (23x30); e1 copied. All three staged by scripts/stage-still.ts as `<source>/idle/00.png`, 64x44, feet on y=42.
- Checks: dry `prepare` with knight/chibi/e1 gave 10 trials (folder removed afterwards).
- State: waiting for the owner. Warrior is not staged here (licensed).
- Next: owner runs `stage-still.ts <warrior idle frame> .cache/pairwise-inputs/still-02/warrior`, then `prepare --round still-02` with all four sources (seed 2026121302, warmup 4, criteria overall, clips idle), then `serve --round still-02 --judge owner`; after judging, `score` and write docs/reports/quality-64/pairwise-still-02.md per the T01 pass rule.

## 2026-12-13 05:05 · Claude (project thread) · T01 decision, T02 close
- Done: owner judged still-02 (16/16 votes); report docs/reports/quality-64/pairwise-still-02.md written by Codex (8650d02). Added the pass-rule decision to the report and HANDOFF §6; BOARD: T01 done, T02 done (skill sync landed in PR #4), T03 ready.
- Checks: decision is a direct read of the pass rule in T01 against the report table; no code changed.
- State: T01 done — pass. T03 ready.
- Next: any agent takes T03 (animate idle from the knight master, keyframes via pixel_look, in-betweens on grid, render-clip for one palette), then a blind motion round with the owner.
