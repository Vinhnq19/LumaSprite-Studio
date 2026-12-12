# Agent paint brief v3: the Knight, painted with the game-pixel-painter skill

From 2026-12-12 painter agents use the project skill **`game-pixel-painter`**
([.claude/skills/game-pixel-painter/SKILL.md](../../.claude/skills/game-pixel-painter/SKILL.md)). It passed r9
(14-2-0 against the same brief without it). This brief gives only what the skill leaves to the brief: the task,
the fixed constraints, the method and the output. Craft rules, tools and the review loop are in the skill.

## Task and fixed constraints

- Clip, frame count and durations: named by the round brief. For the **run**: 8 frames × 85 ms, looping.
- 64x64, right-facing. Feet touch row 53 on contact frames. The character stays roughly at x 19–47.
- Palette `knight` only, `.` for transparent; offPalette must be 0.
- Design from the style model `docs/reports/quality-64/p2-agent-paint/e1-idle/00.txt` (sallet with gold crest and
  comma plume, square steel pauldrons, navy torso, crimson skirt with one fold, brown hose, steel knees, brown
  boots, thin `aef` sword with gold guard and brown glove, 1 px near-black outline). Do not redesign it.
- Proportions and spacing reference: the rig run underlay `.cache/p2/e2/underlay/run/` (grids in `grid-run/`),
  for proportions only.

## Method: M3, sketch first, pose-to-pose in passes (won r8)

1. **Silhouettes of all frames** in one character (`a`). Preview the silhouette row and fix the motion here.
2. **Three value masses** (dark, mid, light) on all frames.
3. **Outline, materials and details** on all frames. Keep shared parts identical across frames.

Then the skill's secondary pass and its review/repaint loop (two loops at most).

## Output and rules

- Write only to the folder the round brief names: `grid/00.txt …`, `run/00.png …` (from `from-grid`),
  `run/durations.json`, `plan.md`, `notes.md` (10 lines or fewer).
- **You author the pixels.** Scripts may copy, shift or recolour shapes you painted; they may not generate body
  shapes (no procedural limb or line drawing).
- Do not read other painters' output folders, `.cache/pairwise/`, `docs/reports/quality-64/p3-run-methods/`,
  `docs/reports/quality-64/p4-*`, the earlier painted run `docs/reports/quality-64/p2-agent-paint/e2-run/`, or the
  Warrior pack.
- Do not score or rate your result. Finish when the hygiene checks pass and the 1x preview reads cleanly.
