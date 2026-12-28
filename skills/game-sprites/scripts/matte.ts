/**
 * Removes a flat key colour and leaves a soft edge.
 *
 * Ported from agent-sprite-forge shared/forge_matte.py (MIT, Copyright (c) 2026 0x0funky), see NOTICE.md.
 *
 * An edge pixel is a mix `C = a*F + (1-a)*K` of the subject colour F and the key
 * K. F is read from subject pixels nearby and `a` is solved for, so an edge
 * keeps its own colour and a partial alpha instead of a key-coloured rim.
 *
 * Contract
 * - Input: an opaque picture of the subject on one flat, bright, saturated colour
 *   (magenta, green, blue). The key is measured from the border.
 * - Output: straight (not premultiplied) RGBA of the same size. Fully clear
 *   pixels are 0,0,0,0.
 * - Refused, with an Error: a picture that is already transparent, a dark or
 *   unsaturated key, a border that is not one flat colour.
 * - Key enclosed by the subject is removed too, also when compression shifted it
 *   (video frames). A part of the subject painted in the key colour goes with
 *   it, so pick a key the subject does not use.
 * - Not for glow, smoke or glass: a key cannot recover them.
 *
 * Units: colours and alpha are 0 to 255, distances are pixels.
 *
 * CLI: bun matte.ts <in> <out.png> [--key #rrggbb]
 */

import { parseArgs } from 'node:util';
import { components, fail, load, percent, type Raster, writeRgba } from './image';

export type RGB = [number, number, number];

export interface MatteOptions {
	/** The key that was asked for, such as '#ff00ff'. Only needed when the subject covers much of the border. */
	key?: string;
}

const TUNING = {
	/** Weighted YCbCr distance from the key under which a pixel is background. */
	tBg: 18,
	/** Distance above which a pixel can lend its colour as subject colour. */
	tFg: 40,
	/** A pixel this share as key-dominant as the key, and under tFg, is background too. */
	keylike: 0.5,
	/** Width of the band that gets a solved alpha. */
	edge: 3,
	/** Search radius for subject colours. */
	radius: 4,
	/** A pocket pixel is at least this share as key-dominant as the key ... */
	pocket: 0.5,
	/** ... and its dominance is at least this share of its brightest channel. A key mixed with ink keeps it high; pink and purple paint do not. */
	pocketPurity: 0.6,
	/** Around an enclosed pocket, a patch this small of muddier key (share of dominance, of brightness) goes too. */
	crevicePixels: 300,
	crevice: 0.3,
	crevicePurity: 0.4,
	tau: 6,
	kappa: 0.6,
	temp: 0.4,
	alphaLow: 0.04,
	alphaHigh: 0.96,
	excessSlack: 3,
	/** Width of the band whose colour is cleaned of key, at most edge + radius. Video compression spreads a weak key tint past the soft edge ... */
	spill: 7,
	/** ... so past it only pixels under this share of the key's dominance are cleaned: stronger is pink or purple paint. Muted purple this near the rim still loses colour: paint such a subject on a green key. */
	spillShare: 0.3,
	referenceRadius: 10,
	speckSteps: 3,
};

export const parseHex = (value: string): RGB => {
	const match = /^#?([0-9a-f]{6})$/i.exec(value.trim());
	if (!match?.[1]) throw new Error(`'${value}' is not a colour: write #rrggbb`);
	const n = Number.parseInt(match[1], 16);
	return [n >> 16, (n >> 8) & 255, n & 255];
};
export const toHex = (c: RGB): string => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

const channels = (k: RGB) => ({
	high: [0, 1, 2].filter((c) => (k[c] ?? 0) > 127.5),
	low: [0, 1, 2].filter((c) => (k[c] ?? 0) <= 127.5),
});
/** How far the key's strong channels stand above its weak ones, read at offset `o`. */
const dominance = ({ high, low }: { high: number[]; low: number[] }) => {
	const [h0 = 0, h1 = h0] = high;
	const [l0 = 0, l1 = l0] = low;
	return (d: ArrayLike<number>, o: number) => Math.min(d[o + h0]!, d[o + h1]!) - Math.max(d[o + l0]!, d[o + l1]!);
};

