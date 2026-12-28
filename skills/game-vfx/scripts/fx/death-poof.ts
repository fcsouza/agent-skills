/**
 * Death poof. A cloud bursts over the whole body and hides it, so the game can
 * remove the sprite at the `vanish` cue. The cloud splits into round puffs that
 * shrink away, stars pop around it and a small soul rises out.
 *
 * Contact point (0, 0): between the dying character's feet. Canvas 144x168 art
 * px, for a body about 56x103 px. Ticks are 1/60 s: cover at 4, over at 54.
 *
 * Ramps `cloud` (5 steps) and `soul` (4 steps). Other colours are in
 * `looks`.
 *
 * Recipe adapted from pixelfx src/fx/spawn/poof.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

import { defineEffect } from '../vfx/effect';
import type { Painter } from '../vfx/painter';
import { inQuad, outCubic, outExpo, Particles, seg, TAU, TICK } from '../vfx/sim';

export default defineEffect({
	name: 'death-poof',
	size: { w: 144, h: 168 },
	origin: { x: 72, y: 142 },
	loop: false,
	cooldownTicks: 60,
	timeline: {
		durationTicks: 54,
		impactTick: 4,
		windupTicks: 0,
		hitStopTicks: 4,
		shake: { ticks: 8, px: 1 },
		cues: [
			{ tick: 0, name: 'death' },
			{ tick: 4, name: 'vanish' },
		],
	},
	ramps: {
		cloud: ['#2e2745', '#5f5880', '#9690ad', '#cbc7da', '#f6f4fc'],
		soul: ['#2c2470', '#4f6fd6', '#7fd4f2', '#f0ffff'],
	},
	looks: {
		dust: { cloud: ['#3c2c30', '#6e5348', '#9c7e66', '#c8ab8a', '#eee0c4'] },
		poison: { cloud: ['#14301c', '#2c6134', '#4f9a3c', '#96cf52', '#e2f89a'] },
	},
	create(ctx) {
		const cloud = ctx.ramp('cloud');
		const soul = ctx.ramp('soul');
		const s = (i: number) => soul[i] ?? 0;
		const puffs = new Particles(ctx.stream('puffs'));

		const r = puffs.rng;
		// a column that covers the body from the first tick
		for (let i = 0; i < 14; i++) {
			const x = ((i % 3) - 1) * 14 + r.range(-4, 4);
			const y = -11 - (i % 5) * 20 + r.range(-4, 4);
			puffs.add({ x, y, vx: x * r.range(1.6, 3.2), vy: (y + 52) * r.range(0.8, 1.7), life: r.range(0.55, 0.82), size: r.range(15, 19) });
		}
		// a looser ring that leaves it
		for (let i = 0; i < 12; i++) {
			const a = (i / 12) * TAU + r.range(-0.2, 0.2);
			puffs.add({
				x: Math.cos(a) * 15,
				y: -50 + Math.sin(a) * 34,
				vx: Math.cos(a) * r.range(90, 150),
				vy: Math.sin(a) * r.range(80, 130),
				life: r.range(0.42, 0.75),
				size: r.range(8, 12),
			});
		}

		/** Each puff is its own lit ball, so the cloud reads as billows. */
		function bodies(p: Painter, t: number) {
			const born = 0.55 + 0.45 * outCubic(seg(t, 0, 5 * TICK));
			const live = [...puffs.alive()].map((q) => {
				const k = q.age / q.life;
				const size = q.size * born * (0.8 + 0.3 * outExpo(k * 4)) * (1 - inQuad(seg(k, 0.25, 1)));
				return { x: q.x, y: q.y, size };
			});
			// low ones in front
			live.sort((a, b) => a.y - b.y);
			for (const q of live) if (q.size >= 1) p.disc(q.x, q.y, q.size + 1.3, cloud[0] ?? 0);
			// one puff at a time, so each keeps a shaded edge against the next
			for (const q of live) {
				if (q.size < 1) continue;
				p.disc(q.x, q.y, q.size, cloud[2] ?? 0);
				p.disc(q.x - q.size * 0.12, q.y - q.size * 0.18, q.size * 0.82, cloud[3] ?? 0);
			}
			// a few highlights only: one on every puff reads as polka dots
			live.forEach((q, i) => {
				if (q.size >= 1 && (i % 4 === 0 || q.size < 7)) p.ellipse(q.x - q.size * 0.26, q.y - q.size * 0.42, q.size * 0.42, q.size * 0.24, cloud[4] ?? 0);
			});
		}

		/** A four-point star, `arm` px long. */
		function star(p: Painter, x: number, y: number, arm: number) {
			if (arm < 1.5) {
				p.px(x, y, s(2));
				return;
			}
			const thin = arm * 0.28;
			const points = (a: number, b: number): Array<[number, number]> => [
				[x, y - a], [x + b, y - b], [x + a, y], [x + b, y + b], [x, y + a], [x - b, y + b], [x - a, y], [x - b, y - b],
			];
			p.poly(points(arm + 1.5, thin + 1), s(0));
			p.poly(points(arm, thin), s(2));
			p.poly(points(arm * 0.55, thin * 0.6), s(3));
		}

		return {
			step(dt) {
				puffs.update(dt, { gravity: -26, drag: 7 });
			},
			draw(p, t) {
				const tick = t / TICK;
				bodies(p, t);

				for (const [at, x, y, arm] of [
					[6, -46, -78, 8],
					[10, 48, -60, 9],
					[14, -38, -20, 6],
					[18, 34, -102, 7],
					[24, -30, -110, 5],
				] as const) {
					if (tick < at || tick >= at + 18) continue;
					const k = seg(tick, at, at + 18);
					star(p, x * (1 + 0.12 * k), y - 6 * k, arm * Math.sin(Math.PI * Math.min(1, k * 1.15) ** 0.6));
				}

				// the soul leaves upward, a round head and a tail that wriggles
				if (tick >= 16 && tick < 52) {
					const k = seg(tick, 16, 52);
					const size = 8.5 * Math.min(1, 0.4 + k * 4) * (1 - inQuad(seg(k, 0.45, 1)));
					const x = Math.sin(k * 7) * 9;
					const y = -66 - 64 * outCubic(k);
					const tail = [1, 2, 3, 4, 5, 6].map((i) => ({
						x: x - Math.cos(k * 7) * i * 1.2 + Math.sin(i * 1.3 - tick * 0.35) * i * 1.1,
						y: y + i * size * 0.6,
						r: size * (1 - i / 7) * 0.85,
					}));
					for (const q of tail) if (q.r >= 0.8) p.disc(q.x, q.y, q.r + 1.3, s(0));
					if (size >= 1) p.disc(x, y, size + 1.3, s(0));
					for (const q of tail) if (q.r >= 0.8) p.disc(q.x, q.y, q.r, s(1));
					if (size >= 1) {
						p.disc(x, y, size, s(2));
						p.disc(x - 1, y - 1, size * 0.65, s(3));
					}
					if (size > 4) {
						p.ellipse(x - 2.5, y, 1, 2, s(0));
						p.ellipse(x + 2.5, y, 1, 2, s(0));
					}
					p.glow(x, y, 18, s(1), 0.55 * (1 - k));
				}
				p.glow(0, -52, 56, cloud[3] ?? 0, 0.3 * (1 - seg(tick, 3, 14)));
			},
		};
	},
});
