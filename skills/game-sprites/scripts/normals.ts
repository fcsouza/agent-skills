#!/usr/bin/env bun
/**
 * Normal map for a flat sprite, so 3D or 2D lights can round it.
 *
 *   bun normals.ts <frame.png> [more frames] [--strength 1] [--roundness PX]
 *     [--detail 1.2] [--flip-y] [--preview lit.png]
 *
 * Height is a cushion that rises from the outline (`roundness` pixels wide),
 * plus the drawing's own light and dark at a small scale as relief (`detail`).
 * `strength` multiplies the slopes.
 *
 * Contract
 * - Writes `<frame>.normal.png` beside each input, same size, opaque.
 *   Red is x to the right, green is y up (the OpenGL convention that three.js,
 *   Godot and Unity read), blue is out of the screen. `--flip-y` gives y down.
 * - Empty pixels hold the flat normal (128, 128, 255).
 * - Pass all frames of a character in one call: the default roundness comes
 *   from the largest one, so the shape does not breathe between frames.
 *
 * It is a guess from one picture, not geometry: an arm in front of the chest
 * reads as part of the chest. Defaults are starting values.
 *
 * Ported from agent-sprite-forge skills/generate2dmap/scripts/hd2d_pictures.py
 * (`light_normals`) (MIT, Copyright (c) 2026 0x0funky), see NOTICE.md.
 */
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { alphaStats, fail, load, type Raster, writeRgba } from './image';

export interface NormalOptions {
	/** Multiplies the slopes. 0 gives a flat map. */
	strength?: number;
	/** Width in pixels of the rounded rim. */
	roundness?: number;
	/** Weight of the light and dark of the drawing. 0 leaves only the cushion. */
	detail?: number;
	/** Green points down instead of up. */
	flipY?: boolean;
}

/** A quarter of the shorter side of the drawn area. */
export function defaultRoundness(sprite: Raster): number {
	const box = alphaStats(sprite).bbox_xyxy;
	if (!box) throw new Error('the sprite is empty');
	const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = box;
	return Math.max(2, Math.min(x1 - x0 + 1, y1 - y0 + 1) / 4);
}

/** Squared distance to the nearest zero, one line at a time (Felzenszwalb and Huttenlocher). */
function distanceLine(f: Float64Array, out: Float64Array, n: number): void {
	const hull = new Int32Array(n);
	const edge = new Float64Array(n + 1);
	const meet = (q: number, p: number) => ((f[q] ?? 0) + q * q - ((f[p] ?? 0) + p * p)) / (2 * q - 2 * p);
	let k = 0;
	edge[0] = -Infinity;
	edge[1] = Infinity;
	for (let q = 1; q < n; q++) {
		let s = meet(q, hull[k] ?? 0);
		while (s <= (edge[k] ?? 0)) s = meet(q, hull[--k] ?? 0);
		hull[++k] = q;
		edge[k] = s;
		edge[k + 1] = Infinity;
	}
	k = 0;
	for (let q = 0; q < n; q++) {
		while ((edge[k + 1] ?? Infinity) < q) k++;
		const p = hull[k] ?? 0;
		out[q] = (q - p) ** 2 + (f[p] ?? 0);
	}
}

/** Distance in pixels from each solid pixel to the nearest empty one. Outside the image is empty. */
function inwardDistance(solid: Uint8Array, width: number, height: number): Float64Array {
	const w = width + 2;
	const h = height + 2;
	const field = new Float64Array(w * h);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) field[(y + 1) * w + x + 1] = solid[y * width + x] ? 1e12 : 0;
	}
	const run = (lines: number, length: number, at: (line: number, i: number) => number) => {
		const f = new Float64Array(length);
		const out = new Float64Array(length);
		for (let line = 0; line < lines; line++) {
			for (let i = 0; i < length; i++) f[i] = field[at(line, i)] ?? 0;
			distanceLine(f, out, length);
			for (let i = 0; i < length; i++) field[at(line, i)] = out[i] ?? 0;
		}
	};
	run(w, h, (x, y) => y * w + x);
	run(h, w, (y, x) => y * w + x);
	const result = new Float64Array(width * height);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) result[y * width + x] = Math.sqrt(field[(y + 1) * w + x + 1] ?? 0);
	}
	return result;
}

