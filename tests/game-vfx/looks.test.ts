/** Every effect in the folder loads, and each of its looks draws in other colours. */

import { describe, expect, test } from 'bun:test';
import { readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { createEffect, defineEffect, type EffectModule } from '../../skills/game-vfx/scripts/vfx/effect';

const folder = join(import.meta.dir, '../../skills/game-vfx/scripts/fx');
const files = readdirSync(folder).filter((f) => f.endsWith('.ts'));
const modules = await Promise.all(files.map(async (f) => [basename(f, '.ts'), ((await import(join(folder, f))) as { default: EffectModule }).default] as const));

describe.each(modules)('%s', (name, module) => {
	const film = (ramps?: Record<string, readonly string[]>) => {
		const effect = createEffect(module, { seed: 5, ...(ramps ? { ramps } : {}) });
		let hash = 0;
		for (const share of [0.1, 0.3, 0.5]) {
			effect.seekTicks(Math.floor(module.timeline.durationTicks * share));
			const frame = effect.render();
			hash = Bun.hash.crc32(frame.emission, Bun.hash.crc32(frame.color, hash));
		}
		return hash;
	};
	test('is named after its file and its looks change the picture', () => {
		expect(module.name).toBe(name);
		const standard = film();
		for (const [look, ramps] of Object.entries(module.looks ?? {})) expect([look, film(ramps)]).not.toEqual([look, standard]);
	});
});

test('a look that names an unknown ramp is refused', () => {
	const [, slash] = modules.find(([name]) => name === 'slash')!;
	expect(() => defineEffect({ ...slash, looks: { odd: { nope: ['#ffffff'] } } })).toThrow("names no ramp 'nope'");
});
