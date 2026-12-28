/**
 * A magic bolt in flight, as a loop of 0.8 s. A white heart in two bright
 * shells, a tail that whips and tears open toward its end, two loose strands and
 * shed motes. The game moves it; the effect only animates it.
 *
 * Contact point (0, 0): the centre of the head, flying east (rotate with `angle`
 * for other directions). Canvas 128x64 art px, for a character 56x103 px.
 * Ticks are 1/60 s: the loop is 48 ticks.
 *
 * Other colours are in `looks`.
 *
 * Recipe adapted from pixelfx src/fx/projectiles/magic-missile.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

import { defineEffect } from '../vfx/effect';
import { hash01 } from '../vfx/rng';
import { clamp, cycle, TAU } from '../vfx/sim';

const PERIOD = 0.8;
/** Length of the tail in art pixels. */
const TAIL = 76;
/** Noise cells before the tail's texture repeats. */
const CELLS = 16;

/** Value noise that repeats every `CELLS` in x, so a scrolling loop has no seam. */
const wrapped = (x: number, y: number, seed: number): number => {
	const ix = Math.floor(x);
	const iy = Math.floor(y);
	const fx = x - ix;
	const fy = y - iy;
	const u = fx * fx * (3 - 2 * fx);
	const v = fy * fy * (3 - 2 * fy);
	const n = (cx: number, cy: number) => hash01(((cx % CELLS) + CELLS) % CELLS, cy, seed);
	const top = n(ix, iy) + (n(ix + 1, iy) - n(ix, iy)) * u;
	const low = n(ix, iy + 1) + (n(ix + 1, iy + 1) - n(ix, iy + 1)) * u;
	return top + (low - top) * v;
};

export default defineEffect({
	name: 'projectile',
	size: { w: 128, h: 64 },
	origin: { x: 100, y: 32 },
	loop: true,
	cooldownTicks: 24,
	timeline: {
		durationTicks: 48,
		impactTick: 0,
		windupTicks: 0,
		hitStopTicks: 0,
		shake: null,
		cues: [{ tick: 0, name: 'fly' }],
	},
	ramps: {
		bolt: ['#1a0c46', '#381c8c', '#5c34d4', '#8c64f4', '#62c8fa', '#c8f6ff', '#ffffff'],
	},
	looks: {
		fire: { bolt: ['#3a0a14', '#8a1a18', '#d8440f', '#fa8c1a', '#ffd040', '#fff4b8', '#ffffff'] },
		nature: { bolt: ['#06281c', '#0c5434', '#168c48', '#46c850', '#aef070', '#eeffc8', '#ffffff'] },
	},
	create(ctx) {
		const bolt = ctx.ramp('bolt');
		const c = (i: number) => bolt[i] ?? 0;
		const seed = ctx.seed;

		return {
			draw(p, t) {
				const phase = t / PERIOD;
				const wave = (u: number, shift: number) => Math.sin(TAU * (u * 1.5 - phase * 2) + shift) * u * 6;

				p.glow(-4, 0, 22, c(2), 0.55);
				p.glow(-30, 0, 20, c(1), 0.35, 0.6);

				// loose strands above and below the body
				for (const [shift, side] of [[1.9, -1], [4.3, 1]] as const) {
					for (let x = 2; x < 58; x++) {
						const u = x / 58;
						const y = side * (4 + Math.sin(Math.PI * u) * 7) + wave(u, shift) * 0.8;
						// dashes that run backwards, shorter toward the end
						if ((((x * 0.075 - phase * 3 + (side > 0 ? 0.5 : 0)) % 1) + 1) % 1 > 0.72 - u * 0.45) continue;
						p.px(-x, y, c(u < 0.3 ? 4 : u < 0.65 ? 3 : 2));
					}
				}

				p.shade(-TAIL, -18, 0, 18, (x, y) => {
					const u = -x / TAIL;
					const half = 9 * (1 - u) ** 0.65 + 0.4;
					const d = Math.abs(y - wave(u, 0)) / half;
					if (d > 1) return 0;
					// torn open: streaks of noise that run back along the tail
					const scroll = x * 0.11 + phase * CELLS * 2;
					const n = wrapped(scroll, (y - wave(u, 0)) * 0.34, seed) * 0.7 + wrapped(scroll * 2, y * 0.6, seed + 1) * 0.3;
					const bite = u * 0.76 - 0.12 + d * u * 0.25;
					if (n < bite) return 0;
					const heat = 5.4 - u * 4.2 - d * 2.2 + (n - 0.5) * 2;
					return c(clamp(Math.round(heat), 1, 5));
				});

				cycle(t, PERIOD, 16, seed, 0.42, (age, rng) => {
					const k = 1 - age / 0.42;
					const x = -rng.range(2, 12) - age * rng.range(70, 130);
					const y = rng.range(-7, 7) + age * rng.range(-24, 30);
					const color = c(k > 0.66 ? 5 : k > 0.33 ? 3 : 2);
					p.px(x, y, color);
					if (k > 0.55) p.px(x + 1, y, color);
					p.light(x, y, color, 0.45 * k);
				});

				// the head: a nose a little ahead of centre, pulsing twice a loop
				const pulse = Math.sin(TAU * phase * 2) * 0.6;
				p.ellipse(-1, 0, 11 + pulse, 9 + pulse * 0.6, c(1));
				p.ellipse(0, 0, 9.6 + pulse, 7.8 + pulse * 0.6, c(2));
				p.ellipse(1, 0, 8, 6.4 + pulse * 0.4, c(4));
				p.ellipse(2, 0, 6, 4.6, c(5));
				p.ellipse(3, -0.5, 3.6 + pulse * 0.4, 2.8, c(6));

				// three motes circling the head, front half bright
				for (let i = 0; i < 3; i++) {
					const a = TAU * (phase * 2 + i / 3);
					const x = Math.cos(a) * 5 - 2;
					const y = Math.sin(a) * 13;
					const front = Math.cos(a) > 0;
					p.disc(x, y, front ? 1.6 : 0.6, c(front ? 5 : 3));
					p.px(x - 2, y - Math.cos(a) * 1.5, c(front ? 3 : 2));
					p.light(x, y, c(4), 0.5);
				}

				p.glow(2, 0, 11, c(4), ctx.reduceFlashes ? 0.2 : 0.3);
			},
		};
	},
});
