// Pixel checks and asset tools for Nano Banana 3 output. No dependencies: run
// with Bun 1.4 or later. Tested on 2026-12-09 with Bun 1.4.4.
//
// Run with no command to list the commands. Inputs may be PNG, JPEG or WebP.
// Every command prints one JSON object. Pixel values are 0 to 255. Boxes are
// [x0, y0, x1, y1], both corners inside.

import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import {
  alphaStats,
  components,
  fail,
  growMask,
  isWhite,
  labelBoxes,
  load,
  parseSize,
  percent,
  type Raster,
  round,
  sizeWarnings,
  usageError,
  writeMask,
  writeRgba,
} from './image';

const USAGE: Record<string, string> = {
  alpha: 'alpha <image>',
  clean: 'clean <png> <out.png>',
  fit: 'fit <image> <out.png|out.jpg|out.webp>',
  layers: 'layers <source> <layer0> <layer1> [...] [--out recomposed.png] [--region fg.png --grow N]',
  diff: 'diff <a> <b> [--mask mask.png]',
  restore: 'restore <original> <edited> <mask> <out.png>',
  mask: 'mask <map-or-cutout> <out.png> [--grow N] [--size WxH]',
  cut: 'cut <source> <mask-or-cutout> <out.png>',
  slice: 'slice <image> <out-prefix> --grid COLSxROWS',
  sprites: 'sprites <sheet.png> <out-prefix> [--gap N] [--pad N]',
};

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string' },
    mask: { type: 'string' },
    region: { type: 'string' },
    grow: { type: 'string', default: '0' },
    size: { type: 'string' },
    grid: { type: 'string' },
    gap: { type: 'string', default: '8' },
    pad: { type: 'string', default: '4' },
  },
});
const [command, ...files] = positionals;

const need = (count: number) => {
  if (files.length < count) {
    usageError('pixels.ts', USAGE, command);
  }
};
const wholeNumber = (name: 'grow' | 'gap' | 'pad') => {
  const value = Number(opt[name]);
  if (!(Number.isInteger(value) && value >= 0)) {
    fail(`--${name} is a whole number of pixels, 0 or more`);
  }
  return value;
};
const grow = wholeNumber('grow');
const gap = wholeNumber('gap');
const pad = wholeNumber('pad');

// A hard-mask base must fit inside the 2K tier, about 4.19 megapixels. Tested on
// 2026-12-09: a 4.09 megapixel base was accepted and a 12.2 megapixel one was
// refused. The limit between them was not probed, so this stays a little under
// the smallest 2K size in the table (704x5632, 3.96 megapixels) rounded up.
const MAX_BASE_PIXELS = 4_000_000;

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

// A cutout has a real share of empty pixels; one stray pixel does not count.
const hasRealAlpha = (image: Raster) => {
  const stats = alphaStats(image);
  return stats.empty_pct + stats.trace_pct > 0.5;
};

