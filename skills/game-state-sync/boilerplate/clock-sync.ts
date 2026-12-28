/**
 * Client clock sync and jitter buffer. Pure: no timers, no globals, no
 * dependencies. Every `nowMs` comes from one monotonic clock of yours
 * (performance.now()).
 *
 * Contract:
 * - addPing(): one round trip. `serverTick` is the server's tick when it
 *   answered, fractional if the server can send it that way. An integer tick
 *   biases the estimate up to one tick low. Send the tick, not wall-clock
 *   time: a room that drops or dilates time moves its ticks, not its clock.
 * - addSnapshot(): call once per snapshot on arrival.
 * - estimatedServerTick(): where the server is now. Never goes backwards. A
 *   large forward error is stepped; anything else is slewed.
 * - renderTick(): where to interpolate remote entities. It trails the usual
 *   snapshot by a delay that grows with jitter. Never goes backwards, and never runs more than maxExtrapolateMs past the newest
 *   snapshot.
 * - A server that drops ticks after a stall falls behind the estimate for good.
 *   When every snapshot for lostTickHoldMs arrives late by more than lostTickMs,
 *   the estimate is moved back at once. The two getters hold still until the
 *   server catches up with the value they last returned. A lasting rise in
 *   latency looks the same at first; the next pings put the estimate right.
 * - reset() after a reconnect, a room change or a long hidden tab.
 *
 * Offset uses the lowest-RTT samples, as NTP's clock filter does (RFC 5905
 * section 10). Jitter is the RFC 3550 interarrival estimator. No estimator can
 * see a fixed difference between uplink and downlink delay: it shifts the
 * server estimate by half the difference. renderTick() does not use the pings
 * once snapshots arrive, so a bad ping cannot move remote entities.
 *
 * The defaults are starting values; tune them against your own network logs.
 */

export interface ClockSyncConfig {
	/** Server ticks per second. */
	tickRate: number;
	/** Server ticks between two snapshots. */
	snapshotEveryTicks: number;
	/** Ping samples kept. */
	windowSize: number;
	/** Lowest-RTT samples of the window that vote on the offset. */
	bestSamples: number;
	/** Largest change of the server estimate, in ms per elapsed ms. Below 1. */
	slewRate: number;
	/** A forward error above this is applied at once. */
	stepForwardMs: number;
	/** Snapshot intervals kept in the buffer before jitter is added. */
	bufferIntervals: number;
	/** Jitter multiplier added to the delay. */
	jitterFactor: number;
	/** Upper bound of the interpolation delay. */
	maxDelayMs: number;
	/** How far renderTick() may pass the newest snapshot. */
	maxExtrapolateMs: number;
	/** Extra snapshot age that counts as ticks the server dropped. */
	lostTickMs: number;
	/** How long they must stay late. A network stall ends in a burst instead. */
	lostTickHoldMs: number;
}

const DEFAULT_CONFIG: ClockSyncConfig = {
	tickRate: 20,
	snapshotEveryTicks: 1,
	windowSize: 16,
	bestSamples: 3,
	slewRate: 0.05,
	stepForwardMs: 250,
	bufferIntervals: 2,
	jitterFactor: 3,
	maxDelayMs: 500,
	maxExtrapolateMs: 250,
	lostTickMs: 100,
	lostTickHoldMs: 250,
};

// How fast the render lag may change, in ms per elapsed ms. Growing is faster
// than shrinking so a bad spell is absorbed early and released late.
const LAG_GROW_RATE = 0.1;
const LAG_SHRINK_RATE = 0.02;

interface PingSample {
	rttMs: number;
	offsetMs: number;
}

const approach = (
	current: number,
	target: number,
	maxDown: number,
	maxUp: number,
) => current + Math.min(maxUp, Math.max(-maxDown, target - current));

export class ClockSync {
	private readonly config: ClockSyncConfig;
	private readonly tickMs: number;

	private samples: PingSample[] = [];
	private smoothedRttMs = 0;
	private targetOffsetMs = 0;
	// Server time in ms (tick * tickMs) minus local time, as applied.
	private offsetMs = 0;
	// Local time minus render time: what renderTick() subtracts.
	private lagMs = 0;
	private lastNowMs = 0;
	private lastServerMs = 0;
	private lastRenderMs = 0;

	private jitter = 0;
	// Usual arrival time minus server time of a snapshot. It mixes two clocks,
	// so only its changes mean something.
	private usualTransitMs: number | null = null;
	private lastSnapshot: { tick: number; arrivedMs: number } | null = null;
	private hasSynced = false;
	private lateSinceMs: number | null = null;
	private lateTransitMs = 0;

	constructor(config: Partial<ClockSyncConfig> = {}) {
		this.config = { ...DEFAULT_CONFIG, ...config };
		this.tickMs = 1000 / this.config.tickRate;
	}

	/** True after the first ping. Until then the estimates are 0. */
	get synced(): boolean {
		return this.hasSynced;
	}

	/** Smoothed round-trip time. */
	get rttMs(): number {
		return this.smoothedRttMs;
	}

	/** Variation of snapshot transit time. */
	get jitterMs(): number {
		return this.jitter;
	}

	/** Jitter buffer depth the delay is heading to. */
	get interpolationDelayMs(): number {
		const { bufferIntervals, snapshotEveryTicks, jitterFactor, maxDelayMs } =
			this.config;
		const base = bufferIntervals * snapshotEveryTicks * this.tickMs;
		return Math.min(maxDelayMs, base + jitterFactor * this.jitter);
	}

