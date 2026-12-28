/**
 * Camera feel as pure functions: trauma shake, frame-rate independent damping,
 * look-ahead and a camera window.
 *
 * Contract:
 * - Presentation only. Never write these results into game state, and never
 *   let shake move the aim or the hit test.
 * - No clock and no `Math.random`: pass `time` and `dt` in seconds.
 * - `motionScale` is the player's shake slider, 0 to 1. Set it to 0 by default
 *   when the system asks for reduced motion.
 *
 * Trauma model: Squirrel Eiserloh, GDC 2016. Numbers in the examples are
 * starting values to tune by playtest.
 */

export interface Vec2 {
	x: number;
	y: number;
}

export interface ShakeConfig {
	/** Largest offset, in the renderer's units. */
	maxOffset: number;
	/** Largest roll, in radians. */
	maxRoll: number;
	/** Noise samples per second. */
	frequency: number;
	/** 2 or 3: shake = trauma ** exponent. */
	exponent: number;
}

export interface Shake extends Vec2 {
	roll: number;
}

export function addTrauma(trauma: number, amount: number): number {
	const next = trauma + amount;
	return Number.isFinite(next) ? Math.max(0, Math.min(1, next)) : trauma;
}

/** Trauma falls in a straight line. */
export function decayTrauma(trauma: number, perSecond: number, dt: number): number {
	return Math.max(0, trauma - perSecond * dt);
}

function hash(seed: number, i: number): number {
	let h = Math.imul(seed ^ Math.imul(i, 0x27d4eb2d), 0x85ebca6b);
	h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
	return ((h ^ (h >>> 16)) >>> 0) / 0x7fffffff - 1;
}

/** Smooth 1D value noise in [-1, 1]. Same seed and time give the same value. */
export function smoothNoise(seed: number, t: number): number {
	const i = Math.floor(t);
	const f = t - i;
	const u = f * f * (3 - 2 * f);
	return hash(seed, i) * (1 - u) + hash(seed, i + 1) * u;
}

export function shakeOffset(
	trauma: number,
	time: number,
	config: ShakeConfig,
	motionScale = 1,
	seed = 1,
): Shake {
	const amount = trauma ** config.exponent * Math.max(0, Math.min(1, motionScale));
	const t = time * config.frequency;
	return {
		x: config.maxOffset * amount * smoothNoise(seed, t),
		y: config.maxOffset * amount * smoothNoise(seed + 1, t),
		roll: config.maxRoll * amount * smoothNoise(seed + 2, t),
	};
}

/**
 * Exponential smoothing that gives the same result at any frame rate.
 * `halfLife` is the time, in seconds, to close half of the gap.
 */
export function damp(current: number, target: number, halfLife: number, dt: number): number {
	if (halfLife <= 0) return target;
	return target + (current - target) * 2 ** (-dt / halfLife);
}

/**
 * Point ahead of the target in the direction of travel, capped at `maxDistance`.
 * Damp the camera towards it so a turn does not snap the view.
 */
export function lookAhead(target: Vec2, velocity: Vec2, seconds: number, maxDistance: number): Vec2 {
	const x = velocity.x * seconds;
	const y = velocity.y * seconds;
	const length = Math.hypot(x, y);
	const k = length > maxDistance ? maxDistance / length : 1;
	return { x: target.x + x * k, y: target.y + y * k };
}

/**
 * Camera window on one axis: the camera stays still while the target is within
 * `halfSize` of it, then moves just enough to keep the target on the edge.
 */
export function cameraWindow(camera: number, target: number, halfSize: number): number {
	if (target > camera + halfSize) return target - halfSize;
	if (target < camera - halfSize) return target + halfSize;
	return camera;
}
