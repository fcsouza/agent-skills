/**
 * Fixed-tick 2D platformer movement: coyote time, jump buffer, variable jump,
 * apex gravity, fast fall, acceleration and terminal speed.
 *
 * Contract:
 * - Pure and deterministic. No clock, no randomness, no rendering. The client
 *   predicts with the same `stepMotion` the server runs.
 * - One call is one simulation tick. Forgiveness windows are counted in ticks.
 * - y is up. Flip it when you draw on a canvas.
 * - `jumpPressed` is true on exactly one tick per press; latch it in the input
 *   layer so a tap shorter than a tick is not lost.
 * - `collide` owns the level. It receives the proposed state and returns the
 *   resolved one, with `grounded` set. It must not report ground while the
 *   body moves up. A spring sets `vy` and `rising: false`, or a released
 *   button cuts its push.
 *
 * The defaults in `EXAMPLE_CONFIG` are starting values to tune by playtest.
 */

export interface MotionConfig {
	/** Simulation ticks per second. */
	tickRate: number;
	/** Height of a full jump, in world units. */
	jumpHeight: number;
	/** Seconds to the apex under rising gravity, before apex hang adds time. */
	timeToApex: number;
	/** Height still gained after an early release. A tap also rises while held. */
	minJumpHeight: number;
	/** Gravity multiplier while falling. */
	fallGravityScale: number;
	/** While jump is held and |vy| is under this speed, apex gravity applies. 0 turns it off. */
	apexSpeed: number;
	/** Gravity multiplier at the apex, in (0, 1]. */
	apexGravityScale: number;
	maxFallSpeed: number;
	fastFallSpeed: number;
	fastFallGravityScale: number;
	maxRunSpeed: number;
	/** Units per second squared. */
	groundAccel: number;
	groundDecel: number;
	airAccel: number;
	airDecel: number;
	/** Deceleration above `maxRunSpeed` while the stick still points that way. */
	overSpeedDecel: number;
	/** Seconds after leaving ground during which a jump still works. */
	coyoteTime: number;
	/** Seconds a jump press is remembered before landing. */
	jumpBufferTime: number;
}

export interface MotionTuning extends MotionConfig {
	dt: number;
	gravity: number;
	jumpVelocity: number;
	cutVelocity: number;
	coyoteTicks: number;
	bufferTicks: number;
}

export interface MotionState {
	x: number;
	y: number;
	vx: number;
	vy: number;
	grounded: boolean;
	coyoteLeft: number;
	bufferLeft: number;
	/** True from take-off until landing. A walk off a ledge does not set it. */
	jumping: boolean;
	/** True from take-off until the body stops rising. Only then can a release cut the jump. */
	rising: boolean;
}

export interface MotionInput {
	/** Horizontal stick or keys, -1 to 1. */
	moveX: number;
	jumpPressed: boolean;
	jumpHeld: boolean;
	down: boolean;
}

export type Collide = (previous: MotionState, proposed: MotionState) => MotionState;

export const EXAMPLE_CONFIG: MotionConfig = {
	tickRate: 60,
	jumpHeight: 3,
	timeToApex: 0.35,
	minJumpHeight: 0.75,
	fallGravityScale: 1.6,
	apexSpeed: 2,
	apexGravityScale: 0.5,
	maxFallSpeed: 20,
	fastFallSpeed: 30,
	fastFallGravityScale: 2,
	maxRunSpeed: 8,
	groundAccel: 90,
	groundDecel: 110,
	airAccel: 55,
	airDecel: 30,
	overSpeedDecel: 25,
	coyoteTime: 0.1,
	jumpBufferTime: 0.1,
};

/**
 * Turn human units into gravity and launch speed.
 * Without apex hang: g = 2h / t^2 and v0 = 2h / t.
 * With it, gravity below `apexSpeed` is weaker, so v0 is lowered to keep the
 * full jump at `jumpHeight`. Hang adds air time, not height.
 */
