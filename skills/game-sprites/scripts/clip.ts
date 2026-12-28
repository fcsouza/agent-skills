/**
 * Image to video with Gemini Omni, then video to keyed frames.
 *
 * Ported from agent-sprite-forge skills/video2dsprite/references/motion-prompts.md
 * (MIT, Copyright (c) 2026 0x0funky), see NOTICE.md.
 *
 * Contract
 * - Input: the approved still (transparent or on a flat key) and one action.
 * - The still is laid on a flat key colour and padded to 16:9 or 9:16, the only
 *   shapes the model makes. Frames are cropped back to the still's size, so the
 *   foot line stays where it was.
 * - `--loop` sends the still as first and as last frame and drops a final frame
 *   that repeats the first.
 * - Calls are recorded in the same `paint-log.json` as paint.ts and count
 *   against the same `--budget-usd`. A clip on disk is not generated again.
 * - Output: `clips/<name>/clip.mp4` (a retake is `clip.2.mp4`), `clips/<name>/raw/NN.png` (keyed video
 *   frames), `frames/<name>/NN.png` (matte.ts applied). Audio is dropped.
 * - Needs ffmpeg on PATH.
 *
 * Time is seconds (the API takes whole seconds) and frames per second. Money is
 * USD, estimated from the prices read 2026-12-28. Run live once on one HD
 * character (idle and run, 4 s at 720p, $0.29 each). With both ends pinned the
 * clip starts and ends standing: cut the cycle from its middle.
 *
 *   bun clip.ts --still art/hero/master-2.png --plan p.json --name walk --loop \
 *     --action "walks in place as on a treadmill, clear alternating steps with heel contact" \
 *     --out art/hero --budget-usd 2 [--seconds 4] [--fps 12] [--resolution 720p]
 *     [--fix "..."]... [--pin-end] [--key magenta|green] [--video made.mp4] [--redo] [--dry-run]
 */

import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { fail, load, type Raster, type Size, writeRgba } from './image';
import { softMatte } from './matte';
import {
	type Api,
	ApiError,
	apiKey,
	BASE_URL,
	current,
	elide,
	freeName,
	imagePart,
	interact,
	type LogEntry,
	needBudget,
	outputs,
	readLog,
	reserve,
	saveEntry,
	sha256,
	spentUsd,
	tokenUsage,
	usageUsd,
} from './gemini';
import { lint, type Plan, readPlan, shq } from './paint';
import { inside, NAME } from './paths';

export const VIDEO_MODEL = 'gemini-omni-1.2-flash';
/** USD per million tokens, read 2026-12-28. */
const PRICE = { input: 1.5, text: 9, media: 12 };
/** Video output tokens per second, from the pricing page. */
const TOKENS_PER_SECOND = { '360p': 1931, '720p': 5792, '1080p': 8688, '4k': 17376 } as const;
const HEIGHT = { '360p': 360, '720p': 720, '1080p': 1080, '4k': 2160 } as const;
const KEYS = { magenta: [255, 0, 255], green: [0, 255, 0] } as const;

export type Resolution = keyof typeof TOKENS_PER_SECOND;
export type Key = keyof typeof KEYS;
export type Aspect = '16:9' | '9:16';

export interface Pad {
	canvas: Size;
	/** Where the still sits on the canvas, in canvas pixels. */
	x: number;
	y: number;
	w: number;
	h: number;
	/** The still's own size: every frame comes back to it. */
	still: Size;
	aspect: Aspect;
}

/** The largest placement of the still on the smallest canvas the model makes. */
export function padFor(still: Size, resolution: Resolution = '720p'): Pad {
	const aspect: Aspect = still.width >= still.height * 0.8 ? '16:9' : '9:16';
	const short = HEIGHT[resolution];
	const long = Math.round((short * 16) / 9);
	const canvas = aspect === '16:9' ? { width: long, height: short } : { width: short, height: long };
	const scale = Math.min(canvas.width / still.width, canvas.height / still.height);
	const w = Math.round(still.width * scale);
	const h = Math.round(still.height * scale);
	return { canvas, x: Math.floor((canvas.width - w) / 2), y: Math.floor((canvas.height - h) / 2), w, h, still: { width: still.width, height: still.height }, aspect };
}

