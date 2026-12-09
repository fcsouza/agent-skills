# Masks, layers, cutouts, SVG and upscale

The rules for the modes that return more than a flat picture, with the checks this skill ran on each. "Tested" means run on 2026-12-09 on one 1152x864 desk photo (a mug, a plant and a book) unless stated. Sources are in `sources.md`. Commands assume you are in the skill folder.

## Hard-mask edit

```ts
const interaction = await ai.interactions.create({
  model: 'gemini-nano-banana-3',
  input: [
    {
      type: 'image',
      mime_type: 'image/png',
      data: baseB64,
      annotations: [{ type: 'image_metadata', reference_type: 'base_image' }],
    },
    {
      type: 'image',
      mime_type: 'image/png',
      data: maskB64,
      annotations: [{ type: 'image_metadata', reference_type: 'mask' }],
    },
    {
      type: 'text',
      text: 'Replace the blue mug inside the masked area with a clear glass of orange juice, matching the soft morning window light. Keep everything outside the mask identical.',
    },
  ],
  generation_config: { thinking_level: 'medium' },
  response_format: { type: 'image', mime_type: 'image/png', image_size: '1K' },
});
```

Requirements:

- The mask is a PNG. A JPEG mask returns `Mask image must be encoded as lossless PNG (image/png).`
- The mask has the base image's pixel width and height after EXIF rotation. Rotate a camera JPEG upright before you draw its mask.
- White (above 127) is edited; black is kept. At least one white pixel.
- The base image is opaque, at least 512x512, at most the 2K budget, and no more extreme than 8:1. Edit at 2K or under, then upscale.
- One `mask` and one `base_image` per turn. Other images in the turn may go untagged.
- A base over the 2K tier, or a mask whose size differs from the base, returns a bare `Request contains an invalid argument.` (tested). `bun scripts/pixels.ts fit photo.jpg base.jpg` writes an upright copy that fits; `recipes.md` shows the whole flow for a camera photo.

A pipeline that was tested end to end:

```bash
# 1. Ask for a white-on-black mask of the object (prompt in perception.md).
bun scripts/nb3.ts --image desk.png --format png --size 1K --out work/mug-map \
  --prompt '[TASK: REFERRING_SEGMENTATION] Generate an image of the segmentation mask where only the exact object(s) or region described as "the blue mug" are filled with solid white and the rest of the image is filled with solid black.'

# 2. Turn it into a hard mask at the base image's size, grown to cover the shadow and the edge.
bun scripts/pixels.ts mask work/mug-map-0.png work/mask.png --grow 14 --size 1152x864

# 3. Edit under the mask.
bun scripts/nb3.ts --base desk.png --mask work/mask.png --format png --size 1K --out work/edit \
  --prompt 'Replace the blue mug inside the masked area with a clear glass of orange juice, matching the soft morning window light. Keep everything outside the mask identical.'

# 4. Measure what moved outside the mask, then put the original pixels back.
bun scripts/pixels.ts diff desk.png work/edit-0.png --mask work/mask.png
bun scripts/pixels.ts restore desk.png work/edit-0.png work/mask.png work/final.png
```

`--size` is the base image's width and height. The map comes back at a tier size, which equals the base's size only when the base is itself a tier size, as this 1152x864 photo is.

What the tests showed:

- The segmentation mask matched the mug layer's alpha with an IoU of 0.974.
- With a mask grown 14 pixels, 0.26% of the pixels outside it moved by more than 8 out of 255 and 0.07% by more than 20, all in a band at the mask edge. A rectangle mask gave 0.51% and 0.03%. A second object, masked the same way in a separate trial, gave 0.71% and 0.07%.
- A mask that ended inside the object left the handle of the old mug in the picture, and 2.1% of outside pixels moved by more than 20. The mask holds, so the object must fit inside it.
- After `restore`, the outside pixels were identical to the original (difference 0).
- `--grow` widens the mask evenly. A long cast shadow reaches farther than 14 pixels: raise `--grow`, or ask the segmentation call for "the book and its shadow on the desk".
- Size the mask for the new object, not the old one. Tested: a skirt asked for inside a trouser-shaped mask was drawn wider than the mask, and `restore` then cut it to the trouser shape. With the mask grown to the skirt's shape, 0.09% of outside pixels moved by more than 8.
- At 2K the edge band can be wider. Tested: one 2K edit moved 2.1% of outside pixels by more than 8.

