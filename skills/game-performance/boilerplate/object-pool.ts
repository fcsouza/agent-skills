/**
 * A typed object pool for things that spawn and die often: bullets, particles,
 * damage numbers, message buffers.
 *
 * Contract: acquire() returns a free object, or creates one when none is free.
 * reset(item) runs on every release, so a pooled object holds no old state and
 * no references that keep others alive; initialise the rest after acquire().
 * release() throws on a second release and on an object this pool did not hand
 * out, because either one lets two owners share one object. Beyond maxIdle,
 * released objects go to dispose() and are not kept.
 *
 * prewarm(n) creates objects up front, so the first wave does not allocate.
 * The in-use set may still grow inside the engine the first time a new peak is
 * reached.
 */

export interface PoolOptions<T extends object> {
	create: () => T;
	reset?: (item: T) => void;
	/** Called for objects the pool drops: free GPU resources here. */
	dispose?: (item: T) => void;
	prewarm?: number;
	maxIdle?: number;
}

export class ObjectPool<T extends object> {
	private readonly idle: T[] = [];
	private readonly inUse = new Set<T>();
	private readonly options: PoolOptions<T>;

	constructor(options: PoolOptions<T>) {
		this.options = options;
		this.prewarm(options.prewarm ?? 0);
	}

	get idleCount(): number {
		return this.idle.length;
	}

	get inUseCount(): number {
		return this.inUse.size;
	}

	/** Create objects until `count` are idle, up to maxIdle. */
	prewarm(count: number): void {
		const target = Math.min(count, this.options.maxIdle ?? count);
		while (this.idle.length < target) {
			this.idle.push(this.options.create());
		}
	}

	acquire(): T {
		const item = this.idle.pop() ?? this.options.create();
		this.inUse.add(item);
		return item;
	}

	release(item: T): void {
		if (!this.inUse.delete(item)) {
			throw new Error('released twice, or not from this pool');
		}
		this.options.reset?.(item);
		const { maxIdle = Number.POSITIVE_INFINITY } = this.options;
		if (this.idle.length < maxIdle) this.idle.push(item);
		else this.options.dispose?.(item);
	}

	/** Dispose the idle objects, for example when a scene ends. */
	clear(): void {
		for (const item of this.idle) this.options.dispose?.(item);
		this.idle.length = 0;
	}
}
