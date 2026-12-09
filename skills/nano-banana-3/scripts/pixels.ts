// Pixel checks and decoders for Nano Banana 3 output. No dependencies: run
// with Bun 1.4 or later, which decodes and resizes images through Bun.Image.
// Tested on 2026-12-09 with Bun 1.4.4.
//
//   bun pixels.ts alpha   <png>
//   bun pixels.ts clean   <png> <out.png>
//   bun pixels.ts layers  <source> <layer0> <layer1> [...] [--out recomposed.png] [--region fg.png --grow 6]
//   bun pixels.ts diff    <a> <b> [--mask mask.png]
//   bun pixels.ts restore <original> <edited> <mask> <out.png>
//   bun pixels.ts mask    <map-or-cutout> <out.png> [--grow 12] [--size 1152x864]
//   bun pixels.ts depth   <depth-map.png> [--out depth-mm.png] [--scale 10] [--size WxH] [--probe x,y]
//   bun pixels.ts normals <normal-map.png> [--out normals.f32] [--size WxH] [--probe x,y]
//
// Inputs may be PNG, JPEG or WebP. Every command prints one JSON object.
// Pixel values are 0 to 255. Boxes are [x0, y0, x1, y1], both corners inside.
// --probe takes x,y in pixels of the map as loaded (after --size) and repeats.

import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { crc32, deflateSync, inflateSync } from 'node:zlib';

type Raster = { data: Buffer; width: number; height: number };
type Size = { width: number; height: number };

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string' },
    mask: { type: 'string' },
    region: { type: 'string' },
    grow: { type: 'string', default: '0' },
    size: { type: 'string' },
    scale: { type: 'string', default: '1' },
    probe: { type: 'string', multiple: true },
  },
});
const [command, ...files] = positionals;

const fail = (message: string): never => {
  console.error(`pixels: ${message}`);
  process.exit(1);
};
const need = (count: number, usage: string) => {
  if (files.length < count) {
    fail(`usage: bun pixels.ts ${usage}`);
  }
};
const round = (value: number, digits = 2) => Number(value.toFixed(digits));
const percent = (count: number, total: number) => round((count / Math.max(1, total)) * 100);

// Bun.Image hands back encoded bytes only, so pixels are read from a PNG it
// writes. This reads 8-bit and 16-bit, non-interlaced PNGs into RGBA.
const decodePng = (png: Uint8Array): Raster => {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let width = 0;
  let height = 0;
  let depth = 8;
  let colour = 6;
  let palette: Uint8Array | undefined;
  let paletteAlpha: Uint8Array | undefined;
  const chunks: Uint8Array[] = [];
  for (let offset = 8; offset < png.length; ) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(png[offset + 4], png[offset + 5], png[offset + 6], png[offset + 7]);
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = view.getUint32(offset + 8);
      height = view.getUint32(offset + 12);
      depth = data[8];
      colour = data[9];
      if (data[12] !== 0 || (depth !== 8 && depth !== 16)) {
        fail('unsupported PNG: interlaced, or a bit depth other than 8 or 16');
      }
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'tRNS') {
      paletteAlpha = data;
    } else if (type === 'IDAT') {
      chunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  const channels = [1, 0, 3, 1, 2, 0, 4][colour];
  const sample = depth / 8;
  const step = channels * sample;
  const stride = width * step;
  const packed = inflateSync(Buffer.concat(chunks));
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = packed[y * (stride + 1)];
    const from = y * (stride + 1) + 1;
    const to = y * stride;
    for (let x = 0; x < stride; x++) {
      const left = x >= step ? rows[to + x - step] : 0;
      const up = y > 0 ? rows[to + x - stride] : 0;
      const corner = x >= step && y > 0 ? rows[to + x - stride - step] : 0;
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
      rows[to + x] = (packed[from + x] + predicted) & 255;
    }
  }
  // 16-bit samples are big-endian: the first byte is the one to keep.
  const data = Buffer.alloc(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    const at = p * step;
    if (colour === 3 && palette) {
      const index = rows[at];
      data[p * 4] = palette[index * 3];
      data[p * 4 + 1] = palette[index * 3 + 1];
      data[p * 4 + 2] = palette[index * 3 + 2];
      data[p * 4 + 3] = paletteAlpha && index < paletteAlpha.length ? paletteAlpha[index] : 255;
    } else if (colour === 0 || colour === 4) {
      data[p * 4] = data[p * 4 + 1] = data[p * 4 + 2] = rows[at];
      data[p * 4 + 3] = colour === 4 ? rows[at + sample] : 255;
    } else {
      data[p * 4] = rows[at];
      data[p * 4 + 1] = rows[at + sample];
      data[p * 4 + 2] = rows[at + 2 * sample];
      data[p * 4 + 3] = colour === 6 ? rows[at + 3 * sample] : 255;
    }
  }
  return { data, width, height };
};

