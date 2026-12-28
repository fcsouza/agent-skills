/** The combat effects pass the checker, and a seed fixes every frame. */

import { describe, expect, test } from 'bun:test';
import { checkEffect } from '../../skills/game-vfx/scripts/vfx/check';
import { createEffect, type EffectModule, type EffectOptions } from '../../skills/game-vfx/scripts/vfx/effect';
import critHit from '../../skills/game-vfx/scripts/fx/crit-hit';
import explosion from '../../skills/game-vfx/scripts/fx/explosion';
import frostNova from '../../skills/game-vfx/scripts/fx/frost-nova';
import groundSlam from '../../skills/game-vfx/scripts/fx/ground-slam';
import lightning from '../../skills/game-vfx/scripts/fx/lightning';
import muzzleFlash from '../../skills/game-vfx/scripts/fx/muzzle-flash';
import parry from '../../skills/game-vfx/scripts/fx/parry';
import projectile from '../../skills/game-vfx/scripts/fx/projectile';

const EFFECTS = [critHit, parry, groundSlam, muzzleFlash, projectile, lightning, frostNova, explosion];

/** Every eighth tick of a fresh instance, as one hash. */
const film = (module: EffectModule, options: EffectOptions): string => {
	const effect = createEffect(module, options);
	let h = 0;
	for (let tick = 0; tick < module.timeline.durationTicks; tick += 8) {
		effect.seekTicks(tick);
		const frame = effect.render();
		h = Bun.hash.crc32(frame.color, h);
		h = Bun.hash.crc32(frame.emission, h);
	}
	return h.toString(16);
};

describe.each(EFFECTS.map((m) => [m.name, m] as const))('%s', (_, module) => {
	test('passes the checker', { timeout: 30_000 }, () => {
		const report = checkEffect(module, { seed: 7 });
		expect(report.errors).toEqual([]);
	});

	test('the same seed gives the same frames, another seed does not', () => {
		expect(film(module, { seed: 7 })).toBe(film(module, { seed: 7 }));
		expect(film(module, { seed: 8 })).not.toBe(film(module, { seed: 7 }));
	});

	test('stays short', () => {
		expect(module.timeline.durationTicks).toBeLessThanOrEqual(module.name === 'frost-nova' ? 120 : 96);
	});
});

test('the two frost layers together cover what the whole nova draws', () => {
	const solid = (layer: number) => {
		const effect = createEffect(frostNova, { seed: 7, params: { layer } });
		effect.seekTicks(50);
		return effect.render().color.map((c) => (c >>> 24 === 0 ? 0 : 1));
	};
	const [all, back, front] = [solid(0), solid(-1), solid(1)];
	const missed = all.reduce((n, v, i) => n + (v && !back[i] && !front[i] ? 1 : 0), 0);
	const covered = all.reduce((n, v) => n + v, 0);
	expect(missed).toBeLessThan(covered * 0.02);
});
