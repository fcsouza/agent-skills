#!/usr/bin/env bun
/**
 * Cuts a 16-tile corner set (dual grid) from two seamless material pictures and
 * a border style. The image model paints the materials; this code draws every
 * edge, so no model has to get a seam right.
 *
 *   bun autotile.ts seam <picture>
 *   bun autotile.ts build <lower> <upper> <out-dir> [--tile 64] [--variants 3] [--pad 2]
 *     [--map 20x12] [--seed 1] [--name terrain] [--nearest] [--warp 0.05] [--waves 2]
 *     [--corner PX] [--outline 2:0.45] [--shadow 3:0.3] [--soft 0]
 *
 * Contract
 * - A tile's mask is TL=1, TR=2, BL=4, BR=8: which of its corners are the upper
 *   material. In a dual grid the corners are the cells of the data grid, so a
 *   data grid of W+1 by H+1 cells draws W by H tiles, shifted half a tile.
 * - Atlas: 4 columns, tile `mask + 16 * variant`, each tile extruded by `pad`
 *   pixels, so margin = pad and spacing = 2 * pad.
 * - Variants differ inside only. The pixels on their border are the base tile's, so any
 *   variant fits beside any other.
 * - `build` proves the seams: a random map assembled from the tiles equals the
 *   same map rendered in one pass, pixel for pixel. A second run with noise
 *   that does not wrap must fail that comparison.
 *
 * Units: pixels of the output tile. `warp` and `--corner` shape the edge,
 * `shade` is the share of light removed, 0 to 1. Defaults are starting values.
 *
 * Ported from agent-sprite-forge skills/codeart2d/scripts/autotile_build.py
 * (the seam proof and its detuned control)
 * (MIT, Copyright (c) 2026 0x0funky), see NOTICE.md.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { fail, load, type Raster, save, writeRgba } from './image';

export interface Style {
	/** Edge wobble, as a share of the tile. */
	warp: number;
	/** Whole noise cycles per tile. */
	waves: number;
	/** Pixels the edge runs straight out of a tile side before it turns. Undefined: the smallest safe value. */
	corner?: number;
	/** Dark rim inside the upper material. */
	outline: { width: number; shade: number };
	/** Shadow the upper material casts on the lower one, toward the lower right. */
	shadow: { width: number; shade: number };
	/** Width in pixels of a soft blend between the materials. 0 is a hard edge. */
	soft: number;
}

export const DEFAULT_STYLE: Style = {
	warp: 0.05,
	waves: 2,
	outline: { width: 2, shade: 0.45 },
	shadow: { width: 3, shade: 0.3 },
	soft: 0,
};

export interface Options {
	tile: number;
	seed: number;
	variants: number;
	style: Style;
	nearest?: boolean;
	/** The control: noise that does not wrap at the tile edge. */
	detune?: boolean;
}

/** Atlas position of a mask and variant. */
export const tileIndex = (mask: number, variant = 0): number => mask + 16 * variant;

/** Mask of the display tile at (cx, cy) over a data grid of 0 (lower) and 1 (upper). */
export function maskAt(grid: readonly (readonly number[])[], cx: number, cy: number): number {
	const at = (x: number, y: number) => {
		const row = grid[Math.min(grid.length - 1, Math.max(0, y))] ?? [];
		return row[Math.min(row.length - 1, Math.max(0, x))] ? 1 : 0;
	};
	return at(cx, cy) + 2 * at(cx + 1, cy) + 4 * at(cx, cy + 1) + 8 * at(cx + 1, cy + 1);
}

// ------------------------------------------------------------------ the wrap seam

export interface AxisSeam {
	/** Mean colour step across the wrap, 0 to 255. */
	wrap: number;
	/** Median step between neighbouring columns (or rows) inside the picture. */
	typical: number;
	/** 99th percentile of those steps. */
	limit: number;
	ok: boolean;
}

