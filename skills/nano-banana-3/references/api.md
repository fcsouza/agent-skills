# API reference

Fields, sizes, limits, errors and prices for `gemini-nano-banana-3` on the Gemini Interactions API. "Tested" means run by this skill on 2026-12-09. Sources are in `sources.md`.

## Model

| | |
| --- | --- |
| Model code | `gemini-nano-banana-3` (listed as stable; the page shows no other alias) |
| Inputs | text, image, video |
| Outputs | image, text |
| Input token limit | 131,072 |
| Output token limit | 65,536 |
| Supported | thinking, Google Search grounding, Batch API |
| Not supported | audio generation, file search, function calling, structured outputs, code execution, context caching, URL context, Maps grounding, Live API, Flex and Priority inference |
| Free tier | none |

Google recommends it for new projects. The older image models stay available: `gemini-nano-banana-2.1` and `gemini-3.1-flash-image` (flat images up to 4K), `gemini-3.1-flash-lite-image` (fastest and cheapest, 1K), `gemini-3-pro-image` (interleaved text and images), `gemini-2.5-flash-image` (legacy, shut down on 2027-03-15). Transparency, layers, cutouts, masks, SVG, 8K and perception maps exist only on Nano Banana 3.

## Endpoint and clients

```http
POST https://generativelanguage.googleapis.com/v1beta/interactions
x-goog-api-key: <key>
Content-Type: application/json
```

- Doc samples add `Api-Revision: 2026-05-20`. Tested: the request works without it.
- `GET /v1beta/interactions/{id}` reads a stored interaction. The stored copy adds a `user_input` step.
- JavaScript: `new GoogleGenAI({ httpOptions: { apiVersion: 'v1beta', timeout: 300_000 } })`, then `ai.interactions.create(...)` and `ai.interactions.get(id)`.
- Python: `genai.Client(http_options={"api_version": "v1beta", "timeout": 300_000})`, then `client.interactions.create(...)`.
- The SDK reads `GEMINI_API_KEY`. In Node, `GOOGLE_GENAI_API_VERSION=beta` also selects `v1beta`.
- SDK 3.8.0 (2026-12-08) added `ImageConfig.background`, `ImageConfig.task`, `Part.image_metadata`, and the image config, metadata and citation fields of the Interactions API. An older SDK lacks the types.

## Request fields

### `input`

A string, or a list of parts:

```json
[
  { "type": "image", "mime_type": "image/png", "data": "<base64>" },
  { "type": "image", "mime_type": "image/png", "data": "<base64>",
    "annotations": [{ "type": "image_metadata", "reference_type": "mask" }] },
  { "type": "video", "uri": "https://www.youtube.com/watch?v=…", "mime_type": "video/mp4" },
  { "type": "text", "text": "…" }
]
```

- Image MIME types in the SDK: `image/png`, `image/jpeg`, `image/webp`, `image/heic`, `image/heif`, `image/gif`, `image/bmp`, `image/tiff`. Google's prompting guide lists the first five.
- `reference_type` is `base_image` or `mask`. At most one of each per turn; a `base_image` needs a `mask` in the same turn. Other images in that turn may go untagged.
- Up to 14 reference images: up to 10 objects kept with high fidelity and up to 4 characters kept consistent.
- Video is a public YouTube URL or a Files API upload. Audio input is not supported. Tested: a YouTube URL in a `video` part with a text part returned an image in 33 seconds; the clip counted 44,870 input tokens. On Google Cloud, the guide also takes a Cloud Storage URI or inline base64 for video, and `gs://` URIs for images.
- Google's cookbook caps an inline image at 15 MB and falls back to JPEG above that.

### `response_format`

One object, or a list that adds `{ "type": "text" }` to allow a text answer.

| Field | Values |
| --- | --- |
| `type` | `image` |
| `mime_type` | `image/png`, `image/jpeg` |
| `aspect_ratio` | `1:1`, `2:3`, `3:2`, `3:4`, `4:3`, `4:5`, `5:4`, `9:16`, `16:9`, `21:9`, `1:8`, `8:1`, `1:4`, `4:1` |
| `image_size` | `1K`, `2K`, `4K`, `8K` |
| `background` | `auto`, `transparent`, `opaque` |
| `delivery` | `inline`, `uri` (Cloud only, with `gcs_uri`) |

How `background` and `mime_type` combine:

