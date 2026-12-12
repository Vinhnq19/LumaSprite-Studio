# Run posture and proportions (candidate rule, under test in r10)

**Not part of the skill yet.** Read this file only when your brief tells you to. It is round r10's one
variable; it joins [run.md](run.md) only if the owner's blind round keeps it.

## Why

In r9 the owner ticked "proportions" on every project run (m3, A1, A2, B1, B2) and never on the reference.
Bounding-box heights, plume included (derived from the licensed reference; no pixels). Means over all
frames of each clip:

| | Idle height (mean) | Run height (mean) | Run / idle |
|---|---:|---:|---:|
| Reference (Warrior) | 32.0 px | 27.4 px | 0.86 (4.6 px lower) |
| Knight style model e1-idle and r8/r9 runs (m3, A1, A2, B1, B2) | 35.3 px | 32.5–34.3 px | 0.92–0.97 |

The reference **runs crouched**: knees bent, torso leaned forward over the front foot, and its head is then
about a third of the running height. The Knight runs almost as tall as it stands, so its legs and torso read
long and its head small. The crouch depth below is an experimental target, not a measured optimum.

## Rule

1. **Crouch the run.** The full figure, plume included (`clip-metrics` `hMin`/`hMax`), is **3–5 px shorter**
   than the idle style model (35 px): about **30–32 px** on every frame. Get the height from the body, never
   by trimming the plume. Bend the knees on every frame. On the passing frames (02, 06) the support knee stays
   bent; this overrides "straight support leg" in [run.md](run.md). Keep the support foot under the hip and the
   swing foot tucked.
2. **Lower the body, do not shrink it.** Keep the head, helmet, plume, pauldrons and sword at the style model's
   size. The height comes out of the bent legs and the forward lean (hip to shoulder about 2–3 px forward), not
   out of a shorter head or torso.
3. **The crouch is a constant lowering of the body's baseline,** not extra vertical motion. The torso bob rule
   in [run.md](run.md) and [owner-lessons.md](owner-lessons.md) is unchanged.
4. Feet still touch row 53 on contact frames.

Check with `clip-metrics` and write the `hMin`/`hMax` you ended with in `notes.md`.
