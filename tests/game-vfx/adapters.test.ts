/** The shared maths of the 2D adapters, and the Phaser sheet with an atlas that sets its own origin. */

import { expect, test } from 'bun:test';
import { type BurstSpec, burstAt, burstSeconds, sheetFrame } from '../../skills/game-vfx/boilerplate/effect-math';
import { createBurstPool, createSheet, type PhaserImageLike } from '../../skills/game-vfx/boilerplate/phaser-effects';

const spec: BurstSpec = { count: 20, life: [0.2, 0.5], speed: [50, 200], drag: 4, gravity: 300, size: [6, 2], colors: [0xffffff, 0xff8800] };

test('a burst depends on the seed and the age only, and ends empty', () => {
	expect(burstAt(spec, 7, 0.1)).toEqual(burstAt(spec, 7, 0.1));
	expect(burstAt(spec, 8, 0.1)).not.toEqual(burstAt(spec, 7, 0.1));
	expect(burstAt(spec, 7, burstSeconds(spec)).every((p) => !p.alive)).toBe(true);
	// The drag formula agrees with small steps of the same motion.
	const at = (age: number) => burstAt(spec, 7, age)[0]!;
	const h = 1e-4;
	const speed = (at(0.1 + h).x - at(0.1).x) / h;
	expect((at(0.1 + h).x - 2 * at(0.1).x + at(0.1 - h).x) / h ** 2 / speed).toBeCloseTo(-4, 1);
});

test('a sheet shows frame n at tick n, and nothing outside a one-shot', () => {
	const clip = { frames: ['a', 'b'], ticks: [2, 3], loop: false };
	expect([-0.01, 0, 2 / 60, 4.9 / 60, 5 / 60].map((age) => sheetFrame(clip, age))).toEqual([-1, 0, 1, 1, -1]);
	expect(sheetFrame({ ...clip, loop: true }, 7 / 60)).toBe(1);
});

/** An image that, like Phaser 4, takes the origin of an atlas frame with an anchor. */
const scene = () => {
	const made: Array<Record<string, unknown>> = [];
	const image = () => {
		const state: Record<string, unknown> = {};
		const set = (key: string) => (...value: unknown[]) => { state[key] = value; };
		made.push(state);
		return {
			setPosition: set('position'), setRotation: set('rotation'), setScale: set('scale'), setAlpha: set('alpha'), setTint: set('tint'),
			setVisible: set('visible'), setBlendMode: set('blend'), setDepth: set('depth'), setOrigin: set('origin'), setFlipX: set('flip'),
			setTexture: (...value: unknown[]) => { state.texture = value; state.origin = [0.25, 1]; },
			destroy: () => { state.destroyed = true; },
		} as unknown as PhaserImageLike;
	};
	return { made, add: { image } };
};

test('a flipped sheet keeps its mirrored origin after the texture sets its own', () => {
	const s = scene();
	const sheet = createSheet(s, { clip: { frames: ['a'], ticks: [4], loop: false }, frame: { w: 40, h: 20 }, pivot: { x: 10, y: 20 }, texture: () => ['fx', 'a'], flip: true });
	sheet.seek(0, 5, 5);
	expect(s.made[0]?.origin).toEqual([0.75, 1]);
});

test('an effect released after its pool is destroyed stays out of the pool', () => {
	const s = scene();
	const pool = createBurstPool(s, { texture: 'dot', textureSize: 8, spec });
	const live = pool.play(1);
	pool.destroy();
	live.seek(0.1, 0, 0);
	live.release();
	pool.play(2).seek(0.1, 0, 0);
	expect(s.made.length).toBe(spec.count * 2);
});
