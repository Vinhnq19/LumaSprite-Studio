# T07 — Knight attack (sword slash)

- **Status / owner:** see [BOARD.md](BOARD.md) · **Depends on:** T03 (idle key A v2b), T05 (animate.ts)
- **Owner verdict (2026-12-13, GIF review):** none of A/B/C is up to standard; the attack is redone from ImageGen keys (v3) in another thread.
- **Owner time:** look at the GIFs and pick one (no blind round, owner's call 2026-12-13) · **Agent:** any

## Goal

Overhead sword slash for the red-plume knight at the idle size (42 px, key A v2b), facing right, that starts and
ends on the idle key: ready → wind-up (anticipation) → smear → hit (held) → follow-through → recover → overshoot.
Keep v2b's even 1 px outline and redrawn sword. Palette = the 9 colours of key A, nothing new.

## Inputs (in git)

- `T07/knight-base-noarm.txt` — key A v2b with the sword arm (forearm, hand, sword) and the red sleeve cut out,
  outline rebuilt. Hand-checked; boots restored from key A.
- `T07/knight-attack-a-spec.json`, `T07/knight-attack-b-spec.json` — frame specs (see below).

## Candidates (2026-12-13)

All three: 0 new colours, frame 00 = idle key A, canvas 64 × 52 (pad 8 left, 10 top, 14 right; feet stay on the bottom row band of key A).

| | Method | Frames · ms | Widest frame | Technical checks |
|---|---|---|---:|---|
| **A** | `scripts/weapon-swing.ts` + spec A: body from the base grid moved by layer-shift (lean back on the wind-up, 1 px lunge, plume lags a frame); arm (red sleeve + grey forearm, behind the body) and sword drawn per frame with clean blade ratios (2:1, 1:1, 1:2) and the v2b blade style; smear = thin ring sector around the hand between the old and new blade angle, thickest at the blade, broken on later frames | 7 · 120/110/50/110/80/90/70 = 630 | 37 px (idle 21) | 9 colours each, lone px 7.6–9.5 % |
| B | same spec, but the weapon is the v2b sword cut from key A and rotated with RotSprite (`src/rig/rotsprite.ts`) | 7 · 630 | 32 px | 9 colours, lone px 7.0–8.7 % |
| C | `scripts/animate.ts --preset attack` with A's frames 01/03/04 as the 3 keys, automatic parts | 6 · 620 | — | **fails the tear check** (frame 02: plume torn off by the preset's tail offset); starts on the wind-up, not on the idle key |

Previews (6×, not for production): `/mnt/project-files/previews/attack/knight-attack-{a,b,c}.gif` and `-strip.png`.

Agent's recommendation (method, not art): **A** — it is the only one where every frame keeps the blade style and the
1 px outline at any angle, and the spec is data, so another weapon or character is a new spec, not new code. B is
kept as a comparison because RotSprite keeps the exact v2b blade pixels. C needs hand-fixed parts and a preset that
starts from the idle key before it is usable for attacks.

## Re-run

```
node --experimental-strip-types scripts/weapon-swing.ts docs/tasks/T07/knight-attack-a-spec.json --out .cache/t07/a
node --experimental-strip-types scripts/clip-gif.ts .cache/t07/a --out out/review/knight-attack-a --zoom 6
```

Spec fields per frame: `ms`, `offsets` (layer-shift regions torso/tail/head), `key` (use a finished grid as is) or
`shoulder` + `hand` + `dir` (integer blade step) + optional `blade` (length), `smearFrom` (old blade direction),
`smearWidth`, `smearBroken`, `behind` (arm and sword behind the body).

## Next

1. Owner picks A, B, C or asks for changes (timing, reach, smear width, a horizontal slash instead of overhead).
2. Then: same spec at 64 px (render the base with pixel-harmony at 64, scale the points), and the clip into T04.
