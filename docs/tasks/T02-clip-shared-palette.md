# T02 — pixel-harmony: one shared palette for a whole clip

- **Status / owner:** see [BOARD.md](BOARD.md) · **Depends on:** nothing · **Owner time:** none · **Agent:** any (good Codex task)

## Problem

`harmonize()` builds its tone ramps from the colour counts of **one** image. Animation frames of the same
character have slightly different counts, so the k-means tone split and the "dominant colour" per tone can
differ frame to frame: the same armour plate may get a different shade in frame 3. In motion this reads as
flicker, which the owner has penalised in every round (weakness note `flicker`).

## Change

1. In `src/workbench/pixel-harmony.ts` add
   `harmonizeClip(frames: Img[], spec: HarmonySpec, canvas: number, options) : HarmonyResult[]`.
   - Ramps and the colour→label map come from the **summed** colour counts of all frames (one `buildRamps` call).
   - Every frame uses the same scale `s` (from the largest frame bounding box) and the **same feet row**,
     so the figure does not jump; frames are placed with a shared offset, not centred one by one.
   - Everything else (cleanup, downscale, outline, protected face) runs per frame as today.
   - `harmonize()` stays byte-identical (the Amber fixtures must still pass unchanged).
2. CLI: `scripts/pixel-harmony.ts render-clip <frames-dir> --materials <json> --size N [--margin M] --out <dir>`
   reads `NN.png` (and copies `durations.json` if present), writes `NN.png` per frame plus a filmstrip sheet
   (each frame zoomed, then 1× on light/dark/grass). `analyze` should accept a frames dir too (union of colours).
3. Tests in `test/pixel-harmony-clip.test.ts`:
   - two identical frames → identical outputs;
   - a frame and the same frame shifted 3 px right → outputs identical up to the 3 px shift (same palette, same feet row);
   - the output palettes of all frames are subsets of one shared set;
   - the existing Amber tests unchanged.
4. Document `render-clip` in `docs/PIXEL_HARMONY.md` and add it to the sprite-pipeline skills' animation section
   (both `.claude/skills/sprite-pipeline/SKILL.md` and `.agents/skills/sprite-pipeline/SKILL.md`, kept identical).

## Done when

`npm run typecheck` clean, full `npm test` passes (report the numbers), one commit, BOARD/LOG updated.
