/**
 * Proves an effect before it ships.
 *
 *   bun check.ts <effect.ts>... [--scale 4] [--seed 1]
 *   bun check.ts --crowd <effect.ts>... [--count 8] [--every 8] [--spread 0]
 *
 * Prints one JSON object and exits 1 when a check fails. As a library it is safe
 * in a browser.
 *
 * Flash check: WCAG 2.2 success criterion 2.3.1, general and red flash. The
 * effect is composited over a dark and a light background at 60 Hz, replayed at
 * its cooldown, and every pixel's flashes are counted in a sliding 1 s window.
 * It fails when more than the area limit flashes more than 3 times in one
 * window. The limit is 21,824 screen px at 1024x768 (25% of a 341x256
 * rectangle), so `scale` (screen px per art px on that screen, default 4, a
 * starting value) matters. The whole canvas counts as one 10 degree field,
 * which is stricter than the standard. It does not judge striped patterns.
 *
 * Crowd check (`--crowd`, `checkCrowd`): the flash check alone, over several
 * effects added on one scene. `--count` plays start `--every` ticks apart, take
 * the files in turn and stand `--spread` art px apart in a row (0: all on one
 * spot). It does not apply cooldowns: in a fight each play has its own source.
 * Flashes are counted pixel by pixel, so flashes that move from place to place
 * are not added up: a row that passes with a wide `--spread` can still flicker as
 * a whole. Check the worst case with `--spread 0`.
 */

import { alphaOf, BACKGROUNDS, chromaticity, type Color, hex, luminance, rgba } from './color';
import { createEffect, type Effect, type EffectModule, type EffectOptions } from './effect';
import { addLight, composite, type Frame, over } from './painter';
import { stepsAt } from './sim';

/** Below this, on every channel, added light is invisible. */
export const FAINT = 4;
const AREA_LIMIT_PX = 21824;

export const lit = (emission: number): boolean =>
	(emission & 255) >= FAINT || ((emission >>> 8) & 255) >= FAINT || ((emission >>> 16) & 255) >= FAINT;

/** Pixels of a frame that show something. */
export function drawnPixels(frame: Frame): number {
	let n = 0;
	for (let i = 0; i < frame.color.length; i++) {
		if (alphaOf(frame.color[i] ?? 0) > 0 || lit(frame.emission[i] ?? 0)) n += 1;
	}
	return n;
}

export interface FlashReport {
	/** Most flashes in any second over more than the area limit (counted up to 8). */
	flashesPerSecond: number;
	redFlashesPerSecond: number;
	/** Largest area, in art pixels, that flashed more than 3 times in a second. */
	failingAreaPx: number;
	areaLimitPx: number;
	pass: boolean;
}

const HISTORY = 16;
const WINDOW = 60;

/** Times of each pixel's last transitions, and how many fall in the last second. */
class Transitions {
	private readonly times: Int32Array;
	private readonly total: Int32Array;
	private readonly last: Int32Array;

	constructor(pixels: number) {
		this.times = new Int32Array(pixels * HISTORY).fill(-WINDOW * 2);
		this.total = new Int32Array(pixels);
		this.last = new Int32Array(pixels).fill(-WINDOW * 2);
	}

	record(pixel: number, tick: number): void {
		const n = this.total[pixel] ?? 0;
		this.times[pixel * HISTORY + (n % HISTORY)] = tick;
		this.total[pixel] = n + 1;
		this.last[pixel] = tick;
	}

	/** `counts[k]`: pixels with `k` flashes (pairs of transitions) in the second ending at `tick`. */
	histogram(tick: number): number[] {
		const counts = new Array<number>(HISTORY / 2 + 1).fill(0);
		for (let p = 0; p < this.total.length; p++) {
			if (tick - (this.last[p] ?? 0) >= WINDOW) continue;
			let inside = 0;
			for (let k = 0; k < HISTORY; k++) if (tick - (this.times[p * HISTORY + k] ?? 0) < WINDOW) inside += 1;
			const flashes = inside >> 1;
			counts[flashes] = (counts[flashes] ?? 0) + 1;
		}
		return counts;
	}
}

/**
 * Counts flashes in opaque frames shown one per 1/60 s. Push the empty scene
 * first, so the effect's appearance counts. A pushed frame may be reused.
 */
