import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readLog, spentUsd } from '../../skills/game-sprites/scripts/gemini';
import { encodePng } from '../../skills/game-sprites/scripts/image';
import {
	accept,
	addPoses,
	betweenPicture,
	checkPlan,
	editPicture,
	importPicture,
	keyPictures,
	masterFile,
	masterPictures,
	type Plan,
	pictureFile,
	readPlan,
	run,
	sheetPicture,
	shq,
} from '../../skills/game-sprites/scripts/paint';

const root = mkdtempSync(join(tmpdir(), 'paint-'));
const script = join(import.meta.dir, '../../skills/game-sprites/scripts/paint.ts');

/** A red square on a clear 32x32 canvas. */
const square = () => {
	const data = new Uint8Array(32 * 32 * 4);
	for (let y = 8; y < 24; y++) for (let x = 8; x < 24; x++) data.set([200, 30, 30, 255], (y * 32 + x) * 4);
	return encodePng(data, 32, 32, 6);
};

type Body = {
	model: string;
	input: Array<{ type: string; mime_type?: string; data?: string; text?: string }>;
	response_format: Record<string, string>;
	generation_config: { thinking_level: string };
};
const seen: Array<{ path: string; key: string | null; body: Body }> = [];
let reply: (body: Body) => Response = () =>
	Response.json({
		id: `v1_${seen.length}`,
		status: 'completed',
		steps: [{ type: 'model_output', content: [{ type: 'image', mime_type: 'image/png', data: square().toString('base64') }] }],
		usage: { total_input_tokens: 1000, total_thought_tokens: 200, total_output_tokens: 1120, output_tokens_by_modality: [{ modality: 'image', tokens: 1120 }] },
	});
const answer = reply;
let server: ReturnType<typeof Bun.serve>;
const api = () => ({ baseUrl: `http://localhost:${server.port}/v1beta`, keyEnv: 'PAINT_TEST_KEY' });

beforeAll(() => {
	process.env.PAINT_TEST_KEY = 'not-a-real-key';
	server = Bun.serve({
		port: 0,
		async fetch(request) {
			const body = (await request.json()) as Body;
			seen.push({ path: new URL(request.url).pathname, key: request.headers.get('x-goog-api-key'), body });
			return reply(body);
		},
	});
});
afterAll(() => {
	server.stop(true);
	rmSync(root, { recursive: true, force: true });
});

const drawing = (id: string) => ({ id, feet: 'Both feet flat, NEAR foot ahead.', weight: 'Hips over the FAR foot.', hands: 'Both hands on the handle.' });
const plan: Plan = {
	name: 'hero',
	style: 'pixel',
	identity: 'A young smith with short red hair, a blue apron and a long hammer.',
	proportions: '3 heads tall, short legs.',
	moves: { attack: { drawings: [drawing('01'), drawing('02'), { ...drawing('03'), blow: true }] } },
	sheets: { potions: { kind: 'icons', grid: '4x2', items: ['a red potion', 'a blue potion'] } },
};
const out = (name: string) => join(root, name);
const cost = (1000 * 1.5 + 200 * 7.5 + 1120 * 30) / 1e6;

