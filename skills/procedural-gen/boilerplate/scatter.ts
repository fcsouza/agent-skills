/**
 * Seeded Poisson-disc scatter over a chunked, unbounded plane.
 *
 * Contract:
 * - chunk(cx, cz) is a pure function of the options and (cx, cz). Load order,
 *   unloading and clear() do not change the result.
 * - No two points are closer than minDistance, also across chunk borders.
 * - density(x, z) returns 0 to 1 and must be pure. It only removes points, so
 *   changing it never moves the ones that stay.
 * - chunkSize must be at least minDistance.
 * - Only +, -, *, / and floor touch coordinates, so V8 and JavaScriptCore
 *   agree. A density function that uses Math.sin or Math.pow may not.
 *
 * How the borders work: chunks get one of four colours in a 2x2 pattern. A
 * chunk is filled around the points of its lower-colour neighbours, so
 * building one chunk may first build neighbours up to 3 chunks away. Those are
 * cached. Point sampling inside a chunk follows Bridson (2007).
 */

export interface ScatterOptions {
	worldSeed: string;
	chunkSize: number;
	minDistance: number;
	density?: (x: number, z: number) => number;
	/** Candidates per point, and random starts per chunk. */
	attempts?: number;
}

export interface ScatterPoint {
	x: number;
	z: number;
	/** Stable value in [0, 1) to pick variant, scale or rotation. */
	roll: number;
}

interface BasePoint extends ScatterPoint {
	keep: number;
}

const mulberry32 = (seed: number): (() => number) => {
	let s = seed | 0;
	return () => {
		s = (s + 0x6d2b79f5) | 0;
		let t = Math.imul(s ^ (s >>> 15), 1 | s);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
};

const hashSeed = (seed: string): number => {
	let hash = 0;
	for (let i = 0; i < seed.length; i++) {
		hash = (Math.imul(31, hash) + seed.charCodeAt(i)) | 0;
	}
	return hash >>> 0;
};

/** 0 to 3. Two touching chunks never share a colour. */
const colourOf = (cx: number, cz: number): number => (cx & 1) | ((cz & 1) << 1);

export class Scatter {
	private readonly worldSeed: string;
	private readonly size: number;
	private readonly radius: number;
	private readonly attempts: number;
	private readonly density: (x: number, z: number) => number;
	private readonly cache = new Map<string, BasePoint[]>();

	constructor(options: ScatterOptions) {
		if (!(options.minDistance > 0) || !(options.chunkSize >= options.minDistance)) {
			throw new Error('scatter needs 0 < minDistance <= chunkSize');
		}
		this.worldSeed = options.worldSeed;
		this.size = options.chunkSize;
		this.radius = options.minDistance;
		this.attempts = options.attempts ?? 30;
		this.density = options.density ?? (() => 1);
	}

	chunk(cx: number, cz: number): ScatterPoint[] {
		return this.base(cx, cz)
			.filter((p) => p.keep < this.density(p.x, p.z))
			.map(({ x, z, roll }) => ({ x, z, roll }));
	}

	/** Drops the cache. Call when the player moves far away. */
	clear(): void {
		this.cache.clear();
	}

	/** All points of a chunk before the density filter. */
	private base(cx: number, cz: number): BasePoint[] {
		const key = `${cx}:${cz}`;
		let points = this.cache.get(key);
		if (!points) {
			points = this.fill(cx, cz);
			this.cache.set(key, points);
		}
		return points;
	}

	private fill(cx: number, cz: number): BasePoint[] {
		const { size, radius, attempts } = this;
		const rng = mulberry32(hashSeed(`${this.worldSeed}:scatter:${cx}:${cz}`));
		const x0 = cx * size;
		const z0 = cz * size;
		const x1 = (cx + 1) * size;
		const z1 = (cz + 1) * size;

		// A cell this small holds at most one point.
		const cell = radius / Math.SQRT2;
		const originX = x0 - radius;
		const originZ = z0 - radius;
		const columns = Math.floor((size + 2 * radius) / cell) + 1;
		const grid = new Array<BasePoint | undefined>(columns * columns);
		const column = (v: number, origin: number): number => Math.floor((v - origin) / cell);
		const insert = (p: BasePoint): void => {
			grid[column(p.z, originZ) * columns + column(p.x, originX)] = p;
		};

		const colour = colourOf(cx, cz);
		for (let dz = -1; dz <= 1; dz++) {
			for (let dx = -1; dx <= 1; dx++) {
				if (colourOf(cx + dx, cz + dz) >= colour) continue;
				for (const p of this.base(cx + dx, cz + dz)) {
					if (p.x >= x0 - radius && p.x < x1 + radius && p.z >= z0 - radius && p.z < z1 + radius) {
						insert(p);
					}
				}
			}
		}

		const fits = (x: number, z: number): boolean => {
			if (x < x0 || x >= x1 || z < z0 || z >= z1) return false;
			const col = column(x, originX);
			const row = column(z, originZ);
			for (let r = Math.max(0, row - 2); r <= Math.min(columns - 1, row + 2); r++) {
				for (let c = Math.max(0, col - 2); c <= Math.min(columns - 1, col + 2); c++) {
					const other = grid[r * columns + c];
					if (other && (other.x - x) ** 2 + (other.z - z) ** 2 < radius * radius) return false;
				}
			}
			return true;
		};

		const points: BasePoint[] = [];
		const active: BasePoint[] = [];
		const add = (x: number, z: number): void => {
			const point = { x, z, keep: rng(), roll: rng() };
			points.push(point);
			active.push(point);
			insert(point);
		};

		// Several starts, because neighbour points can split the free area.
		for (let start = 0; start < attempts; start++) {
			const sx = x0 + rng() * size;
			const sz = z0 + rng() * size;
			if (!fits(sx, sz)) continue;
			add(sx, sz);
			while (active.length > 0) {
				const index = Math.floor(rng() * active.length);
				const from = active[index];
				let placed = false;
				for (let i = 0; i < attempts && !placed; i++) {
					// Uniform in the ring [r, 2r], by rejection to avoid sin and cos.
					let ox: number;
					let oz: number;
					let d2: number;
					do {
						ox = (rng() * 4 - 2) * radius;
						oz = (rng() * 4 - 2) * radius;
						d2 = ox * ox + oz * oz;
					} while (d2 < radius * radius || d2 > 4 * radius * radius);
					if (fits(from.x + ox, from.z + oz)) {
						add(from.x + ox, from.z + oz);
						placed = true;
					}
				}
				if (!placed) {
					active[index] = active[active.length - 1];
					active.pop();
				}
			}
		}
		return points;
	}
}
