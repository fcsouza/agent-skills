// Phaser 4 player for an atlas written by pack.ts plus its anim.json: real frame
// durations, loops that loop, mirroring around the pivot, events and server ages.
// Tested with Phaser 4.3.0 in headless Chrome. No import of phaser: the few
// members used are declared below, so any Scene and Sprite fit.
//
//   preload: this.load.atlas('hero', 'hero.png', 'hero.json'); this.load.json('hero-anim', 'hero.anim.json');
//   create:  const file = this.cache.json.get('hero-anim') as AnimFile;
//            registerClips(this, file, 'hero');
//            const hero = this.add.sprite(x, y, 'hero', firstFrame(file, 'idle_e'));  // x, y is the foot
//            bindEvents(hero, file, (name) => playSound(name));
//            playClip(hero, file, 'run_w');
//
// The atlas `anchor` becomes the sprite's origin by itself; do not call
// setOrigin. For a frame with an anchor, `flipX` turns around that origin, so the
// foot stays put (checked in 4.3.0, WebGL and Canvas; frames with no anchor turn
// around their middle). flipX does not move a physics body's offset: keep the
// body centred on the foot. For pixel art set `pixelArt: true` in the game config.

import { type AnimFile, clipMs, frameAt, isMirror, resolveClip, tickStarts } from './anim-types';

export interface PhaserScene {
	anims: { exists(key: string): boolean; create(config: object): unknown };
	textures: { get(key: string): { has(frame: string): boolean } };
}
export interface PhaserSprite {
	setFlipX(flip: boolean): unknown;
	setFrame(frame: string): unknown;
	anims: { stop(): unknown };
	play(key: string, ignoreIfPlaying?: boolean): unknown;
	on(event: string, handler: (...args: never[]) => void): unknown;
}

export const animKey = (file: AnimFile, clip: string) => `${file.name}/${clip}`;

/** One animation per drawn clip. `textures` are the atlas keys, one per page. */
export function registerClips(scene: PhaserScene, file: AnimFile, textures: string | string[]): void {
	const keys = [textures].flat();
	for (const [name, clip] of Object.entries(file.clips)) {
		if (isMirror(clip) || scene.anims.exists(animKey(file, name))) continue;
		const ms = clipMs(clip, file.tickHz);
		scene.anims.create({
			key: animKey(file, name),
			frames: clip.frames.map((frame, i) => {
				const key = keys.find((k) => scene.textures.get(k).has(frame));
				if (!key) throw new Error(`${file.name}: frame '${frame}' is in none of ${keys.join(', ')}`);
				return { key, frame, duration: ms[i] };
			}),
			repeat: clip.loop ? -1 : 0,
		});
	}
}

export function firstFrame(file: AnimFile, clip: string): string {
	return resolveClip(file, clip).clip.frames[0] as string;
}

/** Play a clip by its name, mirrored clips included. */
export function playClip(sprite: PhaserSprite, file: AnimFile, name: string): void {
	const { flip } = resolveClip(file, name);
	const found = file.clips[name];
	sprite.setFlipX(flip);
	sprite.play(animKey(file, found && isMirror(found) ? found.mirrorOf : name), true);
}

/** Call `handler` when a frame with events starts. For sound and effects only. */
export function bindEvents(sprite: PhaserSprite, file: AnimFile, handler: (name: string, clip: string) => void): void {
	const fire = (anim: { key: string; frames: unknown[] }, frame: unknown) => {
		const name = anim.key.slice(file.name.length + 1);
		const clip = file.clips[name];
		if (!anim.key.startsWith(`${file.name}/`) || !clip || isMirror(clip)) return;
		const index = anim.frames.indexOf(frame);
		for (const event of clip.events ?? []) if (event.frame === index) handler(event.name, name);
	};
	// Phaser sends `animationstart` for the first frame and `animationupdate` for the rest.
	sprite.on('animationstart', fire);
	sprite.on('animationupdate', fire);
}

export type Sample = { frame: string; index: number; flip: boolean; done: boolean };

/** The frame shown `ageTicks` (60 Hz) after a clip started. */
export function sampleAt(file: AnimFile, name: string, ageTicks: number): Sample {
	const { clip, flip } = resolveClip(file, name);
	const index = frameAt(clip, ageTicks);
	const done = !clip.loop && ageTicks >= (tickStarts(clip).at(-1) as number);
	return { frame: clip.frames[index] as string, index, flip, done };
}

/**
 * Draw the state of a given age with no playing animation, for server-driven
 * and predicted characters. The atlas must be the sprite's texture.
 */
export function showAt(sprite: PhaserSprite, file: AnimFile, name: string, ageTicks: number): Sample {
	const sample = sampleAt(file, name, ageTicks);
	sprite.anims.stop();
	sprite.setFlipX(sample.flip);
	sprite.setFrame(sample.frame);
	return sample;
}