The Cloud guide says the same in words: pixels at the mask boundary may change so the edit blends in.

## Layers

```ts
const interaction = await ai.interactions.create({
  model: 'gemini-nano-banana-3',
  input: [
    { type: 'image', mime_type: 'image/png', data: sourceB64 },
    {
      type: 'text',
      text:
        'Decompose this image into 4 separate full-canvas registered layers, keeping every element at its EXACT original pixel coordinates and scale (do not re-center, enlarge, or crop any layer): ' +
        '(1) the clean, fully inpainted desk, window light and wall with the mug, plant and book removed, ' +
        '(2) the potted succulent isolated on a transparent background, ' +
        '(3) the blue mug with its soft contact shadow isolated on a transparent background, and ' +
        '(4) the hardcover book isolated on a transparent background.',
    },
  ],
  generation_config: { thinking_level: 'high' },
  response_format: { type: 'image', aspect_ratio: '4:3', mime_type: 'image/png', image_size: '1K' },
});
```

- 3 to 6 layers. The first image is layer 0, the background; the others stack above it in the order returned.
- No `background` field, or `auto`. `transparent` forces alpha on layer 0 as well.
- `mime_type: 'image/png'`, or layer 0 arrives as JPEG.
- `aspect_ratio` equal to the source's. A mismatch makes the layers drift.
- `high` thinking for dense layouts: the prompting guide says lower levels can return enlarged, centred cutouts. Tested on a simple four-object photo, `medium` held as well as `high`: 5 of 5 aligned at each, with half the thinking tokens at `medium`.
- Layers are raster. For text you can edit, ask for the text to be left out of the layers and set it yourself, or use the SVG mode.
- Each layer bills as one image.

Tested result at 1K, `high`: 4 layers in 38 seconds, each 1152x864, layer 0 opaque and the others RGBA. The mug layer and a separate segmentation mask of the mug agreed to within a pixel on three sides; the layer reached 20 pixels lower because it carries the contact shadow.

Three limits showed in the numbers:

- Layer 0 is drawn again across the frame. Where no foreground sat, 3.1% of its pixels differed from the source by more than 20 out of 255 (mean 4.4).
- Stacking all 4 layers gave an image 9.7% of whose pixels differed from the source by more than 20. It looks the same; it is not the same file.
- Foreground layers are redrawn, not copied. The plant and mug layers stayed close to the source inside the object (mean difference 6 to 7). The book lay under the mug's shadow in the source, and its layer came back without that shadow: 65% of its pixels differed by more than 20. That is what you want for a reusable asset and not what you want for a pixel-true crop. For the source's own pixels, cut the source with the layer's alpha: `bun scripts/pixels.ts cut source.png out-3.png book.png`. Tested: the cut kept the source's colours exactly inside the shape.

This skill's rule: when the rest of the picture must not change, keep the source as the base and use layer 0 only where a foreground layer was. `bun scripts/pixels.ts layers … --region fg.png --grow 6` writes that region as a mask; `bun scripts/pixels.ts restore source.png out-0.png fg.png base.png` then builds the base.

Check a split before you use it:

```bash
bun scripts/pixels.ts layers source.png out-0.png out-1.png out-2.png out-3.png --out recomposed.png
```

It prints each layer's coverage and bounding box, the difference between the rebuilt stack and the source, and warnings for a transparent layer 0, an opaque foreground layer or a size mismatch. Compare the bounding boxes with where the objects sit in the source: a moved or enlarged layer shows there first.

To change one layer and rebuild: edit layer 0 alone with `background: 'opaque'` and a prompt ending "Keep the camera angle and horizon line identical", then composite the untouched layers over it in order.

## Cutouts

One object:

```text
Segment and extract only the red espresso machine onto a transparent background. Keep the object at its original canvas position, scale, lighting and edge detail. Remove all other objects, shadows on the counter, and background.
```

