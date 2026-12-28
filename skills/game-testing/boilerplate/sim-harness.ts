/**
 * Headless simulation harness. No dependencies.
 *
 * Contract:
 * - `step` is deterministic: the same state, input, `rng` and `tick` give the same
 *   next state. It takes randomness only from `rng`, never from `Math.random`,
 *   the clock or I/O. It may mutate the state it gets and return it.
 * - State is plain data that `structuredClone` can copy.
 * - Every invariant says when it applies. A tick where it does not apply is not
 *   checked and not counted. A run in which an invariant applied fewer than
 *   `minExercised` times fails: a check that never saw a real case proves nothing.
 * - The run stops at the first broken invariant and reports its tick, the seed
 *   and the inputs up to that tick. Replay with the same seed and that log.
 */

export type Rng = () => number;

export interface Invariant<S, I> {
	name: string;
	/** True when this tick holds a case the check is about. */
	applies: (prev: Readonly<S>, next: Readonly<S>, input: I) => boolean;
	/** `true` when it holds. `false` or a message when it is broken. */
	check: (prev: Readonly<S>, next: Readonly<S>, input: I) => boolean | string;
}

export interface SimOptions<S, I> {
	seed: number;
	createState: (seed: number) => S;
	step: (state: S, input: I, rng: Rng, tick: number) => S;
	invariants: ReadonlyArray<Invariant<S, I>>;
	/** A recorded log to replay, or a generator that makes one input per tick. */
	inputs: ReadonlyArray<I> | ((rng: Rng, tick: number, state: Readonly<S>) => I);
	/** Ticks to run. Required with a generator; defaults to the log length. */
	ticks?: number;
	/** Record a state hash every N ticks, and after the last tick. */
	hashEvery?: number;
	minExercised?: number;
}

export interface SimFailure {
	tick: number;
	invariant: string;
	message: string;
}

export interface SimResult<I> {
	ok: boolean;
	seed: number;
	failure: SimFailure | null;
	/** How many ticks each invariant really checked. */
	exercised: Record<string, number>;
	unexercised: string[];
	hashes: Array<{ tick: number; hash: string }>;
	inputLog: I[];
}

/** Mulberry32: a small seeded generator. Not for security. */
export function createRng(seed: number): Rng {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Text form with sorted keys, so property order does not change the hash. */
function canonical(value: unknown): string {
	if (typeof value === 'number') return Object.is(value, -0) ? '-0' : String(value);
	if (typeof value === 'bigint') return `${value}n`;
	if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'undefined';
	if (value instanceof Map) {
		const entries = [...value].map(([k, v]) => `${canonical(k)}:${canonical(v)}`);
		return `Map{${entries.sort().join(',')}}`;
	}
	if (value instanceof Set) return `Set{${[...value].map(canonical).sort().join(',')}}`;
	if (value instanceof Date) return `Date(${value.getTime()})`;
	if (value instanceof ArrayBuffer) return `Bytes[${new Uint8Array(value).join(',')}]`;
	if (value instanceof DataView) {
		return `Bytes[${new Uint8Array(value.buffer, value.byteOffset, value.byteLength).join(',')}]`;
	}
	if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
	const fields = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
	return `{${fields.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
}

/** FNV-1a, 32 bit. Good for spotting a changed state, not for security. */
export function hashState(state: unknown): string {
	const text = canonical(state);
	let hash = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
	}
	return hash.toString(16).padStart(8, '0');
}

export function runSim<S, I>(options: SimOptions<S, I>): SimResult<I> {
	const { seed, step, invariants, inputs, hashEvery, minExercised = 1 } = options;
	const ticks = options.ticks ?? (typeof inputs === 'function' ? undefined : inputs.length);
	if (ticks === undefined) throw new Error('runSim: `ticks` is required with an input generator');
	if (typeof inputs !== 'function' && ticks > inputs.length) {
		throw new Error(`runSim: ${ticks} ticks asked, the log has ${inputs.length} inputs`);
	}

	// Two streams, so that replaying a log leaves the simulation's numbers unchanged.
	const simRng = createRng(seed);
	const inputRng = createRng(seed ^ 0x9e3779b9);
	const exercised: Record<string, number> = {};
	for (const invariant of invariants) exercised[invariant.name] = 0;

	const inputLog: I[] = [];
	const hashes: Array<{ tick: number; hash: string }> = [];
	let failure: SimFailure | null = null;
	let state = options.createState(seed);

	for (let tick = 1; tick <= ticks && !failure; tick++) {
		const input =
			typeof inputs === 'function' ? inputs(inputRng, tick, state) : (inputs[tick - 1] as I);
		// Two copies: the input may point into the state or be reused by the
		// generator, and the step may mutate what it gets.
		inputLog.push(structuredClone(input));
		const stepInput = structuredClone(input);
		const prev = structuredClone(state);
		let current = 'step';
		try {
			state = step(state, stepInput, simRng, tick);
			for (const invariant of invariants) {
				current = invariant.name;
				if (!invariant.applies(prev, state, input)) continue;
				exercised[invariant.name] = (exercised[invariant.name] ?? 0) + 1;
				const outcome = invariant.check(prev, state, input);
				if (outcome !== true) {
					const message = typeof outcome === 'string' ? outcome : 'broken';
					failure = { tick, invariant: invariant.name, message };
					break;
				}
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			failure = { tick, invariant: current, message: `threw: ${message}` };
		}
		if (hashEvery && !failure && (tick % hashEvery === 0 || tick === ticks)) {
			hashes.push({ tick, hash: hashState(state) });
		}
	}

	const unexercised = invariants
		.map((invariant) => invariant.name)
		.filter((name) => (exercised[name] ?? 0) < minExercised);

	return {
		ok: !failure && unexercised.length === 0,
		seed,
		failure,
		exercised,
		unexercised,
		hashes,
		inputLog,
	};
}

/** Throws with what is needed to reproduce. Call it from a test. */
export function assertSim<I>(result: SimResult<I>): void {
	if (result.failure) {
		const { tick, invariant, message } = result.failure;
		throw new Error(`seed ${result.seed}, tick ${tick}: "${invariant}" ${message}`);
	}
	if (result.unexercised.length > 0) {
		const counts = result.unexercised.map((name) => `"${name}" ran ${result.exercised[name]}x`);
		throw new Error(`seed ${result.seed}: vacuous invariants: ${counts.join(', ')}`);
	}
}
