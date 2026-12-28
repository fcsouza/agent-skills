/**
 * Optimistic player actions (equip, move item, send chat) over a server-owned state.
 *
 * The view is the last server state with the pending actions replayed on top, so a
 * rejected or timed-out action disappears without any undo code.
 *
 * Contract:
 * - `apply` is pure: it returns a new state and returns the input unchanged when the
 *   action no longer fits (the item is gone, the slot is locked).
 * - The server handles one connection's actions in `seq` order, and every state it
 *   sends carries `lastSeq`, the last `seq` it processed, accepted or refused.
 * - Send a refusal before the first state whose `lastSeq` covers it. After that
 *   state the action is gone, and `reject` can no longer tell the player why.
 * - `seq` is scoped to one connection. After a reconnect, call `reset`.
 * - The clock is yours: pass `nowMs` from one source (`performance.now()`).
 * - A timeout means the outcome is unknown, not refused: ask the server for its state.
 *
 * Do not use it for currency, trades or loot. For per-tick movement use
 * `ClientGameLoop` in the `game-state-sync` skill.
 */

export type RollbackReason = 'rejected' | 'timeout';

export interface PendingAction<A> {
	seq: number;
	action: A;
	sentAtMs: number;
}

export interface OptimisticOptions<S, A> {
	apply: (state: S, action: A) => S;
	timeoutMs: number;
	onRollback: (pending: PendingAction<A>, reason: RollbackReason) => void;
}

export class OptimisticStore<S, A> {
	private base: S;
	private queue: PendingAction<A>[] = [];
	private nextSeq = 1;
	private readonly options: OptimisticOptions<S, A>;

	constructor(initial: S, options: OptimisticOptions<S, A>) {
		this.base = initial;
		this.options = options;
	}

	/** Record an action. Send `seq` and `action` to the server. */
	dispatch(action: A, nowMs: number): number {
		const seq = this.nextSeq++;
		this.queue.push({ seq, action, sentAtMs: nowMs });
		return seq;
	}

	/** What to draw. Recomputed on each call: cache it if you read it every frame. */
	view(): S {
		return this.queue.reduce((state, p) => this.options.apply(state, p.action), this.base);
	}

	/** Actions still waiting, to draw them as unconfirmed. */
	pending(): readonly PendingAction<A>[] {
		return this.queue;
	}

	/** A state from the server. Drops every action it already covers. */
	sync(state: S, lastSeq: number): void {
		this.base = state;
		this.queue = this.queue.filter((p) => p.seq > lastSeq);
	}

	/** The server refused one action. Unknown or already dropped `seq` does nothing. */
	reject(seq: number): void {
		const index = this.queue.findIndex((p) => p.seq === seq);
		if (index === -1) return;
		const [refused] = this.queue.splice(index, 1);
		if (refused) this.options.onRollback(refused, 'rejected');
	}

	/** Call on a timer or each frame. Drops actions that got no answer in time. */
	expire(nowMs: number): void {
		const late = this.queue.filter((p) => nowMs - p.sentAtMs >= this.options.timeoutMs);
		if (late.length === 0) return;
		this.queue = this.queue.filter((p) => !late.includes(p));
		for (const p of late) this.options.onRollback(p, 'timeout');
	}

	/** New connection: forget pending actions and restart `seq` from a fresh server state. */
	reset(state: S): void {
		this.base = state;
		this.queue = [];
		this.nextSeq = 1;
	}
}