describe('prompts', () => {
	test('the master states facing three ways, framing and a transparent background', () => {
		const [first] = masterPictures(checkPlan(plan), 3, true);
		expect(first?.prompt).toContain('FACING RIGHT');
		expect(first?.prompt).toContain('toward the RIGHT edge');
		expect(first?.prompt).toContain('back is toward the LEFT edge');
		expect(first?.prompt).toContain('14 percent');
		expect(first?.prompt).toContain('transparent background');
		expect(first?.prompt).not.toContain('#FF00FF');
		expect(masterPictures(plan, 1, false)[0]?.prompt).toContain('#FF00FF');
	});

	test('keys name the master first and carry one sentence each', () => {
		const pictures = keyPictures(plan, 'attack', 'master.png', true);
		expect(pictures.map((p) => p.id)).toEqual(['attack-01', 'attack-02', 'attack-03']);
		expect(pictures[0]?.prompt).toStartWith('Reference image 1 is the approved master');
		expect(pictures[0]?.prompt).toContain('Feet: Both feet flat');
		const [strip] = keyPictures(plan, 'attack', 'master.png', true, { strip: 3 });
		expect(strip?.aspect).toBe('21:9');
		expect(strip?.prompt).toContain('Drawing 3:');
	});

	test('edit, between and sheet', () => {
		expect(editPicture(plan, 'x', 'a.png', 'a blue glove', 'm.png', true).prompt).toContain('THE ONLY CHANGE: a blue glove');
		const files = { master: 'm.png', after: 'a.png', before: 'b.png' };
		expect(betweenPicture(plan, 'attack', '01', '02', 'The hammer is behind the head.', files, true).refs).toHaveLength(3);
		expect(() => betweenPicture(plan, 'attack', '02', '03', 'x', files, true)).toThrow('the blow');
		expect(sheetPicture(plan, 'potions', true).aspect).toBe('16:9');
	});

	test('refuses what the painter gets wrong', () => {
		const bad = (hands: string) => ({ ...plan, moves: { a: { drawings: [{ ...drawing('1'), hands }] } } });
		expect(() => checkPlan(bad('The left hand is raised.'))).toThrow('NEAR');
		expect(() => checkPlan(bad('The hammer is at 45 degrees.'))).toThrow('angles');
		expect(() => checkPlan(bad('Red #ff0000 gloves.'))).toThrow('HEX');
		expect(() => checkPlan(bad(' '))).toThrow('hands is missing');
		expect(() => checkPlan({ ...plan, proportions: '' })).toThrow('head count');
	});
});

describe('poses from a clip', () => {
	test('writes drawings into the plan and paints them from the master and the pose', async () => {
		const frames = out('frames');
		mkdirSync(frames, { recursive: true });
		for (const n of ['07', '10']) writeFileSync(join(frames, `${n}.png`), square());
		const file = join(root, 'poses.json');
		writeFileSync(file, JSON.stringify(plan));
		expect(() => addPoses(file, 'attack', frames, [7])).toThrow('--replace');
		expect(() => addPoses(file, 'run', frames, [8])).toThrow('no such frame');
		expect(() => addPoses(file, 'run', frames, [])).toThrow('frame numbers');
		expect(addPoses(file, 'run', frames, [10, 7])).toEqual([
			{ id: '01', pose: 'poses/run/01.png' },
			{ id: '02', pose: 'poses/run/02.png' },
		]);
		expect(JSON.parse(readFileSync(file, 'utf8')).moves.run.drawings[0].pose).toBe('poses/run/01.png');

		const loaded = readPlan(file);
		const [first] = keyPictures(loaded, 'run', 'master.png', true);
		expect(first?.refs.map((r) => r.file)).toEqual(['master.png', join(root, 'poses/run/01.png')]);
		expect(first?.prompt).toContain('Reference image 2 is a pose guide only');
		expect(first?.prompt).toContain('in the pose of reference image 2, in true pixel art');
		expect(first?.prompt).not.toContain('Feet:');
		expect(() => keyPictures(loaded, 'run', 'master.png', true, { strip: 2 })).toThrow('drop --strip');

		const dir = out('p');
		writeFileSync(join(root, 'm.png'), square());
		await run(keyPictures(loaded, 'run', join(root, 'm.png'), true), { ...api(), out: dir, step: 'keys', budgetUsd: 1 });
		expect(seen.at(-1)?.body.input.map((part) => part.type)).toEqual(['image', 'image', 'text']);
		expect(readLog(dir).pictures.map((e) => e.id)).toEqual(['run-01', 'run-02']);
	});

	test('sentences stay optional beside a pose, and required without one', () => {
		const one = (d: object) => ({ ...plan, moves: { run: { drawings: [{ id: '01', ...d }] } } });
		const [p] = keyPictures(checkPlan(one({ pose: 'a.png', hands: 'The NEAR hand holds the hammer.' })), 'run', 'm.png', true);
		expect(p?.prompt).toContain('Hands: The NEAR hand holds the hammer.');
		expect(() => checkPlan(one({ hands: 'x' }))).toThrow('or give a pose picture');
	});
});

