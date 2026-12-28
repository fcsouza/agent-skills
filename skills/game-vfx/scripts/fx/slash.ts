/**
 * Sword slash. A crescent whips through in 4 ticks, holds 3, then its tail
 * catches its head while the blade body tears into slivers. A cut line opens at
 * the contact point and sparks leave along the edge's path.
 *
 * Contact point (0, 0): the middle of the swing, the attacker's chest socket.
 * Facing east. Canvas 128x120 art px, for a character about 38 px tall.
 * Ticks are 1/60 s: hit at 4, over at 28.
 *
 * Ported from pixelfx src/fx/melee/sword-slash.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

import { at } from '../vfx/color';
import { defineEffect } from '../vfx/effect';
import type { Painter } from '../vfx/painter';
import { noise2 } from '../vfx/rng';
import { clamp, outExpo, Particles, seg, smooth, TAU, TICK } from '../vfx/sim';

const SQUASH = 0.72;
const TILT = -0.28;
const COS = Math.cos(TILT);
const SIN = Math.sin(TILT);
const A0 = -2.5;
const A1 = 1.05;

/** A point on the tilted ellipse the blade travels. */
const onArc = (r: number, a: number): [number, number] => {
	const x = Math.cos(a) * r;
	const y = Math.sin(a) * r * SQUASH;
	return [x * COS - y * SIN, x * SIN + y * COS];
};

