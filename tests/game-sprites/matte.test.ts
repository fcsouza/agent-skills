import { describe, expect, test } from 'bun:test';
import type { Raster } from '../../skills/game-sprites/scripts/image';
import { softMatte } from '../../skills/game-sprites/scripts/matte';
import { blank, type Colour, rect, rng } from './make-sprites';

const MAGENTA: Colour = [255, 0, 255];

/** A disc with a true antialiased alpha, flattened on `key`. */
const disc = (colour: Colour, key: Colour = MAGENTA, size = 64) => {
	const image = blank(size, size);
	const truth = new Float32Array(size * size);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const a = Math.min(1, Math.max(0, size * 0.35 - Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) + 0.5));
			truth[y * size + x] = a;
			image.data.set([...colour.map((c, i) => Math.round(c * a + key[i]! * (1 - a))), 255], (y * size + x) * 4);
		}
	}
	return { image, truth };
};

const alphaAt = (r: Raster, x: number, y: number) => r.data[(y * r.width + x) * 4 + 3]!;

describe('softMatte', () => {
	for (const [name, colour, key] of [
		['blue on magenta', [40, 110, 170], MAGENTA],
		['brown on green', [140, 60, 40], [0, 255, 0]],
		['purple stays on magenta', [140, 60, 170], MAGENTA],
		['pink stays on magenta', [230, 80, 200], MAGENTA],
	] as Array<[string, Colour, Colour]>) {
		test(`${name}: alpha and colour match the truth`, () => {
			const { image, truth } = disc(colour, key);
			const out = softMatte(image);
			let error = 0;
			for (let p = 0; p < truth.length; p++) error += Math.abs(out.data[p * 4 + 3]! - truth[p]! * 255);
			expect(error / truth.length).toBeLessThan(1.5);
			const centre = (32 * 64 + 32) * 4;
			expect([...out.data.subarray(centre, centre + 4)]).toEqual([...colour, 255]);
		});
	}

	test('measures a key that drifted from the colour asked for', () => {
		const { image } = disc([40, 110, 170], [235, 21, 175]);
		expect(softMatte(image, { key: '#ff00ff' }).key).toEqual([235, 21, 175]);
	});

	test('removes a small enclosed pocket of compressed, drifted key', () => {
		const random = rng(5);
		const image = blank(80, 80);
		rect(image, 0, 0, 80, 80, MAGENTA);
		rect(image, 20, 20, 40, 40, [26, 20, 32]);
		rect(image, 23, 23, 34, 34, [58, 110, 110]);
		rect(image, 34, 34, 12, 12, [26, 20, 32]);
		// Too far from the key for the ordinary background test.
		rect(image, 36, 36, 8, 8, [182, 24, 168]);
		rect(image, 50, 50, 2, 2, [190, 20, 175]);
		for (let i = 0; i < image.data.length; i++) {
			if (i % 4 !== 3) image.data[i] = Math.min(255, Math.max(0, image.data[i]! + Math.round((random() - 0.5) * 16)));
		}
		const out = softMatte(image);
		for (let y = 37; y < 43; y++) for (let x = 37; x < 43; x++) expect(alphaAt(out, x, y)).toBe(0);
		expect(alphaAt(out, 50, 50)).toBeLessThan(128);
		for (const [x, y] of [
			[30, 30],
			[28, 40],
			[45, 30],
		] as const) {
			expect([x, y, alphaAt(out, x, y)]).toEqual([x, y, 255]);
		}
		// The rim of the pocket is despilled: no magenta left.
		for (let p = 0; p < 80 * 80; p++) {
			if (out.data[p * 4 + 3]! < 128) continue;
			expect(Math.min(out.data[p * 4]!, out.data[p * 4 + 2]!) - out.data[p * 4 + 1]!).toBeLessThan(60);
		}
	});

	test('key spread past the soft edge is cleaned, and a thin pink ribbon keeps its colour', () => {
		const pinkness = (r: Raster, x: number, y: number) => {
			const o = (y * r.width + x) * 4;
			return Math.min(r.data[o]!, r.data[o + 2]!) - r.data[o + 1]!;
		};
		const image = blank(100, 100);
		rect(image, 0, 0, 100, 100, MAGENTA);
		rect(image, 20, 20, 40, 60, [90, 62, 40]);
		// Video compression tints the first pixels inside the outline.
		for (const depth of [3, 4, 5]) rect(image, 20 + depth, 30, 1, 40, [130 - depth * 4, 58, 92 - depth * 4]);
		rect(image, 70, 20, 14, 60, [230, 80, 200]);
		const out = softMatte(image);
		for (const x of [23, 24, 25]) expect(pinkness(out, x, 50)).toBeLessThan(12);
		for (const x of [74, 77, 80]) expect(pinkness(out, x, 50)).toBeGreaterThan(100);
	});

	test('purple trim on the rim of a body keeps its colour past the soft edge', () => {
		const image = blank(100, 100);
		rect(image, 0, 0, 100, 100, MAGENTA);
		rect(image, 20, 20, 40, 60, [90, 62, 40]);
		rect(image, 53, 30, 7, 40, [190, 70, 170]);
		const out = softMatte(image);
		for (const x of [53, 54, 55]) expect([...out.data.subarray((50 * 100 + x) * 4, (50 * 100 + x) * 4 + 3)]).toEqual([190, 70, 170]);
	});

	test('a large pink part around a hole stays', () => {
		const image = blank(100, 100);
		rect(image, 0, 0, 100, 100, MAGENTA);
		rect(image, 20, 20, 60, 60, [230, 80, 200]);
		rect(image, 45, 45, 10, 10, MAGENTA);
		const out = softMatte(image);
		expect(alphaAt(out, 50, 50)).toBe(0);
		for (const x of [30, 40, 60, 70]) expect([x, alphaAt(out, x, 50)]).toEqual([x, 255]);
	});

	test.each([
		['dark', [20, 20, 60]],
		['white', [250, 250, 250]],
		['grey', [128, 128, 128]],
	] as Array<[string, Colour]>)('refuses a %s key', (_, key) => {
		expect(() => softMatte(disc([200, 60, 40], key).image)).toThrow('dark or unsaturated');
	});

	test('refuses a border that is not flat', () => {
		const image = blank(64, 64);
		for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) image.data.set([x * 4, 0, 255 - x * 2, 255], (y * 64 + x) * 4);
		expect(() => softMatte(image)).toThrow('not one flat colour');
	});

	test('refuses a picture that is already transparent', () => {
		expect(() => softMatte(blank(32, 32))).toThrow('already transparent');
	});
});
