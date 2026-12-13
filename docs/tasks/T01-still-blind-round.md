# T01 — Blind round: red-plume knight still vs Warrior vs hand-painted

- **Status / owner:** see [BOARD.md](BOARD.md)
- **Depends on:** nothing. Needs the owner's machine (Warrior pack and `.cache/sprites/red-plume-knight/` are local only).
- **Owner time:** about 3 minutes of judging.
- **Agent:** any. Codex must not open or view Warrior pixels (HANDOFF §1); it may run the commands, which only copy files.

## Goal

Find out whether the new pipeline's still beats the hand-painted best and how close it is to Warrior,
at the **same pose type (standing idle) and the same scale**. This is the gate before animation (T03).

## Sources (one still each, clip `idle`, frame `00.png`)

| id | What | Where it comes from |
|---|---|---|
| `knight` | red-plume knight, standard proportions, rendered at Warrior's height | `.cache/sprites/red-plume-knight/` standard master (75×140) + its materials JSON |
| `chibi` | red-plume knight chibi, as shipped for 32 px | `.cache/sprites/red-plume-knight/` final 32 px PNG |
| `e1` | best hand-painted idle (r5/r6), frame 00 | `docs/reports/quality-64/p2-agent-paint/e1-idle/00.txt` |
| `warrior` | Warrior-V1.3 idle, first frame | `d:/Download/Knight pack/Warrior-V1.3/Warrior/Individual Sprite` (licensed, local only) |

All staged files go under `.cache/pairwise-inputs/still-02/` (gitignored). Never commit Warrior pixels.

## Steps

1. **Measure Warrior's standing height** (numbers only): the opaque bounding-box height `Hw` of the first idle frame.
   A Claude agent may read the PNG to count rows; Codex uses a script and prints only the number.
2. **Render the knight at that height** (no nearest resize, pixel-harmony area reduction):
   ```
   node --experimental-strip-types scripts/pixel-harmony.ts render <standard master.png> --materials <its materials.json> --sizes <Hw+2> --margin 1 --out .cache/pairwise-inputs/still-02/render
   ```
   If `Hw+2` is ≤ 42 the tool uses small-size rules (2 tones). That is expected; note it in the report.
   Apply the same eye/face grid fixes the 32/64 px versions needed (`to-grid` / `from-grid`), only if the eye is lost.
3. **Stage the four stills** (64×44 frame, feet on y=42, centred):
   ```
   node --experimental-strip-types scripts/stage-still.ts .cache/pairwise-inputs/still-02/render/<file>.png .cache/pairwise-inputs/still-02/knight
   node --experimental-strip-types scripts/stage-still.ts <chibi 32 px png> .cache/pairwise-inputs/still-02/chibi
   node --experimental-strip-types scripts/stage-still.ts docs/reports/quality-64/p2-agent-paint/e1-idle/00.txt .cache/pairwise-inputs/still-02/e1
   node --experimental-strip-types scripts/stage-still.ts "<Warrior idle frame 1 png>" .cache/pairwise-inputs/still-02/warrior
   ```
4. **Prepare the round** (one criterion, both orders, 4 warm-ups):
   ```
   node --experimental-strip-types scripts/pairwise-review.ts prepare --round still-02 --source knight=.cache/pairwise-inputs/still-02/knight --source chibi=.cache/pairwise-inputs/still-02/chibi --source e1=.cache/pairwise-inputs/still-02/e1 --source warrior=.cache/pairwise-inputs/still-02/warrior --clips idle --criteria overall --seed 2026121302 --warmup 4
   ```
5. **Hand over to the owner.** Stop and tell the owner to run, at their own pace:
   ```
   node --experimental-strip-types scripts/pairwise-review.ts serve --round still-02 --judge owner
   ```
   (http://127.0.0.1:4777, ← A, → B, ↓/Space tie, Backspace undo; fill the weakness notes at the end.)
   Do not look at the art or guess the outcome. Log "waiting for owner" in [LOG.md](LOG.md) and end your turn.
6. **After the owner has judged** (any agent, any later session):
   ```
   node --experimental-strip-types scripts/pairwise-review.ts score --round still-02 --rank
   ```
   Write the report as pairwise-still-02.md in `docs/reports/quality-64/`, in the format of `pairwise-knight-run-still-01.md` (numbers only, Vietnamese is fine).
7. **Decide with the rule below, update HANDOFF §5 and §6, BOARD.md and LOG.md.** One commit, no push.

## Pass rule (written before judging)

- **Pass → T03 may start:** `knight` beats `e1` in both orders, and `knight` vs `warrior` is not 0–2.
- **Close (1–1 with Warrior, or `knight` 1–1 with `e1`):** re-judge in a second session (`serve --session s2`) before deciding.
- **Fail:** read the weakness notes; open one task for the single most-ticked reason (for example noisy-detail → pixel-harmony tuning), do not start T03.
- `chibi` vs `knight` is information only: if `chibi` wins clearly, note "consider chibi proportions for small in-game scale" in HANDOFF; it does not block.

## Done when

The still-02 report exists, the decision is recorded in HANDOFF §6 and BOARD.md, and LOG.md has the hand-off note.