| `background` | Result | Default MIME | Allowed MIME |
| --- | --- | --- | --- |
| `auto` | the model picks from the prompt and the input's alpha | PNG if transparent, JPEG if opaque | PNG, JPEG |
| `transparent` | RGBA PNG | PNG | PNG only |
| `opaque` | opaque, even from an RGBA input | JPEG | PNG, JPEG |

With `mime_type` unset, an opaque input and no request for transparency, the output is JPEG.

### `generation_config`

| Field | Values | Notes |
| --- | --- | --- |
| `thinking_level` | `minimal`, `medium`, `high` | Default `medium`. Thinking cannot be turned off. |
| `image_config.task` | `upscale`, `svg_layering` | |
| `image_config.image_size` | pixels as `WxH` | Tested with `1536x768` and `1600x400`: exact size returned. |
| `image_config.person_generation` | `allow_all`, `allow_adult`, `allow_none` | Google Cloud only; tested there with `allow_adult` and `allow_none`. Tested on the Gemini API: HTTP 400, "not available on the Gemini API but it is available on the Gemini Enterprise Agent Platform". |
| `image_config.prominent_people` | `allow`, `block` | Google Cloud only; the same error here. The SDK types say `person_generation` wins when both are set. |
| `seed` | integer | Accepted. Tested: the same prompt and seed gave two different images (mean difference 9.7 out of 255). |
| `thinking_summaries` | `auto`, `none` | Accepted (tested), but the `thought` steps held only a signature on the Developer API. |

Rejected or useless: `max_output_tokens` (400), `thinking_level: "low"` (400), `temperature` and `top_p` (deprecated; they act on the text model only).

### Top level

| Field | Notes |
| --- | --- |
| `previous_interaction_id` | Keeps inputs and outputs only. The docs name `tools`, `system_instruction` and `generation_config` as per request. This skill's rule: send `response_format` again too. Tested: a follow-up with no `response_format`, after a transparent PNG, still returned a transparent PNG. This skill's reading, from one run: `auto` followed the input's alpha. An opaque follow-up was not tested. Each turn bills the history again as input. |
| `store` | Default `true`. `false` returns no `id` (tested) and cannot be used with `background` or a follow-up turn. |
| `background` | `true` returns at once with `status: "in_progress"`; poll `GET /interactions/{id}`. Tested. |
| `tools` | `[{ "type": "google_search", "search_types": ["web_search", "image_search"] }]`. Web search is the default type. |
| `safety_settings` | `[{ "type": "harassment", "threshold": "block_only_high" }]`. Types on the Gemini API: `hate_speech`, `dangerous_content`, `harassment`, `sexually_explicit`, `jailbreak`; the `image_*` types are Cloud only (tested: 400). Thresholds in the SDK types: `block_low_and_above`, `block_medium_and_above`, `block_only_high`, `block_none`, `off`. |
| `response_modalities` | Deprecated in the SDK 3.8.0 types. Google's SVG samples still send `["text", "image"]`; tested, SVG works with it. |

Retention: 55 days on the paid tier, and you can shorten it to 7, 14 or 28 in AI Studio. Delete an interaction with the `delete` method.

## Response

```json
{
  "id": "v1_…",
  "status": "completed",
  "model": "gemini-nano-banana-3",
  "steps": [
    { "type": "thought", "signature": "…" },
    { "type": "model_output", "content": [{ "type": "image", "mime_type": "image/png", "data": "<base64>" }] }
  ],
  "usage": {
    "total_tokens": 1396,
    "total_input_tokens": 37,
    "input_tokens_by_modality": [{ "modality": "text", "tokens": 37 }],
    "total_output_tokens": 1120,
    "output_tokens_by_modality": [{ "modality": "image", "tokens": 1120 }],
    "total_thought_tokens": 239,
    "total_tool_use_tokens": 0,
    "total_cached_tokens": 0
  }
}
```

- That shape is the tested REST body. It also carries `created`, `updated`, `object` and `service_tier`.
- Statuses in the SDK types: `queued`, `in_progress`, `completed`, `failed`, `cancelled`, `incomplete`, `requires_action`, `requires_continuation`, `budget_exceeded`, `idle`.
- A multi-image answer puts each image in its own `model_output` step, with a `thought` step before each (tested with layers and cutouts). Read them in order.
- `output_tokens_by_modality` listed image tokens only (tested). `total_output_tokens` leaves thinking out. A text answer showed up only as the gap between the two: 4 tokens for "Nothing to segment." In the one layered SVG response saved, the total was 4,752, the image tokens were 2,240 (two images), and 2,512 tokens were listed under no modality. `nb3.ts` counts that gap as text.
- A search answer adds `usage.grounding_tool_count`, such as `[{"type":"google_search","count":2}]`: the number of queries billed.
- A search answer adds `{ "type": "google_search_call", "arguments": { "queries": […] }, "search_type": "web_search" }` and `{ "type": "google_search_result", "result": [{ "search_suggestions": "<html>" }] }`. Text blocks can carry `url_citation` annotations.
- The docs say the model draws up to two interim "thought images", which are not billed.

