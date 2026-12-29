import { describe, expect, test } from 'bun:test';
import { FAR, footAt, NEAR, onePose, poseGuide } from '../../skills/game-sprites/scripts/poseguide';

const cell = 240;
const measures = { head: 40, body: 50, legs: 70, width: 40, stride: 40, cell };
const guide = poseGuide(measures);

/** Columns and lowest row a grey takes in one cell, below the body. */
function spread(frame: number, grey: number) {
	const x0 = (frame % 4) * cell;
	const y0 = Math.floor(frame / 4) * cell;
	let [sum, count, bottom] = [0, 0, 0];
	for (let y = Math.floor(cell * 0.75); y < cell; y++) {
		for (let x = 0; x < cell; x++) {
			if (guide.data[((y0 + y) * guide.width + x0 + x) * 4] !== grey) continue;
			sum += x;
			count++;
			bottom = y;
		}
	}
	return { middle: sum / count, bottom };
}

describe('pose guide', () => {
	test('has 8 cells in 4 columns and 2 rows', () => {
		expect([guide.width, guide.height]).toEqual([cell * 4, cell * 2]);
	});

	test('the front leg changes halfway', () => {
		expect(spread(0, NEAR).middle).toBeGreaterThan(spread(0, FAR).middle);
		expect(spread(4, NEAR).middle).toBeLessThan(spread(4, FAR).middle);
	});

	test('both thighs show below the body, also under a wide one', () => {
		const wide = poseGuide({ head: 60, body: 40, legs: 60, width: 90, cell });
		for (const frame of [0, 4]) {
			const x0 = (frame % 4) * cell;
			const y0 = Math.floor(frame / 4) * cell;
			// Halfway up the leg, where the old round-ended body hid the far one.
			const y = y0 + Math.floor(cell * 0.93 - 30);
			const greys = new Set(Array.from({ length: cell }, (_, x) => wide.data[(y * wide.width + x0 + x) * 4]));
			expect(greys.has(NEAR) && greys.has(FAR)).toBe(true);
		}
	});

	test('a foot is on the ground line in every frame', () => {
		const lowest = Array.from({ length: 8 }, (_, i) => Math.max(spread(i, NEAR).bottom, spread(i, FAR).bottom));
		expect(Math.max(...lowest) - Math.min(...lowest)).toBeLessThanOrEqual(2);
	});

	test('nothing touches the edge of a cell', () => {
		for (let y = 0; y < guide.height; y++) {
			for (let x = 0; x < guide.width; x++) {
				if (x % cell === 0 || x % cell === cell - 1 || y % cell === 0 || y % cell === cell - 1) expect(guide.data[(y * guide.width + x) * 4]).toBe(255);
			}
		}
	});

	test('a foot goes back on the ground and forward in the air', () => {
		expect(footAt(0, 40, 70)).toMatchObject({ x: 40, lift: 0 });
		expect(footAt(0.25, 40, 70)).toMatchObject({ x: 0, lift: 0 });
		expect(footAt(0.75, 40, 70).lift).toBeGreaterThan(10);
	});

	test('one pose is its cell, unscaled, in the middle of a square', () => {
		const five = onePose(guide, 5, 256);
		expect([five.width, five.height]).toEqual([256, 256]);
		for (let y = 0; y < cell; y++) {
			const from = ((cell + y) * guide.width) * 4;
			const at = ((8 + y) * 256 + 8) * 4;
			expect(Buffer.compare(five.data.subarray(at, at + cell * 4), guide.data.subarray(from, from + cell * 4))).toBe(0);
		}
		expect(() => onePose(guide, 9)).toThrow('1 to 8');
		expect(() => onePose(guide, 5, 200)).toThrow('at most');
	});

	test('refuses a figure that does not fit', () => {
		expect(() => poseGuide({ ...measures, body: 200 })).toThrow('tall');
		expect(() => poseGuide({ ...measures, stride: 120 })).toThrow('wide');
		expect(() => poseGuide({ ...measures, legs: Number.NaN })).toThrow('legs');
		expect(() => poseGuide({ ...measures, stride: 71 })).toThrow('longer');
		expect(() => poseGuide({ ...measures, legs: 4, stride: 2 })).toThrow('short');
	});
});
