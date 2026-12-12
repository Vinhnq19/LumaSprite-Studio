# Attack (player melee, side view)

Adapted from with-pebbly/aseprite-ai-artist rules 44 (attacks and impacts) and 40 (timing), MIT;
see [../SOURCES.md](../SOURCES.md). Numbers assume a 30-35 px figure. Durations and frame counts
come from the brief; the numbers here are for planning the beat inside them.

## Phases

1. **Order:** anticipation, smear, hit (held), follow-through, recover, overshoot. If frames are
   short, drop from the front (anticipation) first, never the hit.
2. **Player attacks get no wind-up, or one frame of 50 ms or less.** The first frame after the
   button is the strike or the smear, or the controls feel laggy. (Enemies telegraph for 150-400 ms;
   that is a different clip.)
3. **Timing shape: long start, very short action, medium settle.** Weight shows in the hold and the
   recovery, not in the smear. A shipped side-view sword runs wind-up 100, smear 50, hit 100,
   follow 50, recover 50, overshoot 50 ms; for the player, cut the wind-up to 0-50 ms (rule 2).
4. **Power chain:** hips, then torso, arm, wrist and weapon tip, each about one frame later. The hips
   drop 1 px before the limbs move; one foot stays planted; the free arm swings back.
5. **Hit frame shows the result, not the touch.** The blade is already past the target line. Hold it
   100 ms (light) to 150 ms (heavy). This is the frame the hitbox attaches to.
6. **Stretch at the extreme.** Lengthen the arm or weapon 1-2 px at full reach while the body
   silhouette stays stable. **Attacks must reach:** the painted attack peaked at 43 px wide against
   55 px for the reference. *Longer reach is untested with this owner; mark it in notes.*
7. **Recovery is longer than the strike** and uses a different arc from it.
8. **Overshoot and snap back.** The guard pose returns as the idle pose shifted 1 px back for about
   50 ms, then settles. Even 1 px of overshoot is felt.
9. **Secondary parts settle late.** Plume, skirt and sash settle 1-2 frames after the body stops
   ([motion-core.md](motion-core.md)).

## Smears

- **Thin and broken beats filled** (owner, r4). The first smear frame is the biggest; later frames
  shrink to a thin arc and vanish.
- Paint the arc in the blade's two brightest palette colours, fully opaque. No dithered or
  semi-transparent blur.
- The arc joins the previous blade position to the new one along the swing path. Never smear the
  anticipation or the recovery.
- A smear lasts 1 frame at small sizes, 2-3 shrinking frames at 32 px and above, about 50 ms each.
  A smear held longer reads as a lingering blur; **long held attack poses lost** (r4).

## Combos

The current attack is a two-cut combo (pull back on 07, swing again on 08). Treat the combo and the
reach as separate changes: change one per round so the owner's verdict says which one helped.
