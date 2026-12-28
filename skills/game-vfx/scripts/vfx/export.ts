/**
 * Bakes an effect to a sprite sheet. Needs Bun or Node for the files.
 *
 *   bun export.ts <effect.ts> <out-dir> [--seed 1] [--every N]
 *       [--ramp name=#112233,#445566] [--param name=1.5] [--dither] [--reduce-flashes]
 *
 * Writes:
 * - `<name>.png`: the colour frames, straight alpha.
 * - `<name>.emission.png`: the light frames, RGB on black, to draw additively.
 * - `<name>.anim.json`: an AnimFile of the frame contract (clips `play_e` and the
 *   mirrored `play_w`, ticks, pivot, events), plus `timeline` and `sheet` (the
 *   cell of each frame name).
 * - one `<frame name>.png` and `.emission.png` per frame, as the contract says, so
 *   game-sprites' pack.ts and the galleries read the folder as it is.
 *
 * Every frame is trimmed to one common box that keeps the contact point inside.
 * A frame starts at the impact tick and at every cue. A one-shot gets one empty
 * frame of 1 tick at the end, since a finished clip stays on its last frame.
 */

import { join } from 'node:path';
import { type AnimFile, type Clip, validateAnim } from '../../boilerplate/anim-types';
import { encodePng, save, writeRgba } from '../image';
import { lit, loadEffect } from './check';
import { createEffect, type EffectModule, type EffectOptions } from './effect';
import type { Timeline } from './timeline';

export const SHEET_LIMIT = 2048;

export interface BakedFrame {
	color: Uint32Array;
	emission: Uint32Array;
}

export interface Bake {
	anim: AnimFile & {
		timeline: Timeline;
		sheet: { image: string; emissionImage: string; columns: number; rows: number; cells: Record<string, { x: number; y: number }> };
	};
	/** Trimmed frames, `anim.frame` in size, in clip order. */
	frames: BakedFrame[];
	sheet: BakedFrame & { w: number; h: number };
	warnings: string[];
}

export function bake(module: EffectModule, options: EffectOptions & { every?: number } = {}): Bake {
	const every = options.every ?? module.frameTicks ?? 2;
	if (!(Number.isInteger(every) && every >= 1)) throw new Error('every must be a whole number of ticks, 1 or more');
	const { timeline, name } = module;
	const edges = new Set<number>([timeline.impactTick, ...timeline.cues.map((c) => c.tick)]);
	for (let tick = 0; tick < timeline.durationTicks; tick += every) edges.add(tick);
	const starts = [...edges].sort((a, b) => a - b);
	const ticks = starts.map((start, i) => (starts[i + 1] ?? timeline.durationTicks) - start);

	const effect = createEffect(module, { ...options, flip: false, pad: 0 });
	const { w } = module.size;
	const full: BakedFrame[] = starts.map((start) => {
		effect.seekTicks(start);
		const frame = effect.render();
		return { color: frame.color.slice(), emission: frame.emission.map((e) => (lit(e) ? e : 0)) };
	});
	if (!module.loop) {
		const length = w * module.size.h;
		full.push({ color: new Uint32Array(length), emission: new Uint32Array(length) });
		ticks.push(1);
	}

	// One box for all frames, with the contact point inside.
	let left = module.origin.x;
	let top = module.origin.y;
	let right = module.origin.x;
	let bottom = module.origin.y;
	for (const frame of full) {
		for (let i = 0; i < frame.color.length; i++) {
			if ((frame.color[i] ?? 0) >>> 24 === 0 && !frame.emission[i]) continue;
			const x = i % w;
			const y = (i - x) / w;
			left = Math.min(left, x);
			right = Math.max(right, x + 1);
			top = Math.min(top, y);
			bottom = Math.max(bottom, y + 1);
		}
	}
	left = Math.floor(left);
	top = Math.floor(top);
	const size = { w: Math.max(1, Math.ceil(right) - left), h: Math.max(1, Math.ceil(bottom) - top) };
	const crop = (source: Uint32Array) => {
		const out = new Uint32Array(size.w * size.h);
		for (let y = 0; y < size.h; y++) out.set(source.subarray((top + y) * w + left, (top + y) * w + left + size.w), y * size.w);
		return out;
	};
	const frames = full.map((f) => ({ color: crop(f.color), emission: crop(f.emission) }));

	const columns = Math.min(frames.length, Math.max(1, Math.ceil(Math.sqrt((frames.length * size.h) / size.w))));
	const rows = Math.ceil(frames.length / columns);
	const sheet = {
		w: columns * size.w,
		h: rows * size.h,
		color: new Uint32Array(columns * size.w * rows * size.h),
		emission: new Uint32Array(columns * size.w * rows * size.h),
	};
	const names = frames.map((_, i) => `${name}/play_e/${String(i).padStart(2, '0')}`);
	const cells: Record<string, { x: number; y: number }> = {};
	frames.forEach((frame, i) => {
		const x = (i % columns) * size.w;
		const y = Math.floor(i / columns) * size.h;
		cells[names[i] ?? ''] = { x, y };
		for (let row = 0; row < size.h; row++) {
			sheet.color.set(frame.color.subarray(row * size.w, (row + 1) * size.w), (y + row) * sheet.w + x);
			sheet.emission.set(frame.emission.subarray(row * size.w, (row + 1) * size.w), (y + row) * sheet.w + x);
		}
	});

	const frameOf = (tick: number) => Math.max(0, starts.findLastIndex((start) => start <= tick));
	const clip: Clip = {
		frames: names,
		ticks,
		loop: module.loop,
		events: timeline.cues.map((cue) => ({ frame: frameOf(cue.tick), name: cue.name })),
	};
	const anim: Bake['anim'] = {
		version: 1,
		name,
		style: 'pixel',
		tickHz: 60,
		frame: size,
		pivot: { x: module.origin.x - left, y: module.origin.y - top },
		clips: { play_e: clip, play_w: { mirrorOf: 'play_e' } },
		emission: true,
		timeline,
		sheet: { image: `${name}.png`, emissionImage: `${name}.emission.png`, columns, rows, cells },
	};
	const errors = validateAnim(anim);
	if (errors.length > 0) throw new Error(`${name}: ${errors.join('; ')}`);
	const warnings =
		sheet.w > SHEET_LIMIT || sheet.h > SHEET_LIMIT
			? [`the sheet is ${sheet.w}x${sheet.h}, over ${SHEET_LIMIT} px: raise --every or shorten the effect`]
			: [];
	return { anim, frames, sheet, warnings };
}

