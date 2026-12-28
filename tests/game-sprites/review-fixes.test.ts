/** Regressions found in review: hand work kept, hits the server can reach, bad files refused, adapters. */

import { describe, expect, test } from 'bun:test';
import { type AnimFile, type Clip, validateAnim } from '../../skills/game-sprites/boilerplate/anim-types';
import { type PhaserSprite, showAt } from '../../skills/game-sprites/boilerplate/phaser-anims';
import { type PixiClipSprite, playClip } from '../../skills/game-sprites/boilerplate/pixi-anims';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildFrames } from '../../skills/game-sprites/scripts/frames';
import { readLog, updateLog } from '../../skills/game-sprites/scripts/gemini';
import { lint } from '../../skills/game-sprites/scripts/paint';
import { combat, fromAseprite } from '../../skills/game-sprites/scripts/pack';
import { snapPicture } from '../../skills/game-sprites/scripts/pixelgrid';
import { hero, onKey, upscale } from './make-sprites';

const clip = (extra: Partial<Clip> = {}): Clip => ({ frames: ['a/0', 'a/1'], ticks: [13, 1], loop: false, ...extra });
const file = (hit: Clip): AnimFile => ({
	version: 1, name: 'a', style: 'pixel', tickHz: 60, frame: { w: 8, h: 8 }, pivot: { x: 4, y: 8 }, clips: { hit, hit_w: { mirrorOf: 'hit' } },
});

test('a rebuild keeps flags, loop and mirrors, and stops before it drops hand work', () => {
	const build = (name: string, count: number, previous?: AnimFile, discard = false) =>
		buildFrames({ name: 'hero', style: 'pixel', clips: [{ name, pictures: Array.from({ length: count }, () => hero()) }], previous, discard });
	const previous = build('idle', 2).file;
	Object.assign(previous, { normals: true, emission: true });
	Object.assign(previous.clips.idle!, { loop: false, events: [{ frame: 1, name: 'blink' }] });
	previous.clips.idle_w = { mirrorOf: 'idle' };
	expect(build('idle', 2, previous).file).toMatchObject({ normals: true, emission: true, clips: { idle: { loop: false }, idle_w: { mirrorOf: 'idle' } } });
	expect(() => build('idle', 3, previous)).toThrow('--discard');
	expect(() => build('run', 2, previous)).toThrow("the clip 'idle'");
	expect(build('run', 2, previous, true).warnings.join()).toContain('dropped');
	const drawn = structuredClone(previous);
	drawn.clips.idle_w = structuredClone(previous.clips.idle!);
	expect(() => buildFrames({ name: 'hero', style: 'pixel', clips: [{ name: 'idle', pictures: [hero(), hero()] }], mirrors: { idle_w: 'idle' }, previous: drawn })).toThrow('now a mirror');
});

test('a hit on a short last frame lands on a tick the server reaches', () => {
	const box = { frame: 1, kind: 'hit' as const, x: 2, y: -4, w: 3, h: 2 };
	const { hit } = combat(file(clip({ boxes: [box], events: [{ frame: 1, name: 'hit' }] })), 20).clips;
	expect(hit).toMatchObject({ length: 5, boxes: [{ from: 4, to: 5 }], events: [{ tick: 4 }] });
});

test('hand-edited boxes with wrong types, and empty clips, are named', () => {
	const box = (change: object) => validateAnim(file(clip({ boxes: [{ frame: 1, kind: 'hit', x: 2, y: 0, w: 3, h: 2, ...change } as never] })));
	expect(box({})).toEqual([]);
	expect(box({ x: '2' }).join()).toContain('needs numbers');
	expect(box({ x: undefined }).join()).toContain('needs numbers');
	expect(box({ kind: 'hti' }).join()).toContain('not a box kind');
	expect(validateAnim({ ...file(clip()), clips: { a: {} as Clip } }).join()).toContain('must be lists');
	expect(validateAnim({ ...file(clip()), clips: {} }).join()).toContain('no drawn clip');
});

