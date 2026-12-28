// Atlas, server file and Aseprite import, on frames drawn here.

import { afterAll, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AnimFile } from '../../skills/game-sprites/boilerplate/anim-types';
import { load, writeRgba } from '../../skills/game-sprites/scripts/image';
import { loadFrame, readAnim } from '../../skills/game-sprites/scripts/motion';
import { inside } from '../../skills/game-sprites/scripts/paths';
import { type Atlas, combat, fromAseprite, importAseprite, layout, pack } from '../../skills/game-sprites/scripts/pack';

const root = mkdtempSync(join(tmpdir(), 'pack-test-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const file: AnimFile = {
	version: 1,
	name: 'box',
	style: 'pixel',
	tickHz: 60,
	frame: { w: 8, h: 10 },
	pivot: { x: 3, y: 9 },
	emission: true,
	clips: {
		idle_e: { frames: ['box/idle_e/00', 'box/idle_e/01'], ticks: [10, 11], loop: true },
		attack_e: {
			frames: ['box/attack_e/00', 'box/attack_e/01', 'box/attack_e/02'],
			ticks: [5, 2, 7],
			loop: false,
			events: [{ frame: 1, name: 'hit' }],
			boxes: [{ frame: 1, kind: 'hit', x: 2, y: -8, w: 6, h: 4 }],
		},
		attack_w: { mirrorOf: 'attack_e' },
	},
};

/** A frame whose every pixel differs, so a wrong copy shows. */
function pixels(seed: number) {
	const data = Buffer.alloc(8 * 10 * 4);
	for (let p = 0; p < 80; p++) data.set([seed, p, 255 - p, 255], p * 4);
	return data;
}
const names = Object.values(file.clips).flatMap((c) => ('frames' in c ? c.frames : []));
names.forEach((name, i) => {
	writeRgba(pixels(i * 20), { width: 8, height: 10 }, join(root, `${name}.png`));
	writeRgba(pixels(i * 20 + 1), { width: 8, height: 10 }, join(root, `${name}.emission.png`));
});
await Bun.write(join(root, 'box.anim.json'), JSON.stringify(file));

describe('atlas', () => {
	const out = join(root, 'out');

	test('copies each frame exactly, extrudes its edge and keeps the layout for emission', async () => {
		const report = await pack(await readAnim(join(root, 'box.anim.json')), root, out, 20);
		expect(report.written).toEqual(['box.png', 'box.emission.png', 'box.json', 'box.anim.json', 'box.combat.json']);
		const atlas = (await Bun.file(join(out, 'box.json')).json()) as Atlas;
		for (const [suffix, seed] of [
			['', 0],
			['.emission', 1],
		] as const) {
			const sheet = await load(join(out, `box${suffix}.png`));
			expect([sheet.width, sheet.height]).toEqual([atlas.meta.size.w, atlas.meta.size.h]);
			const at = (x: number, y: number) => [...sheet.data.subarray((y * sheet.width + x) * 4, (y * sheet.width + x) * 4 + 4)];
			names.forEach((name, i) => {
				const { x, y } = atlas.frames[name]!.frame;
				const source = pixels(i * 20 + seed);
				for (let row = 0; row < 10; row++) {
					const from = ((y + row) * sheet.width + x) * 4;
					expect(sheet.data.subarray(from, from + 32)).toEqual(source.subarray(row * 32, row * 32 + 32));
				}
				expect(at(x - 1, y)).toEqual(at(x, y));
				expect(at(x + 8, y + 9)).toEqual(at(x + 7, y + 9));
				expect(at(x, y - 1)).toEqual(at(x, y));
				expect(at(x - 1, y - 1)).toEqual(at(x, y));
				expect(at(x + 8, y + 10)).toEqual(at(x + 7, y + 9));
			});
		}
		expect(atlas.frames['box/idle_e/00']).toMatchObject({
			anchor: { x: 3 / 8, y: 0.9 },
			trimmed: false,
			rotated: false,
			duration: 167,
		});
		expect(atlas.animations.attack_e).toEqual(names.slice(2));
		expect(atlas.animations.attack_w).toBeUndefined();
	});

	test('a missing map stops before writing', async () => {
		const bad = { ...file, normals: true };
		await expect(pack(bad, root, join(root, 'bad'))).rejects.toThrow('missing frame');
		expect(existsSync(join(root, 'bad', 'box.png'))).toBe(false);
	});

	test('splits into pages that each keep whole clips', () => {
		const { atlases } = layout(file, 30);
		expect(atlases.map((a) => Object.keys(a.frames).length)).toEqual([2, 3]);
		expect(atlases.map((a) => a.meta.image)).toEqual(['box.png', 'box-1.png']);
		expect(atlases.every((a) => a.meta.size.w <= 30 && a.meta.size.h <= 30)).toBe(true);
		expect(() => layout(file, 8)).toThrow('does not fit');
	});
});

describe('server file', () => {
	test('gives ticks at the server rate and boxes for both facings', () => {
		const server = combat(file, 60);
		expect(server.clips.attack_e).toMatchObject({
			length: 14,
			events: [{ tick: 5, name: 'hit' }],
			boxes: [{ kind: 'hit', from: 5, to: 7, x: 2, y: -8, w: 6, h: 4 }],
			flipped: [{ x: -8 }],
		});
		expect(server.clips.attack_w?.boxes[0]?.x).toBe(-8);
		expect(server.clips.attack_w?.flipped[0]?.x).toBe(2);
		expect(server.warnings).toEqual([]);
	});
	test('never loses a box shorter than a server tick', () => {
		const server = combat(file, 20);
		expect(server.clips.attack_e?.boxes[0]).toMatchObject({ from: 2, to: 3 });
		const slow = combat(file, 5);
		expect(slow.clips.attack_e?.boxes[0]).toMatchObject({ from: 1, to: 2 });
		expect(slow.warnings.join(' ')).toContain('shorter than a server tick');
		expect(() => combat(file, 0)).toThrow('tick rate');
	});
});

describe('Aseprite export', () => {
	const cel = (i: number, duration: number) => ({
		frame: { x: i * 8, y: 0, w: 8, h: 10 },
		rotated: false,
		spriteSourceSize: { x: 0, y: 0, w: 8, h: 10 },
		sourceSize: { w: 8, h: 10 },
		duration,
	});
	const exported = {
		frames: { 'a 0': cel(0, 83), 'a 1': cel(1, 33), 'a 2': cel(2, 117) },
		meta: { image: 'sheet.png', frameTags: [{ name: 'attack_e', from: 0, to: 2, direction: 'forward', repeat: '1' }] },
	};

	test('keeps pivot, events, boxes and mirrors, and takes times from the export', () => {
		const { file: next, warnings } = fromAseprite(exported, 'box', file);
		expect(next.pivot).toEqual(file.pivot);
		expect(next.clips.attack_w).toEqual({ mirrorOf: 'attack_e' });
		expect(next.clips.attack_e).toMatchObject({ ticks: [5, 2, 7], loop: false, events: [{ frame: 1, name: 'hit' }] });
		expect(warnings.join(' ')).toContain('idle_e');
	});

	test('pingpong plays there and back, and a pivot slice wins', () => {
		const data = {
			...exported,
			meta: {
				image: 'sheet.png',
				frameTags: [{ name: 'idle_e', from: 0, to: 2, direction: 'pingpong' }],
				slices: [{ name: 'pivot', keys: [{ frame: 0, bounds: { x: 2, y: 8, w: 2, h: 2 }, pivot: { x: 1, y: 1 } }] }],
			},
		};
		const { file: next, source } = fromAseprite(data, 'box');
		const clip = next.clips.idle_e;
		expect(clip && 'frames' in clip && clip.frames.map((f) => source.get(f))).toEqual([0, 1, 2, 1]);
		expect(next.pivot).toEqual({ x: 3, y: 9 });
	});

	test('cuts the sheet back into frames', async () => {
		const sheet = Buffer.alloc(24 * 10 * 4);
		for (let i = 0; i < 3; i++) {
			for (let row = 0; row < 10; row++) pixels(i).copy(sheet, (row * 24 + i * 8) * 4, row * 32, row * 32 + 32);
		}
		writeRgba(sheet, { width: 24, height: 10 }, join(root, 'ase', 'sheet.png'));
		await Bun.write(join(root, 'ase', 'export.json'), JSON.stringify(exported));
		const anim = join(root, 'ase', 'box.anim.json');
		const done = await importAseprite(join(root, 'ase', 'export.json'), anim, join(root, 'ase'));
		expect(done.frames).toBe(3);
		expect((await load(join(root, 'ase', 'box/attack_e/02.png'))).data).toEqual(pixels(2));
		expect((await readAnim(anim)).clips.attack_e).toBeDefined();
	});
});

test('the CLI refuses bad input with a message', async () => {
	await Bun.write(join(root, 'bad.anim.json'), JSON.stringify({ ...file, tickHz: 30 }));
	const run = Bun.spawnSync([
		'bun',
		join(import.meta.dir, '../../skills/game-sprites/scripts/pack.ts'),
		'atlas',
		join(root, 'bad.anim.json'),
		join(root, 'nowhere'),
	]);
	expect(run.exitCode).toBe(1);
	expect(run.stderr.toString()).toContain('tickHz');
});

describe('names from other people stay in their folder', () => {
	const cel = {
		frame: { x: 0, y: 0, w: 8, h: 10 },
		spriteSourceSize: { x: 0, y: 0, w: 8, h: 10 },
		sourceSize: { w: 8, h: 10 },
		duration: 100,
	};
	const exported = (tag: string, image = 'sheet.png') => ({
		frames: [{ filename: 'a', ...cel }],
		meta: { image, frameTags: [{ name: tag, from: 0, to: 0 }] },
	});
	const box = join(root, 'safe');
	writeRgba(pixels(1), { width: 8, height: 10 }, join(box, 'in', 'sheet.png'));
	writeRgba(pixels(2), { width: 8, height: 10 }, join(box, 'outside.png'));
	const run = async (data: object, name = 'box') => {
		await Bun.write(join(box, 'in', 'export.json'), JSON.stringify(data));
		return importAseprite(join(box, 'in', 'export.json'), join(box, 'work', `${name}.anim.json`), join(box, 'work'));
	};

	test('a tag or a file name that climbs is refused and writes nothing', async () => {
		await expect(run(exported('../../x'))).rejects.toThrow('not safe');
		expect(() => fromAseprite(exported('idle'), '..')).toThrow('not safe');
		expect(() => fromAseprite(exported('a/b'), 'box')).toThrow('not safe');
		expect(existsSync(join(box, 'work'))).toBe(false);
		expect(existsSync(join(box, 'x'))).toBe(false);
	});

	test('the sheet must be a bare file name next to the export', async () => {
		await expect(run(exported('idle', '../outside.png'))).rejects.toThrow('bare file name');
		await expect(run(exported('idle', join(box, 'outside.png')))).rejects.toThrow('bare file name');
		symlinkSync(join(box, 'outside.png'), join(box, 'in', 'link.png'));
		await expect(run(exported('idle', 'link.png'))).rejects.toThrow('refused');
	});

	test('a symlink on the way out is refused', async () => {
		mkdirSync(join(box, 'elsewhere'), { recursive: true });
		mkdirSync(join(box, 'work'), { recursive: true });
		symlinkSync(join(box, 'elsewhere'), join(box, 'work', 'box'));
		await expect(run(exported('idle'))).rejects.toThrow('refused');
		expect(readdirSync(join(box, 'elsewhere'))).toEqual([]);

		mkdirSync(join(box, 'atlas'));
		symlinkSync(join(box, 'elsewhere', 'new.png'), join(box, 'atlas', 'box.png'));
		await expect(pack(file, root, join(box, 'atlas'))).rejects.toThrow('refused');
		expect(readdirSync(join(box, 'elsewhere'))).toEqual([]);
		expect(() => inside(box, '../x')).toThrow('refused');
	});

	test('an unsafe frame name is refused on read', async () => {
		const bad = structuredClone(file);
		bad.clips.idle_e = { frames: ['../outside'], ticks: [1], loop: true };
		await Bun.write(join(box, 'bad.anim.json'), JSON.stringify(bad));
		await expect(readAnim(join(box, 'bad.anim.json'))).rejects.toThrow('not safe');
		await expect(loadFrame(bad, join(box, 'in'), '../outside')).rejects.toThrow('not safe');
		await expect(pack(bad, root, join(box, 'none'))).rejects.toThrow('not safe');
	});

	test.skipIf(!Bun.which('godot'))('the Godot importer refuses one too', async () => {
		const project = join(box, 'godot');
		await Bun.write(join(project, 'project.godot'), 'config_version=5\n');
		await Bun.write(
			join(project, 'import.gd'),
			Bun.file(join(import.meta.dir, '../../skills/game-sprites/boilerplate/godot_sprite_import.gd')),
		);
		await Bun.write(join(project, 'bad.anim.json'), JSON.stringify({ ...file, name: '../escaped' }));
		const godot = Bun.spawnSync(
			['godot', '--headless', '--path', project, '--script', 'res://import.gd', '--', 'res://bad.anim.json'],
			{ timeout: 8000 },
		);
		expect(godot.stderr.toString()).toContain("'../escaped' is not safe");
		expect(godot.exitCode).toBe(1);
		expect(existsSync(join(box, 'escaped.tscn'))).toBe(false);
	});
});