/** Gaussian blur, edges repeated. */
function blur(source: Float64Array, width: number, height: number, sigma: number): Float64Array {
	const radius = Math.ceil(sigma * 3);
	const kernel = Array.from({ length: radius * 2 + 1 }, (_, i) => Math.exp(-((i - radius) ** 2) / (2 * sigma * sigma)));
	const total = kernel.reduce((a, b) => a + b, 0);
	const pass = (input: Float64Array, dx: number, dy: number) => {
		const out = new Float64Array(input.length);
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) {
				let sum = 0;
				for (let k = -radius; k <= radius; k++) {
					const sx = Math.min(width - 1, Math.max(0, x + k * dx));
					const sy = Math.min(height - 1, Math.max(0, y + k * dy));
					sum += (input[sy * width + sx] ?? 0) * (kernel[k + radius] ?? 0);
				}
				out[y * width + x] = sum / total;
			}
		}
		return out;
	};
	return pass(pass(source, 1, 0), 0, 1);
}

export function normalMap(sprite: Raster, options: NormalOptions = {}): Raster {
	const { width, height, data } = sprite;
	const { strength = 1, detail = 1.2, flipY = false } = options;
	const roundness = options.roundness ?? defaultRoundness(sprite);
	if (!(strength >= 0 && detail >= 0 && roundness > 0)) throw new Error('strength and detail are 0 or more, roundness above 0');
	const n = width * height;
	const solid = new Uint8Array(n);
	for (let p = 0; p < n; p++) solid[p] = (data[p * 4 + 3] ?? 0) >= 16 ? 1 : 0;
	if (!solid.includes(1)) throw new Error('the sprite is empty');

	const distance = inwardDistance(solid, width, height);
	const relief = new Float64Array(n);
	const mask = new Float64Array(n);
	const light = new Float64Array(n);
	for (let p = 0; p < n; p++) {
		if (!solid[p]) continue;
		const t = Math.min(1, (distance[p] ?? 0) / roundness);
		relief[p] = Math.sqrt(1 - (1 - t) ** 2) * roundness * 0.8;
		mask[p] = 1;
		light[p] = (0.2126 * (data[p * 4] ?? 0) + 0.7152 * (data[p * 4 + 1] ?? 0) + 0.0722 * (data[p * 4 + 2] ?? 0)) / 255;
	}
	if (detail > 0) {
		// Band pass, divided by the blurred mask so the empty surroundings do not count as dark.
		const [a, b] = [1, 5].map((sigma) => {
			const colour = blur(light, width, height, sigma);
			const share = blur(mask, width, height, sigma);
			return colour.map((value, p) => value / ((share[p] ?? 0) + 1e-6));
		});
		for (let p = 0; p < n; p++) if (solid[p]) relief[p] = (relief[p] ?? 0) + detail * 3 * ((a?.[p] ?? 0) - (b?.[p] ?? 0));
	}
	// Wide enough to hide the facets that a pixel outline puts in the distances.
	const surface = blur(relief, width, height, 1.2);
	const out = Buffer.alloc(n * 4);
	const at = (x: number, y: number) => surface[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))] ?? 0;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const p = y * width + x;
			let nx = 0;
			let ny = 0;
			let nz = 1;
			if (solid[p]) {
				// Image y runs down, so "height grows downward" is a normal that leans up.
				nx = (-(at(x + 1, y) - at(x - 1, y)) / 2) * strength;
				ny = ((at(x, y + 1) - at(x, y - 1)) / 2) * strength * (flipY ? -1 : 1);
				const length = Math.hypot(nx, ny, 1);
				nx /= length;
				ny /= length;
				nz = 1 / length;
			}
			out[p * 4] = Math.round((nx * 0.5 + 0.5) * 255);
			out[p * 4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
			out[p * 4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
			out[p * 4 + 3] = 255;
		}
	}
	return { data: out, width, height };
}

