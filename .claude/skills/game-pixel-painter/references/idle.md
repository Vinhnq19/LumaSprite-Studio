# Idle

Adapted from with-pebbly/aseprite-ai-artist rule 41 (idle and breathing), MIT; see
[../SOURCES.md](../SOURCES.md). Numbers assume a 30-35 px figure.

1. **Feet stay planted.** The ground contact pixels never move, or the sprite skates.
2. **Move chunks in order, not the whole sprite.** Torso first, arms and hands one frame later, head
   last or not at all on some frames. Extremities travel 2-4 times the core (core 1 px, hands
   2-3 px). A uniform 1 px bob of the whole upper body is the textbook stiff version.
3. **Silhouette first, contents after.** Shift the outline, then the interior shading a frame later.
   Vertical-only motion is dull: add a 1 px horizontal drift on a secondary part (plume, hand,
   skirt hem).
4. **Mass is constant.** Opaque pixel count varies by about 2 % at most. When the body drops, the
   legs shorten or the soft parts widen; the character never grows.
5. **Time it with holds.** Hold the two extremes about twice as long as the transitions. A ready
   stance can be quick (around 100 ms per frame); a calm character is slow (300-500 ms).
6. **No two frames of the loop are identical** unless the brief asks for a hold. The painted idle E1
   had frames 04 and 05 equal to 00; avoid that.
7. **Stance is personality.** The rest pose comes from the role (a guard stance for a knight). Keep
   the style model's stance unless the brief says otherwise.
8. **Weight shift beats a plain breath** for a standing character: weight moves toward one foot,
   the head lags the hips by about two frames. *Untested with this owner; mark it in notes.*
9. **Loose parts lag and overshoot** (plume, skirt): 1-2 frames behind, 1-2 px overshoot, settle
   over 2-3 frames. A different loop length for the loose part hides the repeat.
10. **Never animate the face or visor** in the loop. Those pixels are identical in every frame, or
    the face shimmers.
11. **The loop closes.** The last frame leads plausibly into frame 00. Do not dither or texture
    moving areas: inconsistent pixels flash.
