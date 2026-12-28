// Motion checks on contract frames: loop seam, loop period, held and repeated
// frames, foot slide, ground line and size drift. Every check returns a number,
// a verdict (ok, look, bad) and the frames involved. It warns; it never edits or
// deletes a frame. Differences are the mean absolute difference of premultiplied
// RGBA (0 to 255) inside the box that holds the drawing in any frame of the clip.
// Lengths are pixels, time is ticks of 1/60 s.
//
//   bun motion.ts report <name.anim.json> [--frames dir] [--clip name] [--speed px/s]
//   bun motion.ts take <dir of PNG frames> [--min N] [--max N]
//
// Ported from agent-sprite-forge skills/generate2dsprite/scripts/forge_core.py and
// skills/video2dsprite/scripts/gait_loop.py (MIT, Copyright (c) 2026 0x0funky), see NOTICE.md.

import { lstatSync, readdirSync, realpathSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { type AnimFile, type Clip, isMirror, isSafeFrameName, validateAnim } from '../boilerplate/anim-types';
import { fail, load, type Raster, round, usageError } from './image';

export type Verdict = 'ok' | 'look' | 'bad';
export type Check = { value: number | null; verdict: Verdict; frames: number[]; note: string };

/** Alpha above this counts as body. */
const BODY_ALPHA = 128;

const check = (value: number | null, verdict: Verdict, note: string, frames: number[] = []): Check => ({
	value: value === null ? null : round(value, 3),
	verdict,
	frames,
	note,
});

const median = (values: number[]) => percentile(values, 50);
function percentile(values: number[], p: number): number {
	if (values.length === 0) return 0;
	const sorted = [...values].sort((a, b) => a - b);
	const at = ((sorted.length - 1) * p) / 100;
	const low = Math.floor(at);
	const a = sorted[low] ?? 0;
	return a + ((sorted[low + 1] ?? a) - a) * (at - low);
}

function sameSize(frames: Raster[]): Raster {
	const first = frames[0];
	if (!first) throw new Error('no frames');
	if (frames.some((f) => f.width !== first.width || f.height !== first.height)) {
		throw new Error('the frames do not all have the same size');
	}
	return first;
}

/** Premultiplied RGBA of each frame, cropped to the box that any frame draws in. */
function crops(frames: Raster[]): Float32Array[] {
	const { width, height } = sameSize(frames);
	let x0 = width;
	let y0 = height;
	let x1 = -1;
	let y1 = -1;
	for (const { data } of frames) {
		for (let p = 0; p < width * height; p++) {
			if ((data[p * 4 + 3] ?? 0) === 0) continue;
			const x = p % width;
			const y = (p - x) / width;
			x0 = Math.min(x0, x);
			x1 = Math.max(x1, x);
			y0 = Math.min(y0, y);
			y1 = Math.max(y1, y);
		}
	}
	if (x1 < 0) return frames.map(() => new Float32Array(4));
	const w = x1 - x0 + 1;
	return frames.map(({ data }) => {
		const out = new Float32Array(w * (y1 - y0 + 1) * 4);
		let at = 0;
		for (let y = y0; y <= y1; y++) {
			for (let x = x0; x <= x1; x++) {
				const p = (y * width + x) * 4;
				const alpha = (data[p + 3] ?? 0) / 255;
				out[at++] = (data[p] ?? 0) * alpha;
				out[at++] = (data[p + 1] ?? 0) * alpha;
				out[at++] = (data[p + 2] ?? 0) * alpha;
				out[at++] = data[p + 3] ?? 0;
			}
		}
		return out;
	});
}

function mad(a: Float32Array, b: Float32Array): number {
	let sum = 0;
	for (let i = 0; i < a.length; i++) sum += Math.abs((a[i] ?? 0) - (b[i] ?? 0));
	return sum / a.length;
}

/** Difference from each frame to the next one; with `wrap`, also last to first. */
export function steps(frames: Raster[], wrap = false): number[] {
	const cut = crops(frames);
	const count = wrap ? cut.length : cut.length - 1;
	return Array.from({ length: count }, (_, i) => mad(cut[i] as Float32Array, cut[(i + 1) % cut.length] as Float32Array));
}

/**
 * The step from the last frame back to the first, over the median step between
 * neighbours. About 1 is a clean loop, far above 1 is a pop, near 0 is a
 * repeated frame at the wrap.
 */
export function seamRatio(frames: Raster[]): Check {
	if (frames.length < 3) return check(null, 'ok', 'fewer than 3 frames: no seam to compare');
	const all = steps(frames, true);
	const seam = all.at(-1) ?? 0;
	const typical = median(all.slice(0, -1));
	const ratio = seam / Math.max(typical, 1e-6);
	const last = [frames.length - 1, 0];
	if (typical < 1e-6) return check(null, 'look', 'the frames barely change, so there is no ratio', last);
	// 0.5 to 2 is the range the upstream gait loop accepts; the outer bounds are starting values.
	const verdict: Verdict = ratio >= 0.5 && ratio <= 2 ? 'ok' : ratio >= 0.25 && ratio <= 3 ? 'look' : 'bad';
	const note =
		ratio > 2
			? 'the wrap jumps: add an in-between or cut at another frame'
			: ratio < 0.5
				? 'the wrap hardly moves: the last frame may repeat the first'
				: 'the wrap moves like any other step';
	return check(ratio, verdict, note, verdict === 'ok' ? [] : last);
}

/** Frames that only repeat their predecessor, and pairs that are nearly identical. */
export function duplicateFrames(frames: Raster[], loop = false): { holds: Check; duplicates: Check } {
	if (frames.length < 2) {
		const none = check(0, 'ok', 'one frame');
		return { holds: none, duplicates: none };
	}
	const step = steps(frames, loop && frames.length > 2);
	const typical = percentile(step, 75);
	const holds: number[] = [];
	const same: number[] = [];
	step.forEach((value, i) => {
		const next = (i + 1) % frames.length;
		// 1.5 and, below, 1.2 and 0.4 are the upstream thresholds.
		if (value <= 1.5) same.push(next);
		const around = Math.max(step[i - 1] ?? 0, step[i + 1] ?? 0);
		if (value <= 1.2 && value < 0.4 * around && value < 0.4 * typical) holds.push(next);
	});
	return {
		holds: check(
			holds.length,
			holds.length ? 'look' : 'ok',
			holds.length ? 'these frames hold the one before: add its ticks to it instead' : 'no held frames',
			holds,
		),
		duplicates: check(
			same.length,
			same.length === step.length && step.length > 1 ? 'bad' : same.length ? 'look' : 'ok',
			same.length ? 'these frames differ very little from the one before' : 'no near duplicates',
			same,
		),
	};
}

export type Period = Check & {
	/** Length of one cycle in frames, refined between frames. */
	period: number | null;
	/** The stretch of the take that repeats, `end` excluded. */
	window: { start: number; end: number } | null;
	/** One clean cycle: the frame indices to keep. */
	keep: number[];
	/** Difference of frames half a period apart over frames a period apart. */
	halfRatio: number | null;
};

/** Average the premultiplied crops down to `side` pixels, enough to tell poses apart. */
function shrunk(frames: Raster[], side = 96): Float32Array[] {
	const { width, height } = sameSize(frames);
	const block = Math.max(1, Math.ceil(Math.max(width, height) / side));
	if (block === 1) return crops(frames);
	const [w, h] = [Math.ceil(width / block), Math.ceil(height / block)];
	return crops(
		frames.map(({ data }) => {
			const sums = new Float64Array(w * h * 4);
			for (let y = 0; y < height; y++) {
				for (let x = 0; x < width; x++) {
					const p = (y * width + x) * 4;
					const to = (Math.floor(y / block) * w + Math.floor(x / block)) * 4;
					const alpha = data[p + 3] ?? 0;
					for (let c = 0; c < 3; c++) sums[to + c] = (sums[to + c] as number) + (data[p + c] ?? 0) * alpha;
					sums[to + 3] = (sums[to + 3] as number) + alpha;
				}
			}
			const out = Buffer.alloc(w * h * 4);
			for (let p = 0; p < w * h * 4; p += 4) {
				const alpha = sums[p + 3] as number;
				for (let c = 0; c < 3; c++) out[p + c] = alpha ? Math.round((sums[p + c] as number) / alpha) : 0;
				out[p + 3] = Math.round(alpha / (block * block));
			}
			return { data: out, width: w, height: h };
		}),
	);
}

/**
 * The repeating stretch of a long take and its period, in frames. For each lag L
 * it takes the longest run of positions t where frame t and frame t + L differ
 * by less than 0.75 of a usual frame step, counting only frames that move. So a
 * standing start and end, or a change of pace, stay outside the window instead
 * of spoiling an average. The longest run wins. A lag whose double matches
 * clearly better is half a stride, and the double is taken.
 */
export function loopPeriod(frames: Raster[], options: { min?: number; max?: number } = {}): Period {
	const n = frames.length;
	const lo = Math.max(2, options.min ?? 4);
	const hi = Math.min(options.max ?? n - 4, n - 4);
	const none = (note: string): Period => ({ ...check(null, 'look', note), period: null, window: null, keep: [], halfRatio: null });
	if (hi < lo) return none(`${n} frames are too few to find a period of ${lo} or more`);
	const cut = shrunk(frames);
	const cache = new Map<number, number>();
	const difference = (i: number, j: number) => {
		let value = cache.get(i * n + j);
		if (value === undefined) cache.set(i * n + j, (value = mad(cut[i] as Float32Array, cut[j] as Float32Array)));
		return value;
	};
	const step = Array.from({ length: n - 1 }, (_, i) => difference(i, i + 1));
	const lively = percentile(step, 90);
	const usual = median(step.filter((v) => v > 0.25 * lively));
	if (!usual) return none('nothing moves');
	const moves = (i: number) => Math.max(step[i] ?? 0, step[i - 1] ?? 0) > 0.25 * usual;
	const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
	const across = (lag: number, start: number, stop: number) =>
		mean(Array.from({ length: stop - start }, (_, i) => difference(start + i, start + i + lag)));

	type Run = { lag: number; start: number; stop: number; score: number };
	const run = (lag: number): Run | null => {
		let best: [number, number] = [0, 0];
		let from = 0;
		for (let t = 0; t <= n - lag; t++) {
			const same = t < n - lag && moves(t) && moves(t + lag) && difference(t, t + lag) <= 0.75 * usual;
			if (same) continue;
			if (t - from > best[1] - best[0]) best = [from, t];
			from = t + 1;
		}
		const [start, stop] = best;
		// A quarter of a period of agreement, and never fewer than 4 frames.
		if (stop - start < Math.max(4, Math.ceil(lag / 4))) return null;
		return { lag, start, stop, score: across(lag, start, stop) };
	};
	const runs = new Map<number, Run>();
	for (let lag = lo; lag <= Math.min(n - 4, hi); lag++) {
		const found = run(lag);
		if (found) runs.set(lag, found);
	}
	const length = (r: Run) => r.stop - r.start;
	let best: Run | undefined;
	for (const r of runs.values()) {
		if (!best || length(r) > length(best) || (length(r) === length(best) && r.score < best.score)) best = r;
	}
	if (!best) return none('the motion does not repeat: no stretch of the take matches itself');
	for (;;) {
		// The same pose with the other leg in front is close; the full stride is closer.
		const double: Run | undefined = [-1, 0, 1]
			.map((d) => runs.get((best as Run).lag * 2 + d))
			.filter((r): r is Run => !!r && r.score * 1.25 + 0.05 < (best as Run).score)
			.sort((a, b) => a.score - b.score)[0];
		if (!double) break;
		best = double;
	}
	const { lag, start, stop, score } = best;
	const [a, c] = [lag > 1 ? across(lag - 1, start, stop) : score, across(lag + 1, start, Math.min(stop, n - lag - 1))];
	const curve = a - 2 * score + c;
	const period = curve > 1e-12 ? lag + Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / curve)) : lag;
	let first = start;
	for (let t = start; t < stop; t++) if (difference(t, t + lag) < difference(first, first + lag)) first = t;
	const half = Math.max(1, Math.round(lag / 2));
	const halfRatio = (across(half, start, Math.min(stop, n - half)) + 0.05) / (score + 0.05);
	const weak = halfRatio < 1.25;
	return {
		...check(
			period,
			weak ? 'look' : 'ok',
			weak
				? 'half this period looks almost the same: it may be half a stride'
				: `frames ${start} to ${stop + lag - 1} repeat; keep ${first} to ${first + lag - 1}`,
		),
		period: round(period),
		window: { start, end: stop + lag },
		keep: Array.from({ length: lag }, (_, i) => first + i),
		halfRatio: round(halfRatio),
	};
}