export function createTuning(config: MotionConfig): MotionTuning {
	const { tickRate, jumpHeight, timeToApex, apexSpeed, apexGravityScale } = config;
	if (tickRate <= 0 || jumpHeight <= 0 || timeToApex <= 0) {
		throw new RangeError('tickRate, jumpHeight and timeToApex must be positive');
	}
	if (apexGravityScale <= 0 || apexGravityScale > 1) {
		throw new RangeError('apexGravityScale must be in (0, 1]');
	}
	const gravity = (2 * jumpHeight) / (timeToApex * timeToApex);
	const hangHeight = (apexSpeed * apexSpeed) / (2 * gravity * apexGravityScale);
	if (hangHeight >= jumpHeight) {
		throw new RangeError('apexSpeed is too high for this jump height');
	}
	const jumpVelocity = Math.sqrt(2 * gravity * (jumpHeight - hangHeight) + apexSpeed * apexSpeed);
	return {
		...config,
		dt: 1 / tickRate,
		gravity,
		jumpVelocity,
		cutVelocity: Math.min(jumpVelocity, Math.sqrt(2 * gravity * config.minJumpHeight)),
		coyoteTicks: Math.round(config.coyoteTime * tickRate),
		bufferTicks: Math.round(config.jumpBufferTime * tickRate),
	};
}

export function initialMotionState(x = 0, y = 0): MotionState {
	return { x, y, vx: 0, vy: 0, grounded: true, coyoteLeft: 0, bufferLeft: 0, jumping: false, rising: false };
}

function approach(value: number, target: number, maxDelta: number): number {
	return value < target
		? Math.min(value + maxDelta, target)
		: Math.max(value - maxDelta, target);
}

function runSpeed(vx: number, moveX: number, grounded: boolean, t: MotionTuning): number {
	// A NaN from the wire would stay in the state for good.
	const stick = Number.isFinite(moveX) ? Math.max(-1, Math.min(1, moveX)) : 0;
	const target = stick * t.maxRunSpeed;
	let rate: number;
	if (stick !== 0 && Math.sign(stick) === Math.sign(vx) && Math.abs(vx) > t.maxRunSpeed) {
		// Momentum from a boost or a platform bleeds off slowly instead of snapping.
		rate = t.overSpeedDecel;
	} else if (stick !== 0 && (vx === 0 || Math.sign(vx) === Math.sign(stick)) && Math.abs(vx) < Math.abs(target)) {
		rate = grounded ? t.groundAccel : t.airAccel;
	} else {
		rate = grounded ? t.groundDecel : t.airDecel;
	}
	return approach(vx, target, rate * t.dt);
}

/** Advance one tick. Never mutates `state`. */
export function stepMotion(
	state: MotionState,
	input: MotionInput,
	t: MotionTuning,
	collide: Collide,
): MotionState {
	const { grounded } = state;
	let coyoteLeft = grounded ? t.coyoteTicks : state.coyoteLeft;
	let bufferLeft = input.jumpPressed ? t.bufferTicks + 1 : state.bufferLeft;
	let jumping = !grounded && state.jumping;
	let rising = !grounded && state.rising;
	let vy = grounded ? Math.max(0, state.vy) : state.vy;
	let onGround = grounded;

	if (bufferLeft > 0 && (grounded || coyoteLeft > 0)) {
		vy = t.jumpVelocity;
		jumping = true;
		rising = true;
		onGround = false;
		coyoteLeft = 0;
		bufferLeft = 0;
	} else {
		if (!grounded && coyoteLeft > 0) coyoteLeft -= 1;
		if (bufferLeft > 0) bufferLeft -= 1;
	}

	// Jump cut: letting go while rising lowers the launch to the tap height.
	if (rising && !input.jumpHeld) vy = Math.min(vy, t.cutVelocity);

	const vyBefore = vy;
	if (!onGround) {
		const fastFall = input.down && vy <= 0;
		let scale = vy > 0 ? 1 : t.fallGravityScale;
		if (fastFall) scale = t.fastFallGravityScale;
		else if (jumping && input.jumpHeld && Math.abs(vy) < t.apexSpeed) scale = t.apexGravityScale;
		const limit = fastFall ? t.fastFallSpeed : t.maxFallSpeed;
		const next = vy - t.gravity * scale * t.dt;
		if (next >= -limit) vy = next;
		// Already over the limit (fast fall released): ease back to it.
		else vy = vy < -limit ? Math.min(vy + t.gravity * t.dt, -limit) : -limit;
	}

	// A spring that pushes the body up later is not part of this jump.
	if (vy <= 0) rising = false;

	const vx = runSpeed(state.vx, input.moveX, onGround, t);
	return collide(state, {
		x: state.x + vx * t.dt,
		// Average of old and new speed: exact for constant gravity.
		y: state.y + ((vyBefore + vy) / 2) * t.dt,
		vx,
		vy,
		grounded: onGround,
		coyoteLeft,
		bufferLeft,
		jumping,
		rising,
	});
}
