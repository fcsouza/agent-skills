// Verified against: phaser 4.3.0 (2026-12-28)
/**
 * Seeded, seekable effects for Phaser 4 (checked on 4.3.0): a pooled particle
 * burst and a baked sheet player with a glow layer.
 *
 * Why not `add.particles()`: its random ranges call `Math.random()`, so a server
 * seed cannot repeat them. Keep Phaser's emitter for decoration nobody compares.
 *
 * Nothing runs by itself: call `seek(ageSeconds, ...)` from your update with
 * the age from `EffectTimeline`. Import nothing: pass the scene.
 *
 * Units: seconds and pixels.
 */

import { type BurstSpec, burstAt, burstSeconds, type SheetClip, sheetFrame, sheetSeconds } from './effect-math';

export interface PhaserImageLike {
	setPosition(x: number, y: number): unknown;
	setRotation(radians: number): unknown;
	setScale(x: number, y: number): unknown;
	setAlpha(alpha: number): unknown;
	setTint(color: number): unknown;
	setVisible(visible: boolean): unknown;
	setBlendMode(mode: string): unknown;
	setDepth(depth: number): unknown;
	setOrigin(x: number, y: number): unknown;
	setFlipX(flip: boolean): unknown;
	setTexture(key: string, frame?: string): unknown;
	destroy(): void;
}

export interface PhaserSceneLike<I extends PhaserImageLike> {
	add: { image(x: number, y: number, texture: string): I };
}

export interface PhaserEffect {
	duration: number;
	seek(ageSeconds: number, x: number, y: number, opacity?: number): void;
	/** A burst goes back to its pool; a sheet is destroyed. */
	release(): void;
}

export interface BurstPoolOptions {
	/** A white shape on transparent, for example a soft dot. */
	texture: string;
	/** Width of that texture in pixels. */
	textureSize: number;
	spec: BurstSpec;
	/** `ADD` for light, `NORMAL` for anything that must show on white. */
	blend?: 'ADD' | 'NORMAL';
	depth?: number;
}

/** `play(seed)` per effect; images are reused, never destroyed mid-fight. */
export function createBurstPool<I extends PhaserImageLike>(
	scene: PhaserSceneLike<I>,
	options: BurstPoolOptions,
): { play(seed: number): PhaserEffect; destroy(): void } {
	const { texture, textureSize, spec } = options;
	const free: I[][] = [];
	let destroyed = false;
	const all: I[] = [];
	const make = (): I[] =>
		Array.from({ length: spec.count }, () => {
			const image = scene.add.image(0, 0, texture);
			image.setBlendMode(options.blend ?? 'ADD');
			image.setDepth(options.depth ?? 0);
			image.setVisible(false);
			all.push(image);
			return image;
		});
	return {
		play(seed) {
			if (destroyed) return { duration: 0, seek() {}, release() {} };
			const images = free.pop() ?? make();
			let released = false;
			return {
				duration: burstSeconds(spec),
				seek(age, x, y, opacity = 1) {
					if (released || destroyed) return;
					for (const [i, p] of burstAt(spec, seed, age).entries()) {
						const image = images[i];
						if (!image) continue;
						image.setVisible(p.alive);
						if (!p.alive) continue;
						image.setPosition(x + p.x, y + p.y);
						image.setRotation(p.rotation);
						image.setScale(p.length / textureSize, p.width / textureSize);
						image.setTint(p.color);
						image.setAlpha(p.alpha * opacity);
					}
				},
				release() {
					if (released) return;
					released = true;
					if (destroyed) return;
					for (const image of images) image.setVisible(false);
					free.push(images);
				},
			};
		},
		destroy() {
			destroyed = true;
			for (const image of all) image.destroy();
			all.length = 0;
			free.length = 0;
		},
	};
}

export interface SheetOptions {
	clip: SheetClip;
	/** `frame` and `pivot` from `<name>.anim.json`. */
	frame: { w: number; h: number };
	pivot: { x: number; y: number };
	/** Texture key and atlas frame of a frame name. */
	texture: (frameName: string) => [key: string, frame?: string];
	/** The `.emission` images, drawn on top and added. */
	emission?: (frameName: string) => [key: string, frame?: string];
	flip?: boolean;
	depth?: number;
}

/** A baked flipbook. The colour sheet covers, the emission sheet only adds. */
export function createSheet<I extends PhaserImageLike>(
	scene: PhaserSceneLike<I>,
	options: SheetOptions,
): PhaserEffect {
	const { clip, frame, pivot, flip = false } = options;
	const first = clip.frames[0] ?? '';
	const layer = (source: SheetOptions['texture'], blend: string) => {
		const image = scene.add.image(0, 0, source(first)[0]);
		image.setFlipX(flip);
		image.setBlendMode(blend);
		image.setDepth(options.depth ?? 0);
		image.setVisible(false);
		return { image, source };
	};
	const layers = [layer(options.texture, 'NORMAL')];
	if (options.emission) layers.push(layer(options.emission, 'ADD'));
	return {
		duration: clip.loop ? Number.POSITIVE_INFINITY : sheetSeconds(clip),
		seek(age, x, y, opacity = 1) {
			const name = clip.frames[sheetFrame(clip, age)];
			for (const { image, source } of layers) {
				image.setVisible(name !== undefined);
				if (name === undefined) continue;
				image.setTexture(...source(name));
				// After the texture: an atlas frame with an `anchor` sets its own, unmirrored origin.
				image.setOrigin(flip ? 1 - pivot.x / frame.w : pivot.x / frame.w, pivot.y / frame.h);
				image.setPosition(x, y);
				image.setAlpha(opacity);
			}
		},
		release() {
			for (const { image } of layers) image.destroy();
			layers.length = 0;
		},
	};
}
