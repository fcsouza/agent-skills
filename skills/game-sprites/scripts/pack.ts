// Engine files from one anim.json and its frame PNGs, and the way back from an
// Aseprite export. All frames keep the same size: no trimming, no rotation,
// 2 px between cells, a 1 px extruded edge around each, pages of 4096 at most.
//
//   bun pack.ts atlas <name.anim.json> <out dir> [--frames dir] [--tick-rate 60]
//   bun pack.ts aseprite <export.json> <name.anim.json> <frames dir>
//
// `atlas` writes <name>.json (JSON hash for Phaser 4 and PixiJS 8, with
// `anchor`, `duration` in ms and `animations`), <name>.png, the emission and
// normal atlases when the file has them, a copy of the anim.json and
// <name>.combat.json for the server. More pages are <name>-1, <name>-2.
// `aseprite` cuts the export back into frame PNGs and updates the anim.json
// (made if absent): frame tags become clips and frame durations become ticks,
// while pivot, events, boxes, sockets and mirrors are kept.

import { basename, dirname } from 'node:path';
import { parseArgs } from 'node:util';
import {
	type AnimFile,
	type Box,
	type Clip,
	clipMs,
	flipBox,
	isMirror,
	isSafeName,
	resolveClip,
	tickStarts,
	validateAnim,
} from '../boilerplate/anim-types';
import { encodePng, fail, load, type Raster, save, usageError, writeRgba } from './image';
import { loadFrame, readAnim } from './motion';
import { inside } from './paths';

export const MAX_ATLAS = 4096;
const PADDING = 2;
const EXTRUDE = 1;

export type AtlasFrame = {
	frame: { x: number; y: number; w: number; h: number };
	rotated: false;
	trimmed: false;
	spriteSourceSize: { x: number; y: number; w: number; h: number };
	sourceSize: { w: number; h: number };
	anchor: { x: number; y: number };
	/** Milliseconds, from the first clip that uses the frame. Clips may differ: read the anim.json. */
	duration: number;
};
export type Atlas = {
	frames: Record<string, AtlasFrame>;
	animations: Record<string, string[]>;
	meta: { app: string; image: string; format: 'RGBA8888'; size: { w: number; h: number }; scale: '1' };
};

/** Where every frame goes. A clip never spans two pages unless it must. */
export function layout(file: AnimFile, maxSize = MAX_ATLAS): { atlases: Atlas[] } {
	const { w, h } = file.frame;
	const [boxW, boxH] = [w + 2 * EXTRUDE, h + 2 * EXTRUDE];
	const maxColumns = Math.floor((maxSize + PADDING) / (boxW + PADDING));
	const perPage = maxColumns * Math.floor((maxSize + PADDING) / (boxH + PADDING));
	if (perPage < 1) throw new Error(`a ${w}x${h} frame does not fit a ${maxSize} atlas`);

	const durations = new Map<string, number>();
	const pages: string[][] = [[]];
	for (const clip of Object.values(file.clips)) {
		if (isMirror(clip)) continue;
		const ms = clipMs(clip, file.tickHz);
		const fresh = [...new Set(clip.frames)].filter((name) => !durations.has(name));
		let page = pages.at(-1) as string[];
		if (page.length && page.length + fresh.length > perPage && fresh.length <= perPage) pages.push((page = []));
		for (const name of fresh) {
			if (page.length === perPage) pages.push((page = []));
			page.push(name);
			durations.set(name, ms[clip.frames.indexOf(name)] as number);
		}
	}
	if (durations.size === 0) throw new Error(`${file.name}: no drawn clips`);

	const anchor = { x: file.pivot.x / w, y: file.pivot.y / h };
	const atlases = pages.map((names, index): Atlas => {
		const columns = Math.min(maxColumns, Math.max(1, Math.ceil(Math.sqrt((names.length * boxH) / boxW))));
		const rows = Math.ceil(names.length / columns);
		const frames: Atlas['frames'] = {};
		names.forEach((name, i) => {
			frames[name] = {
				frame: {
					x: (i % columns) * (boxW + PADDING) + EXTRUDE,
					y: Math.floor(i / columns) * (boxH + PADDING) + EXTRUDE,
					w,
					h,
				},
				rotated: false,
				trimmed: false,
				spriteSourceSize: { x: 0, y: 0, w, h },
				sourceSize: { w, h },
				anchor,
				duration: durations.get(name) as number,
			};
		});
		const animations: Atlas['animations'] = {};
		for (const [name, clip] of Object.entries(file.clips)) {
			if (!isMirror(clip) && clip.frames.every((f) => f in frames)) animations[name] = clip.frames;
		}
		const image = `${file.name}${index ? `-${index}` : ''}.png`;
		return {
			frames,
			animations,
			meta: {
				app: 'game-sprites pack.ts',
				image,
				format: 'RGBA8888',
				size: {
					w: columns * (boxW + PADDING) - PADDING,
					h: rows * (boxH + PADDING) - PADDING,
				},
				scale: '1',
			},
		};
	});
	return { atlases };
}

