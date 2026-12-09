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

import { existsSync, readFileSync } from 'node:fs';
import { fail, save } from './image';

const [command, input, output] = process.argv.slice(2);
if (!['info', 'embed'].includes(command ?? '') || !input || (command === 'embed' && !output)) {
  fail('usage:\n  bun svg.ts info <file.svg>\n  bun svg.ts embed <in.svg> <out.svg>');
}
if (!existsSync(input)) {
  fail(`no such file: ${input}`);
}
const svg = readFileSync(input, 'utf8');

const IMPORT = /@import\s+url\(\s*['"]?([^'")]+)['"]?\s*\)\s*;?/g;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (value: string) =>
  value.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, name: string) => {
    if (name[0] !== '#') {
      return ENTITIES[name] ?? whole;
    }
    const code = name[1].toLowerCase() === 'x' ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
const attribute = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? null;
// A presentation value can sit in its own attribute or inside style="".
const styled = (tag: string, name: string) => {
  const inline = decode(attribute(tag, 'style') ?? '').match(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`))?.[1];
  const value = inline ?? attribute(tag, name);
  return value === null ? null : decode(value).trim();
};
const plain = (markup: string) => decode(markup.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

const texts = [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)].map((match) => ({
  text: plain(match[2]),
  font_family: styled(match[1], 'font-family'),
  font_weight: styled(match[1], 'font-weight'),
  font_size: styled(match[1], 'font-size'),
  fill: styled(match[1], 'fill'),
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
// The script reads a text tag's own attributes and style. A family or weight
// set by a class or a parent group is invisible to it, so a text tag with no
// family keeps every face, and one with no weight keeps its family's faces.
const used = new Set<number>();
const weights = new Map<string, Set<number>>();
const wholeFamily = new Set<string>();
let keepAll = texts.length === 0;
for (const entry of texts) {
  for (const character of entry.text) {
    used.add(character.codePointAt(0) ?? 0);
  }
  const family = entry.font_family?.split(',')[0].replace(/['"]/g, '').trim().toLowerCase();
  if (!family) {
    keepAll = true;
    continue;
  }
  const weight = { normal: 400, bold: 700 }[entry.font_weight?.toLowerCase() ?? ''] ?? Number(entry.font_weight);
  if (Number.isFinite(weight) && entry.font_weight) {
    weights.set(family, (weights.get(family) ?? new Set()).add(weight));
  } else {
    wholeFamily.add(family);
  }
}
// A face's weight is one number, or a range such as "100 900" in a variable font.
const inRange = (family: string, faceWeight: string | null) => {
  const [low, high = low] = (faceWeight ?? '400').trim().split(/\s+/).map(Number);
  return [...(weights.get(family) ?? [])].some((weight) => weight >= low && weight <= high);
};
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
  let target: URL | null = null;
  try {
    target = new URL(url);
  } catch {
    // Not an absolute URL: refused below.
  }
  if (target?.protocol !== 'https:' || target.hostname !== host) {
    fail(`refusing to fetch ${url}: only https://${host} is allowed`);
  }
  // A browser user agent makes Google Fonts answer with WOFF2 files (checked
  // on 2026-12-09). A redirect is an error: it could leave the allowed host.
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131 Safari/537.36' },
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  }).catch((error: Error) => fail(`could not fetch ${url}: ${error.message}`));
  if (!response.ok) {
    fail(`HTTP ${response.status} for ${url}`);
  }
  return response;
};

if (imports.length === 0) {
  fail('this file imports no fonts: nothing to embed');
}
const faces: { block: string; source: string; family: string; weight: string | null }[] = [];
for (const url of imports) {
  const sheet = await (await fetchFrom(url, 'fonts.googleapis.com')).text();
  for (const block of sheet.match(/@font-face\s*\{[^}]*\}/g) ?? []) {
    const source = block.match(/url\((https:[^)]+)\)/)?.[1];
    const family = block.match(/font-family:\s*['"]?([^'";]+)/)?.[1].trim() ?? '';
    const weight = block.match(/font-weight:\s*([^;]+);/)?.[1] ?? null;
    if (source && covers(block.match(/unicode-range:\s*([^;]+);/)?.[1])) {
      faces.push({ block, source, family, weight });
    }
  }
}
// A family keeps only the faces its weights name when every weight finds a
// face. When one finds none, the family keeps all its faces, so the browser
// picks the nearest as it would from the import.
const faceFor = (family: string, weight: number) =>
  faces.some((face) => {
    const [low, high = low] = (face.weight ?? '400').trim().split(/\s+/).map(Number);
    return face.family.toLowerCase() === family && weight >= low && weight <= high;
  });
const exact = new Set([...weights].filter(([family, wanted]) => [...wanted].every((weight) => faceFor(family, weight))).map(([family]) => family));
const keep = faces.filter((face) => {
  const family = face.family.toLowerCase();
  if (keepAll || wholeFamily.has(family)) {
    return true;
  }
  return weights.has(family) && (exact.has(family) ? inRange(family, face.weight) : true);
});
const embedded: { family: string; weight: string | null; bytes: number }[] = [];
let css = '';
for (const face of keep) {
  const font = Buffer.from(await (await fetchFrom(face.source, 'fonts.gstatic.com')).arrayBuffer());
  if (font.subarray(0, 4).toString('latin1') !== 'wOF2') {
    fail(`${face.source} is not a WOFF2 file: Google Fonts may have changed what it serves this user agent`);
  }
  css += `${face.block.replace(face.source, `data:font/woff2;base64,${font.toString('base64')}`)}\n`;
  embedded.push({ family: face.family, weight: face.weight, bytes: font.length });
}
if (embedded.length === 0) {
  fail('no imported font covers the text in this file');
}
let first = true;
const result = svg.replace(IMPORT, () => {
  const replacement = first ? css : '';
  first = false;
  return replacement;
});
save(output, Buffer.from(result));
console.log(
  JSON.stringify(
    { out: output, fonts: embedded, bytes_before: Buffer.byteLength(svg), bytes_after: Buffer.byteLength(result) },
    null,
    2,
  ),
);