export default defineEffect({
	name: 'slash',
	size: { w: 128, h: 120 },
	origin: { x: 56, y: 60 },
	loop: false,
	frameTicks: 1,
	cooldownTicks: 18,
	timeline: {
		durationTicks: 28,
		impactTick: 4,
		windupTicks: 8,
		hitStopTicks: 4,
		shake: { ticks: 8, px: 2 },
		cues: [
			{ tick: 0, name: 'swing' },
			{ tick: 4, name: 'hit' },
		],
	},
	ramps: {
		blade: ['#1c1446', '#2b2f86', '#2b63c8', '#35a0dc', '#74d6e6', '#d2f8ee', '#ffffff'],
		spark: ['#8a2c14', '#ee7420', '#ffcb47', '#fff7d2'],
	},
	create(ctx) {
		const blade = ctx.ramp('blade');
		const spark = ctx.ramp('spark');
		const sparks = new Particles(ctx.stream('sparks'));
		const chips = new Particles(ctx.stream('chips'));
		const c = (i: number) => blade[i] ?? 0;
		let burst = false;

		/** The blade's smear between two angles. `age` 0..1 cools it and tears it. */
		function crescent(p: Painter, radius: number, width: number, from: number, to: number, age: number, top: number, key: number) {
			const span = to - from;
			if (span < 0.03 || width < 0.6) return;
			const reach = radius + 2;
			p.shade(-reach, -reach, reach, reach, (x, y) => {
				const lx = x * COS + y * SIN;
				const ly = (-x * SIN + y * COS) / SQUASH;
				const r = Math.hypot(lx, ly);
				if (r > radius || r < radius - width - 1) return 0;
				let u = (Math.atan2(ly, lx) - from) % TAU;
				if (u < 0) u += TAU;
				if (u > span) return 0;
				const v = u / span;
				// thick just behind the leading edge, a needle at both ends
				const w = width * Math.sin(Math.PI * v ** 1.9) ** 0.7;
				const depth = radius - r;
				if (w < 0.7 || depth > w) return 0;
				const q = depth / w;
				// long slivers open along the path as it ages: it dies by shape
				if (age > 0.25 && noise2(u * 2.2 + 3, r * 0.55, key) < (age - 0.25) * 1.25 * (0.4 + q)) return 0;
				// a mid rim outside the white, so the edge reads on a light background
				if (depth < 1.1 && w > 2.5) return c(age < 0.3 && v > 0.6 ? 3 : 2);
				const heat = top - q * 4.2 - age * 3.4 - (1 - v) * 1.8;
				return c(clamp(Math.round(heat), 1, top));
			});
		}

		return {
			step(dt, t) {
				sparks.update(dt, { gravity: 420, drag: 5 });
				chips.update(dt, { gravity: 140, drag: 4 });
				if (burst || t < 4 * TICK - 1e-9) return;
				burst = true;
				const [ax, ay] = onArc(34, A1 - 0.3);
				const r = sparks.rng;
				for (let i = 0; i < 14; i++) {
					// forward, away from the attacker
					const a = r.range(-0.75, 0.65);
					const speed = r.range(90, 290);
					sparks.add({ x: ax, y: ay, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: r.range(0.1, 0.3) });
				}
				const h = chips.rng;
				for (let i = 0; i < 12; i++) {
					const a = h.range(A0 + 1, A1);
					const [x, y] = onArc(36, a);
					chips.add({ x, y, vx: x * h.range(0.8, 2.6), vy: y * h.range(0.8, 2.6) - 8, life: h.range(0.12, 0.34), size: h.chance(0.3) ? 2 : 1 });
				}
			},
			draw(p, t) {
				const tick = t / TICK;
				const head = A0 + (A1 - A0) * outExpo(seg(tick, 0, 5));
				const tail = A0 + (head - A0) * smooth(seg(tick, 6, 19));
				const age = seg(tick, 4, 20);
				const echoHead = A0 + 0.3 + (A1 - A0 - 0.5) * outExpo(seg(tick, 1, 6));
				const echoTail = A0 + 0.3 + (echoHead - A0 - 0.3) * smooth(seg(tick, 5, 15));

				if (tick > 0 && tick < 15) crescent(p, 26, 5 * (1 - age * 0.5), echoTail, echoHead, seg(tick, 3, 15), 4, 8);
				if (tick > 0 && tick < 21) crescent(p, 38, 13.5 * (1 - age * 0.55), tail, head, age, 6, 3);

				// the edge itself: a hairline left where the blade was, eaten from the tail
				if (tick >= 5 && tick < 24) {
					const start = A0 + 0.5 + (A1 - A0 - 0.5) * seg(tick, 9, 24);
					for (let a = start; a < A1 - 0.15; a += 0.028) {
						const [x, y] = onArc(38, a);
						if (tick > 11 && noise2(a * 6, 0, 4) < (tick - 11) / 16) continue;
						p.px(x, y, c(a > A1 - 1.1 && tick < 14 ? 4 : 2));
					}
				}

				// the cut through the target: one stroke across the blade's path, then
				// two halves sliding apart
				const cut = tick - 4;
				if (cut >= 0 && cut < 7) {
					const len = 18 + 9 * outExpo(cut / 4);
					const split = cut < 3 ? 0 : (cut - 2) * 3.5;
					const wide = cut < 3 ? 1.5 : 0.7;
					const dx = 0.93;
					const dy = -0.37;
					for (const side of [-1, 1]) {
						if (split >= len - 3) continue;
						const at = (along: number, across: number): [number, number] => [
							34 + side * dx * along - dy * across,
							10 + side * dy * along + dx * across,
						];
						const mid = (split + len) / 2;
						const blade = (grow: number): Array<[number, number]> => [
							at(split, 0),
							at(mid, wide + grow),
							at(len + grow, 0),
							at(mid, -wide - grow),
						];
						p.poly(blade(0.9), c(cut < 3 ? 2 : 1));
						p.poly(blade(0), cut < 3 ? c(6) : c(4));
						p.line(...at(split, 0), ...at(len, 0), cut < 3 ? c(6) : c(4));
					}
				}

				// a short star on the tip as the edge arrives
				const glint = tick - 2;
				if (glint >= 0 && glint < 8) {
					const [x, y] = onArc(36, head);
					const size = 7 * (1 - glint / 8) + 1.5;
					const points = Array.from({ length: 8 }, (_, i): [number, number] => {
						const a = (i / 8) * TAU + 0.4;
						const d = i % 2 === 0 ? size * (i % 4 === 0 ? 1.3 : 0.8) : 1.3;
						return [x + Math.cos(a) * d, y + Math.sin(a) * d];
					});
					p.poly(points, c(6));
				}

				for (const s of sparks.alive()) {
					const k = 1 - s.age / s.life;
					const color = at(spark, k * 1.15);
					p.line(s.x - s.vx * 0.022 * k, s.y - s.vy * 0.022 * k, s.x, s.y, color);
					p.light(s.x, s.y, color, 0.5 * k);
				}
				for (const s of chips.alive()) {
					const k = 1 - s.age / s.life;
					const color = at(blade, 0.35 + k * 0.65);
					p.px(s.x, s.y, color);
					if (s.size > 1 && k > 0.45) p.px(s.x - 1, s.y, color);
				}

				const light = 1 - seg(tick, 3, 15);
				if (tick > 0 && light > 0) {
					const [x, y] = onArc(30, head);
					p.glow(x, y, 28, c(2), 0.4 * light);
					if (cut >= 0 && cut < 5 && !ctx.reduceFlashes) p.glow(34, 10, 14, c(3), 0.4 * (1 - cut / 5));
				}
			},
		};
	},
});
