/**
 * Painted "pixel art" (cells of uneven or fractional size, blur, noise) to a true
 * 1x sprite, one input cell to one pixel.
 *
 * Ported from agent-sprite-forge shared/forge_pixelgrid.py (snap_picture,
 * merge_palette) and shared/forge_palette.py (quantize_sequence) (MIT,
 * Copyright (c) 2026 0x0funky), see NOTICE.md.
 *
 * Contract
 * - Input: a figure on a flat bright key colour, or on transparency.
 * - Output: straight RGBA, alpha 0 or 255, cropped to the figure, at most
 *   `colors` colours.
 * - Refused, with an Error: no grid, a result under 8x8, or a result that does
 *   not look like the input once enlarged back (not pixel art).
 *
 * The refusal gate
 * The result is enlarged back over the input and compared in OKLab (`error`).
 * Then the same is done with the grid moved by half a cell; `gain` is how much
 * worse that is. On pixel art the grid matters, on a painting it does not.
 * Refused: gain under 1.65, error over 0.13, or under 8 pixels on a side.
 * Measured on 2026-12-28 (tests/game-sprites/make-sprites.ts):
 * - 4 sprites of ours at 15 damage levels (3x to 20x, blur to sigma 3, noise to
 *   16, uneven cells): gain 1.81 or more, error 0.075 or less.
 * - 4 real Nano Banana 3 pixel pictures: gain 10 to 13, error under 0.02.
 * - Gradients, value noise, shaded shapes, HD paintings: gain 1.07 to 1.74, the
 *   ones of 8x8 or more 1.58 or less. Error alone does not tell them apart
 *   (a gradient scores 0.03).
 * One soft, blurry real "pixel art" picture scored 1.46 and is refused: the gate
 * prefers refusing to returning a broken sprite. `gate: false` (--force) skips it.
 * A pass is not proof of the size: at blur sigma 1.8 and more a sprite can lose
 * one to three rows. Look at the result.
 *
 * Units: sizes in pixels; colour distances are Euclidean in OKLab (0 black to
 * 1 white, about 0.02 is the smallest step an eye sees).
 *
 * CLI: bun pixelgrid.ts <in> <out.png> [--colors 32] [--palette '#112233,..'|file] [--method auto|walk|lattice] [--force]
 */

import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { fail, load, type Raster, writeRgba } from './image';
import { measureKey, median, parseHex, type RGB, toHex } from './matte';

const FLOOR = 10;
const KEY_DISTANCE = 70;
const PERIOD_MIN = 3;
const PERIOD_MAX = 80;
const WALK_MIN = 8;
const FINE_CELL = 6;
const TILE = 12;
const TILE_SURE = 0.25;
const MERGE_GAP = 0.035;
/** Weight of OKLab a and b against L when merging. 3 is measured: at 1 and 2 two browns of a test picture collapsed. */
const HUE_WEIGHT = 3;
const FFT_SURE = 3;
const HARMONIC = 0.6;
/** Squared OKLab distance a pixel may be worse than the best colour and still keep last frame's. */
const HYSTERESIS = 4e-4;
/** Alpha in this band keeps last frame's opacity. */
const ALPHA_BAND = [102, 153] as const;

const mean = (v: ArrayLike<number>) => {
	let s = 0;
	for (let i = 0; i < v.length; i++) s += v[i]!;
	return s / v.length;
};
const argmax = (v: ArrayLike<number>, a = 0, b = v.length - 1) => {
	let j = a;
	for (let i = a + 1; i <= b; i++) if (v[i]! > v[j]!) j = i;
	return j;
};

// ---------------- OKLab (Bjorn Ottosson, 2020)

export type Lab = [number, number, number];

const linear = Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));

export const toOklab = (rgb: ArrayLike<number>, offset = 0): Lab => {
	const R = linear[rgb[offset]!]!;
	const G = linear[rgb[offset + 1]!]!;
	const B = linear[rgb[offset + 2]!]!;
	const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
	const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
	const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
	return [
		0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
	];
};

