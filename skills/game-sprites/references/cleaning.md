# Cleaning a painted picture

Read when a painter or a video gave you a picture and it has to become game frames. The order is: ground off, pixel grid (pixel art only), then frames.

| Symptom or need | Section |
|---|---|
| Choosing what to paint the figure on | Key colour or real transparency |
| Coloured rim, holes in the figure | Unmix, do not threshold |
| Glow, smoke, fire or glass turns into a muddy blob | What a key cannot do |
| "Pixel art" with soft or uneven squares | Pixel grid |
| Colours differ or flicker between frames | Palette |
| You want pixel art from an HD painting | HD to pixel art |
| The character jumps or slides between frames | Anchors and scale |
| A picture that looks wrong after cleaning | Failure pictures |

```bash
bun scripts/matte.ts painted.png cut.png
bun scripts/pixelgrid.ts cut.png sprite.png --colors 32
bun scripts/frames.ts art/hero --name hero --style pixel \
  --clip idle=idle.png --clip run=run-sheet.png@4x2 --hip run --mirror run_w=run
```

## Key colour or real transparency
What: how the ground gets out of the picture.
How: ask for real transparency when the painter has it (`paint.ts` does with Nano Banana 3), and skip `matte.ts`. Otherwise ask for a flat ground in magenta, green or blue, whichever the figure does not use, with a free margin around it. `matte.ts` measures the key from the border, so a painted key that drifted is fine.
Best on: native transparency for painted stills. A key for video frames, which have no alpha.
Skip when: never send a transparent picture to `matte.ts`. It refuses it.
Check: `matte.ts` refuses a dark, white or grey key (it would eat outlines and shadows) and a border that is not one flat colour. Then look at the cut picture over a mid grey.

## Unmix, do not threshold
What: an edge pixel is part figure, part key. A threshold keeps it whole (coloured rim) or drops it (ragged edge). Unmixing finds the figure's colour nearby and solves for the alpha.
How: `matte.ts` does this. On our test pictures its alpha error was about 40% lower than a distance key. It also removes key enclosed by the figure, such as between a blade and a hand, also after video compression.
Skip when: the figure is painted in the key colour. That part goes with the key. Paint again on another key. A patch of muddy key under 300 px that touches an enclosed hole goes too.
Check: zoom on hands, hair, gaps between limbs and the weapon. Compression can leave a thin tinted rim on video frames: look at it at game size before you care.

## What a key cannot do
What: glow, smoke, fire and glass let the ground show through. No key recovers them: a test glow on magenta came out with a mean alpha error of 43 of 255.
How: paint the effect on black and blend it additively in the engine, or ask the painter for real transparency. Keep glow out of the character's picture.
Check: put the result over white and over a dark ground.

## Pixel grid
What: painted "pixel art" has squares of uneven or fractional size, with blur and noise. `pixelgrid.ts` finds the grid and makes one pixel per square.
How: paint large squares (8 px or more works well; 3 to 4 px works only on clean pictures). Run it on a figure on transparency or on a flat bright key. With transparency, only alpha decides what is empty.
Skip when: the art is HD, or already at 1x (one picture pixel per art pixel, as from a pixel editor or an earlier run). Pass a 1x sheet straight to `frames.ts`. `pixelgrid.ts` refuses a picture that does not look like pixel art once enlarged back, and a result under 8x8. `--force` skips the refusal; then look hard at the result. One soft, blurry real picture was refused in our tests.
Check: the JSON gives `width`, `height`, `cell`, `error` and `gain`. The size must be what you meant. With heavy blur a sprite can lose one to three rows and still pass. Cells should be near square.

## Palette
What: a short list of colours shared by all frames.
How: `--colors 32` (the default) merges the closest colours, counting hue more than lightness, so two materials stay apart longer than two shades of one. For a whole character, take the palette printed for the approved master and pass it to every other picture: `--palette '#1a1420,#e8b080,...'` or a file with those codes. `frames.ts --palette` also holds a colour from frame to frame while it is close enough, so noise stops flickering.
Skip when: HD art. Do not cut its colours.
Check: play the clip and watch flat areas. If two materials merged, raise `--colors`.

## HD to pixel art
What: making pixel art from a smooth painting.
How: the reliable way is to paint it again as pixel art from the HD master. `frames.ts --style pixel` with `--height` shrinks by majority vote, which never invents a colour, but it has no outline or detail choices: thin lines break and faces turn to mush.
Best on: a rough placeholder, or a source that is already flat colour with thick outlines.
Check: view at 1x. If the eyes and weapon do not read, repaint.

## Anchors and scale
What: every frame has the same canvas, and the same pivot where the feet touch the ground.
How: `frames.ts` clears alpha under 16, drops specks, cuts sheets by connected shape (a sword that crosses a cell line stays with its owner), measures one scale on the first frame of the first clip, and shifts by whole pixels.
- The default anchor is the middle of the feet (`stance`). Use `--hip <clip>` for walk, run and lunges, where the feet spread unevenly and `stance` makes the body jitter.
- Use `--air <clip>` for a jump: one shift for the clip, so the height off the ground stays.
- Give a sheet's frame count when the last cells are empty: `@4x2:7`.
- Ticks start at 12 for idle, 8 for walk, 5 for run and 6 for the rest (starting values). Set them with `--ticks attack=6,3,4,10`.
- A rebuild into the same folder keeps the events, boxes, sockets and ticks of a clip whose frame count did not change.
Check: `bun scripts/review.ts art/hero` shows the clips on the ground line. Turn on mirroring: the feet must not slide when the character turns.

## Failure pictures

| You see | Cause | Do |
|---|---|---|
| Refused: the border is not one flat colour | gradient, shadow or scenery behind the figure, or the figure fills the border | paint again on a flat key with a margin |
| Holes in grey or dark parts | a transparent picture treated as keyed, or a dark key | use the alpha; paint on a bright key |
| A part of the costume is gone | it was painted in the key colour | another key |
| Two figures in one frame, or an empty frame | figures touch on the sheet | paint with more space, or one picture per frame |
| Sprite twice or half the size you meant | the painter drew squares of another size | read `cell`; ask for larger squares, or paint again |
| Character shrinks in one clip | the pictures were painted at another zoom | paint from the master at the same framing; `frames.ts` uses one scale for all |
| Weapon pulls the body off the pivot | the weapon reaches the ground | `--hip` fixes x; for y, edit the picture |
