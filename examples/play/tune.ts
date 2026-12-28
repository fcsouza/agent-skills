/**
 * The robot plays many games without a screen and says where they end.
 *
 *   bun examples/play/tune.ts [games per robot]
 */

import { createRng } from '../../skills/game-testing/boilerplate/sim-harness';
import { createRobot, SKILLS } from './robot';
import { create, step } from './rules';

const games = Number(process.argv[2] ?? 100);
/** A game that never ends stops here: 15 minutes. */
const LIMIT = 60 * 60 * 15;

for (const [name, skill] of Object.entries(SKILLS)) {
	const runs = Array.from({ length: games }, (_, i) => {
		const robot = createRobot(skill, createRng(i * 77 + 5));
		let state = create(i + 1);
		while (!state.over && state.tick < LIMIT) state = step(state, robot(state));
		return { night: state.night, seconds: Math.round(state.tick / 60), score: state.score, parries: state.parries };
	});
	const at = (key: 'night' | 'seconds' | 'score' | 'parries', share: number) => runs.map((run) => run[key]).sort((a, b) => a - b)[Math.floor((games - 1) * share)];
	const spread = (key: 'night' | 'seconds') => [0.1, 0.5, 0.9].map((share) => at(key, share)).join(' / ');
	const ends = Map.groupBy(runs, (run) => run.night);
	console.log(`${name}: night ${spread('night')}, seconds ${spread('seconds')} (10% / middle / 90%), score ${at('score', 0.5)}, parries ${at('parries', 0.5)}`);
	console.log(`  ends at night ${[...ends].sort(([a], [b]) => a - b).map(([night, list]) => `${night}: ${list.length}`).join(', ')}`);
}
