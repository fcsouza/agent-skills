/** The example game: its rules, played headless with the harness of game-testing, and its hero file. */

import { describe, expect, test } from 'bun:test';
import { type AnimFile, validateAnim } from '../../skills/game-sprites/boilerplate/anim-types';
import { createRng, runSim } from '../../skills/game-testing/boilerplate/sim-harness';
import anim from '../../examples/hero/lia.anim.json';
import { createRobot, type Skill, SKILLS } from '../../examples/play/robot';
import { create, type Input, NOTHING, POWERS, type State, step, TUNING } from '../../examples/play/rules';

const play = (seed: number, skill: Skill, limit = 60 * 60 * 12) => {
	const robot = createRobot(skill, createRng(seed ^ 0x5bd1));
	let state = create(seed);
	while (!state.over && state.tick < limit) state = step(state, robot(state));
	return state;
};
const middle = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

const wild = (rng: () => number): Input => ({ left: rng() < 0.4, right: rng() < 0.4, strike: rng() < 0.2, parry: rng() < 0.06, power: rng() < 0.05 ? 1 + Math.floor(rng() * 5) : 0 });

describe('rules', () => {
	test.each([1, 2, 3, 4, 5, 6])('hold for random presses, seed %i', (seed) => {
		const robot = createRobot(SKILLS.expert, createRng(seed));
		const result = runSim<State, Input>({
			seed,
			createState: create,
			step: (state, input) => step(state, input),
			// Half by a robot, so the run gets far; half wild.
			inputs: (rng, tick, state) => (tick % 7 < 4 ? robot(structuredClone(state) as State) : wild(rng)),
			ticks: 9000,
			invariants: [
				{ name: 'embers are never spent twice', applies: (a, b) => a.hero.embers !== b.hero.embers, check: (_, b) => b.hero.embers >= 0 && b.hero.embers <= TUNING.embers },
				{ name: 'hearts stay in range', applies: (a, b) => a.hero.hp !== b.hero.hp, check: (a, b) => b.hero.hp <= TUNING.hearts && a.hero.hp - b.hero.hp <= 2 },
				{ name: 'a blow leaves a safe moment', applies: (_, b) => b.events.some((e) => e.kind === 'hurt'), check: (a) => a.hero.safe <= 1 },
				{ name: 'every threat warns first', applies: (_, b) => b.events.some((e) => e.kind === 'swipe' || e.kind === 'throw'), check: (a) => a.foes.some((foe) => foe.mode === 'wind' && foe.t > 20) },
				{ name: 'at most two wind up at once', applies: (_, b) => b.foes.some((foe) => foe.mode === 'wind'), check: (_, b) => b.foes.filter((foe) => foe.mode === 'wind').length <= 2 },
			],
		});
		expect(result.failure).toBeNull();
		expect(result.unexercised).toEqual([]);
	});

	test('the same seed and presses give the same game', () => {
		expect(play(9, SKILLS.average)).toEqual(play(9, SKILLS.average));
		expect(play(10, SKILLS.average).score).not.toBe(play(9, SKILLS.average).score);
	});

	test('a press during a swing is not lost', () => {
		let state = create(1);
		const press = (input: Partial<Input>) => (state = step(state, { ...NOTHING, ...input }));
		press({ strike: true });
		for (let i = 0; i < 12; i++) press({});
		press({ strike: true });
		const first = state.hero.t;
		for (let i = 0; i < 9; i++) press({});
		expect(state.hero.mode).toBe('attack');
		expect(state.hero.t).toBeLessThan(first);
	});

	/** A game with one straw man in front of her, ready to be hit. */
	const duel = () => {
		let state = create(1);
		while (!state.foes.length) state = step(state, NOTHING);
		const [foe] = state.foes;
		Object.assign(foe!, { mode: 'stun', t: -200, x: state.hero.x + 40, hp: 9, max: 9 });
		state.foes = [foe!];
		state.hero.face = 1;
		return state;
	};

	test.each(['strike', 'parry'] as const)('a %s pressed as the blow lands still comes', (what) => {
		let state = step(duel(), { ...NOTHING, strike: true });
		while (!state.freeze) state = step(state, NOTHING);
		state = step(state, { ...NOTHING, [what]: true });
		const seen = new Set<string>();
		for (let i = 0; i < 20; i++) {
			state = step(state, NOTHING);
			if (state.hero.t === 0) seen.add(state.hero.mode);
		}
		expect([...seen]).toContain(what === 'strike' ? 'attack' : 'parry');
	});

	test('a power pressed during a swing still comes', () => {
		let state = step(duel(), { ...NOTHING, strike: true });
		for (let i = 0; i < 14; i++) state = step(state, NOTHING);
		state = step(state, { ...NOTHING, power: 1 });
		expect(state.hero.embers).toBe(1);
		for (let i = 0; i < 20; i++) state = step(state, NOTHING);
		expect(state.hero.embers).toBe(0);
	});

	test('a power she cannot pay for does not push out a parry that waits', () => {
		let state = duel();
		state.hero.embers = 0;
		state = step(state, { ...NOTHING, strike: true });
		while (state.hero.t < 15) state = step(state, NOTHING);
		state = step(state, { ...NOTHING, parry: true });
		state = step(state, { ...NOTHING, power: 5 });
		for (let i = 0; i < 8; i++) state = step(state, NOTHING);
		expect(state.hero.mode).toBe('parry');
	});

	test('nothing touches a straw man that is still coming out of the ground', () => {
		let state = create(1);
		while (!state.foes.length) state = step(state, NOTHING);
		state.hero.embers = TUNING.embers;
		for (const foe of state.foes) foe.x = state.hero.x + 30;
		state = step(state, { ...NOTHING, power: 2 });
		for (let i = 0; i < 12; i++) state = step(state, NOTHING);
		expect(state.foes.map((foe) => [foe.mode, foe.hp])).toEqual([['rise', TUNING.straw.hp], ['rise', TUNING.straw.hp]]);
	});

	test('the first night takes no heart', () => {
		let state = create(4);
		while (state.night < 2 && state.tick < 2400) state = step(state, NOTHING);
		expect(state.night).toBe(1);
		expect(state.hero.hp).toBe(TUNING.hearts);
	});

	test('better play lasts longer, and nobody is stuck at the start', () => {
		const nights = (skill: Skill) => middle(Array.from({ length: 24 }, (_, seed) => play(seed + 1, skill).night));
		const [novice, average, expert] = [nights(SKILLS.novice), nights(SKILLS.average), nights(SKILLS.expert)];
		expect(novice).toBeGreaterThanOrEqual(3);
		expect(average).toBeGreaterThan(novice);
		expect(expert).toBeGreaterThan(average);
		expect(POWERS.every((power) => power.cost <= TUNING.embers)).toBe(true);
	}, 30_000);
});

test('the hero file is valid', () => {
	expect(validateAnim(anim as unknown as AnimFile)).toEqual([]);
});
