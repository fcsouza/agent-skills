import { describe, expect, test } from 'bun:test';
import {
	type AnimFile,
	type Clip,
	clipMs,
	flipBox,
	flipSocket,
	frameAt,
	resolveClip,
	validateAnim,
} from '../../skills/game-sprites/boilerplate/anim-types';

const attack: Clip = {
	frames: ['hero/attack_e/00', 'hero/attack_e/01', 'hero/attack_e/02'],
	ticks: [5, 2, 7],
	loop: false,
	events: [{ frame: 1, name: 'hit' }],
	boxes: [{ frame: 1, kind: 'hit', x: 8, y: -40, w: 30, h: 20 }],
	sockets: { weaponTip: [null, { x: 38, y: -30, angle: 0 }, { x: 30, y: -10 }] },
};
const file: AnimFile = {
	version: 1,
	name: 'hero',
	style: 'pixel',
	tickHz: 60,
	frame: { w: 96, h: 96 },
	pivot: { x: 48, y: 88 },
	clips: { attack_e: attack, attack_w: { mirrorOf: 'attack_e' } },
};

describe('frame contract', () => {
	test('milliseconds add up to the real length', () => {
		const long: Clip = { frames: Array(100).fill('a'), ticks: Array(100).fill(1), loop: true };
		expect(clipMs(long).reduce((a, b) => a + b, 0)).toBe(Math.round((100 * 1000) / 60));
	});
	test('frameAt holds the last frame of a one-shot and wraps a loop', () => {
		expect([0, 4, 5, 6, 7, 13, 99].map((t) => frameAt(attack, t))).toEqual([0, 0, 1, 1, 2, 2, 2]);
		const loop = { ...attack, loop: true };
		expect([13, 14, 19].map((t) => frameAt(loop, t))).toEqual([2, 0, 1]);
	});
	test('mirrors resolve and flip around the pivot', () => {
		expect(resolveClip(file, 'attack_w')).toEqual({ clip: attack, flip: true });
		expect(flipBox({ frame: 0, kind: 'hit', x: 8, y: -40, w: 30, h: 20 }).x).toBe(-38);
		expect(flipSocket({ x: 38, y: -30, angle: 0 })).toEqual({ x: -38, y: -30, angle: Math.PI });
	});
	test('validation names each problem', () => {
		expect(validateAnim(file)).toEqual([]);
		const bad = structuredClone(file);
		bad.clips.attack_e = { ...attack, ticks: [5, 0], events: [{ frame: 9, name: 'hit' }] };
		bad.clips.run_w = { mirrorOf: 'run_e' };
		expect(validateAnim(bad).length).toBe(4);
	});
	test('names that leave the folder are refused', () => {
		for (const frame of ['../../etc/x', '/abs/x', 'a//b', 'a/../b', 'a\\b', '.hidden', 'c:x']) {
			const bad = structuredClone(file);
			bad.clips.attack_e = { ...attack, frames: ['hero/attack_e/00', frame, 'hero/attack_e/02'] };
			expect(validateAnim(bad).length).toBe(1);
		}
		const clip = structuredClone(file);
		clip.clips['../up'] = attack;
		expect(validateAnim(clip).length).toBe(1);
	});
});
