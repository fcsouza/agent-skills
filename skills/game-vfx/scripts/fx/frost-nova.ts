/**
 * Frost nova. Motes spiral in while a thin circle closes on the caster, then a
 * ring of frost runs out over the floor and ice crystals stand up behind it,
 * lean away from the caster, hold, and shatter.
 *
 * Contact point (0, 0): the caster's feet. Canvas 232x152 art px, for a
 * character 56x103 px. Ticks are 1/60 s: burst at 20, over at 112.
 *
 * `layer` splits it around the caster: -1 draws what is behind the feet, 1 what
 * is in front, 0 all. Play -1 under the body and 1 over it, with one seed.
 *
 * Other colours are in `looks`.
 *
 * Recipe adapted from pixelfx src/fx/ice/frost-nova.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

import { withAlpha } from '../vfx/color';
import { defineEffect } from '../vfx/effect';
import type { Painter } from '../vfx/painter';
import { hash, noise2 } from '../vfx/rng';
import { clamp, inQuad, outCubic, Particles, seg, TAU, TICK } from '../vfx/sim';

const RX = 74;
const RY = 24;
const COUNT = 16;

export default defineEffect({
	name: 'frost-nova',
	size: { w: 232, h: 152 },
	origin: { x: 116, y: 104 },
	loop: false,
	cooldownTicks: 90,
	timeline: {
		durationTicks: 112,
		impactTick: 20,
		windupTicks: 20,
		hitStopTicks: 5,
		shake: { ticks: 12, px: 2 },
		cues: [
			{ tick: 0, name: 'gather' },
			{ tick: 20, name: 'nova' },
			{ tick: 74, name: 'shatter' },
		],
	},
	ramps: {
		ice: ['#0e2458', '#1c4c9c', '#2e86cc', '#62c0ec', '#b8ecfa', '#ffffff'],
	},
	looks: {
		amethyst: { ice: ['#22104a', '#46248c', '#7448cc', '#a47cee', '#d4bcfc', '#ffffff'] },
		venom: { ice: ['#08301c', '#10643a', '#24a460', '#62d884', '#bcf6c0', '#ffffff'] },
	},
	params: { layer: 0 },
	create(ctx) {
		const ice = ctx.ramp('ice');
		const c = (i: number) => ice[i] ?? 0;
		const layer = ctx.params.layer ?? 0;
		const shown = (y: number) => layer === 0 || (layer < 0 ? y < 0 : y >= 0);
		const key = hash(ctx.seed, 5) & 0xffff;
		const shape = ctx.stream('crystals');
		const shards = new Particles(ctx.stream('shards'));

		const crystals = Array.from({ length: COUNT }, (_, i) => {
			const a = ((i + 0.5) / COUNT) * TAU + shape.range(-0.12, 0.12);
			const out = shape.range(0.9, 1.06);
			const x = Math.cos(a) * RX * out;
			const y = Math.sin(a) * RY * out;
			const big = i % 2 === 0;
			return {
				x,
				y,
				// taller at the sides and back, so the caster stays in view
				high: (big ? shape.range(26, 34) : shape.range(15, 21)) * (y > 12 ? 0.8 : 1),
				half: big ? shape.range(5, 6.5) : shape.range(3.5, 4.5),
				lean: Math.cos(a) * shape.range(0.38, 0.55) + shape.range(-0.08, 0.08),
				born: 22 + shape.range(0, 5),
				breaks: 74 + shape.range(0, 14),
				broken: false,
			};
		}).sort((a, b) => a.y - b.y);

		const shatter = (k: (typeof crystals)[number]) => {
			k.broken = true;
			const r = shards.rng;
			for (let i = 0; i < 6; i++) {
				const up = r.range(0.1, 0.9) * k.high;
				shards.add({
					x: k.x + k.lean * up,
					y: k.y - up,
					vx: k.x * r.range(0.2, 1.1) + r.range(-30, 30),
					vy: r.range(-90, 20),
					life: r.range(0.22, 0.38),
					size: r.range(2.2, 4.2),
				});
			}
		};

		/** One crystal: dark rim, a lit face, a shaded face and a white ridge. */
		const crystal = (p: Painter, x: number, y: number, high: number, half: number, lean: number) => {
			if (high < 2) return;
			const at = (side: number, up: number): [number, number] => [x + side + lean * up, y - up];
			const body = (grow: number): Array<[number, number]> => [
				at(-half * 0.65 - grow, -grow * 0.5),
				at(-half - grow, high * 0.55),
				at(0, high + grow * 2),
				at(half + grow, high * 0.66),
				at(half * 0.65 + grow, -grow * 0.5),
			];
			p.poly(body(1), c(0));
			p.poly(body(0), c(2));
			p.poly([at(-half * 0.65, 0), at(-half, high * 0.55), at(0, high), at(-half * 0.1, high * 0.5), at(-half * 0.05, 0)], c(3));
			p.poly([at(-half, high * 0.55), at(0, high), at(-half * 0.1, high * 0.5)], c(4));
			p.poly([at(half * 0.3, 0), at(half * 0.55, high * 0.6), at(half, high * 0.66), at(half * 0.65, 0)], c(1));
			p.line(...at(0, high), ...at(-half * 0.1, high * 0.5), c(5));
			p.line(...at(-half * 0.1, high * 0.5), ...at(-half * 0.05, 1), c(4));
		};

		/** Frost on the floor: the running ring, then a rime band with needles. */
		const floor = (p: Painter, tick: number) => {
			if (tick < 20) return;
			const run = outCubic(seg(tick, 20, 34));
			const rx = 10 + (RX + 8) * run;
			const ry = (rx * RY) / RX;
			const melt = seg(tick, 78, 108);
			const half = layer === 0 ? [-ry - 3, ry + 3] : layer < 0 ? [-ry - 3, -0.5] : [0, ry + 3];
			p.shade(-rx - 3, half[0] ?? 0, rx + 3, half[1] ?? 0, (x, y) => {
				const round = Math.hypot(x / rx, y / ry);
				// the ragged edge moves 0.07 at most: skip the noise everywhere else
				if (round > 1.07 || round < 0.55) return 0;
				const d = round + (noise2(Math.atan2(y / ry, x / rx) * 11, 0.5, key) - 0.5) * 0.14;
				if (d > 1 || d < 0.62) return 0;
				const n = noise2(x * 0.24, y * 0.6, key + 1);
				if (n < melt * 1.15) return 0;
				// the leading rim, thick while it runs
				if (d > 0.93 - 0.08 * (1 - run)) return c(tick < 34 ? 5 : tick < 50 ? 4 : 3);
				if (d < 0.62 + n * 0.3) return 0;
				return n > 0.66 ? withAlpha(c(4), 0.8) : withAlpha(c(2), 0.45);
			});
		};

		return {
			step(dt, t) {
				shards.update(dt, { gravity: 420, drag: 2, floor: 24, bounce: 0.3 });
				const tick = t / TICK;
				for (const k of crystals) if (!k.broken && tick >= k.breaks) shatter(k);
			},
			draw(p, t) {
				const tick = t / TICK;

				if (tick < 22) {
					const u = seg(tick, 0, 20);
					const rx = 80 * (1 - inQuad(u)) + 6;
					const ry = (rx * RY) / RX;
					for (let i = 0; i < 64; i++) {
						const a = (i / 64) * TAU;
						const y = Math.sin(a) * ry;
						if (i % 4 !== 3 && shown(y)) p.px(Math.cos(a) * rx, y, c(u < 0.4 ? 2 : 3));
					}
					for (let i = 0; i < 22; i++) {
						const late = (hash(key, i) % 40) / 100;
						const v = seg(u, late * 0.6, 0.75 + late * 0.6);
						if (v <= 0 || v >= 1) continue;
						const at = (w: number): [number, number] => {
							const a = (i / 22) * TAU + w * 2.6;
							const d = 1 - inQuad(w);
							return [Math.cos(a) * 82 * d, Math.sin(a) * 34 * d - w * (14 + (hash(key, i, 2) % 40))];
						};
						const [x, y] = at(v);
						if (!shown(Math.sin((i / 22) * TAU + v * 2.6))) continue;
						p.line(...at(Math.max(0, v - 0.1)), x, y, c(2));
						p.line(...at(Math.max(0, v - 0.04)), x, y, c(3));
						p.px(x, y, c(5));
						p.light(x, y, c(3), 0.6);
					}
					if (shown(1)) p.glow(0, 0, 10 + 18 * u, c(2), 0.45 * u, 0.3);
				}

				floor(p, tick);

				for (const k of crystals) {
					if (k.broken || tick < k.born || !shown(k.y)) continue;
					const u = seg(tick, k.born, k.born + 7);
					// shoots past its height and settles
					const high = k.high * (u < 0.6 ? (u / 0.6) * 1.18 : 1.18 - 0.18 * ((u - 0.6) / 0.4));
					const side = k.half * 1.1;
					crystal(p, k.x - side * Math.sign(k.x), k.y + 1, high * 0.48, k.half * 0.62, k.lean * 2);
					crystal(p, k.x, k.y, high, k.half, k.lean);
					if (tick < k.born + 9) p.glow(k.x, k.y - high * 0.6, 8, c(3), 0.3);
					// a glint travels round the ring
					const glint = tick - 44 - (crystals.indexOf(k) * 7) % COUNT;
					if (glint >= 0 && glint < 6 && k.high > 22) {
						const x = k.x + k.lean * k.high;
						const y = k.y - k.high;
						const size = 4 - Math.abs(glint - 3);
						p.line(x - size, y, x + size, y, c(5));
						p.line(x, y - size, x, y + size, c(5));
					}
				}

				for (const s of shards.alive()) {
					if (!shown(s.y - 1)) continue;
					const left = 1 - s.age / s.life;
					const size = s.size * clamp(left * 2);
					const spin = s.seed * TAU + s.age * (6 + s.seed * 8);
					const tip: [number, number] = [s.x + Math.cos(spin) * size * 1.6, s.y + Math.sin(spin) * size * 1.6];
					if (size < 1.1) p.px(s.x, s.y, c(left > 0.3 ? 4 : 2));
					else {
						const a: [number, number] = [s.x + Math.cos(spin + 2.4) * size, s.y + Math.sin(spin + 2.4) * size];
						const b: [number, number] = [s.x + Math.cos(spin - 2.4) * size, s.y + Math.sin(spin - 2.4) * size];
						p.poly([tip, a, b], c(s.seed > 0.5 ? 3 : 2));
						p.line(...tip, ...a, c(5));
						p.line(...tip, ...b, c(0));
					}
				}

				// the burst leaving the caster's feet
				if (tick >= 20 && tick < 30) {
					const u = seg(tick, 20, 30);
					for (let i = 0; i < 18; i++) {
						const a = (i / 18) * TAU + 0.17;
						const y = Math.sin(a);
						if (!shown(y)) continue;
						const to = 14 + 62 * outCubic(u);
						const from = to * (0.45 + 0.5 * u);
						p.line(Math.cos(a) * from, y * from * 0.33, Math.cos(a) * to, y * to * 0.33, c(u < 0.4 ? 5 : 4));
					}
				}
				if (tick >= 20 && shown(1)) {
					const fade = Math.exp(-(t - 20 * TICK) / 0.12);
					if (fade > 0.02) p.glow(0, 0, 44, c(3), 0.45 * fade, 0.34);
					p.glow(0, 0, 70, c(2), 0.25 * (1 - seg(tick, 40, 100)), 0.3);
				}
			},
		};
	},
});
