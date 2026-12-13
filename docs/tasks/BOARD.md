# Task board

States: `ready` · `in progress` · `waiting-owner` · `blocked` · `done`. One row per task; the task file has the details.
Agents: update your row at the start and end of every session (see AGENTS.md).

| ID | Task | Needs | State | Agent · date | Result |
|---|---|---|---|---|---|
| T01 | [Blind round: knight still vs Warrior vs hand-painted](T01-still-blind-round.md) | knight files from the owner; Warrior + judging on the owner machine | in progress | Claude (project thread) · 2026-12-13 | staged in `.cache/pairwise-inputs/still-02/`; owner: stage Warrior, prepare, serve, judge |
| T02 | [pixel-harmony: one shared palette for a whole clip](T02-clip-shared-palette.md) | — | done (skill sync open) | Claude (project thread) · 2026-12-13 | `render-clip` + `harmonizeClip()`; 5 new tests. Still to do on the owner machine: add `render-clip` to both sprite-pipeline SKILL.md copies |
| T03 | [Animate idle from the master](T03-animate-idle.md) | T01 pass, T02 done | blocked | | |
| T04 | [Phase B: approved clips into the Unity exporter](T04-phase-b-export.md) | T03 approved by owner | blocked | | |