function flashMeter(areaLimitPx: number): { push(frame: Uint32Array): void; report(): FlashReport } {
	let general: Transitions | undefined;
	let red: Transitions | undefined;
	let low = new Float32Array(0);
	let high = new Float32Array(0);
	let direction = new Int8Array(0);
	let wasRed = new Uint8Array(0);
	let uv = new Float32Array(0);
	const cache = new Map<number, { l: number; red: boolean; u: number; v: number }>();
	const measure = (c: Color) => {
		let m = cache.get(c);
		if (!m) {
			const [u, v] = chromaticity(c);
			const sum = (c & 255) + ((c >>> 8) & 255) + ((c >>> 16) & 255);
			const l = luminance(c);
			// Saturation is a ratio of linear values, as in the WCAG note.
			const r = luminance(rgba(c & 255, 0, 0)) / 0.2126;
			const g = luminance(rgba(0, (c >>> 8) & 255, 0)) / 0.7152;
			const b = luminance(rgba(0, 0, (c >>> 16) & 255)) / 0.0722;
			m = { l, red: sum > 0 && r / (r + g + b) >= 0.8, u, v };
			cache.set(c, m);
		}
		return m;
	};

	const worst = { general: 0, red: 0, area: 0 };
	let tick = 0;
	const push = (frame: Uint32Array) => {
		if (!general || !red) {
			const n = frame.length;
			general = new Transitions(n);
			red = new Transitions(n);
			low = new Float32Array(n);
			high = new Float32Array(n);
			direction = new Int8Array(n);
			wasRed = new Uint8Array(n);
			uv = new Float32Array(n * 2);
			for (let p = 0; p < n; p++) {
				const m = measure(frame[p] ?? 0);
				low[p] = high[p] = m.l;
				wasRed[p] = m.red ? 1 : 0;
				uv[p * 2] = m.u;
				uv[p * 2 + 1] = m.v;
			}
		}
		for (let p = 0; p < frame.length; p++) {
			const m = measure(frame[p] ?? 0);
			const lo = low[p] ?? 0;
			const hi = high[p] ?? 0;
			const dir = direction[p] ?? 0;
			// Before the first transition `low` and `high` are the range seen. After
			// a rise both hold the maximum, after a fall the minimum.
			const rose = dir <= 0 && m.l - lo >= 0.1 && lo < 0.8;
			const fell = dir >= 0 && hi - m.l >= 0.1 && m.l < 0.8;
			if (rose || fell) {
				general.record(p, tick);
				direction[p] = rose ? 1 : -1;
				low[p] = high[p] = m.l;
			} else {
				// Rising follows the maximum, falling the minimum, before the first both.
				low[p] = dir > 0 ? Math.max(lo, m.l) : Math.min(lo, m.l);
				high[p] = dir < 0 ? Math.min(hi, m.l) : Math.max(hi, m.l);
			}
			if ((m.red ? 1 : 0) !== wasRed[p]) {
				if (Math.hypot(m.u - (uv[p * 2] ?? 0), m.v - (uv[p * 2 + 1] ?? 0)) > 0.2) {
					red.record(p, tick);
					wasRed[p] = m.red ? 1 : 0;
					uv[p * 2] = m.u;
					uv[p * 2 + 1] = m.v;
				}
			}
			// The reference stays at the last state counted: following every frame would hide a red that ramps up.
		}
		for (const [kind, set] of [['general', general], ['red', red]] as const) {
			const counts = set.histogram(tick);
			let above = 0;
			for (let k = counts.length - 1; k > 0; k--) {
				above += counts[k] ?? 0;
				if (above > areaLimitPx) {
					worst[kind] = Math.max(worst[kind], k);
					break;
				}
			}
			worst.area = Math.max(worst.area, counts.slice(4).reduce((a, b) => a + b, 0));
		}
		tick += 1;
	};
	const report = () => ({
		flashesPerSecond: worst.general,
		redFlashesPerSecond: worst.red,
		failingAreaPx: worst.area,
		areaLimitPx: Math.floor(areaLimitPx),
		pass: worst.general <= 3 && worst.red <= 3,
	});
	return { push, report };
}

/** The flashes in a run of opaque frames, the empty scene first. */
export function analyzeFlashes(frames: Iterable<Uint32Array>, areaLimitPx: number): FlashReport {
	const meter = flashMeter(areaLimitPx);
	for (const frame of frames) meter.push(frame);
	return meter.report();
}

/**
 * The scene at 60 Hz with the effect replayed every `cooldownTicks`, once per
 * background. The effect is drawn once; the yielded buffers are reused.
 */
