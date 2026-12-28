/**
 * Turns transparent pictures (one sheet per clip, or loose pictures) into
 * contract frames and `<name>.anim.json`: same canvas and pivot for every
 * frame, one scale for the whole character, feet on the pivot.
 *
 * Ported from agent-sprite-forge shared/forge_core.py (alpha_hygiene,
 * ownership_slice, ground_row, anchor_from_mask) and
 * skills/video2dsprite/scripts/register_clip.py (hip_x) (MIT,
 * Copyright (c) 2026 0x0funky), see NOTICE.md.
 *
 * Contract
 * - Input: pictures with real transparency. Run matte.ts first on a key colour.
 * - Alpha under 16 is cleared and lone specks are dropped.
 * - A sheet is cut by ownership: a connected shape goes whole to the cell that
 *   holds most of it, so a sword that crosses the line stays with its owner.
 * - Anchor: y is the ground row (the lowest row of the figure), x the middle of
 *   the feet (`stance`) or of the body (`hip`, steadier for walk, run and
 *   lunges). A frame only moves by whole pixels.
 * - `air` clips (a jump) share one shift, so the height off the ground stays.
 * - Scale is measured once, on the first frame of the first clip. Pixel art is
 *   resized by nearest or majority vote, HD art by premultiplied area or
 *   bilinear sampling.
 * - What is already in the anim.json stays: loop, mirrors, `normals`, `emission`,
 *   and for a clip with the same frame count its ticks, events, boxes and
 *   sockets. A run that would drop any of it stops, unless `--discard` is given.
 *
 * Units: pixels of the output frame; time in ticks of 1/60 s.
 *
 * CLI: bun frames.ts <out-dir> --name hero --style pixel|hd
 *        --clip idle=a.png,b.png --clip run=sheet.png@4x2[:7]
 *        [--height 96 | --scale 0.5] [--hip run] [--air jump]
 *        [--ticks attack=6,3,4,10] [--once die] [--loop cast]
 *        [--mirror run_w=run] [--palette '#1a1420,#ffffff'|file] [--discard]
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { type AnimFile, type Clip, isMirror, isSafeFrameName, isSafeName, validateAnim } from '../boilerplate/anim-types';
import { components, fail, growMask, load, type Raster, save, writeRgba } from './image';
import type { RGB } from './matte';
import { readAnim } from './motion';
import { inside } from './paths';
import { lockPalette, readPalette } from './pixelgrid';

export type Anchor = 'stance' | 'hip';

export interface ClipInput {
	name: string;
	pictures: Raster[];
	anchor?: Anchor;
	/** One shift for the whole clip: keeps jumps off the ground. */
	air?: boolean;
	/** One entry per frame, or one for all. */
	ticks?: number[];
	loop?: boolean;
}

export interface BuildOptions {
	name: string;
	style: 'pixel' | 'hd';
	clips: ClipInput[];
	/** Height of the figure in the first frame, output pixels. */
	height?: number;
	/** Output pixels per input pixel. Ignored when `height` is given. */
	scale?: number;
	/** `{ run_w: 'run' }` draws run_w as run, flipped. */
	mirrors?: Record<string, string>;
	palette?: RGB[];
	/** The anim.json of an earlier run, to keep what was added by hand. */
	previous?: AnimFile;
	/** Allow dropping clips, events, boxes and sockets of `previous`. */
	discard?: boolean;
}

/** Starting ticks per frame, by the action in the clip name. */
const TICKS: Record<string, number> = { idle: 12, walk: 8, run: 5 };
const DEFAULT_TICKS = 6;
const MARGIN = 2;
const SPECK = 4;
const SOLID = 128;

const blank = (width: number, height: number): Raster => ({ data: Buffer.alloc(width * height * 4), width, height });

/** Clears alpha under 16, then shapes of under 4 px that are not within 2 px of a larger one. */
export const hygiene = (image: Raster): Raster & { dropped: number } => {
	const { width, height } = image;
	const data = Buffer.from(image.data);
	for (let p = 0; p < width * height; p++) if (data[p * 4 + 3]! < 16) data.fill(0, p * 4, p * 4 + 4);
	const { labels, count } = components(
		width,
		height,
		(p) => data[p * 4 + 3]! > 0,
		() => true,
	);
	const area = new Int32Array(count + 1);
	for (const label of labels) if (label) area[label]!++;
	const large = new Uint8Array(width * height);
	for (let p = 0; p < large.length; p++) if (labels[p] && area[labels[p]!]! >= SPECK) large[p] = 255;
	const near = growMask(large, width, height, 2);
	const kept = new Uint8Array(count + 1);
	for (let p = 0; p < near.length; p++) if (labels[p] && near[p]) kept[labels[p]!] = 1;
	let dropped = 0;
	for (let p = 0; p < near.length; p++) {
		if (labels[p] && !kept[labels[p]!]) {
			data.fill(0, p * 4, p * 4 + 4);
			dropped++;
		}
	}
	return { data, width, height, dropped };
};