/** Does the picture tile? Compares the step across each wrap with the steps inside. */
export function wrapSeam(image: Raster): { x: AxisSeam; y: AxisSeam; ok: boolean } {
	const { width, height, data } = image;
	const axis = (long: number, short: number, at: (i: number, j: number) => number): AxisSeam => {
		if (long < 8) throw new Error(`a ${width}x${height} picture is too small to measure`);
		const step = (a: number, b: number) => {
			let sum = 0;
			for (let j = 0; j < short; j++) {
				const p = at(a, j);
				const q = at(b, j);
				for (let c = 0; c < 3; c++) sum += Math.abs((data[p + c] ?? 0) - (data[q + c] ?? 0));
			}
			return sum / (short * 3);
		};
		const inner = Array.from({ length: long - 1 }, (_, i) => step(i, i + 1)).sort((a, b) => a - b);
		const rank = (q: number) => inner[Math.min(inner.length - 1, Math.floor(q * inner.length))] ?? 0;
		const wrap = step(long - 1, 0);
		const limit = rank(0.99);
		// The slack keeps a flat or a very clean picture from failing on noise.
		return { wrap, typical: rank(0.5), limit, ok: wrap <= limit * 1.15 + 2 };
	};
	const x = axis(width, height, (i, j) => (j * width + i) * 4);
	const y = axis(height, width, (i, j) => (i * width + j) * 4);
	return { x, y, ok: x.ok && y.ok };
}

/** Area average (or nearest) down to `size`. A picture that wraps still wraps after it. */
export function resample(source: Raster, size: number, nearest = false): Raster {
	const { width, height, data } = source;
	const out = Buffer.alloc(size * size * 4);
	const span = (i: number, from: number): Array<[number, number]> => {
		if (nearest) return [[Math.min(from - 1, Math.floor(((i + 0.5) * from) / size)), 1]];
		const a = (i * from) / size;
		const b = ((i + 1) * from) / size;
		const parts: Array<[number, number]> = [];
		for (let k = Math.floor(a); k < b; k++) parts.push([k % from, Math.min(k + 1, b) - Math.max(k, a)]);
		return parts;
	};
	for (let y = 0; y < size; y++) {
		const rows = span(y, height);
		for (let x = 0; x < size; x++) {
			const sum = [0, 0, 0];
			let total = 0;
			for (const [sy, wy] of rows) {
				for (const [sx, wx] of span(x, width)) {
					const p = (sy * width + sx) * 4;
					for (let c = 0; c < 3; c++) sum[c] = (sum[c] ?? 0) + (data[p + c] ?? 0) * wx * wy;
					total += wx * wy;
				}
			}
			for (let c = 0; c < 3; c++) out[(y * size + x) * 4 + c] = Math.round((sum[c] ?? 0) / total);
			out[(y * size + x) * 4 + 3] = 255;
		}
	}
	return { data: out, width: size, height: size };
}

function checkMaterial(image: Raster, label: string, tile: number): void {
	if (image.width !== image.height) throw new Error(`${label}: ${image.width}x${image.height} is not square`);
	if (image.width < tile) throw new Error(`${label}: ${image.width}px is smaller than the ${tile}px tile`);
	for (let p = 3; p < image.data.length; p += 4) {
		if (image.data[p] !== 255) throw new Error(`${label}: a material must be opaque`);
	}
	const seam = wrapSeam(image);
	for (const [name, axis] of [['left and right', seam.x], ['top and bottom', seam.y]] as const) {
		if (!axis.ok) {
			throw new Error(
				`${label}: does not tile: the ${name} edges differ by ${axis.wrap.toFixed(1)} levels, ` +
					`the picture's own steps stay under ${axis.limit.toFixed(1)}. Paint it seamless first.`,
			);
		}
	}
}

// ------------------------------------------------------------------ noise and shape

