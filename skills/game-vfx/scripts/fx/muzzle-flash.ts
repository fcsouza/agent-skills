/**
 * Muzzle flash. One hot tongue along the barrel with two short side vents, gone
 * in 8 ticks; a brass casing flips back to the floor and a few puffs of smoke
 * roll off the muzzle.
 *
 * Contact point (0, 0): the muzzle socket, barrel pointing east (rotate with
 * `angle` for other aims). The floor is `floor` px below. Canvas 144x96 art px,
 * for a character 56x103 px. Ticks are 1/60 s: shot at 0, over at 36.
 *
 * Other colours are in `looks`.
 *
 * Recipe adapted from pixelfx src/fx/projectiles/muzzle-pistol.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

import { withAlpha } from '../vfx/color';
import { defineEffect } from '../vfx/effect';
import type { Painter } from '../vfx/painter';
import { inQuad, outCubic, outExpo, Particles, seg, TICK } from '../vfx/sim';

/** Where the casing leaves, along the barrel from the muzzle. */
const BREECH = { x: -10, y: -3 };

export default defineEffect({
	name: 'muzzle-flash',
	size: { w: 144, h: 96 },
	origin: { x: 52, y: 44 },
	loop: false,
	frameTicks: 1,
	cooldownTicks: 16,
	timeline: {
		durationTicks: 36,
		impactTick: 0,
		windupTicks: 0,
		hitStopTicks: 0,
		shake: { ticks: 5, px: 1 },
		cues: [{ tick: 0, name: 'shot' }],
	},
	ramps: {
		fire: ['#4a1008', '#9a2a0c', '#dc5a10', '#fa9a1c', '#ffd248', '#fff2b4', '#ffffff'],
		smoke: ['#4e4a5c', '#6c6878', '#8e8a96', '#b4b0b8'],
		brass: ['#6a3c10', '#c8901c', '#ffe080'],
	},
	looks: {
		plasma: { fire: ['#0a1a4a', '#10408c', '#1a86cc', '#34c8e4', '#96f2ee', '#e4ffff', '#ffffff'] },
		toxic: { fire: ['#14260a', '#2c5a10', '#5a9a14', '#98d422', '#d8f658', '#f8ffc0', '#ffffff'] },
	},
	params: { floor: 38, casing: 1 },
	create(ctx) {
		const fire = ctx.ramp('fire');
		const smoke = ctx.ramp('smoke');
		const brass = ctx.ramp('brass');
		const f = (i: number) => fire[i] ?? 0;
		const floor = ctx.params.floor ?? 38;
		const sparks = new Particles(ctx.stream('sparks'));
		const casing = new Particles(ctx.stream('casing'));
		const shape = ctx.stream('shape');
		const length = shape.range(42, 50);
		const lean = shape.range(-0.07, 0.07);
		const vents = [-1, 1].map((side) => ({ a: side * shape.range(0.85, 1.15), len: shape.range(15, 22) }));

		const puffs = [0, 1, 2, 3, 4].map((i) => ({
			from: 4 + i * 1.6,
			x: 16 - i * 3.5,
			r: shape.range(3.4, 5.2),
			rise: shape.range(12, 24),
			drift: shape.range(4, 12),
		}));

		const r = sparks.rng;
		for (let i = 0; i < 9; i++) {
			const a = r.range(-0.4, 0.4);
			const speed = r.range(170, 420);
			sparks.add({ x: 8, y: 0, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: r.range(0.08, 0.24) });
		}
		if ((ctx.params.casing ?? 1) > 0) {
			const h = casing.rng;
			casing.add({ ...BREECH, vx: h.range(-75, -45), vy: h.range(-150, -115), life: 0.55 });
		}

		/** A flame tongue from the muzzle along `a`: fat near the root, ragged, pointed. */
		const tongue = (p: Painter, a: number, from: number, to: number, half: number, color: number) => {
			if (to - from < 2 || half < 0.5) return;
			const cos = Math.cos(a);
			const sin = Math.sin(a);
			const at = (d: number, side: number): [number, number] => [cos * d - sin * side, sin * d + cos * side];
			const run = to - from;
			p.poly(
				[
					at(from, 1.5),
					at(from + run * 0.2, half),
					at(from + run * 0.34, half * 0.55),
					at(from + run * 0.5, half * 0.82),
					at(from + run * 0.66, half * 0.34),
					at(to, 0),
					at(from + run * 0.58, -half * 0.42),
					at(from + run * 0.44, -half * 0.9),
					at(from + run * 0.3, -half * 0.55),
					at(from + run * 0.18, -half),
					at(from, -1.5),
				],
				color,
			);
		};

		return {
			step(dt) {
				sparks.update(dt, { gravity: 200, drag: 9 });
				casing.update(dt, { gravity: 700, drag: 0.3, floor, bounce: 0.45 });
			},
			draw(p, t) {
				const tick = t / TICK;

				// a few soft puffs roll off the hot muzzle, climb, shrink and let go
				for (const puff of puffs) {
					const u = seg(tick, puff.from, puff.from + 24);
					if (u <= 0 || u >= 1) continue;
					// It leaves from the barrel, wherever that points, and climbs the screen.
					const [climbX, climbY] = p.upright(puff.drift * outCubic(u), -puff.rise * outCubic(u));
					const x = puff.x + climbX;
					const y = -2 + climbY;
					const radius = puff.r * Math.min(1, 0.45 + u * 2.2) * (1 - inQuad(u));
					if (radius < 0.8) continue;
					p.disc(x, y, radius, withAlpha(smoke[u < 0.5 ? 1 : 0] ?? 0, 0.85));
					if (radius > 1.6) p.disc(x - radius * 0.25, y - radius * 0.3, radius * 0.62, withAlpha(smoke[u < 0.4 ? 3 : 2] ?? 0, 0.85));
				}

				if (tick < 3) {
					const len = length * (tick < 1 ? 0.85 : 1);
					for (const v of vents) tongue(p, v.a, 0, v.len, 5, f(2));
					tongue(p, lean, 0, len + 3, 12.5, f(1));
					tongue(p, lean, 0, len, 11, f(3));
					for (const v of vents) tongue(p, v.a, 0, v.len * 0.7, 2.6, f(4));
					tongue(p, lean, 0, len * 0.76, 8, f(4));
					tongue(p, lean, 0, len * 0.54, 5.5, f(5));
					tongue(p, lean, 0, len * 0.34, 3.5, f(6));
					p.disc(2, 0, 5, f(6));
					// the short stub behind
					p.poly([[0, -4], [-9, 0], [0, 4]], f(4));
				} else if (tick < 8) {
					// the tongue lets go of the barrel and thins as it flies
					const u = seg(tick, 3, 8);
					const from = 4 + 30 * outExpo(u);
					tongue(p, lean, from, length + 4 + 8 * u, 7.5 * (1 - u) + 1, f(u < 0.45 ? 3 : 2));
					tongue(p, lean, from + 3, length + 4 * u, 4 * (1 - u), f(u < 0.45 ? 5 : 4));
					if (u < 0.45) tongue(p, lean, 0, 14 * (1 - u * 2), 4 * (1 - u), f(4));
				}

				for (const q of sparks.alive()) {
					const left = 1 - q.age / q.life;
					const color = f(left > 0.6 ? 5 : left > 0.3 ? 3 : 2);
					p.line(q.x - q.vx * 0.026 * left, q.y - q.vy * 0.026 * left, q.x, q.y, color);
					p.light(q.x, q.y, color, 0.5 * left);
				}

				for (const q of casing.alive()) {
					if (q.life - q.age < 0.1 && Math.floor(tick / 2) % 2 === 0) continue;
					const turn = q.rest ? 0 : Math.floor(q.age * 24) % 4;
					const [dx, dy] = [[1, 0], [1, 1], [0, 1], [1, -1]][turn] ?? [1, 0];
					// It leaves the gun where the breech is, then falls down the screen.
					const at = (x: number, y: number): [number, number] => {
						const [fallX, fallY] = p.upright(q.x + x - BREECH.x, q.y + y - BREECH.y);
						return [BREECH.x + fallX, BREECH.y + fallY];
					};
					const front = at((dx ?? 0) * 1.5, (dy ?? 0) * 1.5);
					const back = at((dx ?? 0) * -1.5, (dy ?? 0) * -1.5);
					p.line(...back, ...front, brass[1] ?? 0);
					p.px(...front, brass[2] ?? 0);
					p.px(...at((dx ?? 0) * -1.5, (dy ?? 0) * -1.5 + 1), brass[0] ?? 0);
				}

				const fade = Math.exp(-t / 0.05);
				if (fade > 0.03) p.glow(12, 0, 20, f(3), 0.45 * fade);
				if (tick < 2 && !ctx.reduceFlashes) p.glow(4, 0, 9, f(5), 0.3);
			},
		};
	},
});
