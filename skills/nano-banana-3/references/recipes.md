# Recipes

Five flows that were run end to end on 2026-12-09, with the prompts used and what came back. Each one is a single run or a few; treat the numbers as a guide. Commands assume you are in the skill folder with `GEMINI_API_KEY` set. Sources are in `sources.md`.

## Dress a model in garments

Send the person first and each garment as its own image, then say in words what goes where.

```bash
bun scripts/nb3.ts --image model.png --image sweatshirt.png --image trousers.png \
  --image jacket.png --image boots.png --image bag.png \
  --aspect 3:4 --size 2K --format png --thinking medium --out look \
  --prompt 'Image 1 is the model. Images 2 to 6 are garments and accessories: a navy sweatshirt, houndstooth trousers, a camel trench jacket, burgundy boots and an olive tote bag. Dress the woman from image 1 in all five: the sweatshirt under the open trench jacket, the trousers, the boots, and the tote bag on her left shoulder. Keep her face, hair, body shape and pose from image 1. Keep every garment true to its image: the fox logo and the word "FOXTROT" on the sweatshirt, the houndstooth pattern, the jacket buttons and belt, the word "MERCADO" on the bag. Same light grey studio background and soft light. Full body in frame. Use only the garments from images 2 to 6, not their white backgrounds.'
```

What the prompt does: it gives every image a role, says how the garments are worn, lists the details that must survive, and says what not to copy.

Tested with a generated model and five generated garment photos:

- The face, hair and pose held. The pattern, the buttons and the boots came through.
- The `medium` image cannot show whether the two words held: the open jacket covered part of the word on the chest, and the bag hung edge-on. The `high` image showed the bag's word in full, and a pose turn after the `medium` run showed both words intact.
- `medium` took 39 seconds and cost $0.08; `high` took 56 seconds and $0.10.
- Six input images counted 6,900 input tokens.
- The trousers came back cropped above the ankle; the source was full length. The model reads the cut of a flat-lay, so state length and fit: "full-length, wide leg, breaking over the boots".

New poses, by turn:

```bash
bun scripts/nb3.ts --previous <id> --aspect 3:4 --size 2K --format png --out pose \
  --prompt 'Same woman and the same outfit, now walking toward the camera mid-stride, seen in three-quarter view from her right. Keep her face, hair and every garment identical, including the fox logo, the word "FOXTROT", the houndstooth pattern and the word "MERCADO". Same studio background and light.'
```

Tested: a three-quarter walking pose and a view from behind both kept the person and the outfit. Each turn counted about 10,200 input tokens, because the history is billed again.

## Swap one garment

Use a hard mask, and send the new garment as a third image.

```bash
# 1. A mask of what goes out.
bun scripts/nb3.ts --image look.png --format png --size 1K --thinking minimal --out trousers-map \
  --prompt '[TASK: REFERRING_SEGMENTATION] Generate an image of the segmentation mask where only the exact object(s) or region described as "the houndstooth trousers" are filled with solid white and the rest of the image is filled with solid black.'

# 2. Grow it to the shape of what comes in. A skirt is wider than trousers.
bun scripts/pixels.ts mask trousers-map-0.png mask.png --grow 110 --size 1752x2336

# 3. Edit, with the new garment as image 3.
bun scripts/nb3.ts --base look.png --mask mask.png --image skirt.png \
  --format png --size 2K --thinking medium --out swap \
  --prompt 'Image 1 is the photo to edit and image 2 is its mask. Image 3 is a red pleated midi skirt. Inside the masked area, replace the trousers with the red pleated skirt from image 3, worn at the waist and falling below the knee, with bare legs between the hem and the burgundy boots. Rebuild the studio background where the trousers were. Keep the trench jacket, sweatshirt, tote bag, boots, pose, face and background locked.'

# 4. Put the untouched pixels back.
bun scripts/pixels.ts restore look.png swap-0.png mask.png final.png
```

Tested both ways:

- With the mask grown 20 pixels, in the shape of the trousers, the model drew a flared skirt wider than the mask. `restore` then cut the skirt to the trouser shape. The result was unusable.
- With the mask grown 110 pixels, to where the skirt would reach, the edit stayed inside: 0.09% of outside pixels moved by more than 8 out of 255, and `restore` lost nothing.

The rule: size the mask for what comes in, not for what goes out.

## Edit a camera photo

A phone photo is too big to be a mask base and often stored rotated.

