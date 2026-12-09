#!/usr/bin/env bun
// Nano Banana 3 over the Interactions REST API. No dependencies: run with Bun.
// Tested on 2026-12-09 against gemini-nano-banana-3 with Bun 1.4.4.
//
//   bun nb3.ts --prompt "Die-cut sticker of a fox, isolated on a transparent background" \
//     --background transparent --size 1K --thinking minimal --out out/fox
//
// Saves every returned image as <out>-<index>.<ext> in the order the API
// returned them, then prints one JSON summary: id, status, files, text, usage
// and an estimated cost. The key is read from GEMINI_API_KEY and never printed.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname } from 'node:path';
import { parseArgs } from 'node:util';

const MODEL = 'gemini-nano-banana-3';
const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
// USD per million tokens, standard tier, read on 2026-12-09.
const PRICE = { input: 1.5, text: 7.5, image: 30 };

const HELP = `Usage: bun nb3.ts [options]

  --prompt <text>        what to make or change
  --image <file>         input image; repeat for up to 14
  --base <file>          image to edit under a hard mask (needs --mask)
  --mask <file>          PNG, same size as --base, white = edit, black = keep
  --previous <id>        continue from an earlier interaction id
  --out <path>           output prefix (default: nb3)
  --size <v>             1K (default), 2K, 4K, 8K, or exact pixels such as 1536x768
  --aspect <v>           1:1 2:3 3:2 3:4 4:3 4:5 5:4 9:16 16:9 21:9 1:4 4:1 1:8 8:1
  --background <v>       auto (default), transparent, opaque
  --format <v>           png or jpeg
  --thinking <v>         minimal, medium (default), high
  --task <v>             upscale, or svg (sends image_config.task svg_layering)
  --search <v>           web, image, or web,image
  --text                 also allow a text answer
  --async                run as a background job and poll until it ends
  --no-store             do not keep the interaction (no id, no follow-up)
  --key-env <NAME>       environment variable holding the key (default: GEMINI_API_KEY)
  --timeout <seconds>    default 300
  --dry-run              print the request, image bytes elided, and exit
`;

