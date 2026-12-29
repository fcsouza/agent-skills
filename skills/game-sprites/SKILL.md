---
name: game-sprites
description: >-
  Makes 2D game art that is ready for the engine: one approved character, its key drawings or video loops painted with Nano Banana 3, cut out, snapped to true pixels, aligned on the feet, checked, and packed with hit boxes for Phaser, PixiJS, Godot, Unity and an authoritative server. Also tilesets from seamless swatches, parallax layers, and lit sprites in HD-2D or 2.5D scenes with normal maps and shadows. Covers pixel art, HD and HD-2D. Use when a game needs a character, sprite sheet, animation cycle, attack, icon, prop or tileset, when AI pixel art is blurry or off its grid, feet slide, frames jump in size, a run uses the same leg twice, a cut-out has a coloured fringe or holes, tiles show seams, or a flat sprite looks pasted on a 3D scene.
---

# Game sprites

An image model paints. Code measures, cuts, aligns and packs. A person, or you, looks at every picture before the next step is built on it.

Art is presentation. The server owns hits: it reads `combat.json`, which is built from the same file as the pictures.

## Pick the way

| You need | Way | Read |
|---|---|---|
| Pixel art: attack, jump, cast, hurt | Key drawings from an approved master | `references/painted-keys.md` |
| Pixel art: walk or run | A video loop of the HD master as pose guide, each pose repainted from the pixel master | `references/video-clips.md`, `references/painted-keys.md` |
| Pixel art: walk, cheaper, with more work by hand | One sheet over a drawn guide, one pose again | `references/painted-keys.md` |
| Pixel art: idle | Code moves the body by one pixel. No picture | `references/painted-keys.md` |
| HD: idle, walk, run | Video loop, first frame equal to the last | `references/video-clips.md` |
| HD: anything with a weapon | Key drawings | `references/painted-keys.md` |
| HD-2D or 2.5D | The same frames plus a normal map, on a lit quad | `references/hd2d.md` |
| Icons, props | One sheet | `references/master-and-prompts.md` |
| Ground, walls, water | Two seamless swatches; code cuts the 16 tiles | `references/tiles.md` |
| Background layers | Layers with scroll factors | `references/parallax.md` |
| Effects | Not here: `game-vfx` | |

Never ask for a whole walk cycle in one picture from a sentence. The usual result is the same leg in front in every step. Several poses in one picture over a drawn guide can work for a walk, but the pose where the far leg comes to the front must be painted again alone. `scripts/poseguide.ts` draws the guide; `paint.ts` does not send it, and every pose still needs a look.

## Steps for a character

1. **Master.** Paint three takes, pick one, accept it. Fix a near miss with one change (`edit`), never with a new roll. Every later picture is painted from the master.
2. **Plan the move.** One entry per drawing: feet, weight, hands. Say NEAR and FAR limb, never left and right.
3. **Paint.** `scripts/paint.ts keys`, one picture per drawing. `--budget-usd` caps the spending of a folder; `--dry-run` prints the request and costs nothing.
4. **Cut out.** Nano Banana 3 returns real transparency. Other painters and video use a flat key colour: `scripts/matte.ts`.
5. **Pixel art only:** `scripts/pixelgrid.ts` finds the painted grid and makes true 1x pixels. It refuses a picture that is not pixel art. A sheet that is already at 1x skips this step: there is no grid to find.
6. **Frames.** `scripts/frames.ts` gives every frame one scale, one canvas and one foot point, and writes `<name>.anim.json`.
7. **Time and hits.** Edit ticks, events, boxes and sockets in that file. Whole ticks of 1/60 s.
8. **Check.** `scripts/motion.ts` measures loop seam, foot slide and jumps in size. `scripts/review.ts` serves a local gallery and prints its address. Look at hands, face and weapon yourself: no script can.
9. **Pack.** `scripts/pack.ts` writes the atlas, the engine files and `combat.json`.

## Rules