/** Lowest row with a body pixel, plus one; null for an empty frame. */
export function groundRow({ data, width, height }: Raster): number | null {
	for (let y = height - 1; y >= 0; y--) {
		for (let x = 0; x < width; x++) if ((data[(y * width + x) * 4 + 3] ?? 0) > BODY_ALPHA) return y + 1;
	}
	return null;
}

function shape(frame: Raster): { ground: number; top: number; area: number; cx: number } | null {
	const { data, width, height } = frame;
	let area = 0;
	let sumX = 0;
	let top = height;
	let ground = 0;
	for (let p = 0; p < width * height; p++) {
		if ((data[p * 4 + 3] ?? 0) <= BODY_ALPHA) continue;
		const x = p % width;
		const y = (p - x) / width;
		area++;
		sumX += x + 0.5;
		top = Math.min(top, y);
		ground = Math.max(ground, y + 1);
	}
	return area ? { ground, top, area, cx: sumX / area } : null;
}

const bodyHeight = (shapes: ({ ground: number; top: number } | null)[]) =>
	median(shapes.flatMap((s) => (s ? [s.ground - s.top] : [])));

export type Stride = Check & {
	/** Pixels the planted foot moves against the body, per frame. */
	stridePxPerFrame: number | null;
	/** Ground speed the drawing matches at the clip's own ticks, in pixels per second. */
	speedPxPerSecond: number | null;
};

