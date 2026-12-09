# Perception maps

Nano Banana 3 can answer with a picture that is data: a segmentation mask, a metric depth map or a surface-normal map, aligned pixel for pixel with the input. There is no perception endpoint and no mode flag. The prompt states the colour code, the model paints it, and you decode it. "Tested" means run by this skill on 2026-12-09. Sources are in `sources.md`.

The prompts in code blocks below are Google's, from the Gemini cookbook notebook `quickstarts/Promptable_visual_perception.ipynb` (Apache 2.0) and the AI Studio guide. Use them as written: the colour stops are the contract the decoder relies on.

## The three steps

1. State the colour code in the prompt: flat colours on black for masks, the rainbow path for depth, the XYZ to RGB rule for normals.
2. Ask for `mime_type: 'image/png'`. JPEG compression shifts the colours and breaks decoding.
3. Decode with fixed rules. Resize depth and coloured masks with nearest-neighbour only: blending two colours makes a third that means something else.

Settings: Google's benchmarks used `2K` and `high` thinking, and the guide's sample marks `image_size` as `1K` or `2K`. The cookbook examples run at `1K` with `minimal` to `high`. This skill's rule: start at `minimal` for depth and `medium` for normals. Tested at 1K, a depth map at `high` cost 15 times the thinking of one at `minimal` and gave distances about 15% apart, with nothing to say which was closer. `api.md` has the figures.

When to use it: offline work, asset pipelines, labelling data, and odd or ambiguous requests a fixed vision model cannot take. It is slower and dearer per frame than a specialist model, so not for real-time use.

## Segmentation

**Every instance of a category**, one flat colour each. Ask for a text answer too, so the model can decline:

```text
Based on this image, generate an image of the corresponding instance segmentation map, where each instance of "cherry tomato" is segmented in a distinct color, and the rest of the pixels are solid black. If there is no instance of "cherry tomato" visible in the image, just reply "Nothing to segment."
```

Send it with `response_format: [{type:'text'}, {type:'image', mime_type:'image/png'}]`. Tested: for a category that was absent, the answer was the text `Nothing to segment.` with no image, in 3 seconds and 4 output tokens.

For dense scenes, add "No gradients, no borders, just solid colors." and use `high` thinking.

**Classes with a fixed palette.** You choose the colours, so you can decode by nearest colour:

```text
[TASK: SEMANTIC_SEGMENTATION] Generate a semantic segmentation map where each pixel is assigned one of the following RGB colors, and fill all other pixels with solid black RGB(0, 0, 0) (do not use any unlisted color):
umbrella: RGB(255, 0, 0)
crate: RGB(0, 255, 0)
basket: RGB(0, 0, 255)
segmentation background: RGB(0, 0, 0)
```

Pick colours far apart in RGB, and never black for a class. To label the whole scene with no background class, change the header to "(do not use black (0, 0, 0) or any unlisted color)" and drop the background line.

**One described object**, white on black:

```text
[TASK: REFERRING_SEGMENTATION] Generate an image of the segmentation mask where only the exact object(s) or region described as "the blue mug" are filled with solid white and the rest of the image is filled with solid black.
```

Tested: this mask matched the same object's layer alpha with an IoU of 0.974. It is the input for `bun scripts/pixels.ts mask`, which makes a hard mask for an edit.

**A question instead of a name:**

```text
[TASK: REFERRING_SEGMENTATION] Answer the question by generating an image of the segmentation mask where only the exact concrete visible object(s) or part(s) answering "Which tool on the workbench can magnify tiny watch parts?" are filled with solid white and the rest of the image is filled with solid black. Look closely at small or subtle details so the exact answering object or part is cleanly highlighted.
```

**Boxes and points, no names.** Coordinates run 0 to 1000, y first:

```text
[TASK: INSTANCE_SEGMENTATION] Generate an image of the flat, solid-color segmentation mask for the objects listed below (coordinates are 0-1000 with y vertical 0=top and x horizontal 0=left; "point": [y, x], "box_2d": [ymin, xmin, ymax, xmax]). Fill only the single target instance at each point or box with its exact solid mask_hex_color, and fill everything else with solid black (#000000):
[
  {"box_2d": [725, 365, 905, 625], "mask_hex_color": "#E63946"},
  {"point": [770, 150], "mask_hex_color": "#00B4D8"},
  {"label": "segmentation background", "mask_hex_color": "#000000"}
]
```

The `[TASK: …]` prefix is plain prompt text, not an API field.

Rules can be anything you can say. Google's examples: every letter "e" in a sign, vehicles shaded brighter the faster they are, the top, front and side faces of blocks in three colours.

