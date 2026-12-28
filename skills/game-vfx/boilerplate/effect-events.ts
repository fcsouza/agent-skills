/**
 * The server effect event and the client's clock for it. Pure: no engine, no
 * DOM, no timers. You pass the time in.
 *
 * The server sends what happened, never particles, colours or quality. With the
 * pack's server, send it as `{ type: 'game_event', event: 'effect', data, tick }`
 * from inside the room tick, before that tick's `state_update`.
 *
 * Each frame the client asks `frame(renderTick, nowMs)` for every effect that
 * should be on screen and how old it is. The renderer creates the missing ones,
 * seeks each to its age, sets its opacity and destroys the rest. That one rule
 * covers late joins, future ticks, lost frames and a tab that was hidden.
 *
 * Units: ticks are server ticks (`ClockSync.renderTick()` from
 * `game-state-sync` returns them, with a fraction), ages and durations are
 * seconds, positions are world units.
 */

export interface Vec {
	x: number;
	y: number;
	z?: number;
}

export interface EffectEvent {
	/** Unique in the room, so a resend cannot play twice. */
	id: string;
	/** What to draw, for example `slash` or `explosion`. */
	kind: string;
	/** Server tick on which it happened or will happen. */
	tick: number;
	/** Seeds every random choice of the effect. */
	seed: number;
	pos: Vec;
	/** Unit vector. */
	dir: Vec;
	sourceId: string;
	targetId?: string;
	/** Size from power, 1 when absent. */
	scale?: number;
	/** `sequence` of the `action` message that caused it, for prediction. */
	sequence?: number;
}

export interface EffectTimelineConfig {
	/** The room's ticks per second. */
	tickRate: number;
	/** How long this effect lasts, from your own effect catalogue. */
	durationSeconds: (event: EffectEvent) => number;
	/** A refused prediction fades over this long. Starting value: 0.08 to 0.15. */
	fadeSeconds?: number;
	/** Older than this at its first frame: no flash, shake or sound. Starting value. */
	stingerSeconds?: number;
}

export interface LiveEffect {
	/** Stable for the life of the instance; key your renderer's objects by it. */
	key: string;
	event: EffectEvent;
	ageSeconds: number;
	/** 1, or less while a refused prediction fades out. */
	opacity: number;
}

export interface EffectFrame {
	live: LiveEffect[];
	/** Keys that appear in `live` for the first time. */
	started: Array<{ key: string; event: EffectEvent; stinger: boolean }>;
	/** Arrived too late to show. Leave only what stays: a scorch mark, a corpse. */
	missed: EffectEvent[];
}

interface Item {
	key: string;
	event: EffectEvent;
	duration: number;
	/** Set for a predicted effect: it ages on the local clock, not on ticks. */
	startMs?: number;
	confirmed: boolean;
	rejectedMs?: number;
	shown: boolean;
}

/** How long a finished prediction waits for its echo. Starting value. */
const ECHO_WAIT_MS = 5000;
/** An id is remembered this long after its effect ended, so a resend is not reported again. */
const RESEND_SECONDS = 5;

const predictionKey = (event: EffectEvent) => `${event.sourceId}:${event.sequence}:${event.kind}`;

export class EffectTimeline {
	private readonly fade: number;
	private readonly stinger: number;
	private readonly items = new Map<string, Item>();
	/** Event id to the tick after which a resend is too old to show anyway. */
	private readonly seen = new Map<string, number>();
	private readonly predictions = new Map<string, Item>();

	constructor(private readonly config: EffectTimelineConfig) {
		if (!(config.tickRate > 0)) throw new Error('tickRate must be above 0');
		this.fade = config.fadeSeconds ?? 0.1;
		this.stinger = config.stingerSeconds ?? 0.2;
	}

	/**
	 * Play now what the local player just did, before the server answers. The
	 * event needs the `sequence` of the action, and the server must send the same
	 * `sourceId`, `sequence` and `kind` back. One effect per kind per action.
	 */
	predict(event: EffectEvent, nowMs: number): string {
		if (event.sequence === undefined) throw new Error('a predicted effect needs the action sequence');
		const match = predictionKey(event);
		const existing = this.predictions.get(match);
		if (existing) return existing.key;
		const duration = this.durationOf(event);
		const item: Item = {
			key: `predicted:${match}`,
			event,
			duration,
			startMs: nowMs,
			confirmed: false,
			shown: false,
		};
		this.predictions.set(match, item);
		this.items.set(item.key, item);
		return item.key;
	}

	/** An unknown kind (an older client, a newer server) has no length: 0 drops it on the first frame. */
	private durationOf(event: EffectEvent): number {
		const seconds = this.config.durationSeconds(event);
		return seconds > 0 ? seconds : 0;
	}

