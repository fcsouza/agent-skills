// Verified against: pixi.js 8.24.0 (2026-12-28)
/**
 * Seeded, seekable effects for PixiJS 8 (checked on 8.24.0): a pooled particle
 * burst on `ParticleContainer` and a baked sheet player with a glow layer.
 *
 * PixiJS 8 ships no emitter, and `@pixi/particle-emitter` declares peers below
 * 8, so this is the small one. Nothing runs by itself: call `seek()` from your
 * ticker with the age from `EffectTimeline`. Import nothing: pass the module.
 *
 * Units: seconds and pixels.
 */

import { type BurstSpec, burstAt, burstSeconds, type SheetClip, sheetFrame, sheetSeconds } from './effect-math';

export interface PixiParticleLike {
	x: number;
	y: number;
	rotation: number;
	scaleX: number;
	scaleY: number;
	alpha: number;
	tint: unknown;
}

export interface PixiNodeLike {
	x: number;
	y: number;
	alpha: number;
	visible: boolean;
	blendMode: string;
	destroy(): void;
}

export interface PixiLike<C extends PixiNodeLike, S extends PixiNodeLike> {
	ParticleContainer: new (options: never) => C & { addParticle(...particles: never[]): unknown };
	Particle: new (options: never) => PixiParticleLike;
	Sprite: new (
		texture: never,
	) => S & {
		texture: unknown;
		anchor: { set(x: number, y: number): unknown };
		scale: { x: number };
	};
}

export interface PixiEffect<N> {
	/** Add these to your scene graph, in this order. */
	nodes: N[];
	duration: number;
	seek(ageSeconds: number, x: number, y: number, opacity?: number): void;
	/** Hides a burst and returns it to the pool; destroys a sheet. */
	release(): void;
}

export interface BurstPoolOptions {
	/** A white shape on transparent, for example a soft dot. */
	texture: { width: number };
	spec: BurstSpec;
	/** `add` for light, `normal` for anything that must show on white. */
	blend?: 'add' | 'normal';
}

/**
 * `play(seed)` per effect. Add `nodes[0]` once when it is new and keep it: a
 * released container comes back from the next `play`.
 */
export function createBurstPool<C extends PixiNodeLike, S extends PixiNodeLike>(
	PIXI: PixiLike<C, S>,
	options: BurstPoolOptions,
): { play(seed: number): PixiEffect<C>; destroy(): void } {
	const { texture, spec } = options;
	type Slot = { container: C; particles: PixiParticleLike[] };
	const free: Slot[] = [];
	let destroyed = false;
	const all: Slot[] = [];
	const make = (): Slot => {
		const container = new PIXI.ParticleContainer({
			dynamicProperties: { position: true, vertex: true, rotation: true, color: true },
		} as never);
		container.blendMode = options.blend ?? 'add';
		const particles = Array.from({ length: spec.count }, () => {
			const particle = new PIXI.Particle({ texture, anchorX: 0.5, anchorY: 0.5, alpha: 0 } as never);
			container.addParticle(particle as never);
			return particle;
		});
		const slot = { container, particles };
		all.push(slot);
		return slot;
	};
	return {
		play(seed) {
			if (destroyed) return { nodes: [], duration: 0, seek() {}, release() {} };
			const slot = free.pop() ?? make();
			const { container, particles } = slot;
			container.visible = true;
			let released = false;
			return {
				nodes: [container],
				duration: burstSeconds(spec),
				seek(age, x, y, opacity = 1) {
					if (released || destroyed) return;
					container.x = x;
					container.y = y;
					for (const [i, p] of burstAt(spec, seed, age).entries()) {
						const particle = particles[i];
						if (!particle) continue;
						particle.alpha = p.alpha * opacity;
						if (!p.alive) continue;
						particle.x = p.x;
						particle.y = p.y;
						particle.rotation = p.rotation;
						particle.scaleX = p.length / texture.width;
						particle.scaleY = p.width / texture.width;
						particle.tint = p.color;
					}
				},
				release() {
					if (released) return;
					released = true;
					if (destroyed) return;
					container.visible = false;
					free.push(slot);
				},
			};
		},
		destroy() {
			destroyed = true;
			for (const { container } of all) container.destroy();
			all.length = 0;
			free.length = 0;
		},
	};
}

export interface SheetOptions<T> {
	clip: SheetClip;
	/** `frame` and `pivot` from `<name>.anim.json`. */
	frame: { w: number; h: number };
	pivot: { x: number; y: number };
	texture: (frameName: string) => T;
	/** The `.emission` images, drawn on top and added. */
	emission?: (frameName: string) => T;
	flip?: boolean;
}

/** A baked flipbook. The colour sheet covers, the emission sheet only adds. */
export function createSheet<C extends PixiNodeLike, S extends PixiNodeLike, T>(
	PIXI: PixiLike<C, S>,
	options: SheetOptions<T>,
): PixiEffect<S> {
	const { clip, frame, pivot, flip = false } = options;
	const first = clip.frames[0] ?? '';
	const layer = (source: (name: string) => T, blend: string) => {
		const sprite = new PIXI.Sprite(source(first) as never);
		sprite.anchor.set(pivot.x / frame.w, pivot.y / frame.h);
		// A negative scale mirrors around the anchor, which is the pivot.
		if (flip) sprite.scale.x = -1;
		sprite.blendMode = blend;
		sprite.visible = false;
		return { sprite, source };
	};
	const layers = [layer(options.texture, 'normal')];
	if (options.emission) layers.push(layer(options.emission, 'add'));
	return {
		nodes: layers.map((l) => l.sprite),
		duration: clip.loop ? Number.POSITIVE_INFINITY : sheetSeconds(clip),
		seek(age, x, y, opacity = 1) {
			const name = clip.frames[sheetFrame(clip, age)];
			for (const { sprite, source } of layers) {
				sprite.visible = name !== undefined;
				if (name === undefined) continue;
				sprite.texture = source(name);
				sprite.x = x;
				sprite.y = y;
				sprite.alpha = opacity;
			}
		},
		release() {
			for (const { sprite } of layers) sprite.destroy();
			layers.length = 0;
		},
	};
}
