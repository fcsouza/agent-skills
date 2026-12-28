/**
 * Sprites we own, drawn from rectangles, and the damage an image model does to
 * them: upscaling by a fraction, blur, noise and uneven cells. Also pictures that
 * are not pixel art at all, for the refusal gate. Truth for the tests.
 */

import type { Raster } from '../../skills/game-sprites/scripts/image';

export type Colour = [number, number, number];

const INK: Colour = [26, 20, 32];
const SKIN: Colour = [232, 176, 128];
const HAIR: Colour = [140, 60, 40];
const TUNIC: Colour = [40, 110, 170];
const TUNIC_DARK: Colour = [28, 70, 120];
const BOOT: Colour = [90, 62, 44];
const STEEL: Colour = [200, 210, 220];
const GOLD: Colour = [240, 190, 50];
const GOLD_LIGHT: Colour = [255, 232, 140];
const SLIME: Colour = [120, 190, 70];
const SLIME_LIGHT: Colour = [190, 235, 140];
const WHITE: Colour = [250, 250, 250];

export const blank = (width: number, height: number): Raster => ({ data: Buffer.alloc(width * height * 4), width, height });

const put = (r: Raster, x: number, y: number, c: Colour, a = 255) => {
	if (x < 0 || y < 0 || x >= r.width || y >= r.height) return;
	r.data.set([c[0], c[1], c[2], a], (y * r.width + x) * 4);
};
export const rect = (r: Raster, x: number, y: number, w: number, h: number, c: Colour) => {
	for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) put(r, i, j, c);
};

/** A 1 px ink line around everything drawn. */
const outline = (r: Raster) => {
	const solid = (x: number, y: number) =>
		x >= 0 && y >= 0 && x < r.width && y < r.height && r.data[(y * r.width + x) * 4 + 3]! > 0;
	const edge: Array<[number, number]> = [];
	for (let y = 0; y < r.height; y++) {
		for (let x = 0; x < r.width; x++) {
			if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) edge.push([x, y]);
		}
	}
	for (const [x, y] of edge) put(r, x, y, INK);
};

export interface Pose {
	/** Sword held up (0) or swung forward (1). */
	swing?: 0 | 1;
	/** Horizontal gap between the feet, extra pixels. */
	stride?: number;
	/** Pixels the whole figure is off the ground. */
	lift?: number;
}

/** A hero facing east with a sword, 32x40. Feet end on row 38 when not lifted; the body centre is x 14. */
export const hero = ({ swing = 0, stride = 0, lift = 0 }: Pose = {}): Raster => {
	const r = blank(32, 40);
	const up = -lift;
	// legs and boots
	rect(r, 10 - stride, 29 + up, 3, 6, TUNIC_DARK);
	rect(r, 16 + stride, 29 + up, 3, 6, TUNIC_DARK);
	rect(r, 9 - stride, 35 + up, 4, 3, BOOT);
	rect(r, 16 + stride, 35 + up, 5, 3, BOOT);
	// torso, belt, head, hair, eye
	rect(r, 10, 18 + up, 9, 11, TUNIC);
	rect(r, 10, 26 + up, 9, 2, GOLD);
	rect(r, 10, 7 + up, 9, 10, SKIN);
	rect(r, 9, 5 + up, 11, 4, HAIR);
	rect(r, 9, 9 + up, 3, 6, HAIR);
	rect(r, 16, 11 + up, 2, 2, INK);
	// arm and sword
	if (swing) {
		rect(r, 17, 20 + up, 5, 3, SKIN);
		rect(r, 22, 18 + up, 1, 7, GOLD);
		rect(r, 23, 20 + up, 8, 3, STEEL);
	} else {
		rect(r, 18, 19 + up, 3, 6, SKIN);
		rect(r, 19, 17 + up, 6, 1, GOLD);
		rect(r, 21, 5 + up, 2, 12, STEEL);
	}
	outline(r);
	return r;
};

/** A coin, 16x16. */
export const coin = (): Raster => {
	const r = blank(16, 16);
	for (let y = 0; y < 16; y++) {
		for (let x = 0; x < 16; x++) {
			const d = Math.hypot(x - 7.5, y - 7.5);
			if (d <= 6.2) put(r, x, y, d > 4.6 ? GOLD : GOLD_LIGHT);
		}
	}
	rect(r, 7, 5, 2, 6, GOLD);
	outline(r);
	return r;
};

