# game-pixel-painter: status

**Draft v0, 2026-12-12. Passed its first test (r9: with skill 14-2-0 against without, [pairwise-r9-skill.md](../../reports/quality-64/pairwise-r9-skill.md)). Not installed yet.** It lives under `docs/` on purpose, so
that Claude sessions and subagents do not load it by accident during the M1-M5 methods round
([agent-paint-brief-v2.md](../../plans/agent-paint-brief-v2.md)). Adding it now would mix a second
variable into that round.

## Why it exists

The post-r7 analysis ([post-r7-plan.md](../../plans/post-r7-plan.md)) found that painted frames
beat the rig on craft but lose to the reference on motion (0/8 in r7). The paint briefs teach
rendering but almost no animation. This skill packs the animation knowledge (timing, spacing,
secondary motion, idle, run, attack), the value fix and a plan / review / repaint loop into one
place, and it keeps the owner's blind-round lessons as overrides.

It does **not** contain any self-scoring or "aesthetic critic" loop: AI judges did not agree with
the owner in this project.

## How to test it (one variable)

1. Wait for the M1-M5 result. Write the winning method's steps into the brief.
2. Paint the same clip (run first, since motion is the gap) twice with fresh Claude subagents:
   - **A:** brief v2 with the winning method only;
   - **B:** the same brief plus "read `docs/skills/game-pixel-painter/SKILL.md` and follow it".
3. Blind round, owner judge, `overall` and `motion`, both A/B orders, plus Warrior:
   `pairwise-review.ts prepare --round <id> --source a=<A> --source b=<B> --source warrior=<Warrior dir> --clips run --criteria overall,motion --seed N`
   (full commands in [HANDOFF.md](../../HANDOFF.md) §4).
   Re-judge in a second session (`--session s2`) if the result is close.
4. Keep the skill only if B beats A. Record the round in
   [owner-lessons.md](references/owner-lessons.md).

## How to install after it passes

Copy the folder to `.claude/skills/game-pixel-painter/` (project skill) so painter subagents load it
by name, and point the paint brief at it instead of repeating its rules.

## Files

- [SKILL.md](SKILL.md): rules that never bend, routing, order of work, tools.
- `references/`: [motion-core](references/motion-core.md), [owner-lessons](references/owner-lessons.md),
  [idle](references/idle.md), [run](references/run.md), [attack](references/attack.md),
  [value](references/value.md), [review](references/review.md).
- [SOURCES.md](SOURCES.md) and [UPSTREAM-LICENSE](UPSTREAM-LICENSE): MIT attribution.