```bash
# 1. An upright copy within the 2K tier.
bun scripts/pixels.ts fit photo.jpg base.jpg

# 2. A mask at that copy's size (fit prints it).
bun scripts/nb3.ts --image base.jpg --format png --size 1K --thinking minimal --out map \
  --prompt '[TASK: REFERRING_SEGMENTATION] Generate an image of the segmentation mask where only the exact object(s) or region described as "the pair of white sneakers" are filled with solid white and the rest of the image is filled with solid black.'
bun scripts/pixels.ts mask map-0.png mask.png --grow 24 --size 1732x2309

# 3. Edit the copy.
bun scripts/nb3.ts --base base.jpg --mask mask.png --format png --size 2K --out edit \
  --prompt 'Replace the white sneakers inside the masked area with black leather loafers, matching the late afternoon sun and the shadows on the concrete. Keep everything outside the mask identical.'

# 4. Rebuild at the photo's full size: the photo outside the mask, the edit inside.
bun scripts/pixels.ts mask map-0.png mask-full.png --grow 40 --size 3024x4032
bun scripts/pixels.ts restore photo.jpg edit-0.png mask-full.png final.png
```

Tested on a 3024x4032 JPEG stored sideways with EXIF orientation 6:

- The API applies the EXIF rotation: the map came back upright.
- The full-size photo as a base returned `Request contains an invalid argument.` A mask of the wrong pixel size returned the same message. Neither says why.
- A rotated JPEG within the 2K tier, with an upright mask, worked.
- At 2K, 2.1% of the pixels outside the mask moved by more than 8 out of 255, more than at 1K. Step 4 gave a 3024x4032 result whose pixels outside the mask were identical to the photo. Inside the mask the edit is resampled from 2K; `restore` prints a warning that says so.

Grow the full-size mask in proportion: 24 pixels at 2K is about 40 at 3024 wide.

## A sprite sheet

```bash
bun scripts/nb3.ts --background transparent --size 2048x1024 --thinking medium --out sheet \
  --prompt 'Sprite sheet for a 2D game: 8 frames of the run cycle of a small orange fox character in flat cartoon style with bold outlines, side view facing right, arranged in a grid of 4 columns and 2 rows with even spacing. Every frame is fully separated from the others by empty space. Same character, size and proportions in every frame. Isolated on a transparent background. No text, no grid lines, no ground, no cast shadows.'

bun scripts/pixels.ts sprites sheet-0.png frames/run
```

- `2048x1024` is a pixel size: the ratio 2:1 is not one of the presets.
- `sprites` finds each sprite by its alpha, so the grid does not have to be exact. It writes `frames/run-0.png` onward, all one size, each sprite centred and standing on the same baseline. Parts about `--gap` pixels apart or closer count as one sprite; `--pad` sets the margin. It creates the output folder, reads the sheet row by row, and reports specks it dropped as `dropped_specks`.
- Check `sprites` and `rows` in the output against the grid you asked for. The row order is a rule of thumb: a frame that reaches far into the next row can change it. When the counts differ, cut by the grid instead: `bun scripts/pixels.ts slice sheet-0.png frames/run --grid 4x2`.
- Run `bun scripts/pixels.ts clean` on a frame before you scale it.

Tested: the sheet took 43 seconds and cost $0.08. `sprites` found 8 frames of 453x309. The fox kept its colours and proportions across the frames. The poses are a plausible run, not a checked animation cycle: play the frames before you ship them.

The model does not always draw the number of things you ask for. Count the frames `sprites` reports.

## Cutout, normals and depth in one image

One call can return several aligned maps as panels, at less than the cost of three calls.

```bash
bun scripts/nb3.ts --image scene.png --size 3456x864 --format png --thinking high --out sheet \
  --prompt 'Generate one wide image made of three equal panels side by side, each panel exactly one third of the width and each showing this same photo at the same framing, pixel-aligned with it. Left panel: the three objects only (the plant, the mug and the book) on solid black, everything else removed. Middle panel: a camera-space 3D surface normal map of the whole scene (+x right, +y up, +z toward viewer; R = (1 - nx)/2 * 255, G = (1 + ny)/2 * 255, B = (1 + nz)/2 * 255): camera-facing is light blue (128, 128, 255), left-facing is pinkish red (255, 128, 128), right-facing is teal (0, 128, 128), upward-facing is light green (128, 255, 128), downward-facing is purple (128, 0, 128), with no lighting, shadows or textures. Right panel: a metric depth map of the whole scene using strictly this continuous rainbow gradient in meters: black at 0m, red at 0.80m, yellow at 1.83m, green at 3.23m, cyan at 5.28m, blue at 8.71m, magenta at 16.5m, white at infinity, with no original colors, textures or shadows. No borders, no gaps and no labels between the panels.'

bun scripts/pixels.ts slice sheet-0.png panel --grid 3x1
bun scripts/maps.ts normals panel-1.png
bun scripts/maps.ts depth panel-2.png
```

- The pixel size is three times the source's width at the source's height, so each panel is the source's size.
- The first panel is on black, not transparent: one image has one background setting.

Tested on a 1152x864 photo: one call, 56 seconds, 8,900 thinking tokens, $0.13. The three panels lined up with the photo. The normal panel decoded with 99.5% of pixels at unit length. The depth panel put the mug at 0.98 m, where a depth map made on its own had put it at 1.03 m.
