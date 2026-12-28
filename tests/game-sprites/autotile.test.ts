import { describe, expect, test } from 'bun:test';
import {
	atlas,
	buildTiles,
	DEFAULT_STYLE,
	describe as describeSet,
	maskAt,
	type Options,
	prove,
	resample,
	tileIndex,
	wrapSeam,
} from '../../skills/game-sprites/scripts/autotile';
import type { Raster } from '../../skills/game-sprites/scripts/image';

const picture = (size: number, colour: (x: number, y: number) => [number, number, number]): Raster => {
	const data = Buffer.alloc(size * size * 4);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) data.set([...colour(x, y), 255], (y * size + x) * 4);
	}
	return { data, width: size, height: size };
};
// Waves with whole cycles across the picture, so it tiles by construction.
const wave = (size: number, base: number) =>
	picture(size, (x, y) => {
		const v = Math.round(30 * Math.sin((2 * Math.PI * 3 * x) / size) + 25 * Math.cos((2 * Math.PI * (2 * y + x)) / size));
		return [base + v, 120 + v, 80];
	});
const lower = wave(64, 90);
const upper = wave(64, 160);
const options: Options = { tile: 32, seed: 3, variants: 3, style: DEFAULT_STYLE };
const set = buildTiles(lower, upper, options);
const tile = (mask: number, variant = 0) => set.tiles[tileIndex(mask, variant)] as Raster;

describe('wrap seam', () => {
	test('accepts a picture that tiles', () => {
		expect(wrapSeam(lower).ok).toBe(true);
	});

	test('refuses one that does not, and says which edges', () => {
		const ramp = picture(64, (x) => [x * 4, 100, 100]);
		expect(wrapSeam(ramp).x.ok).toBe(false);
		expect(wrapSeam(ramp).y.ok).toBe(true);
		expect(() => buildTiles(ramp, upper, options)).toThrow(/lower: does not tile: the left and right/);
	});

	test('a downscale by area keeps the picture tiling', () => {
		expect(wrapSeam(resample(lower, 24)).ok).toBe(true);
	});
});

describe('tiles', () => {
	test('a map of tiles equals one global render, and the control does not', () => {
		const good = prove(set, lower, upper, 8, 6, 3);
		expect(good.pixels).toBe(8 * 6 * 32 * 32);
		expect(good.wrong).toBe(0);
		const broken = buildTiles(lower, upper, { ...options, detune: true });
		expect(prove(broken, lower, upper, 8, 6, 3).wrong).toBeGreaterThan(0);
	});

	test('a soft, wide edge is seamless too', () => {
		const style = { ...DEFAULT_STYLE, soft: 6, warp: 0.1, waves: 3 };
		const soft = buildTiles(lower, upper, { ...options, style });
		expect(prove(soft, lower, upper, 6, 5, 9).wrong).toBe(0);
	});

	test('variants change the inside and leave the border alone', () => {
		let changed = 0;
		for (let mask = 0; mask < 16; mask++) {
			for (let variant = 1; variant < 3; variant++) {
				const base = tile(mask).data;
				const other = tile(mask, variant).data;
				for (let y = 0; y < 32; y++) {
					for (let x = 0; x < 32; x++) {
						const p = (y * 32 + x) * 4;
						if (base.readUInt32LE(p) === other.readUInt32LE(p)) continue;
						changed++;
						expect(Math.min(x, y, 31 - x, 31 - y)).toBeGreaterThanOrEqual(3);
					}
				}
			}
		}
		expect(changed).toBeGreaterThan(0);
	});

	test('mask 0 is the lower material and mask 15 the upper', () => {
		expect(tile(0).data.equals(resample(lower, 32).data)).toBe(true);
		expect(tile(15).data.equals(resample(upper, 32).data)).toBe(true);
	});

	test('refuses a style too wide for the tile', () => {
		const style = { ...DEFAULT_STYLE, shadow: { width: 12, shade: 0.3 } };
		expect(() => buildTiles(lower, upper, { ...options, tile: 16, style })).toThrow(/cannot fit a 16px tile/);
	});

	test('maskAt reads the four corners and repeats the border', () => {
		const grid = [
			[0, 1],
			[0, 0],
		];
		expect(maskAt(grid, 0, 0)).toBe(2);
		expect(maskAt(grid, 1, 0)).toBe(1 + 2);
	});
});

describe('export', () => {
	test('the atlas repeats each edge into the padding', () => {
		const sheet = atlas(set, 2);
		expect([sheet.width, sheet.height]).toEqual([4 * 36, 12 * 36]);
		const at = (x: number, y: number) => sheet.data.readUInt32LE((y * sheet.width + x) * 4);
		expect(at(36, 0)).toBe(at(38, 2));
		expect(at(36 + 35, 20)).toBe(at(36 + 33, 20));
		expect(at(38, 2)).toBe(tile(1).data.readUInt32LE(0));
	});

	test('the Tiled wang ids name the corners, clockwise from the top', () => {
		const { tsj, json } = describeSet(set, 2, 'ground', 'atlas.png');
		expect([tsj.margin, tsj.spacing, tsj.tilecount]).toEqual([2, 4, 48]);
		// Mask 1 is the top left corner, the eighth entry.
		expect(tsj.wangsets[0]?.wangtiles[1]?.wangid).toEqual([0, 1, 0, 1, 0, 1, 0, 2]);
		expect(tsj.wangsets[0]?.wangtiles[2]?.wangid).toEqual([0, 2, 0, 1, 0, 1, 0, 1]);
		expect(json.tiles[17]).toEqual({ id: 17, mask: 1, variant: 1, x: 38, y: 146 });
	});
});