Decoding masks:

- White on black: a pixel is in the mask when its mean of R, G and B is above 127.
- Fixed palette: assign each pixel to the nearest palette colour. The cookbook drops pixels farther than 140 in RGB distance from every colour and removes isolated specks.
- Free instance colours: group connected pixels of near-equal colour (the cookbook uses a tolerance of 36, then merges nearby groups whose colours are within 22), and drop tiny groups.
- Resize to the source size with nearest-neighbour. The cookbook uses bilinear for a single white mask before the threshold; this skill's scripts use nearest for both.

`bun scripts/maps.ts palette map.png --legend "mug=255,0,0;plant=0,255,0;book=0,0,255;desk=255,255,0" --out class` decodes a fixed palette: it prints each class's share and bounding box and writes one mask per class. Give the legend every colour the prompt asked for: a colour left out shows up as unassigned pixels. `bun scripts/maps.ts instances map.png --out item` counts free-colour instances and writes one mask each. Tested: a four-class palette map of a desk gave the three objects' boxes to within two pixels of other calls, with 0.06% of pixels unassigned; an instance map of a photo of ten lemons decoded to ten instances.

## Metric depth

Depth is painted along a fixed path through the RGB cube, near to far:

| Colour | black | red | yellow | green | cyan | blue | magenta | white |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Metres | 0 | 0.80 | 1.83 | 3.23 | 5.28 | 8.71 | 16.5 | infinity |

```text
[TASK: MONOCULAR_METRIC_DEPTH] Produce a metric depth visualization for this image using strictly this continuous rainbow color gradient in meters (do not use any other colormap): black at 0m, dark red at 0.38m, red at 0.80m, orange at 1.28m, yellow at 1.83m, yellow-green at 2.47m, green at 3.23m, aquamarine at 4.14m, cyan at 5.28m, sky blue at 6.73m, blue at 8.71m, violet at 11.6m, magenta at 16.5m, pink at 27.4m, pale pink at 50m, and white at infinity. Along receding ground planes, start at the true physical distance of the bottom image border (~1m on close-ups, ~2m in rooms, ~5-7m cyan/sky blue in street scenes) and blend smoothly without original colors, textures, or shadows.
```

For wide outdoor or aerial scenes, the cookbook has a preset with every stop multiplied by 10 (black 0 m, red 8.0 m, yellow 18.3 m … pale pink 500 m). Multiply the decoded metres by 10 for it: `bun scripts/maps.ts depth map.png --scale 10`.

Decode:

1. Resize with nearest-neighbour if you must resize.
2. Project each pixel onto the seven-edge path black, red, yellow, green, cyan, blue, magenta, white. `w` is the distance along the path divided by 7, from 0 to 1.
3. `metres = 10 * ((1 - w) ^ -0.5 - 1)`.

`bun scripts/maps.ts depth map.png --out depth-mm.png --probe 576,475` does this, writes a 16-bit PNG in millimetres, and prints the 5th, 50th and 95th percentile and the share of pixels off the path. `--probe x,y` reads one pixel of the map and can be repeated. The map has the source's shape at the tier you asked for, which is not always the source's pixel size. Pass `--size WxH` with the source size to probe in source coordinates. The cookbook's decoder rounds the path's corners by 10/255; this skill's uses straight edges, as the `playbanana3` viewer does.

Tested on the desk photo: 0% of pixels off the path, desk front edge 0.83 m, mug 1.03 m, wall 1.73 m. The order and spacing are plausible for a desk shot from above.

How far to trust it:

- The shape of the scene is good. After a per-image scale and shift, 95% to 99% of pixels fall within 1.25 times the true depth on five of Google's benchmarks.
- The raw metres are rough. With no alignment, that share drops to 36% to 66%. The best other zero-shot model on each benchmark reaches 75% to 99%, and the model also trails the best one on every aligned-depth benchmark.
- So use the map for relative depth, parallax, occlusion and relighting. For real distances, fit a scale and shift to one or two distances you know, or to a second sensor.
- Maps of the same photo disagree. Tested: two maps at `minimal` thinking put the same point on a mug at 0.97 m and 1.03 m, and one at `high` put it at 1.13 m; the whole scene scaled with it. With nothing to calibrate against, report a range, not a number.
- A probe reports `reading`: `ok`, `far` for white (past about 100 m), or `none` for a pixel that is not a depth colour.
- Pixels on sharp silhouettes blend two depths and decode as points floating between them. Drop pixels where depth jumps between neighbours.
- The `playbanana3` viewer estimates the shift from the normal map: over a smooth surface the normals give the true ratio of the depths at two points.