export function* replay(module: EffectModule, backgrounds: readonly Color[], options: EffectOptions = {}): Generator<Uint32Array[]> {
	const { durationTicks } = module.timeline;
	const every = module.cooldownTicks;
	const total = module.loop ? Math.max(durationTicks * 2, 180) : every * Math.ceil(120 / every) + durationTicks + WINDOW;
	const size = createEffect(module, options).render();
	const scenes = backgrounds.map((background) => new Uint32Array(size.w * size.h).fill(background));
	yield scenes;
	let playing: Array<{ start: number; effect: Effect }> = [];
	for (let tick = 0; tick < total; tick++) {
		if (module.loop ? tick === 0 : tick % every === 0) {
			const seed = (options.seed ?? 1) + tick;
			playing.push({ start: tick, effect: createEffect(module, { ...options, seed }) });
		}
		playing = playing.filter((p) => module.loop || tick - p.start < durationTicks);
		const shown = playing.map((p) => {
			p.effect.seekTicks(tick - p.start);
			return p.effect.render();
		});
		scenes.forEach((out, k) => {
			out.fill(backgrounds[k] ?? 0);
			for (const f of shown) for (let i = 0; i < out.length; i++) out[i] = over(f.color[i] ?? 0, out[i] ?? 0);
			for (const f of shown) for (let i = 0; i < out.length; i++) out[i] = addLight(out[i] ?? 0, f.emission[i] ?? 0);
		});
		yield scenes;
	}
}

/** The worse of the two backgrounds. */
function meterBackgrounds(frames: (backgrounds: Color[]) => Iterable<Uint32Array[]>, scale: number): FlashReport {
	const limit = AREA_LIMIT_PX / scale ** 2;
	const meters = Object.values(BACKGROUNDS).map(() => flashMeter(limit));
	for (const scenes of frames(Object.values(BACKGROUNDS).map(hex))) {
		scenes.forEach((scene, k) => meters[k]?.push(scene));
	}
	return meters.map((m) => m.report()).reduce((a, b) => ({
		flashesPerSecond: Math.max(a.flashesPerSecond, b.flashesPerSecond),
		redFlashesPerSecond: Math.max(a.redFlashesPerSecond, b.redFlashesPerSecond),
		failingAreaPx: Math.max(a.failingAreaPx, b.failingAreaPx),
		areaLimitPx: a.areaLimitPx,
		pass: a.pass && b.pass,
	}));
}

/** The flash check over both backgrounds; the worse one is reported. */
export function checkFlashes(module: EffectModule, options: EffectOptions & { scale?: number } = {}): FlashReport {
	return meterBackgrounds((backgrounds) => replay(module, backgrounds, options), options.scale ?? 4);
}

/** One effect of a crowd: it starts at tick `at`, its origin `x`, `y` art px from a shared point. */
export interface Play {
	module: EffectModule;
	at: number;
	x?: number;
	y?: number;
	options?: EffectOptions;
}

/** The scene at 60 Hz with every play added to it in order. The yielded buffers are reused. */
function* crowd(plays: readonly Play[], backgrounds: readonly Color[]): Generator<Uint32Array[]> {
	const placed = plays.map(({ module, at, x = 0, y = 0, options = {} }) => {
		const effect = createEffect(module, options);
		const size = effect.render();
		return { module, at, effect, w: size.w, h: size.h, left: Math.round(x) - effect.origin.x, top: Math.round(y) - effect.origin.y };
	});
	const left = Math.min(...placed.map((p) => p.left));
	const top = Math.min(...placed.map((p) => p.top));
	const w = Math.max(...placed.map((p) => p.left + p.w)) - left;
	const h = Math.max(...placed.map((p) => p.top + p.h)) - top;
	const total = WINDOW + Math.max(...placed.map((p) => p.at + (p.module.loop ? Math.max(p.module.timeline.durationTicks * 2, 180) : p.module.timeline.durationTicks)));
	const scenes = backgrounds.map((background) => new Uint32Array(w * h).fill(background));
	yield scenes;
	for (let tick = 0; tick < total; tick++) {
		const shown = placed
			.filter((p) => tick >= p.at && (p.module.loop || tick - p.at < p.module.timeline.durationTicks))
			.map((p) => {
				p.effect.seekTicks(tick - p.at);
				return { p, frame: p.effect.render() };
			});
		scenes.forEach((out, k) => {
			out.fill(backgrounds[k] ?? 0);
			// All the covering colour first, then all the light, as in `replay`.
			for (const layer of ['color', 'emission'] as const) {
				const blend = layer === 'color' ? (under: Color, c: Color) => over(c, under) : addLight;
				for (const { p, frame } of shown) {
					for (let i = 0; i < p.w * p.h; i++) {
						const at = (p.top - top + Math.floor(i / p.w)) * w + p.left - left + (i % p.w);
						out[at] = blend(out[at] ?? 0, frame[layer][i] ?? 0);
					}
				}
			}
		});
		yield scenes;
	}
}