/**
 * Cuts a sheet of `cols` x `rows` cells. Every solid shape goes whole to the cell
 * holding most of it, soft pixels follow the nearest owner within 6 px. All
 * results share one canvas, so the sheet's registration is kept.
 */
export const sliceSheet = (sheet: Raster, cols: number, rows: number, count = cols * rows): Raster[] => {
	const { data, width, height } = sheet;
	const cells = Array.from({ length: cols * rows }, (_, i) => ({
		x0: Math.round(((i % cols) * width) / cols),
		y0: Math.round((Math.floor(i / cols) * height) / rows),
		x1: Math.round((((i % cols) + 1) * width) / cols),
		y1: Math.round(((Math.floor(i / cols) + 1) * height) / rows),
	}));
	const cellAt = (p: number) =>
		Math.min(rows - 1, Math.floor((Math.floor(p / width) * rows) / height)) * cols +
		Math.min(cols - 1, Math.floor(((p % width) * cols) / width));
	const shapes = components(
		width,
		height,
		(p) => data[p * 4 + 3]! >= SOLID,
		() => true,
	);
	const share = Array.from({ length: shapes.count + 1 }, () => new Map<number, number>());
	for (let p = 0; p < width * height; p++) {
		const label = shapes.labels[p]!;
		if (label) share[label]!.set(cellAt(p), (share[label]!.get(cellAt(p)) ?? 0) + 1);
	}
	const ownerOf = share.map((m) => [...m].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? -1);
	const owner = Int32Array.from(shapes.labels, (label) => (label ? ownerOf[label]! : -1));
	let front: number[] = [];
	for (let p = 0; p < owner.length; p++) if (owner[p]! >= 0) front.push(p);
	for (let step = 0; step < 6 && front.length; step++) {
		const next: number[] = [];
		for (const p of front) {
			const x = p % width;
			for (const q of [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width]) {
				if (q < 0 || q >= owner.length || owner[q]! >= 0 || data[q * 4 + 3] === 0) continue;
				owner[q] = owner[p]!;
				next.push(q);
			}
		}
		front = next;
	}
	const pad = [0, 0, 0, 0];
	const cellWidth = Math.max(...cells.map((c) => c.x1 - c.x0));
	const cellHeight = Math.max(...cells.map((c) => c.y1 - c.y0));
	for (let p = 0; p < owner.length; p++) {
		const cell = cells[owner[p]!];
		if (!cell) continue;
		const x = (p % width) - cell.x0;
		const y = Math.floor(p / width) - cell.y0;
		pad[0] = Math.max(pad[0]!, -x);
		pad[1] = Math.max(pad[1]!, -y);
		pad[2] = Math.max(pad[2]!, x + 1 - cellWidth);
		pad[3] = Math.max(pad[3]!, y + 1 - cellHeight);
	}
	const [left, top, right, bottom] = pad as [number, number, number, number];
	const out = cells.slice(0, count).map(() => blank(cellWidth + left + right, cellHeight + top + bottom));
	for (let p = 0; p < owner.length; p++) {
		const frame = out[owner[p]!];
		if (!frame) continue;
		const cell = cells[owner[p]!]!;
		const at = (Math.floor(p / width) - cell.y0 + top) * frame.width + (p % width) - cell.x0 + left;
		data.copy(frame.data, at * 4, p * 4, p * 4 + 4);
	}
	return out;
};

export interface Measure {
	/** Bounding box of everything visible, right and bottom exclusive. */
	box: { x0: number; y0: number; x1: number; y1: number };
	/** Bottom edge of the lowest row of the figure. */
	ground: number;
	/** Height of the largest shape, ground to top. */
	height: number;
	stance: number;
	hip: number;
}

