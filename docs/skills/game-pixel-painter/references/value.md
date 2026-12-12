# Value and colour

Generic rules adapted from with-pebbly/aseprite-ai-artist rule 20 (colour for pixel art), MIT; see
[../SOURCES.md](../SOURCES.md). The palette is fixed by the brief, so this file is about **which
palette entries go where**, not about building ramps.

## Project targets (brief v2)

- Dark pixels (OKLab L < 0.35, outline included): about **0.40-0.45** of the figure.
- Light pixels (L > 0.70): **0.25 or less**.
- The torso is **mid-dark, not a near-black block**. The old "dark mass anchors the figure" rule
  pushed the dark share to 0.58 and is withdrawn ([owner-lessons.md](owner-lessons.md)).
- One light direction (top-front, from the right unless the brief says otherwise). No pillow
  shading (lightness falling off evenly toward the outline on every side).

Check dark and light with `clip-metrics.ts`. They are hygiene bounds; inside the bounds, judge by
the 1x preview, not by the numbers.

## Rules

1. **Value first, hue second.** Block the masses by lightness, using the `L` values in the grid
   header, and check the silhouette and form read before thinking about hue. If the masses mush in
   value, no hue choice fixes it.
2. **Value comes from the light, not the material name.** Steel in shadow sits low; only planes
   facing the light get the top one or two entries. Keep the lightest entry for small speculars and
   the darkest for the outline and contact accents, never for large areas.
3. **Few highlights, on top-facing planes only** (helmet top, shoulder tops, blade edge). A shiny,
   highly rendered look lost with this owner.
4. **One accent** (plume crimson or crest gold) on the focal feature, a small share of pixels.
   Everything else stays calmer.
5. **Touching regions differ in value or temperature,** so parts separate at 1x: the skirt against
   the legs, the far arm against the torso.
6. **Steel stays low-saturation;** let value, not hue, model it.
7. **Moving parts keep their value pattern from frame to frame.** If a cluster changes tone every
   frame without a reason, it flickers.
