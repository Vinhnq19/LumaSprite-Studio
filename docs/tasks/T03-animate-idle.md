# T03 — Animate idle from the master

- **Status / owner:** see [BOARD.md](BOARD.md) · **Depends on:** T01 passed, T02 done
- **Owner time:** one blind round (~4 minutes) · **Agent:** Claude Code (needs the image skill + grid editing)

Idle first because it is the simplest clip and the owner has a hand-painted baseline (e1). Run and attack get
their own tasks only after idle passes.

## Steps

1. **Keyframes from the master, never from scratch.** For the standard master (the one that passed T01) make
   2 keyframes with Agent Sprite Forge:
   `pixel_look.py ask-pose --master <master.png> --change "<one change>" --output-dir <dir>` → image skill with the
   request's references → `pixel_look.py pose --image <generated.png> --request <dir> --output-dir <dir>`.
   Key A = the master (exhale). Key B = "chest and shoulders 1 px higher, plume tip lifted slightly, feet unchanged" (inhale).
   Keep the feet pixels identical to the master.
2. **In-betweens by editing grids.** Render key A and key B with `render-clip` at the target size(s), convert to grids
   (`to-grid`), and author the in-betweens by editing copies: 4 frames total (A, A→B, B, B→A) or 6 for 128 px.
   Rules from the owner's lessons: torso moves 0–1 px, head follows one frame later, plume and cape trail by one more
   frame, feet never move, no frame identical to the previous one.
3. **Shared palette:** run every final frame through `render-clip` or check with `review` that all frames use one
   palette; no new colours in in-betweens.
4. **Timing:** `durations.json` (start with 160/120/160/120 ms and adjust only for technical reasons, not taste).
5. **Blind round** (owner): sources `knight-idle` (new), `e1` (hand-painted idle, full clip from
   `docs/reports/quality-64/p2-agent-paint/e1-idle/`), `warrior` (local idle clip). Criteria `overall,motion`, 4 warm-ups.
   Stage frames at the review scale (64×44, feet on y=42) — extend `scripts/stage-still.ts` to a whole clip with one
   shared offset if needed. Stop and hand over to the owner as in T01 step 5.
6. **Score and decide.** Pass: `knight-idle` beats `e1` on motion in both orders and is not 0–2 against Warrior on overall.
   Write the report as pairwise-idle-03.md in `docs/reports/quality-64/`, update HANDOFF §5/§6, BOARD, LOG. Then open T05 (run) and T06
   (attack) with the same structure.

## Done when

The owner has judged, the report exists, and the next tasks are on the board.