/**
 * Foot slide. The rows just above the floor (4% of the body height) hold only
 * planted feet. Each frame's band is matched against the next one by a
 * horizontal shift; the stride is the median shift minus how fast the body's
 * centre drifts over the canvas. `frames` in the result lists the frames whose
 * step disagrees with that median, which is where the foot slides.
 */
export function footStride(frames: Raster[], ticks: number[], loop = true): Stride {
	const { width } = sameSize(frames);
	const shapes = frames.map(shape);
	const none = (verdict: Verdict, note: string): Stride => ({
		...check(null, verdict, note),
		stridePxPerFrame: null,
		speedPxPerSecond: null,
	});
	const grounds = shapes.flatMap((s) => (s ? [s.ground] : []));
	if (grounds.length < 3) return none('look', 'fewer than 3 frames with a body');
	const floor = Math.round(percentile(grounds, 90));
	const height = bodyHeight(shapes);
	const band = Math.max(2, Math.round(0.04 * height));
	const reach = Math.max(8, Math.round(0.25 * height));
	const rows = Array.from({ length: band }, (_, i) => floor - band + i).filter((y) => y >= 0);
	const columns = frames.map(({ data }) => {
		const out = new Uint8Array(width * rows.length);
		rows.forEach((y, r) => {
			for (let x = 0; x < width; x++) out[r * width + x] = (data[(y * width + x) * 4 + 3] ?? 0) > BODY_ALPHA ? 1 : 0;
		});
		return out;
	});
	const filled = columns.map((c) => c.reduce((a, b) => a + b, 0));

	const pairs: { from: number; motion: number }[] = [];
	const count = loop ? frames.length : frames.length - 1;
	for (let from = 0; from < count; from++) {
		const to = (from + 1) % frames.length;
		if ((filled[from] ?? 0) < 2 || (filled[to] ?? 0) < 2) continue;
		const a = columns[from] as Uint8Array;
		const b = columns[to] as Uint8Array;
		const costs: number[] = [];
		for (let shift = -reach; shift <= reach; shift++) {
			let cost = 0;
			for (let r = 0; r < rows.length; r++) {
				for (let x = -reach; x < width + reach; x++) {
					const here = x >= 0 && x < width ? (a[r * width + x] as number) : 0;
					const there = x + shift >= 0 && x + shift < width ? (b[r * width + x + shift] as number) : 0;
					cost += Math.abs(here - there);
				}
			}
			costs.push(cost);
		}
		let best = 0;
		costs.forEach((cost, i) => {
			// On a tie the smaller shift wins.
			const closer = Math.abs(i - reach) < Math.abs(best - reach);
			if (cost < (costs[best] as number) || (cost === costs[best] && closer)) best = i;
		});
		// Over 0.6 of the band's pixels unmatched: not the same foot.
		if ((costs[best] as number) / ((filled[from] ?? 0) + (filled[to] ?? 0)) > 0.6) continue;
		let motion = best - reach;
		const [left, mid, right] = [costs[best - 1], costs[best] as number, costs[best + 1]];
		if (left !== undefined && right !== undefined) {
			const curve = left - 2 * mid + right;
			if (curve > 1e-12) motion += (0.5 * (left - right)) / curve;
		}
		pairs.push({ from, motion });
	}
	if (pairs.length < 2) return none('look', 'too few frame pairs with a foot on the ground to measure a stride');

	const centre = median(pairs.map((p) => p.motion));
	const agrees = (p: { motion: number }) => Math.abs(p.motion - centre) <= Math.max(0.5, 0.25 * Math.abs(centre));
	const used = pairs.filter(agrees);
	if (used.length < 2) return none('bad', 'no two steps agree on how the ground moves');
	// Drift of the body across the canvas: least squares slope of its centre.
	const points = shapes.flatMap((s, i) => (s ? [[i, s.cx] as const] : []));
	const meanI = points.reduce((a, [i]) => a + i, 0) / points.length;
	const meanX = points.reduce((a, [, x]) => a + x, 0) / points.length;
	const spread = points.reduce((a, [i]) => a + (i - meanI) ** 2, 0);
	const root = spread ? points.reduce((a, [i, x]) => a + (i - meanI) * (x - meanX), 0) / spread : 0;
	const ground = median(used.map((p) => p.motion));
	const stride = Math.abs(ground - root);
	if (stride < Math.max(0.3, 0.004 * height)) return none('look', 'the feet do not move against the body: no stride');
	const speed = median(used.map((p) => (Math.abs(p.motion - root) * 60) / (ticks[p.from] ?? 1)));
	const off = pairs.filter((p) => !agrees(p)).map((p) => p.from);
	// A step where the weight moves to the other foot disagrees too, so a few are normal.
	const share = off.length / pairs.length;
	const verdict: Verdict = share <= 0.34 ? 'ok' : share <= 0.5 ? 'look' : 'bad';
	return {
		...check(
			share,
			verdict,
			`move the character at ${round(speed, 1)} px/s; ${off.length} of ${pairs.length} steps disagree`,
			off,
		),
		stridePxPerFrame: round(stride),
		speedPxPerSecond: round(speed, 1),
	};
}

