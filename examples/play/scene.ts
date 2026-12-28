/**
 * The backdrop: the sertão of north-east Brazil at the end of the day. Every
 * layer is drawn by code, once, into a strip that repeats sideways.
 *
 * Units: art pixels, y down. Layers move slower the farther they are
 * (skills/game-sprites/references/parallax.md).
 */

import { hash01 } from '../../skills/game-vfx/scripts/vfx/rng';

const SKY = ['#231a45', '#2d1f52', '#3c265f', '#50306b', '#693b73', '#854874', '#a35870', '#c06d66', '#d98659', '#eda351', '#f8c15f'];
const STRIP = 640;
/** The order in which pixels change colour between two bands of sky. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

type Pen = CanvasRenderingContext2D;

const strip = (width: number, height: number, draw: (g: Pen) => void): HTMLCanvasElement => {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	draw(canvas.getContext('2d')!);
	return canvas;
};
const rect = (g: Pen, colour: string, x: number, y: number, w: number, h: number) => {
	g.fillStyle = colour;
	g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};
/** Draws a shape three times, so that one that crosses the edge comes back in on the other side. */
const wrap = (x: number, draw: (x: number) => void) => {
	for (const shift of [-STRIP, 0, STRIP]) draw(x + shift);
};

function sky(w: number, h: number, horizon: number): HTMLCanvasElement {
	return strip(w, h, (g) => {
		for (let y = 0; y < h; y++) {
			const at = Math.min(1, y / horizon) ** 1.25 * (SKY.length - 1);
			for (let x = 0; x < w; x++) {
				const step = Math.floor(at + (BAYER[(y & 3) * 4 + (x & 3)]! + 0.5) / 16);
				g.fillStyle = SKY[Math.min(SKY.length - 1, step)]!;
				g.fillRect(x, y, 1, 1);
			}
		}
		for (let i = 0; i < w / 5; i++) {
			const y = hash01(i, 2) ** 2 * horizon * 0.5;
			rect(g, hash01(i, 3) > 0.7 ? '#fff1c9' : '#9c83b8', hash01(i, 1) * w, y, 1, 1);
		}
		const [cx, cy, r] = [w * 0.72, horizon - 76, 25];
		for (let y = -r - 14; y <= r + 14; y++) {
			for (let x = -r - 14; x <= r + 14; x++) {
				const d = Math.hypot(x, y);
				if (d <= r) rect(g, d < r - 5 ? '#fff3cf' : '#ffe39a', cx + x, cy + y, 1, 1);
				else if ((r + 14 - d) / 14 > (BAYER[((y + 64) & 3) * 4 + ((x + 64) & 3)]! + 0.5) / 16) rect(g, '#fbd07a', cx + x, cy + y, 1, 1);
			}
		}
		// Thin clouds across the light.
		for (let i = 0; i < 9; i++) {
			const [x, y, len] = [hash01(i, 11) * w, horizon * (0.42 + hash01(i, 12) * 0.42), 24 + hash01(i, 13) * 60];
			rect(g, '#7a4275', x, y, len, 2);
			rect(g, '#f0a765', x + 5, y + 2, len - 12, 1);
		}
	});
}

/** Flat-topped hills (chapadas), the side to the sun lit. */
function mesas(seed: number, base: number, colours: [body: string, light: string, dark: string], tall: number): HTMLCanvasElement {
	return strip(STRIP, base, (g) => {
		for (let i = 0; i < 7; i++) {
			const x = (i / 7) * STRIP + hash01(seed, i) * 50;
			const height = Math.round(tall * (0.45 + hash01(seed, i, 1) * 0.55));
			const top = 34 + hash01(seed, i, 2) * 60;
			wrap(x, (at) => {
				for (let y = 0; y < height; y++) {
					// A steep cliff on top, then a slope of fallen earth.
					const out = y < height * 0.4 ? Math.floor(y / 6) : Math.floor(height * 0.07 + (y - height * 0.4) * 1.1);
					const row = base - height + y;
					rect(g, colours[0], at - out, row, top + out * 2, 1);
					rect(g, colours[1], at + top + out - 3 - ((y * 7) % 3), row, 3 + ((y * 7) % 3), 1);
					if (y % 9 === 4 && y < height * 0.5) rect(g, colours[2], at + 4, row, top * 0.55, 1);
				}
			});
		}
		rect(g, colours[0], 0, base - 7, STRIP, 7);
	});
}

/** A mandacaru: one column, arms that turn up, ribs, and a light rim on the side of the sun. */
function cactus(g: Pen, x: number, ground: number, h: number, colours: [body: string, light: string, dark: string], seed: number) {
	const thick = Math.max(3, Math.round(h / 9));
	const column = (cx: number, top: number, bottom: number, w: number) => {
		rect(g, colours[0], cx, top + 1, w, bottom - top - 1);
		rect(g, colours[0], cx + 1, top, w - 2, 1);
		rect(g, colours[1], cx + w - 1, top + 1, 1, bottom - top - 1);
		if (w > 4) rect(g, colours[2], cx + Math.floor(w / 2) - 1, top + 2, 1, bottom - top - 2);
	};
	column(x, ground - h, ground, thick);
	for (const [i, side] of [-1, 1, -1].entries()) {
		if (i === 2 && h < 40) break;
		const from = ground - h * (0.32 + 0.17 * i + hash01(seed, i) * 0.08);
		const reach = thick + 2 + hash01(seed, i, 1) * thick;
		const arm = Math.max(3, thick - 1);
		const ax = side > 0 ? x + thick + reach - arm : x - reach;
		rect(g, colours[0], Math.min(ax, x), from, Math.abs(ax - x) + arm, arm);
		column(ax, from - h * (0.24 + hash01(seed, i, 2) * 0.22), from + arm, arm);
	}
}

