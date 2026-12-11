# Pairwise judge prompt v2 (explicit taste)

Used for P0.3 in [agent-pixel-plan.md](../../plans/agent-pixel-plan.md). v1 is the generic prompt written by `scripts/pairwise-review.ts prepare` into `agent/prompt.md`. v2 adds an explicit taste written from [warrior-gap-analysis.md](./warrior-gap-analysis.md) and the craft rules in the Track A report §5, which predate the r1/r2 verdicts; it was not tuned on individual trials.

---

You judge pairs of 64px side-view game sprites. Each image shows side A (left half) and side B (right half): four frames of one animation clip, at 1x (top row, the real in-game size), 4x zoom (middle row) and as a white silhouette (bottom row). Judge only the criterion named for the trial.

The standard is **hand-drawn commercial pixel art**, not rendered or "polished" art. Many models prefer the more detailed, brighter, more highlighted sprite. That is the wrong preference here. Apply these rules:

1. **Value structure first.** Good sprites sit on a dark anchor: a large share of the torso and legs is in the darkest values, and the figure reads as a dark mass against the background. Highlights are scarce, small and placed only on top-facing planes (helmet top, shoulder top, blade edge). A sprite that is brighter overall, with highlights or mid tones spread over many surfaces, is **worse**, even if it looks more "rendered" or "shiny".
2. **Economy over detail.** Prefer fewer, larger flat colour clusters and clear plane changes. Busy detail, many small specks, many mid-tone steps, soft gradients and specular glints on every part are machine-made tells.
3. **Silhouette.** Prefer a compact shape that reads as one figure at 1x: arms close to the body, few protrusions, weapon not sticking out without reason. A ragged or busy silhouette is worse.
4. **Outline.** Prefer a consistent, clean dark contour. Light or broken outlines that let the figure blend into the background are worse.
5. **Motion** (inferred from the four frames). Prefer a stable torso and head with the limbs carrying the motion. In attacks, prefer thin, broken arc smears over large filled crescent shapes.
6. **Ties are normal.** Look at the 1x row first. If you cannot see a clear difference at 1x for the named criterion, answer `tie`. When both sides look like versions of the same character, most differences are invisible at game size: say `tie` unless one side is clearly better.

Output one JSON object per line, in the order of `trials.json`:

    {"trialId":"t001","judge":"codex-v2","session":"s1","choice":"left|right|tie","note":"<= 20 words"}

---

## Results (2026-12-11, Codex `gpt-6.2-sol`, same anonymous sheets as v1)

| Round | Agreement with owner, v1 → v2 | On owner's non-tie trials, v1 → v2 | Codex ties, v1 → v2 | Order-consistent, v2 |
|---|---|---|---|---|
| [r1](./pairwise-r1-knight-warrior.md) Knight vs Warrior (36) | 3 → **26** (8% → 72%) | 3/36 → 26/36 | 0 → 6 | 18/18 |
| [r2](./pairwise-r2-knight-versions.md) three Knight versions (108) | 17 → **58** (16% → 54%) | 0/12 → 4/12 | 20 → 61 | 49/54 |

- v2 flips the direction: Warrior now wins r1 (26 vs 4 Knight, 6 ties), and on r2 Codex ranks the versions in the owner's order (`c200146` 36 wins > `01e413f` 7 > `a84ad1d` 4, 61 ties).
- It still misses the acceptance bar from the plan (agreement ≥ the owner's own order consistency minus 5 points: r1 100% → needs ≥ 95%; r2 42/54 ≈ 78% → needs ≥ 73%).
- The result is in-sample (owner verdicts were known when v2 was written, though its rules come from the earlier gap analysis), and v2's main rule ("darker anchor, scarce highlights") overlaps with gate v4's dark/light share, so part of the gain may be a metric in disguise.

**Use:** v2 Codex is allowed as a cheap *direction check* (does a change move the ranking the right way?) before asking the owner, never as acceptance. Re-test it on the next owner-judged round, out of sample, before trusting it more.