/** Where the figure stands. The anchor reads only the largest shape, so sparks and dust do not move it. */
export const measure = (image: Raster): Measure | null => {
	const { data, width, height } = image;
	const box = { x0: width, y0: height, x1: 0, y1: 0 };
	for (let p = 0; p < width * height; p++) {
		if (!data[p * 4 + 3]) continue;
		const x = p % width;
		const y = (p - x) / width;
		box.x0 = Math.min(box.x0, x);
		box.y0 = Math.min(box.y0, y);
		box.x1 = Math.max(box.x1, x + 1);
		box.y1 = Math.max(box.y1, y + 1);
	}
	const { labels, count } = components(
		width,
		height,
		(p) => data[p * 4 + 3]! >= SOLID,
		() => true,
	);
	if (!count) return null;
	const area = new Int32Array(count + 1);
	for (const label of labels) if (label) area[label]!++;
	const main = area.indexOf(Math.max(...area.subarray(1)), 1);
	const rows: Array<{ pixels: number; min: number; max: number; widest: number; centre: number }> = [];
	for (let y = box.y0; y < box.y1; y++) {
		const row = { pixels: 0, min: width, max: 0, widest: 0, centre: 0 };
		let run = 0;
		for (let x = box.x0; x <= box.x1; x++) {
			if (x < width && labels[y * width + x] === main) {
				row.pixels++;
				row.min = Math.min(row.min, x);
				row.max = Math.max(row.max, x + 1);
				run++;
				if (run > row.widest) {
					row.widest = run;
					row.centre = x + 1 - run / 2;
				}
			} else run = 0;
		}
		rows[y] = row;
	}
	let top = box.y0;
	while (!rows[top]?.pixels) top++;
	const lowest = (atLeast: number) => {
		for (let y = box.y1 - 1; y >= top; y--) if (rows[y]!.pixels >= atLeast) return y + 1;
		return box.y1;
	};
	const tall = lowest(1) - top;
	const ground = lowest(Math.max(1, Math.round(0.02 * tall)));
	const band = rows.slice(Math.max(top, ground - Math.max(2, Math.round(0.04 * tall))), ground).filter((r) => r?.pixels);
	const stance = (Math.min(...band.map((r) => r.min)) + Math.max(...band.map((r) => r.max))) / 2;
	const centres = rows
		.slice(Math.max(top, Math.round(ground - 0.55 * tall)), Math.round(ground - 0.25 * tall))
		.filter((r) => r?.pixels)
		.map((r) => r.centre)
		.sort((a, b) => a - b);
	const m = centres.length >> 1;
	const hip = centres.length ? (centres.length % 2 ? centres[m]! : (centres[m - 1]! + centres[m]!) / 2) : stance;
	return { box, ground, height: ground - top, stance, hip };
};

/**
 * Draws `src` scaled by `scale` onto a `width` x `height` canvas, shifted by the
 * whole pixels (dx, dy). `vote` keeps only colours that exist in the input.
 */
