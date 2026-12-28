/**
 * Seeded random numbers for effects. The server sends one seed per event; each
 * visual layer takes its own stream from it, so a quality tier that drops one
 * layer does not move the others. Use this for looks only: gameplay rolls stay
 * on the server.
 *
 * Contract: same seed and layer, same numbers, in every JavaScript engine.
 * The generator is mulberry32; the hash is FNV-1a with a final mix.
 */

/** A 32-bit unsigned seed from any mix of numbers and text. */
export function hashSeed(...parts: Array<number | string>): number {
	let h = 0x811c9dc5;
	for (const part of parts) {
		const text = `${part}\u001f`;
		for (let i = 0; i < text.length; i++) {
			h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
		}
	}
	h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
	h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
	return (h ^ (h >>> 16)) >>> 0;
}

/**
 * The seed of an effect that a client may predict. Server and client compute it
 * from the same three values, so adopting the server's event changes nothing on
 * screen. `sequence` is the number on the `action` message.
 */
export const effectSeed = (sourceId: string, sequence: number, kind: string): number =>
	hashSeed(sourceId, sequence, kind);

export interface Rng {
	/** 0 up to, not including, 1. */
	next(): number;
	/** `min` up to `max`. */
	range(min: number, max: number): number;
	/** A whole number, 0 up to, not including, `count`. */
	below(count: number): number;
}

/** One independent stream per `(seed, layer)`. */
export function rngStream(seed: number, layer: string | number = 0): Rng {
	let state = hashSeed(seed >>> 0, layer);
	const next = () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	return {
		next,
		range: (min, max) => min + (max - min) * next(),
		below: (count) => Math.floor(next() * count),
	};
}
