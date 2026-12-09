---
name: nano-banana-3
description: >-
  Use when creating or editing images with Google's Nano Banana 3 (`gemini-nano-banana-3`) through the Gemini API, on Interactions or `generateContent`: transparent PNG assets, stickers, icons and sprite sheets, posters and ads with exact text, HEX colours and named fonts, multi-turn edits, hard-mask and sketch-guided edits, virtual try-on and other reference-image work, cutouts, layer decomposition, editable layered SVG, 2K to 8K upscaling, Google Search grounding, Batch jobs, and depth, surface-normal or segmentation maps. Also use when a Nano Banana 3 request fails with `invalid_request` or `prohibited_content`, when its layer or cutout comes back re-centred, its asset has a white fringe or its masked edit changed more than it should, or when the user says Nano Banana, `@google/genai` image generation, `interactions.create`, `svg_layering` or `image_metadata`, or asks Gemini to generate an image (gerar imagem) or remove a background (remover ou recortar fundo).
---

# Nano Banana 3

Google's image model `gemini-nano-banana-3`, released on 2026-12-08. It generates and edits images. It also returns transparent PNGs, aligned layers, layered SVG with live text, upscales to 8K, and depth, normal and segmentation maps. One endpoint does all of it, and the request fields pick the mode.

Every claim below is traced in `references/sources.md`. "Tested" means this skill ran it against the live API on 2026-12-09, at 1K unless stated; those results can change without notice. "This skill's rule" marks advice, not a vendor fact.

The docs serve Markdown: append `.md` to any `aistudio.google.com/docs/<page>` URL, and `https://aistudio.google.com/docs/llms.txt` indexes them. Read `image-generation.md` there before you rely on a field this skill does not name.

## Setup

- A paid-tier Gemini API key, in `GEMINI_API_KEY`. The model has no free tier.
- SDK: `@google/genai` 3.8.0 or later (Python `google-genai` 3.8.0 or later), on Node 22 or later. 3.8.0 is the release that typed `background`, `image_config.task` and `image_metadata`.
- Set the API version to `v1beta`. The SDK defaults to `v1`, and `v1` rejects the new fields. Tested: `The field 'background' at 'response_format' is only available in v1beta.`
- Set a 300 second timeout. 4K, 8K, layers, SVG and `high` thinking can run for minutes.
- REST: `POST https://generativelanguage.googleapis.com/v1beta/interactions` with header `x-goog-api-key`. The doc samples also send `Api-Revision: 2026-05-20`; tested, requests work without it.
- Code that already calls `ai.models.generateContent`, and every Batch job, uses the same model with other field names. Read `references/generate-content.md` for those.
- On Google Cloud the same request body works with `new GoogleGenAI({ enterprise: true, project, location: 'global' })` and Application Default Credentials. Tested; `references/api.md` has the setup, the REST path and the fields only Cloud takes.

```ts
import { writeFileSync } from 'node:fs';
import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({ httpOptions: { apiVersion: 'v1beta', timeout: 300_000 } });

const interaction = await ai.interactions.create({
  model: 'gemini-nano-banana-3',
  input:
    'Die-cut vinyl sticker of a fox reading a book, thick even white contour, crisp edges, generous margin, isolated on a transparent background. No cast shadow.',
  generation_config: { thinking_level: 'minimal' },
  response_format: {
    type: 'image',
    background: 'transparent',
    mime_type: 'image/png',
    aspect_ratio: '1:1',
    image_size: '1K',
  },
});

// Walk the steps. output_image holds only the last image.
const images = (interaction.steps ?? []).flatMap((step) =>
  step.type === 'model_output' ? (step.content ?? []).filter((block) => block.type === 'image') : [],
);
images.forEach((image, index) => writeFileSync(`fox-${index}.png`, Buffer.from(image.data ?? '', 'base64')));
```

To run a request without writing code, use `scripts/nb3.ts`; see "Scripts".

## The request

