/**
 * Lightning strike. A thin leader feels its way down for 5 ticks, the bolt
 * lands, dims, strikes again on a new path and breaks into pieces. Arcs crawl
 * along the floor after it and a scorch stays for a moment. With
 * `reduceFlashes` there is no second strike.
 *
 * Contact point (0, 0): on the floor where it strikes. The bolt starts `height`
 * px above. Canvas 144x216 art px, for a character 56x103 px.
 * Ticks are 1/60 s: strike at 5, over at 60.
 *
 * Other colours are in `looks`.
 *
 * Recipe adapted from pixelfx src/fx/lightning/zap-hit.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

import { defineEffect } from '../vfx/effect';
import type { Painter } from '../vfx/painter';
import { hash, hash01, noise2, type Rng } from '../vfx/rng';
import { clamp, inQuad, outExpo, Particles, seg, TAU, TICK } from '../vfx/sim';

type Point = [number, number];

/** A jagged path: split every segment and push its middle sideways, three or more times. */
const jag = (rng: Rng, from: Point, to: Point, spread: number, depth: number): Point[] => {
	let points = [from, to];
	let push = spread;
	for (let level = 0; level < depth; level++) {
		const next: Point[] = [from];
		for (let i = 1; i < points.length; i++) {
			const [x0, y0] = points[i - 1] ?? from;
			const [x1, y1] = points[i] ?? to;
			const length = Math.hypot(x1 - x0, y1 - y0) || 1;
			const side = rng.range(-push, push);
			next.push([(x0 + x1) / 2 - ((y1 - y0) / length) * side, (y0 + y1) / 2 + ((x1 - x0) / length) * side], [x1, y1]);
		}
		points = next;
		push *= 0.55;
	}
	return points;
};