describe('calls', () => {
	test('request shape, files, log and resume', async () => {
		const dir = out('a');
		const start = seen.length;
		const results = await run(masterPictures(plan, 3, true), { ...api(), out: dir, step: 'master', budgetUsd: 1 });
		expect(results.map((r) => r.status)).toEqual(['painted', 'painted', 'painted']);
		const call = seen[start];
		expect(call?.path).toBe('/v1beta/interactions');
		expect(call?.key).toBe('not-a-real-key');
		expect(call?.body.model).toBe('gemini-nano-banana-3');
		expect(call?.body.response_format).toEqual({ type: 'image', mime_type: 'image/png', background: 'transparent', aspect_ratio: '1:1', image_size: '1K' });
		expect(call?.body.generation_config.thinking_level).toBe('medium');
		const log = readLog(dir);
		expect(log.pictures.map((e) => e.files[0])).toEqual(['master-1.png', 'master-2.png', 'master-3.png']);
		expect(spentUsd(log)).toBeCloseTo(cost * 3, 3);
		expect(readFileSync(join(dir, 'paint-log.json'), 'utf8')).not.toContain('not-a-real-key');

		expect(() => masterFile(dir)).toThrow('no accepted master');
		accept(dir, 'master-2');
		const keys = keyPictures(plan, 'attack', masterFile(dir), true, { only: ['01'] });
		await run(keys, { ...api(), out: dir, step: 'keys', budgetUsd: 1 });
		const sent = seen.at(-1)?.body.input ?? [];
		expect(sent.map((part) => part.type)).toEqual(['image', 'text']);
		expect(sent[0]?.data).toBe(readFileSync(join(dir, 'master-2.png')).toString('base64'));
		expect(readLog(dir).pictures.at(-1)?.references[0]?.file).toBe('master-2.png');

		const calls = seen.length;
		const again = await run(keys, { ...api(), out: dir, step: 'keys', budgetUsd: 1 });
		expect(again[0]?.status).toBe('kept');
		expect(seen.length).toBe(calls);
	});

	test('an accepted picture is never painted again, a changed plan is reported', async () => {
		const dir = out('b');
		const [one] = masterPictures(plan, 1, true);
		if (!one) throw new Error('no picture');
		const options = { ...api(), out: dir, step: 'master' as const, budgetUsd: 1 };
		await run([one], options);
		const changed = { ...one, prompt: `${one.prompt} More.` };
		expect((await run([changed], options))[0]?.status).toBe('stale');
		expect((await run([changed], { ...options, redo: true }))[0]?.files).toEqual(['master-1.2.png']);
		accept(dir, 'master-1');
		const calls = seen.length;
		expect((await run([changed], { ...options, redo: true }))[0]?.status).toBe('accepted');
		expect(seen.length).toBe(calls);
		await expect(importPicture(dir, 'master-1', pictureFile(dir, 'master-1'), 'codex')).rejects.toThrow('accepted');
	});

	test('stops before the call that would pass the budget, then goes on', async () => {
		const dir = out('c');
		const calls = seen.length;
		const results = await run(masterPictures(plan, 3, true), { ...api(), out: dir, step: 'master', budgetUsd: 0.09 });
		expect(results.map((r) => r.status)).toEqual(['painted', 'budget']);
		expect(results[1]?.note).toContain('budget of $0.09');
		expect(seen.length).toBe(calls + 1);
		const resumed = await run(masterPictures(plan, 3, true), { ...api(), out: dir, step: 'master', budgetUsd: 1 });
		expect(resumed.map((r) => r.status)).toEqual(['kept', 'painted', 'painted']);
		await expect(run(masterPictures(plan, 1, true), { ...api(), out: out('c2'), step: 'master' })).rejects.toThrow('--budget-usd is required');
	});

	test('a refusal costs nothing, a lost answer is counted, both are logged', async () => {
		const dir = out('d');
		const options = { ...api(), out: dir, step: 'master' as const, budgetUsd: 1 };
		reply = () => Response.json([{ error: { message: 'API key not valid' } }], { status: 400 });
		const refused = await run(masterPictures(plan, 3, true), options);
		expect(refused).toHaveLength(1);
		expect(refused[0]).toMatchObject({ status: 'failed', note: 'HTTP 400: API key not valid', costUsd: 0 });
		reply = () => new Response('upstream broke', { status: 503 });
		const lost = await run(masterPictures(plan, 1, true), options);
		expect(lost[0]?.costUsd).toBeGreaterThan(0);
		reply = () => Response.json({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 'I cannot draw that.' }] }] });
		expect((await run(masterPictures(plan, 1, true), options))[0]?.note).toContain('I cannot draw that.');
		reply = answer;
		expect(readLog(dir).pictures.map((e) => e.status)).toEqual(['failed', 'failed', 'failed']);
		await expect(run(masterPictures(plan, 1, true), { ...options, keyEnv: 'NO_SUCH_KEY' })).rejects.toThrow('NO_SUCH_KEY is empty');
	});

	test('a call is logged at its estimate before the answer comes', async () => {
		const dir = out('early');
		let during = 0;
		reply = (body) => {
			during = spentUsd(readLog(dir));
			return answer(body);
		};
		await run(masterPictures(plan, 1, true), { ...api(), out: dir, step: 'master', budgetUsd: 1 });
		reply = answer;
		expect(during).toBeGreaterThan(0);
		expect(readLog(dir).pictures).toHaveLength(1);
		expect(readLog(dir).pictures[0]).toMatchObject({ status: 'done' });
		expect(readLog(dir).pictures[0]?.error).toBeUndefined();
	});

	test('two runs at once keep both entries and share the budget', async () => {
		const dir = out('twice');
		const [a, b, c] = masterPictures(plan, 3, true);
		const options = { ...api(), out: dir, step: 'master' as const, budgetUsd: 1 };
		await Promise.all([run([a!], options), run([b!], options)]);
		expect(readLog(dir).pictures.map((e) => e.id).sort()).toEqual(['master-1', 'master-2']);
		const spent = spentUsd(readLog(dir));
		const estimate = readLog(dir).pictures[0]!.estimatedUsd;
		const tight = { ...options, budgetUsd: spent + estimate * 1.5 };
		const both = (await Promise.all([run([c!], tight), run([{ ...c!, id: 'master-4' }], tight)])).flat().map((r) => r.status);
		expect(both.sort()).toEqual(['budget', 'painted']);
	});

	test('a log whose cost is not a number is refused, so the budget holds', async () => {
		const dir = out('nan');
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, 'paint-log.json'), JSON.stringify({ version: 1, pictures: [{ key: 'k', id: 'x', files: [] }] }));
		const calls = seen.length;
		await expect(run(masterPictures(plan, 1, true), { ...api(), out: dir, step: 'master', budgetUsd: 0.0001 })).rejects.toThrow('costUsd');
		expect(seen.length).toBe(calls);
	});

	test('codex and agy write a prompt and a command, import brings the picture back', async () => {
		const dir = out('e');
		for (const provider of ['codex', 'agy'] as const) {
			const [result] = await run(masterPictures(plan, 1, false), { out: dir, step: 'master', provider });
			expect(result?.command).toContain(provider === 'codex' ? 'codex exec' : 'agy --input-format');
			expect(result?.note).toContain('not tested');
		}
		expect(readFileSync(join(dir, 'prompts/master-1.codex.txt'), 'utf8')).toContain('<art_direction>');
		const painted = join(root, 'painted.png');
		writeFileSync(painted, square());
		await importPicture(dir, 'master-1', painted, 'codex');
		expect(existsSync(pictureFile(dir, 'master-1'))).toBeTrue();
		await importPicture(dir, 'master-2', painted, 'gemini');
		expect((await run(masterPictures(plan, 2, true).slice(1), { ...api(), out: dir, step: 'master' }))[0]?.status).toBe('kept');
	});

	test('the command line: dry run needs no key, errors are one line', async () => {
		const file = join(root, 'plan.json');
		writeFileSync(file, JSON.stringify(plan));
		const cli = async (...args: string[]) => {
			const child = Bun.spawn([process.execPath, script, ...args], { env: { PATH: process.env.PATH ?? '' }, stdout: 'pipe', stderr: 'pipe' });
			return { code: await child.exited, out: await new Response(child.stdout).text(), err: await new Response(child.stderr).text() };
		};
		const dry = await cli('master', '--plan', file, '--out', out('f'), '--dry-run');
		expect(dry.code).toBe(0);
		const printed = JSON.parse(dry.out);
		expect(printed.results).toHaveLength(3);
		expect(printed.results[0].request.model).toBe('gemini-nano-banana-3');
		const none = await cli('master', '--plan', file, '--out', out('f'));
		expect(none.code).toBe(1);
		expect(none.err).toContain('--budget-usd is required');
		const nokey = await cli('master', '--plan', file, '--out', out('f'), '--budget-usd', '1');
		expect(nokey.err).toContain('GEMINI_API_KEY is empty');
		expect((await cli('keys', '--plan', file, '--out', out('f'), '--move', 'attack')).err).toContain('no accepted master');
	});
});

