/**
 * The critical hit. Lines rush in for 2 ticks, then a jagged burst with two
 * crossed blades of light, one negative frame (dark heart, white teeth), and
 * the burst breaks into teeth that fly out. A tall ring marks the plane the
 * blow went through; sparks and spinning shards carry on forward.
 *
 * Contact point (0, 0): where the blow lands. The floor is `floor` px below.
 * Facing east. Canvas 176x144 art px, for a character 56x103 px.
 * Ticks are 1/60 s: hit at 2, over at 44.
 *
 * Other colours are in `looks`.
 *
 * Recipe adapted from pixelfx src/fx/impacts/crit-hit.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

import { at } from '../vfx/color';
import { defineEffect } from '../vfx/effect';
import type { Painter } from '../vfx/painter';
import { clamp, outCubic, outExpo, Particles, seg, TAU, TICK } from '../vfx/sim';

export default defineEffect({
	name: 'crit-hit',
	size: { w: 176, h: 144 },
	origin: { x: 72, y: 72 },
	loop: false,
	frameTicks: 1,
	cooldownTicks: 30,
	timeline: {
		durationTicks: 44,
		impactTick: 2,
		windupTicks: 2,
		hitStopTicks: 10,
		shake: { ticks: 16, px: 3 },
		cues: [{ tick: 2, name: 'hit' }],
	},
	ramps: {
		hot: ['#2a0620', '#6e0c38', '#c01a3c', '#f4502a', '#ffa81e', '#ffe45a', '#ffffff'],
	},
	looks: {
		void: { hot: ['#14062e', '#35127a', '#6a22c8', '#b23cf0', '#f07ae8', '#ffd0f4', '#ffffff'] },
		jade: { hot: ['#04241f', '#0a4f3f', '#118a5c', '#2cc46c', '#9cee6a', '#e8ffb0', '#ffffff'] },
	},
	params: { floor: 40 },
	create(ctx) {
		const hot = ctx.ramp('hot');
		const c = (i: number) => hot[i] ?? 0;
		const floor = ctx.params.floor ?? 40;
		const sparks = new Particles(ctx.stream('sparks'));
		const shards = new Particles(ctx.stream('shards'));
		const shape = ctx.stream('shape');

		const teeth = Array.from({ length: 11 }, (_, i) => ({
			a: (i / 11) * TAU + shape.range(-0.16, 0.16),
			// longer toward the blow
			len: (i % 2 === 0 ? shape.range(28, 38) : shape.range(19, 26)) * (1 + 0.28 * Math.max(0, Math.cos((i / 11) * TAU))),
			half: shape.range(0.16, 0.26),
		}));
		const blades = [
			{ a: shape.range(-0.62, -0.5), len: 66, half: 4.6 },
			{ a: shape.range(0.72, 0.88), len: 48, half: 3.4 },
		];

		const r = sparks.rng;
		for (let i = 0; i < 22; i++) {
			const a = r.range(-1.0, 0.75);
			const speed = r.range(150, 390);
			sparks.add({ x: 4, y: 0, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 30, life: r.range(0.18, 0.5) });
		}
		const h = shards.rng;
		for (let i = 0; i < 10; i++) {
			const a = h.range(-2.2, 0.5);
			const speed = h.range(90, 230);
			shards.add({ x: 0, y: 0, vx: Math.cos(a) * speed + 30, vy: Math.sin(a) * speed - 50, life: h.range(0.4, 0.68), size: i < 4 ? 4.5 : 3 });
		}

		const burst = (p: Painter, scale: number, waist: number, color: number, grow = 0) => {
			const points: Array<[number, number]> = [];
			for (const t of teeth) {
				const len = t.len * scale + grow;
				points.push([Math.cos(t.a - 0.29) * (waist + grow), Math.sin(t.a - 0.29) * (waist + grow)]);
				points.push([Math.cos(t.a) * len, Math.sin(t.a) * len]);
			}
			p.poly(points, color);
		};

		/** A thin diamond through the contact point; `gap` opens it in the middle. */
		const blade = (p: Painter, a: number, len: number, half: number, color: number, gap = 0) => {
			const cos = Math.cos(a);
			const sin = Math.sin(a);
			for (const side of [-1, 1]) {
				if (gap >= len - 2) continue;
				const mid = gap + (len - gap) * 0.3;
				p.poly(
					[
						[cos * gap * side, sin * gap * side],
						[cos * mid * side - sin * half, sin * mid * side + cos * half],
						[cos * len * side, sin * len * side],
						[cos * mid * side + sin * half, sin * mid * side - cos * half],
					],
					color,
				);
			}
		};

		return {
			step(dt) {
				if (sparks.list.length === 0 && shards.list.length === 0) return;
				sparks.update(dt, { gravity: 520, drag: 4.2, floor, bounce: 0.4 });
				shards.update(dt, { gravity: 620, drag: 1.4, floor, bounce: 0.3 });
			},
			draw(p, t) {
				const tick = t / TICK;

				// the rush before the hit
				if (tick < 2) {
					for (let i = 0; i < 7; i++) {
						const a = (i / 7) * TAU + 0.35;
						const far = 44 - tick * 14 - (i % 3) * 4;
						const near = far - 16;
						p.line(Math.cos(a) * far, Math.sin(a) * far, Math.cos(a) * near, Math.sin(a) * near, (u) => c(u > 0.5 ? 5 : 3));
					}
					p.disc(0, 0, 2 + tick, c(6));
					return;
				}
				const k = tick - 2;

				// the pressure of the blow: two tall brackets that open and thin out
				if (k >= 3 && k < 15) {
					const u = seg(k, 3, 15);
					const ry = 22 + 34 * outCubic(u);
					const rx = ry * 0.62;
					const thick = 3.6 * (1 - u) + 1;
					p.shade(-rx, -ry, rx, ry, (x, y) => {
						if (Math.abs(y) > ry * (0.72 - u * 0.4)) return 0;
						// an inner ellipse, so the band keeps one width
						if (Math.hypot(x / rx, y / ry) > 1 || Math.hypot(x / (rx - thick), y / ry) < 1) return 0;
						return c(u < 0.25 ? 5 : u < 0.6 ? 4 : 2);
					});
				}

				for (const s of shards.alive()) {
					const left = 1 - s.age / s.life;
					const size = s.size * clamp(left * 2.2);
					const spin = s.seed * TAU + s.age * (9 + s.seed * 9);
					const tri = [0, 2.5, 3.9].map((a, i): [number, number] => [
						s.x + Math.cos(spin + a) * size * (i === 0 ? 1.7 : 1),
						s.y + Math.sin(spin + a) * size * (i === 0 ? 1.7 : 1),
					]);
					if (size < 1.2) p.px(s.x, s.y, c(3));
					else {
						p.poly(tri, c(left > 0.6 ? 4 : 2));
						p.line(...(tri[0] ?? [0, 0]), ...(tri[1] ?? [0, 0]), c(left > 0.6 ? 6 : 3));
					}
				}
				for (const s of sparks.alive()) {
					const left = 1 - s.age / s.life;
					const color = at(hot, 0.35 + left * 0.7);
					const tail = 0.05 * left;
					p.line(s.x - s.vx * tail, s.y - s.vy * tail, s.x, s.y, (u) => (u > 0.55 ? color : at(hot, 0.2 + left * 0.45)));
					p.light(s.x, s.y, color, 0.55 * left);
				}

				if (k < 3) {
					const grow = k < 1 ? 0.82 : 1;
					for (const b of blades) {
						blade(p, b.a, b.len * grow, b.half + 1.4, c(2));
						blade(p, b.a, b.len * grow, b.half, c(5));
					}
					burst(p, grow, 11, c(1), 3);
					burst(p, grow, 11, c(3));
					burst(p, grow * 0.76, 9, c(5));
					burst(p, grow * 0.5, 7, c(6));
					for (const b of blades) blade(p, b.a, b.len * grow * 0.86, b.half * 0.4, c(6));
				} else if (k < 5 && !ctx.reduceFlashes) {
					// the negative frame: a dark heart inside white teeth
					burst(p, 1.12, 9, c(2), 2);
					burst(p, 1.12, 9, c(6));
					burst(p, 0.66, 8, c(0));
					p.disc(0, 0, 4, c(6));
					for (const b of blades) {
						blade(p, b.a, b.len * 1.08 + 1, b.half * 0.7 + 1.2, c(2), 7);
						blade(p, b.a, b.len * 1.08, b.half * 0.7, c(6), 8);
					}
				} else {
					// teeth leave the centre and wear away
					const u = seg(k, 5, 14);
					if (u < 1) {
						for (const tooth of teeth) {
							const to = tooth.len * (1.1 + 0.35 * outExpo(u));
							const from = to - tooth.len * 0.6 * (1 - u);
							const half = 4.2 * (1 - u);
							if (half < 0.5) continue;
							const cos = Math.cos(tooth.a);
							const sin = Math.sin(tooth.a);
							const point = (grow: number): Array<[number, number]> => [
								[cos * (to + grow), sin * (to + grow)],
								[cos * (from - grow) - sin * (half + grow), sin * (from - grow) + cos * (half + grow)],
								[cos * (from - grow) + sin * (half + grow), sin * (from - grow) - cos * (half + grow)],
							];
							p.poly(point(1.2), c(u < 0.65 ? 2 : 1));
							p.poly(point(0), c(u < 0.3 ? 5 : u < 0.65 ? 4 : 2));
						}
					}
					// the two cuts stay a moment, parting from the middle
					const v = seg(k, 5, 20);
					if (v < 1) {
						for (const b of blades) {
							const gap = 8 + (b.len - 8) * outCubic(v);
							const len = b.len * (1.08 + v * 0.06);
							const half = b.half * 0.7 * (1 - v) + 0.5;
							blade(p, b.a, len + 1, half + 1.2, c(v < 0.6 ? 2 : 1), gap);
							blade(p, b.a, len, half, c(v < 0.25 ? 6 : v < 0.6 ? 4 : 2), gap);
						}
					}
				}

				const fade = Math.exp(-(t - 2 * TICK) / 0.07);
				if (fade > 0.03) p.glow(0, 0, 34, c(3), 0.5 * fade);
				if (k < 3 && !ctx.reduceFlashes) p.glow(0, 0, 16, c(5), 0.35);
				p.glow(0, floor, 34, c(2), 0.35 * fade, 0.28);
			},
		};
	},
});
