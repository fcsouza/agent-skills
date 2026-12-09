// Tools for the layered SVG Nano Banana 3 returns. No dependencies: run with Bun.
// Tested on 2026-12-09 with Bun 1.4.4.
//
//   bun svg.ts info  <file.svg>
//   bun svg.ts embed <in.svg> <out.svg>
//
// info lists the layers, the live text and the fonts. embed downloads the
// Google Fonts the file imports and writes them into the file as data URLs,
// so the text keeps its font where a browser loads no outside files: in an
// <img>, in a CSS background, or offline. It fetches only from
// fonts.googleapis.com and fonts.gstatic.com.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';

function fail(message: string): never {
  console.error(`svg.ts: ${message}`);
  process.exit(1);
}

const [command, input, output] = process.argv.slice(2);
if (!['info', 'embed'].includes(command ?? '') || !input || (command === 'embed' && !output)) {
  fail('usage:\n  bun svg.ts info <file.svg>\n  bun svg.ts embed <in.svg> <out.svg>');
}
if (!existsSync(input)) {
  fail(`no such file: ${input}`);
}
const svg = readFileSync(input, 'utf8');

const IMPORT = /@import\s+url\(\s*['"]?([^'")]+)['"]?\s*\)\s*;?/g;
const attribute = (tag: string, name: string) => tag.match(new RegExp(`${name}="([^"]*)"`))?.[1] ?? null;
const plain = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

const texts = [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)].map((match) => ({
  text: plain(match[2]),
  font_family: attribute(match[1], 'font-family')?.replace(/&apos;/g, "'") ?? null,
  font_weight: attribute(match[1], 'font-weight'),
  font_size: attribute(match[1], 'font-size'),
  fill: attribute(match[1], 'fill'),
  lines: (match[2].match(/<tspan\b/g) ?? []).length || 1,
}));
const imports = [...svg.matchAll(IMPORT)].map((match) => match[1].replace(/&amp;/g, '&'));

if (command === 'info') {
  const defs = svg.match(/<defs\b[\s\S]*?<\/defs>/)?.[0] ?? '';
  console.log(
    JSON.stringify(
      {
        bytes: Buffer.byteLength(svg),
        view_box: attribute(svg.match(/<svg\b[^>]*>/)?.[0] ?? '', 'viewBox'),
        layers: [...svg.matchAll(/<g\b[^>]*\bid="(layer-[^"]*)"/g)].map((match) => match[1]),
        texts,
        text_inside_defs: /<text\b/.test(defs),
        raster_images: (svg.match(/<image\b/g) ?? []).length,
        paths: (svg.match(/<path\b/g) ?? []).length,
        font_imports: imports,
        fonts_embedded: /@font-face/.test(svg) && imports.length === 0,
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

// Every character the live text uses, and every family and weight it is set
// in. A font file that covers none of the characters, or a weight no text
// uses, is left out, which keeps the embedded fonts to a few tens of kilobytes.
const used = new Set<number>();
const weights = new Map<string, Set<string>>();
for (const entry of texts) {
  for (const character of entry.text) {
    used.add(character.codePointAt(0) ?? 0);
  }
  const family = entry.font_family?.split(',')[0].replace(/['"]/g, '').trim();
  if (family) {
    weights.set(family, (weights.get(family) ?? new Set()).add(entry.font_weight ?? '400'));
  }
}
// When the text names no family in its attributes, every imported face stays.
const wanted = (family: string | null, weight: string | null) =>
  weights.size === 0 || (family !== null && (weights.get(family)?.has(weight ?? '400') ?? false));
const covers = (unicodeRange: string | undefined) => {
  if (!unicodeRange) {
    return true;
  }
  return unicodeRange.split(',').some((part) => {
    const range = part.trim().replace(/^U\+/i, '');
    const [from, to] = range.includes('-')
      ? range.split('-')
      : [range.replace(/\?/g, '0'), range.replace(/\?/g, 'F')];
    const low = Number.parseInt(from, 16);
    const high = Number.parseInt(to, 16);
    return [...used].some((code) => code >= low && code <= high);
  });
};

const fetchFrom = async (url: string, host: string) => {
  if (new URL(url).protocol !== 'https:' || new URL(url).hostname !== host) {
    fail(`refusing to fetch ${url}: only https://${host} is allowed`);
  }
  // A browser user agent makes Google Fonts answer with WOFF2 files.
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131 Safari/537.36' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    fail(`HTTP ${response.status} for ${url}`);
  }
  return response;
};

if (imports.length === 0) {
  fail('this file imports no fonts: nothing to embed');
}
const embedded: { family: string | null; weight: string | null; bytes: number }[] = [];
let css = '';
for (const url of imports) {
  const sheet = await (await fetchFrom(url, 'fonts.googleapis.com')).text();
  for (const block of sheet.match(/@font-face\s*\{[^}]*\}/g) ?? []) {
    const source = block.match(/url\((https:[^)]+)\)/)?.[1];
    const family = block.match(/font-family:\s*['"]?([^'";]+)/)?.[1] ?? null;
    const weight = block.match(/font-weight:\s*([^;]+);/)?.[1] ?? null;
    if (!source || !wanted(family, weight) || !covers(block.match(/unicode-range:\s*([^;]+);/)?.[1])) {
      continue;
    }
    const font = Buffer.from(await (await fetchFrom(source, 'fonts.gstatic.com')).arrayBuffer());
    css += `${block.replace(source, `data:font/woff2;base64,${font.toString('base64')}`)}\n`;
    embedded.push({ family, weight, bytes: font.length });
  }
}
if (embedded.length === 0) {
  fail('no font file covers the text in this file');
}
let first = true;
const result = svg.replace(IMPORT, () => {
  const replacement = first ? css : '';
  first = false;
  return replacement;
});
writeFileSync(output, result);
console.log(
  JSON.stringify(
    { out: output, fonts: embedded, bytes_before: Buffer.byteLength(svg), bytes_after: Buffer.byteLength(result) },
    null,
    2,
  ),
);
