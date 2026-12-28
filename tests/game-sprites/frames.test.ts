import { afterAll, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Clip, validateAnim } from '../../skills/game-sprites/boilerplate/anim-types';
import { buildFrames, hygiene, measure, place, sliceSheet, writeFrames } from '../../skills/game-sprites/scripts/frames';
import { load, type Raster } from '../../skills/game-sprites/scripts/image';
import { blank, coin, hero, paste } from './make-sprites';

const dir = mkdtempSync(join(tmpdir(), 'frames-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const solid = (r: Raster) => r.data.filter((_, i) => i % 4 === 3 && r.data[i]! > 0).length;
const loose = (sprite: Raster, x: number, y: number) => paste(blank(64, 64), sprite, x, y);

describe('hygiene', () => {
	test('clears faint alpha and lone specks, keeps the figure', () => {
		const image = loose(hero(), 10, 10);
		image.data.set([255, 0, 0, 10], 0);
		image.data.set([255, 0, 0, 255], (5 * 64 + 60) * 4);
		const out = hygiene(image);
		expect(out.dropped).toBe(1);
		expect(solid(out)).toBe(solid(hero()));
	});
});

describe('sliceSheet', () => {
	test('a sword that crosses the cell line stays with its owner', () => {
		const sheet = blank(64, 40);
		// The swing reaches x 41, nine pixels into the second cell.
		paste(sheet, hero({ swing: 1 }), 10, 0);
		paste(sheet, coin(), 46, 2);
		const [first, second] = sliceSheet(sheet, 2, 1);
		expect(solid(first!)).toBe(solid(hero({ swing: 1 })));
		expect(solid(second!)).toBe(solid(coin()));
		expect(first!.width).toBe(second!.width);
	});
});

describe('buildFrames', () => {
	const run = () => [loose(hero(), 5, 3), loose(hero({ stride: 3 }), 20, 12), loose(hero({ stride: 1 }), 11, 20)];

	test('every frame stands on the pivot, at one canvas size', () => {
		const { file, images } = buildFrames({
			name: 'hero',
			style: 'pixel',
			clips: [{ name: 'run', anchor: 'hip', pictures: run() }],
		});
		expect(validateAnim(file)).toEqual([]);
		const clip = file.clips.run as Clip;
		expect(clip.ticks).toEqual([5, 5, 5]);
		expect(clip.loop).toBeTrue();
		const hips = clip.frames.map((id) => {
			const image = images.get(id)!;
			expect([image.width, image.height]).toEqual([file.frame.w, file.frame.h]);
			const m = measure(image)!;
			expect(m.ground).toBe(file.pivot.y);
			return m.hip;
		});
		for (const hip of hips) expect(Math.abs(hip - file.pivot.x)).toBeLessThanOrEqual(1);
		// Whole-pixel shifts: nothing was resampled.
		expect(solid(images.get(clip.frames[0]!)!)).toBe(solid(hero()));
	});

	test('an air clip keeps the height off the ground', () => {
		const pictures = [loose(hero(), 8, 10), loose(hero({ lift: 4 }), 8, 10)];
		const { file, images } = buildFrames({ name: 'hero', style: 'pixel', clips: [{ name: 'jump', air: true, pictures }] });
		const [a, b] = (file.clips.jump as Clip).frames.map((id) => measure(images.get(id)!)!.ground);
		expect([a, b]).toEqual([file.pivot.y, file.pivot.y - 4]);
	});

	test('one scale for every clip, from the first frame', () => {
		const clips = [
			{ name: 'idle', pictures: [loose(hero(), 8, 10)] },
			{ name: 'attack', pictures: [loose(hero({ swing: 1 }), 8, 10)] },
		];
		const height = measure(loose(hero(), 0, 0))!.height;
		for (const style of ['pixel', 'hd'] as const) {
			const built = buildFrames({ name: 'hero', style, height: height * 2, clips });
			expect(built.scale).toBe(2);
			const attack = measure(built.images.get('hero/attack/00')!)!;
			expect(attack.ground).toBe(built.file.pivot.y);
		}
	});

	test('writes the PNGs, mirrors, and keeps hand-added events on a rebuild', async () => {
		const clips = [{ name: 'attack', ticks: [6, 3, 10], pictures: run() }];
		const first = buildFrames({ name: 'hero', style: 'pixel', clips, mirrors: { attack_w: 'attack' } });
		const json = writeFrames(first, dir);
		expect(existsSync(join(dir, 'hero/attack/02.png'))).toBeTrue();
		expect((await load(join(dir, 'hero/attack/00.png'))).width).toBe(first.file.frame.w);
		const edited = await Bun.file(json).json();
		edited.clips.attack.events = [{ frame: 1, name: 'hit' }];
		const again = buildFrames({ name: 'hero', style: 'pixel', clips: [{ name: 'attack', pictures: run() }], previous: edited });
		expect((again.file.clips.attack as Clip).events).toEqual([{ frame: 1, name: 'hit' }]);
		expect((again.file.clips.attack as Clip).ticks).toEqual([6, 3, 10]);
	});

	test('refuses opaque pictures and names that leave the folder', () => {
		const opaque = blank(8, 8);
		opaque.data.fill(255);
		const build = (name: string, clip: string, pictures: Raster[]) =>
			buildFrames({ name, style: 'pixel', clips: [{ name: clip, pictures }] });
		expect(() => build('hero', 'idle', [opaque])).toThrow('no transparency');
		for (const bad of ['../x', 'a/b', '.hidden']) {
			expect(() => build(bad, 'idle', run())).toThrow('safe name');
			expect(() => build('hero', bad, run())).toThrow('safe name');
		}
		const built = build('hero', 'idle', run());
		built.images.set('../escape', coin());
		expect(() => writeFrames(built, dir)).toThrow('safe frame name');
	});

	test('a symlink on the way out is refused before anything is written', () => {
		const box = mkdtempSync(join(tmpdir(), 'frames-link-'));
		const elsewhere = join(box, 'elsewhere');
		const out = join(box, 'out');
		for (const d of [elsewhere, out]) mkdirSync(d);
		const built = buildFrames({ name: 'hero', style: 'pixel', clips: [{ name: 'idle', pictures: run() }] });
		symlinkSync(join(elsewhere, 'new.json'), join(out, 'hero.anim.json'));
		expect(() => writeFrames(built, out)).toThrow('refused');
		expect(readdirSync(out)).toEqual(['hero.anim.json']);
		expect(readdirSync(elsewhere)).toEqual([]);
		rmSync(box, { recursive: true, force: true });
	});
});

describe('place', () => {
	test('shrinking pixel art keeps only its own colours', () => {
		const sprite = hero();
		const colours = (r: Raster) => new Set(Array.from({ length: r.width * r.height }, (_, p) => r.data.readUInt32BE(p * 4)));
		const small = place(sprite, 0.5, 0, 0, 16, 20, 'pixel');
		expect([...colours(small)].every((c) => colours(sprite).has(c))).toBeTrue();
	});

	test('shrinking HD art does not darken edges with the colour of clear pixels', () => {
		const image = blank(4, 2);
		image.data.set([200, 100, 50, 255], 0);
		image.data.set([0, 0, 0, 0], 4);
		const out = place(image, 0.5, 0, 0, 2, 1, 'hd');
		expect([...out.data.subarray(0, 3)]).toEqual([200, 100, 50]);
	});
});
