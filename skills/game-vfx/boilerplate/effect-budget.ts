/**
 * Caps on what effects may draw at once, per quality tier. Pure.
 *
 * Every effect declares its layers, their particle counts and its priority.
 * `admit()` decides what the new one may draw and what running ones must give
 * up, in this order: secondary layers of the lowest priority and oldest first,
 * then whole cosmetic effects, then primary layers. A layer marked `always`
 * (a telegraph, a hit area) is never dropped, even over the cap: a player must
 * not be hit by something a slow phone hid.
 *
 * Call `release()` when an effect ends.
 */

export type LayerRole = 'always' | 'primary' | 'secondary';

export interface EffectLayer {
	name: string;
	particles: number;
	role: LayerRole;
}

export interface EffectRequest {
	/** The key of the instance, for example `LiveEffect.key`. */
	id: string;
	/** Higher wins. For example idle 0, attack 1, damage 2, ultimate 3. */
	priority: number;
	layers: EffectLayer[];
	/**
	 * Repeats with the same key inside the merge window share one effect, for
	 * example `${targetId}:spark`. Ignored for effects with an `always` layer.
	 */
	mergeKey?: string;
	offscreen?: boolean;
}

export interface BudgetCaps {
	particles: number;
	effects: number;
}

/** Starting values: measure on your slowest target (`game-performance`). */
export const QUALITY_TIERS = {
	low: { particles: 300, effects: 12 },
	medium: { particles: 1000, effects: 24 },
	high: { particles: 3000, effects: 48 },
} satisfies Record<string, BudgetCaps>;

export interface Admission {
	/** Layer names the new effect may draw; empty means draw nothing. */
	layers: string[];
	/** Set when it joined a running effect: make that one a bit stronger. */
	mergedInto?: string;
	/** Running effects that lost layers, with what they may still draw. */
	trimmed: Array<{ id: string; layers: string[] }>;
	/** Running effects to stop now. */
	evicted: string[];
}

interface Running {
	request: EffectRequest;
	layers: EffectLayer[];
	at: number;
}

const hasAlways = (layers: EffectLayer[]) => layers.some((l) => l.role === 'always');
const names = (layers: EffectLayer[]) => layers.map((l) => l.name);

export class EffectBudget {
	private readonly running = new Map<string, Running>();

	constructor(
		private caps: BudgetCaps = QUALITY_TIERS.medium,
		/** Seconds in which repeats merge. Starting value. */
		private readonly mergeWindow = 0.1,
	) {}

	/** Takes effect on the next `admit()`. */
	setCaps(caps: BudgetCaps): void {
		this.caps = caps;
	}

	get particles(): number {
		let total = 0;
		for (const { layers } of this.running.values()) {
			for (const layer of layers) total += layer.particles;
		}
		return total;
	}

	get effects(): number {
		return this.running.size;
	}

	release(id: string): void {
		this.running.delete(id);
	}

	admit(request: EffectRequest, nowSeconds: number): Admission {
		const none: Admission = { layers: [], trimmed: [], evicted: [] };
		const known = this.running.get(request.id);
		if (known) return { ...none, layers: names(known.layers) };

		const essential = hasAlways(request.layers);
		let layers = request.layers;
		if (request.offscreen) {
			// Keep what warns: it may move into view.
			layers = layers.filter((l) => l.role === 'always');
			if (layers.length === 0) return none;
		}
		if (request.mergeKey !== undefined && !essential) {
			for (const other of this.running.values()) {
				if (other.request.mergeKey === request.mergeKey && nowSeconds - other.at <= this.mergeWindow) {
					return { ...none, mergedInto: other.request.id };
				}
			}
		}

		const fresh: Running = { request, layers: [...layers], at: nowSeconds };
		this.running.set(request.id, fresh);
		const trimmed = new Set<Running>();
		const evicted: string[] = [];
		// Lowest priority first, then oldest; the newcomer is the youngest. What
		// ranks above the newcomer is not touched.
		const order = [...this.running.values()]
			.filter((item) => item.request.priority <= request.priority)
			.sort((a, b) => a.request.priority - b.request.priority || a.at - b.at);

		const overParticles = () => this.particles > this.caps.particles;
		const strip = (role: LayerRole) => {
			for (const item of order) {
				if (!this.running.has(item.request.id)) continue;
				for (let i = item.layers.length - 1; i >= 0 && overParticles(); i--) {
					const layer = item.layers[i];
					// A layer without particles, such as a shader ring, frees nothing.
					if (layer?.role !== role || layer.particles === 0) continue;
					item.layers.splice(i, 1);
					trimmed.add(item);
				}
			}
		};
		const evict = (over: () => boolean) => {
			for (const item of order) {
				if (!over()) return;
				const { id } = item.request;
				if (!this.running.has(id) || hasAlways(item.layers)) continue;
				this.running.delete(id);
				trimmed.delete(item);
				if (item !== fresh) evicted.push(id);
			}
		};

		strip('secondary');
		evict(() => overParticles() || this.effects > this.caps.effects);
		strip('primary');

		// Refused or stripped bare: it draws nothing, but what others gave up still counts.
		if (fresh.layers.length === 0) this.running.delete(request.id);
		trimmed.delete(fresh);
		return {
			layers: this.running.has(request.id) ? names(fresh.layers) : [],
			trimmed: [...trimmed].map((item) => ({ id: item.request.id, layers: names(item.layers) })),
			evicted,
		};
	}
}
