# Parallax backgrounds

Layers that scroll at different speeds behind a side view. The layout of platforms belongs to `level-design`; fog and colour grading belong to `game-rendering`.

## Pick

| Symptom or need | Section |
|---|---|
| How fast should each layer move | Scroll factors |
| An edge or a gap shows at the end of a level or on a wide screen | Coverage |
| Depth reads flat, or the background fights the player | Air perspective |
| Players try to jump on the background | Platforms that read |

## Scroll factors

The factor is how far a layer moves on screen per pixel the camera moves: 0 is fixed to the screen, 1 moves with the world, more than 1 is in front of the player.

| Layer | Factor (starting value) | Alpha |
|---|---|---|
| Sky | 0 | opaque |
| Far (mountains, skyline) | 0.1 to 0.3 | transparent above the shapes |
| Middle | 0.4 to 0.7 | transparent |
| Play layer | 1 | transparent |
| Foreground | 1.2 to 1.5 | transparent, sparse, never over the player for long |

- Phaser: `setScrollFactor(f, 0)`. For an endless layer use a `TileSprite` the size of the view and set `tilePositionX = camera.scrollX * f`, with the sprite at scroll factor 0.
- Godot 4: one `Parallax2D` per layer, with `scroll_scale` as the factor and `repeat_size` as the width of the picture.
- Pixel art: round each layer's offset to whole screen pixels of the art, or slow layers shimmer.

## Coverage

Check this with numbers before you paint. With view width `W` in world pixels, smallest zoom `z`, camera travel `C` from its left limit to its right one, and factor `f`:

```text
layer that does not repeat:  width >= W / z + |f| * C
layer that repeats:          copies >= ceil(W / z / period) + 1
```

The same rule holds for height with vertical travel. Use the widest screen you support (a 19.5:9 phone is wider than 16:9) and the tallest (4:3).

A repeating picture must wrap: measure it with `bun scripts/autotile.ts seam layer.png` and read the `x` result. That measure compares colour only, so also look at three copies side by side. Draw all copies from one rounded origin plus whole periods, or a fractional camera opens one pixel cracks.

## Air perspective

- What: far things lose contrast and take the colour of the sky. Near things are darker and sharper.
- How: ask the image model for each layer with that instruction and the same sky colour, or tint in code: mix each far layer toward the sky colour by 0.5, 0.3 and 0.15 from far to near (starting values).
- Keep the strongest contrast and the most saturated colours for the play layer and the characters.
- Do not paint a sun, a cast shadow or a bright focal object on a layer that repeats. It repeats too.
- Check: convert a screenshot to grey. The player must still stand out.

## Platforms that read

- No flat top edge at jumping height in a background layer. A ledge that looks solid is taken as solid.
- Give the play layer what the others lack: an outline or a lit top edge, full contrast, motion at factor 1.
- Check: show one screenshot to someone who has not played and ask them to mark where they can stand.