That prompt is Google's. Set `background: 'transparent'` and PNG. For a catalogue or icon cutout, replace the placement sentence with "Center the isolated object on the canvas with even transparent margins and preserve all fine details."

Several objects in one call: "Extract 3 separate full-canvas transparent cutouts from this image, returning one image per object in order: (1) …, (2) …, (3) …. Keep each object at its original position and scale on a transparent background." `transparent` applies to every image in the answer.

Tested: the first three-object call, at `high`, returned the mug nearly twice its size and moved, its bounding box 499 pixels wide against 273 in the source. Ten more three-object calls, five at `high` and five at `medium`, all kept their place. One of five single-object calls at `minimal` moved its object. With the red-box call below, that is 2 of 17 cutout calls with a misplaced object. None of 13 layer splits misplaced one: the ten repeat runs, two earlier runs and one through `generateContent`.

This skill's rule: run `pixels.ts layers` on any cutouts or layers you will composite, and ask again when a box is off. A wrong one is cheap to catch and looks plausible to the eye.

Similar objects, one target: draw a bold red box, circle or arrow on a copy. Send the clean original as image 1 and the marked copy as image 2. "Image 1 is the clean original photo. Image 2 has a red box around one specific object. Extract ONLY the object indicated by the red box from Image 1 onto a transparent background, keeping its original canvas position and scale. Do not include the red box or any neighboring objects." Sending the clean image first keeps red out of the edges. Tested: the box picked the plant, the cutout sat within a pixel of the layer version on three sides, and no red pixel reached it.

## Alpha

`bun scripts/pixels.ts alpha file.png` prints the alpha range, the share of empty, trace and partial pixels, and `bbox_xyxy`, the box `[x0, y0, x1, y1]` around everything with alpha 16 or more.

Tested on a die-cut sticker: 75.7% fully empty, 1.0% trace alpha (1 to 15), 0.35% partial alpha along the edge, the rest solid. Trace pixels are why a naive "alpha greater than 0" crop comes out too large.

Tested on three files: the colour under fully transparent pixels was a grey noise (mean about 158, 153, 144), never black. A viewer that ignores alpha shows that texture, and a resize without premultiplied alpha blends it into the edge as a grey halo. `bun scripts/pixels.ts clean in.png out.png` sets every pixel with alpha under 16 to transparent black.

Alpha stores coverage, not refraction. A glass cut out with partial alpha looks right only over a background with matching light. Tested: a glass flask prompted as "semi-transparent in the alpha channel" came back with alpha 255 across its whole interior and partial alpha only on the edge. Read the alpha inside the object, and ask again or mask it yourself when it is solid.

Partial alpha, tested with two runs of each prompt at `medium`: smoke came back see-through across the whole object both times; a soap bubble too, with a fully clear centre; an apple's "soft, semi-transparent contact shadow" was partial both times. A crystal goblet was opaque both times. A tumbler asked for with "the clear glass must be see-through in the PNG alpha channel: pixels of clear glass have partial alpha, and only the rim and the bright highlights are fully opaque" was see-through once and opaque once.

## Layered SVG

```ts
const interaction = await ai.interactions.create({
  model: 'gemini-nano-banana-3',
  input: 'A layered 4:5 promo card …  No other text.',
  generation_config: { image_config: { task: 'svg_layering' }, thinking_level: 'medium' },
  response_format: { type: 'image', aspect_ratio: '4:5', image_size: '1K' },
});
```

You can also send an image (a style guide, a flat slide, a photo) with the prompt. Single-turn only, no tools, and a 300 second timeout.

Tested output for a 4:5 card at 1K, in 41 seconds (a second card took 24):

```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 1200" width="960" height="1200">
  <defs>
    <style>@import url('https://fonts.googleapis.com/css2?family=Montserrat:wght@700;800');</style>
    <filter id="shadow-coffee">…</filter>
    <g id="subject-iced-coffee"><image href="data:image/png;base64,…" width="960" height="1200" /></g>
  </defs>
  <g id="layer-background"><image href="data:image/jpeg;base64,…" /><rect fill="#2B1B12" opacity="0.28" /></g>
  <g id="layer-iced-coffee"><use href="#subject-iced-coffee" filter="url(#shadow-coffee)" /></g>
  <g id="layer-headline">
    <text x="64" y="340" font-family="'Montserrat', sans-serif" font-weight="800" font-size="72" fill="#FAF5EE">
      <tspan x="64" dy="0">Promoção</tspan><tspan x="64" dy="82">de Verão</tspan>
    </text>
  </g>
</svg>
```