/** Draw one page, repeating each frame's edge pixels into the 1 px around it. */
export function paint(atlas: Atlas, rasters: Map<string, Raster>): Raster {
	const { w: width, h: height } = atlas.meta.size;
	const data = Buffer.alloc(width * height * 4);
	for (const [name, { frame }] of Object.entries(atlas.frames)) {
		const source = rasters.get(name);
		if (!source) throw new Error(`no pixels for ${name}`);
		for (let y = -EXTRUDE; y < frame.h + EXTRUDE; y++) {
			const row = Math.min(frame.h - 1, Math.max(0, y)) * frame.w * 4;
			const to = ((frame.y + y) * width + frame.x) * 4;
			source.data.copy(data, to, row, row + frame.w * 4);
			for (let e = 1; e <= EXTRUDE; e++) {
				source.data.copy(data, to - e * 4, row, row + 4);
				source.data.copy(data, to + (frame.w + e - 1) * 4, row + (frame.w - 1) * 4, row + frame.w * 4);
			}
		}
	}
	return { data, width, height };
}

export type CombatBox = { kind: Box['kind']; from: number; to: number; x: number; y: number; w: number; h: number };
export type CombatClip = {
	loop: boolean;
	/** Ticks of the server. */
	length: number;
	events: { tick: number; name: string }[];
	/** For the facing this clip name draws. */
	boxes: CombatBox[];
	/** The same boxes mirrored around the pivot, for the other facing. */
	flipped: CombatBox[];
};
export type Combat = {
	version: 1;
	name: string;
	tickRate: number;
	units: string;
	clips: Record<string, CombatClip>;
	warnings: string[];
};

/**
 * The server's view: when each box is live and when each event fires, in server
 * ticks. Server tick k is at k/tickRate seconds, so a box live over [a, b) in
 * 60 Hz ticks is live on ticks ceil(a*rate/60) to ceil(b*rate/60), end
 * excluded. A box too short to reach a server tick gets one, with a warning.
 */