/** A blob, 20x16, resting on row 14. */
export const blob = (): Raster => {
	const r = blank(20, 16);
	for (let y = 3; y < 15; y++) {
		for (let x = 0; x < 20; x++) {
			if (((x - 9.5) / 8.5) ** 2 + ((y - 14) / 11) ** 2 <= 1) put(r, x, y, SLIME);
		}
	}
	rect(r, 5, 7, 4, 2, SLIME_LIGHT);
	rect(r, 11, 9, 2, 3, WHITE);
	rect(r, 15, 9, 2, 3, WHITE);
	rect(r, 12, 10, 1, 2, INK);
	rect(r, 16, 10, 1, 2, INK);
	outline(r);
	return r;
};

/** `src` drawn over `dst` at (x, y). Clear pixels of `src` are skipped. */
export const paste = (dst: Raster, src: Raster, x: number, y: number) => {
	for (let j = 0; j < src.height; j++) {
		for (let i = 0; i < src.width; i++) {
			const o = (j * src.width + i) * 4;
			if (src.data[o + 3]! === 0 || x + i < 0 || y + j < 0 || x + i >= dst.width || y + j >= dst.height) continue;
			src.data.copy(dst.data, ((y + j) * dst.width + x + i) * 4, o, o + 4);
		}
	}
	return dst;
};

/** Flatten on an opaque colour with a margin around. */
export const onKey = (sprite: Raster, key: Colour = [255, 0, 255], pad = 3): Raster => {
	const out = blank(sprite.width + 2 * pad, sprite.height + 2 * pad);
	rect(out, 0, 0, out.width, out.height, key);
	return paste(out, sprite, pad, pad);
};

/** Seeded PRNG (mulberry32), 0..1. */
export const rng = (seed: number) => () => {
	seed = (seed + 0x6d2b79f5) | 0;
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export interface Damage {
	/** Source pixels per sprite pixel; may be a fraction. */
	scale: number;
	/** Gaussian sigma in source pixels. */
	blur?: number;
	/** Standard deviation of RGB noise, 0..255. */
	noise?: number;
	/** How far a cell's size strays from `scale`, pixels. */
	wobble?: number;
	seed?: number;
}

/** What a painter does to a sprite that sits on an opaque key: uneven cells, mixed edge pixels, blur, noise. */
export const upscale = (sprite: Raster, { scale, blur = 0, noise = 0, wobble = 0, seed = 3 }: Damage): Raster => {
	const random = rng(seed);
	const edges = (n: number) => {
		const out = [0];
		for (let i = 0; i < n; i++) out.push(out[i]! + scale + (wobble ? (random() * 2 - 1) * wobble : 0));
		return out;
	};
	const ex = edges(sprite.width);
	const ey = edges(sprite.height);
	const out = blank(Math.floor(ex.at(-1)!), Math.floor(ey.at(-1)!));
	// Four samples a side per output pixel, so a fractional cell edge mixes the two colours.
	const lookup = (e: number[], size: number) => {
		const cell = new Int32Array(size * 4);
		let i = 0;
		for (let s = 0; s < cell.length; s++) {
			while (i < e.length - 2 && (s + 0.5) / 4 >= e[i + 1]!) i++;
			cell[s] = i;
		}
		return cell;
	};
	const cx = lookup(ex, out.width);
	const cy = lookup(ey, out.height);
	for (let y = 0; y < out.height; y++) {
		for (let x = 0; x < out.width; x++) {
			let r = 0;
			let g = 0;
			let b = 0;
			for (let j = 0; j < 4; j++) {
				for (let i = 0; i < 4; i++) {
					const o = (cy[y * 4 + j]! * sprite.width + cx[x * 4 + i]!) * 4;
					r += sprite.data[o]!;
					g += sprite.data[o + 1]!;
					b += sprite.data[o + 2]!;
				}
			}
			out.data.set([Math.round(r / 16), Math.round(g / 16), Math.round(b / 16), 255], (y * out.width + x) * 4);
		}
	}
	if (blur) gaussian(out, blur);
	if (noise) {
		for (let p = 0; p < out.width * out.height; p++) {
			for (let c = 0; c < 3; c++) {
				const n = Math.sqrt(-2 * Math.log(random() || 1e-9)) * Math.cos(2 * Math.PI * random()) * noise;
				out.data[p * 4 + c] = Math.min(255, Math.max(0, Math.round(out.data[p * 4 + c]! + n)));
			}
		}
	}
	return out;
};

export const gaussian = (image: Raster, sigma: number) => {
	const radius = Math.ceil(sigma * 2.5);
	const kernel = Array.from({ length: 2 * radius + 1 }, (_, i) => Math.exp(-((i - radius) ** 2) / (2 * sigma * sigma)));
	const sum = kernel.reduce((a, b) => a + b, 0);
	const { width: w, height: h } = image;
	for (const [dx, dy] of [
		[1, 0],
		[0, 1],
	] as const) {
		const source = Buffer.from(image.data);
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) {
				for (let c = 0; c < 4; c++) {
					let v = 0;
					for (let k = -radius; k <= radius; k++) {
						const xx = Math.min(w - 1, Math.max(0, x + k * dx));
						const yy = Math.min(h - 1, Math.max(0, y + k * dy));
						v += kernel[k + radius]! * source[(yy * w + xx) * 4 + c]!;
					}
					image.data[(y * w + x) * 4 + c] = Math.round(v / sum);
				}
			}
		}
	}
};

