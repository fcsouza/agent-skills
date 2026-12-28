/**
 * Loot beam over a dropped item. Param `rarity` 0 to 3. Each step changes the
 * shape and the height as well as the colour, so it reads without colour:
 *
 * | rarity | height | shape |
 * |---|---|---|
 * | 0 common | 50 | a thin thread and one floor ring |
 * | 1 rare | 80 | a narrow column with chevrons that climb |
 * | 2 epic | 112 | a column inside a double helix, two diamonds circle the floor |
 * | 3 legendary | 140 | a wide column, helix, floor sunburst and a star on top |
 *
 * A loop of 2 s with no seam. Contact point (0, 0): where the item lies. Canvas
 * 96x180 art px. Draw it behind the item. The soft body of the column is added
 * light; its edges are solid, so it still reads on a bright floor.
 *
 * Ramps `common`, `rare`, `epic`, `legendary` (5 steps, dark to bright):
 * override them to match the game's rarity colours.
 *
 * Recipe adapted from pixelfx src/fx/pickups/loot-beam.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

import { defineEffect } from '../vfx/effect';
import type { Painter } from '../vfx/painter';
import { cycle, TAU } from '../vfx/sim';

const PERIOD = 2;
const NAMES = ['common', 'rare', 'epic', 'legendary'] as const;
const HEIGHT = [50, 80, 112, 140] as const;
const HALF = [1, 4, 6, 9] as const;

export default defineEffect({
	name: 'loot-beam',
	size: { w: 96, h: 180 },
	origin: { x: 48, y: 162 },
	loop: true,
	cooldownTicks: 120,
	timeline: {
		durationTicks: 120,
		impactTick: 0,
		windupTicks: 0,
		hitStopTicks: 0,
		shake: null,
		cues: [{ tick: 0, name: 'drop' }],
	},
	ramps: {
		common: ['#24262f', '#565b6b', '#9aa1b2', '#d3d8e4', '#ffffff'],
		rare: ['#0a1c4e', '#14489e', '#2488e4', '#70ccff', '#eefaff'],
		epic: ['#220844', '#531390', '#8f2ed8', '#d27cf8', '#fdefff'],
		legendary: ['#4c1802', '#9c4404', '#ea8a0a', '#ffcc30', '#fff8d4'],
	},
	params: { rarity: 3 },
	create(ctx) {
		const rarity = Math.max(0, Math.min(3, Math.round(ctx.params.rarity ?? 0))) as 0 | 1 | 2 | 3;
		const ramp = ctx.ramp(NAMES[rarity]);
		const c = (i: number) => ramp[i] ?? 0;
		const height = HEIGHT[rarity];
		const half = HALF[rarity];

		function ring(p: Painter, rx: number, thick: number, tone: number) {
			const ry = rx * 0.3;
			p.shade(-rx - 1, -ry - 1, rx + 1, ry + 1, (x, y) => {
				const d = Math.hypot(x / rx, y / ry);
				return d <= 1 && d >= 1 - thick / ry ? c(y > 0 ? tone : tone - 1) : 0;
			});
		}

		function diamond(p: Painter, x: number, y: number, r: number) {
			const d = (grow: number): Array<[number, number]> => [[x - r - grow, y], [x, y - r * 1.4 - grow], [x + r + grow, y], [x, y + r * 1.4 + grow]];
			p.poly(d(1.3), c(0));
			p.poly(d(0), c(3));
			p.px(x - 1, y - 1, c(4));
			p.glow(x, y, r * 3, c(2), 0.5);
		}

		/** Where the column ends at this height, in px from the middle. */
		const widthAt = (u: number) => Math.max(0.5, half * (1 - u ** 2.2 * 0.75));

		function column(p: Painter, turns: number) {
			p.shade(-half - 3, -height, half + 3, 0, (x, y) => {
				const u = -y / height;
				const w = widthAt(u);
				const d = Math.abs(x);
				if (d > w + 1.2) return 0;
				// the top breaks into climbing dashes
				if (u > 0.76 && (((Math.floor(-y) - Math.floor(turns * 24)) % 8) + 8) % 8 > (1 - u) * 26) return 0;
				const pulse = (((Math.floor(-y) - Math.floor(turns * 48)) % 24) + 24) % 24;
				// a dark rim keeps the column readable on a bright floor
				if (d > w) return c(1);
				if (rarity === 0) return c(d < 0.6 ? 4 : 3);
				if (d < 1) return c(4);
				if (d > w - 1) return c(u > 0.6 ? 1 : 2);
				if (rarity >= 2 && d < w * 0.34) return c(pulse < 8 ? 4 : 3);
				return pulse < 3 ? c(2) : 0;
			});
			// soft body of added light
			for (let y = 0; y < height; y++) {
				const u = y / height;
				const w = widthAt(u) + 2 + rarity;
				for (let x = -w; x <= w; x++) p.light(x, -y - 1, c(2), (0.2 + rarity * 0.08) * (1 - Math.abs(x) / (w + 1)) * (1 - u * u));
			}
		}

		/** Two strands around the column. `front` picks the near half of each turn. */
		function helix(p: Painter, turns: number, front: boolean) {
			const radius = half + 7;
			for (let strand = 0; strand < 2; strand++) {
				for (let y = 4; y < height * 0.86; y++) {
					const a = y * 0.11 - turns * TAU + strand * Math.PI;
					if (Math.cos(a) > 0 !== front) continue;
					const u = y / height;
					if (u > 0.6 && (y + strand * 3) % 6 < (u - 0.6) * 18) continue;
					const x = Math.sin(a) * radius * (1 - u * 0.45);
					p.px(x, -y, c(front ? 3 : 1));
					if (front) {
						p.px(x + 1, -y, c(3));
						p.px(x, -y + 1, c(0));
					}
				}
			}
		}

		function sunburst(p: Painter, turns: number) {
			for (let i = 0; i < 12; i++) {
				// two spikes a loop: long and short ones swap onto each other
				const a = (i / 12) * TAU + turns * (TAU / 6);
				const long = i % 2 === 0;
				const outer = long ? 46 : 36;
				const side = long ? 0.17 : 0.13;
				const at = (angle: number, r: number): [number, number] => [Math.cos(angle) * r, Math.sin(angle) * r * 0.3];
				p.poly([at(a - side, 20), at(a, outer), at(a + side, 20)], c(Math.sin(a) > 0 ? 2 : 1));
			}
		}

		function crown(p: Painter, turns: number) {
			const y = -height - 4;
			const arm = 9 + Math.sin(TAU * 2 * turns) * 2;
			const thin = 2.4;
			const points = (grow: number): Array<[number, number]> => [
				[0, y - arm - grow], [thin + grow * 0.6, y - thin], [arm * 0.8 + grow, y], [thin + grow * 0.6, y + thin],
				[0, y + arm + grow], [-thin - grow * 0.6, y + thin], [-arm * 0.8 - grow, y], [-thin - grow * 0.6, y - thin],
			];
			p.poly(points(1.5), c(0));
			p.poly(points(0), c(3));
			p.disc(0, y, 2.5, c(4));
			p.glow(0, y, 18, c(2), 0.6);
		}

		return {
			draw(p, t) {
				const turns = t / PERIOD;
				const breath = Math.sin(TAU * 2 * turns);
				p.glow(0, 0, 18 + rarity * 9, c(2), 0.55 + 0.1 * breath, 0.32);
				if (rarity === 3) sunburst(p, turns);
				ring(p, 12 + rarity * 4 + breath, rarity === 0 ? 1.1 : 2, rarity === 0 ? 2 : 3);
				if (rarity >= 2) helix(p, turns, false);
				column(p, turns);
				if (rarity >= 2) helix(p, turns, true);

				if (rarity === 1) {
					for (let i = 0; i < 3; i++) {
						const k = (turns * 2 + i / 3) % 1;
						// whole pixels, so rounding noise cannot move the lines
						const y = Math.round(-10 - k * (height - 20));
						const w = 11 * (1 - k * 0.45);
						for (const [drop, tone] of [[0, 3], [1, 2], [2, 0]] as const) {
							p.line(-w, y + 5 + drop, 0, y + drop, c(tone));
							p.line(0, y + drop, w, y + 5 + drop, c(tone));
						}
					}
				}

				if (rarity >= 2) {
					const count = rarity === 2 ? 2 : 3;
					for (let i = 0; i < count; i++) {
						const a = (turns + i / count) * TAU;
						diamond(p, Math.cos(a) * (half + 19), Math.sin(a) * 7 - 16 - Math.sin(TAU * 2 * turns + i * 2) * 3, rarity === 2 ? 3 : 3.5);
					}
				}

				cycle(t, PERIOD, 3 + rarity * 6, ctx.seed, 1, (age, rng) => {
					const x = rng.sign() * rng.range(half + 1, half + 8 + rarity * 5);
					const y = -rng.range(0, height * 0.5) - age * rng.range(18, 36);
					p.px(x, y, c(age < 0.5 ? 4 : 3));
					if (rarity >= 2 && age > 0.2 && age < 0.7) {
						p.px(x - 1, y, c(2));
						p.px(x + 1, y, c(2));
						p.px(x, y - 1, c(2));
						p.px(x, y + 1, c(2));
					}
				});

				if (rarity === 3) crown(p, turns);
			},
		};
	},
});