export const place = (
	src: Raster,
	scale: number,
	dx: number,
	dy: number,
	width: number,
	height: number,
	style: 'pixel' | 'hd',
): Raster => {
	const out = blank(width, height);
	const at = (x: number, y: number) => (x < 0 || y < 0 || x >= src.width || y >= src.height ? -1 : (y * src.width + x) * 4);
	const mode =
		scale === 1 || (style === 'pixel' && scale > 1) ? 'nearest' : style === 'pixel' ? 'vote' : scale < 1 ? 'area' : 'bilinear';
	const sum = [0, 0, 0, 0];
	/** Adds one input pixel, premultiplied; outside the input counts as clear. */
	const add = (x: number, y: number, weight: number) => {
		const o = at(x, y);
		if (o < 0) return;
		const alpha = src.data[o + 3]! * weight;
		for (let c = 0; c < 3; c++) sum[c]! += src.data[o + c]! * alpha;
		sum[3]! += alpha;
	};
	for (let v = 0; v < height; v++) {
		for (let u = 0; u < width; u++) {
			const to = (v * width + u) * 4;
			const x0 = (u - dx) / scale;
			const y0 = (v - dy) / scale;
			const x1 = x0 + 1 / scale;
			const y1 = y0 + 1 / scale;
			if (x1 <= -1 || y1 <= -1 || x0 >= src.width + 1 || y0 >= src.height + 1) continue;
			if (mode === 'nearest') {
				const o = at(Math.floor((x0 + x1) / 2), Math.floor((y0 + y1) / 2));
				if (o >= 0) src.data.copy(out.data, to, o, o + 4);
			} else if (mode === 'vote') {
				const votes = new Map<number, number>();
				let clear = 0;
				let solid = 0;
				for (let y = Math.floor(y0); y < y1; y++) {
					for (let x = Math.floor(x0); x < x1; x++) {
						const weight =
							Math.max(0, Math.min(x + 1, x1) - Math.max(x, x0)) * Math.max(0, Math.min(y + 1, y1) - Math.max(y, y0));
						const o = at(x, y);
						if (o < 0 || src.data[o + 3]! < SOLID) clear += weight;
						else {
							solid += weight;
							const colour = src.data.readUInt32BE(o);
							votes.set(colour, (votes.get(colour) ?? 0) + weight);
						}
					}
				}
				if (solid < clear || !votes.size) continue;
				out.data.writeUInt32BE([...votes].reduce((a, b) => (b[1] > a[1] ? b : a))[0], to);
			} else {
				sum.fill(0);
				let total = 0;
				if (mode === 'area') {
					for (let y = Math.floor(y0); y < y1; y++) {
						for (let x = Math.floor(x0); x < x1; x++) {
							const weight =
								Math.max(0, Math.min(x + 1, x1) - Math.max(x, x0)) * Math.max(0, Math.min(y + 1, y1) - Math.max(y, y0));
							add(x, y, weight);
							total += weight;
						}
					}
				} else {
					const cx = (x0 + x1) / 2 - 0.5;
					const cy = (y0 + y1) / 2 - 0.5;
					const x = Math.floor(cx);
					const y = Math.floor(cy);
					const tx = cx - x;
					const ty = cy - y;
					add(x, y, (1 - tx) * (1 - ty));
					add(x + 1, y, tx * (1 - ty));
					add(x, y + 1, (1 - tx) * ty);
					add(x + 1, y + 1, tx * ty);
					total = 1;
				}
				const alpha = Math.round(sum[3]! / total);
				if (alpha <= 0) continue;
				for (let c = 0; c < 3; c++) out.data[to + c] = Math.round(sum[c]! / sum[3]!);
				out.data[to + 3] = alpha;
			}
		}
	}
	return out;
};

export interface Built {
	file: AnimFile;
	/** Keyed by frame name. */
	images: Map<string, Raster>;
	scale: number;
	warnings: string[];
}

const action = (clip: string) => clip.split('_')[0]!;

