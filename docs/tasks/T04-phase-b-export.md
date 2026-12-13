# T04 — Phase B: approved clips into the Unity exporter

- **Status / owner:** see [BOARD.md](BOARD.md) · **Depends on:** T03 (idle) approved by the owner; run/attack follow the same path
- **Owner time:** look at the result in Unity once · **Agent:** any (Codex for code, but run Unity and tests outside its sandbox)

## Steps (outline — refine when T03 is done)

1. Choose the canonical location for approved clips, e.g. `assets/characters/red-plume-knight/<clip>/NN.png` + `durations.json`
   (only owner-approved frames are committed; never Warrior).
2. Add a "painted clip" source so `buildPlatformerVerticalSlicePackage` and the Studio use those frames instead of
   the rig render, with the rig render as fallback for clips that are not approved yet.
3. Re-run both Unity slices: `powershell -ExecutionPolicy Bypass -File integrations/unity/run-platformer.ps1` and
   `run-courtyard.ps1`. Report pass/fail with numbers.
4. Owner checks the in-game look (not a blind round). Record the verdict in HANDOFF §0 phase B.
