// Shared by pixels.ts, maps.ts and svg.ts: errors, PNG reading and writing, masks.
// Bun.Image decodes PNG, JPEG and WebP, applies EXIF rotation and resizes; a
// small PNG reader and writer below turn its output into raw pixels and back.
// Tested on 2026-12-09 with Bun 1.4.4.

import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';

export type Raster = { data: Buffer; width: number; height: number };
export type Size = { width: number; height: number };

export function fail(message: string): never {
  console.error(`${basename(process.argv[1] ?? 'script')}: ${message}`);
  process.exit(1);
}
// Print one command's usage, or every command's, and stop.
export function usageError(script: string, usage: Record<string, string>, command?: string): never {
  const lines = command && usage[command] ? [usage[command]] : Object.values(usage);
  fail(`usage:\n${lines.map((line) => `  bun ${script} ${line}`).join('\n')}`);
}
// Write a file, creating its folder first.
export const save = (file: string, bytes: Uint8Array) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, bytes);
};
export const round = (value: number, digits = 2) => Number(value.toFixed(digits));
export const percent = (count: number, total: number) => round((count / Math.max(1, total)) * 100);

// Bun.Image hands back encoded bytes only, so pixels are read from a PNG it
// writes, which is always 8-bit RGBA and not interlaced.
const decodePng = (png: Uint8Array): Raster => {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let width = 0;
  let height = 0;
  const chunks: Uint8Array[] = [];
  for (let offset = 8; offset < png.length; ) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(png[offset + 4], png[offset + 5], png[offset + 6], png[offset + 7]);
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = view.getUint32(offset + 8);
      height = view.getUint32(offset + 12);
      if (data[8] !== 8 || data[9] !== 6 || data[12] !== 0) {
        fail('expected an 8-bit RGBA PNG from Bun.Image; this Bun version writes something else');
      }
    } else if (type === 'IDAT') {
      chunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  const stride = width * 4;
  const packed = inflateSync(Buffer.concat(chunks));
  const data = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = packed[y * (stride + 1)];
    const from = y * (stride + 1) + 1;
    const to = y * stride;
    for (let x = 0; x < stride; x++) {
      const left = x >= 4 ? data[to + x - 4] : 0;
      const up = y > 0 ? data[to + x - stride] : 0;
      const corner = x >= 4 && y > 0 ? data[to + x - stride - 4] : 0;
      let predicted = 0;
      if (filter === 1) {
        predicted = left;
      } else if (filter === 2) {
        predicted = up;
      } else if (filter === 3) {
        predicted = (left + up) >> 1;
      } else if (filter === 4) {
        const estimate = left + up - corner;
        const dl = Math.abs(estimate - left);
        const du = Math.abs(estimate - up);
        const dc = Math.abs(estimate - corner);
        predicted = dl <= du && dl <= dc ? left : du <= dc ? up : corner;
      }
      data[to + x] = (packed[from + x] + predicted) & 255;
    }
  }
  return { data, width, height };
};

