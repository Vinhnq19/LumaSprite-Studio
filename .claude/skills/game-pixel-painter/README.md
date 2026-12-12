# game-pixel-painter: status

**v1, installed 2026-12-12** as a project skill, after it passed its one-variable test (r9: with skill 14-2-0 against without, [pairwise-r9-skill.md](../../../docs/reports/quality-64/pairwise-r9-skill.md)). Painter briefs point here instead of repeating its rules ([agent-paint-brief-v3.md](../../../docs/plans/agent-paint-brief-v3.md)).

## Why it exists

The post-r7 analysis ([post-r7-plan.md](../../../docs/plans/post-r7-plan.md)) found that painted frames
beat the rig on craft but lose to the reference on motion (0/8 in r7). The paint briefs teach
rendering but almost no animation. This skill packs the animation knowledge (timing, spacing,
secondary motion, idle, run, attack), the value fix and a plan / review / repaint loop into one
place, and it keeps the owner's blind-round lessons as overrides.

It does **not** contain any self-scoring or "aesthetic critic" loop: AI judges did not agree with
the owner in this project.

## How to test a change to it (one variable)

1. Paint the same clip with fresh Claude subagents, **two paintings per arm** (painter variance is
   large, r9): **A** = the brief with the skill as it is; **B** = the same plus the one change.
2. Blind round, owner judge, `overall` and `motion`, both A/B orders, plus Warrior
   (`pairwise-review.ts prepare ... --warmup 4`; full commands in [HANDOFF.md](../../../docs/HANDOFF.md) §4).
3. Keep the change only if each B painting beats the A paintings on the criterion it targets.
   Record the round in [owner-lessons.md](references/owner-lessons.md).

## Files

- [SKILL.md](SKILL.md): rules that never bend, routing, order of work, tools.
- `references/`: [motion-core](references/motion-core.md), [owner-lessons](references/owner-lessons.md),
  [idle](references/idle.md), [run](references/run.md), [attack](references/attack.md),
  [value](references/value.md), [review](references/review.md).
- [SOURCES.md](SOURCES.md) and [UPSTREAM-LICENSE](UPSTREAM-LICENSE): MIT attribution.