/** Animation playback rate that keeps the feet still when the game moves at `speed` px/s. */
export const playbackRate = (speed: number, stride: Stride) =>
	stride.speedPxPerSecond ? Math.abs(speed) / stride.speedPxPerSecond : null;

/** How far each frame's lowest pixel sits from the ground line `pivotY`, worst case, in pixels. */
export function groundDrift(frames: Raster[], pivotY: number): Check {
	const shapes = frames.map(shape);
	const height = bodyHeight(shapes);
	const offsets = shapes.map((s) => (s ? s.ground - pivotY : null));
	const empty = offsets.flatMap((v, i) => (v === null ? [i] : []));
	if (empty.length) return check(null, 'bad', 'empty frames', empty);
	const worst = Math.max(...offsets.map((v) => Math.abs(v as number)));
	const limit = Math.max(2, 0.04 * height);
	const off = offsets.flatMap((v, i) => (Math.abs(v as number) > 1 ? [i] : []));
	const verdict: Verdict = worst <= 1 ? 'ok' : worst <= limit ? 'look' : 'bad';
	return check(worst, verdict, off.length ? 'these frames leave the ground line' : 'on the ground line', off);
}

/** Largest change of size (square root of the area) against the median frame, or `reference`. */
export function sizeDrift(frames: Raster[], reference?: number): Check {
	const sizes = frames.map((f) => Math.sqrt(shape(f)?.area ?? 0));
	const base = reference ?? median(sizes);
	if (!base) return check(null, 'bad', 'empty frames', sizes.map((_, i) => i));
	const change = sizes.map((s) => Math.abs(s / base - 1));
	const worst = Math.max(...change);
	const off = change.flatMap((v, i) => (v > 0.08 ? [i] : []));
	// 8% is the upstream zoom gate; 20% is a starting value.
	const verdict: Verdict = worst <= 0.08 ? 'ok' : worst <= 0.2 ? 'look' : 'bad';
	const note = off.length
		? 'these frames are bigger or smaller: check scale, or a weapon or effect that should be there'
		: 'size holds';
	return check(worst, verdict, note, off);
}