/** Writes the still on the key colour, at the canvas size. */
export async function padStill(file: string, out: string, key: Key = 'magenta', resolution: Resolution = '720p'): Promise<Pad> {
	if (!existsSync(file)) throw new Error(`no such still: ${file}`);
	const source = await load(file);
	const pad = padFor(source, resolution);
	const colour = KEYS[key];
	// Flatten before resizing, so colour hidden under clear pixels never reaches an edge.
	for (let p = 0; p < source.width * source.height; p++) {
		const a = (source.data[p * 4 + 3] ?? 0) / 255;
		for (let c = 0; c < 3; c++) {
			source.data[p * 4 + c] = Math.round((source.data[p * 4 + c] ?? 0) * a + (colour[c] ?? 0) * (1 - a));
		}
		source.data[p * 4 + 3] = 255;
	}
	const temp = mkdtempSync(join(tmpdir(), 'pad-still-'));
	let small: Raster;
	try {
		writeRgba(source.data, source, join(temp, 'flat.png'));
		small = await load(join(temp, 'flat.png'), { width: pad.w, height: pad.h });
	} finally {
		rmSync(temp, { recursive: true, force: true });
	}
	const { width, height } = pad.canvas;
	const canvas = Buffer.alloc(width * height * 4);
	for (let p = 0; p < width * height; p++) canvas.set([...colour, 255], p * 4);
	for (let y = 0; y < pad.h; y++) {
		small.data.copy(canvas, ((pad.y + y) * width + pad.x) * 4, y * pad.w * 4, (y + 1) * pad.w * 4);
	}
	writeRgba(canvas, pad.canvas, out);
	return pad;
}

export interface ClipRequest {
	name: string;
	action: string;
	plan?: Plan;
	seconds: number;
	resolution: Resolution;
	/** Start and end on the still. */
	loop: boolean;
	pinEnd: boolean;
	key: Key;
	fixes: string[];
}

const FACING = { e: 'facing RIGHT', w: 'facing LEFT', s: 'facing the viewer', n: 'with the back to the viewer' };

export function clipPrompt(c: ClipRequest): string {
	const action = lint(c.action, '--action').replace(/\.$/, '');
	const weak = /\b(tiny|barely|very slow(ly)?)\b/i.exec(action);
	if (weak) throw new Error(`--action: '${weak[0]}' makes the motion invisible at game size`);
	const { plan } = c;
	const facing = FACING[plan?.facing ?? 'e'];
	return [
		c.loop || c.pinEnd
			? 'Use the first image as the first frame and the second image as the last frame: the clip starts and ends in exactly that pose.'
			: 'Use the image as the first frame: the motion starts from that pose, position and size.',
		plan ? `The same character: ${plan.identity.trim()} Proportions: ${plan.proportions.trim()}` : 'The same character as in the image.',
		`The character stays ${facing} the entire time and never turns around.`,
		`The character ${action}.${c.loop ? ' A steady, evenly timed cycle that loops.' : ' One action only, at natural speed.'}`,
		'One single continuous shot with a locked camera: no zoom, no pan, no cuts. The character keeps the same size and the same spot.',
		`The background stays solid flat pure ${c.key} for the whole shot: no floor, no shadow, no glow. No dust, sparks, trails, particles or other effects. No text.`,
		'Keep the exact drawing style, outline, colours, costume and proportions of the image. No dialogue and no music.',
		...c.fixes.map((f) => lint(f, '--fix')),
	].join('\n');
}

export function videoBody(c: ClipRequest, padded: string, aspect: Aspect) {
	const still = imagePart(padded);
	return {
		model: VIDEO_MODEL,
		input: [still, ...(c.loop || c.pinEnd ? [still] : []), { type: 'text', text: clipPrompt(c) }],
		// A clip is often over 4 MB, the size up to which the docs allow inline data.
		response_format: { type: 'video', aspect_ratio: aspect, resolution: c.resolution, duration: `${c.seconds}s`, delivery: 'uri' },
	};
}

export function estimateClipUsd(seconds: number, resolution: Resolution): number {
	const input = 3000 * PRICE.input;
	const thought = 2000 * PRICE.text;
	return Number(((input + thought + seconds * TOKENS_PER_SECOND[resolution] * PRICE.media) / 1e6).toFixed(4));
}

/** The docs' limits: whole seconds, 3 to 10 with a last frame, 3 to 15 without. */
export function checkSeconds(seconds: number, pinned: boolean) {
	const max = pinned ? 10 : 15;
	if (!(Number.isInteger(seconds) && seconds >= 3 && seconds <= max)) {
		throw new Error(`--seconds is a whole number from 3 to ${max}${pinned ? ' when the last frame is pinned' : ''}`);
	}
}