export default defineEffect({
	name: 'lightning',
	size: { w: 144, h: 216 },
	origin: { x: 72, y: 192 },
	loop: false,
	frameTicks: 1,
	cooldownTicks: 60,
	timeline: {
		durationTicks: 60,
		impactTick: 5,
		windupTicks: 10,
		hitStopTicks: 6,
		shake: { ticks: 14, px: 3 },
		cues: [
			{ tick: 0, name: 'leader' },
			{ tick: 5, name: 'strike' },
		],
	},
	ramps: {
		bolt: ['#14104a', '#28309a', '#3c6ae0', '#62b8fa', '#c8f4ff', '#ffffff'],
		char: ['#120e1c', '#2c2438', '#544860'],
	},
	looks: {
		storm: { bolt: ['#3a1a04', '#8a4c08', '#d89010', '#ffd030', '#fff08a', '#ffffff'] },
		void: { bolt: ['#24043c', '#5a0c80', '#a020c0', '#ea50e0', '#ffb0f4', '#ffffff'] },
	},
	params: { height: 180 },
	create(ctx) {
		const bolt = ctx.ramp('bolt');
		const char = ctx.ramp('char');
		const c = (i: number) => bolt[i] ?? 0;
		const height = clamp(ctx.params.height ?? 180, 40, 180);
		const shape = ctx.stream('shape');
		const key = hash(ctx.seed, 9) & 0xffff;

		const strike = (name: Rng) => {
			const top: Point = [name.range(-24, 24), -height];
			const main = jag(name, top, [0, 0], 26, 5);
			const branches = [0.28, 0.5, 0.7].map((at, i) => {
				const from = main[Math.round(at * (main.length - 1))] ?? top;
				const side = (i + (top[0] > 0 ? 1 : 0)) % 2 === 0 ? 1 : -1;
				const end: Point = [clamp(from[0] + side * name.range(22, 40), -68, 68), Math.min(-8, from[1] + name.range(20, 44))];
				return jag(name, from, end, 9, 3);
			});
			return { main, branches };
		};
		const first = strike(ctx.stream('first'));
		const second = strike(ctx.stream('second'));

		const sparks = new Particles(ctx.stream('sparks'));
		const r = sparks.rng;
		for (let i = 0; i < 24; i++) {
			const a = r.range(-Math.PI * 0.95, -Math.PI * 0.05);
			const speed = r.range(90, 260);
			sparks.add({ x: 0, y: -3, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, age: -5 * TICK, life: r.range(0.2, 0.6) });
		}

		/** A path `width` px thick, tapering to `tip` of that at its end. `erode` eats pieces of it. */
		const stroke = (p: Painter, points: Point[], width: number, color: number, erode = 0, tip = 1) => {
			for (let i = 1; i < points.length; i++) {
				const [x0, y0] = points[i - 1] ?? [0, 0];
				const [x1, y1] = points[i] ?? [0, 0];
				if (erode > 0 && noise2(i * 0.45, width > 2 ? 1 : 2, key) < erode) continue;
				const half = (width * (1 - (1 - tip) * (i / points.length))) / 2;
				if (half <= 0.75) {
					p.line(x0, y0, x1, y1, color);
					continue;
				}
				const dx = x1 - x0;
				const dy = y1 - y0;
				const len = dx * dx + dy * dy || 1;
				p.shade(Math.min(x0, x1) - half, Math.min(y0, y1) - half, Math.max(x0, x1) + half, Math.max(y0, y1) + half, (x, y) => {
					const u = clamp(((x - x0) * dx + (y - y0) * dy) / len);
					return Math.hypot(x - x0 - dx * u, y - y0 - dy * u) <= half ? color : 0;
				});
			}
		};

		const draw = (p: Painter, s: typeof first, width: number, heat: number, erode: number) => {
			// a whole pass per tone, so joints never show a darker seam
			if (width >= 4) stroke(p, s.main, width + 4, c(2), erode, 0.8);
			for (const b of s.branches) stroke(p, b, Math.max(1, width * 0.55), c(Math.max(1, heat - 2)), erode, 0.2);
			stroke(p, s.main, width, c(heat - 1), erode, 0.8);
			stroke(p, s.main, Math.max(1, width * 0.45), c(heat), erode, 0.8);
			for (let i = 4; i < s.main.length; i += 5) {
				const [x, y] = s.main[i] ?? [0, 0];
				p.glow(x, y, 8 + width, c(2), 0.1 + width * 0.025);
			}
		};

		const ground = (p: Painter, tick: number) => {
			const u = seg(tick, 5, 60);
			const rx = 26 * outExpo(seg(tick, 5, 10)) * (1 - inQuad(seg(tick, 40, 60)));
			if (rx > 2) {
				p.shade(-rx - 3, -5, rx + 3, 5, (x, y) => {
					const d = Math.hypot(x / rx, y / Math.max(1.5, rx * 0.16)) + (noise2(x * 0.3, y * 0.7, key) - 0.5) * 0.6;
					return d > 1 ? 0 : (char[d < 0.5 ? 0 : d < 0.8 ? 1 : 2] ?? 0);
				});
			}
			// arcs crawling outward along the floor, each a new path every 4 ticks
			if (tick >= 7 && tick < 44) {
				const turn = Math.floor(tick / 4);
				const count = tick < 24 ? 4 : 2;
				for (let i = 0; i < count; i++) {
					const side = (i + turn) % 2 === 0 ? 1 : -1;
					let x = side * (6 + hash01(key, turn, i) * 22 + u * 26);
					let y = (hash01(key, turn, i, 1) - 0.6) * 8;
					for (let n = 0; n < 4; n++) {
						const nx = x + side * (3 + hash01(key, turn, i, n, 2) * 5);
						const ny = clamp(y + (hash01(key, turn, i, n, 3) - 0.5) * 11, -12, 4);
						p.line(x, y, nx, ny, c(tick < 22 ? 4 : tick < 34 ? 3 : 2));
						p.light(nx, ny, c(3), 0.5);
						x = nx;
						y = ny;
					}
				}
			}
		};

		const burst = (p: Painter, scale: number) => {
			const spikes = (size: number): Point[] =>
				Array.from({ length: 16 }, (_, i): Point => {
					const a = Math.PI + (i / 15) * Math.PI;
					const len = (i % 2 === 0 ? 0.35 : 0.7 + (shapes[i % shapes.length] ?? 0) * 0.5) * size;
					return [Math.cos(a) * len * 1.3, Math.sin(a) * len + 2];
				});
			p.poly(spikes(30 * scale), c(2));
			p.poly(spikes(23 * scale), c(4));
			p.poly(spikes(14 * scale), c(5));
		};
		const shapes = Array.from({ length: 8 }, () => shape.next());

		return {
			step(dt) {
				sparks.update(dt, { gravity: 520, drag: 3, floor: 0, bounce: 0.4 });
			},
			draw(p, t) {
				const tick = t / TICK;
				if (tick < 5) {
					const reach = Math.ceil(first.main.length * seg(tick + 1, 0, 5.4));
					const leader = first.main.slice(0, reach);
					stroke(p, leader, 1, c(3));
					const [x, y] = leader.at(-1) ?? [0, -height];
					p.disc(x, y, 2, c(5));
					p.glow(x, y, 8, c(3), 0.5);
					p.ellipse(0, 0, 3 + tick, 1.2, c(2));
					return;
				}
				ground(p, tick);
				const calm = ctx.reduceFlashes;
				if (tick < 9) draw(p, first, 7, 5, 0);
				else if (tick < 12) draw(p, first, calm ? 4 : 1.4, calm ? 4 : 3, 0);
				else if (!calm && tick < 16) draw(p, second, 5, 5, 0);
				else if (tick < 30) {
					const u = seg(tick, 16, 30);
					draw(p, calm ? first : second, 3 * (1 - u) + 1, u < 0.4 ? 4 : 3, 0.15 + u * 0.8);
				}

				for (const s of sparks.alive()) {
					const left = 1 - s.age / s.life;
					const color = c(left > 0.65 ? 5 : left > 0.35 ? 4 : 2);
					p.line(s.x - s.vx * 0.025 * left, s.y - s.vy * 0.025 * left, s.x, s.y, color);
					p.light(s.x, s.y, color, 0.5 * left);
				}

				if (tick < 9) burst(p, 1);
				else if (tick < 12) burst(p, 0.55);
				else if (!calm && tick < 16) burst(p, 0.8);

				const fade = Math.exp(-(t - 5 * TICK) / 0.14);
				if (fade > 0.02) p.glow(0, -4, 30, c(2), 0.5 * fade);
				p.glow(0, 0, 52, c(2), 0.35 * (1 - seg(tick, 8, 40)), 0.24);
			},
		};
	},
});
