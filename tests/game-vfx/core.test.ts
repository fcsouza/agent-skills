import { afterAll, describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateAnim } from '../../skills/game-vfx/boilerplate/anim-types';
import { load } from '../../skills/game-vfx/scripts/image';
import explosion from '../../skills/game-vfx/scripts/fx/explosion';
import hitSpark from '../../skills/game-vfx/scripts/fx/hit-spark';
import slash from '../../skills/game-vfx/scripts/fx/slash';
import { drawnPixels } from '../../skills/game-vfx/scripts/vfx/check';
import { fit, hex, rgba, toHex } from '../../skills/game-vfx/scripts/vfx/color';
import { createEffect } from '../../skills/game-vfx/scripts/vfx/effect';
import { bake, writeBake } from '../../skills/game-vfx/scripts/vfx/export';
import { createFrame, over, Painter } from '../../skills/game-vfx/scripts/vfx/painter';
import { Rng, streamSeed } from '../../skills/game-vfx/scripts/vfx/rng';
import { cycle, Particles } from '../../skills/game-vfx/scripts/vfx/sim';
import { cuesBetween, shakeOffset, startTickFor, validateTimeline, withHitStop } from '../../skills/game-vfx/scripts/vfx/timeline';

const dir = mkdtempSync(join(tmpdir(), 'vfx-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('randomness', () => {
	test('each emitter has its own stream', () => {
		const first = (name: string, seed = 3) => new Rng(streamSeed(seed, name)).next();
		expect(first('sparks')).toBe(first('sparks'));
		expect(first('sparks')).not.toBe(first('smoke'));
		expect(first('sparks')).not.toBe(first('sparks', 4));
	});

	test('rates are per second', () => {
		const particles = new Particles(new Rng(1));
		let made = 0;
		for (let step = 0; step < 120; step++) made += particles.due(37);
		expect(made).toBe(37);
	});

	test('a cycle repeats exactly after its period', () => {
		const ages = (t: number) => {
			const out: string[] = [];
			cycle(t, 1, 8, 5, 0.6, (age, rng, i) => out.push(`${i}:${age.toFixed(6)}:${rng.next()}`));
			return out;
		};
		expect(ages(0.25)).toEqual(ages(3.25));
	});
});

describe('colour and painter', () => {
	test('hex, ramps and straight-alpha blending', () => {
		expect(toHex(hex('#1a2b3c'))).toBe('#1a2b3c');
		expect(() => hex('red')).toThrow();
		expect(fit([1, 2, 3, 4, 5], 3)).toEqual([1, 3, 5]);
		// half white over nothing stays white at half alpha
		expect(over(rgba(255, 255, 255, 128), 0)).toBe(rgba(255, 255, 255, 128));
		expect(over(rgba(255, 0, 0, 128), rgba(0, 0, 0))).toBe(rgba(128, 0, 0));
	});

	test('upright points fall down the screen at every aim, on the side it faces', () => {
		for (const [angle, flip, side] of [[0, false, 1], [Math.PI, false, -1], [0, true, -1], [Math.PI / 3, false, 1]] as const) {
			const p = new Painter(createFrame(8, 8), { x: 4, y: 4, angle, flip });
			const [x, y] = p.toScreen(...p.upright(3, 5));
			expect(x).toBeCloseTo(4 + 3 * side);
			expect(y).toBeCloseTo(9);
		}
	});

	test('flip mirrors around the contact point and dither leaves no half alpha', () => {
		const at = (flip: boolean) => {
			const frame = createFrame(8, 1);
			new Painter(frame, { x: 4, y: 0, flip }).px(1, 0, rgba(9, 9, 9));
			return frame.color.findIndex((c) => c !== 0);
		};
		expect([at(false), at(true)]).toEqual([5, 2]);
		const frame = createFrame(8, 8);
		new Painter(frame, { x: 0, y: 0, dither: true }).ellipse(4, 4, 4, 4, rgba(255, 255, 255, 128));
		expect([...frame.color].every((c) => c >>> 24 === 0 || c >>> 24 === 255)).toBe(true);
		expect(frame.color.some((c) => c !== 0)).toBe(true);
	});
});