// colour 6 = RGBA, 2 = RGB, 0 = grey. depth is bits per sample.
const encodePng = (pixels: Uint8Array, width: number, height: number, colour: 0 | 2 | 6, depth: 8 | 16 = 8) => {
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
const writeRgba = (data: Uint8Array, size: Size, file: string) =>
  writeFileSync(file, encodePng(data, size.width, size.height, 6));

// RGBA pixels of a PNG, JPEG or WebP. Data maps are resized with nearest:
// averaging two depth colours or two mask colours makes a third value that
// means something else.
const load = async (file: string, size?: Size, filter: 'nearest' | 'lanczos3' = 'lanczos3'): Promise<Raster> => {
  if (typeof Bun === 'undefined' || !Bun.Image) {
    fail('this script needs Bun 1.4 or later (Bun.Image)');
  }
  let image = new Bun.Image(file);
  if (size) {
    image = image.resize(size.width, size.height, { filter });
  }
  return decodePng(await image.png({ compressionLevel: 0 }).bytes());
};
const requestedSize = (): Size | undefined => {
  if (!opt.size) {
    return undefined;
  }
  const [width, height] = opt.size.split('x').map(Number);
  if (!(width > 0 && height > 0)) {
    fail('--size is WxH, such as 1152x864');
  }
  return { width, height };
};
const probes = () =>
  (opt.probe ?? []).map((pair) => {
    const [x, y] = pair.split(',').map(Number);
    return { x, y };
  });

// Alpha below 16 counts as empty: empty areas carry stray alpha of 1 to 5.
const alphaStats = ({ data, width, height }: Raster) => {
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

// Grow the white area of a one-channel mask by a square of `grow` pixels: one
// pass along rows, one along columns.
const growMask = (binary: Buffer, width: number, height: number, grow: number) => {
  if (grow <= 0) {
    return binary;
  }
  const rows = Buffer.alloc(binary.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let k = Math.max(0, x - grow); k <= Math.min(width - 1, x + grow); k++) {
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
      for (let k = Math.max(0, y - grow); k <= Math.min(height - 1, y + grow); k++) {
        if (rows[k * width + x]) {
          grown[y * width + x] = 255;
          break;
        }
      }
    }
  }
  return grown;
};
const writeMask = (binary: Buffer, width: number, height: number, file: string) => {
  const rgb = Buffer.alloc(binary.length * 3);
  for (let p = 0; p < binary.length; p++) {
    rgb[p * 3] = rgb[p * 3 + 1] = rgb[p * 3 + 2] = binary[p];
  }
  writeFileSync(file, encodePng(rgb, width, height, 2));
};

const pixelDiff = (a: Raster, b: Raster, p: number) =>
  (Math.abs(a.data[p * 4] - b.data[p * 4]) +
    Math.abs(a.data[p * 4 + 1] - b.data[p * 4 + 1]) +
    Math.abs(a.data[p * 4 + 2] - b.data[p * 4 + 2])) /
  3;

const diffStats = (a: Raster, b: Raster, keep: (p: number) => boolean) => {
  let count = 0;
  let sum = 0;
  let max = 0;
  let over8 = 0;
  let over20 = 0;
  for (let p = 0; p < a.width * a.height; p++) {
    if (!keep(p)) {
      continue;
    }
    const diff = pixelDiff(a, b, p);
    count++;
    sum += diff;
    max = Math.max(max, diff);
    if (diff > 8) {
      over8++;
    }
    if (diff > 20) {
      over20++;
    }
  }
  return {
    pixels: count,
    mean: round(sum / Math.max(1, count)),
    max: round(max),
    over_8_pct: percent(over8, count),
    over_20_pct: percent(over20, count),
  };
};

const percentiles = (values: Float32Array, points: number[]) => {
  const step = Math.max(1, Math.floor(values.length / 500_000));
  const sample: number[] = [];
  for (let i = 0; i < values.length; i += step) {
    if (Number.isFinite(values[i])) {
      sample.push(values[i]);
    }
  }
  sample.sort((x, y) => x - y);
  return points.map((point) => round(sample[Math.min(sample.length - 1, Math.floor(sample.length * point))] ?? Number.NaN));
};

const commands: Record<string, () => Promise<object>> = {
  alpha: async () => {
    need(1, 'alpha <png>');
    return alphaStats(await load(files[0]));
  },

  // Transparent pixels still carry colour, a grey noise. A resize that does not
  // premultiply alpha pulls that colour into the edge. This clears every pixel
  // with alpha under 16 to transparent black.
  clean: async () => {
    need(2, 'clean <png> <out.png>');
    const image = await load(files[0]);
    let cleared = 0;
    for (let p = 0; p < image.width * image.height; p++) {
      if (image.data[p * 4 + 3] < 16) {
        image.data.fill(0, p * 4, p * 4 + 4);
        cleared++;
      }
    }
    writeRgba(image.data, image, files[1]);
    return { out: files[1], cleared_pct: percent(cleared, image.width * image.height), ...alphaStats(image) };
  },

  // Do the layers still line up with the source, and how far did layer 0 move
  // the pixels nobody asked it to touch?
  layers: async () => {
    need(3, 'layers <source> <layer0> <layer1> [...] [--out recomposed.png] [--region fg.png --grow 6]');
    const source = await load(files[0]);
    const size = { width: source.width, height: source.height };
    const total = source.width * source.height;
    const warnings: string[] = [];
    const report: object[] = [];
    const stack: Raster[] = [];
    for (const [index, file] of files.slice(1).entries()) {
      const native = await new Bun.Image(file).metadata();
      if (native.width !== size.width || native.height !== size.height) {
        warnings.push(`layer ${index} is ${native.width}x${native.height}, source is ${size.width}x${size.height}`);
      }
      const layer = await load(file, size);
      const stats = alphaStats(layer);
      if (index === 0 && stats.alpha_min < 255) {
        warnings.push('layer 0 has transparent pixels: was response_format.background set to transparent?');
      }
      if (index > 0 && !stats.transparent) {
        warnings.push(`layer ${index} is opaque: it was not isolated`);
      }
      report.push({ layer: index, file, covered_pct: stats.covered_pct, bbox_xyxy: stats.bbox_xyxy });
      stack.push(layer);
    }
    const recomposed = Buffer.from(stack[0].data);
    const foreground = new Uint8Array(total);
    for (const layer of stack.slice(1)) {
      for (let p = 0; p < total; p++) {
        const alpha = layer.data[p * 4 + 3] / 255;
        if (alpha === 0) {
          continue;
        }
        if (layer.data[p * 4 + 3] >= 16) {
          foreground[p] = 1;
        }
        for (let c = 0; c < 3; c++) {
          recomposed[p * 4 + c] = Math.round(layer.data[p * 4 + c] * alpha + recomposed[p * 4 + c] * (1 - alpha));
        }
        recomposed[p * 4 + 3] = 255;
      }
    }
    if (opt.out) {
      writeRgba(recomposed, size, opt.out);
    }
    if (opt.region) {
      const union = Buffer.alloc(total);
      for (let p = 0; p < total; p++) {
        union[p] = foreground[p] ? 255 : 0;
      }
      writeMask(growMask(union, size.width, size.height, Number(opt.grow)), size.width, size.height, opt.region);
    }
    return {
      ...size,
      layers: report,
      recomposed_vs_source: diffStats({ ...size, data: recomposed }, source, () => true),
      layer0_vs_source_outside_foreground: diffStats(stack[0], source, (p) => foreground[p] === 0),
      warnings,
    };
  },

  diff: async () => {
    need(2, 'diff <a> <b> [--mask mask.png]');
    const a = await load(files[0]);
    const size = { width: a.width, height: a.height };
    const b = await load(files[1], size);
    if (!opt.mask) {
      return { ...size, all: diffStats(a, b, () => true) };
    }
    const mask = await load(opt.mask, size, 'nearest');
    const white = (p: number) => mask.data[p * 4] > 127;
    return {
      ...size,
      inside_mask: diffStats(a, b, white),
      outside_mask: diffStats(a, b, (p) => !white(p)),
    };
  },

  // A hard mask keeps unmasked pixels close, not identical. This puts the
  // original pixels back everywhere the mask is black.
  restore: async () => {
    need(4, 'restore <original> <edited> <mask> <out.png>');
    const original = await load(files[0]);
    const size = { width: original.width, height: original.height };
    const edited = await load(files[1], size);
    const mask = await load(files[2], size, 'nearest');
    const out = Buffer.from(original.data);
    let kept = 0;
    for (let p = 0; p < size.width * size.height; p++) {
      if (mask.data[p * 4] > 127) {
        edited.data.copy(out, p * 4, p * 4, p * 4 + 4);
      } else {
        kept++;
      }
    }
    writeRgba(out, size, files[3]);
    return { ...size, out: files[3], restored_pct: percent(kept, size.width * size.height) };
  },

  // Build a hard mask from a white-on-black segmentation map, or from the
  // alpha channel of a cutout or layer.
  mask: async () => {
    need(2, 'mask <map-or-cutout> <out.png> [--grow 12] [--size WxH]');
    const source = await load(files[0], requestedSize(), 'nearest');
    const total = source.width * source.height;
    const fromAlpha = alphaStats(source).transparent;
    const binary = Buffer.alloc(total);
    let white = 0;
    for (let p = 0; p < total; p++) {
      const on = fromAlpha
        ? source.data[p * 4 + 3] >= 128
        : (source.data[p * 4] + source.data[p * 4 + 1] + source.data[p * 4 + 2]) / 3 > 127;
      if (on) {
        binary[p] = 255;
        white++;
      }
    }
    if (white === 0) {
      fail('the mask would be all black: nothing to edit');
    }
    const grow = Number(opt.grow);
    const { width, height } = source;
    const grown = growMask(binary, width, height, grow);
    let after = 0;
    for (let p = 0; p < total; p++) {
      if (grown[p]) {
        after++;
      }
    }
    writeMask(grown, width, height, files[1]);
    return {
      out: files[1],
      width,
      height,
      source: fromAlpha ? 'alpha' : 'white',
      grow,
      white_pct: percent(after, total),
      white_pct_before_grow: percent(white, total),
    };
  },

  // The depth colour walks seven edges of the RGB cube, near to far:
  // black, red, yellow, green, cyan, blue, magenta, white. w is the distance
  // along that path over 7, and metres = 10 * ((1 - w) ^ -0.5 - 1).
  depth: async () => {
    need(1, 'depth <depth-map.png> [--out depth-mm.png] [--scale 10] [--size WxH] [--probe x,y]');
    const map = await load(files[0], requestedSize(), 'nearest');
    const total = map.width * map.height;
    const scale = Number(opt.scale);
    const path = [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
      [0, 1, 1],
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
    ];
    const metres = new Float32Array(total);
    let offPath = 0;
    let sky = 0;
    for (let p = 0; p < total; p++) {
      const r = map.data[p * 4] / 255;
      const g = map.data[p * 4 + 1] / 255;
      const b = map.data[p * 4 + 2] / 255;
      let best = Number.POSITIVE_INFINITY;
      let w = 0;
      for (let k = 0; k < 7; k++) {
        const [ax, ay, az] = path[k];
        const dx = path[k + 1][0] - ax;
        const dy = path[k + 1][1] - ay;
        const dz = path[k + 1][2] - az;
        const t = Math.min(1, Math.max(0, (r - ax) * dx + (g - ay) * dy + (b - az) * dz));
        const distance = (r - ax - t * dx) ** 2 + (g - ay - t * dy) ** 2 + (b - az - t * dz) ** 2;
        if (distance < best) {
          best = distance;
          w = (k + t) / 7;
        }
      }
      if (best > 0.28 ** 2) {
        // Far from the path: leftover texture or a blend across an edge.
        metres[p] = Number.NaN;
        offPath++;
      } else if (w >= 0.992) {
        metres[p] = Number.POSITIVE_INFINITY;
        sky++;
      } else {
        metres[p] = scale * 10 * ((1 - w) ** -0.5 - 1);
      }
    }
    if (opt.out) {
      const millimetres = Buffer.alloc(total * 2);
      for (let p = 0; p < total; p++) {
        const value = metres[p];
        millimetres.writeUInt16BE(Number.isNaN(value) ? 0 : Math.min(65535, Math.round(value * 1000)), p * 2);
      }
      writeFileSync(opt.out, encodePng(millimetres, map.width, map.height, 0, 16));
    }
    const [p5, p50, p95] = percentiles(metres, [0.05, 0.5, 0.95]);
    return {
      width: map.width,
      height: map.height,
      metres: { p5, p50, p95 },
      off_path_pct: percent(offPath, total),
      sky_pct: percent(sky, total),
      probes: probes().map(({ x, y }) => ({ x, y, metres: round(metres[y * map.width + x]) })),
      out: opt.out ?? null,
      out_unit: opt.out ? '16-bit PNG, millimetres, 0 = no reading, 65535 = 65.5 m or farther' : null,
    };
  },

  // RGB to a unit vector, then flip x: the map paints left-facing surfaces red.
  // Output is OpenGL camera space: +x right, +y up, +z toward the viewer.
  normals: async () => {
    need(1, 'normals <normal-map.png> [--out normals.f32] [--size WxH] [--probe x,y]');
    const map = await load(files[0], requestedSize(), 'nearest');
    const total = map.width * map.height;
    const normals = new Float32Array(total * 3);
    let unit = 0;
    for (let p = 0; p < total; p++) {
      const x = map.data[p * 4] / 127.5 - 1;
      const y = map.data[p * 4 + 1] / 127.5 - 1;
      const z = map.data[p * 4 + 2] / 127.5 - 1;
      const length = Math.hypot(x, y, z);
      if (Math.abs(length - 1) < 0.2) {
        unit++;
      }
      const safe = length || 1;
      normals[p * 3] = -x / safe;
      normals[p * 3 + 1] = y / safe;
      normals[p * 3 + 2] = z / safe;
    }
    if (opt.out) {
      writeFileSync(opt.out, Buffer.from(normals.buffer));
    }
    const unitFraction = round(unit / total, 3);
    return {
      width: map.width,
      height: map.height,
      unit_norm_fraction: unitFraction,
      usable: unitFraction >= 0.5,
      probes: probes().map(({ x, y }) => {
        const i = (y * map.width + x) * 3;
        return { x, y, normal: [round(normals[i]), round(normals[i + 1]), round(normals[i + 2])] };
      }),
      out: opt.out ?? null,
      out_format: opt.out ? 'raw float32, height * width * 3, OpenGL camera space' : null,
    };
  },
};

const run = commands[command ?? ''];
if (!run) {
  fail(`commands: ${Object.keys(commands).join(', ')}`);
}
console.log(JSON.stringify(await run(), null, 2));
