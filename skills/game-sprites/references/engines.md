# Engines: getting the clips into the game

Read after the checks pass. One `<name>.anim.json` is the source. Engine files are made from it; do not edit them by hand.

| Need | Section |
|---|---|
| Atlas and server file | Pack |
| Hand edits made in Aseprite | Aseprite |
| Phaser 4 | Phaser |
| PixiJS 8 | PixiJS |
| Godot 4 | Godot |
| Unity 6 | Unity |
| Sprite faces the wrong way or jumps when mirrored | Mirroring |
| The server must decide hits | Server file |
| A name or a path is refused | Names and paths |

## Pack

```bash
bun scripts/pack.ts atlas art/hero.anim.json public/hero --tick-rate 20
```

Frames are read from the folder of the anim.json, as `<name>/<clip>/<nn>.png`. The output is `hero.json` and `hero.png` (JSON hash, 2 px padding, 1 px extruded edge, no trimming, 4096 px at most per page), `hero.anim.json`, `hero.combat.json`, and `.emission.png` / `.normal.png` atlases with the same layout when the file asks for them. A character too big for one page gets `hero-1.json`, `hero-2.json`. Give the loader every page.

## Names and paths

Names in an anim.json or an export become file paths, and such files may come from other people. Each path step may use letters, digits, `_`, `-` and `.`, must not start with a dot and has 100 characters at most. The scripts also refuse a path that leaves its folder through a symlink. Rename the tag or clip; do not loosen the check.

## Aseprite

```bash
aseprite -b hero.aseprite --sheet sheet.png --data export.json --format json-hash --list-tags --list-slices
bun scripts/pack.ts aseprite export.json art/hero.anim.json art
```

What: frame tags become clips and frame durations become ticks. Pivot, events, boxes, sockets and mirrors already in the anim.json stay. A slice named `pivot` moves the pivot. Keep the sheet next to the export. Name tags like the clips (`run_e`); a tag with `repeat` 1 plays once. Export without trim or rotation.
How to check: read the `warnings`. A tag with a new frame count means its events and boxes need a look.
Not verified: no Aseprite install was available. The reader follows the fields Aseprite's exporter writes.

## Phaser

Copy `boilerplate/phaser-anims.ts` and `anim-types.ts`. Load the atlas with `this.load.atlas`, call `registerClips`, then `playClip(sprite, file, 'run_w')`. Set `pixelArt: true` for pixel style.

- The atlas `anchor` sets the origin. Do not call `setOrigin`.
- The loader builds the animations itself, so loops and frame times come from the anim.json.
- For server-driven characters use `showAt(sprite, file, clip, ageTicks)`.

Checked in Phaser 4.3.0, headless Chrome, WebGL and Canvas: frame times, loop, one-shot end, events, pivot and mirror.

## PixiJS

Copy `boilerplate/pixi-anims.ts` and `anim-types.ts`. Load each page JSON with `Assets.load`, build the map with `sheetTextures(...pages)`, and drive an `AnimatedSprite` with `playClip` or `showAt`.

- PixiJS reads `anchor` and `animations` from the sheet, not `duration`. The times come from the anim.json.
- Frame names must be unique across the game: textures are cached by name.
- For pixel style set nearest filtering before loading.
- `showAt` fires no events.

Checked in PixiJS 8.24.0, headless Chrome.

## Godot

Copy `boilerplate/godot_sprite_import.gd` into the project, next to the art:

```bash
godot --headless --import
godot --headless --script res://godot_sprite_import.gd -- res://art/hero.anim.json
```

It writes `hero.frames.tres` (speed 60, each frame's duration = its ticks) and `hero.tscn` (offset = minus the pivot, nearest filter for pixel style). The node position is the foot. Events and mirrors are metadata on the SpriteFrames. `frame_changed` is not sent for the first frame at `play()`: handle events on frame 0 yourself.

Checked in Godot 4.8: imported, played headless with fixed frame time (frame changes on the expected ticks, loops loop, one-shot ends), and rendered once to check pivot and mirror.

## Unity

Docs only: `boilerplate/UnitySpriteImporter.cs` has not been compiled or run. Put it in an `Editor` folder, add `com.unity.nuget.newtonsoft-json`, copy the anim.json and frame folders under `Assets`, select the anim.json and run Assets > Import anim.json. It sets a custom pivot per sprite and writes one AnimationClip per drawn clip, with events. Set pixels per unit to your project's value. Check clip lengths and the pivot in the Editor before you trust it.

## Mirroring

The turn must happen around the pivot, or the foot moves.

| Engine | Use |
|---|---|
| Phaser 4.3, atlas with `anchor` | `setFlipX` (the loader does) |
| PixiJS 8 | negative `scale.x` |
| Godot 4 | `scale.x = -1`, not `flip_h` |
| Unity | `localScale.x = -1` |

A character with something on one side (weapon hand, scar, text) needs drawn west frames, not a mirror.

## Server file

`hero.combat.json` lists, per clip name, when each box is live and each event fires, in ticks of your server rate (`to` excluded). `boxes` is for the facing the name draws, `flipped` for the other one. A box shorter than one server tick still gets one tick and a warning. The server decides hits from this file. The client uses events only for sound and effects. A loop that is not a whole number of server ticks gets a warning: keep loop ages in 60 Hz ticks.
