/**
 * The shared maths of the 2D effects: where each particle of a burst is at a
 * given age, and which frame a baked sheet shows. Pure, no engine import.
 *
 * Nothing is simulated or stored, so any age can be drawn directly: a late join,
 * a replay and a frame at 144 Hz all give the same picture for the same seed.
 *
 * Units: seconds, pixels, radians clockwise on screen with 0 pointing east,
 * y down.
 *
 * The drag formula is ported from pixelfx src/core/particles.js (MIT,
 * Copyright (c) 2026 Patch, Hugo Duprez), see NOTICE.md.
 */

import { rngStream } from './seeded-rng';

export interface BurstSpec {
	count: number;
	/** Shortest and longest particle life. */
	life: [number, number];
	/** Slowest and fastest start speed. */
	speed: [number, number];
	/** Middle direction. Default 0. */
	angle?: number;
	/** Width of the cone around `angle`. Default: all around. */
	spread?: number;
	/** Pixels per second squared, positive is down. */
	gravity?: number;
	/** Per second; higher stops sooner. */
	drag?: number;
	/** Diameter at birth and at death. */
	size: [number, number];
	/** Length over width, along the motion. Default 1 (round). */
	stretch?: number;
	/** Colour ramp over life, 0xRRGGBB, youngest first. Picked, not blended. */
	colors: number[];
	/** Births spread over this long. Default 0. */
	delay?: number;
}

export interface ParticleState {
	alive: boolean;
	x: number;
	y: number;
	/** Along the motion. */
	rotation: number;
	/** Diameters along and across the motion. */
	length: number;
	width: number;
	alpha: number;
	color: number;
}

export const burstSeconds = (spec: BurstSpec): number => (spec.delay ?? 0) + spec.life[1];

const hidden = (): ParticleState => ({
	alive: false,
	x: 0,
	y: 0,
	rotation: 0,
	length: 0,
	width: 0,
	alpha: 0,
	color: 0,
});

/** All `spec.count` particles at `age`, positions relative to the emitter. */
export function burstAt(spec: BurstSpec, seed: number, age: number): ParticleState[] {
	const random = rngStream(seed, 'burst');
	const gravity = spec.gravity ?? 0;
	const drag = spec.drag ?? 0;
	const spread = spec.spread ?? Math.PI * 2;
	const out: ParticleState[] = [];
	for (let i = 0; i < spec.count; i++) {
		// Draw every number first, so particle i never depends on the age.
		const born = random.next() * (spec.delay ?? 0);
		const life = random.range(spec.life[0], spec.life[1]);
		const angle = (spec.angle ?? 0) + (random.next() - 0.5) * spread;
		const speed = random.range(spec.speed[0], spec.speed[1]);
		const t = age - born;
		if (t < 0 || t >= life) {
			out.push(hidden());
			continue;
		}
		const k = t / life;
		const vx = Math.cos(angle) * speed;
		const vy = Math.sin(angle) * speed;
		const f = drag > 0 ? (1 - Math.exp(-drag * t)) / drag : t;
		const fall = drag > 0 ? (gravity / drag) * (t - f) : 0.5 * gravity * t * t;
		const slow = drag > 0 ? Math.exp(-drag * t) : 1;
		const nowVx = vx * slow;
		const nowVy = vy * slow + (drag > 0 ? (gravity / drag) * (1 - slow) : gravity * t);
		// Full for most of the life, then it shrinks away: a fading spark reads as haze.
		const taper = k < 0.6 ? 1 : (1 - k) / 0.4;
		const width = (spec.size[0] + (spec.size[1] - spec.size[0]) * k) * taper;
		out.push({
			alive: true,
			x: vx * f,
			y: vy * f + fall,
			rotation: Math.atan2(nowVy, nowVx),
			length: width * (spec.stretch ?? 1),
			width,
			alpha: 1,
			color: spec.colors[Math.min(spec.colors.length - 1, Math.floor(k * spec.colors.length))] ?? 0xffffff,
		});
	}
	return out;
}

/** The timing half of a clip in `<name>.anim.json`. */
export interface SheetClip {
	frames: string[];
	/** Ticks of 1/60 s per frame. */
	ticks: number[];
	loop: boolean;
}

export const sheetSeconds = (clip: SheetClip): number =>
	clip.ticks.reduce((sum, t) => sum + t, 0) / 60;

/** Frame index at `age`, or -1 before the start and after a one-shot's end. */
export function sheetFrame(clip: SheetClip, age: number): number {
	let tick = age * 60;
	const total = clip.ticks.reduce((sum, t) => sum + t, 0);
	if (tick < 0 || total <= 0) return -1;
	if (clip.loop) tick %= total;
	let end = 0;
	for (const [i, ticks] of clip.ticks.entries()) {
		end += ticks;
		// The small slack keeps an age of exactly n ticks on frame n.
		if (tick < end - 1e-6) return i;
	}
	return -1;
}