function random(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), state | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Sines with whole cycles per tile, in -1..1. Integer phases make it repeat bit for bit. */
function periodic(tile: number, waves: number, seed: number, detune: boolean): (x: number, y: number) => number {
	const next = random(seed);
	const terms: Array<[number, number, number, number]> = [];
	let weight = 0;
	while (terms.length < 5) {
		const kx = Math.floor(next() * (2 * waves + 1)) - waves;
		const ky = Math.floor(next() * (2 * waves + 1)) - waves;
		if (kx === 0 && ky === 0) continue;
		const amplitude = 0.4 + next() * 0.6;
		weight += amplitude;
		terms.push([kx + (detune ? 0.5 : 0), ky + (detune ? 0.5 : 0), amplitude, next() * Math.PI * 2]);
	}
	// x and y are whole pixel numbers; the sample sits at the pixel centre.
	return (x, y) => {
		let sum = 0;
		for (const [kx, ky, amplitude, phase] of terms) {
			const turns = kx * (2 * x + 1) + ky * (2 * y + 1);
			const wrapped = ((turns % (2 * tile)) + 2 * tile) % (2 * tile);
			sum += amplitude * Math.sin((Math.PI * wrapped) / tile + phase);
		}
		return sum / weight;
	};
}

/**
 * Is (u, v), in tile pixels, the upper material? A lone corner is a square with
 * its inner corner cut. Within `a` of a tile side the edge is straight and
 * depends only on the two corners of that side, which is why tiles fit.
 */
function upperShape(mask: number, u: number, v: number, tile: number, a: number): boolean {
	const h = tile / 2;
	const corner = (bit: number) => {
		const du = bit === 1 || bit === 4 ? u : tile - u;
		const dv = bit === 1 || bit === 2 ? v : tile - v;
		return du < h && dv < h && du + dv < h + a;
	};
	const set = [1, 2, 4, 8].filter((bit) => mask & bit);
	if (set.length === 0) return false;
	if (set.length === 4) return true;
	if (set.length === 3) return !corner(15 - mask);
	if (mask === 3) return v < h;
	if (mask === 12) return v > h;
	if (mask === 5) return u < h;
	if (mask === 10) return u > h;
	return set.some(corner);
}

interface Kit {
	tile: number;
	/** How far a pixel looks for the edge. */
	reach: number;
	corner: number;
	lower: Raster;
	upper: Raster;
	style: Style;
	/** Warped sample point of a pixel. `u`, `v` place it in its own tile for the variant window. */
	warpAt: (x: number, y: number, variant: number, u: number, v: number) => [number, number];
	/** 0 near the tile border, 1 in the middle. */
	window: (u: number, v: number) => number;
	patch: (x: number, y: number) => number;
}

function makeKit(lower: Raster, upper: Raster, options: Options): Kit {
	const { tile, seed, style, variants, nearest, detune = false } = options;
	if (!Number.isInteger(tile) || tile < 8 || tile % 2 !== 0) throw new Error('the tile size is an even number, 8 or more');
	if (!Number.isInteger(variants) || variants < 1 || variants > 16) throw new Error('variants is 1 to 16');
	if (!Number.isInteger(style.waves) || style.waves < 1) throw new Error('waves is a whole number, 1 or more');
	checkMaterial(lower, 'lower', tile);
	checkMaterial(upper, 'upper', tile);
	const amplitude = style.warp * tile;
	const reach = Math.ceil(Math.max(style.outline.width, style.shadow.width, style.soft / 2 + 1));
	// A pixel within `reach` of a side samples at most `amplitude` further in.
	const smallest = Math.ceil(amplitude + reach + 1);
	const corner = style.corner ?? smallest;
	if (amplitude < 0 || corner < smallest || corner > tile / 2) {
		throw new Error(
			`this style cannot fit a ${tile}px tile: the straight run must be ${smallest} to ${tile / 2}px, got ${corner}. ` +
				'Lower warp, outline, shadow or soft, or use a larger tile.',
		);
	}
	const noises = Array.from({ length: variants }, (_, v) =>
		[0, 1].map((axis) => periodic(tile, style.waves, seed * 1009 + v * 17 + axis, detune)),
	);
	// A pixel within `reach` of a side looks `reach` further, and must still see the base noise.
	const margin = reach * 2;
	const window = (u: number, v: number) => {
		const inside = Math.min(u, v, tile - u, tile - v) - margin;
		const t = Math.min(1, Math.max(0, inside / (tile / 6)));
		return t * t * (3 - 2 * t);
	};
	const warpAt: Kit['warpAt'] = (x, y, variant, u, v) => {
		const w = variant > 0 ? window(u, v) : 0;
		const out = [x + 0.5, y + 0.5] as [number, number];
		for (let axis = 0; axis < 2; axis++) {
			let n = noises[0]?.[axis]?.(x, y) ?? 0;
			if (w > 0) n += w * ((noises[variant]?.[axis]?.(x, y) ?? 0) - n);
			// Steps of 1/256 px keep tile and world arithmetic exact.
			out[axis] = (out[axis] ?? 0) + Math.round(n * amplitude * 256) / 256;
		}
		return out;
	};
	const patchNoise = periodic(tile, style.waves + 1, seed * 1009 + 7, detune);
	return {
		tile,
		reach,
		corner,
		style,
		lower: resample(lower, tile, nearest),
		upper: resample(upper, tile, nearest),
		warpAt,
		window,
		patch: (x, y) => patchNoise(x, y),
	};
}

