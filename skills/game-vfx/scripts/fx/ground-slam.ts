/**
 * Ground slam. Streaks drop for 4 ticks, a flat burst and a shock ring leave
 * the point, cracks run out along the floor with light in them, slabs of rock
 * jump and fall back, and a wall of dust rolls away to both sides. Wide and
 * low: it reads as weight, not as fire.
 *
 * Contact point (0, 0): on the floor under the blow. Canvas 248x120 art px, for
 * a character 56x103 px. Ticks are 1/60 s: hit at 4, over at 72.
 *
 * Other colours are in `looks`.
 *
 * Recipe adapted from pixelfx src/fx/impacts/ground-slam.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

import { withAlpha } from '../vfx/color';
import { defineEffect } from '../vfx/effect';
import type { Painter } from '../vfx/painter';
import { hash, noise2 } from '../vfx/rng';
import { clamp, inQuad, outCubic, outExpo, Particles, seg, TAU, TICK } from '../vfx/sim';

const SQUASH = 0.29;

export default defineEffect({
	name: 'ground-slam',
	size: { w: 248, h: 120 },
	origin: { x: 124, y: 92 },
	loop: false,
	cooldownTicks: 60,
	timeline: {
		durationTicks: 72,
		impactTick: 4,
		windupTicks: 14,
		hitStopTicks: 8,
		shake: { ticks: 20, px: 3 },
		cues: [{ tick: 4, name: 'slam' }],
	},
	ramps: {
		dust: ['#4a3836', '#6a5044', '#8c6c55', '#ae8e6c', '#d0b48c'],
		stone: ['#1c141c', '#44323c', '#72595c', '#b09088'],
		energy: ['#9a3c10', '#ee8a1c', '#ffd458', '#fff6cc'],
	},
	looks: {
		snow: { dust: ['#3a4a6a', '#647ca0', '#94aecc', '#c4dae8', '#f0fbff'], stone: ['#16203a', '#304a6c', '#5c82a8', '#a8cce0'], energy: ['#12406a', '#2a8ac0', '#7cdcf0', '#ffffff'] },
		magma: { dust: ['#241418', '#3c2224', '#57332c', '#744a3a', '#96694e'], stone: ['#120a10', '#2c1a20', '#4a2c2c', '#7c4a38'], energy: ['#8a1808', '#e8500c', '#ffb428', '#fff2b0'] },
	},
	create(ctx) {
		const dust = ctx.ramp('dust');
		const stone = ctx.ramp('stone');
		const energy = ctx.ramp('energy');
		const key = hash(ctx.seed, 31) & 0xffff;
		const clouds = new Particles(ctx.stream('dust'));
		const rocks = new Particles(ctx.stream('rocks'));
		const grit = new Particles(ctx.stream('grit'));
		const shape = ctx.stream('cracks');

		// cracks in floor space (y is squashed when drawn)
		const cracks = [0.05, 0.7, 2.3, 3.1, 4.0, 5.55, 1.35, 4.8].map((base, i) => {
			const a = base + shape.range(-0.22, 0.22);
			const reach = shape.range(46, 76) * (i === 0 || i === 3 ? 1.15 : 0.85);
			const points: Array<[number, number]> = [[0, 0]];
			for (let n = 1; n <= 6; n++) {
				const d = (reach * n) / 6;
				const side = shape.range(-6, 6);
				points.push([Math.cos(a) * d - Math.sin(a) * side, Math.sin(a) * d + Math.cos(a) * side]);
			}
			return points;
		});

		let burst = false;
		const slam = () => {
			burst = true;
			let r = clouds.rng;
			for (let i = 0; i < 52; i++) {
				const side = i % 2 === 0 ? 1 : -1;
				const tall = i < 14;
				// speeds spread evenly, so the puffs join into one wall
				const rank = tall ? i / 14 : (i - 14) / 38;
				clouds.add({
					x: side * r.range(6, 22),
					y: r.range(-6, -1),
					vx: side * ((tall ? 50 : 40) + rank * (tall ? 180 : 290) + r.range(-12, 12)),
					vy: tall ? r.range(-120, -40) : r.range(-30, -4),
					life: r.range(0.5, 1.12),
					size: tall ? r.range(6, 11) : r.range(3.5, 7.5),
				});
			}
			r = rocks.rng;
			for (let i = 0; i < 13; i++) {
				const side = i % 2 === 0 ? 1 : -1;
				rocks.add({
					x: side * r.range(8, 34),
					y: 0,
					vx: side * r.range(15, 130),
					vy: -r.range(130, 300),
					life: r.range(0.75, 1.1),
					size: i < 4 ? r.range(5, 6.5) : r.range(2, 3.6),
				});
			}
			r = grit.rng;
			for (let i = 0; i < 34; i++) {
				const a = r.range(-Math.PI, 0);
				const speed = r.range(90, 260);
				grit.add({ x: Math.cos(a) * 10, y: -2, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: r.range(0.2, 0.6) });
			}
		};

		const floorMarks = (p: Painter, tick: number) => {
			const grow = outExpo(seg(tick, 4, 12));
			const gone = inQuad(seg(tick, 48, 70));
			const heat = 1 - seg(tick, 12, 38);
			for (const points of cracks) {
				const total = (points.length - 1) * grow * (1 - gone);
				for (let i = 0; i < total; i++) {
					const [x0, y0] = points[i] ?? [0, 0];
					const [x1, y1] = points[i + 1] ?? [0, 0];
					const part = Math.min(1, total - i);
					const ex = x0 + (x1 - x0) * part;
					const ey = (y0 + (y1 - y0) * part) * SQUASH;
					const sy = y0 * SQUASH;
					p.line(x0, sy, ex, ey, stone[0] ?? 0);
					if (i < 3) p.line(x0, sy + 1, ex, ey + 1, stone[0] ?? 0);
					const lit = heat - i * 0.12;
					if (lit > 0.05) {
						const color = energy[Math.min(3, Math.floor(lit * 4))] ?? 0;
						p.line(x0, sy, ex, ey, color);
						p.light(ex, ey, color, 0.5 * lit);
					} else p.line(x0, sy - 1, ex, ey - 1, stone[2] ?? 0);
				}
			}
			// the dent
			const rx = 22 * grow * (1 - gone);
			if (rx > 2) {
				p.ellipse(0, 1, rx, rx * 0.2, stone[1] ?? 0);
				p.ellipse(0, 1, rx * 0.72, rx * 0.13, stone[0] ?? 0);
			}
		};

		const shock = (p: Painter, tick: number) => {
			if (tick < 4 || tick >= 22) return;
			const u = seg(tick, 4, 22);
			const rx = 20 + 96 * outCubic(u);
			const ry = rx * SQUASH * 0.8;
			const thick = 9 * (1 - u) + 1.5;
			p.shade(-rx, -ry, rx, ry, (x, y) => {
				const d = Math.hypot(x / rx, y / ry);
				if (d > 1 || d < 1 - thick / rx) return 0;
				if (noise2(Math.atan2(y / ry, x / rx) * 4, 0, key) < u * 1.1 - 0.2) return 0;
				const front = d > 1 - thick / rx / 2.5;
				return (front ? energy[u < 0.3 ? 3 : u < 0.6 ? 2 : 1] : dust[u < 0.5 ? 4 : 3]) ?? 0;
			});
		};

		const dustWall = (p: Painter, t: number) => {
			const field = p.field();
			for (const s of clouds.alive()) {
				const k = s.age / s.life;
				const radius = s.size * (0.65 + 0.75 * outCubic(k)) * (1 - 0.6 * inQuad(seg(k, 0.4, 1)));
				p.splat(field, s.x, s.y - radius * 0.35, radius, 1 - inQuad(k) * 0.4);
			}
			const thin = seg(t, 0.55, 1.2);
			p.shadeField(field, (d, x, y, sx, sy) => {
				if (y > 3) return 0;
				const n = noise2(x * 0.16, (y + t * 16) * 0.16, key + 1);
				const edge = 0.3 + (n - 0.5) * 0.3 + thin * 0.15;
				if (d < edge) return 0;
				const open = noise2(x * 0.11, y * 0.2 + t * 4, key + 2) - thin * 0.7;
				if (thin > 0.1 && open < 0.05) return 0;
				const light = field.light(sx, sy) + clamp((d - field.get(sx, sy - 4)) * 1.3, -0.4, 0.5);
				const tone = light > 0.95 ? 4 : light > 0.4 ? 3 : light > -0.25 ? 2 : light > -0.8 ? 1 : 0;
				const solid = d > edge + 0.16 && !(thin > 0.1 && open < 0.18);
				return withAlpha(dust[tone] ?? 0, solid ? 0.96 - thin * 0.4 : 0.55 - thin * 0.25);
			});
		};

		const slabs = (p: Painter) => {
			for (const s of rocks.alive()) {
				const size = s.size * clamp((s.life - s.age) / 0.22);
				if (size < 0.8) continue;
				const spin = s.rest ? Math.floor(s.seed * 4) * 0.4 : s.age * (5 + s.seed * 7);
				const corner = (i: number): [number, number] => {
					const a = spin + (i * TAU) / 5;
					const d = size * (0.8 + ((hash(Math.floor(s.seed * 1e6), i) % 50) / 100));
					return [s.x + Math.cos(a) * d, s.y - size * 0.6 + Math.sin(a) * d * 0.85];
				};
				const points = [0, 1, 2, 3, 4].map(corner);
				p.poly(points, stone[1] ?? 0);
				// the side turned up catches the light
				const top = [...points].sort((a, b) => a[1] - b[1]).slice(0, 3);
				p.poly(top, stone[2] ?? 0);
				p.line(...(top[0] ?? [0, 0]), ...(top[1] ?? [0, 0]), stone[3] ?? 0);
				for (let i = 0; i < 5; i++) {
					const a = points[i] ?? [0, 0];
					const b = points[(i + 1) % 5] ?? [0, 0];
					if ((a[1] + b[1]) / 2 > s.y - size * 0.4) p.line(...a, ...b, stone[0] ?? 0);
				}
			}
		};

		return {
			step(dt, t) {
				clouds.update(dt, { gravity: -6, drag: 4.6 });
				rocks.update(dt, { gravity: 760, drag: 0.6, floor: 1, bounce: 0.3 });
				grit.update(dt, { gravity: 620, drag: 2.2, floor: 0, bounce: 0.3 });
				if (!burst && t >= 4 * TICK - 1e-9) slam();
			},
			draw(p, t) {
				const tick = t / TICK;
				if (tick < 4) {
					for (let i = -3; i <= 3; i++) {
						const x = i * 7 + (i % 2) * 2;
						const low = -44 + tick * 11 - Math.abs(i) * 4;
						p.line(x, low - 24, x, low, (u) => energy[u > 0.7 ? 3 : u > 0.35 ? 2 : 1] ?? 0);
					}
					return;
				}
				floorMarks(p, tick);
				shock(p, tick);
				dustWall(p, t);
				slabs(p);
				for (const s of grit.alive()) {
					const left = 1 - s.age / s.life;
					p.line(s.x - s.vx * 0.012, s.y - s.vy * 0.012, s.x, s.y, dust[left > 0.5 ? 4 : 2] ?? 0);
				}
				// a flat jagged burst at the point
				if (tick < 10) {
					const big = tick < 7;
					const spikes = (rx: number, ry: number) =>
						Array.from({ length: 18 }, (_, i): [number, number] => {
							const a = Math.PI + (i / 17) * Math.PI;
							const len = i % 2 === 0 ? 0.5 : 0.8 + (hash(ctx.seed, i) % 40) / 100;
							return [Math.cos(a) * rx * len, Math.sin(a) * ry * len];
						});
					if (big) {
						p.poly(spikes(44, 26), energy[1] ?? 0);
						p.poly(spikes(34, 20), energy[2] ?? 0);
						p.poly(spikes(22, 13), energy[3] ?? 0);
					} else {
						for (const [x, y] of spikes(52, 34)) if (y < -6) p.line(x * 0.65, y * 0.65, x, y, energy[2] ?? 0);
					}
				}
				const fade = Math.exp(-(t - 4 * TICK) / 0.1);
				if (fade > 0.02) p.glow(0, -2, 22, energy[1] ?? 0, 0.4 * fade, 0.6);
				if (tick < 7 && !ctx.reduceFlashes) p.glow(0, -4, 14, energy[2] ?? 0, 0.3, 0.6);
				p.glow(0, 0, 44, energy[0] ?? 0, 0.3 * (1 - seg(tick, 6, 40)), 0.22);
			},
		};
	},
});
