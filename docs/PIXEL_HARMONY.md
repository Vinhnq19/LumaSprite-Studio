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

The agent makes a concept, asks Forge for a redraw with two references, extracts
a master, groups colours, renders, checks, touches up and reports in the ignored
cache. The owner decides on acceptance. No automatic asset import or sprite commit.

## Manual checkpoints

1. Start from a single full-body concept on a flat key. Forge's `ask-redraw` needs
   `--subject` for a cutout PNG. Send the ruler and design in request order to
   the built-in image tool. Extract the second figure with `redraw`. Check the
   measured master dimensions. A 128 px canvas with a 4 px margin needs at
   least 120 px on the long edge. Larger sprites require larger masters.
2. `node scripts/pixel-harmony.ts analyze master.png` writes `master.materials.json`.
   Assign each colour once, dark to light by material. Check `line`, `skin`,
   `protect` for eye accents, optional `max_tones` and pinned `ramps`.
3. `node scripts/pixel-harmony.ts render master.png --materials master.materials.json --sizes 32,48,64 --out out/x`
   writes each PNG and a sheet with magnified and 1× views on light, dark and grass.
   Colour ramps vary by size. Cleanup precedes area reduction, then a 1 px outline
   and small-cluster cleanup. A skipped size returns a nonzero exit code.
4. Use `node scripts/pixel-harmony.ts to-grid out/x/master-32.png --out edit.txt`,
   edit local defects with the existing legend, then
   `node scripts/pixel-harmony.ts from-grid edit.txt --out out/x/master-32.png`.
   If 32 px is still crowded, make a separate 30-row master and compare both.
5. `node scripts/pixel-harmony.ts review master --sizes 32,48,64 --out out/x`
   re-reads the final PNGs, reports metrics and refreshes the sheet without rendering over edits.
   Lone pixels have no same-colour neighbour in the four cardinal directions.
   Check ≤8% lone pixels, a continuous outline, clear eyes and readable shapes at 1×.
   At ≤40 px keep 1–2 tones per material, about 14 colours or fewer, and remove decorative trim.
   Use `pairwise-review.ts` for the owner's blind round.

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
