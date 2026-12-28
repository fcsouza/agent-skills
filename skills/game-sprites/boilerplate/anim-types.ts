/**
 * The frame contract: one `<name>.anim.json` per character, prop or effect.
 * Every engine file and the server's combat file are generated from it.
 *
 * Coordinates
 * - Frame space: pixels, origin top left, y down. Every frame of a file has the
 *   same size and the same pivot. No per-frame trimming.
 * - `pivot` is the foot contact point (for an effect, its contact point). It
 *   may be fractional. `pivot.y` is the ground line.
 * - Boxes and sockets are relative to the pivot, for the clip as drawn.
 *
 * Time
 * - Whole ticks of 1/60 s, so the server and every engine agree. Use
 *   `clipMs()` for milliseconds: it rounds the running total, not each frame.
 *
 * Facing
 * - Art is drawn facing east (`e`, right). A west clip is `{ mirrorOf }` unless
 *   something on the body has a side: a weapon hand, a scar, text.
 *
 * Authority
 * - `hit` boxes and event ticks go to the server (`combat.json`). The client
 *   uses events for sound and effects only.
 */

export type Direction = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';
export type BoxKind = 'hit' | 'hurt' | 'block';

export interface Box {
	/** Index into the clip's `frames`. */
	frame: number;
	kind: BoxKind;
	/** Top-left corner, relative to the pivot. */
	x: number;
	y: number;
	w: number;
	h: number;
}

/** A point on the drawing that something attaches to. */
export interface Socket {
	x: number;
	y: number;
	/** Radians, clockwise on screen, 0 points east. */
	angle?: number;
}

export interface ClipEvent {
	/** Fires when this frame starts. */
	frame: number;
	/** For example `hit`, `step`, `cast`, `release`. */
	name: string;
}

export interface Clip {
	/** Frame names, `<name>/<clip>/<nn>`; the PNG is `<frame name>.png`. */
	frames: string[];
	/** Ticks each frame stays, one entry per frame, all 1 or more. */
	ticks: number[];
	loop: boolean;
	events?: ClipEvent[];
	boxes?: Box[];
	/** One entry per frame; null where the point is hidden. */
	sockets?: Partial<Record<SocketName, Array<Socket | null>>>;
}

export type SocketName = 'hand' | 'offHand' | 'weaponTip' | 'muzzle' | 'head' | 'chest' | 'feet';

export interface MirrorClip {
	/** Name of the clip to draw flipped around the pivot. */
	mirrorOf: string;
}

export interface AnimFile {
	version: 1;
	name: string;
	style: 'pixel' | 'hd';
	tickHz: 60;
	frame: { w: number; h: number };
	pivot: { x: number; y: number };
	/** Clip names are `<action>` or `<action>_<direction>`. */
	clips: Record<string, Clip | MirrorClip>;
	/** Set when a second image set `<frame name>.emission.png` holds additive light. */
	emission?: boolean;
	/** Set when `<frame name>.normal.png` exists for lit sprites. */
	normals?: boolean;
}

export const isMirror = (clip: Clip | MirrorClip): clip is MirrorClip => 'mirrorOf' in clip;

/** The drawn clip behind a name, and whether to flip it. Throws on a bad name or a chain. */
export function resolveClip(file: AnimFile, name: string): { clip: Clip; flip: boolean } {
	const found = file.clips[name];
	if (!found) throw new Error(`${file.name}: no clip '${name}'`);
	if (!isMirror(found)) return { clip: found, flip: false };
	const source = file.clips[found.mirrorOf];
	if (!source || isMirror(source)) {
		throw new Error(`${file.name}: '${name}' mirrors '${found.mirrorOf}', which is not a drawn clip`);
	}
	return { clip: source, flip: true };
}

/** Start of each frame in ticks, plus the total as the last entry. */
export function tickStarts(clip: Clip): number[] {
	const starts = [0];
	for (const ticks of clip.ticks) starts.push((starts.at(-1) ?? 0) + ticks);
	return starts;
}

/** Whole milliseconds per frame. The rounding error never adds up. */
export function clipMs(clip: Clip, tickHz = 60): number[] {
	const edges = tickStarts(clip).map((tick) => Math.round((tick * 1000) / tickHz));
	return clip.ticks.map((_, i) => (edges[i + 1] ?? 0) - (edges[i] ?? 0));
}

/** Frame index at an age in ticks. A one-shot stays on its last frame. */
export function frameAt(clip: Clip, ageTicks: number): number {
	const starts = tickStarts(clip);
	const total = starts.at(-1) ?? 0;
	if (total <= 0) return 0;
	const age = Math.max(0, ageTicks);
	const t = clip.loop ? age % total : Math.min(age, total - 1e-9);
	let index = 0;
	while (index < clip.ticks.length - 1 && t >= (starts[index + 1] ?? 0)) index += 1;
	return index;
}