export type ClipReport = { checks: Record<string, Check>; stride?: Stride };

const AIRBORNE = /jump|fall|fly|air|hover|death|die|knock/i;
const GAIT = /walk|run|sprint|move|jog/i;

/** Every check that applies to one drawn clip. The clip name decides which do. */
export function checkClip(name: string, clip: Clip, frames: Raster[], pivot: { x: number; y: number }): ClipReport {
	const { holds, duplicates } = duplicateFrames(frames, clip.loop);
	const checks: Record<string, Check> = { holds, duplicates, size: sizeDrift(frames) };
	if (!AIRBORNE.test(name)) checks.ground = groundDrift(frames, pivot.y);
	if (!clip.loop) return { checks };
	checks.seam = seamRatio(frames);
	if (frames.length >= 16) {
		// A clip holding one cycle has nothing to report here.
		const found = loopPeriod(frames);
		if (found.period !== null) {
			checks.period = { ...found, verdict: 'look', note: `the clip repeats inside itself every ${found.period} frames` };
		}
	}
	if (!GAIT.test(name)) return { checks };
	const stride = footStride(frames, clip.ticks);
	checks.slide = stride;
	return { checks, stride };
}

/**
 * `relative` under `root`, as an absolute path. Throws when it leaves `root`,
 * by `..` or through a symlink anywhere on the way, the last step included.
 */