describe('the live effect', () => {
	const hash = (frame: { color: Uint32Array; emission: Uint32Array }) => `${Bun.hash(frame.color)}:${Bun.hash(frame.emission)}`;

	test.each([slash, hitSpark, explosion])('$name: the same seed and age give the same frame at any rate', (module) => {
		const reference = createEffect(module, { seed: 9 });
		reference.seek(0.25);
		const expected = hash(reference.render());
		for (const hz of [30, 60, 144]) {
			const live = createEffect(module, { seed: 9 });
			// 0.25 s is not a whole frame at 30 Hz, so the last one is shorter
			for (let t = 0; t < 0.25 - 1e-9; t += 1 / hz) live.advance(Math.min(1 / hz, 0.25 - t));
			expect(hash(live.render())).toBe(expected);
		}
		reference.seek(0.4);
		reference.render();
		reference.seek(0.25);
		expect(hash(reference.render())).toBe(expected);
		reference.seek(0.25);
		expect(hash(createEffect(module, { seed: 10 }).render())).not.toBe(expected);
	});

	test('a finished one-shot is done and empty, even after a long gap', () => {
		const effect = createEffect(explosion);
		effect.seek(3600);
		expect(effect.done).toBe(true);
		expect(drawnPixels(effect.render())).toBe(0);
		expect(explosion.timeline.durationTicks).toBeLessThanOrEqual(96);
	});

	test('a ramp can be replaced by one of another length', () => {
		const green = createEffect(hitSpark, { ramps: { hot: ['#002200', '#00ff00'] } });
		green.seekTicks(1);
		const solid = [...green.render().color].filter((c) => c >>> 24 === 255);
		expect(new Set(solid.map(toHex))).toEqual(new Set(['#002200', '#00ff00']));
		expect(() => createEffect(hitSpark, { ramps: { nope: ['#000000'] } })).toThrow('no ramp');
		expect(() => createEffect(hitSpark, { params: { nope: 1 } })).toThrow('no param');
	});
});

describe('timeline', () => {
	const timeline = slash.timeline;
	test('the impact lands on the server tick and each cue comes once', () => {
		expect(validateTimeline(timeline)).toEqual([]);
		expect(startTickFor(100, timeline)).toBe(96);
		expect(cuesBetween(timeline, -1, 3).map((c) => c.name)).toEqual(['swing']);
		expect(cuesBetween(timeline, 3, 20).map((c) => c.name)).toEqual(['hit']);
		expect([3, 6, 8, 20].map((t) => withHitStop(t, timeline))).toEqual([3, 4, 4, 16]);
		expect(shakeOffset(timeline.shake, 0).x).toBe(2);
		expect(shakeOffset(timeline.shake, 8)).toEqual({ x: 0, y: 0 });
		expect(validateTimeline({ ...timeline, impactTick: 99 })).toHaveLength(1);
	});
});

describe('export', () => {
	test('writes a sheet, an emission sheet and a valid AnimFile', async () => {
		const baked = bake(slash);
		expect(validateAnim(baked.anim)).toEqual([]);
		expect(baked.warnings).toEqual([]);
		const clip = baked.anim.clips.play_e;
		if (!clip || 'mirrorOf' in clip) throw new Error('no drawn clip');
		// 28 ticks of effect and 1 empty tick
		expect(clip.ticks.reduce((a, b) => a + b, 0)).toBe(29);
		expect(clip.events).toEqual([
			{ frame: 0, name: 'swing' },
			{ frame: 4, name: 'hit' },
		]);
		expect(baked.frames.at(-1)?.color.every((c) => c === 0)).toBe(true);
		expect(baked.anim.frame.w).toBeLessThan(slash.size.w);

		writeBake(baked, dir);
		const color = await load(join(dir, 'slash.png'));
		expect([color.width, color.height]).toEqual([baked.sheet.w, baked.sheet.h]);
		// straight alpha in the file: the bytes are the buffer's
		expect(Buffer.from(color.data).equals(Buffer.from(baked.sheet.color.buffer))).toBe(true);
		const light = await load(join(dir, 'slash.emission.png'));
		expect(light.data[3]).toBe(255);
		expect(await Bun.file(join(dir, 'slash.anim.json')).json()).toEqual(JSON.parse(JSON.stringify(baked.anim)));
		// The contract: every frame the file names is a PNG beside it.
		for (const name of Object.keys(baked.anim.sheet.cells)) expect(existsSync(join(dir, `${name}.png`))).toBe(true);
	});

	test('warns when the sheet passes 2048 px', () => {
		const wide = { ...slash, size: { w: 2100, h: 112 } };
		const spread = {
			...wide,
			create: () => ({ draw: (p: Painter) => p.line(-50, 0, 2000, 0, rgba(255, 255, 255)) }),
		};
		expect(bake(spread, { every: 14 }).warnings[0]).toContain('over 2048');
	});
});