/**
 * The flash check over several effects on one scene: each may pass alone and
 * fail when they add up.
 */
export function checkCrowd(plays: readonly Play[], options: { scale?: number } = {}): FlashReport {
	if (plays.length === 0) throw new Error('checkCrowd: no plays');
	if (!plays.every((p) => Number.isInteger(p.at) && p.at >= 0)) throw new Error('checkCrowd: `at` is a tick, 0 or more');
	return meterBackgrounds((backgrounds) => crowd(plays, backgrounds), options.scale ?? 4);
}

const fingerprint = (frame: Frame): string => {
	let h = 0x811c9dc5;
	for (const buffer of [frame.color, frame.emission]) {
		for (let i = 0; i < buffer.length; i++) h = Math.imul(h ^ (buffer[i] ?? 0), 0x01000193);
	}
	return (h >>> 0).toString(16);
};

/** Host rates that disagree with a seek to the same age. */
export function checkDeterminism(module: EffectModule, options: EffectOptions = {}): string[] {
	const seconds = (module.timeline.durationTicks * (module.loop ? 2 : 1)) / 60;
	const errors: string[] = [];
	const reference = createEffect(module, options);
	const byStep = new Map<number, string>();
	for (let step = 0; step <= stepsAt(seconds) + 4; step++) {
		reference.seek(step / 120);
		byStep.set(step, fingerprint(reference.render()));
	}
	for (const hz of [30, 60, 144]) {
		const live = createEffect(module, options);
		for (let i = 1; i <= Math.ceil(seconds * hz); i++) {
			live.advance(1 / hz);
			if (fingerprint(live.render()) !== byStep.get(stepsAt(i / hz))) {
				errors.push(`at ${hz} Hz, frame ${i} differs from a seek to the same age`);
				break;
			}
		}
	}
	const scrubbed = createEffect(module, options);
	for (const at of [seconds, seconds / 3, seconds / 7]) {
		scrubbed.seek(at);
		if (fingerprint(scrubbed.render()) !== byStep.get(stepsAt(at))) errors.push(`seeking to ${at.toFixed(3)} s differs`);
	}
	return errors;
}

export interface CheckReport {
	effect: string;
	ok: boolean;
	errors: string[];
	warnings: string[];
	stats: { avgMs: number; maxMs: number; peakPixels: number; flashes: FlashReport };
}

export function checkEffect(module: EffectModule, options: EffectOptions & { scale?: number } = {}): CheckReport {
	const errors: string[] = [];
	const warnings: string[] = [];
	const { durationTicks } = module.timeline;

	if (!module.loop) {
		const effect = createEffect(module, options);
		effect.seekTicks(durationTicks);
		const left = drawnPixels(effect.renderRaw());
		if (left > 0) errors.push(`does not end empty: ${left} pixels at tick ${durationTicks}`);
	}

	const pad = 32;
	const padded = createEffect(module, { ...options, pad });
	const spilled = new Set<number>();
	const reach = { left: 0, top: 0, right: module.size.w - 1, bottom: module.size.h - 1 };
	let peakPixels = 0;
	const loopFrames: Uint32Array[] = [];
	for (let tick = 0; tick < durationTicks; tick++) {
		padded.seekTicks(tick);
		const frame = padded.render();
		let n = 0;
		for (let i = 0; i < frame.color.length; i++) {
			if (alphaOf(frame.color[i] ?? 0) === 0 && !lit(frame.emission[i] ?? 0)) continue;
			n += 1;
			const x = (i % frame.w) - pad;
			const y = Math.floor(i / frame.w) - pad;
			if (x < 0 || y < 0 || x >= module.size.w || y >= module.size.h) spilled.add(i);
			reach.left = Math.min(reach.left, x);
			reach.top = Math.min(reach.top, y);
			reach.right = Math.max(reach.right, x);
			reach.bottom = Math.max(reach.bottom, y);
		}
		peakPixels = Math.max(peakPixels, n);
		if (module.loop && tick % 2 === 0) {
			loopFrames.push(composite(frame, hex(BACKGROUNDS.dark)));
		}
	}
	if (spilled.size > 0) errors.push(`draws outside the ${module.size.w}x${module.size.h} canvas (${spilled.size} pixels, drawing spans x ${reach.left}..${reach.right}, y ${reach.top}..${reach.bottom})`);
	if (peakPixels === 0) errors.push('draws nothing');

	if (module.loop) {
		const changed = (a: Uint32Array, b: Uint32Array) => a.reduce((n, v, i) => n + (v === b[i] ? 0 : 1), 0);
		const steps = loopFrames.slice(1).map((f, i) => changed(loopFrames[i] ?? f, f));
		const seam = changed(loopFrames.at(-1) ?? new Uint32Array(0), loopFrames[0] ?? new Uint32Array(0));
		const usual = Math.max(0, ...steps);
		if (seam > usual * 1.25) errors.push(`the loop jumps at its seam: ${seam} pixels change, at most ${usual} elsewhere`);
	}

	for (const [name, ramp] of Object.entries(module.ramps)) {
		if (ramp.length < 3) errors.push(`ramp '${name}' has ${ramp.length} colours; 3 or more are needed to shade`);
	}
	const two = Object.fromEntries(Object.entries(module.ramps).map(([name, ramp]) => [name, [ramp[0] ?? '#000', ramp.at(-1) ?? '#fff']]));
	const short = createEffect(module, { ...options, ramps: two });
	short.seekTicks(module.timeline.impactTick + 1);
	if (drawnPixels(short.render()) === 0 && peakPixels > 0) warnings.push('draws nothing just after impact with 2-colour ramps');

	errors.push(...checkDeterminism(module, options));

	const timed = createEffect(module, options);
	let sum = 0;
	let maxMs = 0;
	for (let tick = 0; tick < durationTicks; tick++) {
		const from = performance.now();
		timed.seekTicks(tick);
		timed.render();
		const ms = performance.now() - from;
		sum += ms;
		maxMs = Math.max(maxMs, ms);
	}
	const avgMs = sum / durationTicks;
	if (avgMs > 4) warnings.push(`${avgMs.toFixed(1)} ms a frame on average, over the 4 ms budget`);

	const flashes = checkFlashes(module, options);
	if (!flashes.pass) {
		errors.push(
			`flashes ${Math.max(flashes.flashesPerSecond, flashes.redFlashesPerSecond)} times a second over ${flashes.failingAreaPx} art px (limit 3 times, ${flashes.areaLimitPx} px; WCAG 2.3.1)`,
		);
	}
	return {
		effect: module.name,
		ok: errors.length === 0,
		errors,
		warnings,
		stats: { avgMs: Number(avgMs.toFixed(2)), maxMs: Number(maxMs.toFixed(2)), peakPixels, flashes },
	};
}

