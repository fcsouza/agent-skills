import { describe, expect, test } from 'bun:test';
import explosion from '../../skills/game-vfx/scripts/fx/explosion';
import hitSpark from '../../skills/game-vfx/scripts/fx/hit-spark';
import slash from '../../skills/game-vfx/scripts/fx/slash';
import { analyzeFlashes, checkCrowd, checkEffect, checkFlashes, type Play } from '../../skills/game-vfx/scripts/vfx/check';
import { hex, rgba } from '../../skills/game-vfx/scripts/vfx/color';
import { defineEffect, type EffectModule } from '../../skills/game-vfx/scripts/vfx/effect';

/** A square that is on for `on` ticks of every `period`. */
const blinker = (color: string, side: number, period: number, ticks = 90, cooldown = ticks): EffectModule =>
	defineEffect({
		name: 'blinker',
		size: { w: 64, h: 64 },
		origin: { x: 32, y: 32 },
		loop: false,
		cooldownTicks: cooldown,
		timeline: { durationTicks: ticks, impactTick: 0, windupTicks: 0, hitStopTicks: 0, shake: null, cues: [] },
		ramps: { c: [color, color, color] },
		create: (ctx) => ({
			draw(p, t) {
				const tick = Math.round(t * 60);
				const half = side / 2;
				if (tick < ticks && tick % period < period / 2) p.ellipse(0, 0, half * 1.5, half * 1.5, ctx.ramp('c')[0] ?? 0);
			},
		}),
	});

describe('flash check, WCAG 2.3.1', () => {
	test('fails a strobe', () => {
		const report = checkFlashes(blinker('#ffffff', 60, 10));
		expect(report.pass).toBe(false);
		expect(report.flashesPerSecond).toBeGreaterThan(3);
		expect(report.failingAreaPx).toBeGreaterThan(report.areaLimitPx);
		expect(checkEffect(blinker('#ffffff', 60, 10)).errors.join()).toContain('flashes');
	});

	test('passes the same strobe under the area limit, and a slow one', () => {
		expect(checkFlashes(blinker('#ffffff', 16, 10)).pass).toBe(true);
		expect(checkFlashes(blinker('#ffffff', 60, 30)).pass).toBe(true);
	});

	test('the limit shrinks as the art is scaled up', () => {
		expect(checkFlashes(blinker('#ffffff', 28, 10), { scale: 2 }).pass).toBe(true);
		expect(checkFlashes(blinker('#ffffff', 28, 10), { scale: 8 }).pass).toBe(false);
	});

	test('one flash replayed at a short cooldown is a strobe', () => {
		expect(checkFlashes(blinker('#ffffff', 60, 8, 4, 60)).pass).toBe(true);
		expect(checkFlashes(blinker('#ffffff', 60, 8, 4, 10)).pass).toBe(false);
	});

	test('red against a grey of the same brightness is a red flash only', () => {
		const frames = Array.from({ length: 90 }, (_, tick) => new Uint32Array(4000).fill(tick % 10 < 5 ? rgba(255, 0, 0) : hex('#7f7f7f')));
		const report = analyzeFlashes(frames, 1000);
		expect(report.flashesPerSecond).toBe(0);
		expect(report.redFlashesPerSecond).toBeGreaterThan(3);
		expect(report.pass).toBe(false);
	});

	test.each([3, 5])('a red that ramps up over %i frames is still a red flash', (ramp) => {
		const frames = Array.from({ length: 120 }, (_, tick) => {
			const k = Math.min(1, (tick % (ramp * 2)) / ramp);
			const other = Math.round(127 * (1 - k));
			return new Uint32Array(4000).fill(rgba(Math.round(127 + 128 * k), other, other));
		});
		expect(analyzeFlashes(frames, 1000).redFlashesPerSecond).toBeGreaterThan(3);
	});
});

