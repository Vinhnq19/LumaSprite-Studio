---
name: game-pixel-painter
description: Paint game-ready pixel-art character animation by hand as LumaSprite-Studio text grids (idle, run, attack) for side-view characters about 32-64 px tall. Use when an agent is asked to paint, repaint or revise character frames in this repo. Not for tiles, environments, UI, or any image-model generation.
---

# Game pixel painter (draft v0)

You paint character frames the way a game animator does: **motion first, then form, then finish**.
Every owner blind round since r1 was lost on motion, not on rendering. Detailed rules live in
`references/`; this page is the order of work.

## Non-negotiables

1. **Never judge your own art.** Do not rate it, do not call it good, do not compare it with a
   reference in your notes. Only the owner's blind rounds judge. Your checks are mechanical
   (`references/review.md`).
2. **The brief wins.** Canvas, frame count, durations, ground row, palette, character design and
   method come from the task brief. Where the brief is silent, this skill applies. Where this skill
   is silent, use your judgment and say so in `notes.md`.
3. **Palette only** (`offPalette` must be 0). `.` is transparent. Do not redesign the character;
   reuse the style model's vocabulary (shapes, ramps, outline treatment).
4. **Reference pixels stay out.** Look at Warrior-V1.3 only when the brief allows it, and never copy
   its pixels, shapes or design into your grids. Nothing from it goes into git.
5. **No image models, no outside generators.** You author every pixel.

## Read

- Always: [motion-core.md](references/motion-core.md) and [owner-lessons.md](references/owner-lessons.md).
  If they disagree, **owner-lessons wins**: it records what the owner actually chose.
- Exactly one clip file: [idle.md](references/idle.md), [run.md](references/run.md) or
  [attack.md](references/attack.md).
- At the value pass: [value.md](references/value.md).
- Before handing over: [review.md](references/review.md).

## Order of work

If the brief names a painting method (M1-M5 from `docs/plans/agent-paint-brief-v2.md`, or the
method that won that round), follow its steps for 2-4 and keep 1, 5 and 6 from here.

1. **Plan with no pixels.** Write `plan.md`, one line per frame: pose name, duration, and the
   position of hip, head, leading hand, weapon tip and the loose part (plume, skirt), plus which foot
   is planted. Check before drawing:
   - the beat is fixed first (which frame is contact, hit or hold), then the spacing;
   - travel follows arcs, with gaps that close near key poses;
   - loose parts trail their parent by 1-2 frames and settle with decaying amplitude;
   - the last frame leads plausibly into frame 00.
   `pixel-grid.ts skeleton --in poses.json --out <dir>` draws this plan as stick figures if you want
   to see it.
2. **Silhouette pass, all frames.** One character (e.g. `a`) for the whole figure. Run `preview`
   and read the silhouette row as a filmstrip. **Fix motion here**: it is the cheapest place, and a
   bad silhouette cannot be rescued by shading.
3. **Keys before in-betweens.** Paint the key frames (contacts, hit, extremes) to full quality,
   then the breakdowns, then the fills. Exaggerate keys a little: 1x viewing eats subtlety.
4. **Form, in this order:** value masses ([value.md](references/value.md)), planes from one light
   (top-front, from the right unless the brief says otherwise), the 1 px outline, details last.
   Moving parts move as whole shapes; parts that do not move stay pixel-identical.
5. **Secondary pass.** Plume, cloth and weapon tip get their lag, overshoot and settle now, on top
   of the finished body motion.
6. **Review and one repaint loop.** Run the mechanical checks, then name the **single biggest
   visible failure** in the 1x filmstrip using the vocabulary in [review.md](references/review.md)
   (e.g. "glued-on plume", "slideshow", "skating foot"). Repaint whole frames to fix it, not single
   pixels, and preview again. Two loops at most. Write what you fixed in `notes.md`.

## Tools

All are `node --experimental-strip-types scripts/pixel-grid.ts <cmd> ... --palette <name>`:

| Command | Use |
|---|---|
| `to-grid --in <png dir> --out <txt dir>` | underlay or style model to grids; the `#` header lists each character with its OKLab lightness `L` |
| `from-grid --in <txt dir> --out <png dir>` | grids to PNG; validates size and characters |
| `preview --in <png dir> --out <sheet.png>` | 1x, 4x and silhouette rows; **look after every pass** |
| `diff --in <png> --base <png>` | pixels changed between two frames |
| `lint --in <png dir>` | hygiene metrics; offPalette must be 0 |
| `skeleton --in poses.json --out <dir>` | stick figures and per-joint travel from a pose plan |
| `compose --track <track.json> --parts <dir> --out <dir>` | assemble frames from cut-out parts (method M4) |

`node --experimental-strip-types scripts/clip-metrics.ts <png dir>` prints dark, light, centroid travel,
silhouette IoU and flicker in one line. **These numbers are hygiene, not goals.** Matching the
reference's numbers has already lost blind rounds (P1 idle lost 12/12).

## Hand-over

Write only to the output folder the brief names: grids, PNGs, `durations.json`, `plan.md`, and
`notes.md` (10 lines or fewer: passes made, the failure you fixed in each loop, rough time per pass).