| Field | Values | Notes |
| --- | --- | --- |
| `input` | a string, or a list of parts | Parts: `{type:'text',text}`, `{type:'image',mime_type,data}`, `{type:'video',uri,mime_type}`. Up to 14 images. |
| `response_format` | `{type:'image', …}` | Use a list, `[{type:'text'}, {type:'image', …}]`, to allow a text answer too. |
| `…mime_type` | `image/png`, `image/jpeg` | Unset gives JPEG for an opaque result. Ask for PNG for anything you will process. |
| `…aspect_ratio` | `1:1 2:3 3:2 3:4 4:3 4:5 5:4 9:16 16:9 21:9 1:4 4:1 1:8 8:1` | Set it. Unset, an edit matches the input image, and a text prompt gets what the model picks: tested, 16:9 twice and 1:1 once. Other ratios are rejected; use a pixel size. |
| `…image_size` | `1K` (default), `2K`, `4K`, `8K` | Uppercase K. Tiers are by pixel area: 1K is about one megapixel (1024x1024 at 1:1, 1152x864 at 4:3). `references/api.md` lists every size. |
| `…background` | `auto` (default), `transparent`, `opaque` | `transparent` needs PNG. |
| `generation_config.thinking_level` | `minimal`, `medium` (default), `high` | `low` is rejected. |
| `generation_config.image_config.task` | `upscale`, `svg_layering` | Unset for everything else. |
| `generation_config.image_config.image_size` | pixels, such as `1536x768` | Tested: returns that exact size, billed by its area tier. Omit `aspect_ratio`. |
| `tools` | `[{type:'google_search', search_types:['web_search','image_search']}]` | Grounding. |
| `previous_interaction_id` | an earlier `id` | Carries the conversation only. Send `tools`, `generation_config` and `response_format` again. |
| `background` (top level) | `true` | Runs as a job you poll. Not the same field as `response_format.background`. |

Do not send `generation_config.max_output_tokens`: tested, it returns `max_output_tokens is not supported for this model.` `temperature` and `top_p` are deprecated and do not touch image sampling. `response_modalities` is marked deprecated in the 3.8.0 SDK types; `response_format` replaces it. `seed` is accepted and does not repeat an image. `person_generation`, `prominent_people` and the `image_*` safety types are rejected here: they exist only on Google Cloud.

## The response

- `steps` is the answer. Image blocks sit in steps of type `model_output`, under `content`, as `{type:'image', mime_type, data}`. Other step types: `thought`, `google_search_call`, `google_search_result`, and (tested, in SVG runs) `processing_call` and `processing_result`.
- `output_image` and `output_text` are added by the SDKs. Tested: the raw REST body has neither, and `output_image` is the last image returned. For layers that is the top layer, not the background.
- A request can end with text and no image. Tested: a segmentation prompt that allows it answered `Nothing to segment.` Handle that case.
- `usage` splits tokens: `total_input_tokens`, `total_thought_tokens`, and `output_tokens_by_modality`.
- `id` is what you pass as `previous_interaction_id`. Interactions are stored by default, for 55 days on the paid tier. Tested: with `store: false` the response has no `id`, so no follow-up turn.
- Errors are HTTP 400 with `{"error":{"message":"…","code":"invalid_request"}}`. The SDK throws `BadRequestError` with `status` 400. `references/api.md` lists the messages.
- A prompt the policy blocks is also HTTP 400, with code `prohibited_content`. Tested: a named cartoon character was blocked this way. Do not retry it unchanged.

## Pick the mode

