/**
 * Spawn beam. A circle of marks opens on the floor, a thread of light drops,
 * then a column slams down over the spot. The game shows the sprite at the
 * `appear` cue, inside the column, and the column thins and lifts off it.
 *
 * Contact point (0, 0): between the arriving character's feet. Canvas 128x184
 * art px, for a body about 56x103 px. Ticks are 1/60 s: slam at 14, appear at
 * 22, over at 72.
 *
 * Ramp `beam` (6 steps, dark to bright) is cyan. Other colours are in
 * `looks`.
 *
 * Recipe adapted from pixelfx src/fx/spawn/respawn-beam.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

import { defineEffect } from '../vfx/effect';
import type { Painter } from '../vfx/painter';
import { hash, hash01 } from '../vfx/rng';
import { inQuad, outCubic, outExpo, Particles, seg, TAU, TICK } from '../vfx/sim';

const TOP = -154;
const HALF = 27;

export default defineEffect({
	name: 'spawn-beam',
	size: { w: 128, h: 184 },
	origin: { x: 64, y: 162 },
	loop: false,
	cooldownTicks: 60,
	timeline: {
		durationTicks: 72,
		impactTick: 14,
		windupTicks: 0,
		hitStopTicks: 0,
		shake: { ticks: 12, px: 2 },
		cues: [
			{ tick: 0, name: 'open' },
			{ tick: 14, name: 'slam' },
			{ tick: 22, name: 'appear' },
		],
	},
	ramps: {
		beam: ['#0c1c4c', '#15459a', '#1d86d0', '#35c8ea', '#a6f4f0', '#f8ffff'],
	},
	looks: {
		holy: { beam: ['#4a2408', '#8a5010', '#d9901c', '#ffc23c', '#ffe58a', '#fffbe6'] },
		void: { beam: ['#22051f', '#560d3c', '#9c1a56', '#de3a5e', '#ff8e86', '#ffe9e2'] },
	},
	create(ctx) {
		const ramp = ctx.ramp('beam');
		const c = (i: number) => ramp[i] ?? 0;
		const bits = new Particles(ctx.stream('bits'));
		const r = bits.rng;
		for (let i = 0; i < 30; i++) {
			const side = i % 2 === 0 ? 1 : -1;
			bits.add({
				x: side * r.range(14, 40),
				y: r.range(-40, 0),
				vx: side * r.range(0, 16),
				vy: r.range(-130, -50),
				age: -r.range(0.26, 0.75),
				life: r.range(0.25, 0.45),
				size: i < 8 ? 3 : r.int(1, 2),
			});
		}

		/** The floor circle: a ring and eight marks that turn. */
		function circle(p: Painter, tick: number) {
			const rx = 40 * outExpo(seg(tick, 0, 14)) * (1 - inQuad(seg(tick, 54, 70)));
			if (rx < 3) return;
			const ry = rx * 0.25;
			p.shade(-rx - 2, -ry - 2, rx + 2, ry + 2, (x, y) => {
				const d = Math.hypot(x / rx, y / ry);
				const px = (d - 1) * ry;
				if (px > -1.2 && px < 1.2) return c(y > 0 ? 3 : 2);
				const inner = (d - 0.66) * ry;
				return inner > -0.6 && inner < 0.6 ? c(1) : 0;
			});
			for (let i = 0; i < 8; i++) {
				const a = (i / 8) * TAU + tick * 0.035;
				const x = Math.cos(a) * rx * 0.83;
				const y = Math.sin(a) * ry * 0.83;
				p.poly([[x - 3, y], [x, y - 2], [x + 3, y], [x, y + 2]], c(Math.sin(a) > 0 ? 4 : 3));
			}
			p.glow(0, 0, rx * 1.25, c(2), 0.6, 0.3);
		}

		/** The column: banded across, broken into dashes at its top. */
		function column(p: Painter, tick: number) {
			const falling = seg(tick, 11, 14);
			const half = HALF * (tick < 14 ? 0.55 : 1 + 0.2 * (1 - outCubic(seg(tick, 14, 20)))) * (1 - inQuad(seg(tick, 26, 50)));
			if (falling <= 0 || half < 0.8) return;
			const bottom = tick < 14 ? TOP * (1 - falling) : TOP * inQuad(seg(tick, 32, 52));
			// slow on purpose: fast bands fail the flash check
			const scroll = Math.floor(tick / 2);
			p.shade(-half - 1, TOP, half + 1, bottom + 6, (x, y) => {
				const across = Math.abs(x) / half;
				if (across > 1) return 0;
				// round lower end
				if (y > bottom + 5 * Math.sqrt(1 - across * across)) return 0;
				const column = Math.floor(x + 64);
				// the top ends in uneven points
				if (y < TOP + 4 + (hash(ctx.seed, column >> 1) % 14) + across * across * 34) return 0;
				const streak = (((y + scroll + (hash(ctx.seed, column) % 40)) % 40) + 40) % 40 < 14;
				if (across > 0.86) return c(1);
				if (across > 0.66) return c(streak ? 3 : 2);
				if (across > 0.42) return c(streak ? 4 : 3);
				return c(streak && across > 0.2 ? 5 : across > 0.26 ? 4 : 5);
			});
			p.glow(0, -40, half * 2.4, c(2), 0.35);
			p.glow(0, -100, half * 2.4, c(2), 0.35);
		}

		function shockRing(p: Painter, tick: number, from: number) {
			const k = seg(tick, from, from + 18);
			if (k <= 0 || k >= 1) return;
			const rx = 20 + 34 * outCubic(k);
			const ry = rx * 0.25;
			const thick = 3 * (1 - k) + 0.8;
			p.shade(-rx, -ry, rx, ry, (x, y) => {
				const d = Math.hypot(x / rx, y / ry);
				if (d > 1 || d < 1 - thick / ry) return 0;
				if (Math.abs(x) < 24 && y < 0) return 0;
				return c(k < 0.3 ? 5 : k < 0.65 ? 4 : 3);
			});
		}

		return {
			step(dt) {
				bits.update(dt, { drag: 2.2 });
			},
			draw(p, t) {
				const tick = t / TICK;
				circle(p, tick);

				// the thread that announces the column
				if (tick >= 3 && tick < 11) {
					const end = TOP * (1 - seg(tick, 3, 10));
					for (let y = TOP; y < end; y++) p.px(0, y, c(y > end - 14 ? 5 : y > end - 40 ? 4 : 2));
					p.glow(0, end, 8, c(3), 0.8);
				}

				column(p, tick);
				shockRing(p, tick, 14);
				shockRing(p, tick, 20);

				// rings that slide down the body as the column leaves it
				for (let i = 0; i < 2; i++) {
					const k = seg(tick, 30 + i * 10, 56 + i * 10);
					if (k <= 0 || k >= 1) continue;
					const y = -92 + 90 * k;
					const rx = 25 + 4 * k;
					p.shade(-rx, y - 1, rx, y + 7, (x, py) => {
						const e = 1 - (x / rx) ** 2;
						if (e <= 0) return 0;
						const off = py - y - 5 * Math.sqrt(e);
						return off >= -1 && off < 1 - k ? c(k < 0.5 ? 4 : 3) : 0;
					});
				}

				for (const b of bits.alive()) {
					const left = 1 - b.age / b.life;
					const size = Math.ceil(b.size * Math.min(1, left * 2));
					for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) p.px(b.x + dx, b.y + dy, c(left > 0.5 ? 4 : 3));
					if (left > 0.4) p.line(b.x, b.y + size, b.x, b.y + size + 4 * left + hash01(ctx.seed, Math.floor(b.seed * 1e6)) * 3, c(2));
				}

				const burst = ctx.reduceFlashes || tick < 14 ? 0 : Math.exp(-(t - 14 * TICK) / 0.07);
				if (burst > 0.03) p.glow(0, -6, 50, c(4), 0.6 * burst, 0.6);
			},
		};
	},
});
