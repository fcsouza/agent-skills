# Key drawings

A move is a few drawings held for chosen times. The painter draws the key drawings, one picture each, from the approved master. Time is in ticks of 1/60 s, as in the frame contract.

**What was tested** with Nano Banana 3 (one character, one day): 11 pixel drawings and 5 HD ones, one picture each. The character stayed the same, transparency was native, the ground line moved by a few pixels at most, and a picture cost $0.05 to $0.08. A pixel run painted from sentences failed: both steps had the same leg in front, although the sentences said NEAR and FAR. The same run repainted over 8 clip frames alternated correctly, all 8 at the first try ($0.48). **Not tested:** other characters, four legs, front and back views, walk one picture a drawing (for a sheet, see "Walk over a drawn guide"), attacks over pose guides, strips, in-betweens, repairs by `edit`.

## Pick

| Need | Section |
|---|---|
| Which drawings a move needs | The moves |
| A pixel-art walk or run | Walk and run from a clip |
| A walk without a clip, for the price of two pictures | Walk over a drawn guide |
| A blow that lands | Contact and weight |
| A jump between two drawings looks large | In-betweens |
| One drawing is wrong | Repair one drawing |
| A figure that only stands | Idle by code |

## Paint them

```bash
bun scripts/paint.ts keys --plan smith.json --out art/smith --move attack --budget-usd 2
bun scripts/paint.ts keys --plan smith.json --out art/smith --move walk --strip 3 --budget-usd 2
```

- **One picture per drawing** (default). Best on large figures, weapons and blows.
- **Strip** (`--strip 2` to `4`). Best on the halves of a walk, where size must match. Skip when the figure is large or the weapon long: each drawing gets fewer pixels. Cut a strip with `frames.ts`, then `import` each cut as `<move>-<id>`.
- **Sheet of the whole move.** Not from words: upstream got a run with the same leg in front in all eight frames. A walk over a drawn guide is the exception (below).
- **Check** after every picture: heads, arms, legs, what each hand holds, weapon length from hand to tip, leg length against the master.

## Walk and run from a clip

**The recommended way for pixel-art walk and run cycles.** A video model knows which leg is in front; the painter only has to redraw it.

- **What.** Frames of one cycle of a clip are pose guides (reference image 2). The pixel master is reference image 1 and gives everything else.
- **How.**

```bash
# 1. A run clip from the HD still of the same character.
bun scripts/clip.ts --still art/hd/master-2.png --plan smith-hd.json --name run --loop --fps 24 \
  --action "runs in place as on a treadmill, clear alternating strides with a brief flight" --out art/hd --budget-usd 2
# 2. Find one cycle in the middle of the clip.
bun scripts/motion.ts take art/hd/frames/run --min 8 --max 48
# 3. Its "keep" lists one cycle. Take 8 frames evenly from it (24 frames: every third) as drawings.
bun scripts/paint.ts poses --plan smith.json --move run --frames art/hd/frames/run --pick 36,39,42,45,48,51,54,57
# 4. Paint them from the pixel master.
bun scripts/paint.ts keys --plan smith.json --out art/smith --move run --budget-usd 2
```

`poses` copies the frames to `poses/run/` beside the plan and writes `{ "id", "pose" }` drawings into it. It rewrites the plan file with tab indents. A drawing with a `pose` needs no sentences; add `hands` or `also` only for what the frame does not show. Drawings with a pose are painted one a picture.
- **Skip when** there is no model budget, or the move is a blow with a weapon: a clip can bend it.
- **Check.** Play the cycle. The front leg must change halfway; the far leg and arm are one shade darker; the weapon keeps its length.

## Walk over a drawn guide

One sheet of 8 poses, painted over mannequins that `scripts/poseguide.ts` draws, and pose 5 painted again alone. About $0.15 a walk, against about $0.80 by the clip route.

