import { describe, expect, test } from 'bun:test';
import {
	type EffectEvent,
	EffectTimeline,
	loopEffects,
	parseEffectEvent,
} from '../../skills/game-vfx/boilerplate/effect-events';
import { effectSeed, hashSeed, rngStream } from '../../skills/game-vfx/boilerplate/seeded-rng';

const event = (over: Partial<EffectEvent> = {}): EffectEvent => ({
	id: 'e1',
	kind: 'slash',
	tick: 100,
	seed: 7,
	pos: { x: 1, y: 2 },
	dir: { x: 1, y: 0 },
	sourceId: 'p1',
	...over,
});
const timeline = () => new EffectTimeline({ tickRate: 20, durationSeconds: () => 0.5 });

describe('EffectTimeline', () => {
	test('queues the future, then ages from the render tick', () => {
		const t = timeline();
		expect(t.receive(event())).toBe('added');
		expect(t.frame(99.5, 0).live).toEqual([]);
		const first = t.frame(100, 0);
		expect(first.started).toHaveLength(1);
		expect(first.live[0]?.ageSeconds).toBe(0);
		expect(t.frame(105, 0).live[0]?.ageSeconds).toBeCloseTo(0.25);
		expect(t.frame(105, 0).started).toEqual([]);
		expect(t.frame(110, 0).live).toEqual([]);
	});

	test('starts late at the right age, without a stinger past 0.2 s', () => {
		const soon = timeline();
		soon.receive(event());
		expect(soon.frame(102, 0).started[0]?.stinger).toBe(true);
		const late = timeline();
		late.receive(event());
		const frame = late.frame(106, 0);
		expect(frame.started[0]?.stinger).toBe(false);
		expect(frame.live[0]?.ageSeconds).toBeCloseTo(0.3);
	});

	test('skips the expired and reports it once', () => {
		const t = timeline();
		t.receive(event());
		const frame = t.frame(200, 0);
		expect(frame.live).toEqual([]);
		expect(frame.missed.map((e) => e.id)).toEqual(['e1']);
		expect(t.frame(201, 0).missed).toEqual([]);
	});

	test('a resend after the end is a duplicate, and an unknown kind does not stay', () => {
		const t = timeline();
		t.receive(event());
		t.frame(101, 0);
		t.frame(150, 0);
		expect(t.receive(event())).toBe('duplicate');
		const odd = new EffectTimeline({ tickRate: 20, durationSeconds: () => undefined as never });
		odd.receive(event());
		expect(odd.frame(100, 0)).toMatchObject({ live: [], missed: [{ id: 'e1' }] });
	});

	test('a backlog after a hidden tab plays only what is still alive', () => {
		const t = timeline();
		for (let i = 0; i < 100; i++) t.receive(event({ id: `e${i}`, tick: 100 + i }));
		const frame = t.frame(199, 0);
		expect(frame.missed).toHaveLength(90);
		expect(frame.live).toHaveLength(10);
	});

	test('drops a resend', () => {
		const t = timeline();
		t.receive(event());
		t.frame(101, 0);
		expect(t.receive(event())).toBe('duplicate');
		expect(t.frame(101, 0).live).toHaveLength(1);
	});

	test('a prediction is adopted on echo and keeps its local clock', () => {
		const t = timeline();
		const key = t.predict(event({ id: 'local', sequence: 4 }), 1000);
		expect(t.frame(0, 1100).live[0]?.ageSeconds).toBeCloseTo(0.1);
		expect(t.receive(event({ id: 'server', sequence: 4 }))).toBe('adopted');
		t.acknowledge('p1', 4, 1150);
		const frame = t.frame(100, 1200);
		expect(frame.live).toHaveLength(1);
		expect(frame.live[0]).toMatchObject({ key, opacity: 1 });
		expect(frame.live[0]?.ageSeconds).toBeCloseTo(0.2);
		expect(frame.started).toEqual([]);
	});

	test('an echo after the predicted effect ended does not replay it', () => {
		const t = timeline();
		t.predict(event({ sequence: 4 }), 0);
		t.frame(0, 0);
		t.frame(0, 900);
		expect(t.receive(event({ id: 'server', sequence: 4 }))).toBe('adopted');
		expect(t.frame(100, 950).live).toEqual([]);
	});

	test('a refused prediction fades out instead of popping', () => {
		for (const refuse of [
			(t: EffectTimeline) => t.reject('p1', 4, 100),
			(t: EffectTimeline) => t.acknowledge('p1', 4, 100),
		]) {
			const t = timeline();
			t.predict(event({ sequence: 4 }), 0);
			t.frame(0, 0);
			refuse(t);
			expect(t.frame(0, 150).live[0]?.opacity).toBeCloseTo(0.5);
			expect(t.frame(0, 210).live).toEqual([]);
		}
	});

	test('an acknowledgement below the prediction leaves it alone', () => {
		const t = timeline();
		t.predict(event({ sequence: 4 }), 0);
		t.acknowledge('p1', 3, 100);
		t.acknowledge('p2', 9, 100);
		expect(t.frame(0, 200).live[0]?.opacity).toBe(1);
	});

	test('loops come from state', () => {
		const live = loopEffects([{ entityId: 'p2', kind: 'burning', sinceTick: 100 }], 160, 20);
		expect(live).toEqual([
			{ key: 'loop:p2:burning', loop: { entityId: 'p2', kind: 'burning', sinceTick: 100 }, ageSeconds: 3 },
		]);
	});

	test('parses a game_event payload and refuses a bad one', () => {
		const e = event({ sequence: 3, scale: 2 });
		expect(parseEffectEvent({ ...e })).toEqual(e);
		expect(parseEffectEvent({ ...e, tick: 'x' })).toBeNull();
		expect(parseEffectEvent({ ...e, pos: { x: 1 } })).toBeNull();
	});
});

describe('seeded rng', () => {
	test('repeats, splits by layer and matches on both sides', () => {
		const a = rngStream(9, 'sparks');
		const b = rngStream(9, 'sparks');
		const first = [a.next(), a.next(), a.next()];
		expect([b.next(), b.next(), b.next()]).toEqual(first);
		expect(rngStream(9, 'smoke').next()).not.toBe(first[0]);
		expect(effectSeed('p1', 4, 'slash')).toBe(hashSeed('p1', 4, 'slash'));
		expect(hashSeed('p1', 4)).not.toBe(hashSeed('p', 14));
	});
});