| You want | Set | Read |
| --- | --- | --- |
| A new image | a prompt, `aspect_ratio`, `image_size` | `references/prompting.md` |
| A transparent asset | `background: 'transparent'` | "Transparent assets" |
| A change to an image | the image plus a prompt, or `previous_interaction_id` | "Edits" |
| A change inside one region only | base image and PNG mask with `annotations` | "Edits" |
| A model dressed in garments, or products put in a scene | several images plus a prompt that names each one | "Reference images" |
| One object lifted out | image, prompt, `background: 'transparent'` | "Layers and cutouts" |
| The image split into layers | image, a prompt naming each layer, `high` thinking for a crowded image | "Layers and cutouts" |
| A design with editable text | `image_config.task: 'svg_layering'` | "Layered SVG" |
| A sprite sheet | a prompt for a grid, `background: 'transparent'` | `references/recipes.md` |
| More pixels | `image_config.task: 'upscale'`, images only | "Upscale" |
| Facts or a real landmark | `tools` with `google_search` | "Grounding" |
| Depth, normals or masks as data | a map prompt, PNG output | `references/perception.md` |
| Thousands of images at half price | the Batch API, in `generateContent` form | `references/generate-content.md` |

## Working order and cost

This skill's rule, from Google's prompting guide and the tested costs: draft at `1K` with `minimal` thinking, refine with one change per turn, and upscale the approved image last.

Prices read on 2026-12-09.

| Output | Tokens | Standard | Batch |
| --- | --- | --- | --- |
| 1K image | 1,120 | $0.0336 | $0.0168 |
| 2K image | 1,680 | $0.0504 | $0.0252 |
| 4K image | 3,780 | $0.113 | $0.0567 |
| 8K image | 11,340 | $0.3402 | $0.1701 |

Input costs $1.50 per million tokens, and an input image is about 1,100 tokens. Thinking is billed as output text at $7.50 per million and can cost more than the image: tested calls used from 150 thinking tokens (a `minimal` icon) to 10,000 (a depth map at `high`). A multi-image answer bills every image: 4 layers at 1K came to $0.15 to $0.18. A follow-up turn bills its whole history as input again: tested, a pose change after a six-image request counted 10,200 input tokens.

Tested: a `minimal` 1K image took 6 to 14 seconds, and a 4-layer split took 28 to 60. `references/api.md` lists tokens, seconds and thinking for each kind of call.

Google's guide keeps `high` thinking for dense text, fine detail, complex layouts and aligned layers. Tested on one simple photo of four objects: `medium` aligned a 4-layer split 5 times of 5, at half the thinking. Tested on a five-garment try-on: `medium` dressed the model correctly, and `high` cost $0.02 more and showed one detail more. Start at `medium` for a simple image. Use `high` for a crowded one, or when a result fails. Use `2K` for dense text or fine texture.

## Transparent assets

Set `background: 'transparent'`. The result is a real RGBA PNG.

- Describe the subject and write "isolated on a transparent background". Do not write "checkerboard", "white background", "black background" or "solid background": the model can paint the squares into the pixels or leave a light or dark fringe.
- Say "no cast shadow", or ask for "a soft, semi-transparent contact shadow". Do not mention a floor or plinth.
- For a sticker, ask for a thick even die-cut contour and a generous margin.
- Soft things come back with partial alpha. Tested, two runs each: smoke, a soap bubble and a contact shadow were see-through every time.
- Solid glass usually comes back opaque. Tested: "semi-transparent in the alpha channel", Google's wording, gave an opaque goblet and flask in 3 of 3 runs. Spelling out which pixels are partial worked in 1 of 2. Check the alpha inside the object with `bun scripts/pixels.ts alpha`, and ask again when it is solid.
- Transparent pixels still carry colour. Tested: where alpha was 0, the RGB was a grey noise, never black. A resize that does not premultiply alpha drags that grey into the edge. Run `bun scripts/pixels.ts clean in.png out.png` before you scale or pack a sprite.
- Treat alpha below 16 as empty when you crop or slice a sprite sheet. Tested: 1% of a sticker's pixels had alpha between 1 and 15.
- An opaque image can still be an RGBA file. Check the alpha range, not the colour mode.
- To edit a transparent PNG and keep its alpha, send it with `background: 'transparent'`. To place it on a scene, use `background: 'opaque'`.

## Edits

Send the image and say what changes. End every edit with a keep clause: "Keep the plant, book, desk, light and camera angle identical. Change nothing else."

