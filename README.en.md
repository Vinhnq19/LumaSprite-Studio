# LumaSprite Studio

[Tiếng Việt](README.md) · English

A pixel art studio for 2D game assets that runs locally on your machine: draw, animate, build tilemaps, version assets, and export packages to Unity. Agents (Claude Code, Codex, Antigravity) can edit pixels with you, and you review every change.

![Mistfen marsh scene by day and then at night in the rain: stilt houses, the Ferryman holding a lantern, and a Bog toad](docs/brand/mistfen-scene.gif)

The scene above was built entirely in the Studio: auto-tiling terrain, stilt houses and props, parallax backgrounds with fog, rain, animated water, day and night palettes, and animated characters. The same package was imported and playtested in Unity.

## What it can do

| | | | |
|---|---|---|---|
| **Ferryman** · 64×64 | ![Idle](docs/brand/ferryman-idle.gif) | ![Walk](docs/brand/ferryman-walk.gif) | ![Talk](docs/brand/ferryman-talk.gif) |
| **Marsh blacksmith** · 64×64 | ![Idle](docs/brand/smith-idle.gif) | ![Run](docs/brand/smith-run.gif) | ![Jump](docs/brand/smith-jump.gif) |
| **Bog toad** · 48×40 | ![Hop](docs/brand/bog-toad-move.gif) | ![Hit](docs/brand/bog-toad-react.gif) | ![Defeat](docs/brand/bog-toad-defeat.gif) |
| **Forest Ranger** · 96×64 | ![Idle](docs/brand/ranger-idle.gif) | ![Run](docs/brand/ranger-run.gif) | ![Attack](docs/brand/ranger-attack.gif) |
| **Courier** · 96×96, top-down | ![Walk](docs/brand/courier-walk.gif) | ![Run](docs/brand/courier-run.gif) | ![Attack](docs/brand/courier-attack.gif) |

![The courier walking in 8 directions](docs/brand/courier-8-directions.gif)

- **Top-down characters** stand, walk, run, and attack in 8 directions, made from one concept picture with 5 views. Arms and legs are drawn from one shared set of joints, so the steps match in every direction. The Unity import gives you a playable character with collision that is drawn in front of or behind things correctly. How it is made (in Vietnamese): the [`topdown-character`](.claude/skills/topdown-character/SKILL.md) skill.
- **Characters** have foot points, hand points, hitboxes, and events attached per frame. In Unity they walk, talk, and take hits, with the planted foot drifting no more than 1 px between frames.
- **Props** have states: doors, chests, and lanterns toggle when triggered.
- **Terrain** picks edges and corners automatically, with slopes, half-steps, and collision.
- **Day and night** switch by palette while lanterns and windows stay lit.

Open the Studio to see these samples on the **Sample Shelf**:

![Project Hub with Sample Shelf: Forest Ranger, Ferryman, Marsh blacksmith, Bog toad, chest, and grass terrain](docs/brand/studio-shelf.en.png)

![Pixel Editor with the Ferryman open: canvas, palette, layers, and frames](docs/brand/studio-editor.en.png)

## Playable in Unity