export type Sample = { frame: string; index: number; flip: boolean; done: boolean };

/** The frame shown `ageTicks` (60 Hz) after a clip started. */
export function sampleAt(file: AnimFile, name: string, ageTicks: number): Sample {
	const { clip, flip } = resolveClip(file, name);
	const index = frameAt(clip, ageTicks);
	const done = !clip.loop && ageTicks >= (tickStarts(clip).at(-1) as number);
	return { frame: clip.frames[index] as string, index, flip, done };
}

export const flipBox = <T extends { x: number; w: number }>(box: T): T => ({ ...box, x: -(box.x + box.w) });
export const flipSocket = (socket: Socket): Socket => ({
	...socket,
	x: -socket.x,
	...(socket.angle === undefined ? {} : { angle: Math.PI - socket.angle }),
});

/**
 * One path step that is safe to write on disk: letters, digits, `_`, `-`, `.`,
 * not starting with a dot. Names come from files other people made, so a script
 * must check them before it builds a path.
 */
export const isSafeName = (name: string): boolean => /^[a-z0-9_-][a-z0-9_.-]*$/i.test(name) && name.length <= 100;

/** The same for a frame name: up to six safe steps joined by `/`. */
export const isSafeFrameName = (name: string): boolean => {
	const steps = name.split('/');
	return steps.length <= 6 && steps.every(isSafeName);
};

const BOX_KINDS = new Set<unknown>(['hit', 'hurt', 'block'] satisfies BoxKind[]);

/** Every problem found, as text. An empty list means the file is valid. The file is edited by hand, so types are checked too. */
export function validateAnim(file: AnimFile): string[] {
	const errors: string[] = [];
	if (file.version !== 1) errors.push('version is not 1');
	if (file.tickHz !== 60) errors.push('tickHz is not 60');
	if (!(file.frame.w > 0 && file.frame.h > 0)) errors.push('frame size must be positive');
	if (!Number.isFinite(file.pivot.x) || !Number.isFinite(file.pivot.y)) errors.push('pivot x and y must be numbers');
	if (Object.values(file.clips).every(isMirror)) errors.push('no drawn clip');
	if (file.pivot.x < 0 || file.pivot.x > file.frame.w || file.pivot.y < 0 || file.pivot.y > file.frame.h) {
		errors.push('pivot is outside the frame');
	}
	if (!isSafeName(file.name)) errors.push(`name '${file.name}' is not safe as a file name`);
	for (const [name, clip] of Object.entries(file.clips)) {
		if (!isSafeName(name)) errors.push(`clip name '${name}' is not safe as a file name`);
		if (isMirror(clip)) {
			const source = file.clips[clip.mirrorOf];
			if (!source || isMirror(source)) errors.push(`${name}: mirrorOf '${clip.mirrorOf}' is not a drawn clip`);
			continue;
		}
		if (!Array.isArray(clip.frames) || !Array.isArray(clip.ticks)) {
			errors.push(`${name}: frames and ticks must be lists`);
			continue;
		}
		const count = clip.frames.length;
		if (count === 0) errors.push(`${name}: no frames`);
		for (const frame of clip.frames) {
			if (!isSafeFrameName(frame)) errors.push(`${name}: frame name '${frame}' is not safe as a path`);
		}
		if (clip.ticks.length !== count) errors.push(`${name}: ${clip.ticks.length} ticks for ${count} frames`);
		if (clip.ticks.some((t) => !Number.isInteger(t) || t < 1)) errors.push(`${name}: ticks must be whole and 1 or more`);
		const inRange = (frame: number) => Number.isInteger(frame) && frame >= 0 && frame < count;
		for (const event of clip.events ?? []) {
			if (!inRange(event.frame)) errors.push(`${name}: event '${event.name}' names frame ${event.frame}`);
		}
		for (const box of clip.boxes ?? []) {
			if (!inRange(box.frame)) errors.push(`${name}: a ${box.kind} box names frame ${box.frame}`);
			if (!BOX_KINDS.has(box.kind)) errors.push(`${name}: '${box.kind}' is not a box kind (hit, hurt, block)`);
			if (![box.x, box.y, box.w, box.h].every(Number.isFinite)) errors.push(`${name}: a ${box.kind} box needs numbers for x, y, w and h`);
			if (!(box.w > 0 && box.h > 0)) errors.push(`${name}: a ${box.kind} box has no area`);
		}
		for (const [socket, points] of Object.entries(clip.sockets ?? {})) {
			if (points.length !== count) errors.push(`${name}: socket '${socket}' has ${points.length} entries for ${count} frames`);
			if (points.some((p) => p && !(Number.isFinite(p.x) && Number.isFinite(p.y)))) errors.push(`${name}: socket '${socket}' needs numbers for x and y`);
		}
	}
	return errors;
}