- **By turns.** Pass `previous_interaction_id` instead of uploading the image again, with one change per turn. Tested: a recolour by turn left the rest of the scene at a mean difference of 0.78 out of 255. Branch new variants from the approved image, one or two turns deep, not from a long chain.
- **Hard mask.** Tag the base image with `annotations: [{type:'image_metadata', reference_type:'base_image'}]` and a PNG mask of the same pixel size with `reference_type: 'mask'`. White is edited, black is kept. Details and limits are in `references/layers-masks-svg.md`.
- **Fit the base first.** The base must be within the 2K tier, and the mask must match its upright pixel size. Tested: a 3024x4032 base, and a mask of the wrong size, each returned a bare `Request contains an invalid argument.` `bun scripts/pixels.ts fit photo.jpg base.jpg` writes an upright copy that fits.
- **Mask what comes in, not only what goes out.** Mask the new object's shape, plus shadow, reflection and a margin. Tested: a mask shaped like trousers could not hold a flared skirt; the model drew past the mask. A mask grown to the skirt's shape came out clean. Build the mask from a segmentation call: `bun scripts/pixels.ts mask map.png mask.png --grow 14 --size WxH`, with the base's width and height.
- **Unmasked pixels are close, not identical.** Tested: outside a well-sized mask, 0.09% to 0.71% of pixels moved by more than 8 out of 255, and 2% in one run at 2K, in a band at the mask edge. When they must be identical, run `bun scripts/pixels.ts restore original.png edited.png mask.png out.png`. The original sets the size, so an edit made on a fitted copy comes back at full resolution.
- **Sketch on a copy.** Draw a red box, circle or arrow on a copy. Send the clean image first and the marked copy second, say what each mark means, and ask for the marks to be removed. Tested: a red box picked the right object and no red reached the cutout.

## Reference images

Send up to 14 images: 10 objects and 4 characters keep their look. Label each by role ("Image 1 is the model. Images 2 to 6 are garments.") and say what not to copy ("not their white backgrounds").

- Tested at 2K and `medium`: one model photo and five garment photos gave a dressed model with the face, hair, a houndstooth pattern and buttons kept, in 39 seconds for $0.08. The open jacket covered part of the word on the chest and the bag hung edge-on, so that image cannot show whether their text held. The `high` run showed the bag's word in full.
- A video is an input too: a YouTube URL in a `video` part. Tested: one clip counted 44,870 input tokens, about $0.07.
- Tested: two pose changes by `previous_interaction_id`, one of them from behind, kept the person and every garment, with both words readable.
- The cut of a garment is read, not copied: full-length trousers came back cropped. Say the length and fit in words.
- To swap one garment later, use a hard mask with the new garment as a third image. `references/recipes.md` has both flows.

## Layers and cutouts

**Layers.** One call splits an image into 3 to 6 full-canvas PNGs. The first is the background with the holes filled in; the rest are transparent layers at their original position.

- Leave `background` unset. `transparent` would make the background layer transparent too.
- Set `mime_type: 'image/png'` and the source `aspect_ratio`.
- Name every layer and what it holds; an item you do not name stays in the background. Use the wording of Google's doc: "keeping every element at its EXACT original pixel coordinates and scale (do not re-center, enlarge, or crop any layer)". Ask for hidden parts to be rebuilt.
- Set `thinking_level: 'high'` for a crowded image. Google's guide says lower settings can return enlarged, centred cutouts.
- Tested on one simple photo of four objects: 13 of 13 four-layer splits came back aligned, at `medium` and at `high`.
- Every layer is redrawn, not copied. Tested: in the background layer, 3% of the pixels nothing covered moved by more than 20 out of 255, and a book that lay under another object's shadow came back without the shadow. When the picture must match the source, keep the source and use layer 0 only under the foreground; `references/layers-masks-svg.md` shows how.

**Cutouts.** Describe one object and set `background: 'transparent'`. Say whether it stays "at its original canvas position and scale" or is centred with even transparent margins. Call out gaps inside the object: "keep the space inside the handle transparent".