/** Four panels, the sprite lit from the left, right, top and bottom. Expects a y-up map. */
export function litPreview(sprite: Raster, normals: Raster): Raster {
	const { width, height, data } = sprite;
	if (normals.width !== width || normals.height !== height) throw new Error('the normal map has another size');
	const zoom = Math.max(1, Math.min(8, Math.floor(384 / Math.max(width, height))));
	const panel = width * zoom;
	const out = Buffer.alloc(panel * 4 * height * zoom * 4);
	const lights = [
		[-1, 0],
		[1, 0],
		[0, 1],
		[0, -1],
	];
	for (const [i, [lx = 0, ly = 0]] of lights.entries()) {
		const length = Math.hypot(lx, ly, 0.6);
		for (let y = 0; y < height * zoom; y++) {
			for (let x = 0; x < panel; x++) {
				const p = (Math.floor(y / zoom) * width + Math.floor(x / zoom)) * 4;
				const nx = ((normals.data[p] ?? 0) / 255) * 2 - 1;
				const ny = ((normals.data[p + 1] ?? 0) / 255) * 2 - 1;
				const nz = ((normals.data[p + 2] ?? 0) / 255) * 2 - 1;
				const lit = 0.2 + Math.max(0, (nx * lx + ny * ly + nz * 0.6) / length);
				const alpha = (data[p + 3] ?? 0) / 255;
				const to = (y * panel * 4 + i * panel + x) * 4;
				for (let c = 0; c < 3; c++) out[to + c] = Math.round(Math.min(255, (data[p + c] ?? 0) * lit) * alpha + 40 * (1 - alpha));
				out[to + 3] = 255;
			}
		}
	}
	return { data: out, width: panel * 4, height: height * zoom };
}

// ------------------------------------------------------------------ CLI

const USAGE = 'usage: bun normals.ts <frame.png> [...] [--strength 1] [--roundness PX] [--detail 1.2] [--flip-y] [--preview lit.png]';

async function main(): Promise<object> {
	const { values: opt, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			strength: { type: 'string', default: '1' },
			roundness: { type: 'string' },
			detail: { type: 'string', default: '1.2' },
			'flip-y': { type: 'boolean', default: false },
			preview: { type: 'string' },
		},
	});
	// `hero/*/*.png` also catches the maps of an earlier run.
	const files = positionals.filter((file) => !/\.(normal|emission)\.png$/i.test(file));
	if (files.length === 0) throw new Error(USAGE);
	for (const option of ['strength', 'detail', 'roundness'] as const) {
		if (opt[option] !== undefined && !(Number(opt[option]) >= 0)) throw new Error(`--${option} is a number, 0 or more`);
	}
	for (const file of files) {
		if (!existsSync(file)) throw new Error(`no such file: ${file}`);
		if (!/\.png$/i.test(file)) throw new Error(`${file}: give the colour frames, as .png`);
	}
	const sprites = await Promise.all(files.map((file) => load(file)));
	const options: NormalOptions = {
		strength: Number(opt.strength),
		detail: Number(opt.detail),
		roundness: opt.roundness === undefined ? Math.max(...sprites.map(defaultRoundness)) : Number(opt.roundness),
		flipY: opt['flip-y'],
	};
	const out: string[] = [];
	for (const [i, sprite] of sprites.entries()) {
		const map = normalMap(sprite, options);
		const file = (files[i] ?? '').replace(/\.png$/i, '.normal.png');
		writeRgba(map.data, map, file);
		out.push(file);
	}
	const first = sprites[0];
	if (opt.preview && first) {
		const shown = litPreview(first, normalMap(first, { ...options, flipY: false }));
		writeRgba(shown.data, shown, opt.preview);
	}
	return { out, roundness_px: options.roundness, strength: options.strength, green: opt['flip-y'] ? 'down' : 'up', preview: opt.preview ?? null };
}

if (import.meta.main) {
	try {
		console.log(JSON.stringify(await main(), null, 2));
	} catch (error) {
		fail(error instanceof Error ? error.message : String(error));
	}
}