describe('printed commands', () => {
	test('a hostile path stays one argument', async () => {
		const nasty = `a'; touch pwned; echo '$(id)`;
		const out = Bun.spawnSync(['bash', '-c', `printf %s ${shq(nasty)}`]).stdout.toString();
		expect(out).toBe(nasty);
	});
	test('move and sheet names must be safe', () => {
		const dir = mkdtempSync(join(tmpdir(), 'paint-names-'));
		const drawing = { id: '01', feet: 'flat', weight: 'even', hands: 'empty' };
		for (const plan of [{ moves: { "x'; id": { drawings: [drawing] } } }, { sheets: { '../up': { kind: 'icons', grid: '1x1', items: ['a'] } } }]) {
			const file = join(dir, 'plan.json');
			writeFileSync(file, JSON.stringify({ name: 'hero', style: 'hd', identity: 'a hero', proportions: 'five heads tall', ...plan }));
			expect(() => readPlan(file)).toThrow('not a safe');
		}
	});
});

describe('files stay in their folder', () => {
	const box = mkdtempSync(join(tmpdir(), 'paint-box-'));
	afterAll(() => rmSync(box, { recursive: true, force: true }));
	const elsewhere = join(box, 'elsewhere');
	mkdirSync(elsewhere);
	writeFileSync(join(elsewhere, 'private.png'), square());

	test('a log that names a file outside is refused', () => {
		const out = join(box, 'out');
		mkdirSync(out);
		symlinkSync(join(elsewhere, 'private.png'), join(out, 'link.png'));
		for (const file of ['../elsewhere/private.png', join(elsewhere, 'private.png'), 'link.png']) {
			const entry = { key: 'k', id: 'master-1', step: 'master', status: 'done', accepted: true, files: [file], costUsd: 0 };
			writeFileSync(join(out, 'paint-log.json'), JSON.stringify({ version: 1, pictures: [entry] }));
			expect(() => masterFile(out)).toThrow('refused');
			expect(() => pictureFile(out, 'master-1')).toThrow('refused');
		}
	});

	test('poses are not read from or written outside the plan folder', () => {
		const dir = join(box, 'plan');
		const frames = join(box, 'frames');
		for (const d of [dir, frames]) mkdirSync(d);
		writeFileSync(join(frames, '00.png'), square());
		const plan = join(dir, 'plan.json');
		const base = { name: 'hero', style: 'hd', identity: 'a hero', proportions: 'five heads tall' };
		writeFileSync(plan, JSON.stringify({ ...base, moves: { run: { drawings: [{ id: '01', pose: '../elsewhere/private.png' }] } } }));
		expect(() => readPlan(plan)).toThrow('refused');
		writeFileSync(plan, JSON.stringify(base));
		symlinkSync(elsewhere, join(dir, 'poses'));
		expect(() => addPoses(plan, 'run', frames, [0])).toThrow('refused');
		expect(readdirSync(elsewhere)).toEqual(['private.png']);
	});
});
