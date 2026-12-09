# Prompting

How to write prompts for Nano Banana 3. The formulas and rules come from Google's prompting guide and the Gemini image docs; the example prompts are this skill's own unless a line says otherwise. "Tested" means run by this skill on 2026-12-09. Sources are in `sources.md`.

## Four habits

1. End every edit with a keep clause.
2. Point at one thing: by position, by image number, or by a coloured mark.
3. Use the mode built for the job (transparent, layers, SVG, upscale) and say the same thing in the text.
4. Branch variants from an approved image, and upscale last.

## A new image

Write a scene in sentences, not a list of keywords.

```text
[subject] + [action] + [place and context] + [composition] + [style and specs]
```

```text
A matte black ceramic pour-over kettle on a pale oak counter, steam rising from the spout, in soft morning window light. Low angle, kettle in the left third, clean wall on the right for copy. Product photograph, 50mm lens, shallow depth of field.
```

- **Say what the image is for.** "A logo for a minimalist skincare brand" gives more than "a logo".
- **Be specific.** "Ornate elven plate armour etched with silver leaf, high collar, falcon-wing pauldrons" beats "fantasy armour".
- **Frame it like a photographer.** Name the shot (wide, macro, low angle), the lens (24mm wide, 50mm normal, 85mm portrait, 105mm on medium format), the light and where the subject sits in the frame.
- **Describe what you want, not what you do not.** "An empty street with no sign of traffic" works better than "no cars". Keep negatives for clean exclusions: "no logos, no extra text", "no cast shadow".
- **Break a complex scene into steps.** "First a misty forest at dawn. Then a mossy stone altar in the foreground. Finally a glowing sword on the altar."
- **Change the lens or the medium one at a time.** Start from an approved anchor image. A lens and a film stock set the photograph; "risograph print" or "gouache" sets the medium.

For people that look real, give the film and the faults: "medium-format film, natural window light, visible skin pores, natural fabric weave and creases. Avoid: airbrushed skin, HDR, CGI sheen, stock-photo posing."

## Templates by job

Short forms from the Gemini docs. Fill the brackets.

| Job | Template |
| --- | --- |
| Photo | A photorealistic [shot type] of [subject] in [setting]. [Light]. Shot from [angle] with [lens]. |
| Sticker or illustration | A [style] of [subject doing something]. The design has [outlines, shading] and [palette]. |
| Logo or text graphic | Create a [image type] for [brand] with the text "[exact text]" in [font style]. The design is [style], in [colours]. |
| Product shot | A studio-lit product photograph of [product] on [surface]. The light is [setup] to [purpose]. The angle is [angle] to show [feature]. Sharp focus on [detail]. |
| Space for copy | A minimalist composition with one [subject] in the [corner] of the frame. The background is a wide empty [colour] field. |
| Add or remove | Using the provided image of [subject], [add / remove / change] [element]. Make the change [how it should fit in]. |
| Change one thing | Using the provided image, change only the [element] to [new element]. Keep everything else exactly the same, with the original style, light and composition. |
| Style transfer | Turn the provided photo of [subject] into [style]. Keep the composition; render it with [style traits]. |
| Combine images | Take the [element from image 1] and put it on the [element from image 2]. The final image is [scene]. |
| Keep a face or logo exact | Using the provided images, place [element from image 2] onto [element from image 1]. The features of [element from image 1] stay completely unchanged. |
| Sketch to finished | Turn this rough [medium] sketch of [subject] into a [style] photo. Keep [features] from the sketch and add [materials]. |
| Same character, new view | A studio portrait of [this person] against [background], [facing direction]. |

## Edits

```text
[change] + [target] + [material and colour] + [keep clause]
```

```text
Reupholster the grey armchair by the window in forest-green velvet (#1F5A3D) and swap the round rug for a flat-woven jute one. Keep the lamp, the bookshelf, the daylight and the camera angle identical. Change nothing else.
```

- One clear change per turn. End every turn with the keep clause, in full.
- Name the target so it cannot be mistaken: "the mug in the centre", "the second bottle from the left", "the object in the red circle".
- When an edit drifts, add to the keep clause. If it still drifts, mark the area or use a hard mask.

**Sketch on a copy.**

```text
[marked image] + [what each coloured mark means] + [remove all marks] + [keep clause]
```

```text
Image 1 is the clean photo. Image 2 is the same photo with marks. Move the chair inside the dashed blue circle to where the blue arrow points. Replace the object circled in red with a tall floor lamp. Remove all drawn marks and match the room's daylight and shadows. Change nothing else.
```

**Hard mask.**

```text
[base image] + [same-size mask] + [optional product reference] + [what fills the white area] + [keep clause]
```

```text
Replace only the masked jeans with the black pleated skirt from image 3. Keep the coat, the pose and the steps locked.
```

Add the small details the masked area should carry (stitching, a pattern, how light falls on it). The mask fixes where; the prompt still has to say what. A skirt is wider than jeans: grow the mask to the new object's shape first (`recipes.md`).

## Reference images

