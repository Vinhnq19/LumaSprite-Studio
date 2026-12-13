# Pixel harmony

The owner approved the Amber Vanguard reference on 2026-12-12. The TypeScript
[workbench](../src/workbench/pixel-harmony.ts) and [CLI](../scripts/pixel-harmony.ts)
run locally without an image API. The [reference tests](../test/pixel-harmony.test.ts)
compare 32, 48 and 64 px against [Amber](../test/fixtures/pixel-harmony/).
The [CLI test](../test/pixel-harmony-cli.test.ts) checks the sheet after a grid edit.

## One call

Use [sprite-pipeline in Codex](../.agents/skills/sprite-pipeline/SKILL.md)
or [the same skill in Claude Code](../.claude/skills/sprite-pipeline/SKILL.md)
with the slash prefix in Claude Code.

```text
$sprite-pipeline subject="young male ranger, green hood, leather armor, brown boots, short bow" name=forest-ranger view=side sizes=32,64,128
```

The agent requests pixel art directly. Sizes ≤40 px use a separate chibi concept
with thick limbs and a height of about 2.5 heads. The agent extracts and cleans
each master separately. The owner decides on acceptance. No automatic asset import
or sprite commit.

## Manual checkpoints

1. For each branch use a full-body pixel concept on flat #FF00FF. Run
   `pixel_look.py master --image concept.png --proportions blocks --colors 32 --output-dir master`
   or take an area majority. ImageGen blocks are irregular, so avoid fixed-grid
   point samples. A 128 px canvas with a 4 px margin needs at
   least 120 px on the long edge. Larger sprites require larger masters.
2. `node scripts/pixel-harmony.ts analyze master.png` writes `master.materials.json`.
   Assign each colour once, dark to light by material. Check `line`, `skin`,
   `protect` for eye accents, optional `max_tones` and pinned `ramps`.
   Specify `"metal":["steel","gold"]` when grouping by hand. An explicit list
   replaces detection by name (steel, metal, iron, silver, armor/armour, gold
   and the automatic neutral group). Separate pale fabric from metal.
3. `node scripts/pixel-harmony.ts render master.png --materials master.materials.json --sizes 48,64 --out out/x`
   writes each PNG and a sheet with magnified and 1× views on light, dark and grass.
   Colour ramps vary by size. Cleanup precedes area reduction, then a 1 px outline
   and small-cluster cleanup. A skipped size returns a nonzero exit code.
   Render the chibi master separately with `--sizes 32` into the same directory.
4. Grid edits are required at every size ≤40 px. Use `node scripts/pixel-harmony.ts to-grid out/x/master-32.png --out edit.txt`,
   edit local defects with the existing legend, then
   `node scripts/pixel-harmony.ts from-grid edit.txt --out out/x/master-32.png`.
   If 32 px is still crowded, use the chibi concept for a Forge redraw at 30 rows and compare both.
5. `node scripts/pixel-harmony.ts review master --sizes 32,48,64 --out out/x`
   re-reads the final PNGs, reports metrics and refreshes the sheet without rendering over edits.
   Lone pixels have no same-colour neighbour in the four cardinal directions.
   Check ≤8% lone pixels, a continuous outline, clear eyes and readable shapes at 1×.
   At ≤40 px keep 1–2 tones per material, about 14 colours or fewer, and remove decorative trim.
   Combine concepts, 1× and zoomed views on light and dark backgrounds in
   `out/review/<name>-sheet.png`. Use `pairwise-review.ts` for the owner's blind round.

## Small metal ramps

At a fitted height ≤40 px, both implementations fold near-white metal
(Oklab L ≥0.88 and chroma ≤0.06) into the next lightest available shade before
fitting the ramp. A glint covering at most 5% of the material can keep white
if a tone is available. A white-only palette has no substitute. Explicit
ramps still win. The original Amber 32 px fixture remains intact. Its pinned
test checks the approved palette and the default test checks that only
the light steel changes from `#edebe6` to `#d0d1cf`.

## Forest Ranger smoke test, 2026-12-13

Codex used built-in ImageGen with two references for each redraw. The first
45×120 master yielded a 32 px candidate below 8% even though its eye was unclear.
A dedicated 13×30 master plus grid fixes resolved that issue. The final 32, 64
and 128 px PNGs used 7, 13 and 14 colours with 4.62%, 3.11% and 1.85% lone pixels.
These are technical checks only. No trial images are tracked.

The run exposed three gaps in the draft. Supply the subject explicitly, separate
the two master directories and measure the saved PNGs after edits. The local
Claude Code executor skill is user-scoped. Its Codex MCP call accepts paths in
the prompt. The actual image tool receives the two PNGs as image references.

## Clips: one palette for every frame

`node scripts/pixel-harmony.ts render-clip <frames-dir> --materials <json> --sizes 64 --out <dir>`
renders registered frames (`NN.png` on one canvas, optional `durations.json`) with **one** set of ramps built
from the colour counts of all frames, one scale and one placement (frames are cropped to their union bounding
box). A part that does not change between frames keeps exactly the same pixels and shades, so the clip does not
flicker. Output: `<dir>/<size>/NN.png`, `durations.json`, `sheet.png`. `analyze <frames-dir>` groups the colours
of all frames. API: `harmonizeClip()` in the workbench; tests in `test/pixel-harmony-clip.test.ts`.
The Python mirror has no clip mode yet; the TypeScript CLI is the reference.
