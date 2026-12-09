# `generateContent` and Batch

Nano Banana 3 also answers on the older `generateContent` API, under other field names. Use this file when the code already calls `ai.models.generateContent`, and for every Batch job: Google's Batch page says Batch works only with `generateContent`. For new code that is not a batch, use the Interactions API in `SKILL.md`. "Tested" means run by this skill on 2026-12-09 over REST. Sources are in `sources.md`.

## The call

```http
POST https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3:generateContent
x-goog-api-key: <key>
Content-Type: application/json
```

```ts
import { writeFileSync } from 'node:fs';
import { Background, GoogleGenAI, ThinkingLevel } from '@google/genai';

const ai = new GoogleGenAI({ httpOptions: { apiVersion: 'v1beta', timeout: 300_000 } });

const response = await ai.models.generateContent({
  model: 'gemini-nano-banana-3',
  contents: 'Flat vector app icon of a teal anchor, crisp edges, isolated on a transparent background. No cast shadow.',
  config: {
    responseModalities: ['IMAGE'],
    thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
    imageConfig: { background: Background.TRANSPARENT, aspectRatio: '1:1', imageSize: '1K' },
  },
});

let index = 0;
for (const part of response.candidates?.[0]?.content?.parts ?? []) {
  // Parts marked thought are the model's drafts, not the answer.
  if (!part.thought && part.inlineData?.data) {
    const extension = part.inlineData.mimeType === 'image/png' ? 'png' : 'jpg';
    writeFileSync(`icon-${index++}.${extension}`, Buffer.from(part.inlineData.data, 'base64'));
  }
}
```

Tested with `@google/genai` 3.8.0: this sample ran and wrote a transparent PNG (the run's output was not kept). In TypeScript the SDK types these values as enums (`ThinkingLevel`, `Background`, and `ImageTask` for `task`); plain strings fail the typecheck. Over REST the fields of `config` sit under `generationConfig`, as strings.

## Field map

| Interactions API | `generateContent` (REST) |
| --- | --- |
| `input` string or parts | `contents: [{ parts: [...] }]` |
| `{type:'text', text}` | `{ text }` |
| `{type:'image', mime_type, data}` | `{ inlineData: { mimeType, data } }` |
| `annotations: [{type:'image_metadata', reference_type:'base_image'}]` | `imageMetadata: { referenceType: 'BASE_IMAGE' }` beside `inlineData` |
| `reference_type: 'mask'` | `referenceType: 'MASK'` |
| `response_format: {type:'image'}` or with `{type:'text'}` | `generationConfig.responseModalities: ['IMAGE']` or `['TEXT','IMAGE']` |
| `response_format.aspect_ratio` | `generationConfig.imageConfig.aspectRatio` |
| `response_format.image_size` | `generationConfig.imageConfig.imageSize` |
| `response_format.background` | `generationConfig.imageConfig.background`: `AUTO`, `TRANSPARENT`, `OPAQUE` |
| `response_format.mime_type` | none found: PNG when the result is transparent, JPEG when it is opaque |
| `generation_config.thinking_level` | `generationConfig.thinkingConfig.thinkingLevel`: `MINIMAL`, `MEDIUM`, `HIGH` |
| `generation_config.image_config.task` | `generationConfig.imageConfig.task`: `UPSCALE`, `SVG_LAYERING` |
| `tools: [{type:'google_search'}]` | `tools: [{ googleSearch: {} }]` |
| `previous_interaction_id` | none: send the history again, or use `ai.chats` |
| `steps[].content[]` | `candidates[0].content.parts[]` |
| `usage` | `usageMetadata`: `promptTokenCount`, `candidatesTokenCount`, `thoughtsTokenCount` |

In the SDK, the keys of `generationConfig` go in `config`.

## What the tests returned

- **Transparent icon**: one PNG part, RGBA, `finishReason: "STOP"`, 7 seconds.
- **4-layer split**: four image parts in order. Layer 0 came back as JPEG and the others as PNG; the layers lined up with the source.
- **Upscale** to `2K`: a 2304x1728 JPEG from a 1152x864 PNG.
- **Layered SVG**: two empty parts, then an `image/svg+xml` part, then a PNG preview. Pick parts by `mimeType`.
- **Hard mask**: the edit came back as a JPEG at the base's size.
- Every PNG and JPEG part carried a `thoughtSignature`. The SVG part did not.

Two consequences:

- An opaque result is a JPEG here. For a depth, normal or segmentation map, which must be PNG, use the Interactions API: Google's doc sends you there for lossless output.
- Save by `mimeType`, not by a fixed extension.

## More than one turn

There is no `previous_interaction_id`. Send the earlier turns again in `contents`, with each model part exactly as it came back, `thoughtSignature` included: the doc says a turn can fail without them. `ai.chats.create({ model, config })` and `chat.sendMessage` do this for you.

## Batch

Half price, for work that can wait. The doc gives a 24 hour target.

```http
POST https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3:batchGenerateContent
```

```json
{
  "batch": {
    "display_name": "icons",
    "input_config": {
      "requests": {
        "requests": [
          {
            "request": {
              "contents": [{ "parts": [{ "text": "Flat vector app icon of a yellow lemon, isolated on a transparent background." }] }],
              "generationConfig": {
                "responseModalities": ["IMAGE"],
                "imageConfig": { "background": "TRANSPARENT", "aspectRatio": "1:1", "imageSize": "1K" }
              }
            },
            "metadata": { "key": "lemon" }
          }
        ]
      }
    }
  }
}
```

- Each `request` is a plain `generateContent` body. `metadata.key` is yours, to match answers to requests.
- The answer names the job: `{"name": "batches/…", "metadata": {"state": "BATCH_STATE_PENDING", …}}`.
- Poll `GET /v1beta/batches/<id>` and read `metadata.state`. Tested states: `BATCH_STATE_PENDING`, `BATCH_STATE_RUNNING`, `BATCH_STATE_SUCCEEDED`. The doc lists the set as `JOB_STATE_…` and adds `FAILED`, `CANCELLED` and `EXPIRED` as the other ends.
- Results sit in `response.inlinedResponses.inlinedResponses[]`: each has your `metadata.key` and a normal `generateContent` response.
- Inline requests must stay under 20 MB in all. For more, upload a JSONL file with one request per line; the doc recommends that for images.

Tested with inline requests: a job of two transparent icons went from pending to running to succeeded in 2 minutes 26 seconds, and both PNGs came back RGBA.

A JSONL job, tested with two lines:

1. Each line is `{"key": "…", "request": {…}}`, where `request` is a plain `generateContent` body. Here the key sits beside the request, not under `metadata`.
2. Upload the file with the Files API: start a resumable upload at `POST /upload/v1beta/files` with `X-Goog-Upload-Header-Content-Type: application/jsonl`, then send the bytes to the upload URL it returns. The answer holds `file.name`, such as `files/…`.
3. Create the job with `{"batch": {"display_name": "…", "input_config": {"file_name": "files/…"}}}`.
4. Poll as above. When the job succeeds, `response.responsesFile` names a results file. Download it from `GET /download/v1beta/<responsesFile>:download?alt=media`.
5. Each line of the results is `{"key": "…", "response": {…}}`, with a normal `generateContent` response.

Tested: the JSONL job went from created to succeeded in 2 minutes 6 seconds. The line that asked for `TRANSPARENT` returned an RGBA PNG and the line that asked for `OPAQUE` returned a JPEG.