- **What was tested** on 2026-12-29 with Nano Banana 3, on a knight, a goblin and a frog. 16 sheets: every figure came whole and separate, and the far leg was solid. Pose 5, where the far leg must be in front, came wrong in most sheets. With the guide this script draws, the goblin and the frog repeated pose 1 there in all 6 of their sheets; on the knight, whose short legs look alike, it could not be told. Painted alone, pose 5 came right 6 times of 6 (goblin and frog, 3 each). Now and then another pose repeated its neighbour. **Not tested:** run, four legs, front and back views, other sizes of sheet.
- **How.**

```bash
# Measure the master at the size it has in one cell. The guide is 4 x 2 cells of 720: 2880x1440.
bun scripts/poseguide.ts art/smith/guide.png --head 188 --body 128 --legs 105 --width 135
```

Send the pixel master as image 1, the guide as image 2, and ask for a transparent sheet of 4 columns and 2 rows at 2880x1440 (4096x2048 was refused as too large). `paint.ts` does not send this request; use the `nano-banana-3` skill. Say all of this:
  - image 2 is a pose guide only, same grid and same order: copy where each leg and foot is, and nothing else;
  - the LIGHT leg is the NEAR leg, the DARK leg is the FAR leg; the near leg starts in front in the top row, the far leg in the bottom row;
  - the far leg is solid, one shade darker, with the same outline;
  - what each hand holds, that it keeps its place and angle, and where a free arm is in frames 1, 3, 5 and 7;
  - every frame is whole and apart from the others.
- **Paint pose 5 again, always.** Image 1 is frame 4 of the sheet, image 2 is pose 5 of the guide. Both stand unscaled in a 1024x1024 picture, so the figure comes back in its own size. Ask for 1024x1024, and to change only the legs: the dark leg in front, the light leg behind. The knight was painted again over an earlier guide: the pose came right 3 times of 3, with both legs in one tone.

```bash
bun scripts/poseguide.ts art/smith/pose5.png --pose 5 --head 188 --body 128 --legs 105 --width 135
# Frame 4 is the last cell of the top row.
ffmpeg -i sheet.png -vf "format=rgba,crop=720:720:2160:0,pad=1024:1024:152:152:color=black@0" art/smith/frame4.png
```

  Then give `frames.ts` the eight cut frames, with the new picture in place of the fifth.
- **Never draw the far leg pale.** An earlier guide did, and the leg came back see-through.
- **Cut by figure, never by cell.** Cut on fixed columns, a sword lost its tip and the tip showed up in the next frame. `frames.ts --clip walk=sheet.png@4x2` gives a connected shape whole to its owner.
- **Swing a weapon arm by code.** An arm that holds still looks frozen in a walk. Asked to swing it, the model moved the goblin's club to the other hand in 2 sheets of 2. So ask for it still, then move arm and weapon as one piece, 1 to 3 pixels each way, against the leg on its side. Move a shield the same way. Done once on the goblin's club and on the knight's sword and shield, with the regions marked by hand.
- **One head for the whole walk.** Copy the head from one frame over the others: it stops the flicker.
- **Put the bob in by whole pixels.** Contact 0, down one pixel lower, passing 0, up one pixel higher, feet on one line. Remove or repeat a row of the thigh or the skirt to make up the height.
- **Two legs in one tone** (a knight in plate): darken the far one by hand.
- **Check.** Play it, do not judge from the sheet. Then look at each frame: same leg in front in 1 and 5, a hand that takes over the weapon, an edge that cuts something, a loose pixel from another frame.

## The moves

Ticks are starting values. Watch the move at game size and change them.

| Move | Drawings, in order | Ticks each | Loop |
|---|---|---|---|
| idle | none painted, see below | | yes |
| walk | NEAR contact, passing, FAR contact, passing (6 to 8 for HD: add down and up) | 6 to 8 | yes |
| run | NEAR contact, push-off, flight, FAR contact, push-off, flight | 3 to 5 | yes |
| jump | crouch, take-off, rise, apex, fall, landing | 4, 3, 6, 6, 6, 5 | no |
| light attack | wind-up, blow, held end, way back | 5, 2, 8, 5 | no |
| heavy attack | ready, wind-up, wind-up peak, blow, held end, recover, way back | 8, 10, 14, 2, 12, 6, 6 | no |
| cast | gather, raise, release, hold, lower | 8, 10, 3, 12, 6 | no |
| hurt | recoil peak, half back | 6, 8 | no |
| death | hit, knees give, fall, on the ground, settled | 6, 8, 6, 8, 30 | no, hold the last |