export const fromOklab = ([L, a, b]: Lab): RGB => {
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	const encode = (v: number) => {
		const c = Math.min(1, Math.max(0, v));
		return Math.min(255, Math.max(0, Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255)));
	};
	return [
		encode(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
		encode(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
		encode(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
	];
};

const squared = (a: Lab, b: Lab) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

// ---------------- palette

/**
 * Merges the closest pair of colours in OKLab until `count` remain; pairs closer
 * than `gap` always merge. `colours` holds one entry per pixel; `index` says
 * which palette entry (sorted dark to light) each entry became.
 */
export const mergePalette = (colours: RGB[], count: number, gap = MERGE_GAP) => {
	const ids = new Map<number, number>();
	const unique: Array<{ lab: Lab; weight: number; group: number; alive: boolean; near: number; d: number }> = [];
	const inverse = colours.map((c) => {
		const k = (c[0] << 16) | (c[1] << 8) | c[2];
		let i = ids.get(k);
		if (i === undefined) {
			i = unique.length;
			ids.set(k, i);
			unique.push({ lab: toOklab(c), weight: 0, group: i, alive: true, near: -1, d: Infinity });
		}
		unique[i]!.weight++;
		return i;
	});
	// Hue counts more than lightness, so shading steps of one material merge before two materials do.
	const dist = (a: Lab, b: Lab) => (a[0] - b[0]) ** 2 + HUE_WEIGHT ** 2 * ((a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
	const nearest = (c: number) => {
		const u = unique[c]!;
		u.d = Infinity;
		for (let j = 0; j < unique.length; j++) {
			if (j === c || !unique[j]!.alive) continue;
			const d = dist(u.lab, unique[j]!.lab);
			if (d < u.d) {
				u.d = d;
				u.near = j;
			}
		}
	};
	for (let i = 0; i < unique.length; i++) nearest(i);
	let left = unique.length;
	while (left > 1) {
		let a = -1;
		for (let i = 0; i < unique.length; i++) if (unique[i]!.alive && (a < 0 || unique[i]!.d < unique[a]!.d)) a = i;
		let b = unique[a]!.near;
		if (left <= count && unique[a]!.d >= gap * gap) break;
		if (b < a) [a, b] = [b, a];
		const A = unique[a]!;
		const B = unique[b]!;
		A.lab = A.lab.map((v, k) => (v * A.weight + B.lab[k]! * B.weight) / (A.weight + B.weight)) as Lab;
		A.weight += B.weight;
		B.alive = false;
		for (const u of unique) if (u.group === b) u.group = a;
		if (--left === 1) break;
		nearest(a);
		for (let i = 0; i < unique.length; i++) {
			const u = unique[i]!;
			if (!u.alive || i === a) continue;
			if (u.near === a || u.near === b) nearest(i);
			else {
				const d = dist(u.lab, A.lab);
				if (d < u.d) {
					u.d = d;
					u.near = a;
				}
			}
		}
	}
	const order = unique
		.map((_, i) => i)
		.filter((i) => unique[i]!.alive)
		.sort((i, j) => unique[i]!.lab[0] - unique[j]!.lab[0]);
	const place = new Map(order.map((g, i) => [g, i]));
	return {
		palette: order.map((i) => fromOklab(unique[i]!.lab)),
		index: inverse.map((i) => place.get(unique[i]!.group)!),
	};
};

/**
 * Maps every frame of a clip onto one palette, alpha 0 or 255. A pixel keeps the
 * colour it had in the frame before while that colour is within HYSTERESIS of the
 * best one, and keeps its opacity while its alpha is near half, so compression
 * noise stops flickering and real changes still switch at once. With `loop`, the
 * first frame follows from the last. All frames must have the same size.
 */
export const lockPalette = (frames: Raster[], palette: RGB[], { loop = true } = {}): Raster[] => {
	if (!palette.length) throw new Error('the palette is empty');
	const [first] = frames;
	if (!first) return [];
	if (frames.some((f) => f.width !== first.width || f.height !== first.height)) {
		throw new Error('lockPalette needs frames of one size');
	}
	const labs = palette.map((c) => toOklab(c));
	const size = first.width * first.height;
	const run = (seed: Int16Array | null) => {
		let previous = seed;
		return frames.map((frame) => {
			const index = new Int16Array(size).fill(-1);
			for (let p = 0; p < size; p++) {
				const alpha = frame.data[p * 4 + 3]!;
				const before = previous ? previous[p]! : -1;
				const unsure = previous && alpha >= ALPHA_BAND[0] && alpha <= ALPHA_BAND[1];
				if (unsure ? before < 0 : alpha < 128) continue;
				const lab = toOklab(frame.data, p * 4);
				let best = 0;
				let distance = Infinity;
				for (let i = 0; i < labs.length; i++) {
					const d = squared(lab, labs[i]!);
					if (d < distance) {
						distance = d;
						best = i;
					}
				}
				index[p] = before >= 0 && squared(lab, labs[before]!) <= distance + HYSTERESIS ? before : best;
			}
			previous = index;
			return index;
		});
	};
	const seed = loop && frames.length > 1 ? (run(null).at(-1) ?? null) : null;
	return run(seed).map((index) => {
		const data = Buffer.alloc(size * 4);
		for (let p = 0; p < size; p++) if (index[p]! >= 0) data.set([...palette[index[p]!]!, 255], p * 4);
		return { data, width: first.width, height: first.height };
	});
};

// ---------------- edge profiles and the cell size
const smooth = (p: Float64Array, kernel = [1 / 3, 1 / 3, 1 / 3]) => {
	const out = new Float64Array(p.length);
	for (let i = 0; i < p.length; i++) for (let k = -1; k <= 1; k++) out[i] += (p[i + k] ?? 0) * kernel[k + 1];
	return out;
};
// Change across each boundary along x (axis 1) or y, over [lo, hi) of the other axis.
// sum=true keeps every channel raw (for the FFT); else the max channel with the noise floor.
const profile = (a: Raster, axis: 0 | 1, lo: number, hi: number, sum: boolean) => {
	const { data, width, height } = a;
	const out = new Float64Array((axis === 1 ? width : height) - 1);
	const step = axis === 1 ? 4 : width * 4;
	for (let i = 0; i < out.length; i++)
		for (let j = lo; j < hi; j++) {
			const o = axis === 1 ? (j * width + i) * 4 : (i * width + j) * 4;
			const r = Math.abs(data[o + step] - data[o]),
				g = Math.abs(data[o + step + 1] - data[o + 1]),
				b = Math.abs(data[o + step + 2] - data[o + 2]);
			if (sum) out[i] += r + g + b;
			else {
				const m = Math.max(r, g, b);
				if (m >= FLOOR) out[i] += m;
			}
		}
	return out;
};
const autocorrelation = (p: Float64Array, top: number) => {
	const m = mean(p);
	const q = p.map((v) => v - m);
	const out = [0];
	for (let lag = 1; lag <= Math.min(top, q.length - 2); lag++) {
		let s = 0;
		for (let i = 0; i + lag < q.length; i++) s += q[i] * q[i + lag];
		out.push(s / Math.max(1, q.length - lag));
	}
	return out;
};
const findPeriod = (p: Float64Array) => {
	const ac = autocorrelation(p, PERIOD_MAX * 8 + 4);
	const found: number[] = [];
	for (let l = PERIOD_MIN; l <= Math.min(PERIOD_MAX, ac.length - 2); l++)
		if (ac[l] > 0 && ac[l] >= ac[l - 1] && ac[l] >= ac[l + 1]) found.push(l);
	if (!found.length) return 0;
	const top = Math.max(...found.map((l) => ac[l]));
	const lag = Math.min(...found.filter((l) => ac[l] >= 0.5 * top));
	let period = lag;
	for (let k = 2; k < 9; k++) {
		const c = Math.round(period * k);
		if (c + 3 >= ac.length) break;
		period = argmax(ac, c - 2, c + 2) / k;
	}
	return period;
};
const findPeriodCoarse = (p: Float64Array) => {
	const ac = autocorrelation(p, PERIOD_MAX * 3 + 2);
	const hi = Math.min(PERIOD_MAX, ac.length - 2),
		lo = WALK_MIN;
	if (hi <= lo) return 0;
	const best = Math.max(...ac.slice(lo, hi + 1));
	let first = -1;
	for (let l = lo + 1; l < hi && first < 0; l++) if (ac[l] >= 0.55 * best && ac[l] >= ac[l - 1] && ac[l] >= ac[l + 1]) first = l;
	if (first < 0) first = argmax(ac, lo, hi);
	let period = first;
	for (const k of [2, 3]) {
		const c = Math.round(period * k),
			reach = Math.max(2, Math.round(period * 0.2));
		const a = Math.max(1, c - reach),
			b = Math.min(ac.length - 1, c + reach);
		if (b > a) {
			const j = argmax(ac, a, b);
			if (ac[j] >= 0.3 * ac[first]) period = j / k;
		}
	}
	return period;
};
const detrend = (p: Float64Array) => {
	const w = Math.max(3, Math.min(64, p.length >> 1) | 1),
		h = w >> 1,
		n = p.length;
	const at = (i: number) => p[i < 0 ? -i : i >= n ? 2 * n - 2 - i : i];
	return p.map((v, i) => {
		let s = 0;
		for (let k = -h; k <= h; k++) s += at(i + k);
		return v - s / w;
	});
};
// Strongest frequency of the profile (a plain DFT over the band of allowed cells).
const fftCell = (p: Float64Array): [number, number] => {
	const n = p.length;
	if (n < 4 * PERIOD_MIN) return [0, 0];
	const x = detrend(p).map((v, i) => v * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1))));
	const mag = (k: number) => {
		let re = 0,
			im = 0;
		for (let i = 0; i < n; i++) {
			const t = (-2 * Math.PI * k * i) / n;
			re += x[i] * Math.cos(t);
			im += x[i] * Math.sin(t);
		}
		return Math.hypot(re, im);
	};
	const lo = Math.max(1, Math.ceil(n / PERIOD_MAX)),
		hi = Math.min((n >> 1) - 1, Math.floor(n / PERIOD_MIN));
	if (hi <= lo) return [0, 0];
	const spec: number[] = [];
	for (let k = lo - 1; k <= hi + 1; k++) spec[k] = mag(k);
	const k = argmax(spec, lo, hi);
	const a = spec[k - 1],
		b = spec[k],
		c = spec[k + 1];
	let kf = k + (a - 2 * b + c !== 0 ? (0.5 * (a - c)) / (a - 2 * b + c) : 0);
	const strength = b / (median(spec.slice(lo, hi + 1)) + 1e-9);
	// The original only tries half the peak. The peak of a sharp comb (exact 4x, 10x, 12x, 16x) may be any
	// harmonic, so take the lowest sub-frequency whose whole series up to the peak is nearly as strong.
	// Blur lifts single low frequencies (the figure's own shape), never the whole series.
	for (let m = 8; m >= 2; m--) {
		if (Math.round(kf / m) < lo) continue;
		const strong = Array.from({ length: m - 1 }, (_, j) => Math.round(((j + 1) * kf) / m)).every(
			(f) => Math.max(spec[f - 1]!, spec[f]!, spec[f + 1]!) > HARMONIC * b,
		);
		if (strong) {
			kf /= m;
			break;
		}
	}
	return [n / kf, strength];
};
const interp = (p: Float64Array, x: number, outside: number | null = null) => {
	if (x < 0) return outside ?? p[0];
	if (x > p.length - 1) return outside ?? p[p.length - 1];
	const i = Math.floor(x);
	return p[i] + ((p[i + 1] ?? p[i]) - p[i]) * (x - i);
};
// Slide a comb of teeth every `per` px; the period on the most change wins.
const combCell = (p: Float64Array, cell: number) => {
	// A peaked kernel: a flat one is level across most of a small cell and lets a wrong period win.
	const q = smooth(detrend(p), [0.25, 0.5, 0.25]).map((v) => Math.max(0, v));
	const n = q.length;
	let best = cell,
		score = -1;
	for (let per = cell * 0.9; per < cell * 1.1; per += 0.002) {
		const count = Math.floor((n - 1) / per);
		if (count < 2) continue;
		for (let phase = 0; phase < per; phase += 0.25) {
			let s = 0,
				m = 0;
			for (let k = 0; k < count; k++) {
				const at = phase + k * per;
				if (at < n - 1) {
					s += interp(q, at);
					m++;
				}
			}
			if (s / Math.max(m, 1) > score) {
				score = s / Math.max(m, 1);
				best = per;
			}
		}
	}
	return best;
};
const findCells = (px: Float64Array, py: Float64Array) => {
	let [cx, sx] = fftCell(px);
	let [cy, sy] = fftCell(py);
	if (Math.min(cx, cy) > 0) {
		const big = Math.max(cx, cy),
			small = Math.min(cx, cy),
			times = Math.round(big / small);
		if (times >= 2 && Math.abs(big / small - times) < 0.15 * times) {
			if (cx > cy) cx /= times;
			else cy /= times;
		}
		cx = combCell(px, cx);
		cy = combCell(py, cy);
	}
	return { cell: [cx, cy], strength: [sx, sy] };
};

// ---------------- walk grid: follow the picture's own peaks, one period at a time
const gridLines = (p: Float64Array, period: number, lo: number, hi: number) => {
	const peaks: number[] = [];
	for (let i = 1; i < p.length - 1; i++) if (p[i] >= p[i - 1] && p[i] >= p[i + 1] && p[i] > 0) peaks.push(i);
	const inside = peaks.filter((i) => i >= lo && i <= hi);
	if (!inside.length || period <= 0) return [];
	const threshold =
		0.2 *
		median(
			peaks
				.map((i) => p[i])
				.sort((a, b) => b - a)
				.slice(0, 20),
		);
	const lines = [inside.reduce((a, b) => (p[b] > p[a] ? b : a)) + 1];
	for (const sign of [1, -1]) {
		let pos = lines[0],
			per = period;
		const gaps: number[] = [];
		while (lo - period <= pos + sign * per && pos + sign * per <= hi + period) {
			const predicted = pos + sign * per,
				reach = Math.max(1, Math.round(per * 0.3));
			const a = Math.max(0, Math.round(predicted - 1) - reach),
				b = Math.min(p.length - 1, Math.round(predicted - 1) + reach);
			let next = predicted;
			if (b > a) {
				const j = argmax(p, a, b);
				if (p[j] >= threshold) {
					next = j + 1;
					gaps.push(Math.abs(next - pos));
					per = 0.5 * period + 0.5 * mean(gaps.slice(-4));
				}
			}
			pos = next;
			lines.push(pos);
		}
	}
	return lines.sort((a, b) => a - b);
};

// ---------------- lattice grid: one regular lattice that bends tile by tile
const lineScore = (p: Float64Array, origin: number, per: number, k0: number, k1: number, shift: number) => {
	let s = 0;
	for (let k = k0; k <= k1; k++) s += interp(p, origin + k * per + shift - 1, 0);
	return s / (k1 - k0 + 1);
};
const regularLattice = (p: Float64Array, lo: number, hi: number, period: number) => {
	let best = -1,
		per = period,
		first = lo;
	for (let P = period * 0.97; P <= period * 1.03 + 1e-9; P += 0.005)
		for (let phase = 0; phase < P; phase += 0.25) {
			const s = lineScore(p, lo + phase, P, 0, Math.floor((hi - lo) / P) + 1, 0);
			if (s > best) {
				best = s;
				per = P;
				first = lo + phase;
			}
		}
	return [per, first];
};
const tileShift = (p: Float64Array, origin: number, per: number, k0: number, k1: number, centre: number) => {
	const shifts: number[] = [];
	for (let d = -per / 2; d < per / 2; d += 0.25) shifts.push(centre + d);
	const score = shifts.map((d) => lineScore(p, origin, per, k0, k1, d));
	const m = mean(score);
	if (m <= 1e-6) return [centre, 0];
	const j = argmax(score);
	return [shifts[j], score[j] / m - 1];
};
// Tile shifts grown from the surest tile outwards, then smoothed.
const shiftField = (profiles: Float64Array[], origin: number, per: number, windows: number, step: number) => {
	const bands = profiles.length;
	const grid = () => Array.from({ length: bands }, () => new Array<number>(windows).fill(0));
	const first = grid(),
		shift = grid(),
		sure = grid(),
		done = grid();
	const queue: [number, number][] = [];
	let start: [number, number] = [0, 0];
	for (let b = 0; b < bands; b++)
		for (let w = 0; w < windows; w++) {
			first[b][w] = tileShift(profiles[b], origin, per, w * step, w * step + TILE, 0)[1];
			if (first[b][w] > first[start[0]][start[1]]) start = [b, w];
		}
	queue.push(start);
	const queued = new Set([`${start}`]);
	const around = (b: number, w: number) => {
		const out: [number, number][] = [];
		for (let i = Math.max(0, b - 1); i <= Math.min(bands - 1, b + 1); i++)
			for (let j = Math.max(0, w - 1); j <= Math.min(windows - 1, w + 1); j++) out.push([i, j]);
		return out;
	};
	while (queue.length) {
		queue.sort((a, c) => first[c[0]][c[1]] - first[a[0]][a[1]] || a[0] - c[0] || a[1] - c[1]);
		const [b, w] = queue.shift()!;
		let total = 0,
			weight = 0;
		for (const [i, j] of around(b, w))
			if (done[i][j]) {
				total += shift[i][j] * (sure[i][j] + 0.05);
				weight += sure[i][j] + 0.05;
			}
		const centre = weight ? total / weight : 0;
		const [d, c] = tileShift(profiles[b], origin, per, w * step, w * step + TILE, centre);
		if (c >= TILE_SURE) {
			shift[b][w] = d;
			sure[b][w] = c;
		} else shift[b][w] = centre;
		done[b][w] = 1;
		for (const [i, j] of around(b, w))
			if (!done[i][j] && !queued.has(`${[i, j]}`)) {
				queued.add(`${[i, j]}`);
				queue.push([i, j]);
			}
	}
	return shift.map((row, b) =>
		row.map((_, w) => {
			let total = 0,
				weight = 0;
			for (const [i, j] of around(b, w)) {
				const own = i === b && j === w ? 1 : 0;
				total += shift[i][j] * (sure[i][j] + 0.05 + own);
				weight += sure[i][j] + 0.05 + own;
			}
			return total / weight;
		}),
	);
};
// Linear interpolation of values sampled at first + i*gap, clamped at the ends.
const along = (values: number[], first: number, gap: number, x: number) => {
	const t = Math.min(values.length - 1, Math.max(0, (x - first) / gap)),
		i = Math.floor(t);
	return values[i] + ((values[i + 1] ?? values[i]) - values[i]) * (t - i);
};

const column = (rows: number[][], k: number) => rows.map((r) => r[k]!);

type Cell = { x0: number; x1: number; y0: number; y1: number };
// One colour per cell: the median of its inner 60 percent; mostly-key cells are empty.
const sampleCells = (a: Raster, bg: Uint8Array, cells: Cell[]) =>
	cells.map(({ x0, x1, y0, y1 }) => {
		const mx = Math.max(1, (x1 - x0) * 0.2),
			my = Math.max(1, (y1 - y0) * 0.2);
		const xa = Math.max(0, Math.round(x0 + mx)),
			ya = Math.max(0, Math.round(y0 + my));
		const xb = Math.min(a.width, Math.max(Math.round(x1 - mx), xa + 1)),
			yb = Math.min(a.height, Math.max(Math.round(y1 - my), ya + 1));
		if (xa >= a.width || ya >= a.height || xb <= 0 || yb <= 0) return null;
		const rs: number[] = [],
			gs: number[] = [],
			bs: number[] = [];
		let total = 0;
		for (let y = ya; y < yb; y++)
			for (let x = xa; x < xb; x++) {
				total++;
				const p = y * a.width + x;
				if (!bg[p]) {
					rs.push(a.data[p * 4]);
					gs.push(a.data[p * 4 + 1]);
					bs.push(a.data[p * 4 + 2]);
				}
			}
		if (rs.length <= 0.5 * total) return null;
		return [Math.round(median(rs)), Math.round(median(gs)), Math.round(median(bs))] as RGB;
	});

// ---------------- snap

export interface SnapOptions {
	/** Most colours in the result. */
	colors?: number;
	/** Colours closer than this in OKLab merge. 0 keeps every shade, for a fixed palette. */
	gap?: number;
	/** `walk` follows the picture's own lines, `lattice` bends one regular grid; `auto` picks by cell size. */
	method?: 'auto' | 'walk' | 'lattice';
	/** False skips the refusal gate; `check` still reports its numbers. */
	gate?: boolean;
}

export interface Snap extends Raster {
	method: 'walk' | 'lattice';
	/** Measured cell size in input pixels, [x, y]. */
	cell: [number, number];
	colors: number;
	/** What the gate measured; see the header. */
	check: GridCheck;
}

export interface GridCheck {
	/** Mean OKLab distance between the input and the result enlarged back, over the figure. */
	error: number;
	/** The same error with the grid moved half a cell, divided by the error of the grid in place. */
	gain: number;
}

const GATE = { gain: 1.65, error: 0.13, side: 8 };

/** A picture with real transparency (its alpha says what is empty) has at least this share of clear pixels. */
const REAL_ALPHA = 0.005;
const MAGENTA: RGB = [255, 0, 255];

/**
 * Which pixels are empty, and an opaque copy to measure on. With real alpha only
 * alpha decides: the RGB under alpha 0 is noise. Otherwise the flat key decides.
 */
const separate = (a: Raster) => {
	const n = a.width * a.height;
	let clear = 0;
	for (let p = 0; p < n; p++) if (a.data[p * 4 + 3]! < 128) clear++;
	const bg = new Uint8Array(n);
	if (clear > REAL_ALPHA * n) {
		const data = Buffer.alloc(n * 4);
		for (let p = 0; p < n; p++) {
			const alpha = a.data[p * 4 + 3]! / 255;
			for (let c = 0; c < 3; c++) data[p * 4 + c] = Math.round(a.data[p * 4 + c]! * alpha + MAGENTA[c]! * (1 - alpha));
			data[p * 4 + 3] = 255;
			bg[p] = alpha < 0.5 ? 1 : 0;
		}
		return { bg, flat: { data, width: a.width, height: a.height }, ground: MAGENTA };
	}
	const key = measureKey(a);
	for (let p = 0; p < n; p++) {
		const o = p * 4;
		bg[p] = Math.hypot(a.data[o]! - key[0], a.data[o + 1]! - key[1], a.data[o + 2]! - key[2]) < KEY_DISTANCE ? 1 : 0;
	}
	return { bg, flat: a, ground: key };
};

/**
 * How well the cells and their colours explain the picture. `colours` has one
 * entry per cell, null for an empty one.
 */
const measureGrid = (flat: Raster, bg: Uint8Array, ground: RGB, cells: Cell[], colours: Array<RGB | null>) => {
	const { data, width, height } = flat;
	const owner = new Int32Array(width * height).fill(-1);
	cells.forEach(({ x0, x1, y0, y1 }, i) => {
		for (let y = Math.max(0, Math.ceil(y0 - 0.5)); y < Math.min(height, Math.ceil(y1 - 0.5)); y++) {
			for (let x = Math.max(0, Math.ceil(x0 - 0.5)); x < Math.min(width, Math.ceil(x1 - 0.5)); x++) owner[y * width + x] = i;
		}
	});
	const labs = colours.map((c) => (c ? toOklab(c) : null));
	const groundLab = toOklab(ground);
	let error = 0;
	let counted = 0;
	for (let p = 0; p < width * height; p++) {
		const i = owner[p]!;
		const lab = i < 0 ? null : labs[i];
		if (bg[p] && !lab) continue;
		error += Math.sqrt(squared(toOklab(data, p * 4), lab ?? groundLab));
		counted++;
	}
	// Colour change between figure neighbours, split by whether a grid line runs within a quarter cell of them.
	// Changes under twice the median are noise or a gradient and do not count.
	const step = (p: number, q: number) =>
		Math.abs(data[q * 4]! - data[p * 4]!) +
		Math.abs(data[q * 4 + 1]! - data[p * 4 + 1]!) +
		Math.abs(data[q * 4 + 2]! - data[p * 4 + 2]!);
	const steps = new Uint32Array(766);
	let all = 0;
	for (let p = 0; p + width < width * height; p++) {
		if (bg[p] || owner[p]! < 0) continue;
		for (const q of [p + 1, p + width]) {
			if (bg[q]) continue;
			steps[step(p, q)]!++;
			all++;
		}
	}
	let medianStep = 0;
	for (let seen = 0; medianStep < 765; medianStep++) {
		seen += steps[medianStep]!;
		if (seen * 2 >= all) break;
	}
	const floor = 2 * medianStep + 6;
	let onLine = 0;
	let total = 0;
	let near = 0;
	let pairs = 0;
	const lines = cells.map((c) => ({ ...c, rx: Math.max(1, (c.x1 - c.x0) * 0.25), ry: Math.max(1, (c.y1 - c.y0) * 0.25) }));
	for (let y = 0; y < height - 1; y++) {
		for (let x = 0; x < width - 1; x++) {
			const p = y * width + x;
			const i = owner[p]!;
			if (i < 0 || bg[p]) continue;
			const c = lines[i]!;
			for (const [q, at, lo, hi, reach] of [
				[p + 1, x + 1, c.x0, c.x1, c.rx],
				[p + width, y + 1, c.y0, c.y1, c.ry],
			] as const) {
				if (bg[q]) continue;
				const change = Math.max(0, step(p, q) - floor);
				const close = Math.min(Math.abs(at - lo), Math.abs(hi - at)) <= reach;
				total += change;
				pairs++;
				if (close) {
					onLine += change;
					near++;
				}
			}
		}
	}
	return {
		error: counted ? error / counted : 0,
		onGrid: total && near ? onLine / total / (near / pairs) : 1,
	};
};

export const snapPicture = (a: Raster, { colors = 32, gap = MERGE_GAP, method = 'auto', gate = true }: SnapOptions = {}): Snap => {
	const { width: w, height: h } = a;
	const { bg, flat, ground } = separate(a);
	let x0 = w;
	let y0 = h;
	let x1 = 0;
	let y1 = 0;
	for (let p = 0; p < w * h; p++) {
		if (bg[p]) continue;
		const x = p % w;
		const y = (p - x) / w;
		x0 = Math.min(x0, x);
		x1 = Math.max(x1, x + 1);
		y0 = Math.min(y0, y);
		y1 = Math.max(y1, y + 1);
	}
	if (x1 <= x0) throw new Error('the picture has no figure on its ground');
	const noGrid = 'no pixel grid was found: this is not pixel art, keep it as HD art or ask the painter for large square pixels';
	const profX = smooth(profile(flat, 1, y0, y1, false));
	const profY = smooth(profile(flat, 0, x0, x1, false));
	const crop = (p: Float64Array, lo: number, hi: number) => p.slice(Math.max(0, lo - 2), hi + 2);
	const found = findCells(crop(profile(flat, 1, y0, y1, true), x0, x1), crop(profile(flat, 0, x0, x1, true), y0, y1));
	let [fx, fy] = found.cell;
	let [cx, cy] = found.cell;
	if (!(Math.min(fx!, fy!) > 0 && Math.min(...found.strength) >= FFT_SURE)) {
		[fx, fy] = [findPeriod(crop(profX, x0, x1)), findPeriod(crop(profY, y0, y1))];
		[cx, cy] = [findPeriodCoarse(crop(profX, x0, x1)), findPeriodCoarse(crop(profY, y0, y1))];
	}
	if (!(Math.min(fx!, fy!) > 0)) throw new Error(noGrid);

	const snapWith = (fx: number, fy: number, cx: number, cy: number) => {
		const chosen = method === 'auto' ? (Math.min(fx, fy) < WALK_MIN ? 'lattice' : 'walk') : method;

		let cols = 0;
		let size: [number, number] = [fx, fy];
		const cells: Cell[] = [];
		if (chosen === 'walk') {
			const lx = gridLines(profX, cx || fx, x0, x1);
			const ly = gridLines(profY, cy || fy, y0, y1);
			cols = lx.length - 1;
			const rows = ly.length - 1;
			if (cols < 2 || rows < 2) throw new Error(noGrid);
			for (let j = 0; j < rows; j++)
				for (let i = 0; i < cols; i++) cells.push({ x0: lx[i]!, x1: lx[i + 1]!, y0: ly[j]!, y1: ly[j + 1]! });
			size = [(lx.at(-1)! - lx[0]!) / cols, (ly.at(-1)! - ly[0]!) / rows];
		} else {
			const soft = (p: Float64Array) => (Math.min(fx, fy) >= FINE_CELL ? smooth(p) : smooth(p, [0.25, 0.5, 0.25]));
			let [px, ox] = regularLattice(soft(profile(flat, 1, y0, y1, false)), x0, x1, fx);
			let [py, oy] = regularLattice(soft(profile(flat, 0, x0, x1, false)), y0, y1, fy);
			ox! -= 2 * px;
			oy! -= 2 * py;
			cols = Math.floor((x1 - ox) / px) + 3;
			const rows = Math.floor((y1 - oy) / py) + 3;
			const step = TILE / 2;
			const windows = Math.max(1, Math.floor((cols - TILE) / step) + 2),
				bands = Math.max(1, Math.floor((rows - TILE) / step) + 2);
			const band = (axis: 0 | 1, origin: number, per: number, count: number, limit: number) =>
				Array.from({ length: count }, (_, b) => {
					const lo = Math.max(0, Math.round(origin + b * step * per)),
						hi = Math.max(1, Math.min(limit, Math.round(origin + (b * step + TILE) * per)));
					return soft(profile(flat, axis, Math.min(lo, hi), hi, false));
				});
			const dx = shiftField(band(1, oy, py, bands, h), ox, px, windows, step);
			const dy = shiftField(band(0, ox, px, windows, w), oy, py, bands, step);
			for (let j = 0; j < rows; j++) {
				const rowX = Array.from({ length: windows }, (_, k) => along(column(dx, k), TILE / 2, step, j + 0.5));
				for (let i = 0; i < cols; i++) {
					const colY = Array.from({ length: bands }, (_, b) => along(column(dy, b), TILE / 2, step, i + 0.5));
					const left = ox + i * px + along(rowX, TILE / 2, step, i + 0.5),
						top = oy + j * py + along(colY, TILE / 2, step, j + 0.5);
					cells.push({ x0: left, x1: left + px, y0: top, y1: top + py });
				}
			}
			size = [px, py];
		}
		// The picture's own colours: `flat` has soft edges already mixed with the working ground.
		const colours = sampleCells(a, bg, cells);
		const opaque = colours.flatMap((c, i) => (c ? [i] : []));
		if (!opaque.length) throw new Error(noGrid);
		const { palette, index } = mergePalette(
			opaque.map((i) => colours[i]!),
			colors,
			gap,
		);
		const snapped: Array<RGB | null> = new Array(cells.length).fill(null);
		opaque.forEach((i, n) => {
			snapped[i] = palette[index[n]!]!;
		});
		let gx0 = cols;
		let gx1 = 0;
		for (const i of opaque) {
			gx0 = Math.min(gx0, i % cols);
			gx1 = Math.max(gx1, i % cols);
		}
		const gy0 = Math.floor(opaque[0]! / cols);
		const width = gx1 - gx0 + 1;
		const height = Math.floor(opaque.at(-1)! / cols) - gy0 + 1;
		const data = Buffer.alloc(width * height * 4);
		for (const i of opaque) data.set([...snapped[i]!, 255], ((Math.floor(i / cols) - gy0) * width + (i % cols) - gx0) * 4);
		const measured = measureGrid(flat, bg, ground, cells, snapped);
		return { data, width, height, method: chosen, size, colors: palette.length, measured, cells };
	};

	// Painted cells are close to square, but one axis can lock onto a wrong period. When the two differ,
	// also try each as a square and keep the grid that puts the most colour change on its lines.
	let best = snapWith(fx!, fy!, cx!, cy!);
	if (Math.max(fx!, fy!) / Math.min(fx!, fy!) > 1.02) {
		for (const [side, coarse] of [
			[fx!, cx!],
			[fy!, cy!],
		] as const) {
			try {
				const other = snapWith(side, side, coarse, coarse);
				if (other.measured.onGrid > best.measured.onGrid + 0.02) best = other;
			} catch {
				// this square has no grid; keep what we have
			}
		}
	}
	const { data, width, height, method: chosen, size, colors: used, cells } = best;
	const moved = cells.map(({ x0, x1, y0, y1 }) => {
		const dx = (x1 - x0) / 2;
		const dy = (y1 - y0) / 2;
		return { x0: x0 + dx, x1: x1 + dx, y0: y0 + dy, y1: y1 + dy };
	});
	const inPlace = measureGrid(flat, bg, ground, cells, sampleCells(flat, bg, cells)).error;
	const shifted = measureGrid(flat, bg, ground, moved, sampleCells(flat, bg, moved)).error;
	// The floor keeps an exact upscale (error 0) from dividing by nothing.
	const check = { error: best.measured.error, gain: shifted / Math.max(inPlace, 0.004) };
	if (gate) refuse(check, width, height);
	const short = (v: number) => Math.round(v * 1000) / 1000;
	return { data, width, height, method: chosen, cell: [short(size[0]), short(size[1])], colors: used, check };
};

const refuse = ({ error, gain }: GridCheck, width: number, height: number) => {
	const advice = 'keep it as HD art, or paint it again with large square pixels; --force takes it anyway';
	if (width < GATE.side || height < GATE.side) {
		throw new Error(`this is not pixel art: the result would be ${width}x${height}; ${advice}`);
	}
	if (gain < GATE.gain || error > GATE.error) {
		throw new Error(
			`this is not pixel art: enlarged back it differs from the input (error ${error.toFixed(3)}, grid gain ${gain.toFixed(2)}, ` +
				`needs error under ${GATE.error} and gain over ${GATE.gain}); ${advice}`,
		);
	}
};

/** The #rrggbb codes in a list, or in a text file. */
export const readPalette = (value: string): RGB[] => {
	const text = value.includes('#') && !value.includes('/') ? value : readFileSync(value, 'utf8');
	const found = text.match(/#[0-9a-f]{6}\b/gi);
	if (!found) throw new Error(`no #rrggbb colour in ${value}`);
	return [...new Set(found.map((v) => v.toLowerCase()))].map(parseHex);
};

if (import.meta.main) {
	try {
		const { values, positionals } = parseArgs({
			allowPositionals: true,
			options: {
				colors: { type: 'string', default: '32' },
				palette: { type: 'string' },
				method: { type: 'string', default: 'auto' },
				force: { type: 'boolean', default: false },
			},
		});
		const [input, output] = positionals;
		if (!input || !output)
			throw new Error(
				"usage: bun pixelgrid.ts <in> <out.png> [--colors 32] [--palette '#112233,..'|file] [--method auto|walk|lattice] [--force]",
			);
		const colors = Number(values.colors);
		if (!(Number.isInteger(colors) && colors >= 2)) throw new Error('--colors is a whole number, 2 or more');
		const method = values.method;
		if (method !== 'auto' && method !== 'walk' && method !== 'lattice') throw new Error('--method is auto, walk or lattice');
		const palette = values.palette ? readPalette(values.palette) : undefined;
		// A given palette replaces the merge: keep every cell colour until it is mapped.
		const snap = snapPicture(await load(input), { ...(palette ? { colors: Number.POSITIVE_INFINITY, gap: 0 } : { colors }), method, gate: !values.force });
		const result = palette ? lockPalette([snap], palette)[0]! : snap;
		writeRgba(result.data, result, output);
		const used = new Set<number>();
		for (let p = 0; p < result.width * result.height; p++) if (result.data[p * 4 + 3]) used.add(result.data.readUInt32BE(p * 4));
		const colours = [...used].map((v) => toHex([v >>> 24, (v >> 16) & 255, (v >> 8) & 255]));
		console.log(
			JSON.stringify({
				out: output,
				width: result.width,
				height: result.height,
				cell: snap.cell,
				method: snap.method,
				error: Math.round(snap.check.error * 1e4) / 1e4,
				gain: Math.round(snap.check.gain * 100) / 100,
				colors: colours.length,
				palette: colours,
			}),
		);
	} catch (error) {
		fail(error instanceof Error ? error.message : String(error));
	}
}