- Tested: 2 of 17 cutout calls returned an object enlarged and moved, one in a three-object call at `high` and one in a single-object call at `minimal`.
- This skill's rule: check alignment before you composite. `bun scripts/pixels.ts layers source.png layer0.png layer1.png …` prints each bounding box and how far the rebuilt image is from the source.

## Layered SVG

Set `generation_config.image_config.task` to `svg_layering`. The answer holds an `image/svg+xml` block and a flat PNG preview; pick them by `mime_type`. `references/layers-masks-svg.md` has the request.

- It is single-turn and takes no tools. `previous_interaction_id` returns `Multi-turn requests are not supported when image_config.task is SVG_LAYERING.`
- Say "layered" and "editable text" in the prompt. Quote each text string and give its role, font and HEX colour. End with "No other text."
- Tested structure: `<g id="layer-…">` groups, live `<text>` with the named font, and the pictures as base64 `<image>` elements. The pictures are raster, not paths. A 1K card was 2 to 2.9 MB.
- The layout of the file changes between runs. Tested: one run put the text in the layer groups with `<tspan>` lines; another kept it in `<defs>` and placed it with `<use>`. `bun scripts/svg.ts info file.svg` lists the layers, the text and the fonts whatever the layout.
- Tested: fonts arrive as a Google Fonts `@import`, and an SVG shown through `<img>` or a CSS background cannot load outside files, so the text falls back to a system font there. `bun scripts/svg.ts embed in.svg out.svg` writes the fonts into the file; it added 55 to 112 KB and the text then rendered in the right font.
- Name web fonts. A proprietary font falls back to the closest match.
- Converting an existing image is a rebuild, not a trace: expect the layout redrawn.

## Upscale

Set `image_config.task` to `upscale` and `image_size` to `2K` (the default here), `4K` or `8K`. `references/layers-masks-svg.md` has the request and the chain to 8K.

- Images only, 1 to 14 of them, or `previous_interaction_id` with no input. One upscaled image comes back per input.
- No text and no `aspect_ratio`. Tested: text returns `Request contains an invalid argument.` with no reason given; `aspect_ratio` returns a message that names it.
- The result is 2 or 4 times the input on each side, not the size in the table. Tested: 1152x864 became 2304x1728 at `2K`.
- `8K` needs a 2K input. Tested: 1K to 8K fails with the same bare message. Go 1K to 2K, then 2K to 8K.
- A transparent PNG keeps its alpha. Tested: ask for PNG and leave `background` unset; `background: 'transparent'` is rejected here.
- `thinking_level` and tools do nothing here.
- Tested: 2K to 8K took 31 seconds and returned a 9216x6912 JPEG of 32.5 MB. A PNG at 8K can reach tens of megabytes; ask for JPEG unless you need alpha.

## Text, colour and fonts

`references/prompting.md` has the prompt formulas and worked examples.

- Put the exact words in quotes and say where they go. Write the copy first, then ask for the image.
- Name the font, or send a specimen image and say "match the type in image 2".
- Give colours as HEX. Tested: on a lit 3D object the hue lands and the shading moves the value (asked for `#E63946`, the brightest pixels came back near `#BF3540`). Flat graphics hold a HEX better. Sample the result when it matters.
- To translate text inside an image, quote every translated string and add a keep clause.
- Tested: Portuguese accents rendered correctly in an image and in SVG text.

## Grounding

Add the `google_search` tool. `web_search` brings facts; `image_search` brings pictures of a real place or object. Ask the model to "Search for …, then design …".

- Tested: asked for a population chart, the model searched for the 2022 census and drew its figures. This skill did not check them against the source. Check dates, figures and names before you publish.
- The answer adds `google_search_call` and `google_search_result` steps. With image search you must show the `search_suggestions` HTML from the result step.
- Grounding does not use web images of real people. It is not available with `upscale` or `svg_layering`.
- After a free monthly allowance, search costs $14 per 1,000 queries, and one request can run several.

## Perception maps