const crop = (image: Raster, x0: number, y0: number, width: number, height: number) => {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    image.data.copy(data, y * width * 4, ((y0 + y) * image.width + x0) * 4, ((y0 + y) * image.width + x0 + width) * 4);
  }
  return { data, width, height };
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

  // An upright copy small enough to be a hard-mask base: EXIF rotation applied,
  // scaled down to the 2K tier when larger. The format follows the extension.
  fit: async () => {
    need(2);
    const source = await load(files[0]);
    if (!/\.(png|jpe?g|webp)$/i.test(files[1])) {
      fail('the output must end in .png, .jpg, .jpeg or .webp');
    }
    const scale = Math.min(1, Math.sqrt(MAX_BASE_PIXELS / (source.width * source.height)));
    const width = Math.floor(source.width * scale);
    const height = Math.floor(source.height * scale);
    mkdirSync(dirname(files[1]), { recursive: true });
    await new Bun.Image(files[0]).resize(width, height).write(files[1]);
    return {
      out: files[1],
      width,
      height,
      source: `${source.width}x${source.height}`,
      scaled: scale < 1,
    };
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
  // original pixels back everywhere the mask is black. The original sets the
  // size, so an edit made on a smaller copy comes back at full size.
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
    const source = await load(files[0], parseSize(opt.size), 'nearest');
    const { width, height } = source;
    const total = width * height;
    const fromAlpha = hasRealAlpha(source);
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
    const fromAlpha = hasRealAlpha(shape);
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

  // Cut an image into a grid of equal cells, row by row: the panels of a
  // sheet that holds several maps, or the frames of a strict sprite grid.
  slice: async () => {
    need(2);
    const [columns, rows] = (opt.grid ?? '').split('x').map(Number);
    if (!(Number.isInteger(columns) && Number.isInteger(rows) && columns > 0 && rows > 0)) {
      fail('--grid is COLSxROWS, such as 4x2');
    }
    const image = await load(files[0]);
    const width = Math.floor(image.width / columns);
    const height = Math.floor(image.height / rows);
    const cells: object[] = [];
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const cell = crop(image, column * width, row * height, width, height);
        const out = `${files[1]}-${cells.length}.png`;
        writeRgba(cell.data, cell, out);
        const stats = alphaStats(cell);
        cells.push({ out, covered_pct: stats.covered_pct, bbox_xyxy: stats.bbox_xyxy });
      }
    }
    return {
      cell_width: width,
      cell_height: height,
      unused_right: image.width - width * columns,
      unused_bottom: image.height - height * rows,
      cells,
    };
  },

  // Find each sprite on a transparent sheet by its alpha, wherever the model
  // put it, and write frames of one size with every sprite standing on the
  // same baseline. Parts about --gap pixels apart or closer count as one sprite.
  sprites: async () => {
    need(2);
    const sheet = await load(files[0]);
    const { width, height } = sheet;
    const solid = Buffer.alloc(width * height);
    for (let p = 0; p < width * height; p++) {
      solid[p] = sheet.data[p * 4 + 3] >= 16 ? 255 : 0;
    }
    // Growing both parts by half the gap joins parts up to one gap apart.
    const joined = growMask(solid, width, height, Math.ceil(gap / 2));
    const { labels, count } = components(
      width,
      height,
      (p) => joined[p] !== 0,
      () => true,
    );
    const found = labelBoxes(labels, count, width, (p) => solid[p] !== 0).map((box, index) => ({ ...box, label: index + 1 }));
    const kept = found.filter((box) => box.pixels >= width * height * 0.0005);
    if (kept.length === 0) {
      fail('no sprites found: is the sheet transparent?');
    }
    // Read the sheet like text: rows top to bottom, each row left to right.
    // A row is a band of sprites that overlap vertically. A sprite joins the
    // band when at least half of the smaller of the two heights, its own or
    // the band's, lies inside the band. So a short sprite at the top of a
    // row, a tall frame on a shared baseline and a sword that reaches into
    // the next row all stay in their rows. This is a rule of thumb, not a
    // proof: the output gives `rows` so the caller can check it against the
    // grid asked for, and `slice --grid` cuts by a fixed grid instead.
    const centre = (box: (typeof kept)[number]) => (box.y0 + box.y1) / 2;
    kept.sort((a, b) => centre(a) - centre(b));
    const rows: (typeof kept)[] = [];
    let top = 0;
    let bottom = -1;
    for (const box of kept) {
      const inside = Math.min(box.y1, bottom) - Math.max(box.y0, top) + 1;
      if (inside * 2 < Math.min(box.y1 - box.y0, bottom - top) + 1) {
        rows.push([]);
        top = box.y0;
        bottom = box.y1;
      }
      rows[rows.length - 1].push(box);
      top = Math.min(top, box.y0);
      bottom = Math.max(bottom, box.y1);
    }
    const ordered = rows.flatMap((row) => row.sort((a, b) => a.x0 - b.x0));
    const frameWidth = Math.max(...ordered.map((box) => box.x1 - box.x0 + 1)) + pad * 2;
    const frameHeight = Math.max(...ordered.map((box) => box.y1 - box.y0 + 1)) + pad * 2;
    const frames = ordered.map((box, index) => {
      const spriteWidth = box.x1 - box.x0 + 1;
      const spriteHeight = box.y1 - box.y0 + 1;
      const frame = Buffer.alloc(frameWidth * frameHeight * 4);
      const left = Math.floor((frameWidth - spriteWidth) / 2);
      const top = frameHeight - pad - spriteHeight;
      // Only this sprite's pixels: a neighbour can reach into its box.
      for (let y = 0; y < spriteHeight; y++) {
        for (let x = 0; x < spriteWidth; x++) {
          const p = (box.y0 + y) * width + box.x0 + x;
          if (solid[p] && labels[p] === box.label) {
            sheet.data.copy(frame, ((top + y) * frameWidth + left + x) * 4, p * 4, p * 4 + 4);
          }
        }
      }
      const out = `${files[1]}-${index}.png`;
      writeRgba(frame, { width: frameWidth, height: frameHeight }, out);
      return { out, row: rows.findIndex((row) => row.includes(box)), bbox_xyxy: [box.x0, box.y0, box.x1, box.y1], width: spriteWidth, height: spriteHeight };
    });
    return {
      sprites: frames.length,
      rows: rows.length,
      dropped_specks: found.length - kept.length,
      frame_width: frameWidth,
      frame_height: frameHeight,
      frames,
    };
  },
};

const run = commands[command ?? ''];
if (!run) {
  usageError('pixels.ts', USAGE);
}
console.log(JSON.stringify(await run(), null, 2));