export function combat(file: AnimFile, tickRate = 60): Combat {
	if (!(Number.isInteger(tickRate) && tickRate > 0 && tickRate <= 1000)) {
		throw new Error(`tick rate ${tickRate}: give whole server ticks per second, 1 to 1000`);
	}
	const at = (tick: number) => Math.ceil((tick * tickRate) / file.tickHz);
	const clips: Combat['clips'] = {};
	const warnings: string[] = [];
	for (const name of Object.keys(file.clips)) {
		const { clip, flip } = resolveClip(file, name);
		const starts = tickStarts(clip);
		const total = starts.at(-1) as number;
		if (clip.loop && !Number.isInteger((total * tickRate) / file.tickHz)) {
			warnings.push(`${name}: the loop is not a whole number of server ticks, so it drifts: keep the server on 60 Hz ages`);
		}
		const length = at(total);
		// The last frame can start after the last server tick: it then shares that tick.
		const tickOf = (frame: number) => Math.min(at(starts[frame] as number), length - 1);
		const boxes = (clip.boxes ?? []).map((box) => {
			const from = tickOf(box.frame);
			let to = at(starts[box.frame + 1] as number);
			if (to <= from) {
				to = from + 1;
				warnings.push(`${name}: the ${box.kind} box on frame ${box.frame} is shorter than a server tick`);
			}
			const { x, y, w, h } = flip ? flipBox(box) : box;
			return { kind: box.kind, from, to, x, y, w, h };
		});
		clips[name] = {
			loop: clip.loop,
			length,
			events: (clip.events ?? []).map((e) => ({ tick: tickOf(e.frame), name: e.name })),
			boxes,
			flipped: boxes.map(flipBox),
		};
	}
	return {
		version: 1,
		name: file.name,
		tickRate,
		units: 'pixels from the pivot, y down; tick ranges exclude `to`',
		clips,
		warnings,
	};
}

/** Read the frames, write every engine file, and report what was written. */
export async function pack(file: AnimFile, root: string, out: string, tickRate = 60) {
	const errors = validateAnim(file);
	if (errors.length) throw new Error(errors.join('; '));
	const server = combat(file, tickRate);
	const { atlases } = layout(file);
	const written: string[] = [];
	const layers = ['', ...(file.emission ? ['.emission'] : []), ...(file.normals ? ['.normal'] : [])];
	for (const [index, atlas] of atlases.entries()) {
		const base = `${file.name}${index ? `-${index}` : ''}`;
		// Every layer is read before anything of the page is written, so a missing map stops early.
		const pages: [string, Raster][] = [];
		for (const suffix of layers) {
			const rasters = new Map<string, Raster>();
			for (const name of Object.keys(atlas.frames)) rasters.set(name, await loadFrame(file, root, name, suffix));
			pages.push([`${base}${suffix}.png`, paint(atlas, rasters)]);
		}
		for (const [name, page] of pages) {
			writeRgba(page.data, page, inside(out, name));
			written.push(name);
		}
		save(inside(out, `${base}.json`), Buffer.from(`${JSON.stringify(atlas, null, '\t')}\n`));
		written.push(`${base}.json`);
	}
	for (const [name, value] of [
		[`${file.name}.anim.json`, file],
		[`${file.name}.combat.json`, server],
	] as const) {
		save(inside(out, name), Buffer.from(`${JSON.stringify(value, null, '\t')}\n`));
		written.push(name);
	}
	return { out, pages: atlases.length, written, warnings: server.warnings };
}

type Rect = { x: number; y: number; w: number; h: number };
export type AsepriteExport = {
	frames: Record<string, AsepriteFrame> | (AsepriteFrame & { filename: string })[];
	meta: {
		image: string;
		frameTags?: { name: string; from: number; to: number; direction?: string; repeat?: string }[];
		slices?: { name: string; keys?: { frame: number; bounds: Rect; pivot?: { x: number; y: number } }[] }[];
	};
};
type AsepriteFrame = {
	frame: Rect;
	rotated?: boolean;
	spriteSourceSize: Rect;
	sourceSize: { w: number; h: number };
	duration: number;
};

/** Milliseconds to whole 60 Hz ticks, rounding the running total so the error never adds up. */
function ticksFromMs(durations: number[]): number[] {
	let ms = 0;
	let tick = 0;
	return durations.map((duration) => {
		ms += duration;
		const next = Math.max(tick + 1, Math.round((ms * 60) / 1000));
		const ticks = next - tick;
		tick = next;
		return ticks;
	});
}

function playOrder(from: number, to: number, direction = 'forward'): number[] {
	const forward = Array.from({ length: to - from + 1 }, (_, i) => from + i);
	const back = [...forward].reverse();
	if (direction === 'reverse') return back;
	if (direction === 'pingpong') return [...forward, ...back.slice(1, -1)];
	if (direction === 'pingpong_reverse') return [...back, ...forward.slice(1, -1)];
	return forward;
}

