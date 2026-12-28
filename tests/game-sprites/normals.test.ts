import { describe, expect, test } from 'bun:test';
import type { Raster } from '../../skills/game-sprites/scripts/image';
import { defaultRoundness, litPreview, normalMap } from '../../skills/game-sprites/scripts/normals';

// A plain disc: the truth is a dome that leans outward on every side.
const size = 64;
const disc: Raster = { data: Buffer.alloc(size * size * 4), width: size, height: size };
for (let y = 0; y < size; y++) {
	for (let x = 0; x < size; x++) {
		if (Math.hypot(x - 31.5, y - 31.5) <= 28) disc.data.set([128, 128, 128, 255], (y * size + x) * 4);
	}
}
const pixel = (map: Raster, x: number, y: number) => [...map.data.subarray((y * size + x) * 4, (y * size + x) * 4 + 3)];

describe('normal map', () => {
	const map = normalMap(disc, { roundness: 16, detail: 0 });

	test('leans outward: x right, y up, z out', () => {
		const [left] = pixel(map, 7, 32);
		const [right] = pixel(map, 56, 32);
		const top = pixel(map, 32, 7)[1];
		const bottom = pixel(map, 32, 56)[1];
		expect(left).toBeLessThan(100);
		expect(right).toBeGreaterThan(155);
		expect(top).toBeGreaterThan(155);
		expect(bottom).toBeLessThan(100);
		expect(pixel(map, 32, 32)).toEqual([128, 128, 255]);
	});

	test('empty pixels are flat', () => {
		expect(pixel(map, 0, 0)).toEqual([128, 128, 255]);
	});

	test('flipY turns green over and strength 0 is flat', () => {
		expect(pixel(normalMap(disc, { roundness: 16, detail: 0, flipY: true }), 32, 7)[1]).toBeLessThan(100);
		expect(pixel(normalMap(disc, { strength: 0 }), 7, 32)).toEqual([128, 128, 255]);
	});

	test('light from the left brightens the left side in the preview', () => {
		const lit = litPreview(disc, map);
		const zoom = lit.height / size;
		const value = (panel: number, x: number) => lit.data[(32 * zoom * lit.width + panel * size * zoom + x * zoom) * 4] ?? 0;
		expect(value(0, 10)).toBeGreaterThan(value(0, 53));
		expect(value(1, 53)).toBeGreaterThan(value(1, 10));
	});

	test('the default roundness follows the drawn area, and an empty sprite is refused', () => {
		expect(defaultRoundness(disc)).toBe(14);
		expect(() => normalMap({ data: Buffer.alloc(64), width: 4, height: 4 })).toThrow(/empty/);
	});
});
