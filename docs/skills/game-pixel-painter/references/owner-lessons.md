# What the owner's blind rounds showed

These lessons come from owner-judged pairwise rounds r1-r7 (`docs/reports/quality-64/`). They
**override** the generic rules in the other files. Update this file after each round, with the round
id; delete a lesson that a later round contradicts.

## Proven (repeated or large margins)

- **Hand-painted beats rule-based polish.** Claude's painted idle beat the rig render 9/12 (r5) and
  8/8 (r6); the painted attack beat the rig 2-0 (r7).
- **A stable torso on the run won 12/12** (P1, r3): 0-1 px bob on the torso. Big generic bobs are
  not what this owner prefers; put the life in the limbs, plume and cloth instead.
- **Thin, broken smear arcs beat the base smears; long held attack poses lost to both** (r4).
- **Matching the reference's numbers does not win.** P1 idle matched Warrior's compactness and fill
  almost exactly and lost 12/12 (r3). Do not chase metrics.
- **Small parameter tweaks are invisible** (r2: 96 ties out of 108). A change must be visible at 1x
  in the filmstrip to matter.
- **A shiny, highly rendered look loses.** Many highlights and mid tones read worse than thin, clean
  shapes with few highlights.

## Known gaps (post-r7 analysis, `docs/plans/post-r7-plan.md`)

- **Motion against Warrior: 0/8 in r7.** Painting over the rig's poses fixed the craft but kept the
  rig's motion. Secondary motion is missing: in the painted run, rows 23-36 are identical in all
  8 frames, while static-looking parts still flicker.
- **Value overcorrected.** The old "dark mass as anchor" rule pushed the dark share to 0.58-0.59
  (Warrior 0.36-0.41). The torso became a near-black navy block. Do not use that rule.
- **Idle too still.** E1 idle centroid travel 0.19 vs 0.52 for Warrior, and frames 04/05 were
  copies of 00.
- **Attack reach short.** Widest attack frame 43 px vs 55 px for Warrior.

## Overrides of the generic rules

| Generic rule | Here |
|---|---|
| Run hip bob 3-4 px at 30 px ([run.md](run.md)) | torso bob 0-1 px (2 at most); move legs, arms, plume |
| Wind-up for heavy blows | player attack: none, or one frame of 50 ms or less |
| "Dark masses anchor the figure" (old brief v1) | removed; follow [value.md](value.md) |

## Open questions (not yet tested by the owner)

Mark in `notes.md` when you use one of these, so the round can test it:

- exaggerated keys (about 150 %) and longer attack reach;
- a run flight phase (2 of 8 frames with no foot on the ground) under a stable torso;
- plume and skirt lag with decaying overshoot;
- idle weight shift and staggered chunks instead of a uniform breath.
