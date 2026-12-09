// Decoders for the perception maps Nano Banana 3 paints: depth, surface
// normals and segmentation. No dependencies: run with Bun 1.4 or later.
// Tested on 2026-12-09 with Bun 1.4.4.
//
// Run with no command to list the commands. Every command prints one JSON
// object. Boxes are [x0, y0, x1, y1], both corners inside. --probe takes x,y in
// pixels of the map as loaded (after --size) and can be repeated. --size
// resizes the map with nearest-neighbour, the only safe way to resize one.

import { parseArgs } from 'node:util';
import {
  components,
  encodePng,
  fail,
  labelBoxes,
  load,
  parseSize,
  percent,
  type Raster,
  round,
  save,
  type Size,
  usageError,
  writeMask,
} from './image';

const USAGE: Record<string, string> = {
  depth: 'depth <depth-map.png> [--out depth-mm.png] [--scale N] [--size WxH] [--probe x,y]',
  normals: 'normals <normal-map.png> [--out normals.f32] [--size WxH] [--probe x,y]',
  palette: 'palette <map.png> --legend "mug=#FF0000;plant=0,255,0" [--out prefix] [--size WxH]',
  instances: 'instances <map.png> [--out prefix] [--min PERCENT] [--size WxH]',
};

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string' },
    size: { type: 'string' },
    scale: { type: 'string', default: '1' },
    probe: { type: 'string', multiple: true },
    legend: { type: 'string' },
    min: { type: 'string', default: '0.02' },
  },
});
const [command, ...files] = positionals;

const need = (count: number) => {
  if (files.length < count) {
    usageError('maps.ts', USAGE, command);
  }
};
const scale = Number(opt.scale);
if (!(scale > 0)) {
  fail('--scale is a number above 0');
}
const minPercent = Number(opt.min);
if (!(minPercent >= 0)) {
  fail('--min is a share of the image in percent, 0 or more');
}

const probes = (map: Size) =>
  (opt.probe ?? []).map((pair) => {
    const [x, y] = pair.split(',').map(Number);
    if (!(Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < map.width && y < map.height)) {
      fail(`--probe ${pair} is outside the ${map.width}x${map.height} map`);
    }
    return { x, y };
  });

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

