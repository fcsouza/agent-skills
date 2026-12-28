/**
 * The effect module type and a live instance of one.
 *
 * A module says how big it is, when its moments are, which ramps it uses, and
 * gives `create()`, which returns the state: `step()` moves it by exactly
 * `STEP` seconds, `draw()` paints it. `draw()` must not change state or take
 * numbers from a stream. A looping module has no `step()`: it draws from `t` in
 * [0, duration) alone (see `cycle()` in sim.ts).
 *
 * Drawing space: art pixels around the contact point, x east, y down.
 */

import { type Color, fit, hex, type Ramp } from './color';
import { createFrame, type Frame, Painter } from './painter';
import { Rng, streamSeed } from './rng';
import { STEP, STEPS_PER_TICK, stepsAt, TICK_HZ } from './sim';
import { type Timeline, validateTimeline } from './timeline';

export interface EffectContext {
	seed: number;
	/** The module's `params` with the caller's on top. */
	params: Record<string, number>;
	reduceFlashes: boolean;
	/** A ramp by name, always as long as the module's default. */
	ramp: (name: string) => Ramp;
	/** The random stream of one emitter. */
	stream: (name: string) => Rng;
}

export interface EffectSim {
	/** Advance by `dt` (always `STEP`). `t` is the time after the step, in seconds. */
	step?: (dt: number, t: number) => void;
	draw: (p: Painter, t: number) => void;
}

export interface EffectModule {
	/** Kebab case; also the file name. */
	name: string;
	/** Canvas in art pixels. */
	size: { w: number; h: number };
	/** The contact point in the canvas; the sheet's pivot comes from it. */
	origin: { x: number; y: number };
	loop: boolean;
	timeline: Timeline;
	/** Shortest time between two plays. The flash check repeats the effect at it. */
	cooldownTicks: number;
	/** Ticks per exported frame. Default 2 (30 fps). */
	frameTicks?: number;
	/** Named ramps, `#rrggbb`, dark to bright. */
	ramps: Record<string, readonly string[]>;
	/** Other colours that suit the effect: name, then the ramps it replaces. */
	looks?: Record<string, Record<string, readonly string[]>>;
	params?: Record<string, number>;
	create: (ctx: EffectContext) => EffectSim;
}

/** Check a module's fields and return it. Throws with every problem. */
export function defineEffect(module: EffectModule): EffectModule {
	const errors = validateTimeline(module.timeline);
	const { w, h } = module.size;
	if (!(Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0)) errors.push('size must be whole and above 0');
	if (module.origin.x < 0 || module.origin.x > w || module.origin.y < 0 || module.origin.y > h) {
		errors.push('origin is outside the canvas');
	}
	if (!(module.cooldownTicks > 0)) errors.push('cooldownTicks must be above 0');
	for (const [name, ramp] of Object.entries(module.ramps)) {
		if (ramp.length === 0) errors.push(`ramp '${name}' is empty`);
		for (const c of ramp) hex(c);
	}
	for (const [look, ramps] of Object.entries(module.looks ?? {})) {
		for (const [name, ramp] of Object.entries(ramps)) {
			if (!(name in module.ramps)) errors.push(`look '${look}' names no ramp '${name}'`);
			for (const c of ramp) hex(c);
		}
	}
	if (errors.length > 0) throw new Error(`${module.name}: ${errors.join('; ')}`);
	return module;
}

export interface EffectOptions {
	seed?: number;
	/** Face west. */
	flip?: boolean;
	/** Radians, clockwise on screen, 0 east. */
	angle?: number;
	/** Ramps to use instead of the module's, any length. */
	ramps?: Record<string, readonly string[]>;
	params?: Record<string, number>;
	dither?: boolean;
	reduceFlashes?: boolean;
	/** Extra empty pixels on every side of the canvas. */
	pad?: number;
}

export interface Effect {
	readonly module: EffectModule;
	/** The contact point in the frame (the module's origin plus `pad`). */
	readonly origin: { x: number; y: number };
	/** Seconds simulated, a whole number of steps. */
	readonly age: number;
	/** True when a one-shot is over. It then renders empty. */
	readonly done: boolean;
	/** Move on by a host frame of `dt` seconds, whatever the frame rate. */
	advance: (dt: number) => void;
	/** Jump to an age in seconds, forward or back. */
	seek: (seconds: number) => void;
	/** Jump to an age in ticks: `now - startTick`. */
	seekTicks: (ticks: number) => void;
	/** The picture now. The same object is reused; copy it to keep it. */
	render: () => Frame;
	/** Like `render()`, but draws a finished effect's state too (for checks). */
	renderRaw: () => Frame;
}

export function createEffect(module: EffectModule, options: EffectOptions = {}): Effect {
	const { seed = 1, pad = 0, reduceFlashes = false } = options;
	const ramps = new Map<string, Ramp>();
	for (const name of Object.keys(options.ramps ?? {})) {
		if (!(name in module.ramps)) throw new Error(`${module.name}: no ramp '${name}'`);
	}
	for (const [name, standard] of Object.entries(module.ramps)) {
		const chosen = options.ramps?.[name] ?? standard;
		ramps.set(name, fit(chosen.map(hex) as Color[], standard.length));
	}
	for (const name of Object.keys(options.params ?? {})) {
		if (!(name in (module.params ?? {}))) throw new Error(`${module.name}: no param '${name}'`);
	}
	const context: EffectContext = {
		seed,
		params: { ...module.params, ...options.params },
		reduceFlashes,
		ramp: (name) => {
			const found = ramps.get(name);
			if (!found) throw new Error(`${module.name}: no ramp '${name}'`);
			return found;
		},
		stream: (name) => new Rng(streamSeed(seed, name)),
	};

	const frame = createFrame(module.size.w + pad * 2, module.size.h + pad * 2);
	const origin = { x: module.origin.x + pad, y: module.origin.y + pad };
	const painter = new Painter(frame, {
		...origin,
		flip: options.flip,
		angle: options.angle,
		dither: options.dither,
		glow: reduceFlashes ? 0.35 : 1,
	});
	const end = module.timeline.durationTicks * STEPS_PER_TICK;

	let sim = module.create(context);
	if (module.loop && sim.step) throw new Error(`${module.name}: a loop must draw from t alone, without step()`);
	let steps = 0;
	/** Host time in seconds; `steps` follows it. */
	let time = 0;
	let drawn = '';

	const stepTo = (target: number) => {
		const goal = module.loop ? target : Math.min(target, end);
		if (goal < steps) {
			sim = module.create(context);
			steps = 0;
		}
		if (!sim.step) steps = goal;
		while (steps < goal) {
			steps += 1;
			sim.step?.(STEP, steps * STEP);
		}
	};

	const done = () => !module.loop && steps >= end;
	const paint = (raw: boolean): Frame => {
		const key = `${steps}:${raw}`;
		if (key === drawn) return frame;
		drawn = key;
		frame.color.fill(0);
		frame.emission.fill(0);
		if (raw || !done()) sim.draw(painter, (module.loop ? steps % end : steps) * STEP);
		return frame;
	};
	const seek = (seconds: number) => {
		time = Math.max(0, seconds);
		stepTo(stepsAt(time));
	};

	return {
		module,
		origin,
		get age() {
			return steps * STEP;
		},
		get done() {
			return done();
		},
		advance: (dt) => seek(time + Math.max(0, dt)),
		seek,
		seekTicks: (ticks) => seek(ticks / TICK_HZ),
		render: () => paint(false),
		renderRaw: () => paint(true),
	};
}