## Surface normals

```text
Generate a camera-space 3D surface normal map aligned 1:1 with every pixel of this image (+x right, +y up, +z toward viewer; R = (1 - nx)/2 * 255, G = (1 + ny)/2 * 255, B = (1 + nz)/2 * 255): camera-facing (+Z) is light blue (128, 128, 255), left-facing (-X) is pinkish red (255, 128, 128), right-facing (+X) is teal (0, 128, 128), upward-facing (+Y) is light green (128, 255, 128), downward-facing (-Y) is purple (128, 0, 128), tilted up+camera is pale cyan (128, 218, 218), tilted left+camera is orchid pink (218, 128, 218), and tilted right+camera is medium blue (37, 128, 218), blending smoothly across curves while stripping away all lighting, shadows, and textures.
```

If walls that face the camera come out pink or violet, add the cookbook's line: "Surfaces facing directly toward the camera (+Z) must be solid, uniform light blue (128, 128, 255), not pink, purple, violet, or magenta."

Decode:

1. `v = rgb / 255 * 2 - 1`, then divide by its length.
2. Flip x: `n = (-v.x, v.y, v.z)`. That is OpenGL camera space, +x right, +y up, +z toward the viewer. For OpenCV, negate all three of `v` instead.

The red channel grows as a surface turns left, which is why x flips. The `playbanana3` author measured it: with x flipped, the slopes the normal map predicts correlate about 0.7 with the depth map; unflipped, about 0.

`bun scripts/maps.ts normals map.png --out normals.f32 --probe 576,803` prints the share of pixels that decode to a unit vector and writes raw float32. Treat a map as failed when under half its pixels are unit length (the cookbook's test). Tested on the desk photo: 99.4% unit length, and the desk top decoded to (0, 0.94, 0.34), up and tilted toward the camera, as it should for a desk seen from above.

Google's benchmarks put mean angular error at 14.7° on iBims-1, 16.6° on ScanNet and 24.8° on MPI Sintel, with no camera intrinsics given. On ScanNet the best other model reaches 12.1°.

## Steering

A sentence at the end of the prompt settles what a fixed model cannot be told.

| Case | Add |
| --- | --- |
| Depth through glass | In the case of transparent surfaces (e.g. glass, window), ignore them. Predict the depth of the scene visible through these transparent objects. |
| Depth of the glass | In the case of transparent surfaces (e.g. glass, window), you will predict the depth of the first surface, even if it is transparent. |
| A painting as a flat thing | Consider the painting as a flat surface. |
| The scene inside a painting | You will not consider the painting as a flat surface, estimate the depth of the scene represented in the painting. |
| Normals of a mirror's surface | In the case of reflective surfaces (e.g. mirror, water surface), you will predict the surface normals of the first surface, even if it is reflective. |
| Normals of what a mirror shows | In the case of reflections (e.g. through a mirror), you will not predict the surface normal of the mirror surface. You will instead estimate the surface normals of the object through the mirror. |
| Look behind an object | I want to visualize the surface normals as if the closest shopping cart to us had disappeared. Consider it transparent for this task. Predict the normals of the surfaces behind it. |

## What to build with it

- **Relighting.** Depth plus normals for one image are the geometry channels of a G-buffer. A shader can add point lights with falloff, highlights and ray-marched shadows to a single photo.
- **A 3D scene from one picture.** `playbanana3` turns the colour image, the depth map and the normal map into a mesh in the browser: decode depth, correct the shift with normals, refine with a screened Poisson solve, cut the mesh where depth jumps. An emptied background layer and its own depth map fill the holes behind objects. Indoor scenes work best; wide landscapes tear when the camera orbits.
- **Game assets.** Part masks and normals from a character turnaround, then each part isolated as a clean reference.
- **2.5D animation.** A transparent cutout, depth and normals in one image, plus masks the model invents on request, such as which parts move when a character breathes. `recipes.md` has a tested prompt for cutout, normals and depth in one image.

## Limits

- Colours can drift from the legend, and faint texture from the input can survive. Tighten the prompt, or run twice and combine.
- Edge pixels blend and decode as stray points.
- Metric scale trails specialist models.
- It is slower and dearer per frame than a specialist model: for offline work, not real time.

## Other hosts

fal.ai wraps the same model in fixed endpoints: `google/nano-banana-3/dense-perception` takes `image_url` and a `task` of `instance_segmentation`, `metric_depth` or `surface_normals` and returns one PNG map; `google/nano-banana-3/layer-decomposition` takes `image_url` and `num_layers` (3 to 6) or a `layers` list. Use them when a project already runs on fal. Not tested by this skill.
