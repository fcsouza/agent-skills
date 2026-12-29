/**
 * Draws a pose guide for a side-view walk: 8 plain mannequins, facing right, in
 * the measures of your character. An image model gets it as reference image 2
 * and copies where the legs are.
 *
 * Contract
 * - The near leg is light and the far leg is dark, both with a dark outline. A
 *   pale far leg came back as a see-through leg.
 * - No arms: the painter keeps what the character holds from the master.
 * - Top row: the near leg starts in front. Bottom row: the far leg does. Each
 *   row is contact, down, passing, up.
 *
 * Units: pixels of the guide. Measure them on the master, at the size it has in
 * one cell of the sheet you ask for.
 *
 * CLI: bun poseguide.ts <out.png> --head 113 --body 128 --legs 128 --width 128
 *        [--stride 64] [--cell 720] [--cols 4]
 *   head: diameter; body: neck to hip; legs: hip to ground; width: of the body;
 *   stride: how far a foot reaches from the hip, half the leg if left out.
 */

import { parseArgs } from 'node:util';
import { fail, type Raster, writeRgba } from './image';

export interface Measures {
	head: number;
	body: number;
	legs: number;
	width: number;
	stride?: number;
	cell?: number;
	cols?: number;
}

type Point = [number, number];
type Grey = number;

export const FRAMES = 8;
export const NEAR: Grey = 232;
export const FAR: Grey = 85;
const BODY: Grey = 154;
const INK: Grey = 16;
/** Drop of the hip in contact, down, passing and up, as a part of the leg. */
const BOB = [0.04, 0.08, 0.02, -0.01];
/** Ground row and top margin, as a part of the cell. */
const GROUND = 0.93;
const TOP = 0.04;

/** Where a foot is at `phase` of its cycle: 0 to 0.5 on the ground going back, then lifted and forward. */
export function footAt(phase: number, stride: number, legs: number): { x: number; lift: number; tilt: number } {
	const p = ((phase % 1) + 1) % 1;
	if (p < 0.5) return { x: stride - 4 * stride * p, lift: 0, tilt: p < 0.04 ? -18 : p < 0.4 ? 0 : 25 };
	const q = (p - 0.5) / 0.5;
	return { x: -stride + 2 * stride * q, lift: legs * 0.3 * Math.sin(Math.PI * q) * (1 - 0.35 * q), tilt: 40 * (1 - q) - 22 * q };
}

const distance = (x: number, y: number, [ax, ay]: Point, [bx, by]: Point) => {
	const [dx, dy] = [bx - ax, by - ay];
	const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
	return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};

/** A line of round-ended strokes, filled over its own outline. One point draws a disc. */
function stroke(image: Raster, points: Point[], width: number, grey: Grey, ink: number) {
	const parts = points.length > 1 ? points.slice(1).map((to, i) => [points[i] as Point, to] as const) : [[points[0] as Point, points[0] as Point] as const];
	const reach = width / 2 + ink + 1;
	const xs = points.map((p) => p[0]);
	const ys = points.map((p) => p[1]);
	for (let y = Math.max(0, Math.floor(Math.min(...ys) - reach)); y < Math.min(image.height, Math.max(...ys) + reach); y++) {
		for (let x = Math.max(0, Math.floor(Math.min(...xs) - reach)); x < Math.min(image.width, Math.max(...xs) + reach); x++) {
			const d = Math.min(...parts.map(([a, b]) => distance(x, y, a, b)));
			if (d <= width / 2 + ink) image.data.fill(d <= width / 2 ? grey : INK, (y * image.width + x) * 4, (y * image.width + x) * 4 + 3);
		}
	}
}

