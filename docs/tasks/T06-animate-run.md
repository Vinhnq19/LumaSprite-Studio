# T06 — Knight run cycle

- **Status / owner:** see [BOARD.md](BOARD.md) · **Depends on:** T03 idle (owner: idle reached with v2b), T05 `animate.ts`
- **Owner time:** look at the GIFs (no blind round, owner's call 2026-12-13) · **Agent:** any

## Method used (2026-12-13)

No image generator is available in a cloud thread, so the pose keys were **painted on the grid**, not made with
`pixel_look`:

1. Start from T03 key A v2b (`docs/tasks/T03/knight-key-a-v2b.txt`: even outline, redrawn sword).
2. Paint 7 leg poses by hand (`T06/legs.py`: FWD contact, DOWN, PASS, PUSH toe-off, LIFT, TUCK, REACH), rows 33–40,
   1 px trousers + outline like key A. Near leg trousers `e`, far leg `i`; the blade is drawn over the far leg.
3. `T06/build_keys.py <out>` stamps the poses into key A, 8 keys (two steps: contact, down, pass, up). Part labels per
   key in `T06/parts/` (key A labels, sword grip fixed to `arm`, legs below row 33).
4. `scripts/animate.ts` adds the body motion from a preset. Legs are never shifted.

| Candidate | Keys | Preset | Timing |
|---|---:|---|---|
| A | 4 (keys 00, 02, 04, 06) | `T06/run4-knight.json` = stock `run` with plume/cape dx removed | 4 × 100 ms |
| B | 8 | `T06/run8-knight.json`: body 0/1 bob, sword hand and head one frame late, plume a frame after the head | 8 × 90 ms |

Rebuild:

```
python3 docs/tasks/T06/build_keys.py .cache/t06/keys          # keys 00-07 + parts-NN.txt (same as T06/keys, T06/parts)
node --experimental-strip-types scripts/animate.ts docs/tasks/T06/keys --preset docs/tasks/T06/run8-knight.json --parts docs/tasks/T06/parts --out .cache/t06/B
# A: copy keys/parts 00,02,04,06 to a folder as 00-03, then --preset docs/tasks/T06/run4-knight.json
```

## Checks

- A and B: 9 colours per frame, 0 new colours, no repeated frame, 0 torn frames, lone px 7.1–9.7 %.
- The stock `run` preset (plume/cape dx −1) **tears the knight plume off the helmet** (animate.ts tear check, frames
  0 and 2). A lean/crouch preset (all upper parts [+1, +1]) tore the neck on the down frames; dropped.
- Known limits (technical, not a verdict): the upper body keeps the idle pose (arms and sword do not swing, no lean);
  no flight frame (one foot is always on row 39–40).

## Next

1. Owner looks at `previews/run/run-A-4keys.gif` and `run-B-8keys.gif` and picks one or asks for changes.
2. If the upper body needs to move: paint 2 run torso/arm keys (sword arm forward/back) the same way, or make them with
   `pixel_look ask-pose/pose` on the owner's machine (ImageGen) and reuse the legs here.
