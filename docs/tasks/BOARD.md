# Task board

States: `ready` · `in progress` · `waiting-owner` · `blocked` · `done`. One row per task; the task file has the details.
Agents: update your row at the start and end of every session (see AGENTS.md).

| ID | Task | Needs | State | Agent · date | Result |
|---|---|---|---|---|---|
| T01 | [Blind round: knight still vs Warrior vs hand-painted](T01-still-blind-round.md) | — | done | Claude (project thread) · 2026-12-13 | **pass**: Knight beat E1 2–0, tied Warrior 2 ties, tied Chibi; [report](../reports/quality-64/pairwise-still-02.md) |
| T02 | [pixel-harmony: one shared palette for a whole clip](T02-clip-shared-palette.md) | — | done | Claude (project thread) · 2026-12-13 | `render-clip` + `harmonizeClip()`; 5 new tests; both sprite-pipeline SKILL.md copies have the render-clip step (PR #4) |
| T03 | [Animate idle from the master](T03-animate-idle.md) | T01 pass, T02 done | waiting-owner | Claude (project thread) · 2026-12-13 | 4-frame knight idle (layer-shift, 0 new colours) and E1 staged as idle-03; owner stages Warrior, then `prepare`/`serve` (task file) |
| T04 | [Phase B: approved clips into the Unity exporter](T04-phase-b-export.md) | T03 approved by owner | blocked | | |
