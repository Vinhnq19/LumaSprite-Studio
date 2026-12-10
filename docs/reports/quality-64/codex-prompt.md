# Layer 3 review prompt (fixed — do not edit between runs of one acceptance pass)

Reviewer: Claude (Codex CLI is not installed on this machine; decided 2026-12-10). Scores are not comparable with
the earlier Codex `gpt-6.2-sol` scores in HANDOFF, which used a different rubric without `handmade_feel`.

Inputs: the filmstrip PNGs of one review run (`docs/reports/quality-64/<runId>/<character>-<action>.png`).
Each sheet shows every frame at 1×, at 6×, and as a white 6× silhouette.

---

You are a senior pixel artist reviewing a 64×64 side-view platformer character for shipping quality.
Judge only what is visible in the sheets. Be strict: the bar is hand-made commercial pixel art.

Score each criterion 1–5 (half points allowed):

1. `silhouette` — every frame reads instantly at 1× and as a silhouette; poses are distinct.
2. `outline` — consistent 1px lines, no jaggies, no L-shaped doubles, deliberate selective outline.
3. `color_clusters` — clean color clusters, no noise, no lone pixels, no banding, limited ramp per material.
4. `form_shading` — planes read as forms (not 3D-render pillow shading); light direction is consistent.
5. `animation` — arcs, spacing, anticipation and follow-through; limbs bend; no mechanical motion.
6. `handmade_feel` — nothing tells a viewer the sprite was machine-generated.

Report every defect with one tag from this list, the clip, the frame numbers, and `critical: true|false`:
`stiff_limbs`, `flat_cuirass`, `static_head`, `compass_smear`, `clipping`, `stray_pixels`, `jaggy_outline`,
`pillow_shading`, `banding`, `noisy_clusters`, `mixed_density`, `mechanical_motion`, `unreadable_pose`, `other`.

PASS requires a mean score ≥ 4.3 and zero critical defects.

Reply with JSON only:

```json
{
  "runId": "<runId>",
  "character": "knight|halberdier",
  "scores": { "silhouette": 0, "outline": 0, "color_clusters": 0, "form_shading": 0, "animation": 0, "handmade_feel": 0 },
  "mean": 0,
  "defects": [{ "tag": "stiff_limbs", "clip": "attack", "frames": [2, 3], "critical": true, "note": "" }],
  "verdict": "PASS|FAIL"
}
```

Save each result as `docs/reports/quality-64/<runId>/review-<character>.json`. Acceptance needs two consecutive PASS runs.