/** Import a module file's default export. */
export async function loadEffect(path: string): Promise<EffectModule> {
	const { resolve } = await import('node:path');
	const { pathToFileURL } = await import('node:url');
	const found = (await import(pathToFileURL(resolve(path)).href)) as { default?: EffectModule };
	if (!found.default?.create) throw new Error(`${path}: no default export made with defineEffect()`);
	return found.default;
}

async function main(): Promise<void> {
	const { parseArgs } = await import('node:util');
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			scale: { type: 'string', default: '4' },
			seed: { type: 'string', default: '1' },
			crowd: { type: 'boolean', default: false },
			count: { type: 'string', default: '8' },
			every: { type: 'string', default: '8' },
			spread: { type: 'string', default: '0' },
		},
	});
	const scale = Number(values.scale);
	const seed = Number(values.seed);
	const count = Number(values.count);
	const every = Number(values.every);
	const spread = Number(values.spread);
	const badCrowd = !(Number.isInteger(count) && count > 0 && Number.isInteger(every) && every >= 0 && Number.isFinite(spread) && spread >= 0);
	if (positionals.length === 0 || !(scale > 0) || !Number.isInteger(seed) || badCrowd) {
		console.error('usage: bun check.ts <effect.ts>... [--scale 4] [--seed 1] [--crowd [--count 8] [--every 8] [--spread 0]]');
		process.exit(1);
	}
	if (values.crowd) {
		const modules = await Promise.all(positionals.map(loadEffect));
		const plays: Play[] = [];
		for (let i = 0; i < count; i++) {
			const module = modules[i % modules.length];
			if (module) plays.push({ module, at: i * every, x: i * spread, options: { seed: seed + i } });
		}
		const flashes = checkCrowd(plays, { scale });
		console.log(JSON.stringify({ ok: flashes.pass, crowd: { effects: modules.map((m) => m.name), count, every, spread, flashes } }, null, 2));
		process.exit(flashes.pass ? 0 : 1);
	}
	const reports: CheckReport[] = [];
	for (const path of positionals) reports.push(checkEffect(await loadEffect(path), { scale, seed }));
	const ok = reports.every((r) => r.ok);
	console.log(JSON.stringify({ ok, effects: reports }, null, 2));
	process.exit(ok ? 0 : 1);
}

if (import.meta.main) {
	main().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : String(error));
		process.exit(1);
	});
}
