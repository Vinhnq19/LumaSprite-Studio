# T05 — One animation pipeline for every character

- **Status / owner:** see [BOARD.md](BOARD.md) · **Depends on:** T02 (render-clip), T03 layer-shift
- **Owner time:** none for the tooling; judging stays in the T03 / later rounds · **Agent:** any

T03 animates one character (the red-plume knight) with hand-drawn part rectangles and hand-written offsets.
This task makes the same method work for any character without per-character code: automatic part labels,
motion presets as data, and one command. It does not touch T03's knight files.

## What exists (2026-12-13)

- `src/workbench/part-segment.ts` — `autoParts(frame)`: labels every opaque pixel as `head`, `tail` (plume, hair,
  hood behind the head), `body`, `arm` (thin piece outside the trunk: weapon arm), `cape` (dense piece on the other
  side), `legs` (hips, belt, legs, feet). Silhouette only, no colour names: trunk columns from the feet, neck where
  the centre run widens into shoulders (20–50 % of the height), waist at a third of neck→feet, facing from the side
  that holds the head-band mass. The result is an editable text grid (`parts-NN.txt`) plus a tinted preview
  (`parts-NN.png`); like `autoMaterials`, it is a first guess the agent checks.
- `assets/motion-presets/idle.json`, `run.json`, `attack.json` — timing and part offsets as data, in motion units (1 px per 40 px of
  figure height), `dx > 0` = forward, mirrored for left-facing characters. `idle` = the T03 v2 timing (1 key). `run`
  needs 4 pose keys, `attack` 3 (from `pixel_look ask-pose/pose`); the preset only adds bob, lag and follow-through.
- `src/workbench/motion-preset.ts` — `animate(keys, labels, preset)` and `shapeCounts()` (enclosed holes, separate
  pieces) to catch tears.
- `src/workbench/layer-shift.ts` — label grids as an alternative to rects; offsets above 1 px fill the whole gap;
  optional diagonal joints (used by `animate`). Offsets of ±1 with rects give byte-identical output to before
  (checked on the T03 v2 spec, all 6 frames).
- `scripts/animate.ts` — one command: master or keys dir → optional render at the target size with one palette
  (`harmonizeClip`, same as render-clip) → parts (auto or `--parts`) → preset → `NN.png/.txt`, `durations.json`,
  `sheet.png`. Fails on new colours, repeated frames or torn frames. `--parts-only` stops after the labels.
- Skill: section 7 of both `sprite-pipeline/SKILL.md` copies.

## Checks run

| Master | Size | Unit | Parts found (auto) | Frames | New colours | Torn |
|---|---:|---:|---|---:|---:|---:|
| red-plume knight (standard master) | 42 | 1 | head, tail, body, arm, legs (no cape) | 6 | 0 | 0 |
| red-plume knight | 64 | 2 | + 3 px cape | 6 | 0 | 0 |
| red-plume knight | 128 | 3 | all | 6 | 0 | 0 |
| Amber fixture | 42 | 1 | head, body, arm, cape, legs (no tail) | 6 | 0 | 0 |
| Amber fixture | 64 | 2 | same | 6 | 0 | 0 |

Knight at 42 with automatic parts differs from the hand-tuned T03 v2 frames by 0/20/51/18/24/34 px per frame. Known
weak spot of the auto labels: a hand or hilt that hangs inside the trunk columns (the knight's sword hand at 42 px)
is labelled `legs`, so the hand stays while the blade moves; fix those pixels to `a` in `parts-00.txt`.
`run` and `attack` are tested on synthetic keys only; they need real pose keys from pixel_look.

## Next

1. When T03 passes, make the knight's run keys (4) and attack keys (3) with pixel_look and run `animate.ts --preset
   run|attack` (new tasks T06 run, T07 attack, each with a blind round).
2. Optional: stage the generic knight idle next to T03 v2 in a blind round to check that the automatic labels are as
   good as the hand-tuned ones before relying on them for new characters.
