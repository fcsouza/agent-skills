import { afterAll, beforeAll, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	checkSeconds,
	type ClipRequest,
	clipPrompt,
	estimateClipUsd,
	extractFrames,
	generate,
	matteFrames,
	padFor,
	padStill,
	videoBody,
} from '../../skills/game-sprites/scripts/clip';
import { encodePng, load } from '../../skills/game-sprites/scripts/image';
import { readLog, spentUsd } from '../../skills/game-sprites/scripts/gemini';

const root = mkdtempSync(join(tmpdir(), 'clip-'));
const still = join(root, 'still.png');
const video = join(root, 'made.mp4');

const request: ClipRequest = {
	name: 'walk',
	action: 'walks in place with clear alternating steps',
	seconds: 3,
	resolution: '360p',
	loop: true,
	pinEnd: false,
	key: 'magenta',
	fixes: [],
};

const seen: Array<{ path: string; body?: { input: Array<{ type: string; data?: string }>; response_format: Record<string, string> } }> = [];
let downloadWorks = true;
let state = '';
let server: ReturnType<typeof Bun.serve>;
const api = () => ({ baseUrl: `http://localhost:${server.port}/v1beta`, keyEnv: 'CLIP_TEST_KEY', pollMs: 1 });

beforeAll(async () => {
	process.env.CLIP_TEST_KEY = 'not-a-real-key';
	// A 100x100 still: a blue body standing on row 90.
	const data = new Uint8Array(100 * 100 * 4);
	for (let y = 20; y < 90; y++) for (let x = 35; x < 65; x++) data.set([30, 60, 200, 255], (y * 100 + x) * 4);
	writeFileSync(still, encodePng(data, 100, 100, 6));
	// A 3 s clip that repeats: a blue box that bobs on magenta, back at the start each second.
	const made = Bun.spawnSync([
		'ffmpeg', '-loglevel', 'error', '-y',
		'-f', 'lavfi', '-i', 'color=c=0xFF00FF:s=640x360:r=24:d=3',
		'-f', 'lavfi', '-i', 'color=c=0x1E3CC8:s=108x252:r=24:d=3',
		'-filter_complex', "[0][1]overlay=x=266:y='72-20*abs(sin(PI*t))'",
		'-pix_fmt', 'yuv420p', video,
	]);
	expect(made.exitCode).toBe(0);
	let polls = 0;
	server = Bun.serve({
		port: 0,
		async fetch(r) {
			const path = new URL(r.url).pathname;
			if (r.method === 'POST') {
				seen.push({ path, body: (await r.json()) as (typeof seen)[number]['body'] });
				return Response.json({
					id: 'v1_clip',
					status: 'completed',
					steps: [{ type: 'model_output', content: [{ type: 'video', mime_type: 'video/mp4', uri: 'https://elsewhere.invalid/v1beta/files/abc-123:download?alt=media' }] }],
					usage: { total_input_tokens: 2000, total_output_tokens: 17376, output_tokens_by_modality: [{ modality: 'video', tokens: 17376 }] },
				});
			}
			seen.push({ path });
			if (path.endsWith(':download')) return downloadWorks ? new Response(Bun.file(video)) : new Response('gone', { status: 500 });
			if (state) return Response.json({ state });
			return Response.json({ state: ++polls === 1 ? 'PROCESSING' : 'ACTIVE' });
		},
	});
});
afterAll(() => {
	server.stop(true);
	rmSync(root, { recursive: true, force: true });
});

