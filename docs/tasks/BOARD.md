# Task board

States: `ready` · `in progress` · `waiting-owner` · `blocked` · `done`. One row per task; the task file has the details.
Agents: update your row at the start and end of every session (see AGENTS.md).

| ID | Task | Needs | State | Agent · date | Result |
|---|---|---|---|---|---|
| T01 | [Blind round: knight still vs Warrior vs hand-painted](T01-still-blind-round.md) | — | done | Claude (project thread) · 2026-12-13 | **pass**: Knight beat E1 2–0, tied Warrior 2 ties, tied Chibi; [report](../reports/quality-64/pairwise-still-02.md) |
| T02 | [pixel-harmony: one shared palette for a whole clip](T02-clip-shared-palette.md) | — | done | Claude (project thread) · 2026-12-13 | `render-clip` + `harmonizeClip()`; 5 new tests; both sprite-pipeline SKILL.md copies have the render-clip step (PR #4) |
| T03 | [Animate idle from the master](T03-animate-idle.md) | T01 pass, T02 done | waiting-owner | Claude (project thread) · 2026-12-13 | [idle-03](../reports/quality-64/pairwise-idle-03.md) missed the Warrior overall gate; v2 (6 frames, more part motion) staged as idle-04, owner judges (task file) |
| T04 | [Phase B: approved clips into the Unity exporter](T04-phase-b-export.md) | T03 approved by owner | blocked | | |
| T05 | [One animation pipeline for every character](T05-generic-animate.md) | T02 done | done | Claude (project thread) · 2026-12-13 | `scripts/animate.ts`: auto parts + presets idle/run/attack; idle checked on knight 42/64/128 and Amber 42/64 (0 new colours, 0 torn). Run/attack wait for pose keys (T06/T07) |
| T07 | [Knight attack (sword slash)](T07-animate-attack.md) | T03 idle, T05 | waiting-owner | Claude (project thread) · 2026-12-13 | `scripts/weapon-swing.ts`: candidates A (drawn sword), B (RotSprite sword), C (animate preset, torn) as GIFs; owner picks |
