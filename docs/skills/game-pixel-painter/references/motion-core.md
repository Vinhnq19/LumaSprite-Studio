# Motion core

Adapted from with-pebbly/aseprite-ai-artist rules 40 (timing and spacing) and 45 (secondary motion),
MIT; see [../SOURCES.md](../SOURCES.md). Pixel numbers below assume a figure about **30-35 px tall**
(the Sallet Knight is 35 px from plume to sole on a 64x64 canvas). Scale them for other sizes.
Every number is a starting point to check in the filmstrip, not a target to hit.

## Timing and spacing

1. **Timing is when, spacing is how far.** Fix the beat first ("contact on 00 and 04", "hit on 03"),
   then the per-frame offsets. Offsets must add up to the total travel.
2. **One tick ladder per clip.** At 60 Hz use multiples of about 16.7 ms (33, 50, 67, 83, 100, 117,
   133, 167). Default is 100 ms; 42-50 ms only for a smear, snap or impact frame.
3. **Ease with spacing, not with more frames.** Gaps are small near a key pose and wide in the middle
   (e.g. 1, 2, 3, 3, 2, 1 px). Even spacing is for machines. A gap under 1 px is a hold or a
   sub-pixel change (shift a highlight or an outline pixel instead of the whole part).
4. **A pose meant to be read lasts at least about 83 ms**; a read-hold about 170 ms. A one-drawing
   smear or snap frame (42-50 ms) is meant to be barely seen.
5. **Weight lives in holds and recovery**, not in a long wind-up: long start, very short action,
   medium settle.
6. **Frames between keys set the mood.** 0-1 in-betweens is a violent snap, 2-4 sharp and alert,
   5-8 casual, 9 or more slow and heavy. Change the count, not the drawing, to change the mood.
7. **Arcs, not lines.** Head, hand and weapon tip travel on curves. Put their positions in `plan.md`
   and check that each frame's point sits on a smooth curve. Three points in a straight line only for
   short, fast, powerful moves.
8. **Mass is constant.** When something squashes by N px it widens by about N. Rigid parts (helmet,
   blade, pauldrons) do not deform.
9. **Adjacent keys in a fast cycle differ by at least 3 px of silhouette**, or the eye strobes.
   Near-identical neighbours read as jitter, not motion.
10. **Vary at least two durations** in any loop of 4 or more frames, unless the brief fixes them.
11. **Exaggerate keys.** Draw extremes at roughly 150 % of what feels right; 1x viewing eats subtlety.
12. **Solid drawing: no twins.** Near and far arms or legs differ by at least 1 px or an angle in
    every frame.

## Secondary motion (plume, skirt, sash, weapon tip)

1. **Leader first, followers later.** Paint the body motion, then each loose part 1-2 frames behind
   the part it hangs from. Lags add up along a chain (torso, then head, then plume tip).
2. **The root does not move relative to its anchor.** Pixels at the attachment (plume base on the
   crest, skirt at the belt) move with the body; amplitude grows toward the free end.
3. **Overshoot, then settle with decaying amplitude.** When the body stops, loose parts keep going
   2-4 frames: 3, 2, 1, 0 px. Never one frozen frame. Thin cloth swings further than heavy cloth.
4. **Counter the body bob.** The body drops; the plume and cloth lift one frame later, then fall as
   the body rises. A visible 1-2 px is enough.
5. **Cloth streams with speed.** Standing: hangs with about 1 px sway. Running: trails back with a
   small bob. Sudden stop: swings through, rebounds, hangs.
6. **Edges are one continuous curve** (C, S or reverse C). Step lengths change smoothly
   (4-2-1-1-2-4), never kink.
7. **Few folds.** A skirt or cape at this size is 2-3 value bands and one or two fold lines from the
   belt. Folds that appear and vanish every frame are noise.
8. **Different loop lengths hide the repeat** when the clip length allows it (body 8, plume 4 + 4
   with a different phase).
9. **Protect the silhouette.** Loose parts must not merge with legs or the back arm: leave a 1 px gap
   or separate them by value.
10. **Carried items lag like pendulums.** The weapon tip trails the hand by one frame at start and
    stop, and holds a constant offset from the hand while the body is steady.
11. **Small colour counts get lost in motion.** Merge clusters that split and rejoin from frame to
    frame.

## Named failures (use these words in review)

| Symptom | Cause | Fix |
|---|---|---|
| Slideshow | even spacing, equal durations | add holds and easing |
| Sluggish mush | an in-between on every gap | keep the extremes, delete a middle drawing |
| Floaty | no hold at apex or impact, no overshoot | hold the extreme, add one settle frame |
| Strobe / jitter | near-identical neighbours, or static parts changing | differ by 3+ px, or freeze the static parts |
| Glued-on plume or cloth | zero lag, same offset as the body | shift the tip 1-2 frames later |
| Flapping | no anchor, constant amplitude | fix the root, grow amplitude to the tip |
| Dead stop | no overshoot or settle | add 2-4 decaying frames |
| Cycle looks like a cycle | every part shares one period | offset the loose-part loop |
| Twins | near and far limbs identical | 1 px or angle difference |