**[Play it in the browser](https://vinhnq19.github.io/LumaSprite-Studio/)** (needs a computer with a keyboard)

![One playthrough: the stilt-house area by day, then through the dockhouse door to the second area at night](docs/brand/mistfen-play.gif)

This is a real 23-second capture of the Mistfen level in Unity. Every image was exported from the Studio.

- Two side-scrolling areas linked by the dockhouse door, keeping world state when you return.
- Run, jump, attack, and step automatically onto 8 px ledges and slopes.
- Talk to the Ferryman.
- The Bog toad hops, deals damage, and can be defeated.
- Chests give coins and a key, the key unlocks the dockhouse door, and you can pick up coins and potions.
- Light the lantern on the far shore to finish the level, showing time and coin count.
- Day and night, rain, fog, animated water, music, footsteps, and hit effects; HUD, inventory, and prompts are drawn with the Studio UI kit.

The game code lives in `integrations/unity/marsh`, and `run-marsh.ps1 -Areas -Web` builds the browser version; the art and audio data are only on the project owner's machine, so a fresh clone cannot rebuild the game yet.

## Getting started

Requires Node.js 22.18 or later.

```sh
git clone https://github.com/Vinhnq19/LumaSprite-Studio.git
cd LumaSprite-Studio
npm ci
npm run studio
```

Open the URL printed in the terminal, by default `http://127.0.0.1:4321/`. On Windows you can run [start-studio.bat](start-studio.bat) after `npm ci`, and your browser will open automatically.

The Studio opens in Vietnamese. Click **EN** in the top bar for English.

Projects are stored in the `projects/` folder of the directory where you run the command. To change the location or port:

```sh
npm run studio -- --root D:/MyGame/art --port 4400
```

## Making an asset from start to Unity

1. **Project Hub:** open a sample from the Sample Shelf, create a blank project, or import a PNG / sprite sheet.
2. **Pixel Editor:** draw across layers and frames, tag each animation, clean up stray colors, and check pixel lines with **Linter**.
3. **Maps** and **Tileset from materials:** create a tileset and assemble a level. Each tile can have collision, slopes, and half-steps.
4. **Production:** categorize assets, group them into a collection, fill in source and license, and click **Approve current content**.
5. **Export Unity package:** pick a collection and download the ZIP. Packages only include approved assets. To test early, turn on **Export drafts**; drafts go to a separate `-draft` folder.

Renaming an asset or replacing it with a new version does not break links in Unity. The **Recent exports** list flags "Outdated" when an asset changes after an export.

## Importing into Unity

Tested with Unity 6000.3.21f1 and URP 17.3.0; requires the `com.unity.2d.sprite` and `com.unity.2d.tilemap` packages.

1. Copy `integrations/unity/Runtime` and `integrations/unity/Editor` into your Unity project's `Assets/` folder.
2. In Unity, choose **LumaSprite → Import Studio Package...** and select the ZIP.
3. Assets go to `Assets/Resources/LumaSprite/<collection code>`. Tilesets become tiles in `Tiles/`, and scene maps become Tilemap prefabs with collision in `Maps/`. Re-importing into the same folder updates them.

## Using with agents

The Studio includes an MCP server so agents can read and draw pixels, lint art, and inspect preview images. Example config:

```json
{
  "mcpServers": {
    "lumasprite": {
      "command": "node",
      "args": ["D:/LumaSprite-Studio/bin/lumasprite.js", "mcp", "--root", "D:/LumaSprite-Studio/projects"]
    }
  }
}
```

Agents can also read and edit tilemaps: ask to "dig a pit in the middle of area 1", and the agent places the tiles, terrain edges auto-tile, and it inspects the rendered result.

MCP tools write directly to the project without an approval step. Click **Back up ZIP** before handing off a big task.

To review changes before writing, hand off the task right inside the Pixel Editor:

1. Select a layer, make a selection if you only want part of it edited, and click **Ask an agent**. The agent cannot change pixels outside the selection. For tilesets, selections snap to whole tiles.
2. On the task page, write your request and choose Claude, Codex, or Antigravity. Inspect the proposal and keep the parts you want.
3. Click **Send back to the Pixel Editor**, then **Accept into the layer**. Pixels you drew after handing off are preserved, and one Undo reverts the change.

The agent's CLI tool must be installed and signed in.

To edit an animation yourself, choose it in **Playback tag** and click **Animation desk**. The page opens that layer with the frames of that animation, and you send it back as in step 3. You can edit the pixels and each frame's duration there (**Set timing**, in steps of 10 ms). Agents can only edit pixels. A duration belongs to the whole frame, so it changes for every layer. **Ask an agent** also hands over only the chosen animation, so characters with more than 64 frames can be handed over one animation at a time. With no project open, **Animation desk** opens the sample clips, though their source images are not in the repo.

Detailed workflow: [docs/AGENT_GUIDE.md](docs/AGENT_GUIDE.md) (in Vietnamese). Other commands: `node bin/lumasprite.js --help`.

## Development

| Command | Purpose |
|---|---|
| `npm run check` | Type-check and run Node tests |
| `npm run test:studio-ui` | UI tests; requires Google Chrome and `npm run build` first |
| `npm run build` | Rebuild `dist/` |
| `integrations/unity/run-courtyard.ps1`, `run-platformer.ps1` | Unity tests; requires Unity installed |

Source layout: `src/` (core and server), `studio/` (UI), `integrations/unity/` (Unity importer), `scripts/` (CLI tools), `test/`.

Agents working in this repo should read [AGENTS.md](AGENTS.md) first, then the [task board](docs/tasks/BOARD.md) and [handoff](docs/HANDOFF.md).

## Current limitations

- Currently focused on side-scrolling games. The Mistfen kit has terrain, [stilt houses and props](docs/tasks/T16C-handoff.md) (in Vietnamese), parallax backgrounds, two NPCs and one creature, items, UI, effects, and audio. The Marsh blacksmith does not have a night variant yet and is not in Unity yet.
- Each agent handoff covers one layer and up to 128×128 px. Agents edit pixels; they do not add frames or change pivots.
- Tilemaps in Unity support animated tiles (Mistfen water), and have only been tested with the default renderer.
- Character anchor points, hitboxes, and actions are set via scripts or the Agent API; there is no UI for them in the Pixel Editor yet.

## License and reporting issues

**Source code:** MIT with Commons Clause ([LICENSE](LICENSE)). You can use, modify, and share it for free, including using the Studio to make your own game, but you may not sell the Studio or a service based on it.

**Art and audio:** all rights reserved ([LICENSE-ART.md](LICENSE-ART.md)). The samples on the Sample Shelf and images on this page (Forest Ranger, Ferryman, Marsh blacksmith, Bog toad, props, tiles, and Mistfen backgrounds) belong to the project: you may view and test them in the Studio, but you may not reuse them in another product. Art you draw yourself in the Studio is yours. The 64×64 knight base and legacy RPG prop pack are CC0. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

When reporting security issues, include your Node version, OS, reproduction steps, and redact any tokens or personal data.