- Say what each image is: "Image 1 is the model. Images 2 to 5 are the garments. Image 6 is the style guide."
- Say what to take and what to leave: "Use only the jacket from image 3, not its background."
- Up to 4 characters and 10 objects hold their look in one request.
- For a turnaround, ask one view per call: "in profile looking right", "from behind".
- State the cut of a garment in words (length, fit, how it is worn). Tested: the model kept logos, patterns and text from garment photos and changed a trouser length. `recipes.md` has the full try-on prompt.

## Text in the image

- Quote every string and give its place and role: `Headline at the top: "Promoção de Verão". Subline beneath: "Até 50% de desconto".`
- Close with "No other text." Stray labels are the usual fault.
- Name the font, or point at a specimen: "Re-set only the headline to match the slab serif in image 2, same height and colour."
- Use `2K` for dense copy and small type. Use `high` thinking for dense layouts and for copy on curved or crumpled surfaces.
- Write the copy before you ask for the image. Do not ask the model to invent the words and draw them in one step.
- To localise: quote each translated string against the original, then a keep clause for layout, colours and photo.

## Colour and brand

- Give HEX values, and say which element takes which: "can body in satin #E2F13B, text in cobalt #1626C7, lid left bare aluminium".
- Tested: a HEX on a lit 3D surface sets the hue; highlights and shadow shift the value. Check flat brand colours by sampling pixels.
- For packaging, start from an evenly lit blank product shot plus your flat label graphic, and describe how the surface behaves: "the label wraps the can and bends under the droplets", "every letter creases across the crushed metal".
- For a family of variants, make one master, approve it, then branch: "Same can, Tart Cherry edition in #E62429."

## Transparent assets

```text
[subject or sticker] + [isolated on a transparent background] + [border, margin, edges] + [reconstruction or alignment rule]
```

```text
Die-cut matte vinyl sticker of a round badge in cobalt #1626C7 and white, reading "99.99% UPTIME", with a thick even white die-cut contour. Crisp edges, generous margin on all sides, isolated on a transparent background. No cast shadow.
```

Do not name a background colour or a checkerboard. For a cutout from a photo, say what to rebuild: "reconstruct the hidden part of the sleeve, crisp edges, no cast shadow".

Say how the shadow goes: "no cast shadow" or "a soft, semi-transparent contact shadow". Call out gaps inside the object: "keep the space inside the handle transparent".

## Layers

```text
[decompose this image] + [clean inpainted background] + [each named layer] + [rebuild hidden parts] + [keep positions]
```

```text
Decompose this 16:9 poster into 4 separate full-canvas registered layers, keeping every element at its EXACT original pixel coordinates and scale (do not re-center, enlarge, or crop any layer): (1) the clean, fully inpainted wall with the window shadow, with the shoe and all text removed, (2) only the headline "MOTION", with the letters hidden behind the shoe restored, on a transparent background, (3) only the running shoe on a transparent background, (4) only the small corner text on a transparent background.
```

Name each object or depth plane. Group small props into one layer. For parallax, name planes from far to near, as Google's parallax example does. An item you do not name stays baked into the background.

## Layered SVG

```text
[layered design and format] + [each quoted string and its role] + [font and HEX colours] + [the picture] + [no other text]
```

```text
A layered 4:5 promo card for a coffee shop with editable text layers. Headline in bold Montserrat, cream #FAF5EE: "Promoção de Verão". Subline beneath in Inter, #F2C14E: "Até 50% de desconto em cafés gelados". Dark espresso-brown #2B1B12 background with a clean illustration of an iced coffee glass on the right. No other text.
```

To convert a flat design, which the guide calls a structured rebuild, not a pixel trace: "Rebuild this slide as a layered SVG with live editable text for the headline, the stat and the labels, and keep the photograph on its own layer."

## Grounding

```text
[source] + [what to pull from it] + [visual format]
```

```text
Search for the current population of the five largest cities in Brazil, then design a clean 16:9 bar chart titled "As 5 maiores cidades do Brasil" with each city and its population. White background, #1A73E8 bars, #1F1F1F text. No other text.
```

The same shape works for a video: "Draw the three main steps shown in this video as a 16:9 slide in #1A73E8 and #1F1F1F." Google's prompting guide also names PDFs as input; the model page lists text, image and video only, and this skill did not test a PDF.

## Fixes

| Fault | Fix |
| --- | --- |
| The edit changed things it should not | Longer keep clause; then mark the area or use a hard mask |
| A shadow or reflection of the old object remains | Grow the mask to cover it |
| A layer came back enlarged or centred | Add Google's sentence, "keeping every element at its EXACT original pixel coordinates and scale", use `high` thinking, match `aspect_ratio` |
| White or dark fringe on a transparent asset | Remove any background colour from the prompt |
| Grey squares painted into the image | Remove the word "checkerboard" |
| People look plastic | Describe skin texture, fabric and how the light bounces; add the "Avoid:" line |
| Odd glow or a light with no source | Name every light source |
| Extra words or labels | Quote all text and end with "No other text." |
| Wrong letters in long copy | `2K`, `high` thinking, copy written first |
| Detail lost after many turns | Go back to the approved image and branch |
| The wrong one of several similar objects | Send a marked copy as image 2 |