test('two Aseprite tags that share a folder are refused', () => {
	const cel = { frame: { x: 0, y: 0, w: 8, h: 8 }, rotated: false, spriteSourceSize: { x: 0, y: 0, w: 8, h: 8 }, sourceSize: { w: 8, h: 8 }, duration: 100 };
	const tag = (name: string) => ({ name, from: 0, to: 0, direction: 'forward' });
	expect(() => fromAseprite({ frames: [cel], meta: { image: 's.png', frameTags: [tag('run'), tag('Run')] } } as never, 'a')).toThrow('two tags');
});

test('gap 0 keeps shades that the merge would join', () => {
	const sprite = hero();
	for (let p = 0; p < sprite.width * sprite.height; p++) if (sprite.data[p * 4 + 3]) sprite.data.set(p % 2 ? [120, 60, 40] : [126, 64, 43], p * 4);
	const colours = (gap?: number) => snapPicture(upscale(onKey(sprite), { scale: 8 }), { gate: false, ...(gap === undefined ? {} : { gap, colors: Number.POSITIVE_INFINITY }) }).colors;
	expect(colours()).toBe(1);
	expect(colours(0)).toBeGreaterThan(1);
});

test('colour caps and hyphenated angles are refused', () => {
	for (const text of ['at most 16 colours', 'a 16-colour palette', 'a 45-degree angle']) expect(() => lint(text, 'x')).toThrow();
	expect(lint('a red scarf', 'x')).toBe('a red scarf');
});

describe('adapters', () => {
	test('Phaser showAt changes to the page that holds the frame', () => {
		const calls: unknown[] = [];
		const frames = [{ textureKey: 'p0', textureFrame: 'a/0' }, { textureKey: 'p1', textureFrame: 'a/1' }];
		const sprite = { setFlipX() {}, setTexture: (...a: unknown[]) => calls.push(a), anims: { stop() {} }, scene: { anims: { get: () => ({ frames }) } } } as unknown as PhaserSprite;
		showAt(sprite, file(clip()), 'hit_w', 13);
		expect(calls).toEqual([['p1', 'a/1']]);
	});

	test('Pixi fires the event of a one-frame clip, and a repeated call does not restart', () => {
		const sprite = { scale: { x: 1, y: 1 }, playing: false, loop: false, updateAnchor: false, textures: null, gotoAndStop() {}, play(this: { playing: boolean; onFrameChange?: (frame: number) => void }) { this.playing = true; this.onFrameChange?.(0); } } as unknown as PixiClipSprite;
		const heard: string[] = [];
		const one = file({ frames: ['a/0'], ticks: [4], loop: true, events: [{ frame: 0, name: 'boom' }] });
		for (let i = 0; i < 3; i++) playClip(sprite, one, { 'a/0': {} }, 'hit', (name) => heard.push(name));
		expect(heard).toEqual(['boom']);
	});
});

describe('the log', () => {
	const inFolder = (run: (dir: string) => void) => {
		const dir = mkdtempSync(join(tmpdir(), 'log-'));
		try {
			run(dir);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	};
	const entry = { key: 'k', id: 'a', files: [], costUsd: 1 } as never;

	test('a lock left behind, or a planted one, stops the run and stays', () =>
		inFolder((dir) => {
			const lock = join(dir, 'paint-log.json.lock');
			writeFileSync(lock, '');
			expect(() => updateLog(dir, () => 0, 50)).toThrow(`delete ${lock}`);
			expect(existsSync(lock)).toBeTrue();
			rmSync(lock);
			symlinkSync(join(dir, 'nowhere'), lock);
			expect(() => updateLog(dir, () => 0, 50)).toThrow('locked');
		}));

	test('a planted link in place of the temporary file is not written through', () =>
		inFolder((dir) => {
			const outside = join(dir, 'outside.txt');
			writeFileSync(outside, 'keep');
			const out = join(dir, 'out');
			updateLog(out, () => 0);
			symlinkSync(outside, join(out, 'paint-log.json.tmp'));
			updateLog(out, (log) => log.pictures.push(entry));
			expect(readFileSync(outside, 'utf8')).toBe('keep');
			expect(readLog(out).pictures).toHaveLength(1);
		}));

	test('a change that throws releases the lock and leaves the log', () =>
		inFolder((dir) => {
			updateLog(dir, (log) => log.pictures.push(entry));
			expect(() => updateLog(dir, () => { throw new Error('no'); })).toThrow('no');
			expect(updateLog(dir, (log) => log.pictures.length, 50)).toBe(1);
		}));
});
