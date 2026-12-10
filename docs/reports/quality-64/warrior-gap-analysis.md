# Sallet Knight vs Warrior-V1.3 — gap analysis after the blind test

Context: the owner blind test of commit `a84ad1d` ([blind-test-knight.json](./blind-a84ad1d/blind-test-knight.json))
preferred the Warrior-V1.3 reference on silhouette, outline, color, form and animation; the Knight won only on
handmade feel. This report explains why, using measurements on the local reference corpus (no reference pixels are
stored in the repo) and the sheets in `.cache/quality-64/blind-a84ad1d/`.

## Measurements (right-facing, 64px frames, reference recentred to the same baseline)

| Metric | Warrior idle / run / attack | Knight idle / run / attack |
|---|---|---|
| Dark pixel share (OKLab L < 0.35) | **0.36 / 0.41 / 0.40** | 0.18 / 0.18 / 0.16 |
| Light pixel share (L > 0.70) | 0.18 / 0.14 / 0.25 | 0.29 / 0.34 / 0.37 |
| Mean L | 0.47 / 0.44 / 0.50 | 0.55 / 0.56 / 0.59 |
| Silhouette compactness (perimeter² / 4πA, lower = simpler) | **4.51** / 5.67 / 10.74 | 7.91 / 6.73 / 9.39 |
| Bbox fill ratio | **0.66** / 0.48 / 0.40 | 0.47 / 0.46 / 0.40 |
| Run centroid travel per frame (px) | — / **1.68** / — | — / 2.90 / — |
| Run consecutive-frame silhouette IoU | — / **0.62** / — | — / 0.50 / — |
| Colors per frame | 17.0 / 16.3 / 16.8 | 19.3 / 18.8 / 19.2 |
| Mean color-cluster size (px) | 4.6 / 5.9 / 6.6 | 5.1 / 5.2 / 6.1 |
| Pixels in clusters >= 8px | 0.59 / 0.67 / 0.71 | 0.63 / 0.62 / 0.67 |

Idle value by vertical third (head / torso / legs):

| | Head | Torso | Legs |
|---|---|---|---|
| Warrior | L 0.51, dark 0.15 | L 0.45, **dark 0.44** | L 0.45, **dark 0.51** |
| Knight | L 0.62, dark 0.11 | L 0.52, dark 0.20 | L 0.52, dark 0.24 |

## Findings

1. **Value structure is the main gap (color, form, outline).** The reference anchors the figure on a dark mass: about
   half of the torso and legs sit in the darkest values and highlights are scarce and placed on top planes only. The
   Knight spreads mid and light values everywhere, so there is no dark anchor, forms do not separate by value, and the
   silhouette edge has nothing dark to read against. Cluster noise is *not* the problem: the Knight's cluster sizes
   and color counts are on par with the reference, which is why the noise gate passed while the blind test failed.
   Note that the recent breastplate and arm brightening (p3-stamps, p3-shading) moved the Knight further from the
   reference on this axis even though it fixed local defects.
2. **Silhouette is busier (silhouette).** Idle compactness 7.91 vs 4.51 and fill 0.47 vs 0.66: wide stance, a long
   sword held away from the body, cape and plume protrusions. The reference idles as one compact shape with arms close
   to the body and a short visible blade.
3. **Run is less coherent (animation).** The Knight's centroid travels 1.7x more per frame and consecutive silhouettes
   overlap less (IoU 0.50 vs 0.62): the whole body leans and bobs, where the reference keeps the torso stable and lets
   legs and arms carry the motion.
4. **Attack smear style (animation, visual).** The reference uses thin, broken arc lines; the Knight uses large filled
   crescents. Not measured yet; visible on the attack sheet.
5. **Keep: handmade feel.** The owner preferred the Knight here; the stamped head and plate art should be kept while
   values and poses change.

## Proposed fixes, in priority order

1. **Value pass (dark anchor).** Target, calibrated on the reference: dark share >= 0.35 overall and >= 0.40 in the
   torso and leg thirds; light share <= 0.25; highlights only on top-facing planes (helmet dome, pauldron tops, blade
   edge). Levers: per-material light offset in `shadeMaterialBuffer` (cape, tassets, legs, lower armor darker), cape
   and boots ramps shifted down, breastplate stamp turned into a mid-value plate with a narrow highlight band.
2. **Gate v4 measures what the blind test saw.** Add dark/light share (overall and per third) and silhouette
   compactness/fill to `sideview-quality.ts`, calibrated on the reference with the same margins as gate v3, so a
   flat-value sprite fails before review.
3. **Compact idle silhouette.** Narrower idle stance, blade lowered and closer to the leg, off-hand against the body;
   target idle compactness <= 5.5 and fill >= 0.6 while keeping the attack peak width ratio >= 1.65.
4. **Calmer run.** Reduce per-frame lean/hip variation so run centroid travel is <= 2.0 px and IoU >= 0.58.
5. **Thin broken smears.** Switch the Knight attack smear to thin arc strokes with gaps, closer to the reference style.

Re-run the blind test after (1)–(3); self-review scores were 3.79/5 when the owner preferred the reference on 5 of 6
criteria, so self-review alone is not a reliable acceptance signal.
