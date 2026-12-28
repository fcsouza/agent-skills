/**
 * The everyday hit. A lopsided four-point star, long along the blow, shrinks to a
 * needle that flies on. A ring breaks into three arcs, sparks spray forward and
 * chips bounce on the floor.
 *
 * Contact point (0, 0): where the blow lands. The floor is `floor` px below.
 * Facing east. Canvas 112x88 art px. Ticks are 1/60 s: hit at 0, over at 26.
 *
 * Ported from pixelfx src/fx/impacts/hit-spark.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

import { at } from '../vfx/color';
import { defineEffect } from '../vfx/effect';
import type { Painter } from '../vfx/painter';
import { clamp, outCubic, Particles, seg, TAU, TICK } from '../vfx/sim';

export default defineEffect({
	name: 'hit-spark',
	size: { w: 112, h: 88 },
	origin: { x: 44, y: 48 },
	loop: false,
	frameTicks: 1,
	cooldownTicks: 8,
	timeline: {
		durationTicks: 26,
		impactTick: 0,
		windupTicks: 0,
		hitStopTicks: 3,
		shake: { ticks: 6, px: 1 },
		cues: [{ tick: 0, name: 'hit' }],
	},
	ramps: {
		hot: ['#3d0f22', '#8c1c30', '#d63a20', '#fa831c', '#ffd23c', '#fff1a6', '#ffffff'],
	},
	params: { floor: 24 },
	create(ctx) {
		const hot = ctx.ramp('hot');
		const c = (i: number) => hot[i] ?? 0;
		const floor = ctx.params.floor ?? 24;
		const sparks = new Particles(ctx.stream('sparks'));
		const chips = new Particles(ctx.stream('chips'));
		const shape = ctx.stream('shape');
		const tilt = shape.range(-0.14, 0.04);
		const arms = [
			{ a: tilt, len: shape.range(30, 36) },
			{ a: tilt + Math.PI / 2 + 0.1, len: shape.range(9, 13) },
			{ a: tilt + Math.PI, len: shape.range(10, 13) },
			{ a: tilt - Math.PI / 2 + 0.1, len: shape.range(16, 20) },
		];
		const gaps = shape.range(0, TAU);

		const r = sparks.rng;
		for (let i = 0; i < 12; i++) {
			const a = tilt + r.range(-0.75, 0.6) - 0.1;
			const speed = r.range(110, 330);
			sparks.add({ x: 2, y: 0, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 30, life: r.range(0.14, 0.38) });
		}
		const h = chips.rng;
		for (let i = 0; i < 7; i++) {
			const a = h.range(-2.3, 0.5);
			const speed = h.range(60, 160);
			chips.add({ x: 0, y: 0, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 30, life: h.range(0.26, 0.42), size: i < 3 ? 2 : 1 });
		}

		/** The star: four points with a pinched waist between them. */
		function star(p: Painter, scale: number, waist: number, color: number, grow = 0) {
			const points: Array<[number, number]> = [];
			arms.forEach((arm, i) => {
				const next = arms[(i + 1) % arms.length] ?? arm;
				const len = arm.len * scale + grow;
				points.push([Math.cos(arm.a) * len, Math.sin(arm.a) * len]);
				let between = (next.a - arm.a) % TAU;
				if (between < 0) between += TAU;
				const mid = arm.a + between / 2;
				points.push([Math.cos(mid) * (waist + grow), Math.sin(mid) * (waist + grow)]);
			});
			p.poly(points, color);
		}

		return {
			step(dt) {
				sparks.update(dt, { gravity: 560, drag: 4, floor, bounce: 0.4 });
				chips.update(dt, { gravity: 640, drag: 1, floor, bounce: 0.35 });
			},
			draw(p, t) {
				const tick = t / TICK;

				// ring: opens fast, breaks into three arcs that shorten
				if (tick >= 3 && tick < 10) {
					const k = seg(tick, 3, 10);
					const radius = 6 + 11 * outCubic(k);
					const thick = k < 0.3 ? 2 : 1.1;
					const keep = 0.7 * (1 - k);
					p.shade(-radius, -radius, radius, radius, (x, y) => {
						const d = Math.hypot(x, y);
						if (d > radius || d < radius - thick) return 0;
						const part = ((((Math.atan2(y, x) - gaps) / TAU) * 3) % 1 + 1) % 1;
						return part > keep ? 0 : c(clamp(Math.round(5 - k * 4), 2, 5));
					});
				}

				for (const s of chips.alive()) {
					const k = 1 - s.age / s.life;
					const color = at(hot, 0.2 + k * 0.6);
					p.px(s.x, s.y, color);
					if (s.size > 1) {
						p.px(s.x + 1, s.y, color);
						p.px(s.x, s.y + 1, c(1));
					}
				}
				for (const s of sparks.alive()) {
					const k = 1 - s.age / s.life;
					const color = at(hot, 0.3 + k * 0.75);
					const tail = 0.042 * k;
					p.line(s.x - s.vx * tail, s.y - s.vy * tail, s.x, s.y, (u) => (u > 0.6 ? color : at(hot, 0.2 + k * 0.5)));
					p.light(s.x, s.y, color, 0.6 * k);
				}

				if (tick < 2) {
					star(p, 1, 4.5, c(2), 1.4);
					star(p, 1, 4.5, c(4));
					star(p, 0.72, 3.4, c(5));
					star(p, 0.45, 2.6, c(6));
				} else if (tick < 4) {
					star(p, 1.14, 2.4, c(2), 1);
					star(p, 1.14, 2.4, c(4));
					star(p, 0.55, 2.4, c(6));
				} else if (tick < 8) {
					// only the needle along the blow is left, leaving its root
					const arm = arms[0];
					if (!arm) return;
					const k = seg(tick, 4, 8);
					const from = arm.len * (0.3 + 0.7 * k);
					const to = arm.len * (1.25 + 0.15 * k);
					const cos = Math.cos(arm.a);
					const sin = Math.sin(arm.a);
					const mid = from + (to - from) * 0.65;
					const half = 1.9 * (1 - k) + 0.5;
					p.poly(
						[
							[cos * from, sin * from],
							[cos * mid - sin * half, sin * mid + cos * half],
							[cos * to, sin * to],
							[cos * mid + sin * half, sin * mid - cos * half],
						],
						c(k < 0.5 ? 4 : 3),
					);
					p.line(cos * mid, sin * mid, cos * to, sin * to, c(k < 0.5 ? 6 : 4));
				}

				const pop = Math.exp(-t / 0.045);
				if (pop > 0.02) p.glow(2, 0, 24, c(3), 0.5 * pop);
				if (tick < 4 && !ctx.reduceFlashes) p.glow(2, 0, 9, c(5), 0.35);
				p.glow(0, floor, 22, c(2), 0.3 * Math.exp(-t / 0.09) * (1 - seg(tick, 14, 22)), 0.3);
			},
		};
	},
});
