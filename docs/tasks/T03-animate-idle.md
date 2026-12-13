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

## State 2026-12-13 (Claude, project thread) — steps 1–4 done, step 5 waits for the owner

- **Size:** the clip is made at the still-02 size (standard master, pixel-harmony `render --sizes 42 --margin 1`,
  21×40 figure, 9 colours), so it lines up with the frame that passed T01. Other sizes later, once idle passes.
- **Key B without ImageGen.** "Chest and shoulders 1 px higher" is a whole-pixel move, so key B and the in-betweens
  are made by moving parts of the key A grid, not by a new pose image: `scripts/layer-shift.ts` with
  [T03/knight-idle-spec.json](T03/knight-idle-spec.json). Every output pixel is a copy of a key A pixel, so the
  palette cannot grow and nothing is resampled. Parts: `torso` (chest, shoulders, sword arm, sword), `head`
  (helmet, face, plume base), `tail` (plume curl). Legs, belt and feet never move.
- **Frames** (offsets in px, up = −1), 160/120/160/120 ms:

  | Frame | torso | head | plume curl |
  |---|---:|---:|---:|
  | 00 | 0 | 0 | −1 |
  | 01 | −1 | 0 | 0 |
  | 02 | −1 | −1 | 0 |
  | 03 | 0 | −1 | −1 |

  Head follows the torso one frame later and the curl one more frame later, as a loop, so frame 00 is the master
  except that the curl is still up from the previous breath. Where a part moves off a still part it stretches by
  one row (no holes); where it moves over a part, the part listed later in the spec is drawn on top.
- **Technical checks** (`layer-shift.ts` output): every frame 9 colours, 0 new colours; lone px 5.81 / 5.30 / 4.80 /
  5.30 %; no frame equals the previous one; legs and feet identical in all frames.
- **Staged** (one shared offset per clip, feet on y=42): `.cache/pairwise-inputs/idle-03/knight-idle/idle/` (4 frames)
  and `.cache/pairwise-inputs/idle-03/e1/idle/` (the 6-frame E1 clip recovered from `d915b1d^`, 145 ms each).
  `scripts/stage-still.ts` now takes a frames folder.

### Owner steps (Windows, repo root)

1. Stage Warrior's idle clip (licensed, stays local). Copy its idle frames to a scratch folder as `00.png`, `01.png`, …
   in play order, then stage them:
   ```powershell
   $src = 'd:/Download/Knight pack/Warrior-V1.3/Warrior/Individual Sprite'   # the folder with the idle frames
   $tmp = '.cache/t03/warrior-idle'; New-Item -ItemType Directory -Force $tmp | Out-Null
   $i = 0; Get-ChildItem $src -Filter '*idle*.png' | Sort-Object { [int]($_.BaseName -replace '\D', '') } |
     ForEach-Object { Copy-Item $_.FullName (Join-Path $tmp ('{0:D2}.png' -f $i)); $i++ }
   node --experimental-strip-types scripts/stage-still.ts $tmp .cache/pairwise-inputs/idle-03/warrior
   ```
   Check that it reports 6 frames (Warrior idle has 6). If the pack gives a frame time, put it in
   `$tmp/durations.json` before staging; otherwise the tool plays 100 ms per frame.
2. Prepare and judge:
   ```powershell
   node --experimental-strip-types scripts/pairwise-review.ts prepare --round idle-03 --source knight-idle=.cache/pairwise-inputs/idle-03/knight-idle --source e1=.cache/pairwise-inputs/idle-03/e1 --source warrior=.cache/pairwise-inputs/idle-03/warrior --clips idle --criteria overall,motion --seed 2026121303 --warmup 4
   node --experimental-strip-types scripts/pairwise-review.ts serve --round idle-03 --judge owner
   ```
3. Then any agent: `score --round idle-03 --rank` and step 6.

## v2 after idle-03 (2026-12-13)

Owner's note after judging idle-03: "Idle đã tốt hơn, nhưng cần thêm chuyển động giữa các bộ phận" (better, but needs more
movement between the parts). v2 ([T03/knight-idle-v2-spec.json](T03/knight-idle-v2-spec.json)) keeps key A and adds two
parts, 6 frames, 180/120/120/180/120/120 ms: torso → head and sword hand (1 frame later) → plume curl and cape
(2 frames later). Frame 00 is now exactly the master; frame 03 is the full inhale. Checks: 9 colours per frame, 0 new
colours, no repeated frame, lone px 5.52/5.67/4.80/4.87/4.51/5.39 %, no enclosed holes beyond the master's one.
Staged as `.cache/pairwise-inputs/idle-04/knight-v2` (and v1 copied as `knight-v1`).

Owner steps for idle-04 (Warrior already staged for idle-03):
```powershell
Copy-Item -Recurse .cache/pairwise-inputs/idle-03/warrior .cache/pairwise-inputs/idle-04/warrior
node --experimental-strip-types scripts/pairwise-review.ts prepare --round idle-04 --source knight-v2=.cache/pairwise-inputs/idle-04/knight-v2 --source knight-v1=.cache/pairwise-inputs/idle-04/knight-v1 --source warrior=.cache/pairwise-inputs/idle-04/warrior --clips idle --criteria overall,motion --seed 2026121304 --warmup 4
node --experimental-strip-types scripts/pairwise-review.ts serve --round idle-04 --judge owner
```
Then `score --round idle-04 --rank` and write pairwise-idle-04.md. Pass rule unchanged: the knight is not 0–2 against Warrior on overall (idle-03: [report](../reports/quality-64/pairwise-idle-03.md), lost 0–2).

## v2b (owner: "Sửa lại outline cho đều, vẽ lại thanh kiếm")

Key A edited on the grid: [T03/knight-key-a-v2b.txt](T03/knight-key-a-v2b.txt). The outer outline is rebuilt as one even
1 px line (old outer layer removed, new outline on every transparent pixel 4-adjacent to colour; feet rows kept as they
were). The sword is redrawn: a steel guard under the hand and a light-steel blade at a clean 1:2 slope with outline.
Same motion as v2 ([T03/knight-idle-v2b-spec.json](T03/knight-idle-v2b-spec.json), hand region covers the new blade).
Checks: 9 colours, 0 new colours, no repeated frame; lone px 6.87–8.02 % (higher than v2 because the thinner outline
leaves more single stair-step pixels; frame 01 is just over the 8 % flag). Staged as `idle-04/knight-v2b`; add
`--source knight-v2b=.cache/pairwise-inputs/idle-04/knight-v2b` to the idle-04 `prepare` command.

## v2c — approved (owner, 2026-12-13)

The owner approved the v2b idle and then a new sword look for every clip: silver blade `#d8e1f2`, gold guard
`#fab732`, dark-gold grip `#a26123`. Key A with only those sword pixels recoloured:
[T03/knight-key-a-v2c.txt](T03/knight-key-a-v2c.txt) (grip 1 px, guard 4 px, blade 8 px; nothing else changed).
Same motion: `node --experimental-strip-types scripts/layer-shift.ts docs/tasks/T03/knight-key-a-v2c.txt --spec docs/tasks/T03/knight-idle-v2b-spec.json --out <dir>`.
Approved frames committed at `assets/characters/red-plume-knight/idle/` (00–05.png + durations.json, 100 ms each),
the location T04 proposed. Checks: 12 colours per frame (9 + 3 sword), 0 new colours across the clip, no repeated
frame, lone px 7.07–8.42 %. The idle-04 blind round is no longer needed (owner reviews GIFs directly).
