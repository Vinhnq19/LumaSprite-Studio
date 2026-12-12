# Agent paint brief r10: crouched run proportions as one variable (Knight run)

One variable: the candidate rule
[run-proportions.md](../../.claude/skills/game-pixel-painter/references/run-proportions.md). Four fresh Claude agents
paint the run with [agent-paint-brief-v3.md](./agent-paint-brief-v3.md) (the installed skill, method M3). Two
paintings per arm, because two paintings with the same method vary a lot (r9).

| Code | Extra instruction |
|---|---|
| A1, A2 | none (do not read `references/run-proportions.md`) |
| B1, B2 | also read and follow `.claude/skills/game-pixel-painter/references/run-proportions.md` |

**Coordinator-only.** Painters never see this file or the arm table. Each painter's prompt gives only brief v3,
its output folder `.cache/p5/r10/<code>/` and its scratch folder; B prompts add the one line pointing to the
candidate rule. The owner judges anonymous clips.

## Round

`r10-proportions`: sources A1, A2, B1, B2, the best earlier runs (r8 m3, r9 B1) and Warrior; clip run; criteria
overall and motion; both A/B orders; 4 warm-ups. The pool also lets the owner pick the run to keep.

**Pass rule** (warm-ups excluded):

- each of B1 and B2: overall wins minus losses **≥ 2** over its 4 verdicts against A1 and A2;
- motion, pooled over the 8 B-vs-A pairs (16 verdicts): wins ≥ losses;
- the owner ticks "proportions" on fewer B paintings than A paintings.

If it passes in session 1, confirm in a second session (`--session s2`) before the rule joins `run.md`
(owner-lessons: only margins that hold in two sessions count).
