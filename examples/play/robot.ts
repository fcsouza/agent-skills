/**
 * A robot that plays by the same presses a person has. It shows the game while
 * nobody plays, drives the online demo, and played the runs that set the
 * numbers in rules.ts.
 */

import { type Input, NOTHING, POWERS, type State, TUNING } from './rules';

export interface Skill {
	/** Ticks between seeing something and pressing. */
	react: number;
	/** Share of blows it tries to parry. */
	parry: number;
	/** Share of the moments in which it does something at all. */
	focus: number;
}
export const SKILLS = {
	novice: { react: 24, parry: 0.12, focus: 0.5 },
	average: { react: 15, parry: 0.45, focus: 0.75 },
	expert: { react: 9, parry: 0.85, focus: 0.95 },
} satisfies Record<string, Skill>;

export function createRobot(skill: Skill, random: () => number) {
	/** One decision per threat, taken once. */
	const plans = new Map<string, boolean>();
	let idle = 0;
	return (s: State): Input => {
		const input = { ...NOTHING };
		const { hero, foes } = s;
		if (s.over) return input;
		const decide = (key: string) => {
			if (!plans.has(key)) plans.set(key, random() < skill.parry);
			return plans.get(key)!;
		};
		const threat = foes.find((foe) => foe.mode === 'wind' && foe.frozen <= 0 && foe.kind !== 'thrower' && foe.t > skill.react && TUNING[foe.kind].wind - foe.t < 9 && Math.abs(foe.x - hero.x) < TUNING[foe.kind].reach);
		const shot = s.shots.find((item) => !item.mine && (hero.x - item.x) * item.dir > 0 && Math.abs(hero.x - item.x) < 34 && s.tick - item.since > skill.react);
		const danger = threat ? `foe${threat.id}:${Math.floor(s.tick / 60)}` : shot ? `shot${shot.id}` : '';
		if (danger && hero.mode !== 'parry' && decide(danger)) {
			const x = threat?.x ?? shot!.x;
			input[x > hero.x ? 'right' : 'left'] = true;
			input.parry = true;
			return input;
		}
		if (idle > 0) {
			idle -= 1;
			return input;
		}
		if (random() > skill.focus && s.tick % 12 === 0) idle = Math.round(8 + random() * 22);

		const alive = foes.filter((foe) => foe.mode !== 'rise').sort((a, b) => Math.abs(a.x - hero.x) - Math.abs(b.x - hero.x));
		const target = alive[0];
		if (!target) return input;
		const close = alive.filter((foe) => Math.abs(foe.x - hero.x) < 80).length;
		const gap = target.x - hero.x;
		if (s.tick % 9 === 0 && random() < 0.6 * skill.focus) {
			const pick = hero.hp <= 2 && hero.embers >= 3 ? 5 : close >= 3 && hero.embers >= 3 ? 4 : close >= 2 && hero.embers >= 2 ? 2 : target.kind === 'boss' && hero.embers >= 2 ? 3 : hero.embers >= 5 ? (random() < 0.5 ? 1 : 3) : target.kind === 'thrower' && Math.abs(gap) > 70 && hero.embers >= 2 ? 1 : 0;
			if (pick && hero.embers >= POWERS[pick - 1]!.cost) {
				input[gap > 0 ? 'right' : 'left'] = true;
				input.power = pick;
				return input;
			}
		}
		if (Math.abs(gap) > (target.kind === 'boss' ? 62 : 50)) input[gap > 0 ? 'right' : 'left'] = true;
		else if (hero.mode !== 'attack' || hero.t > TUNING.cancel - 6) {
			input[gap > 0 ? 'right' : 'left'] = true;
			input.strike = true;
		}
		return input;
	};
}
