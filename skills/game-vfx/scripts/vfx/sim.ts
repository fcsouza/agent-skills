/**
 * The simulation clock and particles.
 *
 * Contract: an effect's state changes only in steps of exactly `STEP` seconds
 * (1/120 s, two per frame-contract tick). Never pass `dt / n`. The state after N
 * steps depends on N and the seed only, so 30, 60 and 144 Hz hosts and a seek
 * all see the same pictures.
 *
 * Units: art pixels, seconds, pixels per second. y points down. Rates are per
 * second.
 *
 * Ported from pixelfx src/core/sim.js, src/core/particles.js and src/core/math.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

import { Rng, hash } from './rng';

export const TICK_HZ = 60;
export const STEPS_PER_TICK = 2;
/** Seconds of one tick. */
export const TICK = 1 / TICK_HZ;
export const STEP = 1 / (TICK_HZ * STEPS_PER_TICK);

/** Whole steps done after `seconds`. */
export const stepsAt = (seconds: number): number => Math.max(0, Math.floor(seconds / STEP + 1e-6));

export const TAU = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1): number => (x < a ? a : x > b ? b : x);
/** Progress 0..1 of `t` through [t0, t1]. */
export const seg = (t: number, t0: number, t1: number): number => clamp((t - t0) / (t1 - t0));
export const smooth = (t: number): number => t * t * (3 - 2 * t);
export const outCubic = (t: number): number => 1 - (1 - t) ** 3;
export const outExpo = (t: number): number => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));
export const inQuad = (t: number): number => t * t;

export interface Particle {
	x: number;
	y: number;
	vx: number;
	vy: number;
	/** Seconds lived. Negative while waiting to be born. */
	age: number;
	life: number;
	size: number;
	/** A fixed number in [0, 1) for per-particle variation in draw code. */
	seed: number;
	rest: boolean;
}

export interface Forces {
	/** px/s², positive is down. */
	gravity?: number;
	/** Fraction of speed lost per second (exponential). */
	drag?: number;
	/** y of the floor. */
	floor?: number;
	/** Speed kept on a bounce, 0..1. */
	bounce?: number;
}

/** A list of particles owned by one emitter. */
export class Particles {
	readonly list: Particle[] = [];
	private carry = 0;

	constructor(readonly rng: Rng) {}

	add(p: Partial<Particle> & { x: number; y: number; life: number }): Particle {
		const made: Particle = { vx: 0, vy: 0, age: 0, size: 1, rest: false, seed: this.rng.next(), ...p };
		this.list.push(made);
		return made;
	}

	/** How many to add in this step for a rate per second. */
	due(perSecond: number, dt: number = STEP): number {
		this.carry += perSecond * dt;
		const n = Math.floor(this.carry + 1e-9);
		this.carry -= n;
		return n;
	}

	update(dt: number, forces: Forces = {}): void {
		const { gravity = 0, drag = 0, floor, bounce = 0.3 } = forces;
		const keep = Math.exp(-drag * dt);
		let live = 0;
		for (const p of this.list) {
			p.age += dt;
			if (p.age >= p.life) continue;
			this.list[live++] = p;
			if (p.age < 0 || p.rest) continue;
			p.vx *= keep;
			p.vy = p.vy * keep + gravity * dt;
			p.x += p.vx * dt;
			p.y += p.vy * dt;
			if (floor !== undefined && p.y > floor && p.vy > 0) {
				p.y = floor;
				if (p.vy * bounce < 25) {
					p.rest = true;
					p.vx = 0;
					p.vy = 0;
				} else {
					p.vy *= -bounce;
					p.vx *= 0.6;
				}
			}
		}
		this.list.length = live;
	}

	/** Born and alive. */
	*alive(): Generator<Particle> {
		for (const p of this.list) if (p.age >= 0) yield p;
	}
}

/**
 * Particles that repeat every `period` seconds, for loops with no seam: a
 * closed-form function of `t`, so it needs no state. Particle `i` is born at its
 * own phase and lives `life` seconds. `rng` starts the same in every cycle.
 */
export function cycle(
	t: number,
	period: number,
	count: number,
	seed: number,
	life: number,
	fn: (age: number, rng: Rng, index: number) => void,
): void {
	for (let i = 0; i < count; i++) {
		const born = (hash(seed, i, 911) / 4294967296) * period;
		for (let age = (((t - born) % period) + period) % period; age < life; age += period) {
			fn(age, new Rng(hash(seed, i)), i);
		}
	}
}