// colour 6 = RGBA, 2 = RGB, 0 = grey. depth is bits per sample.
export const encodePng = (pixels: Uint8Array, width: number, height: number, colour: 0 | 2 | 6, depth: 8 | 16 = 8) => {
  const stride = pixels.length / height;
  const rows = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    rows.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const chunk = (type: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = depth;
  header[9] = colour;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};
export const writeRgba = (data: Uint8Array, size: Size, file: string) =>
  save(file, encodePng(data, size.width, size.height, 6));

// A one-channel mask, 255 or 0 per pixel, written as a white-on-black RGB PNG.
export const writeMask = (binary: Uint8Array, width: number, height: number, file: string) => {
  const rgb = Buffer.alloc(binary.length * 3);
  for (let p = 0; p < binary.length; p++) {
    rgb[p * 3] = rgb[p * 3 + 1] = rgb[p * 3 + 2] = binary[p];
  }
  save(file, encodePng(rgb, width, height, 2));
};

// RGBA pixels of a PNG, JPEG or WebP, upright. Data maps are resized with
// nearest: averaging two depth colours or two mask colours makes a third value
// that means something else.
export const load = async (file: string, size?: Size, filter: 'nearest' | 'lanczos3' = 'lanczos3'): Promise<Raster> => {
  if (typeof Bun === 'undefined' || !Bun.Image) {
    fail('this script needs Bun 1.4 or later (Bun.Image)');
  }
  if (!(await Bun.file(file).exists())) {
    fail(`no such file: ${file}`);
  }
  let image = new Bun.Image(file);
  if (size) {
    image = image.resize(size.width, size.height, { filter });
  }
  return decodePng(await image.png({ compressionLevel: 0 }).bytes());
};

// One warning for each file whose own size differs from the reference: the
// caller is about to resample it. The size that counts is the upright one,
// after EXIF rotation, which only a decode gives.
export const sizeWarnings = async (reference: Size, others: string[]) => {
  const warnings: string[] = [];
  for (const file of others) {
    const own = await load(file);
    if (own.width !== reference.width || own.height !== reference.height) {
      warnings.push(`${file} is ${own.width}x${own.height}, resampled to ${reference.width}x${reference.height}`);
    }
  }
  return warnings;
};

export const parseSize = (value: string | undefined): Size | undefined => {
  if (!value) {
    return undefined;
  }
  const [width, height] = value.split('x').map(Number);
  if (!(Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0)) {
    fail(`${value} is not a size: write WxH, such as 1152x864`);
  }
  return { width, height };
};

export const isWhite = (mask: Raster, p: number) =>
  (mask.data[p * 4] + mask.data[p * 4 + 1] + mask.data[p * 4 + 2]) / 3 > 127;

// Alpha below 16 counts as empty: empty areas carry stray low alpha, and 16
// is the cut Google's doc gives.
export const alphaStats = ({ data, width, height }: Raster) => {
  let min = 255;
  let max = 0;
  let empty = 0;
  let trace = 0;
  let partial = 0;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let p = 0; p < width * height; p++) {
    const alpha = data[p * 4 + 3];
    min = Math.min(min, alpha);
    max = Math.max(max, alpha);
    if (alpha === 0) {
      empty++;
    } else if (alpha < 16) {
      trace++;
    } else {
      if (alpha < 255) {
        partial++;
      }
      const x = p % width;
      const y = (p - x) / width;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  }
  const total = width * height;
  return {
    width,
    height,
    alpha_min: min,
    alpha_max: max,
    transparent: min < 16,
    empty_pct: percent(empty, total),
    trace_pct: percent(trace, total),
    partial_pct: percent(partial, total),
    covered_pct: percent(total - empty - trace, total),
    bbox_xyxy: x1 < 0 ? null : [x0, y0, x1, y1],
  };
};

// Grow the white area of a one-channel mask by a square of `by` pixels: one
// pass along rows, one along columns.
export const growMask = (binary: Uint8Array, width: number, height: number, by: number) => {
  if (by === 0) {
    return binary;
  }
  const rows = Buffer.alloc(binary.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let k = Math.max(0, x - by); k <= Math.min(width - 1, x + by); k++) {
        if (binary[y * width + k]) {
          rows[y * width + x] = 255;
          break;
        }
      }
    }
  }
  const grown = Buffer.alloc(binary.length);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      for (let k = Math.max(0, y - by); k <= Math.min(height - 1, y + by); k++) {
        if (rows[k * width + x]) {
          grown[y * width + x] = 255;
          break;
        }
      }
    }
  }
  return grown;
};

// Label the connected groups of pixels for which `joins` holds between
// neighbours. Returns one label per pixel, 0 for pixels `inside` rejects, and
// the number of groups.
export const components = (
  width: number,
  height: number,
  inside: (p: number) => boolean,
  joins: (seed: number, p: number) => boolean,
) => {
  const labels = new Int32Array(width * height);
  const queue = new Int32Array(width * height);
  let count = 0;
  for (let start = 0; start < width * height; start++) {
    if (labels[start] !== 0 || !inside(start)) {
      continue;
    }
    count++;
    labels[start] = count;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    while (head < tail) {
      const p = queue[head++];
      const x = p % width;
      const y = (p - x) / width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
            continue;
          }
          const q = ny * width + nx;
          if (labels[q] === 0 && inside(q) && joins(start, q)) {
            labels[q] = count;
            queue[tail++] = q;
          }
        }
      }
    }
  }
  return { labels, count };
};

// Pixel count and bounding box of each label, for the pixels `counts` accepts.
export const labelBoxes = (labels: Int32Array, count: number, width: number, counts: (p: number) => boolean) => {
  const boxes = Array.from({ length: count }, () => ({ pixels: 0, x0: width, y0: labels.length, x1: -1, y1: -1 }));
  for (let p = 0; p < labels.length; p++) {
    if (labels[p] === 0 || !counts(p)) {
      continue;
    }
    const box = boxes[labels[p] - 1];
    const x = p % width;
    const y = (p - x) / width;
    box.pixels++;
    box.x0 = Math.min(box.x0, x);
    box.y0 = Math.min(box.y0, y);
    box.x1 = Math.max(box.x1, x);
    box.y1 = Math.max(box.y1, y);
  }
  return boxes;
};