/** The API no longer has this file, or never finished it. */
class GoneError extends Error {}

/** Waits for an uploaded result to be ready, then saves it. The key only goes to the API's own host. */
export async function download(fileId: string, to: string, api: Api, pollMs = 5000): Promise<void> {
	const base = api.baseUrl ?? BASE_URL;
	const headers = { 'x-goog-api-key': apiKey(api) };
	const limit = Date.now() + (api.timeout ?? 600) * 1000;
	for (;;) {
		const response = await fetch(`${base}/files/${fileId}`, { headers, signal: AbortSignal.timeout(60_000) });
		if (!response.ok) throw new (response.status === 404 ? GoneError : Error)(`file ${fileId}: HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
		const { state } = (await response.json()) as { state?: string };
		if (state === 'ACTIVE') break;
		if (state === 'FAILED') throw new GoneError(`file ${fileId}: generation failed`);
		if (Date.now() > limit) throw new Error(`file ${fileId} is still ${state}; run again to fetch it without paying again`);
		await Bun.sleep(pollMs);
	}
	const video = await fetch(`${base}/files/${fileId}:download?alt=media`, { headers, signal: AbortSignal.timeout(300_000) });
	if (!video.ok) throw new (video.status === 404 ? GoneError : Error)(`download ${fileId}: HTTP ${video.status}`);
	writeFileSync(to, Buffer.from(await video.arrayBuffer()));
}

export interface GenerateOptions extends Api {
	out: string;
	budgetUsd?: number;
	redo?: boolean;
	pollMs?: number;
}

/** Returns the clip's path, paying only when there is no finished or pending one. */
export async function generate(c: ClipRequest, padded: string, aspect: Aspect, o: GenerateOptions) {
	const id = `clip-${c.name}`;
	const dir = inside(o.out, `clips/${c.name}`);
	const body = videoBody(c, padded, aspect);
	const requestSha256 = sha256(JSON.stringify(body));
	const log = readLog(o.out);
	const done = current(log, o.out, id);
	if (done && (done.accepted || !o.redo)) {
		const file = join(o.out, done.files[0] ?? '');
		return { video: file, status: done.accepted ? 'accepted' : done.requestSha256 === requestSha256 ? 'kept' : 'stale', costUsd: 0 };
	}
	// Paid for earlier, never downloaded. `--redo` gives it up and pays for a new one.
	let entry = o.redo ? undefined : log.pictures.findLast((e) => e.id === id && e.status === 'failed' && e.remoteFile && e.requestSha256 === requestSha256);
	let inline: string | undefined;
	let costUsd = 0;
	if (!entry) {
		const estimatedUsd = estimateClipUsd(c.seconds, c.resolution);
		needBudget(o.budgetUsd);
		apiKey(o);
		entry = {
			key: randomUUID(),
			id,
			step: 'clip',
			provider: 'gemini',
			model: VIDEO_MODEL,
			prompt: clipPrompt(c),
			references: [{ file: relative(o.out, padded), role: c.loop || c.pinEnd ? 'first and last frame' : 'first frame', sha256: sha256(readFileSync(padded)) }],
			requestSha256,
			interactionId: null,
			files: [],
			costUsd: estimatedUsd,
			estimatedUsd,
			status: 'failed',
			at: new Date().toISOString(),
		} satisfies LogEntry;
		const refused = reserve(o.out, entry, o.budgetUsd);
		if (refused) throw new Error(refused);
		try {
			const interaction = await interact(body, o);
			entry.interactionId = interaction.id ?? null;
			const usage = tokenUsage(interaction);
			entry.usage = usage;
			if (usage.media > 0) entry.costUsd = usageUsd(usage, PRICE);
			const result = outputs(interaction, 'video').at(-1);
			inline = result?.data;
			entry.remoteFile = /files\/([A-Za-z0-9_-]+)/.exec(result?.uri ?? '')?.[1];
			if (!inline && !entry.remoteFile) throw new Error(`no video in the answer (status ${interaction.status}); a safety filter can block one`);
		} catch (error) {
			entry.error = error instanceof Error ? error.message : String(error);
			if (error instanceof ApiError && !error.billed) entry.costUsd = 0;
			saveEntry(o.out, entry);
			throw error;
		}
		costUsd = entry.costUsd;
		// On disk before the download, so a broken download does not lose the paid result.
		saveEntry(o.out, entry);
	}
	mkdirSync(dir, { recursive: true });
	// A retake gets its own file: earlier takes stay to be compared.
	const video = join(dir, freeName(dir, 'clip', '.mp4'));
	if (inline) writeFileSync(video, Buffer.from(inline, 'base64'));
	else {
		try {
			await download(entry.remoteFile ?? '', video, o, o.pollMs);
		} catch (error) {
			if (error instanceof GoneError) {
				// Nothing left to fetch: the next run asks for a new clip. The cost stays.
				entry.remoteFile = undefined;
				entry.error = error.message;
				saveEntry(o.out, entry);
			}
			throw error;
		}
	}
	entry.status = 'done';
	entry.error = undefined;
	entry.files = [relative(o.out, video)];
	saveEntry(o.out, entry);
	return { video, status: 'generated', costUsd };
}

async function ffmpeg(args: string[]) {
	if (!Bun.which('ffmpeg')) throw new Error('ffmpeg is not on PATH');
	const child = Bun.spawn(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', ...args], { stdout: 'ignore', stderr: 'pipe' });
	const stderr = await new Response(child.stderr).text();
	if ((await child.exited) !== 0) throw new Error(`ffmpeg: ${stderr.trim().slice(-400)}`);
}

/** Mean absolute difference of the colour channels, 0 to 255. */
const difference = (a: Raster, b: Raster) => {
	let sum = 0;
	for (let i = 0; i < a.data.length; i += 4) {
		for (let c = 0; c < 3; c++) sum += Math.abs((a.data[i + c] ?? 0) - (b.data[i + c] ?? 0));
	}
	return sum / ((a.data.length / 4) * 3);
};

/** A last frame closer than this to the first is the same pose again. Starting value. */
const SAME_POSE = 2;
const MAX_FPS = 24;

const numbered = (dir: string) => readdirSync(dir).filter((f) => /^\d+\.png$/.test(f)).sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10));

/** Crops the pad away and writes `NN.png` at the still's size, `fps` a second. */
export async function extractFrames(video: string, dir: string, pad: Pad, fps: number, loop: boolean): Promise<string[]> {
	if (!existsSync(video)) throw new Error(`no such video: ${video}`);
	if (!(fps > 0 && fps <= MAX_FPS)) throw new Error(`fps is above 0 and at most ${MAX_FPS}, the rate of the clip`);
	rmSync(dir, { recursive: true, force: true });
	mkdirSync(dir, { recursive: true });
	const { canvas, still } = pad;
	// Relative to the video, which need not be the canvas size.
	const crop = `crop=round(iw*${pad.w}/${canvas.width}):round(ih*${pad.h}/${canvas.height}):round(iw*${pad.x}/${canvas.width}):round(ih*${pad.y}/${canvas.height})`;
	await ffmpeg(['-i', video, '-an', '-vf', `fps=${fps},${crop},scale=${still.width}:${still.height}:flags=lanczos`, '-pix_fmt', 'rgb24', '-start_number', '0', join(dir, '%02d.png')]);
	const files = numbered(dir);
	if (loop && files.length > 2) {
		const [first, last] = [files[0] ?? '', files.at(-1) ?? ''];
		if (difference(await load(join(dir, first)), await load(join(dir, last))) < SAME_POSE) {
			rmSync(join(dir, last));
			files.pop();
		}
	}
	return files.map((f) => join(dir, f));
}

/** matte.ts on every frame. A frame it refuses is reported, not dropped in silence. */
export async function matteFrames(files: string[], dir: string, key: Key) {
	rmSync(dir, { recursive: true, force: true });
	const failed: Array<{ frame: string; why: string }> = [];
	const hex = `#${KEYS[key].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
	for (const [i, file] of files.entries()) {
		const name = `${String(i).padStart(2, '0')}.png`;
		try {
			const out = softMatte(await load(file), { key: hex });
			writeRgba(out.data, out, join(dir, name));
		} catch (error) {
			failed.push({ frame: name, why: error instanceof Error ? error.message : String(error) });
		}
	}
	return { written: files.length - failed.length, failed };
}

async function main(argv: string[]) {
	const { values: opt } = parseArgs({
		args: argv,
		options: {
			still: { type: 'string' },
			name: { type: 'string' },
			action: { type: 'string' },
			plan: { type: 'string' },
			out: { type: 'string' },
			seconds: { type: 'string', default: '4' },
			fps: { type: 'string', default: '12' },
			resolution: { type: 'string', default: '720p' },
			loop: { type: 'boolean', default: false },
			'pin-end': { type: 'boolean', default: false },
			key: { type: 'string', default: 'magenta' },
			fix: { type: 'string', multiple: true },
			video: { type: 'string' },
			'budget-usd': { type: 'string' },
			'key-env': { type: 'string' },
			timeout: { type: 'string' },
			redo: { type: 'boolean', default: false },
			'dry-run': { type: 'boolean', default: false },
		},
	});
	const need = (name: 'still' | 'name' | 'action' | 'out') => {
		const value = opt[name];
		if (!value) throw new Error(`needs --${name} (usage at the top of clip.ts)`);
		return value;
	};
	const name = need('name');
	if (!NAME.test(name)) throw new Error("--name: letters, digits, '-' and '_' only");
	if (!(opt.resolution && Object.hasOwn(TOKENS_PER_SECOND, opt.resolution))) throw new Error('--resolution is 360p, 720p, 1080p or 4k');
	if (!(opt.key && Object.hasOwn(KEYS, opt.key))) throw new Error('--key is magenta or green (green for a purple or pink character)');
	const pinned = Boolean(opt.loop || opt['pin-end']);
	const seconds = Number(opt.seconds);
	checkSeconds(seconds, pinned);
	const above = (option: 'budget-usd' | 'timeout' | 'fps') => {
		const value = opt[option];
		if (value === undefined) return undefined;
		if (!(Number(value) > 0)) throw new Error(`--${option} is a number above 0`);
		return Number(value);
	};
	const budgetUsd = above('budget-usd');
	const timeout = above('timeout');
	const fps = above('fps') ?? 0;
	// Before any call is paid for.
	if (fps > MAX_FPS) throw new Error(`--fps is at most ${MAX_FPS}, the rate of the clip`);
	if (!opt['dry-run'] && !Bun.which('ffmpeg')) throw new Error('ffmpeg is not on PATH');
	const out = need('out');
	const plan = opt.plan ? readPlan(opt.plan) : undefined;
	const request: ClipRequest = {
		name,
		action: need('action'),
		plan,
		seconds,
		resolution: opt.resolution as Resolution,
		loop: Boolean(opt.loop),
		pinEnd: Boolean(opt['pin-end']),
		key: opt.key as Key,
		fixes: opt.fix ?? [],
	};
	clipPrompt(request);
	const dir = inside(out, `clips/${name}`);
	const padded = inside(out, `clips/${name}/first.png`);
	mkdirSync(dir, { recursive: true });
	const pad = await padStill(need('still'), padded, request.key, request.resolution);
	const warnings = plan?.style === 'pixel' ? ["pixel art: use these frames only as pose guides ('paint.ts poses', then 'keys'); never downscale a clip into pixel art"] : [];
	const estimatedUsd = estimateClipUsd(seconds, request.resolution);
	if (opt['dry-run']) {
		return { dryRun: true, estimatedUsd, pad, request: elide(videoBody(request, padded, pad.aspect)), warnings };
	}
	const made = opt.video
		? { video: opt.video, status: 'given', costUsd: 0 }
		: await generate(request, padded, pad.aspect, {
				out,
				budgetUsd,
				redo: opt.redo,
				keyEnv: opt['key-env'],
				timeout,
			});
	if (made.status === 'stale') warnings.push('the request changed since this clip was made: add --redo to pay for a new take');
	const raw = await extractFrames(made.video, join(dir, 'raw'), pad, fps, request.loop);
	const frames = inside(out, `frames/${name}`);
	const matte = await matteFrames(raw, frames, request.key);
	return {
		...made,
		estimatedUsd,
		spentUsd: spentUsd(readLog(out)),
		fps: Number(opt.fps),
		raw: raw.length,
		matte,
		frames,
		warnings,
		next: request.loop
			? `bun motion.ts take ${shq(frames)}  (finds the cycle in the middle; the ends stand still). Pixel art: paint.ts poses with frames from one cycle`
			: 'choose the frames that tell the move; pixel art: paint.ts poses',
	};
}

if (import.meta.main) {
	try {
		console.log(JSON.stringify(await main(process.argv.slice(2)), null, 2));
	} catch (error) {
		fail(error instanceof Error ? error.message : String(error));
	}
}