export const median = (values: number[]) => {
	values.sort((a, b) => a - b);
	const m = values.length >> 1;
	return values.length % 2 ? values[m]! : (values[m - 1]! + values[m]!) / 2;
};

/**
 * The key colour, measured on a ring along the border (image models drift from
 * the colour asked for). Throws when the border is not a usable key.
 * `flat` 0.75 and the distance 32 are starting values: a noisy or JPEG ground
 * stays within 32 of its median, a gradient does not.
 */
export const measureKey = ({ data, width, height }: Raster, declared?: RGB): RGB => {
	const ring = Math.max(1, Math.min(8, Math.floor(Math.min(width, height) / 8)));
	const opaque: RGB[] = [];
	let total = 0;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			if (x >= ring && x < width - ring && y >= ring && y < height - ring) continue;
			total++;
			const o = (y * width + x) * 4;
			if (data[o + 3]! >= 250) opaque.push([data[o]!, data[o + 1]!, data[o + 2]!]);
		}
	}
	if (opaque.length < total / 2) {
		throw new Error('the border is already transparent: there is no key to remove, use the picture as it is');
	}
	const near = (set: RGB[], from: RGB, limit: number) =>
		set.filter((s) => Math.hypot(s[0] - from[0], s[1] - from[1], s[2] - from[2]) <= limit);
	const middle = (set: RGB[]) => [0, 1, 2].map((c) => Math.round(median(set.map((s) => s[c]!)))) as RGB;
	const candidates = declared ? near(opaque, declared, 160) : opaque;
	if (candidates.length < 0.12 * total) {
		throw new Error(`the border does not show ${toHex(declared!)}: check --key, or paint again with a free margin`);
	}
	const rough = middle(candidates);
	const close = near(candidates, rough, 48);
	const key = close.length ? middle(close) : rough;
	const flat = near(opaque, key, 32).length / total;
	if (flat < 0.75) {
		throw new Error(
			`the border is not one flat colour (${percent(flat * total, total)}% of it is near ${toHex(key)}): ` +
				'paint again on a flat key with a free margin, or pass --key if the subject covers the border',
		);
	}
	const { high, low } = channels(key);
	if (!high.length || !low.length || Math.max(...key) < 150 || dominance({ high, low })(key, 0) < 100) {
		throw new Error(
			`the key ${toHex(key)} is dark or unsaturated and would eat outlines and shadows: ` +
				'paint again on flat magenta (#ff00ff), green (#00ff00) or blue (#0000ff), whichever the subject does not use',
		);
	}
	return key;
};

/** Chebyshev distance to the nearest set pixel, two passes, capped at cap + 1. */
const distanceTo = (mask: Uint8Array, w: number, h: number, cap: number) => {
	const d = new Uint8Array(w * h);
	for (let p = 0; p < d.length; p++) d[p] = mask[p] ? 0 : cap + 1;
	const relax = (p: number, x: number, y: number, dx: number, dy: number) => {
		const nx = x + dx;
		const ny = y + dy;
		if (nx >= 0 && ny >= 0 && nx < w && ny < h && d[ny * w + nx]! + 1 < d[p]!) d[p] = d[ny * w + nx]! + 1;
	};
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const p = y * w + x;
			relax(p, x, y, -1, 0);
			relax(p, x, y, -1, -1);
			relax(p, x, y, 0, -1);
			relax(p, x, y, 1, -1);
		}
	}
	for (let y = h - 1; y >= 0; y--) {
		for (let x = w - 1; x >= 0; x--) {
			const p = y * w + x;
			relax(p, x, y, 1, 0);
			relax(p, x, y, 1, 1);
			relax(p, x, y, 0, 1);
			relax(p, x, y, -1, 1);
		}
	}
	return d;
};

