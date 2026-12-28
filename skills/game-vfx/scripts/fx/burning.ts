/**
 * Burning status. Flame tongues hug the feet, the flanks and the shoulders of a
 * body, with loose licks and embers above them. The middle of the chest and the
 * face stay clear. A loop of 1 s with no seam: everything is a closed form of
 * the time, and every wave runs a whole number of times per loop.
 *
 * Contact point (0, 0): between the burning character's feet. Canvas 96x136
 * art px, for a body about 56x103 px. Draw it over the body.
 *
 * Ramp `fire` (6 steps, dark to bright) is orange. Other colours are in
 * `looks`.
 *
 * Recipe adapted from pixelfx src/fx/status/burning.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

import { defineEffect } from '../vfx/effect';
import type { Painter } from '../vfx/painter';
import { hash01 } from '../vfx/rng';
import { cycle, TAU } from '../vfx/sim';

const PERIOD = 1;

/** Base x, base y, height, half width, lean of the tip in px. */
const TONGUES: ReadonlyArray<readonly [number, number, number, number, number]> = [
	// feet
	[-21, -1, 26, 6, -6],
	[-11, 1, 17, 6, -2],
	[1, 2, 12, 5, 1],
	[12, 1, 19, 6, 3],
	[22, -1, 28, 6, 7],
	// flanks
	[-18, -25, 30, 5.5, -7],
	[18, -29, 29, 5.5, 7],
	// shoulders, leaning away from the face
	[-18, -57, 30, 6, -9],
	[17, -59, 34, 6, 10],
	[-22, -45, 21, 4.5, -6],
	[22, -47, 20, 4.5, 6],
	// small patches caught on the clothes
	[-9, -55, 12, 3.5, -3],
	[10, -34, 13, 3.5, 3],
	[-12, -20, 14, 3.5, -3],
];

export default defineEffect({
	name: 'burning',
	size: { w: 96, h: 136 },
	origin: { x: 48, y: 126 },
	loop: true,
	cooldownTicks: 60,
	timeline: {
		durationTicks: 60,
		impactTick: 0,
		windupTicks: 0,
		hitStopTicks: 0,
		shake: null,
		cues: [{ tick: 0, name: 'burn' }],
	},
	ramps: {
		fire: ['#4a0a1c', '#a81e1c', '#e8500f', '#ff9a1c', '#ffd645', '#fff6b8'],
	},
	looks: {
		'soul fire': { fire: ['#0b1a4a', '#1d3fa8', '#2378e0', '#35bdf0', '#9cf0f0', '#f2fffd'] },
		cursed: { fire: ['#1c0833', '#4a1478', '#7d24b8', '#b64ae0', '#ec96f6', '#fff0ff'] },
	},
	create(ctx) {
		const ramp = ctx.ramp('fire');
		const c = (i: number) => ramp[i] ?? 0;
		const phase = (i: number, k: number) => hash01(ctx.seed, i, k);

		/** One tongue of one layer. `grow` widens it, `tall` scales its height. */
		function tongue(p: Painter, i: number, t: number, grow: number, tall: number, color: number) {
			const [x0, y0, h, w, lean] = TONGUES[i] ?? [0, 0, 0, 0, 0];
			const turns = t / PERIOD;
			const height = h * (0.84 + 0.2 * Math.sin(TAU * ((2 + (i % 2)) * turns + phase(i, 1)))) * tall;
			const half = w * (1 + 0.1 * Math.sin(TAU * (3 * turns + phase(i, 2)))) + grow;
			// round on the floor, drawn out to a point on the body
			const foot = half * (y0 > -8 ? 0.7 : 1.7);
			const reach = half + Math.abs(lean) + 5;
			p.shade(x0 - reach, y0 - height - grow - 1, x0 + reach, y0 + foot + 1, (x, y) => {
				const u = (y0 - y) / (height + grow);
				if (u > 1) return 0;
				const sway = 2.6 * u * Math.sin(TAU * (1.15 * u - 2 * turns + phase(i, 3)));
				const centre = x0 + lean * u * u + sway;
				const width = u < 0 ? half * (y0 > -8 ? Math.sqrt(Math.max(0, 1 - ((y - y0) / foot) ** 2)) : Math.max(0, 1 - (y - y0) / foot)) : half * (1 - u) ** 0.8 * (1 + 0.25 * Math.sin(Math.PI * u));
				return Math.abs(x - centre) < width ? color : 0;
			});
		}

		return {
			draw(p, t) {
				const turns = t / PERIOD;
				p.glow(0, -1, 38, c(2), 0.5 + 0.08 * Math.sin(TAU * 3 * turns), 0.32);

				const n = TONGUES.length;
				for (let i = 0; i < n; i++) tongue(p, i, t, 1.2, 1.08, c(0));
				for (let i = 0; i < n; i++) tongue(p, i, t, 0, 1, c(1));
				for (let i = 0; i < n; i++) tongue(p, i, t, -1.2, 0.82, c(2));
				for (let i = 0; i < n; i++) tongue(p, i, t, -2.4, 0.62, c(3));
				for (let i = 0; i < n; i++) tongue(p, i, t, -3.6, 0.42, c(4));
				for (const i of [0, 4, 7, 8]) tongue(p, i, t, -4.4, 0.25, c(5));

				// licks that tear off a tip and die by shrinking
				cycle(t, PERIOD, 14, ctx.seed, 0.4, (age, rng, index) => {
					const [x0, y0, h, , lean] = TONGUES[index % TONGUES.length] ?? [0, 0, 0, 0, 0];
					const k = age / 0.4;
					const x = x0 + lean * (0.8 + 0.5 * k) + Math.sin(age * 14 + rng.next() * TAU) * 1.6;
					const y = y0 - h * 0.82 - age * rng.range(32, 52);
					const r = 3.2 * (1 - k);
					if (r < 0.8) {
						p.px(x, y, c(2));
						return;
					}
					p.poly([[x - r, y], [x, y - r * 2.2], [x + r, y], [x, y + r]], c(k < 0.4 ? 3 : k < 0.7 ? 2 : 1));
					if (k < 0.4) p.px(x, y, c(4));
				});

				cycle(t, PERIOD, 22, ctx.seed + 7, 0.62, (age, rng, index) => {
					const k = age / 0.62;
					const side = index % 2 === 0 ? 1 : -1;
					const x = side * rng.range(12, 34) + Math.sin(age * 9 + rng.next() * TAU) * 2.5 + side * age * 6;
					const y = rng.range(-78, -10) - age * rng.range(34, 56);
					p.px(x, y, c(k < 0.35 ? 4 : k < 0.7 ? 3 : 1));
					if (k < 0.3) p.glow(x, y, 3, c(3), 0.6);
				});

				for (const i of [0, 4, 6, 7, 8]) {
					const [x0, y0, h] = TONGUES[i] ?? [0, 0, 0];
					p.glow(x0, y0 - h * 0.3, 14, c(3), 0.22 + 0.05 * Math.sin(TAU * (2 * turns + phase(i, 4))));
				}
			},
		};
	},
});
