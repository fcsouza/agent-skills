// PixiJS 8 player for an atlas written by pack.ts plus its anim.json: real frame
// durations, loops, mirroring around the pivot, events and server ages. Tested
// with PixiJS 8.24.0 in headless Chrome. No import of pixi.js: the few members
// used are declared below, so an AnimatedSprite fits.
//
//   const file: AnimFile = await (await fetch('hero.anim.json')).json();
//   const sheet = await Assets.load('hero.json');
//   const textures = sheetTextures(sheet);                    // one argument per page
//   const hero = new AnimatedSprite(clipFrames(file, textures, 'idle_e'));
//   hero.position.set(x, y);                                  // x, y is the foot
//   playClip(hero, file, textures, 'run_w', (name) => playSound(name));
//
// The atlas `anchor` is each texture's default anchor; playClip turns
// `updateAnchor` on so the sprite follows it. Mirroring is a negative scale.x,
// which turns around the anchor. For pixel art, load the atlas with
// `data: { scaleMode: 'nearest' }` or set TextureStyle.defaultOptions.scaleMode.

import { type AnimFile, type Clip, clipMs, frameAt, resolveClip, tickStarts } from './anim-types';

export interface PixiClipSprite {
	textures: unknown;
	loop: boolean;
	updateAnchor: boolean;
	scale: { x: number; y: number };
	onFrameChange?: ((frame: number) => void) | null;
	play(): void;
	gotoAndStop(frame: number): void;
}

/** Every frame texture by name, over all pages. */
export function sheetTextures<T>(...sheets: { textures: Record<string, T> }[]): Record<string, T> {
	return Object.assign({}, ...sheets.map((sheet) => sheet.textures));
}

/** The `{ texture, time }` list AnimatedSprite takes, time in milliseconds. */
export function clipFrames<T>(file: AnimFile, textures: Record<string, T>, name: string): { texture: T; time: number }[] {
	const { clip } = resolveClip(file, name);
	const ms = clipMs(clip, file.tickHz);
	return clip.frames.map((frame, i) => {
		const texture = textures[frame];
		if (!texture) throw new Error(`${file.name}: frame '${frame}' is not in the sheet`);
		return { texture, time: ms[i] as number };
	});
}

/** Events of every frame after `from` up to and including `to`, so a long tick loses none. */
function eventsAfter(clip: Clip, from: number, to: number): string[] {
	const names: string[] = [];
	const count = clip.frames.length;
	let index = from;
	while (index !== to) {
		index = (index + 1) % count;
		for (const event of clip.events ?? []) if (event.frame === index) names.push(event.name);
	}
	return names;
}

/** Play a clip by its name, mirrored clips included. `onEvent` is for sound and effects only. */
export function playClip<T>(
	sprite: PixiClipSprite,
	file: AnimFile,
	textures: Record<string, T>,
	name: string,
	onEvent?: (event: string, clip: string) => void,
): void {
	const { clip, flip } = resolveClip(file, name);
	let previous = -1;
	sprite.updateAnchor = true;
	sprite.scale.x = Math.abs(sprite.scale.x) * (flip ? -1 : 1);
	sprite.loop = clip.loop;
	// Set before `textures`, which already reports frame 0.
	sprite.onFrameChange = (frame) => {
		const from = previous < 0 ? (frame + clip.frames.length - 1) % clip.frames.length : previous;
		previous = frame;
		for (const event of eventsAfter(clip, from, frame)) onEvent?.(event, name);
	};
	shown.delete(sprite);
	sprite.textures = clipFrames(file, textures, name);
	sprite.play();
}

export type Sample = { frame: string; index: number; flip: boolean; done: boolean };

/** The frame shown `ageTicks` (60 Hz) after a clip started. */
export function sampleAt(file: AnimFile, name: string, ageTicks: number): Sample {
	const { clip, flip } = resolveClip(file, name);
	const index = frameAt(clip, ageTicks);
	const done = !clip.loop && ageTicks >= (tickStarts(clip).at(-1) as number);
	return { frame: clip.frames[index] as string, index, flip, done };
}

const shown = new WeakMap<PixiClipSprite, string>();

/**
 * Show the state of a given age without playing, for server-driven and
 * predicted characters. It fires no events: drive sound from the server's.
 */
export function showAt<T>(
	sprite: PixiClipSprite,
	file: AnimFile,
	textures: Record<string, T>,
	name: string,
	ageTicks: number,
): Sample {
	const sample = sampleAt(file, name, ageTicks);
	const source = resolveClip(file, name).clip.frames.join();
	sprite.onFrameChange = null;
	sprite.updateAnchor = true;
	sprite.scale.x = Math.abs(sprite.scale.x) * (sample.flip ? -1 : 1);
	if (shown.get(sprite) !== source) {
		sprite.textures = clipFrames(file, textures, name);
		shown.set(sprite, source);
	}
	sprite.gotoAndStop(sample.index);
	return sample;
}
