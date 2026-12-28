/**
 * Draws into a frame with two buffers.
 *
 * - `color`: straight-alpha RGBA. Solid pixels have alpha 255. Alpha between is
 *   for smoke and vapour only.
 * - `emission`: light to add on top, RGB (alpha 255 where lit, 0 where not).
 *
 * Coordinates: local art pixels around the effect's contact point, x east, y
 * down, facing east. The painter mirrors and rotates them; a shape covers a
 * pixel when the pixel's centre is inside it, with no anti-aliasing.
 *
 * With `dither: true` translucent writes become a 4x4 ordered dither of solid
 * pixels (a style choice, off by default).
 *
 * Ported from pixelfx src/core/painter.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

import { type Color, withAlpha } from './color';

export interface Frame {
	w: number;
	h: number;
	color: Uint32Array;
	emission: Uint32Array;
}

export const createFrame = (w: number, h: number): Frame => ({
	w,
	h,
	color: new Uint32Array(w * h),
	emission: new Uint32Array(w * h),
});

/** Source over destination, both straight alpha. */
export function over(src: Color, dst: Color): Color {
	const sa = (src >>> 24) / 255;
	if (sa >= 1) return src >>> 0;
	if (sa <= 0) return dst >>> 0;
	const da = (dst >>> 24) / 255;
	const a = sa + da * (1 - sa);
	const k = sa / a;
	const r = Math.round((src & 255) * k + (dst & 255) * (1 - k));
	const g = Math.round(((src >>> 8) & 255) * k + ((dst >>> 8) & 255) * (1 - k));
	const b = Math.round(((src >>> 16) & 255) * k + ((dst >>> 16) & 255) * (1 - k));
	return ((Math.round(a * 255) << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

/** Light added to an opaque colour, per channel, capped. */
export function addLight(base: Color, light: Color): Color {
	const r = Math.min(255, (base & 255) + (light & 255));
	const g = Math.min(255, ((base >>> 8) & 255) + ((light >>> 8) & 255));
	const b = Math.min(255, ((base >>> 16) & 255) + ((light >>> 16) & 255));
	return ((base & 0xff000000) | (b << 16) | (g << 8) | r) >>> 0;
}

/** What a player sees: the frame over an opaque background, as opaque pixels. */
export function composite(frame: Frame, background: Color, out = new Uint32Array(frame.w * frame.h)): Uint32Array {
	for (let i = 0; i < out.length; i++) {
		out[i] = addLight(over(frame.color[i] ?? 0, background), frame.emission[i] ?? 0);
	}
	return out;
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/** A screen-space scalar field, for smoke and fire that read as one body. */
export class Field {
	readonly density: Float32Array;
	/** The box that holds every puff: left, top, right, bottom, all inside. */
	readonly box: [number, number, number, number] = [0, 0, -1, -1];
	private readonly sum: Float32Array;
	private readonly shine: Float32Array;
	private readonly near: Float32Array;

	constructor(
		readonly w: number,
		readonly h: number,
	) {
		this.density = new Float32Array(w * h);
		this.sum = new Float32Array(w * h);
		this.shine = new Float32Array(w * h);
		this.near = new Float32Array(w * h);
	}

	clear(): void {
		this.density.fill(0);
		this.sum.fill(0);
		this.shine.fill(0);
		this.near.fill(0);
		this.box.splice(0, 4, this.w, this.h, -1, -1);
	}

	/** Add a round puff. `value` (heat, warmth) is averaged by density. */
	splat(x: number, y: number, r: number, weight: number, value: number): void {
		if (r <= 0.5 || weight <= 0) return;
		const x1 = Math.min(this.w - 1, Math.ceil(x + r));
		const y1 = Math.min(this.h - 1, Math.ceil(y + r));
		const x0 = Math.max(0, Math.floor(x - r));
		const y0 = Math.max(0, Math.floor(y - r));
		const [left, top, right, bottom] = this.box;
		this.box.splice(0, 4, Math.min(left, x0), Math.min(top, y0), Math.max(right, x1), Math.max(bottom, y1));
		for (let py = y0; py <= y1; py++) {
			for (let px = x0; px <= x1; px++) {
				const q = 1 - ((px + 0.5 - x) ** 2 + (py + 0.5 - y) ** 2) / (r * r);
				if (q <= 0) continue;
				const d = q * q * weight;
				const i = py * this.w + px;
				this.density[i] = (this.density[i] ?? 0) + d;
				this.sum[i] = (this.sum[i] ?? 0) + d * value;
				// each puff as a ball lit from the upper left of the screen
				const lambert = -0.55 * ((px + 0.5 - x) / r) - 0.83 * ((py + 0.5 - y) / r);
				// the nearest puff dominates, so each keeps its own round shading
				const own = d ** 4;
				this.shine[i] = (this.shine[i] ?? 0) + own * lambert;
				this.near[i] = (this.near[i] ?? 0) + own;
			}
		}
	}

	get(x: number, y: number): number {
		return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : (this.density[y * this.w + x] ?? 0);
	}

	value(x: number, y: number): number {
		const d = this.get(x, y);
		return d > 0 ? (this.sum[y * this.w + x] ?? 0) / d : 0;
	}

	/** How the puffs around a pixel face the light, about -1 (shade) to 1. */
	light(x: number, y: number): number {
		if (this.get(x, y) <= 0) return 0;
		const own = this.near[y * this.w + x] ?? 0;
		return own > 0 ? (this.shine[y * this.w + x] ?? 0) / own : 0;
	}
}

export interface PainterOptions {
	/** The effect's contact point, in frame pixels. */
	x: number;
	y: number;
	flip?: boolean;
	/** Radians, clockwise on screen. */
	angle?: number;
	dither?: boolean;
	/** Scales all emission. Below 1 reduces flashes. */
	glow?: number;
}

type Point = readonly [number, number];
type Shader = (x: number, y: number) => Color;

export class Painter {
	private readonly tx: number;
	private readonly ty: number;
	private readonly fx: number;
	private readonly cs: number;
	private readonly sn: number;
	private readonly dithered: boolean;
	private readonly glowScale: number;
	private scratch: Field | undefined;

	constructor(
		readonly frame: Frame,
		options: PainterOptions,
	) {
		this.tx = options.x;
		this.ty = options.y;
		this.fx = options.flip ? -1 : 1;
		this.cs = Math.cos(options.angle ?? 0);
		this.sn = Math.sin(options.angle ?? 0);
		this.dithered = options.dither ?? false;
		this.glowScale = options.glow ?? 1;
	}

	toScreen(x: number, y: number): [number, number] {
		return [
			this.tx + x * this.fx * this.cs - y * this.sn,
			this.ty + x * this.fx * this.sn + y * this.cs,
		];
	}

	/**
	 * Local coordinates of a point given upright: `x` px the way the effect faces,
	 * `y` px down the screen. For what falls or rises while the rest is aimed.
	 */
	upright(x: number, y: number): [number, number] {
		return this.toLocal(this.tx + x * (this.fx * this.cs < 0 ? -1 : 1), this.ty + y);
	}

	toLocal(sx: number, sy: number): [number, number] {
		const dx = sx - this.tx;
		const dy = sy - this.ty;
		return [(dx * this.cs + dy * this.sn) * this.fx, -dx * this.sn + dy * this.cs];
	}

	/** Write one screen pixel. Alpha 0 does nothing, 255 replaces, between blends. */
	put(sx: number, sy: number, c: Color): void {
		const a = c >>> 24;
		const { w, h, color } = this.frame;
		if (a === 0 || sx < 0 || sy < 0 || sx >= w || sy >= h) return;
		const i = sy * w + sx;
		if (a === 255) color[i] = c;
		else if (!this.dithered) color[i] = over(c, color[i] ?? 0);
		else if (a / 255 > (BAYER[((sy & 3) << 2) | (sx & 3)] ?? 1)) color[i] = (c | 0xff000000) >>> 0;
	}

	/** Add light to one screen pixel, `k` from 0 to 1. */
	add(sx: number, sy: number, c: Color, k: number): void {
		const s = Math.min(1, k) * this.glowScale;
		const { w, h, emission } = this.frame;
		if (s <= 0.004 || sx < 0 || sy < 0 || sx >= w || sy >= h) return;
		const i = sy * w + sx;
		const light = (0xff000000 | (((((c >>> 16) & 255) * s) | 0) << 16) | (((((c >>> 8) & 255) * s) | 0) << 8) | (((c & 255) * s) | 0)) >>> 0;
		emission[i] = addLight((emission[i] ?? 0) | 0xff000000, light);
	}

	// ---- local coordinates

	px(x: number, y: number, c: Color): void {
		const [sx, sy] = this.toScreen(Math.floor(x) + 0.5, Math.floor(y) + 0.5);
		this.put(Math.floor(sx), Math.floor(sy), c);
	}

	light(x: number, y: number, c: Color, k = 1): void {
		const [sx, sy] = this.toScreen(Math.floor(x) + 0.5, Math.floor(y) + 0.5);
		this.add(Math.floor(sx), Math.floor(sy), c, k);
	}

	/** Visit every screen pixel whose centre falls near the local box, with that centre in local space. */
	each(x0: number, y0: number, x1: number, y1: number, fn: (x: number, y: number, sx: number, sy: number) => void): void {
		const corners = [this.toScreen(x0, y0), this.toScreen(x1, y0), this.toScreen(x0, y1), this.toScreen(x1, y1)];
		const xs = corners.map((p) => p[0]);
		const ys = corners.map((p) => p[1]);
		const left = Math.max(0, Math.floor(Math.min(...xs)));
		const right = Math.min(this.frame.w - 1, Math.ceil(Math.max(...xs)));
		const top = Math.max(0, Math.floor(Math.min(...ys)));
		const bottom = Math.min(this.frame.h - 1, Math.ceil(Math.max(...ys)));
		for (let sy = top; sy <= bottom; sy++) {
			for (let sx = left; sx <= right; sx++) {
				// toLocal(), written out: this runs for every pixel of every shape.
				const dx = sx + 0.5 - this.tx;
				const dy = sy + 0.5 - this.ty;
				fn((dx * this.cs + dy * this.sn) * this.fx, -dx * this.sn + dy * this.cs, sx, sy);
			}
		}
	}

	/** A pixel shader over a local box. Return 0 to leave a pixel alone. */
	shade(x0: number, y0: number, x1: number, y1: number, fn: Shader): void {
		this.each(x0, y0, x1, y1, (x, y, sx, sy) => this.put(sx, sy, fn(x, y)));
	}

	/** A 1 px line. `c` may depend on the way along it, 0 to 1. */
	line(x0: number, y0: number, x1: number, y1: number, c: Color | ((u: number) => Color)): void {
		const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
		for (let i = 0; i <= n; i++) {
			const u = i / n;
			this.px(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, typeof c === 'function' ? c(u) : c);
		}
	}

	ellipse(cx: number, cy: number, rx: number, ry: number, c: Color): void {
		if (rx <= 0 || ry <= 0) return;
		this.shade(cx - rx, cy - ry, cx + rx, cy + ry, (x, y) => (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 ? c : 0));
	}

	disc(cx: number, cy: number, r: number, c: Color): void {
		if (r < 0.75) this.px(cx, cy, c);
		else this.ellipse(cx, cy, r, r, c);
	}

	/** A filled polygon (even-odd). */
	poly(points: readonly Point[], c: Color): void {
		const xs = points.map((p) => p[0]);
		const ys = points.map((p) => p[1]);
		this.shade(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (x, y) => {
			let inside = false;
			for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
				const [xi, yi] = points[i] ?? [0, 0];
				const [xj, yj] = points[j] ?? [0, 0];
				if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
			}
			return inside ? c : 0;
		});
	}

	/** Radial light: `k` in the middle, 0 at radius `r`. `squash` flattens it (a light pool on the floor). */
	glow(x: number, y: number, r: number, c: Color, k: number, squash = 1): void {
		if (r < 1 || k <= 0.004) return;
		this.each(x - r, y - r * squash, x + r, y + r * squash, (lx, ly, sx, sy) => {
			const d = Math.hypot(lx - x, (ly - y) / squash) / r;
			if (d < 1) this.add(sx, sy, c, (1 - d) * (1 - d) * k);
		});
	}

	/** Give every solid shape drawn so far a 1 px rim, so it reads on a light background. */
	keyline(c: Color): void {
		const { w, h, color } = this.frame;
		const solid = color.map((v) => (v >>> 24 === 255 ? 1 : 0));
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) {
				const i = y * w + x;
				if (solid[i]) continue;
				if ((x > 0 && solid[i - 1]) || (x < w - 1 && solid[i + 1]) || solid[i - w] || solid[i + w]) color[i] = withAlpha(c, 1);
			}
		}
	}

	/** An empty screen-space field, reused. Add puffs with `splat()`, then `shadeField()`. */
	field(): Field {
		this.scratch ??= new Field(this.frame.w, this.frame.h);
		this.scratch.clear();
		return this.scratch;
	}

	splat(field: Field, x: number, y: number, r: number, weight = 1, value = 0): void {
		const [sx, sy] = this.toScreen(x, y);
		field.splat(sx, sy, r, weight, value);
	}

	/** Colour the pixels a field touches. The shader gets local coordinates and the screen pixel. */
	shadeField(field: Field, fn: (density: number, x: number, y: number, sx: number, sy: number) => Color): void {
		const [left, top, right, bottom] = field.box;
		for (let sy = top; sy <= bottom; sy++) {
			for (let sx = left; sx <= right; sx++) {
				const d = field.get(sx, sy);
				if (d <= 0) continue;
				const [x, y] = this.toLocal(sx + 0.5, sy + 0.5);
				this.put(sx, sy, fn(d, x, y, sx, sy));
			}
		}
	}
}
