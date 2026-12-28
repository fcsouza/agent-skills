/**
 * Chooses a render scale from measured frame time. It knows nothing about a
 * renderer: you feed it times, it tells you when the scale changes.
 *
 * Contract: call update(frameMs, nowMs) once per frame. It returns the new
 * scale on the frames where the scale changes, otherwise undefined. It judges
 * the median of the last `window` frames, so single hitches (GC, shader
 * compile, loading) do not lower the resolution. After a change it waits
 * `cooldownMs` and fills a fresh window.
 *
 * Which time to feed:
 * - A GPU time (timer query or engine counter): set probeAfterMs to 0. The
 *   scale rises when the GPU time is under budgetMs * raiseBelow.
 * - The interval between frames, with vsync: the interval never drops under
 *   the display period, so headroom is invisible. Keep probeAfterMs above 0:
 *   after that long on budget the scale tries one step up. If the step pushes
 *   the median over budget it steps back and doubles the wait, up to 12
 *   times probeAfterMs.
 *
 * Use it only when the GPU is fill-bound. It cannot fix a CPU or vertex bound;
 * there it only blurs the picture, down to minScale.
 *
 * Wiring with three.js and game-client's canvas-size.ts (the UI stays in the
 * DOM, at full resolution):
 *
 *   renderer.setPixelRatio(1);
 *   let width = 1;
 *   let height = 1;
 *   const apply = () => renderer.setSize(
 *     Math.round(width * drs.scale), Math.round(height * drs.scale), false);
 *   fitCanvasToDisplay(canvas, (w, h) => {
 *     width = w; height = h;
 *     camera.aspect = w / h;
 *     camera.updateProjectionMatrix();
 *     apply();
 *   });
 *   // in the loop, before render():
 *   if (drs.update(frameMs, now) !== undefined) apply();
 *
 * Changing the size clears the canvas and reallocates buffers, so apply it
 * before drawing and not every frame. With post-processing, resize the render
 * targets instead of the canvas. All default numbers are starting values:
 * tune by playtest.
 */

export interface DynamicResolutionOptions {
	budgetMs: number;
	minScale?: number;
	maxScale?: number;
	stepDown?: number;
	stepUp?: number;
	/** Lower the scale when the median exceeds budgetMs * lowerAbove. */
	lowerAbove?: number;
	/** Raise it when the median is under budgetMs * raiseBelow. */
	raiseBelow?: number;
	window?: number;
	cooldownMs?: number;
	/** Time on budget before trying a step up. 0 turns probing off. */
	probeAfterMs?: number;
	/** Frames longer than this are ignored: a hidden tab or a freeze. */
	ignoreAboveMs?: number;
}

export class DynamicResolution {
	private current: number;
	private readonly options: Required<DynamicResolutionOptions>;
	private readonly samples: Float64Array;
	private readonly sorted: Float64Array;
	private filled = 0;
	private next = 0;
	private changedAt = Number.NEGATIVE_INFINITY;
	private stableSince: number | undefined;
	private probeWait: number;
	private probing = false;

	constructor(options: DynamicResolutionOptions) {
		this.options = {
			minScale: 0.5,
			maxScale: 1,
			stepDown: 0.1,
			stepUp: 0.05,
			lowerAbove: 1.1,
			raiseBelow: 0.8,
			window: 30,
			cooldownMs: 1000,
			probeAfterMs: 5000,
			ignoreAboveMs: 250,
			...options,
		};
		const { budgetMs, minScale, maxScale, window } = this.options;
		if (!(budgetMs > 0) || !(minScale > 0) || minScale > maxScale) {
			throw new RangeError('need budgetMs > 0 and 0 < minScale <= maxScale');
		}
		if (!Number.isInteger(window) || window < 1) {
			throw new RangeError('window must be a positive integer');
		}
		this.current = maxScale;
		this.samples = new Float64Array(window);
		this.sorted = new Float64Array(window);
		this.probeWait = this.options.probeAfterMs;
	}

	get scale(): number {
		return this.current;
	}

	update(frameMs: number, nowMs: number): number | undefined {
		const o = this.options;
		if (!(frameMs > 0) || frameMs > o.ignoreAboveMs) return undefined;
		if (nowMs - this.changedAt < o.cooldownMs) return undefined;

		this.samples[this.next] = frameMs;
		this.next = (this.next + 1) % o.window;
		if (this.filled < o.window) this.filled += 1;
		if (this.filled < o.window) return undefined;

		this.sorted.set(this.samples);
		this.sorted.sort();
		const median = this.sorted[Math.floor(o.window / 2)] ?? 0;

		if (median > o.budgetMs * o.lowerAbove) {
			this.stableSince = undefined;
			if (this.probing) {
				this.probing = false;
				this.probeWait = Math.min(this.probeWait * 2, o.probeAfterMs * 12);
				return this.change(this.current - o.stepUp, nowMs);
			}
			return this.change(this.current - o.stepDown, nowMs);
		}

		// The last probe held.
		if (this.probing) {
			this.probing = false;
			this.probeWait = o.probeAfterMs;
		}
		if (median < o.budgetMs * o.raiseBelow) {
			this.stableSince = undefined;
			return this.change(this.current + o.stepUp, nowMs);
		}
		if (o.probeAfterMs <= 0 || this.current >= o.maxScale) return undefined;
		this.stableSince ??= nowMs;
		if (nowMs - this.stableSince < this.probeWait) return undefined;
		this.stableSince = undefined;
		this.probing = true;
		return this.change(this.current + o.stepUp, nowMs);
	}

	private change(wanted: number, nowMs: number): number | undefined {
		const { minScale, maxScale } = this.options;
		// Round so repeated steps land on the limits exactly.
		const clamped = Math.min(maxScale, Math.max(minScale, wanted));
		const scale = Math.round(clamped * 1000) / 1000;
		if (scale === this.current) return undefined;
		this.current = scale;
		this.changedAt = nowMs;
		this.filled = 0;
		this.next = 0;
		return scale;
	}
}