/** The colour of one pixel. `upper(dx, dy)` answers for the pixel that far away. */
function shade(
	kit: Kit,
	upper: (dx: number, dy: number) => boolean,
	x: number,
	y: number,
	variant: number,
	out: Buffer,
	at: number,
): void {
	const { tile, reach, style } = kit;
	const here = upper(0, 0);
	let distance = Infinity;
	for (let dy = -reach; dy <= reach; dy++) {
		for (let dx = -reach; dx <= reach; dx++) {
			const d = Math.hypot(dx, dy);
			if (d < distance && d <= reach && upper(dx, dy) !== here) distance = d;
		}
	}
	const u = ((x % tile) + tile) % tile;
	const v = ((y % tile) + tile) % tile;
	// A variant takes some patches of the same material from another place in the swatch.
	let su = u;
	let sv = v;
	if (variant > 0 && kit.window(u + 0.5, v + 0.5) * (0.6 + 0.4 * kit.patch(u + variant * 13, v + variant * 29)) > 0.45) {
		su = (u + Math.floor((tile * (variant * 5 + 3)) / 11)) % tile;
		sv = (v + Math.floor((tile * (variant * 7 + 2)) / 13)) % tile;
	}
	const from = (sv * tile + su) * 4;
	let share = here ? 1 : 0;
	if (style.soft > 0 && distance !== Infinity) {
		const signed = here ? distance - 0.5 : 0.5 - distance;
		share = Math.min(1, Math.max(0, 0.5 + signed / style.soft));
	}
	let dark = 0;
	if (here && distance <= style.outline.width) dark = style.outline.shade;
	if (!here) {
		for (let k = 1; k <= style.shadow.width; k++) {
			if (upper(-k, -k)) {
				dark = style.shadow.shade * (1 - (k - 1) / (style.shadow.width + 1));
				break;
			}
		}
	}
	for (let c = 0; c < 3; c++) {
		const mixed = (kit.lower.data[from + c] ?? 0) * (1 - share) + (kit.upper.data[from + c] ?? 0) * share;
		out[at + c] = Math.round(mixed * (1 - dark));
	}
	out[at + 3] = 255;
}

/** One tile, drawn from its mask alone. */
function drawTile(kit: Kit, mask: number, variant: number): Raster {
	const { tile, reach, corner } = kit;
	const side = tile + 2 * reach;
	const field = new Uint8Array(side * side);
	for (let y = -reach; y < tile + reach; y++) {
		for (let x = -reach; x < tile + reach; x++) {
			// Outside the tile the window is 0, so this is what any neighbour draws there.
			const [u, v] = kit.warpAt(x, y, variant, x + 0.5, y + 0.5);
			field[(y + reach) * side + x + reach] = upperShape(mask, u, v, tile, corner) ? 1 : 0;
		}
	}
	const data = Buffer.alloc(tile * tile * 4);
	for (let y = 0; y < tile; y++) {
		for (let x = 0; x < tile; x++) {
			const upper = (dx: number, dy: number) => field[(y + dy + reach) * side + x + dx + reach] === 1;
			shade(kit, upper, x, y, variant, data, (y * tile + x) * 4);
		}
	}
	return { data, width: tile, height: tile };
}

