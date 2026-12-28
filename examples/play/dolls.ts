/** The straw men, drawn by code at one pixel size: a small one, one that throws, and the big one. */

import type { FoeKind } from './rules';

export interface Doll { canvas: HTMLCanvasElement; white: HTMLCanvasElement; ice: HTMLCanvasElement; w: number; h: number }

const INK = '#2a1828';

export const sheet = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h });

/** A copy with a colour laid over what is drawn. */
export function tint(source: HTMLCanvasElement | HTMLImageElement, colour: string, share: number) {
	const copy = sheet(source.width, source.height);
	const pen = copy.getContext('2d')!;
	pen.drawImage(source, 0, 0);
	pen.globalCompositeOperation = 'source-atop';
	pen.globalAlpha = share;
	pen.fillStyle = colour;
	pen.fillRect(0, 0, copy.width, copy.height);
	return copy;
}

function make(w: number, h: number, draw: (box: (colour: string, x: number, y: number, bw: number, bh: number) => void, cut: (x: number, y: number) => void) => void): Doll {
	const canvas = sheet(w, h);
	const pen = canvas.getContext('2d')!;
	draw(
		(colour, x, y, bw, bh) => {
			pen.fillStyle = colour;
			pen.fillRect(Math.round(x), Math.round(y), Math.round(bw), Math.round(bh));
		},
		(x, y) => pen.clearRect(Math.round(x), Math.round(y), 1, 1),
	);
	return { canvas, white: tint(canvas, '#fff6e0', 1), ice: tint(canvas, '#4aa8e8', 0.62), w, h };
}

/** `cloth` is the scarf and belt, `hat` the brim and crown. `k` stretches the body, not the pixels. */
const doll = (k: number, cloth: [string, string], hat: [string, string], mood: 'smile' | 'grin' | 'angry') =>
	make(Math.round(64 * k), Math.round(92 * k), (box, cut) => {
		const at = (n: number) => Math.round(n * k);
		const c = at(32);
		const part = (colour: string, x: number, y: number, w: number, h: number) => box(colour, at(x), at(y), at(x + w) - at(x), at(y + h) - at(y));
		part(INK, 28, 40, 8, 52); part('#7a4a35', 29, 40, 6, 52); part('#a9694a', 33, 40, 2, 52);
		part(INK, 5, 36, 54, 7); part('#7a4a35', 6, 37, 52, 5); part('#a9694a', 6, 37, 52, 1);
		for (let i = 0; i < 3 * k; i++) for (const side of [-1, 1]) box(i % 2 ? '#e8bd5e' : '#b9853c', c + side * at(27) - i * 3 * side - 1, at(40), 2, at(9) + (i % 3));
		part(INK, 18, 33, 28, 34); part('#c79a5a', 19, 34, 26, 32); part('#a87a45', 19, 34, 8, 32); part('#e2bd7b', 40, 34, 5, 32);
		for (let y = 40; y < 66; y += 6 / k) box('#8b6238', at(21), at(y), at(22), 1);
		part(cloth[0], 19, 52, 26, 4); part(cloth[1], 38, 52, 7, 4);
		for (let x = at(19); x < at(45); x += 3) box((x / 3) % 2 < 1 ? '#e8bd5e' : '#b9853c', x, at(66), 2, at(5) + ((x * 7) % 5));
		part(INK, 20, 12, 24, 23); part('#dcb87f', 21, 13, 22, 21); part('#b98f58', 21, 13, 6, 21); part('#f1d7a4', 39, 14, 4, 18);
		for (const x of [27, 36]) {
			part(INK, x, 20, 3, 3);
			box(mood === 'angry' ? '#e8432e' : '#f1d7a4', at(x), at(20), k > 1 ? 2 : 1, k > 1 ? 2 : 1);
		}
		if (mood === 'angry') for (let i = 0; i < 6 * k; i++) {
			box(INK, at(24) + i, at(16) + Math.floor(i / 2), 1, 2);
			box(INK, at(42) - i, at(16) + Math.floor(i / 2), 1, 2);
		}
		else for (const x of [24, 39]) part('#c9785a', x, 25, 3, 2);
		// A stitched mouth.
		const wide = mood === 'smile' ? 11 : 15;
		for (let i = 0; i <= wide * k; i++) {
			const u = i / (wide * k);
			const y = at(28) + (mood === 'angry' ? -1 : 1) * Math.round(Math.sin(u * Math.PI) * (mood === 'grin' ? 2.6 : 2) * k) + (mood === 'angry' ? at(2) : 0);
			box(INK, c + at(1) - at(wide / 2) + i, y, 1, 1);
			if (i % 3 === 0) box(INK, c + at(1) - at(wide / 2) + i, y - 1, 1, 3);
		}
		for (const x of [at(20), at(44) - 1]) cut(x, at(34));
		part(cloth[0], 22, 33, 20, 3); part(cloth[1], 38, 33, 4, 3);
		part(INK, 14, 9, 36, 6); part(hat[0], 15, 10, 34, 4); part(hat[1], 15, 10, 34, 1);
		part(INK, 20, 2, 24, 9); part(hat[0], 21, 3, 22, 7); part(hat[1], 21, 3, 22, 2); part('#f0c34a', 31, 5, 3, 3);
	});

export const DOLLS: Record<FoeKind, Doll> = {
	straw: doll(1, ['#b23a30', '#e05a42'], ['#8a5030', '#b8743f'], 'smile'),
	thrower: doll(0.9, ['#3c7f4a', '#6fb45a'], ['#3f5a72', '#6d8ea3'], 'grin'),
	boss: doll(1.62, ['#6d2f7c', '#a64fae'], ['#4a2435', '#7c3a4c'], 'angry'),
};