test('the request: still first and last, duration, shape, prompt', () => {
	const body = videoBody(request, still, '16:9');
	expect(body.model).toBe('gemini-omni-1.2-flash');
	expect(body.input.map((p) => p.type)).toEqual(['image', 'image', 'text']);
	expect(body.response_format).toEqual({ type: 'video', aspect_ratio: '16:9', resolution: '360p', duration: '3s', delivery: 'uri' });
	expect(videoBody({ ...request, loop: false }, still, '16:9').input).toHaveLength(2);
	expect(clipPrompt(request)).toContain('never turns around');
	expect(() => clipPrompt({ ...request, action: 'breathes very slowly' })).toThrow('invisible');
	expect(() => checkSeconds(11, true)).toThrow('3 to 10');
	expect(() => checkSeconds(15, false)).not.toThrow();
	expect(estimateClipUsd(5, '720p')).toBeCloseTo(0.3701, 3);
});

test('the pad keeps the still centred on an allowed shape', async () => {
	expect(padFor({ width: 100, height: 100 }, '720p')).toMatchObject({ aspect: '16:9', x: 280, y: 0, w: 720, h: 720 });
	expect(padFor({ width: 60, height: 100 }, '720p')).toMatchObject({ aspect: '9:16', x: 0, w: 720, h: 1200 });
	const padded = join(root, 'padded.png');
	await padStill(still, padded, 'magenta', '360p');
	const image = await load(padded);
	expect([image.width, image.height]).toEqual([640, 360]);
	expect([...image.data.subarray(0, 4)]).toEqual([255, 0, 255, 255]);
	const middle = (180 * 640 + 320) * 4;
	expect([...image.data.subarray(middle, middle + 3)]).toEqual([30, 60, 200]);
});

test('generate: budget, poll, download from our host, log, resume', async () => {
	const out = join(root, 'out');
	const padded = join(root, 'padded.png');
	await expect(generate(request, padded, '16:9', { ...api(), out, budgetUsd: 0.01 })).rejects.toThrow('over the budget of $0.01');
	await expect(generate(request, padded, '16:9', { ...api(), out })).rejects.toThrow('--budget-usd is required');
	expect(seen).toHaveLength(0);

	// The download fails after the paid call: the next run fetches it without paying.
	downloadWorks = false;
	await expect(generate(request, padded, '16:9', { ...api(), out, budgetUsd: 1 })).rejects.toThrow('HTTP 500');
	const paid = spentUsd(readLog(out));
	expect(paid).toBeCloseTo((2000 * 1.5 + 17376 * 12) / 1e6, 3);
	downloadWorks = true;
	const made = await generate(request, padded, '16:9', { ...api(), out, budgetUsd: 1 });
	expect(made).toMatchObject({ status: 'generated', costUsd: 0 });
	expect(seen.filter((s) => s.body)).toHaveLength(1);
	expect(seen.at(-1)?.path).toBe('/v1beta/files/abc-123:download');
	expect(readFileSync(made.video)).toEqual(readFileSync(video));
	expect(spentUsd(readLog(out))).toBe(paid);
	expect(readLog(out).pictures[0]).toMatchObject({ id: 'clip-walk', status: 'done', files: ['clips/walk/clip.mp4'], interactionId: 'v1_clip' });

	const calls = seen.length;
	expect((await generate(request, padded, '16:9', { ...api(), out, budgetUsd: 1 })).status).toBe('kept');
	expect((await generate({ ...request, fixes: ['No zoom.'] }, padded, '16:9', { ...api(), out, budgetUsd: 1 })).status).toBe('stale');
	expect(seen).toHaveLength(calls);
});

test('a retake whose download failed is fetched by the next --redo, not paid again', async () => {
	const out = join(root, 'retake');
	const padded = join(root, 'padded.png');
	const options = { ...api(), out, budgetUsd: 2 };
	const posts = () => seen.filter((s) => s.body).length;
	await generate(request, padded, '16:9', options);
	const before = posts();
	downloadWorks = false;
	await expect(generate(request, padded, '16:9', { ...options, redo: true })).rejects.toThrow('HTTP 500');
	downloadWorks = true;
	const paid = spentUsd(readLog(out));
	const made = await generate(request, padded, '16:9', { ...options, redo: true });
	expect(made).toMatchObject({ status: 'generated', costUsd: 0 });
	expect(made.video).toEndWith('clip.2.mp4');
	expect(posts()).toBe(before + 1);
	expect(spentUsd(readLog(out))).toBe(paid);
	expect(readLog(out).pictures.map((e) => e.status)).toEqual(['done', 'done']);
});