export const buildFrames = (options: BuildOptions): Built => {
	const { name, style, clips, mirrors = {}, previous } = options;
	for (const step of [name, ...clips.map((c) => c.name), ...Object.keys(mirrors), ...Object.values(mirrors)]) {
		if (!isSafeName(step)) throw new Error(`'${step}' is not a safe name: letters, digits, _ - . and no leading dot`);
	}
	if (!clips.length) throw new Error('no clips');
	if (new Set([...clips.map((c) => c.name), ...Object.keys(mirrors)]).size !== clips.length + Object.keys(mirrors).length) {
		throw new Error('a clip name is used twice');
	}
	const warnings: string[] = [];
	const measured = clips.map((clip) => {
		if (!clip.pictures.length) throw new Error(`${clip.name}: no pictures`);
		const frames = clip.pictures.map((picture, i) => {
			let opaque = true;
			for (let p = 3; opaque && p < picture.data.length; p += 4) opaque = picture.data[p]! >= 16;
			if (opaque) throw new Error(`${clip.name} frame ${i}: the picture has no transparency; run matte.ts first`);
			const clean = hygiene(picture);
			if (clean.dropped) warnings.push(`${clip.name} frame ${i}: dropped ${clean.dropped} px of specks`);
			const m = measure(clean);
			if (!m) throw new Error(`${clip.name} frame ${i}: no figure (an empty sheet cell? set the count with @4x2:7)`);
			return { image: clean, m };
		});
		const floor = Math.max(...frames.map((f) => f.m.ground));
		return { clip, frames: frames.map((f) => ({ ...f, x: f.m[clip.anchor ?? 'stance'], y: clip.air ? floor : f.m.ground })) };
	});

	const reference = measured[0]!.frames[0]!.m.height;
	const scale = options.height ? options.height / reference : (options.scale ?? 1);
	if (!(scale > 0)) throw new Error('the scale must be above 0');
	if (scale > 1 && style === 'hd') warnings.push(`the pictures are enlarged ${scale.toFixed(2)}x and will look soft`);
	if (style === 'pixel' && scale !== 1 && Math.abs(scale - Math.round(scale)) > 1e-6 && scale > 1) {
		warnings.push(`pixel art enlarged ${scale.toFixed(3)}x gets uneven pixels: use a whole number`);
	}

	let side = 0;
	let above = 0;
	let below = 0;
	for (const { frames } of measured) {
		for (const { m, x, y } of frames) {
			side = Math.max(side, (x - m.box.x0) * scale, (m.box.x1 - x) * scale);
			above = Math.max(above, (y - m.box.y0) * scale);
			below = Math.max(below, (m.box.y1 - y) * scale);
		}
	}
	// Half a pixel more for the rounding of the shift.
	const half = Math.ceil(side + 0.5) + MARGIN;
	const pivot = { x: half, y: Math.ceil(above + 0.5) + MARGIN };
	const frame = { w: 2 * half, h: pivot.y + Math.ceil(below + 0.5) + MARGIN };

	const images = new Map<string, Raster>();
	const file: AnimFile = {
		version: 1,
		name,
		style,
		tickHz: 60,
		frame,
		pivot,
		clips: {},
		...(previous?.emission ? { emission: true } : {}),
		...(previous?.normals ? { normals: true } : {}),
	};
	/** Hand work this run would throw away. */
	const lost: string[] = [];
	for (const { clip, frames } of measured) {
		let placed = frames.map((f) =>
			place(f.image, scale, Math.round(pivot.x - f.x * scale), Math.round(pivot.y - f.y * scale), frame.w, frame.h, style),
		);
		const old = previous?.clips[clip.name];
		const loop = clip.loop ?? (old && !isMirror(old) ? old.loop : Object.hasOwn(TICKS, action(clip.name)));
		if (options.palette) placed = lockPalette(placed, options.palette, { loop });
		const names = placed.map((image, i) => {
			const id = `${name}/${clip.name}/${String(i).padStart(2, '0')}`;
			images.set(id, image);
			return id;
		});
		const given = clip.ticks;
		if (given && given.length !== 1 && given.length !== names.length) {
			throw new Error(`${clip.name}: ${given.length} ticks for ${names.length} frames`);
		}
		const same = old && !isMirror(old) && old.frames.length === names.length ? old : undefined;
		const built: Clip = {
			frames: names,
			ticks: names.map((_, i) => given?.[i] ?? given?.[0] ?? same?.ticks[i] ?? TICKS[action(clip.name)] ?? DEFAULT_TICKS),
			loop,
			...(same?.events ? { events: same.events } : {}),
			...(same?.boxes ? { boxes: same.boxes } : {}),
			...(same?.sockets ? { sockets: same.sockets } : {}),
		};
		if (old && !isMirror(old) && !same && (old.events || old.boxes || old.sockets)) {
			lost.push(`the events, boxes and sockets of '${clip.name}' (its frame count changed)`);
		}
		file.clips[clip.name] = built;
	}
	for (const [mirror, mirrorOf] of Object.entries(mirrors)) {
		const old = previous?.clips[mirror];
		if (old && !isMirror(old)) lost.push(`the drawn clip '${mirror}' (now a mirror)`);
		file.clips[mirror] = { mirrorOf };
	}
	const left = Object.entries(previous?.clips ?? {}).filter(([old]) => !Object.hasOwn(file.clips, old));
	for (const [old, clip] of left) {
		// A mirror needs no pictures, so it stays while its source does.
		if (isMirror(clip) && Object.hasOwn(file.clips, clip.mirrorOf)) file.clips[old] = clip;
		else lost.push(`the clip '${old}' (not in this run)`);
	}
	if (lost.length && !options.discard) throw new Error(`this run would drop ${lost.join(', ')}. Give every clip, or add --discard`);
	warnings.push(...lost.map((what) => `dropped ${what}`));
	if (previous && (previous.frame.w !== frame.w || previous.frame.h !== frame.h)) {
		warnings.push('the canvas size changed: check boxes and sockets if the scale changed too');
	}
	const errors = validateAnim(file);
	if (errors.length) throw new Error(errors.join('; '));
	return { file, images, scale, warnings };
};

/** Writes the PNGs and `<name>.anim.json` under `root`; returns the json's path. */
export const writeFrames = ({ file, images }: Built, root: string): string => {
	if (!isSafeName(file.name)) throw new Error(`'${file.name}' is not a safe name`);
	const targets = [...images].map(([id, image]) => {
		if (!isSafeFrameName(id)) throw new Error(`'${id}' is not a safe frame name`);
		return [inside(root, `${id}.png`), image] as const;
	});
	const json = inside(root, `${file.name}.anim.json`);
	for (const [path, image] of targets) writeRgba(image.data, image, path);
	save(json, Buffer.from(`${JSON.stringify(file, null, '\t')}\n`));
	return json;
};

