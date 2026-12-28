/**
 * When things happen. All times are whole ticks of 1/60 s, the clock of the
 * frame contract (boilerplate/anim-types.ts).
 *
 * - `impactTick`: the tick the blow lands. A server that says "hit at tick H"
 *   starts the effect at `startTickFor(H, timeline)`.
 * - `windupTicks`: ticks before the impact that the attacker's body spends
 *   getting ready. The effect draws nothing for them by itself.
 * - `hitStopTicks`: how long the game freezes bodies and effects on impact.
 * - `shake`: camera shake from the impact tick, `px` art pixels, decaying.
 * - `cues`: named moments. A cue with `effect` starts that effect at `anchor`
 *   (a socket name of the contract) plus `dx`, `dy`. A move is a timeline whose
 *   cues name effects.
 *
 * Authority: the server owns ticks and hits. Cues are for sound and picture.
 *
 * Ported from pixelfx src/core/chain.js and src/core/act.js (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez, Copyright (c) 2026 rehan-remade), see NOTICE.md.
 */

import { type Clip, frameAt, type Socket, type SocketName } from '../../boilerplate/anim-types';
import { hash01 } from './rng';

export interface Shake {
	ticks: number;
	/** Peak offset in art pixels. */
	px: number;
}

export interface Cue {
	tick: number;
	name: string;
	/** Name of an effect module to start. */
	effect?: string;
	anchor?: SocketName;
	dx?: number;
	dy?: number;
}

export interface Timeline {
	durationTicks: number;
	impactTick: number;
	windupTicks: number;
	hitStopTicks: number;
	shake: Shake | null;
	cues: Cue[];
}

/** Every problem found, as text. */
export function validateTimeline(t: Timeline): string[] {
	const errors: string[] = [];
	const whole = (v: number) => Number.isInteger(v) && v >= 0;
	if (!(whole(t.durationTicks) && t.durationTicks > 0)) errors.push('durationTicks must be a whole number above 0');
	for (const key of ['impactTick', 'windupTicks', 'hitStopTicks'] as const) {
		if (!whole(t[key])) errors.push(`${key} must be a whole number of ticks`);
	}
	if (t.impactTick >= t.durationTicks) errors.push('impactTick is after the end');
	if (t.shake && !(whole(t.shake.ticks) && t.shake.px >= 0)) errors.push('shake needs whole ticks and px of 0 or more');
	for (const cue of t.cues) {
		if (!whole(cue.tick) || cue.tick >= t.durationTicks) errors.push(`cue '${cue.name}' is outside the timeline`);
	}
	return errors;
}

/** The tick to start an effect so its impact lands on `hitTick`. */
export const startTickFor = (hitTick: number, timeline: Timeline): number => hitTick - timeline.impactTick;

/** Cues in `(after, upTo]`. Call with `after = -1` first; each cue then comes out once. */
export const cuesBetween = (timeline: Timeline, after: number, upTo: number): Cue[] =>
	timeline.cues.filter((cue) => cue.tick > after && cue.tick <= upTo);

/** Ticks an effect or body has played when `elapsed` ticks have passed and the hit stop froze it. */
export function withHitStop(elapsed: number, timeline: Pick<Timeline, 'impactTick' | 'hitStopTicks'>): number {
	const { impactTick, hitStopTicks } = timeline;
	return elapsed <= impactTick ? elapsed : Math.max(impactTick, elapsed - hitStopTicks);
}

/** Camera offset in whole art pixels, `ticks` after the impact. `scale` 0 turns shake off. */
export function shakeOffset(shake: Shake | null, ticks: number, seed = 0, scale = 1): { x: number; y: number } {
	if (!shake || ticks < 0 || ticks >= shake.ticks) return { x: 0, y: 0 };
	const amp = shake.px * (1 - ticks / shake.ticks) * scale;
	const step = Math.floor(ticks / 2);
	return {
		x: Math.round(amp * (step % 2 === 0 ? 1 : -1)),
		y: Math.round(amp * (hash01(seed, step) * 1.2 - 0.6)),
	};
}

/** A socket of a clip at an age in ticks, relative to the pivot; null when hidden. */
export function socketAt(clip: Clip, name: SocketName, ageTicks: number): Socket | null {
	return clip.sockets?.[name]?.[frameAt(clip, ageTicks)] ?? null;
}