## Sizes

Tiers are set by pixel area, so every ratio in a tier costs the same.

| Ratio | 1K | 2K | 4K | 8K |
| --- | --- | --- | --- | --- |
| 1:1 | 1024x1024 | 2048x2048 | 4096x4096 | 8192x8192 |
| 2:3 | 832x1248 | 1664x2496 | 3328x4992 | 6656x9984 |
| 3:2 | 1248x832 | 2496x1664 | 4992x3328 | 9984x6656 |
| 3:4 | 864x1152 | 1752x2336 | 3504x4672 | 7008x9344 |
| 4:3 | 1152x864 | 2336x1752 | 4672x3504 | 9344x7008 |
| 4:5 | 895x1120 | 1817x2272 | 3634x4544 | 7268x9088 |
| 5:4 | 1120x895 | 2272x1817 | 4544x3634 | 9088x7268 |
| 9:16 | 756x1344 | 1530x2720 | 3060x5440 | 6120x10880 |
| 16:9 | 1344x756 | 2720x1530 | 5440x3060 | 10880x6120 |
| 21:9 | 1493x640 | 3061x1312 | 6122x2624 | 12244x5248 |
| 1:4 | 512x2048 | 1024x4096 | 2048x8192 | 4096x16384 |
| 4:1 | 2048x512 | 4096x1024 | 8192x2048 | 16384x4096 |
| 1:8 | 352x2816 | 704x5632 | 1408x11264 | 2816x22528 |
| 8:1 | 2816x352 | 5632x704 | 11264x1408 | 22528x2816 |
| Output tokens | 1,120 | 1,680 | 3,780 | 11,340 |

With `aspect_ratio` unset, an edit matches its input image. For a text prompt the image-generation doc says 1:1 and the Cloud guide says the model decides from the prompt; tested, two icon prompts came back 1344x756 (16:9) and one 1024x1024. Upscale does not use this table: it returns 2 or 4 times the input on each side.

The launch post calls 1K and 2K native output and 4K and 8K upscaled. Tested: a 1536x768 pixel request billed 1,680 tokens (the 2K tier) and a 1600x400 request billed 1,120.

## Errors

Tested bodies, all HTTP 400, with `"code": "invalid_request"` unless the row says otherwise. The docs call these `400 INVALID_ARGUMENT`.

| Cause | Message |
| --- | --- |
| `background: "transparent"` with JPEG | `Transparent image generation requires output MIME type 'image/png'.` |
| `thinking_level: "low"` | `Thinking level THINKING_LEVEL_LOW is not supported for this model. Please retry with other thinking level.` |
| `image_size: "1k"` | `The value '1k' is not supported for 'response_format.image_size'. Supported values: '512', '1K', '2K', '4K', '8K'.` |
| `aspect_ratio: "2:1"` | `The value '2:1' is not supported for 'response_format.aspect_ratio'. Supported values: …` |
| `max_output_tokens` | `max_output_tokens is not supported for this model.` |
| JPEG mask | `Mask image must be encoded as lossless PNG (image/png).` |
| `svg_layering` with `previous_interaction_id` | `Multi-turn requests are not supported when image_config.task is SVG_LAYERING.` |
| `upscale` with a text part | `Request contains an invalid argument.` |
| `upscale` with `aspect_ratio` | `aspect_ratio is not supported for upsampling; the output keeps the input image's aspect ratio.` |
| `upscale` from 1K to 8K | `Request contains an invalid argument.` |
| `background` on `v1` | `The field 'background' at 'response_format' is only available in v1beta. Change your version to v1beta to use this …` |
| `delivery: "uri"` on the Developer API | `Image delivery mode is not supported.` |
| A prompt the policy blocks | `Request blocked due to prohibited content guidelines. Please modify your input and retry.` with code `prohibited_content` |
| `person_generation` or `prominent_people` | `The parameter 'person_generation' at 'generation_config.image_config' is not available on the Gemini API but it is available on the Gemini Enterprise Agent Platform.` The message names the parameter you sent. |
| `upscale` with `background: "transparent"` | `Transparent image generation is not supported by this model.` |
| A hard-mask base over the 2K tier | `Request contains an invalid argument.` |
| A mask whose size differs from the base | `Request contains an invalid argument.` |
| On Google Cloud, an image stopped by `person_generation`, `prominent_people` or an `image_*` safety setting | code `image_safety`: `Unable to show the generated image. Your current … setting filtered …`. The message names `PersonGeneration`, `ProminentPeople` or the safety setting, whichever stopped the image. |
| On Google Cloud, `delivery: "uri"` with no `gcs_uri` | `gcs_uri is required when image delivery mode is URI.` |

