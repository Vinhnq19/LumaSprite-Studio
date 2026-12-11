# Agent paint brief — E1: repaint a clip over the rig render

Shared brief for Claude, Codex and Antigravity in P2 of [agent-pixel-plan.md](./agent-pixel-plan.md). Each agent works alone; nobody judges their own or another agent's work (the owner judges, blind).

## Task

Repaint the Sallet Knight **idle** clip (6 frames, 64x64, right-facing) the way a professional pixel artist would hand-draw it. The current frames, rendered by the 3D rig pipeline, are your **underlay**: they fix the character design, pose, proportions, canvas position (feet on the same row) and the motion. Your job is the craft — clusters, values, outline, shading and clean frame-to-frame changes — not a redesign.

Keep:

- The design: sallet helmet with gold crest and red plume, steel armour, crimson cloth, sword held as in the underlay.
- The frame count, the order and `durations.json`.
- Only palette colours: the characters listed in the grid header, with `.` for transparent.

## Tools

All commands are `node --experimental-strip-types scripts/pixel-grid.ts ...` with `--palette knight`:

- `to-grid --in <png dir> --out <txt dir>` converts frames to text grids (one character per palette colour; the `#` header lists each colour with its OKLab lightness `L`).
- `from-grid --in <txt dir> --out <png dir>` converts back (it validates the size and characters).
- `preview --in <png dir> --out <sheet.png>` gives a 1x, 4x and silhouette sheet. Look at it: 1x is the in-game size.
- `lint --in <png dir>` gives noise, outline and value metrics, for self-checks only. Hitting a number is **not** the goal.
- `diff --in <png> --base <png>` shows how many pixels changed between two frames.

## Process

1. Convert the underlay to grids, preview it, and study the pose and design.
2. **Paint frame 00 as the keyframe**, in this order:
   - silhouette;
   - large value masses (a dark anchor on the torso and legs);
   - planes lit from one direction (top-front);
   - outline;
   - small details last (eye, crest, glints).
3. **Derive frames 01–05 from your frame 00.** Follow the underlay's breathing motion by moving whole parts by whole pixels. Pixels that do not need to change must stay identical, so there is no flicker.
4. Self-check: `from-grid`, `preview` at 1x and 4x, `lint` (offPalette must be 0), and `diff` between neighbouring frames. Fix what looks wrong at 1x.

## Craft rules

- **Read at 1x first.** If a detail does not read at 1x, simplify it.
- **Silhouette:** clear and readable, with no stray single-pixel spikes.
- **Value:** a dark mass anchors the figure. Highlights are scarce and only on top-facing planes (helmet top, shoulder tops, blade edge). No pillow shading (lightness falling off evenly toward the outline on all sides), and one light direction.
- **Clusters:** use fewer, larger flat clusters. No isolated single pixels except deliberate accents (eye, glint). No banding (parallel stripes of adjacent tones). Diagonals step regularly.
- **Outline:** one pixel thick and continuous, never doubled. A lighter or coloured outline is fine only where light hits.
- **Animation:** keep changes between frames minimal and deliberate.

What the owner's blind tests have shown so far:

- A shiny, highly rendered look (many highlights and mid tones) loses.
- Making the pose more compact on purpose also lost (P1 idle lost 12/12), so keep the underlay pose.
- Thin, clean shapes are preferred over heavy filled ones.

## Output

Write to `.cache/p2/e1/<author>/` (author = `claude`, `codex` or `antigravity`):

- `grid/00.txt` … `grid/05.txt` — your painted grids;
- `idle/00.png` … `idle/05.png` and `idle/durations.json` (from `from-grid`, with durations copied from the underlay);
- `notes.md` — 10 lines or fewer: what you changed and why.

Touch nothing else. Do not read other authors' folders or `.cache/pairwise/`.
