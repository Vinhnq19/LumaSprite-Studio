# Agent paint brief v2 — Knight run, one painting method per agent

Shared brief for the post-r7 methods test ([post-r7-plan.md](./post-r7-plan.md)). Each Claude agent paints the
Sallet Knight **run** with **one** method from §4. The owner judges all methods blind against each other and the
reference. Nobody judges their own or another agent's work.

What changed from [v1](./agent-paint-brief.md):

- The rig underlay no longer fixes pose and timing. v1 locked them, and the motion could not beat the rig.
- The value target is now a range, not "a dark mass". v1 overshot to 58% dark pixels.
- The upper body must move.

## 1. Task and fixed constraints

Paint an 8-frame run cycle, 64x64, right-facing, with these constraints:

- Every frame has `durations.json` = `[85,85,85,85,85,85,85,85]` and loops.
- Feet touch row 53 on contact frames. The character stays roughly where the rig puts it (about x 19–47); it runs in place.
- Use only the knight palette (`--palette knight`), with `.` for transparent.
- **Design** comes from the style model `docs/reports/quality-64/p2-agent-paint/e1-idle/00.txt`:
  - sallet with a 1-row gold crest and a comma plume;
  - square steel pauldrons;
  - navy torso, crimson skirt with one fold;
  - brown hose, steel knees, brown boots;
  - thin `aef` sword with a gold guard and a brown glove;
  - 1 px near-black outline.
- Reuse the model's vocabulary. Do not redesign the character.

## 2. Craft rules (all methods)

**Motion** is the main goal. Every round since r1 lost on motion.

- Cycle: 00 contact (near leg forward), 01 down, 02 passing, 03 up/push-off, 04 contact (far leg forward), 05 down, 06 passing, 07 up.
- Body bob is 1 px in total (2 at most): lowest on the down frames, highest on passing/up. The head stays level apart from the bob.
- **The upper body must move.** Arms swing against the legs: the free near arm pumps forward when the far leg is forward. Shoulders shift ±1 px. The sword hand moves a little with its arm. The torso keeps a constant forward lean.
- **Overlap:** the plume and the crimson sash or tail trail the body by one frame and settle after each push.
- No frame may be a pixel copy of the frame before it.
- Pixels that do not need to change stay identical (no flicker on static parts). Moving parts move as whole shapes; do not let every pixel shimmer.

**Value:**

- Dark pixels (OKLab L < 0.35, which includes the outline): about **0.40–0.45** of the figure.
- Light pixels (L > 0.70): **≤ 0.25**.
- The torso is mid-dark, not a black hole. One light direction (top-front, from the right). No pillow shading.

**Clusters and outline:** keep v1's rules.

- Fewer, larger clusters.
- No stray single pixels except deliberate accents.
- No banding.
- A 1 px continuous outline, coloured only where light hits.

**Read at 1x first.** If a detail does not read at 1x, simplify it.

## 3. Tools

All commands are `node --experimental-strip-types scripts/pixel-grid.ts <cmd> ... --palette knight`:

- `from-grid --in <txt dir> --out <png dir>` and `to-grid`
- `preview --in <png dir> --out <sheet.png>`: 1x, 4x and silhouette rows. **Look at it after each pass.**
- `diff --in <png> --base <png>`
- `lint --in <png dir>`: per-frame JSON, verbose. Prefer the one-line summary below.

Clip numbers in one line: `node --experimental-strip-types scripts/clip-metrics.ts <png dir>`. It reports dark, light, centroidTravelPx, silhouetteIoU and flickerRatio.

These numbers are for **hygiene and self-checks only**: offPalette must be 0, and dark/light should sit in range. Hitting other numbers is not the goal. For reference, the hand-drawn reference run measures dark 0.41, light 0.14, travel 2.0, IoU 0.60 and flicker 0.27.

## 4. Methods (each agent gets exactly one)

| Code | Method | Underlay | Process |
|---|---|---|---|
| **M1** | Straight-ahead, frame by frame | none | Paint 00 fully (silhouette → value masses → planes → outline → details). Then paint 01 *from* 00, 02 from 01, and so on to 07, checking that 07 loops into 00. Fix the motion afterwards by repainting whole frames, not by tweaking pixels. |
| **M2** | Skeleton first | your stick figure | 1. Write `poses.json` (joints per frame) and run `skeleton --in poses.json --out <dir>`, which draws stick figures and prints per-joint travel per frame.<br>2. Iterate on the **poses only** until the spacing and arcs read well in the preview and in the numbers. This is cheap, so do several rounds.<br>3. Paint the body around the sticks: same pass order as M1, all frames. |
| **M3** | Sketch first, pose-to-pose in passes | rig run, for proportions only | **Pass 1:** silhouettes of all 8 frames with one character (`a`). Preview the silhouette row and fix the motion here, where it is cheap.<br>**Pass 2:** block in 3 value masses (dark, mid, light) on all frames.<br>**Pass 3:** outline, materials and details on all frames. Keep shared parts identical across frames. |
| **M4** | Cut-out parts and touch-up | none | 1. Paint each part once as a small grid with a pivot: head and plume, torso, near and far upper arm and forearm, near and far thigh, shin and boot, sword, sash.<br>2. Write `track.json` (part offsets and layer order per frame) and run `compose --parts <dir> --track track.json --out <dir>`.<br>3. Hand-fix every frame: joints, contacts, overlaps, and the plume and sash lag. |
| **M5** | M3 plus the hand-drawn reference | rig run, for proportions only | Before painting, study the hand-drawn reference run: `d:/Download/Knight pack/Warrior-V1.3/Warrior/Individual Sprite/Run/` (8 PNGs) and its sheet `.cache/p3/ref/warrior-run-sheet.png`.<br>Learn its **motion** (what moves, by how much, the overlap), its value grouping and its cluster sizes. Then follow M3 exactly.<br>**Do not copy its design, shapes or colours:** the Knight stays the Knight. The reference is licensed, so never copy its pixels into any file. |

Paths: the rig run underlay PNGs are in `.cache/p2/e2/underlay/run/`, with grids in `.cache/p2/e2/underlay/grid-run/`.

## 5. Output and rules

Write to `.cache/p3/run/<code>/`:

- `grid/00.txt` … `grid/07.txt`;
- `run/00.png` … `run/07.png` (from `from-grid`) and `run/durations.json`;
- for M2 and M4 only, the working files (`poses.json`, `parts/`, `track.json`);
- `notes.md`, 10 lines or fewer: the passes you made, what you changed and why, and roughly how long each pass took.

Rules:

- Touch nothing else.
- Do not read the other `.cache/p3/run/*` folders, `.cache/pairwise/` or the earlier painted run (`docs/reports/quality-64/p2-agent-paint/e2-run/`).
- Do not score your own result. Finish when the hygiene checks pass and the 1x preview reads cleanly.