/** `clip=a.png,b.png` or `clip=sheet.png@4x2[:count]`. */
const readClip = async (spec: string): Promise<ClipInput> => {
	const [name, source] = [spec.slice(0, spec.indexOf('=')), spec.slice(spec.indexOf('=') + 1)];
	if (!spec.includes('=') || !name || !source) throw new Error(`--clip '${spec}': write name=a.png,b.png or name=sheet.png@4x2`);
	const sheet = /^(.*)@(\d+)x(\d+)(?::(\d+))?$/.exec(source);
	if (!sheet) return { name, pictures: await Promise.all(source.split(',').map((file) => load(file))) };
	const [, file, cols, rows, count] = sheet;
	const [c, r] = [Number(cols), Number(rows)];
	const n = count ? Number(count) : c * r;
	if (!(c > 0 && r > 0 && n > 0 && n <= c * r)) throw new Error(`--clip '${spec}': bad grid`);
	return { name, pictures: sliceSheet(hygiene(await load(file!)), c, r, n) };
};

if (import.meta.main) {
	try {
		const many = { type: 'string', multiple: true, default: [] as string[] } as const;
		const { values: opt, positionals } = parseArgs({
			allowPositionals: true,
			options: {
				name: { type: 'string' },
				style: { type: 'string' },
				clip: many,
				height: { type: 'string' },
				scale: { type: 'string' },
				hip: many,
				air: many,
				ticks: many,
				once: many,
				loop: many,
				mirror: many,
				palette: { type: 'string' },
				discard: { type: 'boolean', default: false },
			},
		});
		const [out] = positionals;
		const { name, style } = opt;
		if (!out || !name || !opt.clip.length || (style !== 'pixel' && style !== 'hd')) {
			throw new Error(
				'usage: bun frames.ts <out-dir> --name <name> --style pixel|hd --clip idle=a.png,b.png|run=sheet.png@4x2 ...',
			);
		}
		const clips = await Promise.all(opt.clip.map(readClip));
		const known = new Set(clips.map((c) => c.name));
		const ticks = new Map(
			opt.ticks.map((t) => {
				const [clip = '', list = ''] = t.split('=');
				return [clip, list.split(',').map(Number)] as const;
			}),
		);
		for (const clip of [...opt.hip, ...opt.air, ...opt.once, ...opt.loop, ...ticks.keys()]) {
			if (!known.has(clip)) throw new Error(`no --clip is called '${clip}'`);
		}
		for (const clip of clips) {
			if (opt.hip.includes(clip.name)) clip.anchor = 'hip';
			clip.air = opt.air.includes(clip.name);
			if (opt.once.includes(clip.name)) clip.loop = false;
			if (opt.loop.includes(clip.name)) clip.loop = true;
			clip.ticks = ticks.get(clip.name);
		}
		const mirrors = Object.fromEntries(
			opt.mirror.map((m) => {
				const [mirror, source] = m.split('=');
				if (!mirror || !source) throw new Error(`--mirror '${m}': write <new clip>=<drawn clip>, such as run_w=run`);
				return [mirror, source] as const;
			}),
		);
		const above = (option: 'height' | 'scale') => {
			const value = opt[option];
			if (value === undefined) return undefined;
			if (!(Number(value) > 0 && Number.isFinite(Number(value)))) throw new Error(`--${option} is a number above 0`);
			return Number(value);
		};
		const json = isSafeName(name) ? join(out, `${name}.anim.json`) : '';
		const built = buildFrames({
			name,
			style,
			clips,
			height: above('height'),
			scale: above('scale'),
			mirrors,
			discard: opt.discard,
			palette: opt.palette === undefined ? undefined : readPalette(opt.palette),
			previous: json && existsSync(json) ? await readAnim(json) : undefined,
		});
		const written = writeFrames(built, out);
		console.log(
			JSON.stringify({
				anim: written,
				frames: built.images.size,
				canvas: built.file.frame,
				pivot: built.file.pivot,
				scale: Math.round(built.scale * 1e4) / 1e4,
				clips: Object.keys(built.file.clips),
				warnings: built.warnings,
			}),
		);
	} catch (error) {
		fail(error instanceof Error ? error.message : String(error));
	}
}
