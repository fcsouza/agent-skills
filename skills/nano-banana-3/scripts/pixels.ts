// Pixel checks and decoders for Nano Banana 3 output. No dependencies: run
// with Bun 1.4 or later, which decodes and resizes images through Bun.Image.
// Tested on 2026-12-09 with Bun 1.4.4.
//
// Run with no command to list the commands. Inputs may be PNG, JPEG or WebP.
// Every command prints one JSON object. Pixel values are 0 to 255. Boxes are
// [x0, y0, x1, y1], both corners inside. --probe takes x,y in pixels of the
// map as loaded (after --size) and can be repeated.

import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { crc32, deflateSync, inflateSync } from 'node:zlib';

const USAGE: Record<string, string> = {
  alpha: 'alpha <image>',
  clean: 'clean <png> <out.png>',
  layers: 'layers <source> <layer0> <layer1> [...] [--out recomposed.png] [--region fg.png --grow 6]',
  diff: 'diff <a> <b> [--mask mask.png]',
  restore: 'restore <original> <edited> <mask> <out.png>',
  mask: 'mask <map-or-cutout> <out.png> [--grow 14] [--size WxH]',
  cut: 'cut <source> <mask-or-cutout> <out.png>',
  depth: 'depth <depth-map.png> [--out depth-mm.png] [--scale 10] [--size WxH] [--probe x,y]',
  normals: 'normals <normal-map.png> [--out normals.f32] [--size WxH] [--probe x,y]',
};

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

function fail(message: string): never {
  console.error(`pixels: ${message}`);
  process.exit(1);
}
const need = (count: number) => {
  if (files.length < count) {
    fail(`usage: bun pixels.ts ${USAGE[command]}`);
  }
};
const round = (value: number, digits = 2) => Number(value.toFixed(digits));
const percent = (count: number, total: number) => round((count / Math.max(1, total)) * 100);