function hills(base: number): HTMLCanvasElement {
	const c: [string, string, string] = ['#472a4e', '#c06a58', '#38213f'];
	return strip(STRIP, base, (g) => {
		for (let x = 0; x < STRIP; x++) {
			const a = (x / STRIP) * Math.PI * 2;
			const h = Math.round(17 + Math.sin(a * 2) * 6 + Math.sin(a * 5 + 1) * 3);
			rect(g, c[0], x, base - h, 1, h);
			if (Math.sin(a * 2 + 0.6) > -0.2 && (x & 1) === 0) rect(g, '#7a4458', x, base - h, 1, 1);
		}
		for (let i = 0; i < 8; i++) {
			// Spread out, and clear of the house.
			const x = (((i + 0.2 + hash01(41, i) * 0.5) / 8) * (STRIP - 90) + 270) % STRIP;
			wrap(x, (at) => cactus(g, at, base - 5, 44 + hash01(42, i) * 34, c, i));
		}
		// A house of clay and sticks, with a lamp already on.
		const [hx, hy] = [212, base - 13];
		rect(g, '#5b3450', hx, hy - 20, 44, 26);
		rect(g, '#8c4c55', hx + 32, hy - 20, 12, 26);
		for (let i = 0; i < 9; i++) rect(g, '#34203f', hx - 5 + i, hy - 20 - i, 54 - i * 2, 1);
		rect(g, '#2a1936', hx + 19, hy - 9, 8, 15);
		rect(g, '#ffd778', hx + 6, hy - 11, 7, 7);
		rect(g, '#2a1936', hx + 9, hy - 11, 1, 7);
	});
}

/** São João flags on a line between poles. */
function flags(height: number): HTMLCanvasElement {
	const colours = ['#e8b23a', '#d8463c', '#3f9a93', '#f0e2c0', '#c75a8c'];
	return strip(STRIP, height, (g) => {
		for (const pole of [0, 320]) {
			rect(g, '#2b1a33', pole + 1, 8, 3, height - 8);
			rect(g, '#a5605a', pole + 4, 8, 1, height - 8);
			for (let i = 0; i < 320; i++) {
				const y = 10 + Math.round(22 * (1 - ((i - 160) / 160) ** 2));
				rect(g, '#2b1a33', pole + i, y, 1, 1);
				if (i % 16 !== 8 || i > 312) continue;
				const colour = colours[Math.floor((pole + i) / 16) % colours.length]!;
				rect(g, colour, pole + i, y + 1, 9, 8);
				for (let k = 0; k < 4; k++) {
					rect(g, colour, pole + i, y + 9 + k, 4 - k, 1);
					rect(g, colour, pole + i + 5 + k, y + 9 + k, 4 - k, 1);
				}
			}
		}
	});
}

function floor(depth: number): HTMLCanvasElement {
	return strip(STRIP, depth, (g) => {
		rect(g, '#6b3a4a', 0, 0, STRIP, depth);
		rect(g, '#c9785a', 0, 0, STRIP, 1);
		rect(g, '#96504f', 0, 1, STRIP, 2);
		for (let y = 9; y < depth; y++) {
			const dark = Math.min(1, (y - 9) / 44);
			for (let x = 0; x < STRIP; x++) if (dark > (BAYER[(y & 3) * 4 + (x & 3)]! + 0.5) / 16) rect(g, '#432743', x, y, 1, 1);
		}
		for (let y = 64; y < depth; y++) rect(g, '#2a1936', 0, y, STRIP, 1);
		// Cracked earth and stones.
		for (let i = 0; i < 70; i++) {
			const [x, y, w] = [hash01(71, i) * STRIP, 6 + hash01(72, i) * 40, 3 + hash01(73, i) * 9];
			wrap(x, (at) => {
				rect(g, '#4a2a44', at, y, w, 1);
				if (i % 3 === 0) rect(g, '#4a2a44', at + w / 2, y, 1, 3);
				if (i % 5 === 0) {
					rect(g, '#573148', at, y - 2, 5, 3);
					rect(g, '#b56a58', at + 1, y - 3, 4, 1);
				}
			});
		}
		for (let i = 0; i < 44; i++) {
			const x = hash01(81, i) * STRIP;
			wrap(x, (at) => {
				for (let k = 0; k < 4; k++) rect(g, k % 2 ? '#d99a55' : '#8d5a4a', at + k * 2, 0, 1, 1 + ((i + k) % 3));
			});
		}
	});
}

/** Draws everything behind the characters. `camera` is the world x of the left edge. */
export type Backdrop = (g: Pen, camera: number) => void;

/** Layers for a view of `w` by `h` with the path at `ground`. */
export function createBackdrop(w: number, h: number, ground: number): Backdrop {
	const air = sky(w, h, ground);
	const layers = [
		{ image: mesas(7, 92, ['#7c4470', '#b86467', '#6c3a68'], 74), y: ground - 92, speed: 0.08 },
		{ image: mesas(23, 60, ['#5f3560', '#a5575c', '#502c56'], 46), y: ground - 60, speed: 0.18 },
		{ image: hills(96), y: ground - 96, speed: 0.4 },
		{ image: flags(150), y: ground - 150, speed: 1 },
		{ image: floor(h - ground), y: ground, speed: 1 },
	];
	return (g, camera) => {
		g.drawImage(air, 0, 0);
		for (const layer of layers) {
			const shift = ((Math.round(camera * layer.speed) % STRIP) + STRIP) % STRIP;
			for (let x = -shift; x < w; x += STRIP) g.drawImage(layer.image, x, layer.y);
		}
	};
}