export function inside(root: string, relative: string): string {
	const base = resolve(root);
	const path = resolve(base, relative);
	const refuse = () => new Error(`refused: '${relative}' leaves ${base}`);
	if (!path.startsWith(base + sep)) throw refuse();
	let found = path;
	while (found !== base && !lstatSync(found, { throwIfNoEntry: false })) found = dirname(found);
	if (found !== base) {
		let real: string;
		try {
			real = realpathSync(found);
		} catch {
			// A link to nothing: writing through it would create the far end.
			throw refuse();
		}
		if (!real.startsWith(realpathSync(base) + sep)) throw refuse();
	}
	return path;
}

/** Read and validate an anim.json. Throws with every problem named. */
export async function readAnim(path: string): Promise<AnimFile> {
	const source = Bun.file(path);
	if (!(await source.exists())) throw new Error(`no such file: ${path}`);
	const file = (await source.json().catch(() => {
		throw new Error(`${path} is not JSON`);
	})) as AnimFile;
	if (!file || typeof file.name !== 'string' || !file.frame || !file.pivot || !file.clips) {
		throw new Error(`${path} is not an anim.json: it needs name, frame, pivot and clips`);
	}
	const errors = validateAnim(file);
	if (errors.length) throw new Error(`${path}: ${errors.join('; ')}`);
	return file;
}

