/**
 * Block or parry. A curved guard of light stands where the blade stopped, two
 * fans of sparks scrape off it up and down, a hexagon ripple spreads along the
 * guard's face and a tall glint rings once. Cold colours and straight edges, so
 * nobody reads it as damage.
 *
 * Contact point (0, 0): where the blade meets the guard. The defender faces
 * east, so the attack came from the east. The floor is `floor` px below.
 * Canvas 144x136 art px, for a character 56x103 px.
 * Ticks are 1/60 s: contact at 0, over at 34.
 *
 * Other colours are in `looks`.
 *
 * Recipe adapted from pixelfx src/fx/impacts/parry.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

import { at } from '../vfx/color';
import { defineEffect } from '../vfx/effect';
import type { Painter } from '../vfx/painter';
import { clamp, outCubic, outExpo, Particles, seg, TICK } from '../vfx/sim';

export default defineEffect({
	name: 'parry',
	size: { w: 144, h: 136 },
	origin: { x: 56, y: 68 },
	loop: false,
	frameTicks: 1,
	cooldownTicks: 30,
	timeline: {
		durationTicks: 34,
		impactTick: 0,
		windupTicks: 0,
		hitStopTicks: 8,
		shake: { ticks: 8, px: 2 },
		cues: [{ tick: 0, name: 'clang' }],
	},
	ramps: {
		guard: ['#101a3a', '#1e3c74', '#2c72b8', '#4cbce4', '#b0f2f6', '#ffffff'],
		spark: ['#8a3410', '#e88018', '#ffcc40', '#fff8d8'],
	},
	looks: {
		perfect: { guard: ['#3a1c04', '#7a430a', '#c07a10', '#f0b428', '#ffe680', '#ffffff'] },
		warded: { guard: ['#1a0c3a', '#3c2280', '#6c40c8', '#a878f0', '#dcc0ff', '#ffffff'] },
	},
	params: { floor: 44 },
	create(ctx) {
		const guard = ctx.ramp('guard');
		const spark = ctx.ramp('spark');
		const g = (i: number) => guard[i] ?? 0;
		const floor = ctx.params.floor ?? 44;
		const sparks = new Particles(ctx.stream('sparks'));
		const r = sparks.rng;
		for (let i = 0; i < 26; i++) {
			const up = i % 2 === 0;
			const a = up ? r.range(-1.45, -0.55) : r.range(0.45, 1.3);
			const speed = r.range(120, 340) * (up ? 1 : 0.8);
			sparks.add({ x: 1, y: up ? -3 : 3, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: r.range(0.16, 0.5) });
		}

		/** The guard: part of a circle whose rim passes through the contact point. */
		const arc = (p: Painter, radius: number, span: number, thick: number, tone: number, broken: number) => {
			const cx = 2 - radius;
			p.shade(cx, -radius, cx + radius + 1, radius, (x, y) => {
				const a = Math.atan2(y, x - cx);
				if (Math.abs(a) > span) return 0;
				const d = Math.hypot(x - cx, y);
				// flat facets: nine sides to the turn of the arc
				const facet = Math.cos(((((a / 0.34) % 1) + 1.5) % 1 - 0.5) * 0.34);
				const edge = radius * (0.985 / facet);
				const w = thick * (1 - (Math.abs(a) / span) ** 2) + 0.8;
				if (d > edge || d < edge - w) return 0;
				const part = (((a / span) * 3.5) % 1 + 1) % 1;
				if (part < broken) return 0;
				const q = (edge - d) / w;
				return g(clamp(tone - (q > 0.6 ? 2 : q > 0.3 ? 1 : 0), 0, 5));
			});
		};

		/** A hexagon outline, taller than wide. */
		const hexagon = (p: Painter, size: number, color: number, skip: number) => {
			const point = (i: number): [number, number] => {
				const a = (i / 6) * Math.PI * 2 + Math.PI / 2;
				return [Math.cos(a) * size * 0.5, Math.sin(a) * size];
			};
			for (let i = 0; i < 6; i++) {
				const [x0, y0] = point(i);
				const [x1, y1] = point(i + 1);
				const ax = x0 + (x1 - x0) * skip;
				const ay = y0 + (y1 - y0) * skip;
				const bx = x1 - (x1 - x0) * skip;
				const by = y1 - (y1 - y0) * skip;
				p.line(ax, ay, bx, by, color);
				p.line(ax + 1, ay, bx + 1, by, color);
			}
		};

		const star = (p: Painter, tall: number, wide: number, waist: number, color: number) => {
			p.poly(
				[
					[0, -tall],
					[waist, -waist],
					[wide, 0],
					[waist, waist],
					[0, tall],
					[-waist, waist],
					[-wide, 0],
					[-waist, -waist],
				],
				color,
			);
		};

		return {
			step(dt) {
				sparks.update(dt, { gravity: 480, drag: 3.6, floor, bounce: 0.45 });
			},
			draw(p, t) {
				const tick = t / TICK;

				// one ripple only: a second one made the same pixels flash again (WCAG 2.3.1)
				if (tick >= 3 && tick < 18) {
					const u = seg(tick, 3, 18);
					hexagon(p, 14 + 36 * outCubic(u), g(u < 0.3 ? 4 : u < 0.65 ? 3 : 2), seg(u, 0.35, 1) * 0.45);
				}

				if (tick < 22) {
					const u = seg(tick, 3, 22);
					const radius = 34 + 14 * outExpo(seg(tick, 0, 10));
					const span = 0.55 + 0.45 * outExpo(seg(tick, 0, 5));
					const broken = seg(tick, 9, 22) * 0.95;
					const thick = 10 * (1 - u) + 1;
					arc(p, radius + 2, span + 0.04, thick + 3, 1, broken);
					arc(p, radius, span, thick, tick < 4 ? 5 : tick < 9 ? 4 : tick < 15 ? 3 : 2, broken);
				}

				for (const s of sparks.alive()) {
					const left = 1 - s.age / s.life;
					const color = at(spark, left * 1.15);
					const tail = 0.045 * left;
					p.line(s.x - s.vx * tail, s.y - s.vy * tail, s.x, s.y, color);
					if (left > 0.55) p.line(s.x - s.vx * tail * 0.5 + 1, s.y - s.vy * tail * 0.5, s.x + 1, s.y, color);
					p.light(s.x, s.y, color, 0.6 * left);
				}

				if (tick < 3) {
					star(p, 46, 22, 4.5, g(3));
					star(p, 40, 18, 3.4, g(4));
					star(p, 30, 13, 3, g(5));
				} else if (tick < 7) {
					const u = seg(tick, 3, 7);
					star(p, 46 + 10 * u, 16 * (1 - u) + 4, 2.4 - u, g(4));
					p.line(0, -30 + 26 * u, 0, -46 - 8 * u, g(5));
					p.line(0, 30 - 26 * u, 0, 46 + 8 * u, g(5));
					p.disc(0, 0, 3.5 * (1 - u) + 1, g(5));
				}

				const fade = Math.exp(-t / 0.08) * (1 - seg(tick, 18, 26));
				if (fade > 0.03) p.glow(0, 0, 20, g(3), 0.4 * fade);
				if (tick < 3 && !ctx.reduceFlashes) p.glow(0, 0, 12, g(4), 0.35);
				p.glow(0, floor, 24, g(2), 0.22 * fade, 0.28);
			},
		};
	},
});
