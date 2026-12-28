/**
 * Heal. A ring opens at the feet, a hoop of light climbs the body, plus signs
 * float up beside it and one large plus pops above the head, then shrinks.
 * The face stays clear: the hoop's far half is drawn only outside the body.
 *
 * Contact point (0, 0): between the healed character's feet. Canvas 96x156 art
 * px, for a body about 56x103 px. Ticks are 1/60 s: heal at 8, over at 72.
 *
 * Ramp `light` (6 steps, dark to bright) is green. Other colours are in
 * `looks`.
 *
 * Recipe adapted from pixelfx src/fx/holy/heal.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

import { defineEffect } from '../vfx/effect';
import type { Painter } from '../vfx/painter';
import { clamp, outCubic, outExpo, Particles, seg, TAU, TICK } from '../vfx/sim';

/** Half width of the body the far half of a ring must not cross. */
const BODY = 21;

export default defineEffect({
	name: 'heal',
	size: { w: 96, h: 156 },
	origin: { x: 48, y: 142 },
	loop: false,
	cooldownTicks: 60,
	timeline: {
		durationTicks: 72,
		impactTick: 8,
		windupTicks: 0,
		hitStopTicks: 0,
		shake: null,
		cues: [
			{ tick: 0, name: 'cast' },
			{ tick: 8, name: 'heal' },
		],
	},
	ramps: {
		light: ['#0b3328', '#11673c', '#22a34a', '#63d957', '#c2f57c', '#f7ffe0'],
	},
	looks: {
		gold: { light: ['#4a2408', '#8a5010', '#d9901c', '#ffc23c', '#ffe58a', '#fffbe6'] },
		blue: { light: ['#0c1d4a', '#173f94', '#2a74d8', '#49b6f0', '#9fe6ff', '#f0fdff'] },
	},
	create(ctx) {
		const ramp = ctx.ramp('light');
		const c = (i: number) => ramp[i] ?? 0;
		const motes = new Particles(ctx.stream('motes'));
		const dust = new Particles(ctx.stream('dust'));

		let r = motes.rng;
		for (let i = 0; i < 9; i++) {
			const side = i % 2 === 0 ? 1 : -1;
			const born = 0.1 + i * 0.055 + r.range(0, 0.03);
			motes.add({
				x: side * r.range(22, 36),
				y: r.range(-70, -8),
				vy: r.range(-48, -30),
				age: -born,
				life: r.range(0.5, 0.68),
				size: i < 4 ? 5 : r.range(3, 4),
			});
		}
		r = dust.rng;
		for (let i = 0; i < 26; i++) {
			const side = r.sign();
			dust.add({
				x: side * r.range(10, 36),
				y: r.range(-90, 0),
				vy: r.range(-60, -18),
				age: -r.range(0.08, 0.7),
				life: r.range(0.25, 0.5),
			});
		}

		/** A plus sign with a dark rim and a bright top left edge. `arm` is half its length. */
		function plus(p: Painter, x: number, y: number, arm: number, fill: number) {
			if (arm < 2) {
				p.line(x - 1, y, x + 1, y, c(3));
				p.line(x, y - 1, x, y + 1, c(3));
				p.px(x, y, c(5));
				return;
			}
			const cx = Math.round(x);
			const cy = Math.round(y);
			const a = Math.round(arm);
			const half = Math.max(0.5, Math.round(a * 0.36) + 0.5);
			const inside = (dx: number, dy: number, grow: number) =>
				(Math.abs(dx) <= half + grow && Math.abs(dy) <= a + 0.5 + grow) ||
				(Math.abs(dy) <= half + grow && Math.abs(dx) <= a + 0.5 + grow);
			p.shade(cx - a - 2, cy - a - 2, cx + a + 3, cy + a + 3, (px, py) => {
				const dx = px - cx - 0.5;
				const dy = py - cy - 0.5;
				if (inside(dx, dy, 0)) return inside(dx - 1, dy - 1, 0) ? (inside(dx - 2, dy - 2, 0) ? c(fill) : c(4)) : c(5);
				return inside(dx, dy, 1) ? c(1) : 0;
			});
			p.glow(cx, cy, a * 2.2, c(3), 0.35);
		}

		/** A flat ring at height `y`. Its far half is hidden behind the body. */
		function hoop(p: Painter, y: number, rx: number, ry: number, thick: number, tone: number, gap: number) {
			p.shade(-rx - 1, y - ry - 1, rx + 1, y + ry + thick + 1, (x, py) => {
				const near = py >= y;
				if (!near && Math.abs(x) < BODY) return 0;
				// never across the face
				if (py > -94 && py < -70 && Math.abs(x) < 14) return 0;
				const e = (x / rx) ** 2;
				if (e >= 1) return 0;
				const edge = ry * Math.sqrt(1 - e);
				const off = near ? py - (y + edge) : py - (y - edge);
				const width = near ? thick : 1;
				if (off < -width / 2 || off >= width / 2 + 0.01) return 0;
				// breaks into arcs as it dies
				if (gap > 0 && Math.abs(Math.sin(Math.atan2((py - y) / ry, x / rx) * 4 + 1)) < gap) return 0;
				return c(near && off < 0 && thick > 1.5 ? tone + 1 : near ? tone : tone - 1);
			});
		}

		return {
			step(dt) {
				motes.update(dt, { drag: 0.8 });
				dust.update(dt, { drag: 0.6 });
			},
			draw(p, t) {
				const tick = t / TICK;

				const open = 8 + 30 * outExpo(seg(tick, 0, 16));
				const fade = seg(tick, 30, 56);
				if (fade < 1) hoop(p, 0, open, open * 0.24, 3 - 2 * fade, fade < 0.5 ? 3 : 2, fade * 0.98);
				p.glow(0, 0, 46, c(3), 0.55 * outCubic(seg(tick, 0, 8)) * (1 - seg(tick, 34, 62)), 0.3);

				// the climbing hoop, with two thinner echoes under it
				for (let i = 2; i >= 0; i--) {
					const k = seg(tick, 6 + i * 4, 38 + i * 4);
					if (k <= 0 || k >= 1) continue;
					const y = -104 * (k * 0.55 + outCubic(k) * 0.45);
					const thick = Math.max(1, (4 - i * 1.3) * (1 - clamp((k - 0.65) / 0.35) * 0.7));
					hoop(p, y, 31 - 7 * k, 7 - 2 * k, thick, 4 - i, clamp((k - 0.7) / 0.3) * 0.95);
					if (i === 0) p.glow(0, y, 34, c(3), 0.25 * (1 - k), 0.35);
				}

				for (const s of dust.alive()) {
					const k = s.age / s.life;
					p.px(s.x, s.y, c(k < 0.5 ? 4 : 3));
					if (k < 0.45) p.px(s.x, s.y + 1, c(2));
				}
				for (const s of motes.alive()) {
					const k = s.age / s.life;
					const arm = s.size * Math.min(1, outExpo(k * 3)) * (1 - clamp((k - 0.6) / 0.4));
					plus(p, s.x, s.y, arm, 3);
				}

				// the large plus above the head: overshoot, rest, shrink
				if (tick >= 22 && tick < 68) {
					const grow = seg(tick, 22, 28);
					const arm = 10 * outCubic(grow) + 3 * Math.sin(Math.PI * seg(tick, 25, 34)) - 11 * seg(tick, 52, 68) ** 2;
					const y = -117 - 6 * outCubic(seg(tick, 28, 68));
					if (arm >= 1) plus(p, 0, y, arm, tick < 31 ? 4 : 3);
					if (tick >= 28 && tick < 42) {
						const d = 13 + 9 * outCubic(seg(tick, 28, 42));
						for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
							const len = 4 * (1 - seg(tick, 28, 42));
							p.line(dx * d * 0.72, y + dy * d * 0.55, dx * (d + len) * 0.72, y + dy * (d + len) * 0.55, c(4));
						}
					}
				}

				// sparkles that orbit up the legs right at the heal
				if (tick >= 8 && tick < 40) {
					for (let i = 0; i < 4; i++) {
						const k = seg(tick, 8, 40);
						const a = (i / 4) * TAU + k * TAU * 1.3;
						if (Math.sin(a) < 0) continue;
						const x = Math.cos(a) * 24;
						const y = -8 - 55 * k + Math.sin(a) * 6;
						p.px(x, y, c(5));
						p.px(x - Math.sign(Math.cos(a + 1.57)) * 1, y + 1, c(3));
					}
				}
			},
		};
	},
});
