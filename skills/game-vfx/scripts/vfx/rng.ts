/**
 * Seeded randomness. Every number an effect uses comes from here, so the same
 * seed gives the same pictures on every machine.
 *
 * Contract: one `Rng` per emitter, made with `streamSeed(seed, name)`. Dropping
 * or changing one emitter does not move the others. Draw code must not take
 * numbers from a stream (it runs a different number of times at each frame
 * rate): use `hash()` or `noise2()` there.
 *
 * Ported from pixelfx src/core/math.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

const mix = (state: number, n: number): number => {
	let h = Math.imul(state ^ (n | 0), 0x85ebca6b);
	h ^= h >>> 13;
	h = Math.imul(h, 0xc2b2ae35);
	return h ^ (h >>> 16);
};

/**
 * 32-bit hash of one to five integers, 0 to 2^32 - 1. Shaders call it for every
 * pixel, so it takes named arguments and builds no array.
 */
export function hash(a: number, b?: number, c?: number, d?: number, e?: number): number {
	let h = mix(0x9e3779b9, a);
	if (b !== undefined) h = mix(h, b);
	if (c !== undefined) h = mix(h, c);
	if (d !== undefined) h = mix(h, d);
	if (e !== undefined) h = mix(h, e);
	return h >>> 0;
}

/** `hash()` as a number in [0, 1). */
export const hash01 = (a: number, b?: number, c?: number, d?: number, e?: number): number => hash(a, b, c, d, e) / 4294967296;

/** The seed of the stream called `name` under an effect's seed. */
export function streamSeed(seed: number, name: string): number {
	let h = 0x811c9dc5;
	for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193);
	return hash(seed, h);
}

/** Mulberry32. */
export class Rng {
	private state: number;

	constructor(seed: number) {
		this.state = seed >>> 0;
	}

	/** In [0, 1). */
	next(): number {
		this.state = (this.state + 0x6d2b79f5) >>> 0;
		let t = this.state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	}

	range(min: number, max: number): number {
		return min + this.next() * (max - min);
	}

	/** Whole number, both ends included. */
	int(min: number, max: number): number {
		return Math.floor(this.range(min, max + 1));
	}

	pick<T>(list: readonly T[]): T {
		const item = list[Math.floor(this.next() * list.length)];
		if (item === undefined) throw new Error('pick() from an empty list');
		return item;
	}

	chance(p: number): boolean {
		return this.next() < p;
	}

	sign(): 1 | -1 {
		return this.next() < 0.5 ? -1 : 1;
	}
}

/** Smooth value noise in [0, 1), one feature per unit. */
export function noise2(x: number, y: number, seed = 0): number {
	const ix = Math.floor(x);
	const iy = Math.floor(y);
	const fx = x - ix;
	const fy = y - iy;
	const u = fx * fx * (3 - 2 * fx);
	const v = fy * fy * (3 - 2 * fy);
	const a = hash01(ix, iy, seed);
	const b = hash01(ix + 1, iy, seed);
	const c = hash01(ix, iy + 1, seed);
	const d = hash01(ix + 1, iy + 1, seed);
	return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
