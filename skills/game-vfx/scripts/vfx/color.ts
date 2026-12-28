/**
 * Colours and ramps.
 *
 * A colour is one unsigned 32-bit number laid out as ImageData bytes on a
 * little-endian machine: 0xAABBGGRR. Alpha is straight (not premultiplied).
 * A ramp is a list of colours from dark to bright; effects pick a step and never
 * blend two steps.
 *
 * Ported from pixelfx src/core/color.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez), see NOTICE.md.
 */

export type Color = number;
export type Ramp = readonly Color[];

/** The dark and the light map the flash check and the gallery use. */
export const BACKGROUNDS = { dark: '#14121c', light: '#d8d4cc' } as const;

export const rgba = (r: number, g: number, b: number, a = 255): Color =>
	(((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;

export const red = (c: Color): number => c & 255;
export const green = (c: Color): number => (c >>> 8) & 255;
export const blue = (c: Color): number => (c >>> 16) & 255;
export const alphaOf = (c: Color): number => c >>> 24;

/** The same colour with alpha `a`, 0 to 1. */
export const withAlpha = (c: Color, a: number): Color =>
	((c & 0xffffff) | (Math.round(Math.max(0, Math.min(1, a)) * 255) << 24)) >>> 0;

/** `#rgb` or `#rrggbb` to an opaque colour. Throws on anything else. */
export function hex(text: string): Color {
	const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
	const digits = match?.[1];
	if (!digits) throw new Error(`'${text}' is not a colour: write #rgb or #rrggbb`);
	const full = digits.length === 3 ? [...digits].map((d) => d + d).join('') : digits;
	const v = Number.parseInt(full, 16);
	return rgba(v >> 16, v >> 8, v);
}

export const toHex = (c: Color): string =>
	`#${[red(c), green(c), blue(c)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/** Resample a ramp to `n` steps. The darkest and brightest stay. */
export function fit(ramp: Ramp, n: number): Ramp {
	if (ramp.length === 0) throw new Error('a ramp needs at least one colour');
	if (ramp.length === n) return ramp;
	return Array.from({ length: n }, (_, i) => ramp[Math.round((i * (ramp.length - 1)) / Math.max(1, n - 1))] ?? 0);
}

/** The step at `t` in 0..1 (0 darkest). */
export function at(ramp: Ramp, t: number): Color {
	const i = Math.max(0, Math.min(ramp.length - 1, Math.floor(t * ramp.length)));
	return ramp[i] ?? 0;
}

const linear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const LINEAR = Array.from({ length: 256 }, (_, i) => linear(i / 255));

/** WCAG relative luminance of an opaque colour, 0 to 1. */
export const luminance = (c: Color): number =>
	0.2126 * (LINEAR[red(c)] ?? 0) + 0.7152 * (LINEAR[green(c)] ?? 0) + 0.0722 * (LINEAR[blue(c)] ?? 0);

/** CIE 1976 UCS u', v' of a colour. Black has none and gets the white point. */
export function chromaticity(c: Color): [number, number] {
	const r = LINEAR[red(c)] ?? 0;
	const g = LINEAR[green(c)] ?? 0;
	const b = LINEAR[blue(c)] ?? 0;
	const x = 0.4124 * r + 0.3576 * g + 0.1805 * b;
	const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
	const z = 0.0193 * r + 0.1192 * g + 0.9505 * b;
	const d = x + 15 * y + 3 * z;
	return d === 0 ? [0.1978, 0.4683] : [(4 * x) / d, (9 * y) / d];
}
