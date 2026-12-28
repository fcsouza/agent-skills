// Motion checks against frames drawn here, so every expected number is known.

import { describe, expect, test } from 'bun:test';
import type { Raster } from '../../skills/game-sprites/scripts/image';
import {
	checkClip,
	duplicateFrames,
	footStride,
	groundDrift,
	loopPeriod,
	playbackRate,
	seamRatio,
	sizeDrift,
} from '../../skills/game-sprites/scripts/motion';

type Rect = [x: number, y: number, w: number, h: number, red: number, green: number];
function draw(rects: Rect[], size = 64): Raster {
	const data = Buffer.alloc(size * size * 4);
	for (const [x, y, w, h, red, green] of rects) {
		for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) data.set([red, green, 40, 255], (j * size + i) * 4);
	}
	return { data, width: size, height: size };
}

const GROUND = 56;
/** A walker on the spot: each foot stays down for 4 frames, moving back 3 px a frame. */
function walker(k: number): Raster {
	const foot = (phase: number, red: number, green: number): Rect =>
		phase < 4 ? [36 - 3 * phase, GROUND - 4, 4, 4, red, green] : [27 + 3 * (phase - 4), GROUND - 10, 4, 4, red, green];
	return draw([
		[27, 24, 12, 18, 200, 200],
		[29, 14, 8, 10, 240, 180],
		foot(k % 8, 220, 40),
		foot((k + 4) % 8, 40, 220),
	]);
}
const cycle = Array.from({ length: 8 }, (_, k) => walker(k));

/** A dot going round: every step is the same size. */
const orbit = (count: number, of = count) =>
	Array.from({ length: count }, (_, k) => {
		const a = (k / of) * Math.PI * 2;
		return draw([[Math.round(24 + 16 * Math.cos(a)), Math.round(24 + 16 * Math.sin(a)), 16, 16, 255, 255]]);
	});

describe('loop seam', () => {
	test('a full turn closes and a cut one pops', () => {
		const whole = seamRatio(orbit(24));
		expect(whole.verdict).toBe('ok');
		expect(whole.value).toBeCloseTo(1, 0);
		const cut = seamRatio(orbit(16, 24));
		expect(cut.verdict).not.toBe('ok');
		expect(cut.frames).toEqual([15, 0]);
	});
	test('a repeated last frame shows as a still wrap', () => {
		const ring = orbit(12);
		expect(seamRatio([...ring, ring[0] as Raster]).value).toBe(0);
	});
});

describe('loop period', () => {
	test('finds the 8 frame stride in a 26 frame take', () => {
		const found = loopPeriod(Array.from({ length: 26 }, (_, k) => walker(k)));
		expect(found.period).toBeCloseTo(8, 1);
		expect(found.verdict).toBe('ok');
		expect(found.halfRatio).toBeGreaterThan(1.25);
		expect(found.keep).toHaveLength(8);
		expect(found.window).toEqual({ start: 0, end: 26 });
	});
	test('leaves a standing start and end outside the window', () => {
		const stand = draw([[27, 14, 12, 42, 200, 200]]);
		const take = [...Array(10).fill(stand), ...Array.from({ length: 40 }, (_, k) => walker(k)), ...Array(10).fill(stand)];
		const found = loopPeriod(take);
		expect(found.period).toBeCloseTo(8, 1);
		expect(found.window?.start).toBeGreaterThanOrEqual(10);
		expect(found.window?.end).toBeLessThanOrEqual(50);
		expect(found.window!.end - found.window!.start).toBeGreaterThanOrEqual(38);
	});
	test('takes the whole stride when half of it looks nearly the same', () => {
		// The two feet differ only a little in colour.
		const near = (k: number) => {
			const foot = (phase: number, red: number): Rect =>
				phase < 4 ? [36 - 3 * phase, GROUND - 4, 4, 4, red, 40] : [27 + 3 * (phase - 4), GROUND - 10, 4, 4, red, 40];
			return draw([[27, 24, 12, 18, 200, 200], foot(k % 8, 220), foot((k + 4) % 8, 150)]);
		};
		expect(loopPeriod(Array.from({ length: 40 }, (_, k) => near(k))).period).toBeCloseTo(8, 1);
	});
	test('says so when nothing repeats', () => {
		const slide = Array.from({ length: 20 }, (_, k) => draw([[k * 3, 20, 4, 20, 255, 255]]));
		expect(loopPeriod(slide).period).toBeNull();
		expect(loopPeriod(slide.slice(0, 4)).period).toBeNull();
	});
});

test('holds and near duplicates name the repeating frame', () => {
	const ring = orbit(8);
	const withCopy = [...ring.slice(0, 3), ring[2] as Raster, ...ring.slice(3)];
	const { holds, duplicates } = duplicateFrames(withCopy, true);
	expect(holds.frames).toEqual([3]);
	expect(duplicates.frames).toEqual([3]);
	expect(duplicateFrames(ring, true).duplicates.verdict).toBe('ok');
});

describe('foot slide', () => {
	test('measures the stride, the matching speed and the playback rate', () => {
		const stride = footStride(cycle, Array(8).fill(4));
		expect(stride.stridePxPerFrame).toBeCloseTo(3, 1);
		expect(stride.speedPxPerSecond).toBeCloseTo(45, 0);
		expect(stride.verdict).toBe('ok');
		expect(playbackRate(90, stride)).toBeCloseTo(2, 1);
	});
	test('a figure that never moves its feet has no stride', () => {
		const still = Array.from({ length: 6 }, () => walker(0));
		expect(footStride(still, Array(6).fill(4)).value).toBeNull();
	});
});

test('ground line and size drift point at the frame', () => {
	const sunk = draw([[27, 30, 12, 29, 200, 200]]);
	const flat = draw([[27, 27, 12, 29, 200, 200]]);
	const big = draw([[25, 20, 16, 36, 200, 200]]);
	expect(groundDrift([flat, flat, flat], GROUND).verdict).toBe('ok');
	expect(groundDrift([flat, sunk, flat], GROUND)).toMatchObject({ value: 3, frames: [1], verdict: 'bad' });
	expect(sizeDrift([flat, flat, big])).toMatchObject({ frames: [2], verdict: 'bad' });
	expect(groundDrift([flat, draw([])], GROUND).verdict).toBe('bad');
});

test('the clip name decides which checks run', () => {
	const clip = { frames: cycle.map((_, i) => `w/${i}`), ticks: Array(8).fill(4), loop: true };
	const pivot = { x: 32, y: GROUND };
	const walk = checkClip('walk_e', clip, cycle, pivot);
	expect(Object.keys(walk.checks).sort()).toEqual(['duplicates', 'ground', 'holds', 'seam', 'size', 'slide']);
	expect(walk.stride?.speedPxPerSecond).toBeCloseTo(45, 0);
	const jump = checkClip('jump_e', { ...clip, loop: false }, cycle, pivot);
	expect(Object.keys(jump.checks).sort()).toEqual(['duplicates', 'holds', 'size']);
});

test('a flier skips the ground line and the foot slide, whatever the clip is called', () => {
	const clip = { frames: cycle.map((_, i) => `w/${i}`), ticks: Array(8).fill(4), loop: true };
	const pivot = { x: 32, y: GROUND + 10 };
	expect(checkClip('idle_e', clip, cycle, pivot).checks.ground?.verdict).toBe('bad');
	const flier = checkClip('walk_e', clip, cycle, pivot, { airborne: true });
	expect(Object.keys(flier.checks).sort()).toEqual(['duplicates', 'holds', 'seam', 'size']);
	expect(flier.stride).toBeUndefined();
});