The same call returns a depth map, a surface-normal map or segmentation masks as a picture you decode. There is no special flag: the prompt states the colour code. Always ask for `image/png`. Read `references/perception.md` for the prompts, the decoding rules and the accuracy limits. `scripts/maps.ts` decodes depth, normals, palette masks and instance masks. Start at `minimal` thinking for depth and `medium` for normals; crowded instance masks can need `high`.

## Scripts

All run with Bun alone, with nothing to install. Tested with Bun 1.4.4. Run `pixels.ts` or `maps.ts` with no command for their arguments. Each prints JSON; boxes are `[x0, y0, x1, y1]` in pixels.

- `scripts/nb3.ts` sends one request and saves every image in order as `<out>-0.<ext>`, `<out>-1.<ext>` and so on, with the extension taken from the type returned: `bun scripts/nb3.ts --prompt "…" --background transparent --aspect 1:1 --out out/icon`. `--help` lists the flags; `--dry-run` prints the request. `--task svg` asks for a layered SVG. It refuses the common bad combinations before it sends, reads the key from `GEMINI_API_KEY` (or `--key-env NAME`), and prints the interaction id, tokens, search queries and an estimated token cost.
- `scripts/pixels.ts` checks and prepares assets: `alpha`, `clean`, `fit`, `layers`, `diff`, `restore`, `mask`, `cut`, `slice`, `sprites`. It reads PNG, JPEG or WebP and applies EXIF rotation.
- `scripts/maps.ts` decodes perception maps: `depth`, `normals`, `palette`, `instances`. `--probe x,y` reads one pixel and can be repeated.
- `scripts/svg.ts` works on a layered SVG: `info` and `embed`.
- `scripts/image.ts` is the code `pixels.ts`, `maps.ts` and `svg.ts` share. It is not a command.

## Pitfalls

- Do not read `output_image` for layers, cutouts or SVG. It is the last image only.
- Do not leave the API version at the SDK default. Set `v1beta`.
- Do not leave `aspect_ratio` unset for a text prompt. The model picks the shape.
- Do not count on `seed` to repeat an image. Tested: the same prompt and seed gave two different images.
- Do not set `background: 'transparent'` on a layer split or an upscale.
- Do not composite layers or cutouts without checking their position.
- Do not trust a hard mask to hold unmasked pixels byte for byte, or to hold an object bigger than the mask. Grow the mask, then restore.
- Do not send a camera photo as a mask base. Fit it to the 2K tier first.
- Do not send text or `aspect_ratio` with `upscale`, and do not jump from 1K to 8K.
- Do not treat a layered SVG as vector art, and do not ship it in an `<img>` before you embed its fonts.
- Do not write "white background" or "checkerboard" when you want transparency.
- Do not ask for `image_size: '512'`. Tested: the API accepts it and returns a 1K image, billed as 1K.
- Do not send `person_generation`, `prominent_people` or Interactions field names to the wrong API. The first two exist only on Google Cloud; `generateContent` and Batch use other names.
- Do not read a depth map as a measurement. Its shape is good; its metres are rough.
- Do not try to remove the watermark. Every image carries SynthID and C2PA credentials.

## Files

- `references/api.md`: read when you need a field, a size in pixels, a limit, an error message, the job mode, prices or the Cloud differences.
- `references/generate-content.md`: read when the code calls `generateContent`, or before you build a Batch job.
- `references/prompting.md`: read before you write a prompt for a new image, an edit, text in an image or a brand asset, and when a result has a fault to fix.
- `references/layers-masks-svg.md`: read before you build a mask edit, a layer split, a cutout pipeline, a layered SVG or an upscale chain.
- `references/recipes.md`: read before you build a try-on, a garment swap, an edit of a camera photo, a sprite sheet, or a cutout, normals and depth in one image.
- `references/perception.md`: read before you ask for depth, normals or segmentation maps, or decode one.
- `references/sources.md`: read when you need the page or the test behind a claim.
- `scripts/`: the five files listed under "Scripts".
