# Run cycle (side view)

Adapted from with-pebbly/aseprite-ai-artist rule 42 (walk and run), MIT; see
[../SOURCES.md](../SOURCES.md). Numbers assume a 30-35 px figure. Where this file and
[owner-lessons.md](owner-lessons.md) disagree, owner-lessons wins (notably on torso bob).

## Poses

1. **A step is contact, down, pass, up;** two steps (near leg, then far leg) make one 8-frame cycle.
   Draw the two contacts and the passes first, then down and up, then read the filmstrip.
2. **Run contact lands under the body:** foot 1-3 px ahead of the hip, knee bent, not the long reach
   of a walk. The back foot has already left the ground.
3. **A run has a flight phase:** about 2 of 8 frames with no foot touching, the lowest foot at least
   2 px above the ground row. *Untested with this owner; mark it in notes.*
4. **`pass` is the frame people skip.** Support leg straight under the hip, swing foot tucked near the
   support knee. Never replace it with "legs together".
5. **Feet are never level in the air.** Toe-off: heel up, toe on the ground. Swinging foot: toe down
   just after toe-off, tucked at pass, toe up as it reaches forward.
6. **Arms oppose legs.** Near leg forward, near arm back. Run swing is wide (about +/-50 degrees) with
   the elbow bent near 90 degrees and the fist closed. A sword arm swings less than a free arm but
   still moves with the stride. The blade stays rigid and attached to the hand; only its angle trails
   the hand's change of direction by one frame.
7. **Lean 10-15 degrees** (hip to shoulder shifts about 2 px), head about 1 px ahead of the hip.
8. **Loose parts stream back:** the plume and skirt trail the body and lift one frame after the body
   drops ([motion-core.md](motion-core.md), secondary motion).

## Bob

- Generic advice is a 3-4 px hip bob at this size. **This owner preferred a stable torso
  (0-1 px, 12/12 in r3).** Keep the torso near-level and get the energy from the legs, arms, lean and
  plume. The head follows the torso; it does not bob on its own.

## Loop and volume

- Frames 04-07 are 00-03 with near and far limbs swapped, **not flipped**: flipping reverses facing
  and light direction.
- Frame 00 must follow 07 plausibly, and the head must not drift across the loop.
- Thigh, shin and arm lengths and thicknesses stay constant in every frame; only foreshortening may
  shorten them. A limb that "grows" by frame 05 is a volume error.
- Run timing: 8 frames at 70-100 ms each (cycle 0.55-0.8 s). If the brief fixes durations, keep them.
- **At most three personality tweaks** on the base cycle (lean, head delay, arm a frame late, ...).

## Running in place

The Knight runs in place (the engine moves it). The planted foot still slides backwards across the
contact frames at a steady rate; in-place runs must not show a foot that skates forward.
