import { describe, expect, test } from 'bun:test';
import type { Raster } from '../../skills/game-sprites/scripts/image';
import { lockPalette, mergePalette, snapPicture } from '../../skills/game-sprites/scripts/pixelgrid';
import { blank, blob, coin, gradient, hdShapes, hero, onKey, painted, rect, rng, upscale } from './make-sprites';

/** The part of a sprite that is drawn. */
const trim = (r: Raster) => {
	let [x0, y0, x1, y1] = [r.width, r.height, 0, 0];
	for (let p = 0; p < r.width * r.height; p++) {
		if (!r.data[p * 4 + 3]) continue;
		const x = p % r.width;
		const y = (p - x) / r.width;
		[x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x + 1), Math.max(y1, y + 1)];
	}
	const out = blank(x1 - x0, y1 - y0);
	for (let y = 0; y < out.height; y++)
		r.data.copy(out.data, y * out.width * 4, ((y0 + y) * r.width + x0) * 4, ((y0 + y) * r.width + x1) * 4);
	return out;
};

/** Share of cells that are not the truth's, colour tolerance 32 per channel. */
const wrong = (got: Raster, sprite: Raster) => {
	const want = trim(sprite);
	expect([got.width, got.height]).toEqual([want.width, want.height]);
	let bad = 0;
	for (let p = 0; p < want.width * want.height; p++) {
		const a = want.data[p * 4 + 3]!;
		const b = got.data[p * 4 + 3]!;
		if (a > 0 !== b > 0 || (a > 0 && [0, 1, 2].some((c) => Math.abs(want.data[p * 4 + c]! - got.data[p * 4 + c]!) > 32))) bad++;
	}
	return bad / (want.width * want.height);
};

describe('snapPicture', () => {
	// The original reads an exact 12x upscale 3x too large.
	test.each([3, 4, 10, 12, 16])('reads an exact %ix upscale without a wrong cell', (scale) => {
		for (const sprite of [hero(), coin()]) expect(wrong(snapPicture(upscale(onKey(sprite), { scale })), sprite)).toBe(0);
	});

	test.each([
		['uneven, blurred cells', { scale: 11.4, blur: 0.8, noise: 4, wobble: 1.2 }],
		['small cells with noise', { scale: 5.6, blur: 0.6, noise: 4 }],
		['heavy noise', { scale: 6, blur: 1, noise: 10 }],
	])('recovers %s', (_, damage) => {
		for (const sprite of [hero({ swing: 1, stride: 2 }), blob()]) {
			expect(wrong(snapPicture(upscale(onKey(sprite), damage)), sprite)).toBeLessThan(0.01);
		}
	});

	test('with real alpha, the noise under alpha 0 never empties a cell', () => {
		const grey = [138, 139, 135] as const;
		const sprite = hero();
		// A grey blade, the same grey as the noise around the figure.
		rect(sprite, 21, 6, 2, 10, [...grey]);
		const scale = 8;
		const random = rng(9);
		const image = blank(sprite.width * scale + 40, sprite.height * scale + 40);
		for (let y = 0; y < image.height; y++) {
			for (let x = 0; x < image.width; x++) {
				const o = (y * image.width + x) * 4;
				const sx = Math.floor((x - 20) / scale);
				const sy = Math.floor((y - 20) / scale);
				const s = (sy * sprite.width + sx) * 4;
				if (sx >= 0 && sy >= 0 && sx < sprite.width && sy < sprite.height && sprite.data[s + 3]) {
					sprite.data.copy(image.data, o, s, s + 4);
				} else {
					const n = Math.round((random() - 0.5) * 12);
					image.data.set([grey[0] + n, grey[1] + n, grey[2] + n, random() < 0.002 ? 8 : 0], o);
				}
			}
		}
		const out = snapPicture(image);
		expect(wrong(out, sprite)).toBe(0);
	});

	test.each([
		['a gradient', gradient()],
		['painted noise', painted()],
		['painted noise, fine', painted(320, 2, 2)],
		['an HD drawing', hdShapes()],
	])('refuses %s', (_, image) => {
		expect(() => snapPicture(image)).toThrow('not pixel art');
	});

	test('a half-transparent outline keeps its own colour, not one mixed with the ground', () => {
		const sprite = hero();
		const scale = 8;
		const at = (x: number, y: number) => (x < 0 || y < 0 || x >= sprite.width || y >= sprite.height ? 0 : sprite.data[(y * sprite.width + x) * 4 + 3]!);
		const image = blank(sprite.width * scale + 40, sprite.height * scale + 40);
		for (let y = 0; y < sprite.height * scale; y++) {
			for (let x = 0; x < sprite.width * scale; x++) {
				const [sx, sy] = [Math.floor(x / scale), Math.floor(y / scale)];
				if (!at(sx, sy)) continue;
				const outline = !at(sx - 1, sy) || !at(sx + 1, sy) || !at(sx, sy - 1) || !at(sx, sy + 1);
				const s = (sy * sprite.width + sx) * 4;
				image.data.set([...sprite.data.subarray(s, s + 3), outline ? 160 : 255], ((y + 20) * image.width + x + 20) * 4);
			}
		}
		expect(wrong(snapPicture(image), sprite)).toBe(0);
	});

	test('refuses a dark ground', () => {
		expect(() => snapPicture(upscale(onKey(hero(), [20, 20, 50]), { scale: 8 }))).toThrow('dark or unsaturated');
	});

	test('gate: false returns the result with its numbers', () => {
		expect(snapPicture(gradient(), { gate: false }).check.gain).toBeLessThan(1.65);
	});
});

describe('palette', () => {
	test('shading steps merge before two materials of the same lightness do', () => {
		const shades = (base: [number, number, number]) =>
			[-12, -8, -4, 0, 4, 8, 12].map((d) => base.map((c) => c + d) as [number, number, number]);
		const { palette } = mergePalette([...shades([86, 66, 36]), ...shades([98, 54, 40])], 2);
		const [a, b] = palette as [[number, number, number], [number, number, number]];
		expect(Math.abs(a[0] - a[1] - (b[0] - b[1]))).toBeGreaterThan(15);
	});

	test('lockPalette keeps a colour that noise would flip, and follows a real change', () => {
		const palette: Array<[number, number, number]> = [
			[100, 100, 100],
			[120, 120, 120],
		];
		const pixel = (v: number): Raster => ({ data: Buffer.from([v, v, v, 255]), width: 1, height: 1 });
		const out = lockPalette([pixel(108), pixel(110), pixel(108), pixel(110), pixel(122)], palette, { loop: false });
		expect(out.map((f) => f.data[0])).toEqual([100, 100, 100, 100, 120]);
		// On its own, 111 is nearer to 120.
		expect(lockPalette([pixel(110)], palette)[0]!.data[0]).toBe(120);
	});
});