A key that is not valid also returns HTTP 400, in another shape: a one-item list holding `{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT"}}`.

`'512'` is in the size list, and the docs say Nano Banana 3 does not support it. Tested: the request succeeded, returned a 1344x756 image and billed 1,120 tokens.

This skill's rule: retry only on 429 and 5xx. A 400 will fail the same way again.

## Long jobs

- **Background job.** Send `"background": true`. Tested: the call returned in 2 seconds with `in_progress`, and a `GET` a moment later returned `completed` with the steps. Use it when a proxy or serverless limit is shorter than the request.
- **Batch API.** Half price, with a 24 hour target, for every mode on the image-generation page. Batch takes `generateContent` requests only. Tested: two requests finished in 2 minutes 26 seconds. `generate-content.md` has the request and the result shape.

## Prices

Standard tier, USD per million tokens, read on 2026-12-09. Batch is half.

| | Standard | Batch |
| --- | --- | --- |
| Input (text, image, video) | $1.50 | $0.75 |
| Output text and thinking | $7.50 | $3.75 |
| Output images | $30.00 | $15.00 |

- Search grounding: 5,000 free queries a month shared across Gemini 3 and newer models, then $14 per 1,000, capped at 1,500 a day. One request can run several queries. Search results are not billed as input.
- Layered SVG bills at the same text and image rates.
- Upscale: the docs say each input image costs 1,120 input tokens and the output bills at the tier of the size actually returned. Tested: `usage` reported 1 to 17 input tokens and the full output tier.

Tested runs, at 1K unless the row gives a size, to size a budget:

| Call | Thinking | Seconds | Image tokens | Thought tokens |
| --- | --- | --- | --- | --- |
| Icon or sticker, transparent | minimal | 6 to 14 | 1,120 | 150 to 320 |
| Photo scene | medium | 12 | 1,120 | 1,083 |
| Edit by turn | medium | 10 | 1,120 | 519 |
| Hard-mask edit | minimal or medium | 12 to 20 | 1,120 | 400 to 1,000 |
| Two reference images | medium | 13 | 1,120 | 869 |
| Six images in, a 2K try-on out | medium | 39 | 1,680 | 2,650 |
| The same try-on | high | 56 | 1,680 | 5,597 |
| Pose change by turn after it, 2K | medium | 24 to 40 | 1,680 | 713 to 1,717 |
| Sprite sheet, 2048x1024, transparent | medium | 43 | 1,680 | 3,731 |
| Palette segmentation map | medium | 53 | 1,120 | 5,564 |
| Three maps in one 3456x864 image | high | 56 | 1,680 | 8,906 |
| Video in, 1K image out | minimal | 33 | 1,120 | 413 |
| Web-grounded chart | medium | 21 | 1,120 | 3,080 |
| 3 cutouts in one call | high | 26 to 59 | 3,360 | 2,577 to 6,939 |
| 3 cutouts in one call | medium | 20 to 49 | 3,360 | 1,057 to 3,603 |
| 4-layer split | high | 32 to 60 | 4,480 | 3,183 to 6,249 |
| 4-layer split | medium | 28 to 35 | 4,480 | 1,746 to 2,642 |
| Layered SVG | medium | 24 to 41 | 4,752 output in all (one run) | 2,391 to 4,275 |
| Depth map | minimal | 12 | 1,120 | 707 |
| Depth map | high | 58 | 1,120 | 10,362 |
| Normal map | medium | 42 | 1,120 | 6,983 |
| Upscale 1K to 2K | none | 5 to 16 | 1,680 | 0 |
| Upscale 2K to 8K | none | 31 | 11,340 | 0 |

Some runs also billed output text tokens with no text part in the answer: 1,822 on the palette map and 1,180 on the three-map image. Leave room for them in a budget.

## Gemini for business (Google Cloud)

