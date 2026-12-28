import { describe, expect, test } from 'bun:test';
import burning from '../../skills/game-vfx/scripts/fx/burning';
import deathPoof from '../../skills/game-vfx/scripts/fx/death-poof';
import heal from '../../skills/game-vfx/scripts/fx/heal';
import lootBeam from '../../skills/game-vfx/scripts/fx/loot-beam';
import pickup from '../../skills/game-vfx/scripts/fx/pickup';
import spawnBeam from '../../skills/game-vfx/scripts/fx/spawn-beam';
import { checkEffect } from '../../skills/game-vfx/scripts/vfx/check';
import { hex } from '../../skills/game-vfx/scripts/vfx/color';
import { createEffect, type EffectModule } from '../../skills/game-vfx/scripts/vfx/effect';
import { createFrame, type Frame, Painter } from '../../skills/game-vfx/scripts/vfx/painter';
import { Rng, streamSeed } from '../../skills/game-vfx/scripts/vfx/rng';

const SEED = 7;

/**
 * The picture a loop draws at time `t`, without `createEffect`, which wraps the
 * time into one period and would hide a seam.
 */
function drawAt(module: EffectModule, t: number, params: Record<string, number> = {}): Frame {
	const frame = createFrame(module.size.w, module.size.h);
	module
		.create({
			seed: SEED,
			params: { ...module.params, ...params },
			reduceFlashes: false,
			ramp: (name) => (module.ramps[name] ?? []).map(hex),
			stream: (name) => new Rng(streamSeed(SEED, name)),
		})
		.draw(new Painter(frame, module.origin), t);
	return frame;
}

const changed = (a: Frame, b: Frame): number =>
	a.color.reduce((n, v, i) => n + (v === b.color[i] && a.emission[i] === b.emission[i] ? 0 : 1), 0);

describe('magic effects pass the checker', () => {
	for (const module of [heal, burning, deathPoof, spawnBeam, pickup, lootBeam]) {
		test(module.name, { timeout: 30_000 }, () => {
			const report = checkEffect(module, { seed: SEED });
			expect(report.errors).toEqual([]);
		});
	}

	// 3 is the default above; 0 is the smallest and quietest shape
	for (const rarity of [1, 2]) {
		test(`loot-beam rarity ${rarity}`, { timeout: 30_000 }, () => {
			expect(checkEffect(lootBeam, { seed: SEED, params: { rarity } }).errors).toEqual([]);
		});
	}
});

describe('loops have no seam', () => {
	const cases: Array<[EffectModule, Record<string, number>]> = [
		[burning, {}],
		...[0, 1, 2, 3].map((rarity): [EffectModule, Record<string, number>] => [lootBeam, { rarity }]),
	];
	for (const [module, params] of cases) {
		test(`${module.name} ${JSON.stringify(params)} repeats after one period`, () => {
			const period = module.timeline.durationTicks / 60;
			// The same picture one period later, at times between the exported frames too.
			// A few pixels may round differently; a real seam moves hundreds.
			for (const t of [0, period * 0.37, period - 1 / 120]) {
				expect(changed(drawAt(module, t, params), drawAt(module, t + period, params))).toBeLessThanOrEqual(4);
			}
			// and it does move
			expect(changed(drawAt(module, 0, params), drawAt(module, period / 3, params))).toBeGreaterThan(20);
		});
	}
});

test('rarity reads without colour: each step is taller', () => {
	const grey = ['#222222', '#555555', '#888888', '#bbbbbb', '#eeeeee'];
	const ramps = { common: grey, rare: grey, epic: grey, legendary: grey };
	const tops = [0, 1, 2, 3].map((rarity) => {
		const effect = createEffect(lootBeam, { seed: SEED, ramps, params: { rarity } });
		const frame = effect.render();
		return Math.floor(frame.color.findIndex((c) => c !== 0) / frame.w);
	});
	expect(tops).toEqual([...tops].sort((a, b) => b - a));
	expect(new Set(tops).size).toBe(4);
});

test('a pickup is over in under 0.7 s', () => {
	expect(pickup.timeline.durationTicks).toBeLessThan(42);
});