/** The PNG of one frame name under `root`, with its size checked against the file. */
export async function loadFrame(file: AnimFile, root: string, frame: string, suffix = ''): Promise<Raster> {
	if (!isSafeFrameName(frame)) throw new Error(`frame name '${frame}' is not safe as a path`);
	const path = inside(root, `${frame}${suffix}.png`);
	// load() in image.ts exits the process on a missing file; a library must throw.
	if (!(await Bun.file(path).exists())) throw new Error(`missing frame: ${path}`);
	const raster = await load(path);
	if (raster.width !== file.frame.w || raster.height !== file.frame.h) {
		throw new Error(`${path} is ${raster.width}x${raster.height}, the file says ${file.frame.w}x${file.frame.h}`);
	}
	return raster;
}

export type Report = { name: string; worst: Verdict; clips: Record<string, ClipReport> };

const RANK: Record<Verdict, number> = { ok: 0, look: 1, bad: 2 };
export const worstVerdict = (verdicts: Verdict[]): Verdict =>
	verdicts.reduce<Verdict>((a, b) => (RANK[b] > RANK[a] ? b : a), 'ok');

/** Check every drawn clip of a file. `only` keeps one clip. */
export async function checkFile(file: AnimFile, root: string, only?: string): Promise<Report> {
	const clips: Record<string, ClipReport> = {};
	for (const [name, clip] of Object.entries(file.clips)) {
		if (isMirror(clip) || (only && only !== name)) continue;
		const frames = await Promise.all(clip.frames.map((frame) => loadFrame(file, root, frame)));
		clips[name] = checkClip(name, clip, frames, file.pivot);
	}
	if (only && !clips[only]) throw new Error(`${file.name}: no drawn clip '${only}'`);
	const worst = worstVerdict(Object.values(clips).flatMap((c) => Object.values(c.checks).map((v) => v.verdict)));
	return { name: file.name, worst, clips };
}

if (import.meta.main) {
	const usage = {
		report: 'report <name.anim.json> [--frames dir] [--clip name] [--speed px/s]',
		take: 'take <dir of PNG frames> [--min N] [--max N]',
	};
	try {
		const { values, positionals } = parseArgs({
			allowPositionals: true,
			options: {
				frames: { type: 'string' },
				clip: { type: 'string' },
				speed: { type: 'string' },
				min: { type: 'string' },
				max: { type: 'string' },
			},
		});
		const [command, input] = positionals;
		const number = (flag: 'speed' | 'min' | 'max') => {
			const text = values[flag];
			if (text === undefined) return undefined;
			const value = Number(text);
			if (!(value > 0)) fail(`--${flag} is a number above 0`);
			return value;
		};
		if (command === 'report' && input) {
			const file = await readAnim(input);
			const report = await checkFile(file, values.frames ?? dirname(input), values.clip);
			const speed = number('speed');
			const rates = speed
				? Object.fromEntries(
						Object.entries(report.clips).flatMap(([name, c]) =>
							c.stride ? [[name, playbackRate(speed, c.stride)]] : [],
						),
					)
				: undefined;
			console.log(JSON.stringify({ ...report, playbackRate: rates }));
		} else if (command === 'take' && input) {
			const names = readdirSync(input)
				.filter((n) => n.endsWith('.png'))
				.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
			if (names.length < 3) fail(`${input} holds ${names.length} PNG frames, at least 3 are needed`);
			const frames = await Promise.all(names.map((n) => load(join(input, n))));
			const period = loopPeriod(frames, { min: number('min'), max: number('max') });
			const { holds, duplicates } = duplicateFrames(frames);
			const keep = period.keep.map((i) => names[i]);
			console.log(JSON.stringify({ take: basename(input), frames: names.length, period, keep, holds, duplicates }));
		} else {
			usageError('motion.ts', usage);
		}
	} catch (error) {
		fail(error instanceof Error ? error.message : String(error));
	}
}