const writeColor = (color: Uint32Array, w: number, h: number, file: string) =>
	writeRgba(new Uint8Array(color.buffer, color.byteOffset, color.byteLength), { width: w, height: h }, file);

const writeLight = (emission: Uint32Array, w: number, h: number, file: string) => {
	const rgb = new Uint8Array(w * h * 3);
	emission.forEach((c, i) => {
		rgb[i * 3] = c & 255;
		rgb[i * 3 + 1] = (c >>> 8) & 255;
		rgb[i * 3 + 2] = (c >>> 16) & 255;
	});
	save(file, encodePng(rgb, w, h, 2));
};

/** Write a bake to a folder. Returns the files written. */
export function writeBake(baked: Bake, dir: string): string[] {
	const { anim, sheet } = baked;
	const files = [join(dir, anim.sheet.image), join(dir, anim.sheet.emissionImage), join(dir, `${anim.name}.anim.json`)];
	writeColor(sheet.color, sheet.w, sheet.h, files[0] ?? '');
	writeLight(sheet.emission, sheet.w, sheet.h, files[1] ?? '');
	save(files[2] ?? '', new TextEncoder().encode(`${JSON.stringify(anim, null, '\t')}\n`));
	const names = Object.keys(anim.sheet.cells);
	baked.frames.forEach((frame, i) => {
		const color = join(dir, `${names[i]}.png`);
		const light = join(dir, `${names[i]}.emission.png`);
		writeColor(frame.color, anim.frame.w, anim.frame.h, color);
		writeLight(frame.emission, anim.frame.w, anim.frame.h, light);
		files.push(color, light);
	});
	return files;
}

async function main(): Promise<void> {
	const { parseArgs } = await import('node:util');
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			seed: { type: 'string', default: '1' },
			every: { type: 'string' },
			ramp: { type: 'string', multiple: true },
			param: { type: 'string', multiple: true },
			dither: { type: 'boolean' },
			'reduce-flashes': { type: 'boolean' },
		},
	});
	const [source, dir] = positionals;
	const seed = Number(values.seed);
	if (!source || !dir || !Number.isInteger(seed)) {
		throw new Error('usage: bun export.ts <effect.ts> <out-dir> [--seed 1] [--every N] [--ramp name=#a,#b] [--param name=1] [--dither] [--reduce-flashes]');
	}
	const pairs = (list: string[] | undefined) =>
		(list ?? []).map((entry): [string, string] => {
			const [key, value] = entry.split('=');
			if (!key || !value) throw new Error(`'${entry}' is not name=value`);
			return [key, value];
		});
	const params = Object.fromEntries(pairs(values.param).map(([key, value]) => [key, Number(value)]));
	if (Object.values(params).some(Number.isNaN)) throw new Error('--param takes a number');
	const baked = bake(await loadEffect(source), {
		seed,
		every: values.every === undefined ? undefined : Number(values.every),
		ramps: Object.fromEntries(pairs(values.ramp).map(([key, value]) => [key, value.split(',')])),
		params,
		dither: values.dither,
		reduceFlashes: values['reduce-flashes'],
	});
	const files = writeBake(baked, dir);
	console.log(
		JSON.stringify({
			effect: baked.anim.name,
			files: files.slice(0, 3),
			frameFiles: files.length - 3,
			frames: baked.frames.length,
			frame: baked.anim.frame,
			pivot: baked.anim.pivot,
			sheet: { w: baked.sheet.w, h: baked.sheet.h },
			warnings: baked.warnings,
		}),
	);
}

if (import.meta.main) {
	main().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : String(error));
		process.exit(1);
	});
}