// ---- pictures that are not pixel art, each a figure on a magenta ground

const onDisc = (size: number, colour: (x: number, y: number) => Colour): Raster => {
	const r = blank(size, size);
	rect(r, 0, 0, size, size, [255, 0, 255]);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			if (Math.hypot(x - size / 2, y - size / 2) < size * 0.4) put(r, x, y, colour(x, y));
		}
	}
	return r;
};
const mix = (a: Colour, b: Colour, t: number): Colour => [0, 1, 2].map((c) => Math.round(a[c]! + (b[c]! - a[c]!) * t)) as Colour;

/** A smooth two-way gradient. */
export const gradient = (size = 320): Raster =>
	onDisc(size, (x, y) => mix(mix([40, 30, 90], [240, 180, 60], x / size), [30, 150, 120], y / size));

/** Soft value noise at several sizes: the look of brush strokes. */
export const painted = (size = 320, seed = 7, finest = 4): Raster => {
	const random = rng(seed);
	const lattice = Array.from({ length: 4096 }, () => random());
	const at = (x: number, y: number) => lattice[((x & 63) << 6) | (y & 63)]!;
	const noise = (x: number, y: number) => {
		const x0 = Math.floor(x);
		const y0 = Math.floor(y);
		const tx = x - x0;
		const ty = y - y0;
		const sx = tx * tx * (3 - 2 * tx);
		const sy = ty * ty * (3 - 2 * ty);
		const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
		const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
		return top + (bottom - top) * sy;
	};
	return onDisc(size, (x, y) => {
		const t = 0.55 * noise(x / 40, y / 40) + 0.3 * noise(x / 13, y / 13) + 0.15 * noise(x / finest, y / finest);
		return mix(mix([60, 30, 50], [200, 110, 70], t * 1.4), [240, 220, 150], noise(x / 23 + 9, y / 23) ** 2);
	});
};

/** Large shaded shapes with smooth edges, as in an HD illustration. */
export const hdShapes = (size = 320): Raster => {
	const out = blank(size, size);
	rect(out, 0, 0, size, size, [255, 0, 255]);
	const shapes = [
		{ x: 0.5, y: 0.3, rx: 0.17, ry: 0.19, c: SKIN },
		{ x: 0.5, y: 0.62, rx: 0.24, ry: 0.22, c: TUNIC },
		{ x: 0.38, y: 0.84, rx: 0.09, ry: 0.07, c: BOOT },
		{ x: 0.64, y: 0.84, rx: 0.09, ry: 0.07, c: BOOT },
		{ x: 0.77, y: 0.5, rx: 0.035, ry: 0.3, c: STEEL },
		{ x: 0.5, y: 0.17, rx: 0.19, ry: 0.09, c: HAIR },
	];
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			for (const s of shapes) {
				const d = Math.hypot((x / size - s.x) / s.rx, (y / size - s.y) / s.ry);
				if (d >= 1.02) continue;
				const lit = mix(
					s.c,
					[255, 255, 255],
					Math.max(0, 0.5 - Math.hypot((x / size - s.x) / s.rx + 0.3, (y / size - s.y) / s.ry + 0.3) * 0.5),
				);
				const shaded = mix(lit, INK, d * d * 0.55);
				const under: Colour = [
					out.data[(y * size + x) * 4]!,
					out.data[(y * size + x) * 4 + 1]!,
					out.data[(y * size + x) * 4 + 2]!,
				];
				put(out, x, y, mix(under, shaded, Math.min(1, Math.max(0, (1.02 - d) * 25))));
			}
		}
	}
	return out;
};