const { values: opt } = parseArgs({
  options: {
    prompt: { type: 'string' },
    image: { type: 'string', multiple: true },
    base: { type: 'string' },
    mask: { type: 'string' },
    previous: { type: 'string' },
    out: { type: 'string', default: 'nb3' },
    size: { type: 'string' },
    aspect: { type: 'string' },
    background: { type: 'string' },
    format: { type: 'string' },
    thinking: { type: 'string' },
    task: { type: 'string' },
    search: { type: 'string' },
    text: { type: 'boolean', default: false },
    async: { type: 'boolean', default: false },
    'no-store': { type: 'boolean', default: false },
    'key-env': { type: 'string', default: 'GEMINI_API_KEY' },
    timeout: { type: 'string', default: '300' },
    'dry-run': { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});

const fail = (message: string): never => {
  console.error(`nb3: ${message}`);
  process.exit(1);
};

if (opt.help) {
  console.log(HELP);
  process.exit(0);
}

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.gif': 'image/gif',
};

const imagePart = (file: string, referenceType?: 'base_image' | 'mask') => {
  const mime = MIME[extname(file).toLowerCase()];
  if (!mime) {
    fail(`unsupported image type: ${file}`);
  }
  return {
    type: 'image',
    mime_type: mime,
    data: readFileSync(file).toString('base64'),
    ...(referenceType ? { annotations: [{ type: 'image_metadata', reference_type: referenceType }] } : {}),
  };
};

// Refuse the requests the API rejects, before any image is uploaded. Two of
// these come back from the API as a bare "Request contains an invalid argument."
const images = opt.image ?? [];
const pixelSize = opt.size && /^\d+x\d+$/.test(opt.size) ? opt.size : undefined;
if (opt.thinking && !['minimal', 'medium', 'high'].includes(opt.thinking)) {
  fail(`--thinking is minimal, medium or high (got ${opt.thinking})`);
}
if (opt.size && !pixelSize && !['1K', '2K', '4K', '8K'].includes(opt.size)) {
  fail('--size is 1K, 2K, 4K, 8K (uppercase K) or pixels such as 1536x768');
}
if (opt.task && !['upscale', 'svg'].includes(opt.task)) {
  fail('--task is upscale or svg');
}
if (opt.background === 'transparent' && opt.format === 'jpeg') {
  fail('a transparent background needs --format png');
}
if (Boolean(opt.mask) !== Boolean(opt.base)) {
  fail('--mask and --base go together');
}
if (opt.mask && extname(opt.mask).toLowerCase() !== '.png') {
  fail('--mask must be a PNG');
}
if (opt.task === 'upscale') {
  if (opt.prompt) {
    fail('upscale takes images only: drop --prompt');
  }
  if (opt.aspect || pixelSize) {
    fail('upscale keeps the input aspect ratio: drop --aspect and pixel sizes');
  }
  if (images.length === 0 && !opt.previous) {
    fail('upscale needs --image or --previous');
  }
}
if (opt.task === 'svg' && (opt.previous || opt.search)) {
  fail('svg is single-turn and takes no tools: drop --previous and --search');
}
if (pixelSize && opt.aspect) {
  fail('a pixel size fixes the aspect ratio: drop --aspect');
}

const parts: object[] = [];
if (opt.base && opt.mask) {
  parts.push(imagePart(opt.base, 'base_image'), imagePart(opt.mask, 'mask'));
}
for (const file of images) {
  parts.push(imagePart(file));
}
if (opt.prompt && parts.length > 0) {
  parts.push({ type: 'text', text: opt.prompt });
}
if (parts.length === 0 && !opt.prompt && !opt.previous) {
  fail('nothing to send: give --prompt, --image or --previous');
}

const imageFormat: Record<string, string> = { type: 'image' };
if (opt.format) {
  imageFormat.mime_type = opt.format === 'png' ? 'image/png' : 'image/jpeg';
}
if (opt.aspect) {
  imageFormat.aspect_ratio = opt.aspect;
}
if (opt.size && !pixelSize) {
  imageFormat.image_size = opt.size;
}
if (opt.background) {
  imageFormat.background = opt.background;
}

const imageConfig: Record<string, string> = {};
if (opt.task) {
  imageConfig.task = opt.task === 'svg' ? 'svg_layering' : 'upscale';
}
if (pixelSize) {
  imageConfig.image_size = pixelSize;
}
const generationConfig: Record<string, unknown> = {};
if (opt.thinking) {
  generationConfig.thinking_level = opt.thinking;
}
if (Object.keys(imageConfig).length > 0) {
  generationConfig.image_config = imageConfig;
}

const body: Record<string, unknown> = {
  model: MODEL,
  response_format: opt.text ? [{ type: 'text' }, imageFormat] : imageFormat,
};
if (parts.length > 0) {
  body.input = parts;
} else if (opt.prompt) {
  body.input = opt.prompt;
}
if (opt.previous) {
  body.previous_interaction_id = opt.previous;
}
if (Object.keys(generationConfig).length > 0) {
  body.generation_config = generationConfig;
}
if (opt.search) {
  body.tools = [{ type: 'google_search', search_types: opt.search.split(',').map((kind) => `${kind.trim()}_search`) }];
}
if (opt.async) {
  body.background = true;
}
if (opt['no-store']) {
  body.store = false;
}

if (opt['dry-run']) {
  console.log(JSON.stringify(body, (key, value) => (key === 'data' ? `<${String(value).length} base64 chars>` : value), 2));
  process.exit(0);
}

const key = process.env[opt['key-env']]?.trim();
if (!key) {
  fail(`${opt['key-env']} is empty. Nano Banana 3 needs a paid-tier Gemini API key.`);
}
const headers = { 'x-goog-api-key': key as string, 'Content-Type': 'application/json' };
const timeoutMs = Number(opt.timeout) * 1000;

type Content = { type: string; mime_type?: string; data?: string; text?: string };
type Step = { type: string; content?: Content[] };
type Interaction = {
  id?: string;
  status?: string;
  steps?: Step[];
  usage?: {
    total_input_tokens?: number;
    total_thought_tokens?: number;
    total_output_tokens?: number;
    output_tokens_by_modality?: { modality: string; tokens: number }[];
  };
  error?: { message?: string; code?: string };
};

const call = async (url: string, init: RequestInit): Promise<Interaction> => {
  const response = await fetch(url, { ...init, headers, signal: AbortSignal.timeout(timeoutMs) });
  const json = (await response.json()) as Interaction;
  if (!response.ok || json.error) {
    fail(`HTTP ${response.status}: ${json.error?.message ?? 'no message'}`);
  }
  return json;
};

const started = Date.now();
let interaction = await call(BASE_URL, { method: 'POST', body: JSON.stringify(body) });
while (interaction.status === 'queued' || interaction.status === 'in_progress') {
  await new Promise((resolve) => setTimeout(resolve, 5000));
  interaction = await call(`${BASE_URL}/${interaction.id}`, { method: 'GET' });
}

// output_image, which the SDKs add, holds only the last image. Walk the steps.
const EXTENSION: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/svg+xml': 'svg' };
const files: { path: string; mime: string; bytes: number }[] = [];
const text: string[] = [];
mkdirSync(dirname(opt.out), { recursive: true });
for (const step of interaction.steps ?? []) {
  if (step.type !== 'model_output') {
    continue;
  }
  for (const block of step.content ?? []) {
    if (block.type === 'image' && block.data) {
      const mime = block.mime_type ?? 'image/png';
      const path = `${opt.out}-${files.length}.${EXTENSION[mime] ?? 'bin'}`;
      const bytes = Buffer.from(block.data, 'base64');
      writeFileSync(path, bytes);
      files.push({ path, mime, bytes: bytes.length });
    } else if (block.type === 'text' && block.text) {
      text.push(block.text);
    }
  }
}

// The per-modality list names image tokens only. Text output, which includes
// the body of a layered SVG, is the rest of total_output_tokens.
const imageTokens =
  interaction.usage?.output_tokens_by_modality?.find((entry) => entry.modality === 'image')?.tokens ?? 0;
const usage = {
  input: interaction.usage?.total_input_tokens ?? 0,
  thought: interaction.usage?.total_thought_tokens ?? 0,
  image: imageTokens,
  text: Math.max(0, (interaction.usage?.total_output_tokens ?? 0) - imageTokens),
};
const cost = (usage.input * PRICE.input + (usage.thought + usage.text) * PRICE.text + usage.image * PRICE.image) / 1e6;

console.log(
  JSON.stringify(
    {
      id: interaction.id ?? null,
      status: interaction.status,
      files,
      text: text.join('\n') || null,
      usage,
      cost_usd: Number(cost.toFixed(4)),
      seconds: Math.round((Date.now() - started) / 1000),
    },
    null,
    2,
  ),
);
if (interaction.status !== 'completed' || (files.length === 0 && text.length === 0)) {
  process.exit(2);
}