const hex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((value) => Math.round(value).toString(16).padStart(2, '0').toUpperCase()).join('')}`;
const colourDistance = (map: Raster, p: number, r: number, g: number, b: number) =>
  Math.hypot(map.data[p * 4] - r, map.data[p * 4 + 1] - g, map.data[p * 4 + 2] - b);

// One mask and one summary line for each group of pixels.
const describe = (map: Size, owner: Int32Array, groups: number, names: string[], colours: string[]) => {
  const total = map.width * map.height;
  return labelBoxes(owner, groups, map.width, () => true).map((entry, index) => {
    let out: string | null = null;
    if (opt.out && entry.pixels > 0) {
      const mask = Buffer.alloc(total);
      for (let p = 0; p < total; p++) {
        if (owner[p] === index + 1) {
          mask[p] = 255;
        }
      }
      out = `${opt.out}-${names[index]}.png`;
      writeMask(mask, map.width, map.height, out);
    }
    return {
      label: names[index],
      colour: colours[index],
      area_pct: percent(entry.pixels, total),
      bbox_xyxy: entry.pixels > 0 ? [entry.x0, entry.y0, entry.x1, entry.y1] : null,
      out,
    };
  });
};

const commands: Record<string, () => Promise<object>> = {
  // The depth colour walks seven edges of the RGB cube, near to far:
  // black, red, yellow, green, cyan, blue, magenta, white. w is the distance
  // along that path over 7, and metres = 10 * ((1 - w) ^ -0.5 - 1).
  depth: async () => {
    need(1);
    const map = await load(files[0], parseSize(opt.size), 'nearest');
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
      save(opt.out, encodePng(millimetres, map.width, map.height, 0, 16));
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
    const map = await load(files[0], parseSize(opt.size), 'nearest');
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
      save(opt.out, Buffer.from(normals.buffer));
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

  // A map painted with colours you chose. Each pixel goes to the nearest
  // legend colour, or to black, and to nothing when it is farther than 140
  // from all of them: the cookbook's cut-off.
  palette: async () => {
    need(1);
    const legend = (opt.legend ?? '').split(';').filter((entry) => entry.trim()).map((entry) => {
      const [label, colour] = entry.split('=').map((part) => part.trim());
      const rgb = /^#[0-9a-f]{6}$/i.test(colour ?? '')
        ? [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16))
        : /^\d{1,3},\s*\d{1,3},\s*\d{1,3}$/.test(colour ?? '')
          ? colour.split(',').map(Number)
          : [];
      // The label becomes part of a file name.
      if (!/^[\w.-]+$/.test(label ?? '') || rgb.length !== 3 || rgb.some((value) => value > 255)) {
        fail(`bad legend entry "${entry.trim()}": write label=#RRGGBB or label=R,G,B, entries split by ; and labels of letters, digits, - _ .`);
      }
      return { label, rgb };
    });
    if (new Set(legend.map((entry) => entry.label)).size !== legend.length) {
      fail('two legend entries share a label');
    }
    if (legend.length === 0) {
      usageError('maps.ts', USAGE, 'palette');
    }
    const map = await load(files[0], parseSize(opt.size), 'nearest');
    const total = map.width * map.height;
    const owner = new Int32Array(total);
    let unassigned = 0;
    for (let p = 0; p < total; p++) {
      let best = colourDistance(map, p, 0, 0, 0);
      let pick = 0;
      for (const [index, entry] of legend.entries()) {
        const distance = colourDistance(map, p, entry.rgb[0], entry.rgb[1], entry.rgb[2]);
        if (distance < best) {
          best = distance;
          pick = index + 1;
        }
      }
      if (best > 140) {
        unassigned++;
      } else {
        owner[p] = pick;
      }
    }
    return {
      width: map.width,
      height: map.height,
      classes: describe(
        map,
        owner,
        legend.length,
        legend.map((entry) => entry.label),
        legend.map((entry) => hex(entry.rgb[0], entry.rgb[1], entry.rgb[2])),
      ),
      unassigned_pct: percent(unassigned, total),
    };
  },

  // A map where every object has its own flat colour on black. Touching
  // pixels within 36 of a group's first colour form a group. Two groups are
  // one object split in two when their mean colours are within 22 and they sit
  // close together, the cookbook's test: the box around both is at most five
  // times their two boxes. Groups under --min percent of the image are dropped.
  instances: async () => {
    need(1);
    const map = await load(files[0], parseSize(opt.size), 'nearest');
    const total = map.width * map.height;
    const { labels, count } = components(
      map.width,
      map.height,
      (p) => colourDistance(map, p, 0, 0, 0) > 36,
      (seed, p) =>
        colourDistance(map, p, map.data[seed * 4], map.data[seed * 4 + 1], map.data[seed * 4 + 2]) <= 36,
    );
    const sums = Array.from({ length: count }, () => ({ r: 0, g: 0, b: 0 }));
    for (let p = 0; p < total; p++) {
      if (labels[p] === 0) {
        continue;
      }
      const sum = sums[labels[p] - 1];
      sum.r += map.data[p * 4];
      sum.g += map.data[p * 4 + 1];
      sum.b += map.data[p * 4 + 2];
    }
    const boxes = labelBoxes(labels, count, map.width, () => true);
    const area = (box: { x0: number; y0: number; x1: number; y1: number }) => (box.x1 - box.x0 + 1) * (box.y1 - box.y0 + 1);
    // Large groups first, so a fragment joins the object beside it.
    const order = boxes.map((_, index) => index).filter((index) => boxes[index].pixels >= (total * minPercent) / 100);
    order.sort((a, b) => boxes[b].pixels - boxes[a].pixels);
    const objects: { r: number; g: number; b: number; x0: number; y0: number; x1: number; y1: number }[] = [];
    const objectOf = new Int32Array(count);
    for (const index of order) {
      const box = boxes[index];
      const mean = { r: sums[index].r / box.pixels, g: sums[index].g / box.pixels, b: sums[index].b / box.pixels };
      let found = objects.findIndex((object) => {
        const around = {
          x0: Math.min(object.x0, box.x0),
          y0: Math.min(object.y0, box.y0),
          x1: Math.max(object.x1, box.x1),
          y1: Math.max(object.y1, box.y1),
        };
        return (
          Math.hypot(object.r - mean.r, object.g - mean.g, object.b - mean.b) <= 22 &&
          area(around) <= 5 * (area(object) + area(box))
        );
      });
      if (found < 0) {
        objects.push({ ...mean, x0: box.x0, y0: box.y0, x1: box.x1, y1: box.y1 });
        found = objects.length - 1;
      } else {
        const object = objects[found];
        object.x0 = Math.min(object.x0, box.x0);
        object.y0 = Math.min(object.y0, box.y0);
        object.x1 = Math.max(object.x1, box.x1);
        object.y1 = Math.max(object.y1, box.y1);
      }
      objectOf[index] = found + 1;
    }
    const owner = new Int32Array(total);
    for (let p = 0; p < total; p++) {
      if (labels[p] !== 0) {
        owner[p] = objectOf[labels[p] - 1];
      }
    }
    return {
      width: map.width,
      height: map.height,
      count: objects.length,
      instances: describe(
        map,
        owner,
        objects.length,
        objects.map((_, index) => String(index)),
        objects.map((object) => hex(object.r, object.g, object.b)),
      ),
    };
  },
};

const run = commands[command ?? ''];
if (!run) {
  usageError('maps.ts', USAGE);
}
console.log(JSON.stringify(await run(), null, 2));