- **Walk and run painted from sentences often fail:** the same leg leads in both halves. Use the clip route, or for a walk a drawn guide, above. Without them, the second half is the first with NEAR and FAR swapped, sentence by sentence; check it, and paint it again if the legs did not swap.
- **A walk always has a foot down.** A run has a flight drawing.
- **Jump.** Decide who moves the body. If game physics does, keep every drawing on the ground line. If the drawing carries the height, write in the sentence how high the feet are.
- **Enemy attacks** need at least 28 ticks from the readable warning to the hit (upstream measured dodges 13 to 21 ticks after a cue). The warning is a change of outline: raised weapon, crouch.
- **Events** go on the frame that starts them: `hit`, `step`, `release`. Hit boxes go to the server.

## Contact and weight

- **What.** The drawing before the blow goes back and is held. The blow is short and is the longest line of the move. The end is held.
- **How.** In each drawing say which feet stand, where the hips are and where the weight goes. Mark the blow with `"blow": true`. Give one hand nothing to do only if you say where it stays, or it looks like a second attack.
- **Skip when** the move has no contact (idle, walk).
- **Check.** Fill each drawing with one colour in your head: can you tell wind-up from blow by the outline alone? A standing foot stays on its pixel. `motion.ts report` names feet that slide.

## In-betweens

- **What.** One drawing halfway between two keys.

```bash
bun scripts/paint.ts between --plan smith.json --out art/smith --move attack --after 03 --before 04 \
  --say "The hammer is level above the head, both elbows bent, the NEAR foot just lifted." --budget-usd 2
```

- **Best on** slow parts: wind-up, way back, a walk.
- **Skip** across the blow. The gap is the speed; the script refuses a drawing marked `blow`.
- **How.** `--say` must name what differs from both neighbours, and what both hands hold. A painter often returns one of the two keys, and a hand nobody mentions lets go.
- **Check.** Flip between the three drawings in order. If the new one adds tremble, drop it. Fewer good drawings beat many that shake.

## Repair one drawing

```bash
bun scripts/paint.ts edit --plan smith.json --out art/smith --id attack-03 --change "the FAR hand is closed round the handle, below the NEAR hand" --budget-usd 2
```

- Edit the one wrong drawing. Do not paint the move again.
- One change per call. Compare the result with its neighbours.
- A few wrong pixels are cheaper to fix by hand or code than by a call.
- A wrong pose or wrong proportions: change the sentence in the plan and run `keys --only 03 --redo`.
- Painters give small figures longer legs. State the head count in `proportions`.

## Idle by code

- **What.** Breathing made from the master, with no model call. The feet do not move.
- **How, pixel art.** Move every row above the waist down one pixel for part of the cycle. The last row above the waist is covered, so no gap opens.

```ts
/** RGBA pixels. Rows above `waist` move down one. */
export function breathe(data: Uint8Array, width: number, waist: number): Uint8Array {
	const out = data.slice();
	out.fill(0, 0, width * 4);
	out.set(data.subarray(0, (waist - 1) * width * 4), width * 4);
	return out;
}
```

Play the master for 40 ticks and the breathed frame for 40 (starting values).
- **How, HD.** Scale the sprite in the engine around the pivot: `scaleY` from 1 to 1.015 over 80 ticks (starting value).
- **Skip when** hair, cloth or a floating body must move. Paint two or three drawings, or use a clip (`video-clips.md`).
- **Check.** Play at game size. The ground contact must not move.

Adapted from agent-sprite-forge (MIT), see `../NOTICE.md`.