	/** Every event from the server goes through here, in any order. */
	receive(event: EffectEvent): 'added' | 'adopted' | 'duplicate' {
		if (this.seen.has(event.id)) return 'duplicate';
		const duration = this.durationOf(event);
		this.seen.set(event.id, event.tick + (duration + RESEND_SECONDS) * this.config.tickRate);
		const predicted =
			event.sequence === undefined ? undefined : this.predictions.get(predictionKey(event));
		if (predicted && !predicted.confirmed) {
			// Keep the instance and its clock: restarting it would show it twice.
			predicted.confirmed = true;
			predicted.rejectedMs = undefined;
			predicted.event = event;
			return 'adopted';
		}
		this.items.set(event.id, { key: event.id, event, duration, confirmed: true, shown: false });
		return 'added';
	}

	/** The server refused the action: `action_result` with `success: false`. */
	reject(sourceId: string, sequence: number, nowMs: number): void {
		for (const item of this.predictions.values()) {
			if (item.event.sourceId === sourceId && item.event.sequence === sequence && !item.confirmed) {
				item.rejectedMs ??= nowMs;
			}
		}
	}

	/**
	 * Call with each `lastProcessedSequence`. A processed action whose event did
	 * not arrive first was refused or dropped. This holds only when the server
	 * sends the event in the tick that processes the action. If an effect comes
	 * later (a charged shot), do not predict it, or do not call this.
	 */
	acknowledge(sourceId: string, lastProcessedSequence: number, nowMs: number): void {
		for (const item of this.predictions.values()) {
			const { event, confirmed } = item;
			if (event.sourceId !== sourceId || confirmed) continue;
			if ((event.sequence ?? Number.POSITIVE_INFINITY) <= lastProcessedSequence) {
				item.rejectedMs ??= nowMs;
			}
		}
	}

	frame(renderTick: number, nowMs: number): EffectFrame {
		const out: EffectFrame = { live: [], started: [], missed: [] };
		for (const item of this.items.values()) {
			const age =
				item.startMs === undefined
					? (renderTick - item.event.tick) / this.config.tickRate
					: (nowMs - item.startMs) / 1000;
			// Still in the future: it waits.
			if (age < 0) continue;
			const opacity =
				item.rejectedMs === undefined
					? 1
					: 1 - (nowMs - item.rejectedMs) / 1000 / this.fade;
			if (age >= item.duration || opacity <= 0) {
				this.items.delete(item.key);
				if (!item.shown && item.rejectedMs === undefined) out.missed.push(item.event);
				continue;
			}
			if (!item.shown) {
				item.shown = true;
				out.started.push({ key: item.key, event: item.event, stinger: age <= this.stinger });
			}
			out.live.push({ key: item.key, event: item.event, ageSeconds: age, opacity: Math.min(1, opacity) });
		}
		this.forget(renderTick, nowMs);
		return out;
	}

	private forget(renderTick: number, nowMs: number): void {
		for (const [id, endTick] of this.seen) {
			if (renderTick > endTick) this.seen.delete(id);
		}
		for (const [match, item] of this.predictions) {
			if (nowMs - (item.startMs ?? nowMs) > item.duration * 1000 + ECHO_WAIT_MS) {
				this.predictions.delete(match);
			}
		}
	}
}

/** A loop that the game state holds, for example burning or a shield. */
export interface LoopState {
	entityId: string;
	kind: string;
	sinceTick: number;
}

/**
 * Loops come from state, never from events: a player who joins late, or comes
 * back to the tab, sees them. Pass every loop in the current state each frame.
 */
export function loopEffects(
	loops: Iterable<LoopState>,
	renderTick: number,
	tickRate: number,
): Array<{ key: string; loop: LoopState; ageSeconds: number }> {
	const out: Array<{ key: string; loop: LoopState; ageSeconds: number }> = [];
	for (const loop of loops) {
		const ageSeconds = (renderTick - loop.sinceTick) / tickRate;
		if (ageSeconds >= 0) out.push({ key: `loop:${loop.entityId}:${loop.kind}`, loop, ageSeconds });
	}
	return out;
}

const isVec = (value: unknown): value is Vec => {
	if (typeof value !== 'object' || value === null) return false;
	const v = value as Record<string, unknown>;
	return Number.isFinite(v.x) && Number.isFinite(v.y) && (v.z === undefined || Number.isFinite(v.z));
};

/** The `data` of a `game_event` message as an EffectEvent, or null when it is not one. */
export function parseEffectEvent(data: Record<string, unknown>): EffectEvent | null {
	const { id, kind, tick, seed, pos, dir, sourceId, targetId, scale, sequence } = data;
	if (typeof id !== 'string' || typeof kind !== 'string' || typeof sourceId !== 'string') return null;
	if (typeof tick !== 'number' || !Number.isFinite(tick)) return null;
	if (typeof seed !== 'number' || !Number.isInteger(seed)) return null;
	if (!isVec(pos) || !isVec(dir)) return null;
	return {
		id,
		kind,
		tick,
		seed,
		pos,
		dir,
		sourceId,
		...(typeof targetId === 'string' ? { targetId } : {}),
		...(typeof scale === 'number' && Number.isFinite(scale) && scale > 0 ? { scale } : {}),
		...(typeof sequence === 'number' ? { sequence } : {}),
	};
}