/**
 * The AnimFile an Aseprite JSON export describes, laid over `previous` when
 * there is one. `source` says which exported frame each frame name shows.
 */
export function fromAseprite(data: AsepriteExport, name: string, previous?: AnimFile) {
	const list = Array.isArray(data.frames) ? data.frames : Object.values(data.frames ?? {});
	const size = list[0]?.sourceSize;
	if (!size) throw new Error('the export has no frames');
	if (list.some((f) => f.rotated || f.sourceSize.w !== size.w || f.sourceSize.h !== size.h)) {
		throw new Error('export without rotation, and with one canvas size for every frame');
	}
	const tags = data.meta.frameTags?.length
		? data.meta.frameTags
		: [{ name: 'idle', from: 0, to: list.length - 1 }];
	const warnings: string[] = [];
	// Frame names become paths, so both parts are checked before one is built.
	if (!isSafeName(name)) throw new Error(`name '${name}' is not safe as a file name`);
	for (const tag of tags) {
		if (!isSafeName(tag.name)) throw new Error(`tag name '${tag.name}' is not safe as a file name`);
		// Without case: `Run` and `run` are one folder on macOS and Windows.
		if (tags.some((other) => other !== tag && other.name?.toLowerCase() === tag.name.toLowerCase())) {
			throw new Error(`two tags are named '${tag.name}': give each clip its own name`);
		}
	}
	const slice = data.meta.slices?.find((s) => s.name === 'pivot')?.keys?.[0];
	const slicePivot = slice && {
		x: slice.bounds.x + (slice.pivot?.x ?? slice.bounds.w / 2),
		y: slice.bounds.y + (slice.pivot?.y ?? slice.bounds.h),
	};
	const pivot = slicePivot ?? previous?.pivot ?? { x: size.w / 2, y: size.h };
	if (!slicePivot && !previous) warnings.push('no `pivot` slice and no anim.json: the pivot is the bottom centre');

	const source = new Map<string, number>();
	const clips: AnimFile['clips'] = Object.fromEntries(
		Object.entries(previous?.clips ?? {}).filter(([, clip]) => isMirror(clip)),
	);
	for (const tag of tags) {
		if (tag.from < 0 || tag.to >= list.length || tag.to < tag.from) throw new Error(`tag '${tag.name}' is out of range`);
		const order = playOrder(tag.from, tag.to, 'direction' in tag ? tag.direction : undefined);
		const frames = order.map((i) => {
			const frame = `${name}/${tag.name}/${String(i - tag.from).padStart(2, '0')}`;
			source.set(frame, i);
			return frame;
		});
		const old = previous?.clips[tag.name];
		const kept: Partial<Clip> = old && !isMirror(old) ? old : {};
		const fits = (index: number) => index < frames.length;
		const events = kept.events?.filter((e) => fits(e.frame));
		const boxes = kept.boxes?.filter((b) => fits(b.frame));
		const sockets = Object.fromEntries(
			Object.entries(kept.sockets ?? {}).filter(([, points]) => points.length === frames.length),
		);
		if (kept.frames && kept.frames.length !== frames.length) {
			warnings.push(
				`${tag.name}: ${kept.frames.length} frames became ${frames.length}: check its events and boxes; sockets were dropped`,
			);
		}
		clips[tag.name] = {
			frames,
			ticks: ticksFromMs(order.map((i) => (list[i] as AsepriteFrame).duration)),
			loop: kept.loop ?? !('repeat' in tag && tag.repeat === '1'),
			...(events ? { events } : {}),
			...(boxes ? { boxes } : {}),
			...(Object.keys(sockets).length ? { sockets } : {}),
		};
	}
	for (const [clip, value] of Object.entries(previous?.clips ?? {})) {
		if (!isMirror(value) && !clips[clip]) warnings.push(`${clip}: no tag has this name, so the clip is gone`);
	}
	const file: AnimFile = {
		style: 'pixel',
		...previous,
		version: 1,
		name,
		tickHz: 60,
		frame: { ...size },
		pivot,
		clips,
	};
	const errors = validateAnim(file);
	if (errors.length) throw new Error(errors.join('; '));
	return { file, source, frames: list, warnings };
}