	addPing(sentMs: number, receivedMs: number, serverTick: number): void {
		const rttMs = receivedMs - sentMs;
		if (!(rttMs >= 0 && Number.isFinite(serverTick))) return;

		const first = !this.synced;
		this.hasSynced = true;
		this.samples.push({
			rttMs,
			offsetMs: serverTick * this.tickMs - (sentMs + rttMs / 2),
		});
		if (this.samples.length > this.config.windowSize) this.samples.shift();

		// Same 1/8 gain as TCP's smoothed RTT (RFC 6298).
		this.smoothedRttMs = first
			? rttMs
			: this.smoothedRttMs + (rttMs - this.smoothedRttMs) / 8;

		const best = [...this.samples]
			.sort((a, b) => a.rttMs - b.rttMs)
			.slice(0, this.config.bestSamples)
			.map((sample) => sample.offsetMs)
			.sort((a, b) => a - b);
		this.targetOffsetMs = best[Math.floor(best.length / 2)] ?? 0;

		if (first) {
			this.offsetMs = this.targetOffsetMs;
			this.lastNowMs = receivedMs;
			this.lagMs = this.targetLagMs();
		}
	}

	addSnapshot(serverTick: number, arrivedMs: number): void {
		if (!Number.isFinite(serverTick)) return;
		const previous = this.lastSnapshot;
		// A late or repeated snapshot says nothing new about the buffer.
		if (previous && serverTick <= previous.tick) return;
		this.lastSnapshot = { tick: serverTick, arrivedMs };

		if (previous) {
			const transitChange =
				arrivedMs -
				previous.arrivedMs -
				(serverTick - previous.tick) * this.tickMs;
			this.jitter += (Math.abs(transitChange) - this.jitter) / 16;
		}

		if (this.synced) this.advance(arrivedMs);
		const transit = arrivedMs - serverTick * this.tickMs;
		const usual = this.usualTransitMs;
		if (usual === null) {
			this.usualTransitMs = transit;
			this.lagMs = this.targetLagMs();
			return;
		}
		if (usual - transit > this.config.lostTickMs) {
			// Delay only adds to transit, so a much lower value is the truer one.
			this.lagMs -= usual - transit;
			this.usualTransitMs = transit;
			this.lateSinceMs = null;
			return;
		}
		if (transit - usual <= this.config.lostTickMs) {
			this.lateSinceMs = null;
			this.usualTransitMs = usual + (transit - usual) / 16;
			return;
		}
		if (this.lateSinceMs === null) {
			this.lateSinceMs = arrivedMs;
			this.lateTransitMs = transit;
		}
		this.lateTransitMs = Math.min(this.lateTransitMs, transit);
		if (arrivedMs - this.lateSinceMs < this.config.lostTickHoldMs) return;

		// Every snapshot stayed late: the server lost this much time. Older pings
		// describe the clock before the loss, so they no longer vote.
		const lostMs = this.lateTransitMs - usual;
		this.usualTransitMs = this.lateTransitMs;
		this.lagMs += lostMs;
		this.offsetMs -= lostMs;
		this.targetOffsetMs = this.offsetMs;
		this.samples = [];
		this.lateSinceMs = null;
	}

	estimatedServerTick(nowMs: number): number {
		if (!this.synced) return 0;
		this.advance(nowMs);
		this.lastServerMs = Math.max(
			this.lastServerMs,
			this.lastNowMs + this.offsetMs,
		);
		return this.lastServerMs / this.tickMs;
	}

	renderTick(nowMs: number): number {
		if (!this.synced) return 0;
		this.advance(nowMs);
		const wanted = this.lastNowMs - this.lagMs;
		const newest = this.lastSnapshot
			? this.lastSnapshot.tick * this.tickMs + this.config.maxExtrapolateMs
			: wanted;
		this.lastRenderMs = Math.max(this.lastRenderMs, Math.min(wanted, newest));
		return this.lastRenderMs / this.tickMs;
	}

	reset(): void {
		this.samples = [];
		this.smoothedRttMs = 0;
		this.targetOffsetMs = 0;
		this.offsetMs = 0;
		this.lagMs = 0;
		this.lastNowMs = 0;
		this.lastServerMs = 0;
		this.lastRenderMs = 0;
		this.jitter = 0;
		this.usualTransitMs = null;
		this.lastSnapshot = null;
		this.hasSynced = false;
		this.lateSinceMs = null;
		this.lateTransitMs = 0;
	}

	private targetLagMs(): number {
		// Before the first snapshot, guess its transit from the pings.
		const transit =
			this.usualTransitMs ?? this.smoothedRttMs / 2 - this.offsetMs;
		return transit + this.interpolationDelayMs;
	}

	private advance(nowMs: number): void {
		const elapsed = nowMs - this.lastNowMs;
		if (elapsed <= 0) return;
		this.lastNowMs = nowMs;

		if (this.targetOffsetMs - this.offsetMs > this.config.stepForwardMs) {
			this.offsetMs = this.targetOffsetMs;
		} else {
			const slew = this.config.slewRate * elapsed;
			this.offsetMs = approach(this.offsetMs, this.targetOffsetMs, slew, slew);
		}
		this.lagMs = approach(
			this.lagMs,
			this.targetLagMs(),
			LAG_SHRINK_RATE * elapsed,
			LAG_GROW_RATE * elapsed,
		);
	}
}