/** The whole map in one pass, in world coordinates, without using any tile. */
function drawWorld(kit: Kit, grid: number[][], picks: number[][]): Raster {
	const { tile, reach, corner } = kit;
	const width = ((grid[0]?.length ?? 1) - 1) * tile;
	const height = (grid.length - 1) * tile;
	const side = width + 2 * reach;
	const field = new Uint8Array(side * (height + 2 * reach));
	for (let y = -reach; y < height + reach; y++) {
		for (let x = -reach; x < width + reach; x++) {
			const home = picks[Math.floor(y / tile)]?.[Math.floor(x / tile)] ?? 0;
			const [wx, wy] = kit.warpAt(x, y, home, (((x % tile) + tile) % tile) + 0.5, (((y % tile) + tile) % tile) + 0.5);
			const cx = Math.floor(wx / tile);
			const cy = Math.floor(wy / tile);
			field[(y + reach) * side + x + reach] = upperShape(maskAt(grid, cx, cy), wx - cx * tile, wy - cy * tile, tile, corner)
				? 1
				: 0;
		}
	}
	const data = Buffer.alloc(width * height * 4);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const upper = (dx: number, dy: number) => field[(y + dy + reach) * side + x + dx + reach] === 1;
			shade(kit, upper, x, y, picks[Math.floor(y / tile)]?.[Math.floor(x / tile)] ?? 0, data, (y * width + x) * 4);
		}
	}
	return { data, width, height };
}

// ------------------------------------------------------------------ set, proof, atlas

export interface TileSet {
	/** `tiles[tileIndex(mask, variant)]`. */
	tiles: Raster[];
	tile: number;
	variants: number;
	corner: number;
	options: Options;
}

export function buildTiles(lower: Raster, upper: Raster, options: Options): TileSet {
	const kit = makeKit(lower, upper, options);
	const tiles: Raster[] = [];
	for (let v = 0; v < options.variants; v++) {
		for (let mask = 0; mask < 16; mask++) tiles.push(drawTile(kit, mask, v));
	}
	return { tiles, tile: options.tile, variants: options.variants, corner: kit.corner, options };
}

export interface Proof {
	pixels: number;
	wrong: number;
	assembled: Raster;
}

/** Assembles a random map of `cols` by `rows` tiles and compares it with one global render. */
export function prove(set: TileSet, lower: Raster, upper: Raster, cols: number, rows: number, seed = 1): Proof {
	const { tile, variants, options } = set;
	const next = random(seed * 31 + 5);
	const grid = Array.from({ length: rows + 1 }, () => Array<number>(cols + 1).fill(0));
	// Blobs plus single cells, so the map has open ground and all 16 masks.
	for (let n = 0; n < Math.ceil((cols * rows) / 14); n++) {
		const cx = next() * cols;
		const cy = next() * rows;
		const radius = 0.8 + next() * 2.2;
		for (const [y, row] of grid.entries()) {
			for (let x = 0; x < row.length; x++) if (Math.hypot(x - cx, y - cy) < radius) row[x] = 1;
		}
	}
	for (const row of grid) {
		for (let x = 0; x < row.length; x++) if (next() < 0.07) row[x] = row[x] ? 0 : 1;
	}
	const picks = Array.from({ length: rows }, () => Array.from({ length: cols }, () => Math.floor(next() * variants)));
	const width = cols * tile;
	const assembled = Buffer.alloc(width * rows * tile * 4);
	for (let cy = 0; cy < rows; cy++) {
		for (let cx = 0; cx < cols; cx++) {
			const source = set.tiles[tileIndex(maskAt(grid, cx, cy), picks[cy]?.[cx])];
			if (!source) throw new Error('missing tile');
			for (let y = 0; y < tile; y++) {
				source.data.copy(assembled, ((cy * tile + y) * width + cx * tile) * 4, y * tile * 4, (y + 1) * tile * 4);
			}
		}
	}
	const world = drawWorld(makeKit(lower, upper, options), grid, picks);
	let wrong = 0;
	for (let p = 0; p < assembled.length; p += 4) {
		if (assembled.readUInt32LE(p) !== world.data.readUInt32LE(p)) wrong++;
	}
	return { pixels: width * rows * tile, wrong, assembled: { data: assembled, width, height: rows * tile } };
}