- Each layer is a `<g>` with an `id` that starts `layer-`. Text is live `<text>` with the asked font, weight and HEX fill. Shadows are SVG filters.
- The pictures are embedded raster images, a PNG subject and a JPEG background here. There were no `<path>` elements. The file was 2.85 MB.
- The answer held the SVG and a 960x1200 PNG preview. In this run the SVG came first; choose by `mime_type`, not by position.
- A second run, in a separate trial, was built differently: both `<text>` elements and the picture sat inside `<defs>`, each line was its own `<text>` with no `<tspan>`, and the layer groups pulled them in with `<use>`. Treat the sample above as one possible layout.
- The steps also held `processing_call` and `processing_result` entries, which the docs do not describe.

Using the file:

- Fonts are fetched from Google Fonts by `@import`. Browsers do not load outside resources for an SVG used as an image (`<img>`, CSS `background-image`), so the text falls back to a system font there. `bun scripts/svg.ts embed in.svg out.svg` downloads the fonts and writes them into the file as data URLs, keeping only the families, weights and character ranges the text uses. Tested: it added 112 KB to one card and 55 KB to another, and a screenshot of the first in an `<img>` showed the system font before and the real fonts after.
- `bun scripts/svg.ts info file.svg` lists the layers, each text with its font, weight and fill, whether the text sits in `<defs>`, and the font imports.
- To edit copy, find the `<text>` elements, wherever they sit, and change their text or their `<tspan>` lines. Line breaks are fixed offsets, so longer text needs new breaks.
- The `@import` is a request to Google Fonts from the reader's browser. Self-host the font where privacy rules or a content security policy forbid that.
- To restyle, change `font-family`, `font-size` or `fill` on the `<text>`. No model call is needed.
- To move or hide a layer, edit or drop its `<g>`.

## Upscale

```ts
const interaction = await ai.interactions.create({
  model: 'gemini-nano-banana-3',
  input: [{ type: 'image', mime_type: 'image/png', data: imageB64 }],
  generation_config: { image_config: { task: 'upscale' } },
  response_format: { type: 'image', image_size: '4K', mime_type: 'image/jpeg' },
});
```

| Rule | Detail |
| --- | --- |
| Input | 1 to 14 images and nothing else, or `previous_interaction_id` with no `input` |
| Text | Not allowed. The upscaler writes its own detail prompt, or reuses the last turn's prompt |
| `aspect_ratio` | Not allowed. Each image keeps its ratio |
| Input size | Each side 16 to 16,384 pixels, at most 8192x8192 in area, ratio between 1:8 and 8:1 |
| `2K`, `4K` | Accept inputs under 1K. `4K` scales a small input 4 times (512x512 gives 2048x2048) and a 2K input 2 times |
| `8K` | Needs a 2K-tier input. From 1K, upscale to 2K first |
| Billing | By the size actually returned, capped at the tier asked for |
| Thinking, tools | No effect, not supported |

Tested:

- 1152x864 to `2K`: 2304x1728 in 16 seconds.
- A 1600x400 image to `2K` by `previous_interaction_id`: 3200x800 in 5 seconds.
- 2304x1728 to `8K` by `previous_interaction_id`: 9216x6912, a 32.5 MB JPEG, in 31 seconds.
- 1152x864 straight to `8K`, and any upscale with a text part: `Request contains an invalid argument.`
- An upscale with `aspect_ratio`: `aspect_ratio is not supported for upsampling; the output keeps the input image's aspect ratio.`
- A transparent 1K PNG to `2K`, asking for PNG and no `background`: the alpha came through, matching the source's at an IoU of 0.997. With `background: "transparent"` the call returned `Transparent image generation is not supported by this model.`

The Cloud guide says a 2K source gives the sharpest 8K detail, and a larger source is accepted.