/** Box sum over (2r+1)^2 with clipped edges, by integral image. */
const boxSum = (src: Float32Array, w: number, h: number, r: number) => {
	const t = new Float64Array((w + 1) * (h + 1));
	for (let y = 0; y < h; y++) {
		let row = 0;
		for (let x = 0; x < w; x++) {
			row += src[y * w + x]!;
			t[(y + 1) * (w + 1) + x + 1] = t[y * (w + 1) + x + 1]! + row;
		}
	}
	const out = new Float32Array(w * h);
	for (let y = 0; y < h; y++) {
		const y0 = Math.max(0, y - r) * (w + 1);
		const y1 = Math.min(h, y + r + 1) * (w + 1);
		for (let x = 0; x < w; x++) {
			const x0 = Math.max(0, x - r);
			const x1 = Math.min(w, x + r + 1);
			out[y * w + x] = t[y1 + x1]! - t[y0 + x1]! - t[y1 + x0]! + t[y0 + x0]!;
		}
	}
	return out;
};

export const softMatte = (image: Raster, options: MatteOptions = {}): Raster & { key: RGB } => {
	const t = TUNING;
	const { data, width: w, height: h } = image;
	const n = w * h;
	const K = measureKey(image, options.key ? parseHex(options.key) : undefined);
	const { high, low } = channels(K);
	const dom = dominance({ high, low });
	const luma = [0.299, 0.587, 0.114];
	const lumaGain = high.reduce((s, c) => s + luma[c]!, 0);

	// YCbCr relative to the key: D = S(C) - S(K).
	const toS = (r: number, g: number, b: number): RGB => [
		0.299 * r + 0.587 * g + 0.114 * b,
		-0.168736 * r - 0.331264 * g + 0.5 * b,
		0.5 * r - 0.418688 * g - 0.081312 * b,
	];
	const SK = toS(...K);
	const D = new Float32Array(n * 3);
	const dist0 = new Float32Array(n);
	const keyness = new Float32Array(n);
	const bg = new Uint8Array(n);
	const keyKeyness = dom(K, 0);
	for (let i = 0; i < n; i++) {
		const o = i * 4;
		const s = toS(data[o]!, data[o + 1]!, data[o + 2]!);
		const d0 = s[0] - SK[0];
		const d1 = s[1] - SK[1];
		const d2 = s[2] - SK[2];
		D[i * 3] = d0;
		D[i * 3 + 1] = d1;
		D[i * 3 + 2] = d2;
		dist0[i] = Math.sqrt(d0 * d0 + d1 * d1 + d2 * d2);
		keyness[i] = dom(data, o);
		bg[i] = dist0[i]! <= t.tBg || (keyness[i]! >= t.keylike * keyKeyness && dist0[i]! < t.tFg) ? 1 : 0;
	}

	const brightest = (i: number) => Math.max(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
	/** Mostly key, whatever it is mixed with. */
	const keyish = (i: number) => keyness[i]! >= t.pocket * keyKeyness && keyness[i]! >= t.pocketPurity * brightest(i);
	// Pockets: key enclosed by the subject that compression shifted too far to pass above (between a blade
	// and a hand, inside a curl). Only pixels more than 2 px from the background qualify: closer than that
	// is an outer edge, which the alpha solve below handles.
	const near = distanceTo(bg, w, h, 2);
	for (let i = 0; i < n; i++) {
		if (near[i]! > 2 && keyish(i)) bg[i] = 1;
	}

	// Crevices: compression muddies the key at the tip of a pocket until it looks like pink paint. Only a
	// small patch that touches enclosed background counts, so a pink or purple part of the subject stays.
	const outside = components(
		w,
		h,
		(p) => bg[p] === 1,
		() => true,
	);
	const open = new Uint8Array(outside.count + 1);
	for (let x = 0; x < w; x++) open[outside.labels[x]!] = open[outside.labels[(h - 1) * w + x]!] = 1;
	for (let y = 0; y < h; y++) open[outside.labels[y * w]!] = open[outside.labels[y * w + w - 1]!] = 1;
	const muddy = components(
		w,
		h,
		(p) => !bg[p] && keyness[p]! >= t.crevice * keyKeyness && keyness[p]! >= t.crevicePurity * brightest(p),
		() => true,
	);
	const size = new Int32Array(muddy.count + 1);
	const inPocket = new Uint8Array(muddy.count + 1);
	for (let p = 0; p < n; p++) {
		const patch = muddy.labels[p]!;
		if (!patch) continue;
		size[patch]!++;
		const x = p % w;
		for (const q of [x > 0 ? p - 1 : p, x < w - 1 ? p + 1 : p, p >= w ? p - w : p, p + w < n ? p + w : p]) {
			if (bg[q] && !open[outside.labels[q]!]) inPocket[patch] = 1;
		}
	}
	for (let p = 0; p < n; p++) {
		const patch = muddy.labels[p]!;
		if (inPocket[patch] && size[patch]! <= t.crevicePixels) bg[p] = 1;
	}

	const depth = distanceTo(bg, w, h, t.edge + t.radius);

	const alpha = new Float32Array(n);
	const out = new Float32Array(n * 3);
	const zone: number[] = [];
	for (let i = 0; i < n; i++) {
		alpha[i] = bg[i] ? 0 : 1;
		out[i * 3] = data[i * 4]!;
		out[i * 3 + 1] = data[i * 4 + 1]!;
		out[i * 3 + 2] = data[i * 4 + 2]!;
		if (!bg[i] && (depth[i]! <= t.edge || dist0[i]! < t.tFg)) zone.push(i);
	}

	// Edge band: project the pixel onto each key -> neighbour line, soft-min over neighbours.
	const disk: Array<[number, number]> = [];
	for (let dy = -t.radius; dy <= t.radius; dy++) {
		for (let dx = -t.radius; dx <= t.radius; dx++) {
			if ((dx || dy) && dx * dx + dy * dy <= t.radius * t.radius + t.radius) disk.push([dx, dy]);
		}
	}
	const F = new Float32Array(zone.length * 3);
	zone.forEach((i, z) => {
		const x = i % w;
		const y = (i - x) / w;
		const allow = t.tau + t.kappa * dist0[i]!;
		const c0 = D[i * 3]!;
		const c1 = D[i * 3 + 1]!;
		const c2 = D[i * 3 + 2]!;
		let ws = 0;
		let as = 0;
		let r = 0;
		let g = 0;
		let b = 0;
		for (const [dx, dy] of disk) {
			const q = Math.min(h - 1, Math.max(0, y + dy)) * w + Math.min(w - 1, Math.max(0, x + dx));
			if (!(depth[q]! > depth[i]! && dist0[q]! >= t.tFg)) continue;
			const v0 = D[q * 3]!;
			const v1 = D[q * 3 + 1]!;
			const v2 = D[q * 3 + 2]!;
			const a = (c0 * v0 + c1 * v1 + c2 * v2) / Math.max(v0 * v0 + v1 * v1 + v2 * v2, 1e-3);
			if (!(a > 0 && a <= 1)) continue;
			if ((c0 - a * v0) ** 2 + (c1 - a * v1) ** 2 + (c2 - a * v2) ** 2 > allow * allow) continue;
			const weight = Math.exp(-a / t.temp);
			ws += weight;
			as += weight * a;
			r += weight * data[q * 4]!;
			g += weight * data[q * 4 + 1]!;
			b += weight * data[q * 4 + 2]!;
		}
		const raw = ws > 0 ? as / ws : dist0[i]! >= t.tFg ? 1 : 0;
		alpha[i] = Math.min(1, Math.max(0, (raw - t.alphaLow) / (t.alphaHigh - t.alphaLow)));
		F[z * 3] = ws > 0 ? r / ws : data[i * 4]!;
		F[z * 3 + 1] = ws > 0 ? g / ws : data[i * 4 + 1]!;
		F[z * 3 + 2] = ws > 0 ? b / ws : data[i * 4 + 2]!;
	});

	// Alpha never drops stepping inward.
	for (let k = 2; k <= t.edge; k++) {
		const before = alpha.slice();
		for (const i of zone) {
			if (depth[i] !== k) continue;
			const x = i % w;
			const y = (i - x) / w;
			for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1); ny++) {
				for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx++) {
					const q = ny * w + nx;
					if (depth[q] === k - 1) alpha[i] = Math.max(alpha[i]!, before[q]!);
				}
			}
		}
	}

	// Colour: the neighbours' chroma at the pixel's own un-mixed luma.
	const clamp = (v: number) => Math.min(255, Math.max(0, v));
	zone.forEach((i, z) => {
		const a = alpha[i]!;
		const s = toS(F[z * 3]!, F[z * 3 + 1]!, F[z * 3 + 2]!);
		const unmixed = SK[0] + D[i * 3]! / Math.max(a, 1e-3);
		const Y = clamp(s[0] + Math.min(1, Math.max(0, a)) * (unmixed - s[0]));
		out[i * 3] = clamp(Y + 1.402 * s[2]);
		out[i * 3 + 1] = clamp(Y - 0.344136 * s[1] - 0.714136 * s[2]);
		out[i * 3 + 2] = clamp(Y + 1.772 * s[1]);
	});

	// Despill: near the edge, key dominance stays within the deep interior's local level, luma kept.
	const num = new Float32Array(n);
	const den = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		if (!bg[i] && depth[i]! > t.edge) {
			num[i] = Math.max(keyness[i]!, 0);
			den[i] = 1;
		}
	}
	const sumNum = boxSum(num, w, h, t.referenceRadius);
	const sumDen = boxSum(den, w, h, t.referenceRadius);
	for (let i = 0; i < n; i++) {
		if (!(alpha[i]! > 0 && depth[i]! <= t.spill)) continue;
		if (depth[i]! > t.edge && keyness[i]! >= t.spillShare * keyKeyness) continue;
		const cut = Math.max(0, dom(out, i * 3) - (sumNum[i]! / Math.max(sumDen[i]!, 1) + t.excessSlack));
		if (cut === 0) continue;
		for (const c of high) out[i * 3 + c] = out[i * 3 + c]! - cut;
		for (let c = 0; c < 3; c++) out[i * 3 + c] = clamp(out[i * 3 + c]! + lumaGain * cut);
	}

	// Specks: alpha survives only within a few steps of alpha >= 0.5.
	const solid = new Uint8Array(n);
	for (let i = 0; i < n; i++) solid[i] = alpha[i]! >= 0.5 ? 1 : 0;
	for (let step = 0; step < t.speckSteps; step++) {
		const before = solid.slice();
		for (let i = 0; i < n; i++) {
			if (before[i] || alpha[i]! <= 0) continue;
			const x = i % w;
			const y = (i - x) / w;
			for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1) && !solid[i]; ny++) {
				for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx++) {
					if (before[ny * w + nx]) {
						solid[i] = 1;
						break;
					}
				}
			}
		}
	}

	const rgba = Buffer.alloc(n * 4);
	for (let i = 0; i < n; i++) {
		const a = Math.min(Math.round((solid[i] ? alpha[i]! : 0) * 255), data[i * 4 + 3]!);
		if (a === 0) continue;
		rgba[i * 4] = Math.round(out[i * 3]!);
		rgba[i * 4 + 1] = Math.round(out[i * 3 + 1]!);
		rgba[i * 4 + 2] = Math.round(out[i * 3 + 2]!);
		rgba[i * 4 + 3] = a;
	}
	return { data: rgba, width: w, height: h, key: K };
};

if (import.meta.main) {
	try {
		const { values, positionals } = parseArgs({ allowPositionals: true, options: { key: { type: 'string' } } });
		const [input, output] = positionals;
		if (!input || !output) throw new Error('usage: bun matte.ts <in> <out.png> [--key #rrggbb]');
		const matte = softMatte(await load(input), values);
		writeRgba(matte.data, matte, output);
		let clear = 0;
		let soft = 0;
		for (let p = 0; p < matte.width * matte.height; p++) {
			const a = matte.data[p * 4 + 3]!;
			if (a === 0) clear++;
			else if (a < 255) soft++;
		}
		const total = matte.width * matte.height;
		console.log(
			JSON.stringify({
				out: output,
				width: matte.width,
				height: matte.height,
				key: toHex(matte.key),
				clear_pct: percent(clear, total),
				soft_pct: percent(soft, total),
			}),
		);
	} catch (error) {
		fail(error instanceof Error ? error.message : String(error));
	}
}
