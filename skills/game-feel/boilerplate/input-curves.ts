/**
 * Stick shaping and turn-rate limits as pure functions.
 *
 * Contract:
 * - Stick values are -1 to 1 per axis, as `Gamepad.axes` reports them.
 * - Apply in this order: dead zone, response curve, sensitivity, turn-rate cap.
 * - The server still validates turn rate and speed; a client-side cap is feel,
 *   not anti-cheat.
 */

export interface Stick {
	x: number;
	y: number;
}

/**
 * Radial dead zone with rescale. Below `inner` the result is zero, at `outer`
 * and beyond it has length 1, and it ramps from 0 in between, so there is no
 * jump at the edge. The direction is kept.
 */
export function radialDeadZone(stick: Stick, inner: number, outer = 1): Stick {
	const length = Math.hypot(stick.x, stick.y);
	if (length <= inner || length === 0) return { x: 0, y: 0 };
	const scaled = outer > inner ? Math.min(1, (length - inner) / (outer - inner)) : 1;
	return { x: (stick.x / length) * scaled, y: (stick.y / length) * scaled };
}

/**
 * Power curve on the stick's length, not per axis, so diagonals keep their
 * direction. 1 is linear; above 1 gives finer control near the centre.
 */
export function responseCurve(stick: Stick, exponent: number): Stick {
	const length = Math.hypot(stick.x, stick.y);
	if (length === 0) return { x: 0, y: 0 };
	const k = Math.min(1, length) ** exponent / length;
	return { x: stick.x * k, y: stick.y * k };
}

/** Shortest signed difference between two angles, in (-PI, PI]. */
export function angleDelta(from: number, to: number): number {
	const tau = Math.PI * 2;
	const d = (((to - from) % tau) + tau) % tau;
	return d > Math.PI ? d - tau : d;
}

/** Turn towards `target` by the shortest arc, at most `maxRate` radians per second. */
export function turnTowards(current: number, target: number, maxRate: number, dt: number): number {
	const delta = angleDelta(current, target);
	const step = maxRate * dt;
	return current + Math.max(-step, Math.min(step, delta));
}
