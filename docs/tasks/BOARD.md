# Task board

States: `ready` · `in progress` · `waiting-owner` · `blocked` · `done`. One row per task; the task file has the details.
Agents: update your row at the start and end of every session (see AGENTS.md).

| ID | Task | Needs | State | Agent · date | Result |
|---|---|---|---|---|---|
| T01 | [Blind round: knight still vs Warrior vs hand-painted](T01-still-blind-round.md) | — | done | Claude (project thread) · 2026-12-13 | **pass**: Knight beat E1 2–0, tied Warrior 2 ties, tied Chibi; [report](../reports/quality-64/pairwise-still-02.md) |
| T02 | [pixel-harmony: one shared palette for a whole clip](T02-clip-shared-palette.md) | — | done | Claude (project thread) · 2026-12-13 | `render-clip` + `harmonizeClip()`; 5 new tests; both sprite-pipeline SKILL.md copies have the render-clip step (PR #4) |
| T03 | [Animate idle from the master](T03-animate-idle.md) | T01 pass, T02 done | done | Claude (project thread) · 2026-12-13 | **approved by owner** (GIF review): v2c = v2b motion + new sword colours; frames in `assets/characters/red-plume-knight/idle/` |
| T04 | [Phase B: approved clips into the Unity exporter](T04-phase-b-export.md) | T03 approved by owner | ready | | idle approved; run/attack follow later |
| T05 | [One animation pipeline for every character](T05-generic-animate.md) | T02 done | done | Claude (project thread) · 2026-12-13 | `scripts/animate.ts`: auto parts + presets idle/run/attack; idle checked on knight 42/64/128 and Amber 42/64 (0 new colours, 0 torn). Run/attack wait for pose keys (T06/T07) |
| T07 | [Knight attack (sword slash)](T07-animate-attack.md) | T03 idle, T05 | blocked | Claude (project thread) · 2026-12-13 | owner (GIF review): weapon-swing candidates A/B/C not up to standard; attack redone from ImageGen keys (v3) elsewhere. `scripts/weapon-swing.ts` kept as a tool |
| T08 | [Balanced Knight · Run và Jump](T08-balanced-knight.md) | T02, T05 | waiting-owner | Codex · 2026-12-13 | 6 clip, 54 khung đã kiểm. Chờ 12 lượt chấm mù tại `out/review/balanced-knight-01/`. |
