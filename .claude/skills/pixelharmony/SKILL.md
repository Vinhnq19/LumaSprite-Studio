---
name: pixelharmony
description: Clean an AI-generated, pixelized sprite master (remove colour noise, rebuild outline, material ramps) and export it at 32/48/64/... px. Use after pixelizing an ImageGen concept, before importing into LumaSprite.
---

# pixelharmony

Turns a noisy pixelized master (for example from Agent Sprite Forge `pixel_look.py master`)
into clean sprites at each requested size. Needs Python 3 and Pillow with
`get_flattened_data()`. Run the Python commands from this skill directory.

## Why

Shrinking a pixelized image with nearest-neighbour breaks outlines and leaves "AI" colour
noise (lone pixels, too many tones). This tool reduces information *before* shrinking:
material ramps -> cleanup at master size -> area-weighted downscale -> outline -> cleanup.

## Steps

1. **Get a master that is at least as big as the largest size you need.**
   Use [sprite-pipeline](../sprite-pipeline/SKILL.md) for direct pixel concepts.
   Make a separate chibi concept for sizes ≤40 px. Extract each master with
   Forge or area majority. Avoid fixed-grid sampling and never upscale.
2. **Group colours by material:**
   `python pixelharmony.py analyze master.png -o master.materials.json`
   Open the JSON and fix the auto guess. Each group is one material (hair, skin, steel,
   cloth...) with its colours dark to light. Typical fixes: a very dark hair tone split into
   its own group, gold split in two, eyes. Put eyes/gems in `protect`; skin groups in `skin`
   (face lines touching skin are kept); `line` is the outline group.
   Every colour in the master must be in exactly one group.
   Set `"metal": ["steel", "gold"]` to explicitly identify metal groups.
   At ≤40 px near-white folds into the next lightest metal shade. A glint
   covering ≤5% of the metal can use a spare tone. See the
   [shared rules](../../../docs/PIXEL_HARMONY.md#small-metal-ramps).
   Optional keys: `"max_tones": {"cloth": 2}` caps tones for a material (flat cloth looks
   cleaner with 2); `"ramps": {"hair": {"4": ["#..", "#..", "#..", "#.."]}}` pins
   owner-approved colours for a given tone count.
3. **Render each branch separately.**
   `python pixelharmony.py render master.png --materials master.materials.json --sizes 48,64 -o out/`
   Repeat for the chibi master and its own materials with `--sizes 32`.
   Writes `<name>-<size>.png` (square canvas, feet on the bottom margin) and `<name>-sheet.png`
   (zoomed + 1x on light, dark and grass backgrounds, with colour count and lone-pixel rate).
4. **Look at the sheet.** Targets: lone pixels about 5% (under 8%), 1x readable on all three
   backgrounds, eyes present. Small sizes are simplified hard on purpose (2 tones, no inner
   detail lines). Always touch up ≤40 px on the grid using the Studio CLI
   `to-grid` and `from-grid`. Recheck the edited PNGs with `review`.
5. Optional: `--no-hue-shift` keeps original hues (default shifts shadows slightly toward
   violet and lights toward warm, which makes the palette feel unified), `--margin N`.

## Tone budget per size (automatic)

| sprite height | tones per material | small clusters merged |
|---|---|---|
| <= 40 px | 2 | 2 px, plus specks of another material (trim, rivets) and inner lines that do not separate two materials |
| <= 80 px | 4 | 2-3 px |
| > 80 px | 5 | 3 px |

Materials under 3% of the sprite get 1 tone at <= 40 px, at most 2 above.
LumaSprite port (matching sprite pixels) from the repository root: `node scripts/pixel-harmony.ts analyze|render ...`
(`src/workbench/pixel-harmony.ts`, test `test/pixel-harmony.test.ts`).

Reference inputs and original approved outputs in `test/fixtures/pixel-harmony/`.