- **One file is the truth.** Engine files are generated from `anim.json`. Do not fix a time or a box in the engine.
- **One canvas and one pivot per character**, on the foot contact point. No per-frame trimming: it makes the body jump.
- **No in-between across the blow.** The frame before contact goes straight to contact. Smoothing it kills the hit.
- **Art faces right.** Left is a mirror, unless something has a side: a scar, text, a weapon hand that matters.
- **Pixel art stays at whole-number scale**, with nearest filtering and no rotation.
- **Never key out glow, smoke or glass.** Use an effect on its own layer (`game-vfx`).
- **Paint colour, not light,** for HD-2D. A shadow painted into the sprite fights the scene's light. A style that asks for a painted key light is the exception; a mirrored view then shows the light from the wrong side (`references/hd2d.md`).
- **Say what the tools cannot see.** They measure size, seams and feet. They do not see a third hand or a changed face.

## Spending

`scripts/paint.ts` and `scripts/clip.ts` call a paid API with the user's own key. Ask for a budget before the first live call, pass it as `--budget-usd`, and report the total from `paint-log.json`. `references/routes.md` has prices, limits and the free fallbacks.

## Pitfalls

- Re-rolling the master to fix one detail. The character changes with it.
- Building on a picture nobody looked at.
- Trusting a size or a grid written in the prompt. Measure it.
- A dark or dull key colour: it eats the outline.
- Scaling each frame to fit the canvas. A crouch then grows to the size of a jump.
- Timing in milliseconds per frame, rounded one by one. The loop drifts from the server.
- A file from someone else used as is. Names in it become paths; the scripts refuse unsafe ones.
- `THREE.Sprite` or Godot's `Sprite3D` for a lit character: the first casts no shadow, the second takes no normal map.

## Files

- `boilerplate/anim-types.ts`: read first. The frame contract: types, validation, mirroring, time.
- `references/master-and-prompts.md`: read before the first picture: master, reference roles, facing, framing, sheets.
- `references/painted-keys.md`: read to plan a move: which drawings, ticks, repair, in-betweens, idle by code.
- `references/video-clips.md`: read when a loop comes from video, or a clip guides the poses.
- `references/routes.md`: read for providers, commands, cost and limits.
- `references/cleaning.md`: read when a cut-out has a fringe or holes, or pixels are off the grid.
- `references/checks.md`: read to judge motion: seams, sliding feet, holds.
- `references/engines.md`: read when you import into Phaser, PixiJS, Godot or Unity.
- `references/tiles.md`, `references/parallax.md`, `references/hd2d.md`: read for tilesets, background layers and lit sprites.
- `references/sources.md`: read when you need the page behind a claim.
- `boilerplate/phaser-anims.ts`, `boilerplate/pixi-anims.ts`: copy to play a packed atlas with the right times, loops, mirror and pivot.
- `boilerplate/godot_sprite_import.gd`, `boilerplate/godot_tileset.gd`: run headless to build SpriteFrames and a TileSet.
- `boilerplate/UnitySpriteImporter.cs`, `boilerplate/Billboard.cs`: copy into a Unity project. Checked against the docs only.
- `boilerplate/lit-billboard.ts`, `boilerplate/lit_sprite.gdshader`, `boilerplate/lit_sprite.gd`: copy for lit sprites with shadows in three.js and Godot.

Commands are written from the project folder: `scripts/` stands for this skill's own `scripts/`. Scripts run with Bun and have no dependencies: `paint.ts`, `clip.ts`, `matte.ts`, `pixelgrid.ts`, `frames.ts`, `motion.ts`, `pack.ts`, `review.ts`, `autotile.ts`, `normals.ts`, `poseguide.ts`, in `scripts/`. Each one lists its commands at the top. `clip.ts` needs ffmpeg. `NOTICE.md` holds the licence of the code they are ported from.

## Related skills

- `game-vfx`: slashes, sparks, explosions and magic, attached to the sockets of these frames.
- `game-feel`: hit-stop, squash, anticipation and cancel windows.
- `game-rendering`: the lights, shadows, fog and post effects around an HD-2D sprite.
- `game-client`, `game-godot`, `game-unity`: the project the atlas goes into.
- `game-anti-cheat` and `game-backend-architecture`: how the server checks a hit.
- `game-blender`: 3D models, or sprites rendered from them.
- `procedural-gen` and `level-design`: which tile goes where.
- `ui-ux-game`: icons and HUD around the art.
