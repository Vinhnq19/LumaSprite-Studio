# Sources and adaptation

## with-pebbly/aseprite-ai-artist (MIT)

<https://github.com/with-pebbly/aseprite-ai-artist>, `main` at commit
`cd1bd2fa812b7bd2bdfb02c90462d986a33745f8` (read 2026-12-12). Copyright (c) 2026 with-pebbly;
licence text in [UPSTREAM-LICENSE](UPSTREAM-LICENSE).

| Upstream rule | Used in |
|---|---|
| `rules/40-timing-and-spacing.md` | [motion-core.md](references/motion-core.md), [attack.md](references/attack.md) |
| `rules/45-secondary-motion.md` | [motion-core.md](references/motion-core.md) |
| `rules/41-idle-and-breathing.md` | [idle.md](references/idle.md) |
| `rules/42-walk-and-run.md` | [run.md](references/run.md) |
| `rules/44-attacks-and-impacts.md` | [attack.md](references/attack.md) |
| `rules/20-color-for-pixel-art.md` | [value.md](references/value.md) |
| `rules/07-review-checklist.md` | [review.md](references/review.md) |

These files are condensed and edited, not copied. Changes made on purpose:

- Aseprite tool calls, automatic critics, scores and fixed aesthetic thresholds are left out.
- Numbers are restated for a 30-35 px figure on a 64x64 canvas and the project's text-grid tools.
- Where the owner's blind rounds disagree with upstream (run torso bob, the old dark-anchor value
  rule), the project result wins and is marked in [owner-lessons.md](references/owner-lessons.md).

The local general-purpose skill `pxl-art` (`~/.claude/skills/pxl-art`) adapted upstream rules 00,
03, 42 and 66 for its own DSL; this skill does not depend on it.

## Credited ideas reached through upstream

Upstream rules cite, among others, Richard Williams (*The Animator's Survival Kit*), Pedro Medeiros
(Saint11), Slynyrd's Pixelblog and Eadweard Muybridge. Ideas credited to Saint11 here (no player
wind-up, recovery longer than the strike on its own arc, different loop lengths per part) come from
upstream's summaries. Saint11's own tutorials are released under CC BY 4.0
(<https://github.com/saint11/Saint11Tutorials>); they have not yet been studied directly for this
skill.

## Candidates for later versions

See `docs/research/reports/pixel-skill-sources.md` (Codex search, 2026-12-12): Saint11 run and
attack tutorials (CC BY 4.0), `isabellagreco1997/sprite-forge` lessons log (MIT),
`Gamezxz/pixel-art-studio` reference-study script (MIT), and the Wesnoth animation tutorials (GFDL;
ideas only, no copied text).
