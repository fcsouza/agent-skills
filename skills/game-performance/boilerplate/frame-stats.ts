/**
 * Frame time statistics for a game loop.
 *
 * Contract: call frame(now) once per rendered frame with the
 * requestAnimationFrame timestamp in milliseconds (or push(ms) with a time you
 * measured). Call skip() whenever the page's visibility changes, so the time
 * spent hidden is not counted:
 *
 *   document.addEventListener('visibilitychange', () => stats.skip());
 *
 * frame() and push() do not allocate. snapshot() sorts into a preallocated
 * array and returns one new object: call it for reports, not every frame.
 *
 * p50, p95 and p99 use the nearest-rank method over the last `capacity`
 * frames. onePercentLowFps is 1000 divided by the mean of the slowest 1% of
 * those frames (at least one). A hitch is a frame longer than budgetMs times
 * hitchFactor; `totalHitches` counts since the last reset, `hitches` only
 * those still in the window.
 */

export interface FrameStatsOptions {
	/** Frame budget in milliseconds, for example 1000 / 60. */
	budgetMs: number;
	/** Frames kept. 3600 is one minute at 60 Hz. */
	capacity?: number;
	/** Twice the budget is this skill's rule. */
	hitchFactor?: number;
	/** Deltas above this are treated as a pause, not a frame (this skill's rule). */
	maxGapMs?: number;
}

export interface FrameSummary {
	count: number;
	p50: number;
	p95: number;
	p99: number;
	max: number;
	onePercentLowFps: number;
	hitches: number;
	totalHitches: number;
	/** Share of frames over budgetMs, 0 to 1. */
	overBudget: number;
}

export class FrameStats {
	private readonly ring: Float64Array;
	private readonly scratch: Float64Array;
	private readonly budgetMs: number;
	private readonly hitchMs: number;
	private readonly maxGapMs: number;
	private next = 0;
	private count = 0;
	private total = 0;
	private last: number | undefined;

	constructor({
		budgetMs,
		capacity = 3600,
		hitchFactor = 2,
		maxGapMs = 5000,
	}: FrameStatsOptions) {
		if (!(budgetMs > 0) || !Number.isInteger(capacity) || capacity < 1) {
			throw new RangeError('budgetMs and capacity must be positive');
		}
		this.ring = new Float64Array(capacity);
		this.scratch = new Float64Array(capacity);
		this.budgetMs = budgetMs;
		this.hitchMs = budgetMs * hitchFactor;
		this.maxGapMs = maxGapMs;
	}

	/** Record the time since the previous call. The first call only sets the clock. */
	frame(now: number): void {
		const previous = this.last;
		this.last = now;
		if (previous !== undefined) this.push(now - previous);
	}

	/** Forget the clock, so the next frame() does not record a gap. */
	skip(): void {
		this.last = undefined;
	}

	push(frameMs: number): void {
		if (!(frameMs > 0) || frameMs > this.maxGapMs) return;
		this.ring[this.next] = frameMs;
		this.next = (this.next + 1) % this.ring.length;
		if (this.count < this.ring.length) this.count += 1;
		if (frameMs > this.hitchMs) this.total += 1;
	}

	reset(): void {
		this.next = 0;
		this.count = 0;
		this.total = 0;
		this.last = undefined;
	}

	/** Returns undefined until at least one frame is recorded. */
	snapshot(): FrameSummary | undefined {
		const count = this.count;
		if (count === 0) return undefined;
		const sorted = this.scratch.subarray(0, count);
		sorted.set(this.ring.subarray(0, count));
		sorted.sort();

		const rank = (percent: number): number =>
			sorted[Math.max(0, Math.ceil((percent * count) / 100) - 1)] ?? 0;

		const slowest = Math.max(1, Math.floor(count / 100));
		let slowSum = 0;
		let hitches = 0;
		let over = 0;
		for (let i = 0; i < count; i += 1) {
			const value = sorted[i] ?? 0;
			if (i >= count - slowest) slowSum += value;
			if (value > this.hitchMs) hitches += 1;
			if (value > this.budgetMs) over += 1;
		}

		return {
			count,
			p50: rank(50),
			p95: rank(95),
			p99: rank(99),
			max: sorted[count - 1] ?? 0,
			onePercentLowFps: (1000 * slowest) / slowSum,
			hitches,
			totalHitches: this.total,
			overBudget: over / count,
		};
	}
}