/** Packs the tiles 4 to a row, each with its edge pixels repeated `pad` times around it. */
export function atlas(set: TileSet, pad: number): Raster {
	if (!Number.isInteger(pad) || pad < 0) throw new Error('pad is a whole number, 0 or more');
	const { tile, tiles } = set;
	const cell = tile + 2 * pad;
	const width = cell * 4;
	const height = cell * (tiles.length / 4);
	const data = Buffer.alloc(width * height * 4);
	const clamp = (value: number) => Math.min(tile - 1, Math.max(0, value));
	for (const [i, source] of tiles.entries()) {
		for (let y = 0; y < cell; y++) {
			for (let x = 0; x < cell; x++) {
				const from = (clamp(y - pad) * tile + clamp(x - pad)) * 4;
				const to = ((Math.floor(i / 4) * cell + y) * width + (i % 4) * cell + x) * 4;
				source.data.copy(data, to, from, from + 4);
			}
		}
	}
	return { data, width, height };
}

/** The two files that describe an atlas: Tiled's `.tsj` and a plain tile list. */
export function describe(set: TileSet, pad: number, name: string, image: string) {
	const { tile, tiles, variants } = set;
	const list = tiles.map((_, id) => ({
		id,
		mask: id % 16,
		variant: Math.floor(id / 16),
		x: pad + (id % 4) * (tile + 2 * pad),
		y: pad + Math.floor(id / 4) * (tile + 2 * pad),
	}));
	const size = { imagewidth: 4 * (tile + 2 * pad), imageheight: (tiles.length / 4) * (tile + 2 * pad) };
	// Wang index 1 is lower, 2 is upper. Order: top, top right, right, ... top left.
	const wangid = (mask: number) => {
		const colour = (bit: number) => (mask & bit ? 2 : 1);
		return [0, colour(2), 0, colour(8), 0, colour(4), 0, colour(1)];
	};
	const tsj = {
		type: 'tileset',
		version: '1.10',
		name,
		tilewidth: tile,
		tileheight: tile,
		tilecount: tiles.length,
		columns: 4,
		margin: pad,
		spacing: 2 * pad,
		image,
		...size,
		wangsets: [
			{
				name,
				type: 'corner',
				tile: -1,
				colors: [
					{ name: 'lower', color: '#3c8c3c', probability: 1, tile: tileIndex(0) },
					{ name: 'upper', color: '#b4783c', probability: 1, tile: tileIndex(15) },
				],
				wangtiles: list.map((t) => ({ tileid: t.id, wangid: wangid(t.mask) })),
			},
		],
	};
	const json = {
		version: 1,
		name,
		image,
		tile,
		margin: pad,
		spacing: 2 * pad,
		columns: 4,
		variants,
		bits: { tl: 1, tr: 2, bl: 4, br: 8 },
		terrains: ['lower', 'upper'],
		tiles: list,
	};
	return { tsj, json };
}

// ------------------------------------------------------------------ CLI

const USAGE = 'usage: bun autotile.ts seam <picture> | build <lower> <upper> <out-dir> [flags, see the file header]';