Same model code and the same request body. The Cloud guide sets the client up in Python: `genai.Client(enterprise=True, project=PROJECT_ID, location="global")`, in a Google Cloud project with the API enabled.

Tested on 2026-12-09 in a project with `aiplatform.googleapis.com` enabled, signed in through Application Default Credentials (`gcloud auth application-default login`):

```ts
import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({ enterprise: true, project: process.env.GOOGLE_CLOUD_PROJECT, location: 'global' });
const result = await ai.interactions.create({ model: 'gemini-nano-banana-3', input: '…', response_format: { type: 'image', mime_type: 'image/png' } });
```

Over REST the same body goes to `POST https://aiplatform.googleapis.com/v1beta1/projects/<project>/locations/global/interactions`, with `Authorization: Bearer <access token>` in place of the API key. A plain request also worked with `v1` in the path. A `minimal` 1K image took 5 to 10 seconds, in the range seen on the Gemini API. The first SDK call took 135 seconds and the repeat took 8.

What worked there as on the Gemini API: a transparent PNG, a follow-up by `previous_interaction_id`, an upscale that kept alpha, a layered SVG, Google Search grounding and a pixel size in `image_config.image_size`.

What only Cloud takes, tested:

- `image_config.person_generation`. `allow_adult` returned a portrait. `allow_none` with a portrait prompt returned HTTP 400 with `"code": "image_safety"`: `Unable to show the generated image. Your current PersonGeneration setting filtered the image. You will not be charged for blocked images.`
- `image_config.prominent_people: "block"` with a prompt naming a famous person returned the same error, naming `ProminentPeople`.
- A `safety_settings` entry of type `image_dangerous_content` was accepted, and a gory prompt returned `image_safety` with `Your current safety setting filtered out the generated image.`
- `generation_config.thinking_summaries: "auto"` put a `summary` list of text items on the thought step.
- An input image as a `gs://` URI in `uri`: the request counted 1,143 input tokens, 1,120 of them for the image.
- `response_format.delivery: "uri"` with `gcs_uri: "gs://bucket/prefix"` writes the image to Cloud Storage. The image block then holds `uri` in place of `data`, such as `gs://bucket/prefix/image_<number>.jpeg`; the service names the file. Read the `uri` from the step; this delivery was not run through the SDK, so this skill cannot say what its `output_image` holds. Without `gcs_uri`: `gcs_uri is required when image delivery mode is URI.`
- An 8K upscale sent straight to the bucket: a 2K image given by its `gs://` URI came back as a 9344x7008 JPEG of 22.9 MB in 28 seconds. The answer carried only the URI.
- A video as a `gs://` URI in a `video` part: the request counted 472 input tokens, 420 of them for a 6 second clip, and the image came back in 9 seconds.
- The bucket was in the same project and the caller could write to it. No extra permission was set.

From the Cloud guide, not tested by this skill:

- Video as inline base64.
- A bucket in another project, or one the caller cannot write to.
- Typed helper classes in Python (`interactions.ImageResponseFormat`, `interactions.ImageContent`, `interactions.ImageMetadata`, `interactions.GoogleSearch`).
- Its SVG sample puts `aspect_ratio` and `image_size` inside `generation_config.image_config`. This skill sent them in `response_format`, and that worked on both.
- Extra price options: Provisioned Throughput, Priority and Off-Peak pay-as-you-go, implicit context caching.

## `generateContent` names

The older API has the same features under other names. `generate-content.md` has the whole map, tested requests and the Batch shape.

| Interactions API | `generateContent` |
| --- | --- |
| `response_format.background` | `imageConfig.background` |
| `image_config.task: "upscale"` | `imageConfig.task: "UPSCALE"` |
| `image_config.task: "svg_layering"` | `imageConfig.task: "SVG_LAYERING"` |
| `annotations[].reference_type: "base_image"` | `Part.image_metadata.reference_type: "BASE_IMAGE"` |
| `annotations[].reference_type: "mask"` | `Part.image_metadata.reference_type: "MASK"` |

## Fixed behaviour

- Every image carries an invisible SynthID watermark and C2PA Content Credentials. There is no switch.
- Best-supported prompt languages: English, ar-EG, de-DE, es-MX, fr-FR, hi-IN, id-ID, it-IT, ja-JP, ko-KR, pt-BR, ru-RU, ua-UA, vi-VN, zh-CN.
- The model does not always return the number of images you ask for.
- You need the rights to any image you upload, and Google's Prohibited Use Policy applies to what you generate.