export function poseGuide({ head, body, legs, width, stride = legs / 2, cell = 720, cols = 4 }: Measures): Raster {
	for (const [name, value] of Object.entries({ head, body, legs, width, stride, cell })) {
		if (!(value > 0)) throw new Error(`--${name} is a number above 0`);
	}
	if (!Number.isInteger(cell) || !Number.isInteger(cols) || cols < 1 || cols > FRAMES) throw new Error('--cell is a whole number, --cols is 1 to 8');
	const thick = Math.max(cell / 32, legs * 0.17);
	const ink = Math.max(1, cell / 170);
	const ground = cell * GROUND;
	if (head + body + legs > ground - cell * TOP) throw new Error(`the figure is ${head + body + legs} px tall and the cell has room for ${Math.floor(ground - cell * TOP)}`);
	if (Math.max(width / 2, stride + legs * 0.24 + thick / 2) > cell * 0.46) throw new Error('the figure is too wide for the cell');
	const image: Raster = { data: Buffer.alloc(cell * cols * cell * Math.ceil(FRAMES / cols) * 4, 255), width: cell * cols, height: cell * Math.ceil(FRAMES / cols) };
	const half = legs * 0.54;
	for (let i = 0; i < FRAMES; i++) {
		const x0 = (i % cols) * cell;
		const floor = Math.floor(i / cols) * cell + ground;
		const ankle = floor - thick / 2 - ink;
		const hip: Point = [x0 + cell / 2, ankle - legs + thick / 2 + (BOB[i % 4] ?? 0) * legs];
		const leg = (phase: number, grey: Grey) => {
			const foot = footAt(phase, stride, legs);
			const heel: Point = [hip[0] + foot.x, ankle - foot.lift];
			const [dx, dy] = [heel[0] - hip[0], heel[1] - hip[1]];
			const bend = Math.atan2(dy, dx) - Math.acos(Math.min(1, Math.hypot(dx, dy) / (2 * half)));
			const tilt = (foot.tilt * Math.PI) / 180;
			const knee: Point = [hip[0] + half * Math.cos(bend), hip[1] + half * Math.sin(bend)];
			// A tipped-back foot stands on its toe: the toe stays on the ground and the heel comes up.
			const drop = foot.lift === 0 ? Math.max(0, legs * 0.24 * Math.sin(tilt)) : 0;
			const raised: Point = [heel[0], heel[1] - drop];
			stroke(image, [hip, knee, raised, [raised[0] + legs * 0.24 * Math.cos(tilt), raised[1] + legs * 0.24 * Math.sin(tilt)]], thick, grey, ink);
		};
		leg(i / FRAMES + 0.5, FAR);
		const chest: Point = [hip[0], hip[1] - body + width / 2];
		stroke(image, chest[1] < hip[1] ? [hip, chest] : [hip], width, BODY, ink);
		const face: Point = [hip[0], hip[1] - body - head / 2];
		stroke(image, [face], head, BODY, ink);
		stroke(image, [[face[0] + head * 0.3, face[1]]], head * 0.14, 255, 0);
		leg(i / FRAMES, NEAR);
	}
	return image;
}

function main() {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: { head: { type: 'string' }, body: { type: 'string' }, legs: { type: 'string' }, width: { type: 'string' }, stride: { type: 'string' }, cell: { type: 'string' }, cols: { type: 'string' } },
	});
	const out = positionals[0];
	if (!out || positionals.length > 1 || !/\.png$/i.test(out) || !values.head || !values.body || !values.legs || !values.width) {
		throw new Error('usage: bun poseguide.ts <out.png> --head N --body N --legs N --width N [--stride N] [--cell 720] [--cols 4]');
	}
	const number = (value: string | undefined) => (value === undefined ? undefined : Number(value));
	const guide = poseGuide({ head: Number(values.head), body: Number(values.body), legs: Number(values.legs), width: Number(values.width), stride: number(values.stride), cell: number(values.cell), cols: number(values.cols) });
	writeRgba(guide.data, guide, out);
	return { out, size: `${guide.width}x${guide.height}`, frames: FRAMES };
}

if (import.meta.main) {
	try {
		console.log(JSON.stringify(main(), null, 2));
	} catch (error) {
		fail(error instanceof Error ? error.message : String(error));
	}
}