const grow = Number(opt.grow);
if (!(Number.isInteger(grow) && grow >= 0)) {
  fail('--grow is a whole number of pixels, 0 or more');
}
const scale = Number(opt.scale);
if (!(scale > 0)) {
  fail('--scale is a number above 0');
}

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
// caller is about to resample it.
const sizeWarnings = async (reference: Size, others: string[]) => {
  const warnings: string[] = [];
  for (const file of others) {
    const native = await new Bun.Image(file).metadata();
    if (native.width !== reference.width || native.height !== reference.height) {
      warnings.push(`${file} is ${native.width}x${native.height}, resampled to ${reference.width}x${reference.height}`);
    }
  }
  return warnings;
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
const probes = (map: Size) =>
  (opt.probe ?? []).map((pair) => {
    const [x, y] = pair.split(',').map(Number);
    if (!(Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < map.width && y < map.height)) {
      fail(`--probe ${pair} is outside the ${map.width}x${map.height} map`);
    }
    return { x, y };
  });
const isWhite = (mask: Raster, p: number) =>
  (mask.data[p * 4] + mask.data[p * 4 + 1] + mask.data[p * 4 + 2]) / 3 > 127;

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

// Grow the white area of a one-channel mask by a square of `by` pixels: one
// pass along rows, one along columns.
const growMask = (binary: Buffer, width: number, height: number, by: number) => {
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
  return points.map((point) =>
    sample.length === 0 ? null : round(sample[Math.min(sample.length - 1, Math.floor(sample.length * point))]),
  );
};

const commands: Record<string, () => Promise<object>> = {
  alpha: async () => {
    need(1);
    return alphaStats(await load(files[0]));
  },

  // Transparent pixels still carry colour, a grey noise. A resize that does not
  // premultiply alpha pulls that colour into the edge. This clears every pixel
  // with alpha under 16 to transparent black.
  clean: async () => {
    need(2);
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
    need(3);
    const source = await load(files[0]);
    const size = { width: source.width, height: source.height };
    const total = source.width * source.height;
    const warnings = await sizeWarnings(size, files.slice(1));
    const report: object[] = [];
    const stack: Raster[] = [];
    for (const [index, file] of files.slice(1).entries()) {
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
    const foreground = Buffer.alloc(total);
    for (const layer of stack.slice(1)) {
      for (let p = 0; p < total; p++) {
        const alpha = layer.data[p * 4 + 3] / 255;
        if (alpha === 0) {
          continue;
        }
        if (layer.data[p * 4 + 3] >= 16) {
          foreground[p] = 255;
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
      writeMask(growMask(foreground, size.width, size.height, grow), size.width, size.height, opt.region);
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
    need(2);
    const a = await load(files[0]);
    const size = { width: a.width, height: a.height };
    const b = await load(files[1], size);
    if (!opt.mask) {
      return { ...size, all: diffStats(a, b, () => true), warnings: await sizeWarnings(size, [files[1]]) };
    }
    const mask = await load(opt.mask, size, 'nearest');
    return {
      ...size,
      inside_mask: diffStats(a, b, (p) => isWhite(mask, p)),
      outside_mask: diffStats(a, b, (p) => !isWhite(mask, p)),
      warnings: await sizeWarnings(size, [files[1], opt.mask]),
    };
  },

  // A hard mask keeps unmasked pixels close, not identical. This puts the
  // original pixels back everywhere the mask is black.
  restore: async () => {
    need(4);
    const original = await load(files[0]);
    const size = { width: original.width, height: original.height };
    const edited = await load(files[1], size);
    const mask = await load(files[2], size, 'nearest');
    const out = Buffer.from(original.data);
    let kept = 0;
    for (let p = 0; p < size.width * size.height; p++) {
      if (isWhite(mask, p)) {
        edited.data.copy(out, p * 4, p * 4, p * 4 + 4);
      } else {
        kept++;
      }
    }
    writeRgba(out, size, files[3]);
    return {
      ...size,
      out: files[3],
      restored_pct: percent(kept, size.width * size.height),
      warnings: await sizeWarnings(size, [files[1], files[2]]),
    };
  },

  // Build a hard mask from a white-on-black segmentation map, or from the
  // alpha channel of a cutout or layer. --size gives the mask the base
  // image's pixel size, which the API requires.
  mask: async () => {
    need(2);
    const source = await load(files[0], requestedSize(), 'nearest');
    const { width, height } = source;
    const total = width * height;
    const stats = alphaStats(source);
    // A cutout has a real share of empty pixels; one stray pixel does not count.
    const fromAlpha = stats.empty_pct + stats.trace_pct > 0.5;
    const binary = Buffer.alloc(total);
    let white = 0;
    for (let p = 0; p < total; p++) {
      if (fromAlpha ? source.data[p * 4 + 3] >= 128 : isWhite(source, p)) {
        binary[p] = 255;
        white++;
      }
    }
    if (white === 0) {
      fail('the mask would be all black: nothing to edit');
    }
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

  // The source's own pixels, cut to an object. The shape comes from the alpha
  // of a cutout or layer, or from the white of a mask.
  cut: async () => {
    need(3);
    const source = await load(files[0]);
    const size = { width: source.width, height: source.height };
    const shape = await load(files[1], size, 'nearest');
    const stats = alphaStats(shape);
    const fromAlpha = stats.empty_pct + stats.trace_pct > 0.5;
    for (let p = 0; p < size.width * size.height; p++) {
      const alpha = fromAlpha ? shape.data[p * 4 + 3] : isWhite(shape, p) ? 255 : 0;
      if (alpha < 16) {
        source.data.fill(0, p * 4, p * 4 + 4);
      } else {
        source.data[p * 4 + 3] = alpha;
      }
    }
    writeRgba(source.data, size, files[2]);
    return {
      out: files[2],
      shape_from: fromAlpha ? 'alpha' : 'white',
      ...alphaStats(source),
      warnings: await sizeWarnings(size, [files[1]]),
    };
  },

  // The depth colour walks seven edges of the RGB cube, near to far:
  // black, red, yellow, green, cyan, blue, magenta, white. w is the distance
  // along that path over 7, and metres = 10 * ((1 - w) ^ -0.5 - 1).
  depth: async () => {
    need(1);
    const map = await load(files[0], requestedSize(), 'nearest');
    const total = map.width * map.height;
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
      // reading: ok, far (white, past about 100 m), or none (not a depth colour).
      probes: probes(map).map(({ x, y }) => {
        const value = metres[y * map.width + x];
        if (Number.isNaN(value)) {
          return { x, y, metres: null, reading: 'none' };
        }
        return Number.isFinite(value)
          ? { x, y, metres: round(value), reading: 'ok' }
          : { x, y, metres: null, reading: 'far' };
      }),
      out: opt.out ?? null,
      out_unit: opt.out ? '16-bit PNG, millimetres, 0 = no reading, 65535 = 65.5 m or farther' : null,
    };
  },

  // RGB to a unit vector, then flip x: the map paints left-facing surfaces red.
  // Output is OpenGL camera space: +x right, +y up, +z toward the viewer.
  normals: async () => {
    need(1);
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
      probes: probes(map).map(({ x, y }) => {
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
  fail(`usage:\n${Object.values(USAGE).map((line) => `  bun pixels.ts ${line}`).join('\n')}`);
}
console.log(JSON.stringify(await run(), null, 2));
