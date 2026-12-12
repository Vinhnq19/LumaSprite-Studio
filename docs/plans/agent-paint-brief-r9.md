# Agent paint brief r9: does the painter skill help? (Knight run)

One variable: the `game-pixel-painter` skill. Four fresh Claude agents paint the same clip with the same
method. Two paint without the skill (A1, A2) and two with it (B1, B2). Two paintings per arm separate the
skill's effect from the luck of one painting. The owner judges blind in round `r9-skill`.

## Shared brief (A and B)

Follow [agent-paint-brief-v2.md](./agent-paint-brief-v2.md) with **method M3** (sketch first, pose-to-pose in
passes). M3 won round r8 ([pairwise-r8-run-methods.md](../reports/quality-64/pairwise-r8-run-methods.md)). Same
underlay as r8: the rig run, for proportions only. These changes apply:

- **Output:** `.cache/p4/r9/<code>/` with the same layout as brief v2 §5 (`grid/`, `run/` with
  `durations.json`, `notes.md`). Scratch files go in your own scratch subfolder.
- **Do not read:** `.cache/p3/`, `.cache/p4/` except your own folder, `.cache/pairwise/`,
  `docs/reports/quality-64/p3-run-methods/`, `docs/reports/quality-64/p2-agent-paint/e2-run/`, and the
  Warrior pack.
- **You author the pixels.** Write the grids yourself. Scripts may copy, shift or recolour shapes you have
  painted; they may not generate body shapes (no procedural limb or line drawing).

## Arms

| Code | Extra instruction |
|---|---|
| A1, A2 | Do not read `.claude/skills/`. |
| B1, B2 | Read and follow `.claude/skills/game-pixel-painter/SKILL.md` (and the references it routes you to). The brief wins where they disagree. |

The skill is frozen at commit `55ddd19` for this round.

## Round

`r9-skill`: sources A1, A2, B1, B2, m3 (r8 winner) and Warrior; clip run; criteria overall and motion; both
A/B orders; 4 warm-ups.

**Pass rule:** B1 and B2 each win more than they lose on motion against A1 and A2 together (4 verdicts per
A painting), and the B arm's win-or-tie rate against Warrior is not lower than the A arm's.
