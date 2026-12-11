# E1b idle — claude
- Frame 00 is the E1 keyframe, unchanged. Frames 01–05 are built from it as layers (head, plume root, plume tip, chest, left arm, right gauntlet, sword and hands, belt, skirt, legs), each moved by whole pixels. Revealed pixels are repainted by hand.
- Offsets copied from the underlay grids (best-fit shift per part): head (+1,-1) (+1,-1) (+1,0) 0 0; chest and left arm settle down 1 px in 03–04; the left arm lifts 1 px in 02 with the hands.
- Sword and hands drift (-1,-1), (-1,0), (-1,+1), (0,+1), then back to rest at 00 (the underlay's 02–03 blade shift, carried on as a loop).
- The right gauntlet swings forward 1 px in 01–03 and drops 1 px with the arm in 03–05. The belt drops 1 px in 02–04 (the torso lengthens, as in the underlay).
- Follow-through: the plume tip lags the head (it stretches in 01, rises in 03, and swings back past rest in 05). The back of the skirt hem flares 1–2 rows in 01–04 and tucks in at 05.
- A 1-row neck/jaw row fills the gap when the head is up or the chest is down. The legs never move. Flicker comes only from moving parts (lint flickerRatio 0.024).
- Changed pixels per step: 122, 86, 170, 140, 114 (loop 05→00: 72). Underlay: 178, 147, 119, 192, 86. No two frames are identical.
- No cape: it is not in the E1 design, and adding one would be a redesign.