describe('module checks', () => {
	test.each([slash, hitSpark, explosion])('$name passes', (module) => {
		const report = checkEffect(module);
		expect(report.errors).toEqual([]);
		expect(report.stats.peakPixels).toBeGreaterThan(100);
	}, 30_000);

	const base = {
		name: 'bad',
		size: { w: 32, h: 32 },
		origin: { x: 16, y: 16 },
		cooldownTicks: 60,
		timeline: { durationTicks: 30, impactTick: 0, windupTicks: 0, hitStopTicks: 0, shake: null, cues: [] },
		ramps: { c: ['#111111', '#888888', '#eeeeee'] },
	};

	test('finds a leftover, a spill and a short ramp', () => {
		const errors = checkEffect(
			defineEffect({ ...base, loop: false, ramps: { c: ['#ffffff'] }, create: () => ({ draw: (p) => p.line(0, 0, 40, 0, rgba(255, 255, 255)) }) }),
		).errors.join('\n');
		expect(errors).toContain('does not end empty');
		expect(errors).toContain('outside the 32x32 canvas');
		expect(errors).toContain("ramp 'c' has 1 colours");
	});

	test('finds a loop that jumps at its seam', () => {
		const walk = (speed: number) =>
			defineEffect({
				...base,
				loop: true,
				// one pixel column that moves right: a whole number of laps is seamless
				create: () => ({ draw: (p, t) => p.line(-10 + Math.floor((t * speed) % 20), -5, -10 + Math.floor((t * speed) % 20), 5, rgba(255, 255, 255)) }),
			});
		expect(checkEffect(walk(40)).errors).toEqual([]);
		const jumpy = defineEffect({
			...base,
			loop: true,
			create: () => ({ draw: (p, t) => p.ellipse(0, 0, 1 + t * 24, 1 + t * 24, rgba(255, 255, 255)) }),
		});
		expect(checkEffect(jumpy).errors.join()).toContain('seam');
	});

	test('finds draw code that changes state', () => {
		const sticky = defineEffect({
			...base,
			loop: false,
			create: () => {
				let drawn = 0;
				return {
					draw: (p, t) => {
						drawn += 1;
						if (t < 0.4) p.px(drawn % 10, 0, rgba(255, 255, 255));
					},
				};
			},
		});
		expect(checkEffect(sticky).errors.join()).toContain('differs');
	});
});

describe('crowd check', () => {
	// One flash of 3 ticks, at most once a second.
	const pop = blinker('#ffffff', 60, 6, 3, 60);
	const row = (count: number, every: number, spread = 0): Play[] => Array.from({ length: count }, (_, i) => ({ module: pop, at: i * every, x: i * spread }));

	test('effects that pass alone fail when added over time', () => {
		expect(checkFlashes(pop).pass).toBe(true);
		const report = checkCrowd(row(6, 8));
		expect(report.pass).toBe(false);
		expect(report.flashesPerSecond).toBeGreaterThan(3);
	});

	test('passes when the plays land together or far apart in time', () => {
		expect(checkCrowd(row(6, 0)).pass).toBe(true);
		expect(checkCrowd(row(6, 30)).pass).toBe(true);
	});

	test('plays side by side flash different pixels', () => {
		expect(checkCrowd(row(6, 8, 80)).pass).toBe(true);
	});

	test('mixes modules and refuses a bad plan', () => {
		expect(checkCrowd([{ module: hitSpark, at: 0 }, { module: slash, at: 4, x: -10, y: 5 }]).areaLimitPx).toBe(1364);
		expect(() => checkCrowd([])).toThrow('no plays');
		expect(() => checkCrowd([{ module: pop, at: -1 }])).toThrow('tick');
	});

	test('runs from the command line', () => {
		const script = new URL('../../skills/game-vfx/scripts/vfx/check.ts', import.meta.url).pathname;
		const file = new URL('../../skills/game-vfx/scripts/fx/hit-spark.ts', import.meta.url).pathname;
		const run = Bun.spawnSync([process.execPath, script, '--crowd', file, '--count', '4', '--every', '6']);
		expect(run.exitCode).toBe(0);
		expect(JSON.parse(run.stdout.toString()).crowd.count).toBe(4);
	});
});