test('a clip the API could not finish is asked for again, and both are counted', async () => {
	const out = join(root, 'failed');
	const padded = join(root, 'padded.png');
	const posts = () => seen.filter((s) => s.body).length;
	const before = posts();
	state = 'FAILED';
	await expect(generate(request, padded, '16:9', { ...api(), out, budgetUsd: 1 })).rejects.toThrow('generation failed');
	state = '';
	expect((await generate(request, padded, '16:9', { ...api(), out, budgetUsd: 1 })).status).toBe('generated');
	expect(posts()).toBe(before + 2);
	expect(readLog(out).pictures.map((e) => e.status)).toEqual(['failed', 'done']);
	expect(readLog(out).pictures.every((e) => e.costUsd > 0)).toBeTrue();
});

test('ffmpeg: crop back to the still, chosen rate, loop, matte', async () => {
	const pad = await padStill(still, join(root, 'padded.png'), 'magenta', '360p');
	const raw = await extractFrames(video, join(root, 'raw'), pad, 6, false);
	expect(raw).toHaveLength(18);
	const first = await load(raw[0] ?? '');
	expect([first.width, first.height]).toEqual([100, 100]);

	// Cut to one second and a frame: the last frame repeats the first and a loop drops it.
	const short = join(root, 'short.mp4');
	Bun.spawnSync(['ffmpeg', '-loglevel', 'error', '-y', '-i', video, '-frames:v', '25', short]);
	expect(await extractFrames(short, join(root, 'loop'), pad, 24, true)).toHaveLength(24);

	const matte = await matteFrames(raw, join(root, 'frames'), 'magenta');
	expect(matte).toEqual({ written: 18, failed: [] });
	const clean = await load(join(root, 'frames/00.png'));
	expect(clean.data[3]).toBe(0);
	// The box stood on video row 72 + 252 = 324, which is row 90 of the still.
	const alpha = (y: number) => clean.data[(y * 100 + 50) * 4 + 3] ?? 0;
	expect(alpha(88)).toBeGreaterThan(200);
	expect(alpha(92)).toBe(0);
	expect(existsSync(join(root, 'frames/17.png'))).toBeTrue();
});

test('bad numbers stop the run before any call', () => {
	const script = join(import.meta.dir, '../../skills/game-sprites/scripts/clip.ts');
	for (const [option, value] of [['timeout', 'abc'], ['fps', '60'], ['budget-usd', '-1'], ['resolution', 'constructor']]) {
		const run = Bun.spawnSync([process.execPath, script, '--still', still, '--name', 'walk', '--action', 'walks in place with clear steps', '--out', join(root, 'bad'), `--${option}`, value!]);
		expect([option, run.exitCode]).toEqual([option, 1]);
		expect(run.stderr.toString()).toContain(`--${option}`);
	}
	expect(existsSync(join(root, 'bad'))).toBeFalse();
});

test('a planted link in the clip folder is refused, and nothing outside changes', () => {
	const outside = join(root, 'outside.png');
	writeFileSync(outside, 'keep');
	const out = join(root, 'planted');
	mkdirSync(join(out, 'clips/walk'), { recursive: true });
	symlinkSync(outside, join(out, 'clips/walk/first.png'));
	const script = join(import.meta.dir, '../../skills/game-sprites/scripts/clip.ts');
	const run = Bun.spawnSync([process.execPath, script, '--still', still, '--name', 'walk', '--action', 'walks in place with clear steps', '--out', out, '--dry-run']);
	expect(run.exitCode).not.toBe(0);
	expect(run.stderr.toString()).toContain('refused');
	expect(readFileSync(outside, 'utf8')).toBe('keep');
});