async function main(): Promise<object> {
	const { values: opt, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			tile: { type: 'string', default: '64' },
			variants: { type: 'string', default: '3' },
			pad: { type: 'string', default: '2' },
			map: { type: 'string', default: '20x12' },
			seed: { type: 'string', default: '1' },
			name: { type: 'string', default: 'terrain' },
			nearest: { type: 'boolean', default: false },
			warp: { type: 'string' },
			waves: { type: 'string' },
			corner: { type: 'string' },
			outline: { type: 'string' },
			shadow: { type: 'string' },
			soft: { type: 'string' },
		},
	});
	const [command, ...files] = positionals;
	const read = async (file: string | undefined) => {
		if (!file || !existsSync(file)) throw new Error(`no such file: ${file ?? '(none)'}\n${USAGE}`);
		return load(file);
	};
	if (command === 'seam') {
		const report = wrapSeam(await read(files[0]));
		if (!report.ok) process.exitCode = 1;
		return report;
	}
	if (command !== 'build' || files.length !== 3) throw new Error(USAGE);
	const number = (text: string, label: string) => {
		const value = Number(text);
		if (text.trim() === '' || !Number.isFinite(value) || value < 0) throw new Error(`${label}: '${text}' is not a number, 0 or more`);
		return value;
	};
	const band = (text: string | undefined, fallback: Style['outline'], label: string) => {
		if (text === undefined) return fallback;
		const [width = '', dim = String(fallback.shade)] = text.split(':');
		return { width: number(width, label), shade: Math.min(1, number(dim, label)) };
	};
	const tile = number(opt.tile, '--tile');
	const [cols = 0, rows = 0] = opt.map.split('x').map(Number);
	if (!(Number.isInteger(cols) && Number.isInteger(rows) && cols > 0 && rows > 0)) throw new Error('--map is COLSxROWS, such as 20x12');
	const style: Style = {
		warp: opt.warp === undefined ? DEFAULT_STYLE.warp : number(opt.warp, '--warp'),
		waves: opt.waves === undefined ? DEFAULT_STYLE.waves : number(opt.waves, '--waves'),
		outline: band(opt.outline, DEFAULT_STYLE.outline, '--outline'),
		shadow: band(opt.shadow, DEFAULT_STYLE.shadow, '--shadow'),
		soft: opt.soft === undefined ? DEFAULT_STYLE.soft : number(opt.soft, '--soft'),
		...(opt.corner === undefined ? {} : { corner: number(opt.corner, '--corner') }),
	};
	const [lowerFile, upperFile, outDir = ''] = files;
	const lower = await read(lowerFile);
	const upper = await read(upperFile);
	const options: Options = {
		tile,
		style,
		seed: number(opt.seed, '--seed'),
		variants: number(opt.variants, '--variants'),
		nearest: opt.nearest,
	};
	const set = buildTiles(lower, upper, options);
	const proof = prove(set, lower, upper, cols, rows, options.seed);
	if (proof.wrong > 0) throw new Error(`seam proof failed: ${proof.wrong} of ${proof.pixels} pixels differ`);
	const broken: Options = { ...options, detune: true };
	// Straight borders have no noise to detune, so there is no control to run.
	const control = style.warp > 0 ? prove(buildTiles(lower, upper, broken), lower, upper, cols, rows, options.seed) : undefined;
	if (control?.wrong === 0) throw new Error('the control passed: this proof cannot see a broken seam with this style');
	const pad = number(opt.pad, '--pad');
	const sheet = atlas(set, pad);
	const { tsj, json } = describe(set, pad, opt.name, 'atlas.png');
	writeRgba(sheet.data, sheet, join(outDir, 'atlas.png'));
	writeRgba(proof.assembled.data, proof.assembled, join(outDir, 'preview.png'));
	save(join(outDir, 'tileset.tsj'), Buffer.from(`${JSON.stringify(tsj, null, '\t')}\n`));
	save(join(outDir, 'tiles.json'), Buffer.from(`${JSON.stringify(json, null, '\t')}\n`));
	return {
		out: outDir,
		files: ['atlas.png', 'tileset.tsj', 'tiles.json', 'preview.png'],
		tiles: set.tiles.length,
		tile,
		straight_run_px: set.corner,
		seam: { lower: wrapSeam(lower), upper: wrapSeam(upper) },
		proof: { pixels: proof.pixels, wrong: proof.wrong },
		control_wrong: control?.wrong ?? null,
	};
}

if (import.meta.main) {
	try {
		console.log(JSON.stringify(await main(), null, 2));
	} catch (error) {
		fail(error instanceof Error ? error.message : String(error));
	}
}
