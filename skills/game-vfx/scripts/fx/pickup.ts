/**
 * Item collected. A diamond flash, a diamond ring that opens and breaks at its
 * corners, chips thrown out and one glint that rises. Over in 0.6 s.
 *
 * At most 2 plays a second (`cooldownTicks` 30), or the flash check fails: when
 * coins arrive faster, play it once and count up in the HUD.
 *
 * Contact point (0, 0): the middle of the item. Canvas 88x112 art px. Remove the
 * item at the `collect` cue. Ticks are 1/60 s: collect at 2, over at 36.
 *
 * Ramp `shine` (5 steps, dark to bright) is gold (coins). Other colours are in
 * `looks`.
 *
 * Recipe adapted from pixelfx src/fx/pickups/collect-burst.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

import { defineEffect } from '../vfx/effect';
import type { Painter } from '../vfx/painter';
import { inQuad, outCubic, outExpo, Particles, seg, TAU, TICK } from '../vfx/sim';

export default defineEffect({
	name: 'pickup',
	size: { w: 88, h: 112 },
	origin: { x: 44, y: 62 },
	loop: false,
	frameTicks: 1,
	cooldownTicks: 30,
	timeline: {
		durationTicks: 36,
		impactTick: 2,
		windupTicks: 0,
		hitStopTicks: 0,
		shake: null,
		cues: [{ tick: 2, name: 'collect' }],
	},
	ramps: {
		shine: ['#5a2a06', '#b06a0c', '#f4ae1c', '#ffe066', '#fffbe8'],
	},
	looks: {
		gem: { shine: ['#0c2a55', '#1668b0', '#2cc0d8', '#94f4e4', '#f6ffff'] },
		heart: { shine: ['#4a0822', '#a8143c', '#f0405a', '#ff9a9a', '#fff2ee'] },
	},
	create(ctx) {
		const ramp = ctx.ramp('shine');
		const c = (i: number) => ramp[i] ?? 0;
		const chips = new Particles(ctx.stream('chips'));
		const r = chips.rng;
		for (let i = 0; i < 9; i++) {
			const a = (i / 9) * TAU + r.range(-0.25, 0.25);
			const speed = r.range(120, 200);
			chips.add({ x: Math.cos(a) * 5, y: Math.sin(a) * 5, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 30, life: r.range(0.28, 0.5), size: i % 3 === 0 ? 4 : 2.6 });
		}

		/** A diamond `rx` by `ry` with a dark rim. */
		function gem(p: Painter, x: number, y: number, rx: number, ry: number, fill: number) {
			if (rx < 1) {
				p.px(x, y, c(fill));
				return;
			}
			const d = (grow: number): Array<[number, number]> => [[x - rx - grow, y], [x, y - ry - grow], [x + rx + grow, y], [x, y + ry + grow]];
			p.poly(d(1.5), c(1));
			p.poly(d(0), c(fill));
		}

		return {
			step(dt) {
				chips.update(dt, { gravity: 170, drag: 5 });
			},
			draw(p, t) {
				const tick = t / TICK;

				// ring: solid sides that open, gaps at the corners as it thins
				const k = seg(tick, 3, 18);
				if (k > 0 && k < 1) {
					const radius = 10 + 18 * outExpo(k);
					const thick = 5 * (1 - k) + 1;
					p.shade(-radius, -radius, radius, radius, (x, y) => {
						const d = Math.abs(x) + Math.abs(y);
						if (d > radius || d < radius - thick) return 0;
						if (Math.min(Math.abs(x), Math.abs(y)) < radius * 0.42 * inQuad(k)) return 0;
						if (d > radius - 1.4) return c(1);
						return c(k < 0.3 ? 4 : k < 0.65 ? 3 : 2);
					});
				}

				if (tick < 8) {
					const size = tick < 2 ? 7 + tick * 3 : 13 * (1 - seg(tick, 4, 8));
					gem(p, 0, 0, size, size * 1.15, 3);
					gem(p, 0, 0, size * 0.55, size * 0.65, 4);
				}

				for (const s of chips.alive()) {
					const left = 1 - s.age / s.life;
					const size = s.size * Math.min(1, left * 1.8);
					gem(p, s.x, s.y, size * 0.75, size, left > 0.55 ? 3 : 2);
					if (size > 2.5) p.px(s.x - 1, s.y - 1, c(4));
				}

				// the glint that rises and says "yours"
				if (tick >= 6 && tick < 35) {
					const y = -6 - 30 * outCubic(seg(tick, 6, 30));
					const arm = 13 * Math.min(1, seg(tick, 6, 11)) * (1 - inQuad(seg(tick, 18, 35)));
					const thin = arm * 0.24;
					const points = (a: number, b: number, grow: number): Array<[number, number]> => [
						[0, y - a - grow], [b + grow, y - b], [a * 0.75 + grow, y], [b + grow, y + b],
						[0, y + a + grow], [-b - grow, y + b], [-a * 0.75 - grow, y], [-b - grow, y - b],
					];
					if (arm >= 2) {
						p.poly(points(arm, thin, 1.3), c(1));
						p.poly(points(arm, thin, 0), c(3));
						p.poly(points(arm * 0.6, thin * 0.7, 0), c(4));
						p.glow(0, y, arm * 1.2, c(2), 0.5);
					} else p.px(0, y, c(4));
					for (const side of [-1, 1]) {
						const x = side * (11 + 4 * seg(tick, 10, 30));
						if (tick > 10 && tick < 28) {
							p.line(x, y + 8, x, y + 12, c(3));
							p.line(x - 2, y + 10, x + 2, y + 10, c(3));
							p.px(x, y + 10, c(4));
						}
					}
				}

				p.glow(0, 0, 14, c(2), 0.55 * Math.exp(-t / 0.09));
			},
		};
	},
});
