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

## 2026-12-13 05:40 · Claude (project thread) · T03
- Done: src/workbench/layer-shift.ts + scripts/layer-shift.ts (in-betweens by moving parts of a finished grid by whole pixels, stretch at joints, technical checks); test/layer-shift.test.ts (3 tests); scripts/stage-still.ts accepts a frames folder (one shared offset, copies durations.json; single-frame output byte-identical to before). Knight idle = 4 frames at the still-02 size from docs/tasks/T03/knight-idle-spec.json, 160/120/160/120 ms. Staged idle-03 inputs for knight-idle and e1 (force-added under .cache/pairwise-inputs/idle-03/).
- Checks: layer-shift output 9 colours per frame, 0 new colours, no repeated frame, lone px 5.81/5.30/4.80/5.30 %; npm run typecheck clean; scripts typecheck clean; npm test 223: 220 pass, 0 fail, 1 skipped, 2 todo (Halberdier, known).
- State: waiting-owner — Warrior idle must be staged locally, then the owner judges idle-03.
- Next: owner runs "Owner steps" in docs/tasks/T03-animate-idle.md; then any agent scores idle-03 and does step 6 (report pairwise-idle-03.md, HANDOFF §5/§6, open T05 run / T06 attack).

## 2026-12-13 · Codex · T03 decision
- Owner completed all 16 idle-03 trials. Knight beat E1 2–0 on motion and lost to Warrior 0–2 on overall. T03 needs revision. See [idle-03](../reports/quality-64/pairwise-idle-03.md).

## 2026-12-13 05:35 · Claude (project thread) · T03 v2
- Done: idle-03 (Codex report): Knight beat E1 2–0 on motion, lost 0–2 to Warrior on overall; owner's note: better, but needs more movement between parts. docs/tasks/T03/knight-idle-v2-spec.json: 6 frames, torso -> head + sword hand -> plume curl + cape, frame 00 = master. Staged .cache/pairwise-inputs/idle-04/ (knight-v2, knight-v1).
- Checks: layer-shift 9 colours/frame, 0 new colours, no repeated frame, lone px 4.51–5.67 %; no new enclosed holes. No code changed.
- State: waiting-owner — idle-04 to judge.
- Next: owner runs the idle-04 steps in the T03 file; then any agent scores it and writes pairwise-idle-04.md with the same pass rule (knight-v2 vs Warrior not 0–2 overall).

## 2026-12-13 06:30 · Claude (project thread) · T05
- Done: generic animation pipeline — src/workbench/part-segment.ts (auto part labels), src/workbench/motion-preset.ts (presets, tear check), assets/motion-presets/ (idle, run, attack), scripts/animate.ts (master/keys → render with one palette → parts → preset → clip), layer-shift label grids + multi-px gap fill + optional diagonal joints; test/animate-pipeline.test.ts (7 tests); section 7 in both sprite-pipeline SKILL.md copies; task file docs/tasks/T05-generic-animate.md. T03 knight files untouched.
- Checks: npm run typecheck clean; scripts/animate.ts + layer-shift.ts typecheck clean; npm test 230: 227 pass, 0 fail, 1 skipped, 2 todo (Halberdier, known). layer-shift with the T03 v2 spec: 6/6 frames byte-identical to before. animate idle: knight 42/64/128 and Amber 42/64 → 0 new colours, 0 repeated, 0 torn frames.
- State: done — tooling; run/attack need pose keys.
- Next: after T03 passes, T06 (run) and T07 (attack): pose keys with pixel_look, then `animate.ts --preset run|attack`, blind round. Run/attack task ids moved from T05/T06 to T06/T07 because T05 is this task.

## 2026-12-13 05:55 · Claude (project thread) · T03 v2b
- Done: owner asked for an even outline and a redrawn sword after seeing v2 previews. docs/tasks/T03/knight-key-a-v2b.txt (edited key A), knight-idle-v2b-spec.json; staged .cache/pairwise-inputs/idle-04/knight-v2b. Previews in the project chat.
- Checks: 9 colours/frame, 0 new colours, no repeated frame, lone px 6.87–8.02 %.
- State: waiting-owner — owner looks at v2b, then judges idle-04.
- Next: idle-04 prepare with knight-v2b added (task file).

## 2026-12-13 09:10 · Claude (project thread) · T03 v2c
- Done: owner approved the idle and a new sword look (silver blade, gold guard). docs/tasks/T03/knight-key-a-v2c.txt (v2b key with sword pixels recoloured), frames assets/characters/red-plume-knight/idle/00–05.png + durations.json from the v2b spec; T03 task file v2c section; BOARD T03 done, T04 ready.
- Checks: layer-shift: 12 colours/frame, 0 new colours, no repeated frame, lone px 7.07–8.42 %; frames byte-identical to the previews the owner saw. No code changed, so typecheck/tests not re-run.
- State: done — owner approved via GIF review (no idle-04 blind round).
- Next: T04 (wire the approved idle into the Unity exporter). Run/attack v3 (ImageGen keys) are in review in the project thread; they will get their own task files once approved.

## 2026-12-13 17:06 · Codex · T08
- Done: Balanced Knight Run and Jump from three pose sources. Local data in `.cache/sprites/balanced-knight-01/`, blind pack and report in `out/review/balanced-knight-01/`. Studio code at baf69b5 unchanged. Handoff in docs/tasks/T08-balanced-knight.md. Resolve this documentation commit with `git log -1 --format=%h -- docs/tasks/T08-balanced-knight.md` at handoff.
- Checks: npm run typecheck passed, node --test on nine targeted files 51/51 passed. check.py --blind verified 54 PNG/GIF/sheet cells, 108 comparison frames and all 12 ordered pairs. Blender reopened with 198/198 locator projections. SHA checks on 425 internal and 27 review files. No game integration.
- State: waiting-owner — blank ballot. No art verdict.
- Next: Owner opens out/review/balanced-knight-01/DOC-TRUOC.md and votes on 01–12. Decode only after receiving the ballot, separately for motion and overall per action.

## 2026-12-13 06:00 · Claude (project thread) · T06
- Done: knight run without ImageGen: 7 hand-painted leg poses (docs/tasks/T06/legs.py) stamped into T03 key A v2b by docs/tasks/T06/build_keys.py → 8 keys + part labels (docs/tasks/T06/keys, parts); knight presets run4-knight.json (A, 4 keys) and run8-knight.json (B, 8 keys) for scripts/animate.ts. Task file docs/tasks/T06-animate-run.md. GIFs and strips in the project's previews/run/ (not in git).
- Checks: build_keys.py reproduces the committed keys/parts byte for byte; animate.ts A and B: 9 colours/frame, 0 new colours, no repeated frame, 0 torn. Stock run preset tears the plume (dx −1); lean preset tore the neck, dropped. No TS changed, so no typecheck/test run.
- State: waiting-owner — owner looks at the GIFs (no blind round).
- Next: owner's pick; if the upper body should swing, paint 2 torso/arm run keys (or pixel_look on the owner's machine) and reuse these legs.
