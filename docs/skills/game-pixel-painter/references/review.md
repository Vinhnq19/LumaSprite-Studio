# Review before hand-over

Structure adapted from with-pebbly/aseprite-ai-artist rule 07 (review checklist), MIT; see
[../SOURCES.md](../SOURCES.md).

**You never rate your own art.** AI judges agreed with the owner only 8-38 % of the time in this
project, and ranked in reverse. Review means finding mechanical faults and naming the most visible
failure, then fixing it. It never means "this looks good".

## Mechanical checks (run them)

- `lint`: `offPalette` is 0.
- `from-grid` accepts every grid (size and characters).
- Canvas, frame count, `durations.json` and ground row match the brief.
- `diff` between neighbours: no two adjacent frames are identical unless the brief asks for a hold.
- Static parts are pixel-identical across frames (no flicker); visor and face pixels never change in
  a loop.
- Planted feet do not move in idle; the in-place run's planted foot slides backward only.
- Limb lengths and thicknesses are constant; opaque pixel count varies by about 2 % at most.
- The last frame leads into frame 00 (loops only).
- Smear frames shrink and vanish; none is held longer than its plan says.

## By eye (look at the `preview` sheet)

1. **1x row first:** this is the in-game size. Does each frame read as one clear pose?
2. **Silhouette row as a filmstrip:** do the masses move along arcs, with spacing that eases into
   the key poses? Do the loose parts trail and settle?
3. **4x row last,** only to find the pixels behind a problem you saw at 1x.

Then write **one** sentence naming the biggest visible failure with a word from the table in
[motion-core.md](motion-core.md) ("glued-on plume on 02-04", "slideshow spacing in 05-07"). Repaint
whole frames to fix it. Two loops at most.

## Notes

`notes.md`, 10 lines or fewer: the passes made, the failure fixed in each loop, any open-question
rule you used from [owner-lessons.md](owner-lessons.md), and rough time per pass. No self-assessment
of quality.
