import { describe, expect, test } from 'bun:test';
import { EffectBudget, type EffectRequest } from '../../skills/game-vfx/boilerplate/effect-budget';

const spark = (id: string, over: Partial<EffectRequest> = {}): EffectRequest => ({
	id,
	priority: 1,
	layers: [
		{ name: 'core', particles: 10, role: 'primary' },
		{ name: 'embers', particles: 10, role: 'secondary' },
	],
	...over,
});
const telegraph = (id: string): EffectRequest => ({
	id,
	priority: 0,
	layers: [{ name: 'area', particles: 50, role: 'always' }],
});

describe('EffectBudget', () => {
	test('drops secondary layers first, oldest first', () => {
		const budget = new EffectBudget({ particles: 30, effects: 10 });
		budget.admit(spark('a'), 0);
		const result = budget.admit(spark('b'), 1);
		expect(result.layers).toEqual(['core', 'embers']);
		expect(result.trimmed).toEqual([{ id: 'a', layers: ['core'] }]);
		expect(result.evicted).toEqual([]);
		expect(budget.particles).toBe(30);
	});

	test('then evicts the oldest of the lowest priority', () => {
		const budget = new EffectBudget({ particles: 1000, effects: 2 });
		budget.admit(spark('big', { priority: 3 }), 0);
		budget.admit(spark('old'), 1);
		expect(budget.admit(spark('new'), 2).evicted).toEqual(['old']);
		expect(budget.effects).toBe(2);
	});

	test('refuses a newcomer that ranks below everything running', () => {
		const budget = new EffectBudget({ particles: 20, effects: 10 });
		budget.admit(spark('ult', { priority: 3 }), 0);
		const result = budget.admit(spark('idle', { priority: 0 }), 1);
		expect(result).toEqual({ layers: [], trimmed: [], evicted: [] });
		expect(budget.effects).toBe(1);
	});

	test('tells what running effects gave up, also when the newcomer is refused', () => {
		const budget = new EffectBudget({ particles: 70, effects: 10 });
		budget.admit({ id: 'warn', priority: 1, layers: [{ name: 'area', particles: 50, role: 'always' }, { name: 'smoke', particles: 20, role: 'secondary' }] }, 0);
		const result = budget.admit({ id: 'new', priority: 1, layers: [{ name: 'core', particles: 30, role: 'primary' }] }, 1);
		expect(result).toEqual({ layers: [], trimmed: [{ id: 'warn', layers: ['area'] }], evicted: [] });
		expect(budget.particles).toBe(50);
	});

	test('an evicted effect is not also listed as trimmed', () => {
		const budget = new EffectBudget({ particles: 100, effects: 10 });
		budget.admit({ id: 'warn', priority: 1, layers: [{ name: 'area', particles: 30, role: 'always' }] }, 0);
		budget.admit({ id: 'old', priority: 1, layers: [{ name: 'core', particles: 10, role: 'primary' }] }, 1);
		budget.setCaps({ particles: 20, effects: 10 });
		const result = budget.admit({ id: 'new', priority: 1, layers: [{ name: 'core', particles: 5, role: 'primary' }] }, 2);
		expect(result).toMatchObject({ trimmed: [], evicted: ['old'] });
	});

	test('never drops an always layer, even over the cap', () => {
		const budget = new EffectBudget({ particles: 40, effects: 1 });
		expect(budget.admit(telegraph('t1'), 0).layers).toEqual(['area']);
		const second = budget.admit(telegraph('t2'), 1);
		expect(second.layers).toEqual(['area']);
		expect(second.evicted).toEqual([]);
		expect(budget.admit(spark('s', { priority: 9 }), 2).layers).toEqual([]);
		expect(budget.particles).toBe(100);
	});

	test('merges repeats inside the window, but never telegraphs', () => {
		const budget = new EffectBudget();
		budget.admit(spark('a', { mergeKey: 'p2:spark' }), 0);
		expect(budget.admit(spark('b', { mergeKey: 'p2:spark' }), 0.05).mergedInto).toBe('a');
		expect(budget.admit(spark('c', { mergeKey: 'p2:spark' }), 0.3).mergedInto).toBeUndefined();
		budget.admit({ ...telegraph('t1'), mergeKey: 'x' }, 1);
		expect(budget.admit({ ...telegraph('t2'), mergeKey: 'x' }, 1).layers).toEqual(['area']);
	});

	test('offscreen draws only what warns', () => {
		const budget = new EffectBudget();
		expect(budget.admit(spark('a', { offscreen: true }), 0).layers).toEqual([]);
		expect(budget.admit({ ...telegraph('t'), offscreen: true }, 0).layers).toEqual(['area']);
	});

	test('release frees the room', () => {
		const budget = new EffectBudget({ particles: 20, effects: 1 });
		budget.admit(spark('a'), 0);
		budget.release('a');
		expect(budget.particles).toBe(0);
		expect(budget.admit(spark('b'), 1).layers).toEqual(['core', 'embers']);
	});
});