/** Cut an Aseprite export into frame PNGs under `root` and write the anim.json. */
export async function importAseprite(exportPath: string, animPath: string, root: string) {
	const input = Bun.file(exportPath);
	if (!(await input.exists())) throw new Error(`no such file: ${exportPath}`);
	const data = (await input.json()) as AsepriteExport;
	const previous = (await Bun.file(animPath).exists()) ? await readAnim(animPath) : undefined;
	const name = previous?.name ?? basename(animPath).replace(/(\.anim)?\.json$/, '');
	const { file, source, frames, warnings } = fromAseprite(data, name, previous);
	const image = data.meta?.image;
	if (typeof image !== 'string' || image !== basename(image) || image.includes('\\') || image === '..') {
		throw new Error(`meta.image '${image}' is not a bare file name: the sheet goes next to the export`);
	}
	const sheetPath = inside(dirname(exportPath), image);
	if (!(await Bun.file(sheetPath).exists())) throw new Error(`no such sheet: ${sheetPath}`);
	const sheet = await load(sheetPath);
	const { w, h } = file.frame;
	// Every target is checked before the first write.
	const animTarget = inside(dirname(animPath), basename(animPath));
	const targets = new Map([...source.keys()].map((frame) => [frame, inside(root, `${frame}.png`)]));
	for (const index of source.values()) {
		const { frame: from, spriteSourceSize: at } = frames[index] as AsepriteFrame;
		const fits = (x: number, y: number, width: number, height: number) =>
			[x, y, from.w, from.h].every((n) => Number.isInteger(n) && n >= 0) && x + from.w <= width && y + from.h <= height;
		if (!fits(from.x, from.y, sheet.width, sheet.height) || !fits(at.x, at.y, w, h)) {
			throw new Error(`frame ${index} lies outside ${image} or the canvas: export the sheet and the JSON together`);
		}
	}
	for (const [frame, index] of source) {
		const { frame: from, spriteSourceSize: at } = frames[index] as AsepriteFrame;
		const pixels = Buffer.alloc(w * h * 4);
		for (let y = 0; y < from.h; y++) {
			const start = ((from.y + y) * sheet.width + from.x) * 4;
			sheet.data.copy(pixels, ((at.y + y) * w + at.x) * 4, start, start + from.w * 4);
		}
		save(targets.get(frame) as string, encodePng(pixels, w, h, 6));
	}
	save(animTarget, Buffer.from(`${JSON.stringify(file, null, '\t')}\n`));
	return { anim: animPath, frames: source.size, clips: Object.keys(file.clips), warnings };
}

if (import.meta.main) {
	const usage = {
		atlas: 'atlas <name.anim.json> <out dir> [--frames dir] [--tick-rate 60]',
		aseprite: 'aseprite <export.json> <name.anim.json> <frames dir>',
	};
	try {
		const { values, positionals } = parseArgs({
			allowPositionals: true,
			options: { frames: { type: 'string' }, 'tick-rate': { type: 'string', default: '60' } },
		});
		const [command, first, second, third] = positionals;
		if (command === 'atlas' && first && second) {
			const file = await readAnim(first);
			const report = await pack(file, values.frames ?? dirname(first), second, Number(values['tick-rate']));
			console.log(JSON.stringify(report));
		} else if (command === 'aseprite' && first && second && third) {
			console.log(JSON.stringify(await importAseprite(first, second, third)));
		} else {
			usageError('pack.ts', usage);
		}
	} catch (error) {
		fail(error instanceof Error ? error.message : String(error));
	}
}
