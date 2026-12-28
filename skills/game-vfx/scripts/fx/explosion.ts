/**
 * Ground explosion for combat, over in 1.5 s. A jagged flash, a shock ring that
 * breaks up, a fireball and a smoke cloud (each one body, not stacked circles),
 * rubble, sparks, embers and a scorch that shrinks away.
 *
 * Contact point (0, 0): on the ground under the blast. Canvas 176x152 art px.
 * Ticks are 1/60 s: blast at 2, over at 90.
 *
 * Ported from pixelfx src/fx/explosions/small-explosion.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

import { at, withAlpha } from '../vfx/color';
import { defineEffect } from '../vfx/effect';
import type { Painter } from '../vfx/painter';
import { hash, noise2 } from '../vfx/rng';
import { clamp, inQuad, outCubic, Particles, seg, smooth, TAU, TICK } from '../vfx/sim';

export default defineEffect({
	name: 'explosion',
	size: { w: 176, h: 152 },
	origin: { x: 88, y: 118 },
	loop: false,
	cooldownTicks: 60,
	timeline: {
		durationTicks: 90,
		impactTick: 2,
		windupTicks: 0,
		hitStopTicks: 6,
		shake: { ticks: 20, px: 3 },
		cues: [{ tick: 2, name: 'blast' }],
	},
	ramps: {
		fire: ['#2c0b18', '#6f1322', '#b7261d', '#ec5514', '#fd931a', '#ffcd3f', '#fff09c', '#fffdf0'],
		smoke: ['#3b3449', '#4c4459', '#5f566b', '#756b7f', '#8e8495'],
		stone: ['#17111a', '#3a2e3a', '#655361', '#9a858c'],
		dust: ['#3c2c30', '#594340', '#7a5e50', '#9c7e66', '#bda286'],
	},
	create(ctx) {
		const fire = ctx.ramp('fire');
		const smoke = ctx.ramp('smoke');
		const stone = ctx.ramp('stone');
		const dust = ctx.ramp('dust');
		const f = (i: number) => fire[i] ?? 0;
		const flames = new Particles(ctx.stream('fire'));
		const clouds = new Particles(ctx.stream('smoke'));
		const ground = new Particles(ctx.stream('dust'));
		const rubble = new Particles(ctx.stream('rubble'));
		const sparks = new Particles(ctx.stream('sparks'));
		const embers = new Particles(ctx.stream('embers'));
		const key = hash(ctx.seed, 77) & 0xffff;

		let r = flames.rng;
		for (let i = 0; i < 24; i++) {
			const a = i < 16 ? (i / 16) * TAU + r.range(-0.2, 0.2) : r.range(0, TAU);
			const speed = i < 16 ? r.range(80, 175) : r.range(10, 70);
			flames.add({
				x: Math.cos(a) * 5,
				y: -13 + Math.sin(a) * 4,
				vx: Math.cos(a) * speed,
				vy: Math.sin(a) * speed * 0.7 - 36,
				life: i < 16 ? r.range(0.24, 0.5) : r.range(0.42, 0.68),
				size: i < 16 ? r.range(8, 12) : r.range(11, 16),
			});
		}
		for (let i = 0; i < 5; i++) {
			flames.add({ x: r.range(-9, 9), y: -18, vx: r.range(-45, 45), vy: r.range(-230, -110), life: r.range(0.3, 0.55), size: r.range(6, 9) });
		}
		r = clouds.rng;
		for (let i = 0; i < 26; i++) {
			const a = r.range(0, TAU);
			const born = r.range(0.04, 0.3);
			const high = i < 8;
			clouds.add({
				x: Math.cos(a) * r.range(3, 20),
				y: -16 + Math.sin(a) * r.range(2, 11),
				vx: Math.cos(a) * r.range(12, high ? 40 : 75),
				vy: high ? r.range(-120, -70) : r.range(-52, -16),
				age: -born,
				life: r.range(1.05, 1.42) - born,
				size: r.range(6, 14),
			});
		}
		// a low stem that stays under the rising cloud
		r = clouds.rng;
		for (let i = 0; i < 6; i++) {
			clouds.add({ x: r.range(-10, 10), y: r.range(-10, -5), vx: r.range(-22, 22), vy: r.range(-34, -8), age: -r.range(0.12, 0.3), life: r.range(0.75, 1.05), size: r.range(7, 10) });
		}
		r = ground.rng;
		for (let i = 0; i < 18; i++) {
			const side = i % 2 === 0 ? 1 : -1;
			ground.add({ x: side * r.range(2, 16), y: r.range(-3, 0), vx: side * r.range(50, 240), vy: r.range(-18, 0), life: r.range(0.35, 0.85), size: r.range(4, 6.5) });
		}
		r = rubble.rng;
		for (let i = 0; i < 14; i++) {
			const a = -Math.PI / 2 + r.range(-1.15, 1.15);
			const speed = r.range(130, 330);
			rubble.add({ x: r.range(-8, 8), y: -3, vx: Math.cos(a) * speed * 0.42, vy: Math.sin(a) * speed, life: r.range(0.85, 1.4), size: i < 5 ? 3.4 : r.range(1.4, 2.6) });
		}
		r = sparks.rng;
		for (let i = 0; i < 46; i++) {
			const a = r.range(-Math.PI * 1.15, Math.PI * 0.15);
			const speed = r.range(110, 320);
			sparks.add({ x: 0, y: -12, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: r.range(0.14, 0.52) });
		}
		r = embers.rng;
		for (let i = 0; i < 24; i++) {
			const a = r.range(0, TAU);
			embers.add({ x: Math.cos(a) * 8, y: -14 + Math.sin(a) * 6, vx: Math.cos(a) * r.range(20, 130), vy: Math.sin(a) * r.range(20, 110) - 40, life: r.range(0.6, 1.42) });
		}

		/** Ground mark: opens with the blast, its ragged edge closes in at the end. */
		function scorch(p: Painter, tick: number, t: number) {
			const rx = 30 * outCubic(seg(tick, 1, 8)) * (1 - inQuad(seg(tick, 58, 88)));
			if (rx < 2) return;
			const ry = Math.max(1.5, rx * 0.15);
			p.shade(-rx - 3, -ry, rx + 3, ry + 2, (x, y) => {
				const d = Math.hypot(x / rx, (y - 1) / ry) + (noise2(x * 0.3, y * 0.6, key) - 0.5) * 0.55;
				if (d > 1) return 0;
				// hot cracks, cooling
				const crack = Math.abs(noise2(x * 0.22, y * 0.55, key + 5) - 0.5);
				const heat = (1 - seg(t, 0.15, 0.95)) * (1.1 - d);
				if (crack < 0.07 * heat * 2.2) return at(fire, 0.2 + heat * 0.5);
				return stone[d < 0.6 ? 0 : 1] ?? 0;
			});
		}

		/**
		 * Smoke is one field of round puffs, lit from above in close value steps.
		 * Late on, the puffs drift apart and shrink, and curled holes open along
		 * them, so it leaves as wisps instead of crumbling.
		 */
		function cloudBodies(p: Painter, t: number) {
			const field = p.field();
			const thin = smooth(seg(t, 0.55, 1.42));
			for (const s of clouds.alive()) {
				const k = s.age / s.life;
				const radius = s.size * (0.75 + 0.55 * outCubic(k)) * (1 - 0.5 * inQuad(seg(k, 0.45, 1)));
				const x = s.x * (1 + thin * 0.45) + Math.sin(t * 3 + s.seed * TAU) * thin * 4;
				const y = s.y - thin * (3 + s.seed * 12);
				p.splat(field, x, y, radius, 1 - inQuad(k) * 0.35, clamp(1 - s.age / 0.45));
			}
			for (const s of ground.alive()) {
				const k = s.age / s.life;
				const radius = s.size * (0.6 + 0.8 * outCubic(k)) * (1 - inQuad(k) * 0.55);
				p.splat(field, s.x, s.y, radius, (1 - inQuad(k)) * 0.8, -1);
				p.splat(field, s.x - 0.8 * radius, s.y + 2, radius * 0.6, (1 - inQuad(k)) * 0.6, -1);
			}
			p.shadeField(field, (d, x, y, sx, sy) => {
				if (t > 1.44) return 0;
				const rise = t * 14;
				const n = noise2(x * 0.14, (y + rise) * 0.14, key + 1);
				const edge = 0.36 + thin * 0.06 + (n - 0.5) * (0.24 + thin * 0.2);
				if (d < edge) return 0;
				const warm = field.value(sx, sy);
				// curled strands: the noise is bent sideways and stretched upward
				const bend = (noise2(y * 0.09, t * 2.4, key + 8) - 0.5) * 22;
				const strand = noise2((x + bend) * 0.16, (y + rise * 1.6) * 0.1, key + 2);
				const open = strand - thin * 0.78;
				if (warm >= -0.4 && thin > 0.05 && open < 0.02) return 0;
				// lit from above: the top of each billow is one step up, its belly one down
				const light = field.light(sx, sy) + clamp((d - field.get(sx, sy - 4)) * 1.4, -0.45, 0.55);
				const tone = light > 1 ? 4 : light > 0.48 ? 3 : light > -0.2 ? 2 : light > -0.8 ? 1 : 0;
				let color = (warm < -0.4 ? dust : smoke)[tone] ?? 0;
				// fire light from below while the blast is young
				if (warm > 0.4 && light < -0.45 && t < 0.5) color = f(light < -0.85 ? 4 : 3);
				const body = d > edge + 0.16;
				if (warm < -0.4) return withAlpha(color, body ? 0.75 - thin * 0.3 : 0.4);
				const solid = body && !(thin > 0.05 && open < 0.14);
				return withAlpha(color, solid ? 0.95 - thin * 0.5 : 0.55 - thin * 0.3);
			});
		}

		function fireBody(p: Painter, t: number) {
			const field = p.field();
			for (const s of flames.alive()) {
				const k = s.age / s.life;
				const radius = s.size * (0.6 + 0.85 * outCubic(clamp(k * 1.6))) * (1 - inQuad(k) * 0.72);
				p.splat(field, s.x, s.y, radius, 1 - k * k * 0.5, 1 - k);
			}
			p.shadeField(field, (d, x, y, sx, sy) => {
				const n = noise2(x * 0.13, (y + t * 22) * 0.13, key + 3) * 0.65 + noise2(x * 0.3, (y + t * 30) * 0.3, key + 6) * 0.35;
				const edge = 0.34 + (n - 0.5) * 1.15;
				if (d < edge) return 0;
				const heat =
					field.value(sx, sy) * 0.72 +
					Math.min(d, 1.6) * 0.2 +
					(n - 0.5) * 0.55 +
					field.light(sx, sy) * 0.18 -
					seg(t, 0.1, 0.55) * 0.1;
				let tone = Math.min(7, Math.floor(heat * 7.4));
				if (d < edge + 0.14) tone -= 2;
				return tone < 2 ? 0 : f(tone);
			});
		}

		/** The shock ring hugging the ground, breaking into arcs. `front` is the near half. */
		function shock(p: Painter, tick: number, front: boolean) {
			if (tick < 2 || tick >= 20) return;
			const k = seg(tick, 2, 20);
			const rx = 16 + 58 * outCubic(k);
			const ry = rx * 0.22;
			const thick = 4.5 * (1 - k) + 1;
			p.shade(-rx, front ? -2 : -ry - 2, rx, front ? ry : -2, (x, y) => {
				if (y >= -2 !== front) return 0;
				const d = Math.hypot(x / rx, (y + 2) / ry);
				if (d > 1 || d < 1 - thick / rx - 0.05) return 0;
				if (noise2(Math.atan2((y + 2) / ry, x / rx) * 3.2, 0, key + 4) < k * 1.05 - 0.12) return 0;
				return f(k < 0.25 ? 6 : k < 0.55 ? 5 : 3);
			});
		}

		return {
			step(dt) {
				flames.update(dt, { gravity: -70, drag: 7 });
				clouds.update(dt, { gravity: -14, drag: 3.2 });
				ground.update(dt, { drag: 5.5 });
				rubble.update(dt, { gravity: 720, drag: 1, floor: 1, bounce: 0.32 });
				sparks.update(dt, { gravity: 420, drag: 3.4, floor: 0, bounce: 0.3 });
				embers.update(dt, { gravity: -26, drag: 2.6 });
			},
			draw(p, t) {
				const tick = t / TICK;
				scorch(p, tick, t);
				shock(p, tick, false);
				cloudBodies(p, t);
				fireBody(p, t);

				shock(p, tick, true);

				// the flash: a jagged burst, then its hollow rim
				if (tick < 7 && !ctx.reduceFlashes) {
					const spikes = (radius: number, inner: number, turn: number) =>
						Array.from({ length: 22 }, (_, i): [number, number] => {
							const a = (i / 22) * TAU + turn;
							const len = i % 2 === 0 ? radius * (0.72 + (hash(ctx.seed, i) % 60) / 100) : inner;
							return [Math.cos(a) * len, -14 + Math.sin(a) * len * 0.85];
						});
					if (tick < 3) {
						p.poly(spikes(34, 17, 0.1), f(5));
						p.poly(spikes(28, 14, 0.1), f(6));
						p.poly(spikes(19, 11, 0.1), f(7));
					} else {
						const k = seg(tick, 3, 7);
						const radius = 32 + 8 * k;
						for (let i = 0; i < 11; i++) {
							const a = (i / 11) * TAU + 0.1;
							const len = radius * (0.72 + (hash(ctx.seed, i * 2) % 60) / 100);
							const from = len * (0.55 + 0.4 * k);
							p.line(Math.cos(a) * from, -14 + Math.sin(a) * from * 0.85, Math.cos(a) * len, -14 + Math.sin(a) * len * 0.85, f(k < 0.5 ? 6 : 5));
						}
					}
				}

				for (const s of rubble.alive()) {
					const left = s.life - s.age;
					const size = s.size * clamp(left / 0.25);
					if (size < 0.7) continue;
					const spin = s.rest ? s.seed * TAU : s.age * (8 + s.seed * 10);
					const points = [0, 1, 2, 3].map((i): [number, number] => {
						const a = spin + (i * TAU) / 4;
						const d = size * (i % 2 === 0 ? 1.15 : 0.85);
						return [s.x + Math.cos(a) * d, s.y - size * 0.4 + Math.sin(a) * d];
					});
					if (size < 1.3) p.px(s.x, s.y - 1, stone[2] ?? 0);
					else {
						p.poly(points, stone[1] ?? 0);
						p.px(s.x - 1, s.y - size * 0.4 - 1, stone[3] ?? 0);
						p.px(s.x, s.y - size * 0.4 - 1, stone[2] ?? 0);
						p.px(s.x, s.y - size * 0.4 + 1, stone[0] ?? 0);
					}
				}
				for (const s of sparks.alive()) {
					const k = 1 - s.age / s.life;
					const color = at(fire, 0.4 + k * 0.65);
					p.line(s.x - s.vx * 0.024, s.y - s.vy * 0.024, s.x, s.y, color);
					p.light(s.x, s.y, color, 0.45 * k);
				}
				for (const s of embers.alive()) {
					const k = 1 - s.age / s.life;
					// flicker out rather than fade
					if (k < 0.35 && hash(Math.floor(tick / 3), Math.floor(s.seed * 1e6)) % 3 === 0) continue;
					const x = s.x + Math.sin(t * 9 + s.seed * TAU) * 2;
					const color = at(fire, 0.3 + k * 0.6);
					p.px(x, s.y, color);
					if (k > 0.6) p.px(x, s.y + 1, f(2));
					p.glow(x, s.y, 3, f(3), 0.5 * k);
				}

				const burst = ctx.reduceFlashes ? 0 : Math.exp(-t / 0.05);
				p.glow(0, -16, 58, f(4), 0.55 * Math.exp(-t / 0.16) * (1 - seg(t, 0.6, 0.9)));
				if (burst > 0.03) p.glow(0, -14, 34, f(6), 0.5 * burst);
				p.glow(0, 0, 70, f(3), 0.4 * Math.exp(-t / 0.3) * (1 - seg(t, 0.7, 1.1)), 0.28);
			},
		};
	},
});
