/**
 * The rules, with no screen, no clock and no Math.random: the same seed and the
 * same presses always give the same game. That is what lets a robot play it
 * hundreds of times (robot.ts).
 *
 * Units: pixels, ticks of 1/60 s. y is height above the path.
 */

import type { EffectEvent } from '../../skills/game-vfx/boilerplate/effect-events';
import combat from '../hero/lia.combat.json';

const SWING = combat.clips.attack;
const HIT = SWING.boxes.find((box) => box.kind === 'hit')!;

/** The numbers that were tuned, and those the screen needs too. */
export const TUNING = {
	/** The speed motion.ts measured in the drawn run, so the feet do not slide. */
	run: 3.5,
	hearts: 5,
	embers: 6,
	/** A press this many ticks early still counts (game-feel, input buffering). */
	buffer: 12,
	/** From this tick of the swing a new strike or a parry may cut it short. */
	cancel: 21,
	parry: 16,
	parryRest: 14,
	/** Safe time after a blow. */
	safe: 70,
	comboTime: 170,
	/** The strike also reaches a straw man that stands against her, this much short of the box in the file. */
	close: 14,
	/** `half`: half its width. `stand`: how near it comes. `shove`: how far a blow moves it. */
	straw: { hp: 3, speed: 1.05, wind: 40, reach: 46, rest: 58, half: 13, stand: 34, shove: 1, score: 50, stars: 1 },
	thrower: { hp: 2, speed: 0.8, wind: 46, reach: 150, rest: 96, half: 13, stand: 112, shove: 1, score: 80, stars: 1 },
	boss: { hp: 20, speed: 0.75, wind: 58, reach: 84, rest: 74, half: 26, stand: 58, shove: 0.3, score: 500, stars: 6 },
	/** Ticks: a hop, the part of it in the air, the way out of the ground, a daze. */
	hop: 34,
	air: 22,
	rise: 44,
	stun: 46,
	/** A little quicker each night, up to a cap. */
	pace: 0.035,
	paceCap: 1.5,
};

export type FoeKind = 'straw' | 'thrower' | 'boss';
export type FoeMode = 'rise' | 'walk' | 'wind' | 'rest' | 'stun';
export type HeroMode = 'idle' | 'run' | 'attack' | 'parry' | 'cast' | 'down';
export const POWERS = [
	{ name: 'Fireball', cost: 1, says: 'Flies straight and burns' },
	{ name: 'Quake', cost: 2, says: 'Hits all beside you' },
	{ name: 'Lightning', cost: 2, says: 'Finds the strongest' },
	{ name: 'Ice', cost: 3, says: 'Freezes all around' },
	{ name: 'Heal', cost: 3, says: 'Two hearts back' },
] as const;

export interface Input {
	left: boolean;
	right: boolean;
	/** True only on the tick of the press. */
	strike: boolean;
	parry: boolean;
	/** 1 to 5, or 0. */
	power: number;
}
export const NOTHING: Input = { left: false, right: false, strike: false, parry: false, power: 0 };

export interface Foe {
	id: number;
	kind: FoeKind;
	x: number;
	face: number;
	hp: number;
	max: number;
	mode: FoeMode;
	/** Ticks in this mode. */
	t: number;
	push: number;
	/** Ticks left. */
	frozen: number;
	burn: number;
	burnSince: number;
	flash: number;
	hop: number;
}
export interface Shot { id: number; x: number; dir: number; mine: boolean; fire: boolean; since: number }
interface Pending { at: number; what: 'quake' | 'bolt' | 'ice' | 'heal' | 'slam'; x: number; foe?: number }

/** What the screen and the speaker react to. The shape is the one a server sends. */
export type GameEvent = EffectEvent;

export interface State {
	seed: number;
	random: number;
	tick: number;
	night: number;
	/** Ticks until the next night begins. */
	calm: number;
	/** Ticks the bodies stand still after a blow. */
	freeze: number;
	hero: { x: number; face: number; mode: HeroMode; t: number; hp: number; embers: number; safe: number; push: number; struck: boolean; chain: number; /** The last press, until it can be done: a power by its number. */ want: 'strike' | 'parry' | number | ''; wantFor: number };
	foes: Foe[];
	shots: Shot[];
	drops: Array<{ x: number; up: number; t: number }>;
	pending: Pending[];
	score: number;
	combo: number;
	comboFor: number;
	kills: number;
	parries: number;
	over: number;
	nextId: number;
	/** Made in this tick. */
	events: GameEvent[];
}

export function create(seed: number): State {
	return {
		seed, random: seed >>> 0, tick: 0, night: 0, calm: 50, freeze: 0,
		hero: { x: 0, face: 1, mode: 'idle', t: 0, hp: TUNING.hearts, embers: 1, safe: 0, push: 0, struck: false, chain: 0, want: '', wantFor: 0 },
		foes: [], shots: [], drops: [], pending: [], score: 0, combo: 0, comboFor: 0, kills: 0, parries: 0, over: 0, nextId: 1, events: [],
	};
}

/** Mulberry32, with its state kept in the game's state. */
function random(s: State): number {
	s.random = (s.random + 0x6d2b79f5) >>> 0;
	let t = s.random;
	t = Math.imul(t ^ (t >>> 15), t | 1);
	t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * Who comes in a night. The first five are written by hand: learn to strike,
 * then two at once, then one that throws, a breather, a boss. After that a
 * budget grows and every third night is a rest (level-design, sawtooth).
 */
function nightOf(s: State, night: number): FoeKind[] {
	const written: FoeKind[][] = [['straw', 'straw'], ['straw', 'straw', 'straw'], ['straw', 'thrower', 'straw', 'straw'], ['straw', 'straw', 'straw'], ['boss']];
	const first = written[night - 1];
	if (first) return first;
	if (night % 5 === 0) return ['boss', ...Array.from({ length: Math.min(4, (night / 5 - 1) * 2) }, (_, i) => (i % 2 ? 'thrower' : 'straw') as FoeKind)];
	let budget = 3 + night * 0.6 - (night % 3 === 0 ? 2.5 : 0);
	const list: FoeKind[] = [];
	while (budget >= 1 && list.length < 10) {
		const thrower = budget >= 1.5 && random(s) < 0.35;
		list.push(thrower ? 'thrower' : 'straw');
		budget -= thrower ? 1.5 : 1;
	}
	return list;
}

/** Ticks between one straw man and the next, so they come as a line, not a wall. */
const STAGGER = 26;

const paceOf = (s: State) => Math.min(TUNING.paceCap, 1 + TUNING.pace * Math.max(0, s.night - 1));

const say = (s: State, kind: string, x: number, y = 0, dir = 1, more: Partial<GameEvent> = {}) =>
	s.events.push({ id: `${s.tick}:${s.nextId++}`, kind, tick: s.tick, seed: (Math.imul(s.seed, 31) + s.nextId * 7919) >>> 0, pos: { x, y }, dir: { x: dir, y: 0 }, sourceId: 'game', ...more });

const stop = (s: State, ticks: number) => {
	s.freeze = Math.max(s.freeze, ticks);
};

// ---- blows on the straw men

const hurt = (s: State, foe: Foe, amount: number, from: number, shove: number) => {
	if (foe.hp <= 0) return;
	foe.hp -= amount;
	foe.flash = 5;
	foe.push = shove * from * TUNING[foe.kind].shove;
	s.combo += 1;
	s.comboFor = TUNING.comboTime;
	s.score += 10 * amount;
	if (foe.hp > 0) return;
	s.kills += 1;
	s.score += TUNING[foe.kind].score * Math.max(1, Math.min(9, Math.floor(s.combo / 4) + 1));
	say(s, 'poof', foe.x, 0, 1, { scale: foe.kind === 'boss' ? 2 : 1 });
	for (let i = 0; i < TUNING[foe.kind].stars; i++) s.drops.push({ x: foe.x + (i - 2) * (i ? 9 : 0), up: 30, t: -i * 4 });
};
/** Who can be hit: not while it comes out of the ground. */
const standing = (s: State) => s.foes.filter((foe) => foe.hp > 0 && foe.mode !== 'rise');
const near = (s: State, x: number, reach: number) => standing(s).filter((foe) => Math.abs(foe.x - x) <= reach + TUNING[foe.kind].half);

// ---- blows on the hero

const wound = (s: State, x: number): 'parried' | 'missed' | 'hit' => {
	const { hero } = s;
	if (hero.mode === 'parry' && hero.t <= TUNING.parry && (x - hero.x) * hero.face >= -10) return 'parried';
	if (hero.safe > 0 || hero.mode === 'down') return 'missed';
	const from = Math.sign(hero.x - x) || 1;
	// The first night teaches: its blows push, and cost nothing.
	if (s.night > 1) hero.hp -= 1;
	hero.safe = TUNING.safe;
	hero.push = 4 * from;
	s.combo = 0;
	say(s, 'hurt', hero.x, 56, from);
	stop(s, 6);
	if (hero.hp <= 0) {
		hero.mode = 'down';
		hero.t = 0;
		s.over = 1;
		say(s, 'poof', hero.x);
	} else Object.assign(hero, { mode: 'idle', t: 0, want: '' });
	return 'hit';
};
const deflect = (s: State, x: number) => {
	const { hero } = s;
	s.parries += 1;
	s.score += 25;
	hero.embers = Math.min(TUNING.embers, hero.embers + 1);
	hero.t = Math.max(0, hero.t - 6);
	say(s, 'parry', hero.x + 20 * hero.face, 58, Math.sign(x - hero.x) || hero.face);
	stop(s, 8);
};

// ---- the hero

function stepHero(s: State, input: Input) {
	const { hero } = s;
	hero.t += 1;
	if (hero.safe > 0) hero.safe -= 1;
	const busy = hero.mode === 'attack' ? hero.t < TUNING.cancel : hero.mode === 'parry' ? hero.t < TUNING.parry + TUNING.parryRest : hero.mode === 'cast' ? hero.t < 16 : false;
	const way = Number(input.right) - Number(input.left);
	if (!busy && hero.want) {
		if (way) hero.face = way;
		const { want } = hero;
		hero.want = '';
		hero.wantFor = 0;
		if (want === 'strike') {
			Object.assign(hero, { mode: 'attack', t: 0, struck: false });
			// Sent ahead: the slash lands at its tick 4, the blow at tick 12.
			say(s, 'slash', hero.x + 18 * hero.face, 60, hero.face, { tick: s.tick + HIT.from - 4 });
		} else if (want === 'parry') Object.assign(hero, { mode: 'parry', t: 0 });
		else {
			hero.embers -= POWERS[want - 1]!.cost;
			Object.assign(hero, { mode: 'cast', t: 0 });
			cast(s, want);
		}
	} else if (!busy || (hero.mode === 'attack' && hero.t >= SWING.length)) {
		if (hero.mode !== 'attack' || way || hero.t >= SWING.length) {
			if (way) hero.face = way;
			const mode = way ? 'run' : 'idle';
			if (hero.mode !== mode) Object.assign(hero, { mode, t: 0 });
			hero.x += way * TUNING.run;
		}
	}
	hero.x += hero.push;
	hero.push = Math.abs(hero.push) < 0.2 ? 0 : hero.push * 0.82;

	if (hero.mode === 'attack' && !hero.struck && hero.t >= HIT.from) {
		hero.struck = true;
		const [from, to] = [HIT.x - TUNING.close, HIT.x + HIT.w].map((x) => x * hero.face).sort((a, b) => a - b) as [number, number];
		const struck = near(s, hero.x + (from + to) / 2, (to - from) / 2);
		if (struck.length) {
			hero.chain = (hero.chain + 1) % 3;
			const strong = hero.chain === 0;
			for (const foe of struck) {
				say(s, strong ? 'crit' : 'hit', foe.x - 8 * hero.face, 58, hero.face);
				hurt(s, foe, strong ? 2 : 1, hero.face, strong ? 6 : 3);
				// A blow breaks a wind-up, but not a boss's.
				if (foe.kind !== 'boss' && foe.mode === 'wind') Object.assign(foe, { mode: 'stun', t: 0 });
			}
			stop(s, strong ? 9 : 4);
		}
		const shot = s.shots.find((item) => !item.mine && Math.abs(item.x - (hero.x + 34 * hero.face)) < 30);
		if (shot) Object.assign(shot, { mine: true, dir: hero.face });
	}
}

function cast(s: State, which: number) {
	const { hero } = s;
	if (which === 1) {
		s.shots.push({ id: s.nextId++, x: hero.x + 34 * hero.face, dir: hero.face, mine: true, fire: true, since: s.tick });
		say(s, 'fire', hero.x + 30 * hero.face, 56, hero.face);
	} else if (which === 2) {
		s.pending.push({ at: s.tick + 4, what: 'quake', x: hero.x });
		say(s, 'quake', hero.x);
	} else if (which === 3) {
		const target = standing(s).filter((foe) => Math.abs(foe.x - hero.x) < 260).sort((a, b) => b.hp - a.hp || Math.abs(a.x - hero.x) - Math.abs(b.x - hero.x))[0];
		const x = target?.x ?? hero.x + 80 * hero.face;
		s.pending.push({ at: s.tick + 5, what: 'bolt', x, foe: target?.id });
		say(s, 'bolt', x);
	} else if (which === 4) {
		s.pending.push({ at: s.tick + 20, what: 'ice', x: hero.x });
		say(s, 'ice', hero.x);
	} else {
		s.pending.push({ at: s.tick + 8, what: 'heal', x: hero.x });
		say(s, 'heal', hero.x);
	}
}

/** Powers and slams land a few ticks after they begin. */
function stepPending(s: State) {
	const { hero } = s;
	const due = s.pending.filter((item) => item.at <= s.tick);
	s.pending = s.pending.filter((item) => item.at > s.tick);
	for (const { what, x, foe: id } of due) {
		if (what === 'quake') {
			for (const foe of near(s, x, 78)) {
				hurt(s, foe, 3, Math.sign(foe.x - x) || 1, 7);
				if (foe.kind !== 'boss') Object.assign(foe, { mode: 'stun', t: 0 });
			}
			stop(s, 6);
		} else if (what === 'bolt') {
			for (const foe of near(s, x, 16)) hurt(s, foe, foe.id === id ? 5 : 2, 0, 0);
			stop(s, 6);
		} else if (what === 'ice') {
			for (const foe of near(s, x, 104)) {
				hurt(s, foe, 1, 0, 0);
				foe.frozen = foe.kind === 'boss' ? 90 : 190;
			}
			stop(s, 3);
		} else if (what === 'heal') hero.hp = Math.min(TUNING.hearts, hero.hp + 2);
		else {
			const boss = s.foes.find((foe) => foe.id === id);
			if (!boss || boss.hp <= 0) continue;
			say(s, 'slam', x);
			stop(s, 4);
			if (Math.abs(hero.x - x) < TUNING.boss.reach && wound(s, x) === 'parried') {
				deflect(s, x);
				Object.assign(boss, { mode: 'stun', t: -50 });
			}
		}
	}
}

// ---- the straw men

function stepFoes(s: State) {
	const { hero } = s;
	const pace = paceOf(s);
	for (const foe of s.foes) {
		if (foe.hp <= 0) continue;
		const rules = TUNING[foe.kind];
		if (foe.flash > 0) foe.flash -= 1;
		foe.x += foe.push;
		foe.push = Math.abs(foe.push) < 0.2 ? 0 : foe.push * 0.84;
		if (foe.burn > 0 && --foe.burn % 45 === 0) hurt(s, foe, 1, 0, 0);
		if (foe.hp <= 0) continue;
		if (foe.frozen > 0) {
			foe.frozen -= 1;
			continue;
		}
		foe.t += foe.mode === 'wind' || foe.mode === 'rest' ? pace : 1;
		const gap = hero.x - foe.x;
		if (foe.mode === 'rise') {
			if (foe.t >= TUNING.rise) Object.assign(foe, { mode: 'walk', t: 0 });
		} else if (foe.mode === 'stun') {
			if (foe.t >= TUNING.stun) Object.assign(foe, { mode: 'walk', t: 0 });
		} else if (foe.mode === 'walk') {
			foe.face = Math.sign(gap) || 1;
			const reach = foe.kind === 'thrower' ? rules.reach : rules.stand + 8;
			// It moves in hops, and only while it is in the air.
			foe.hop = (foe.hop + pace) % TUNING.hop;
			const go = Math.abs(gap) > rules.stand ? 1 : foe.kind === 'thrower' && Math.abs(gap) < 74 ? -0.8 : 0;
			if (foe.hop < TUNING.air) foe.x += foe.face * go * rules.speed * pace * 1.55;
			// Never more than two at once: the others wait their turn.
			const winding = s.foes.filter((other) => other.mode === 'wind').length;
			if (Math.abs(gap) <= reach && foe.t > 24 && foe.hop >= TUNING.air && winding < 2) {
				Object.assign(foe, { mode: 'wind', t: 0 });
				say(s, 'warn', foe.x, foe.kind === 'boss' ? 150 : 100, foe.face);
			}
		} else if (foe.mode === 'wind') {
			if (foe.t < rules.wind) continue;
			Object.assign(foe, { mode: 'rest', t: 0 });
			if (foe.kind === 'thrower') {
				s.shots.push({ id: s.nextId++, x: foe.x + 22 * foe.face, dir: foe.face, mine: false, fire: false, since: s.tick });
				say(s, 'throw', foe.x, 56, foe.face);
			} else if (foe.kind === 'boss') s.pending.push({ at: s.tick + 1, what: 'slam', x: foe.x, foe: foe.id });
			else {
				say(s, 'swipe', foe.x, 56, foe.face);
				if (gap * foe.face > -14 && Math.abs(gap) <= rules.reach && wound(s, foe.x) === 'parried') {
					deflect(s, foe.x);
					foe.push = -5 * foe.face;
					Object.assign(foe, { mode: 'stun', t: -30 });
				}
			}
		} else if (foe.t >= rules.rest) Object.assign(foe, { mode: 'walk', t: 0 });
	}
}

/** They do not stand in one another. */
function stepApart(s: State) {
	const all = standing(s);
	for (const [i, a] of all.entries()) {
		for (const b of all.slice(i + 1)) {
			const room = a.kind === 'boss' || b.kind === 'boss' ? 44 : 26;
			const gap = b.x - a.x;
			if (Math.abs(gap) >= room) continue;
			const move = ((room - Math.abs(gap)) / 2) * 0.2 * (Math.sign(gap) || 1);
			a.x -= move;
			b.x += move;
		}
	}
}

// ---- shots, stars and nights

function stepShots(s: State) {
	const { hero } = s;
	const pace = paceOf(s);
	for (const shot of [...s.shots]) {
		shot.x += shot.dir * (shot.fire ? 5.5 : shot.mine ? 5 : 2.5 * Math.min(1.3, pace));
		const drop = () => (s.shots = s.shots.filter((other) => other !== shot));
		if (Math.abs(shot.x - hero.x) > 420) drop();
		else if (shot.mine) {
			const foe = near(s, shot.x, 6)[0];
			if (!foe) continue;
			drop();
			if (shot.fire) {
				say(s, 'boom', foe.x, 0, shot.dir);
				for (const other of near(s, foe.x, 34)) {
					hurt(s, other, 2, shot.dir, 4);
					Object.assign(other, { burn: 136, burnSince: s.tick });
				}
				stop(s, 4);
			} else {
				say(s, 'hit', foe.x, 56, shot.dir);
				hurt(s, foe, 3, shot.dir, 5);
				stop(s, 4);
			}
		} else if (Math.abs(shot.x - hero.x) < 15) {
			const end = wound(s, shot.x - shot.dir * 20);
			if (end === 'parried') {
				deflect(s, shot.x);
				Object.assign(shot, { mine: true, dir: -shot.dir });
			} else if (end === 'hit') drop();
		}
	}
}

function stepDrops(s: State) {
	const { hero } = s;
	for (const item of [...s.drops]) {
		item.t += 1;
		if (item.t < 0) continue;
		if (item.t < 26) item.up += item.t < 13 ? 1.4 : -0.7;
		else {
			// Then it flies to her: nobody should have to tidy up in a fight.
			item.x += (hero.x - item.x) * 0.16;
			item.up += (52 - item.up) * 0.16;
		}
		if (item.t < 26 || Math.abs(item.x - hero.x) > 9) continue;
		s.drops = s.drops.filter((other) => other !== item);
		hero.embers = Math.min(TUNING.embers, hero.embers + 1);
		say(s, 'ember', hero.x, 54);
	}
}

function stepNight(s: State) {
	const { hero } = s;
	s.foes = s.foes.filter((foe) => foe.hp > 0);
	if (s.foes.length === 0 && s.calm === 0) {
		s.calm = s.night % 5 === 0 ? 150 : 84;
		if (s.night) {
			s.score += 100 * s.night;
			// A little back each morning, so one bad night does not end the run.
			hero.hp = Math.min(TUNING.hearts, hero.hp + 1);
			say(s, 'dawn', hero.x);
		}
	}
	if (s.calm > 0 && --s.calm === 0) {
		s.night += 1;
		say(s, 'night', hero.x);
		for (const [i, kind] of nightOf(s, s.night).entries()) {
			const side = i % 2 ? -hero.face : hero.face;
			const x = hero.x + side * (118 + Math.floor(i / 2) * 40 + random(s) * 16);
			const hp = kind === 'boss' ? TUNING.boss.hp + (s.night / 5 - 1) * 8 : TUNING[kind].hp + Math.floor(s.night / 7);
			s.foes.push({ id: s.nextId++, kind, x, face: -side, hp, max: hp, mode: 'rise', t: -i * STAGGER, push: 0, frozen: 0, burn: 0, burnSince: 0, flash: 0, hop: Math.floor(random(s) * TUNING.hop) });
			say(s, 'rise', x, 0, 1, { tick: s.tick + i * STAGGER, scale: kind === 'boss' ? 2 : 1 });
		}
	}
}

/** One tick. It changes the state it gets, and returns it. */
export function step(s: State, input: Input): State {
	s.tick += 1;
	s.events = [];
	const { hero } = s;
	if (s.over) {
		s.over += 1;
		hero.t += 1;
		return s;
	}
	// A press during a freeze, or late in a swing, waits for its turn. A freeze does not use up the wait.
	// A power she cannot pay for is no press at all, so it does not push out a parry that waits.
	const power = hero.embers >= (POWERS[input.power - 1]?.cost ?? Infinity) ? input.power : 0;
	if (input.strike || input.parry || power) {
		hero.want = input.parry ? 'parry' : input.strike ? 'strike' : power;
		hero.wantFor = TUNING.buffer;
	} else if (s.freeze === 0 && hero.wantFor > 0 && --hero.wantFor === 0) hero.want = '';

	if (s.freeze > 0) {
		s.freeze -= 1;
		for (const item of s.pending) item.at += 1;
		return s;
	}

	stepHero(s, input);
	stepPending(s);
	stepFoes(s);
	stepApart(s);
	stepShots(s);
	stepDrops(s);
	if (s.comboFor > 0 && --s.comboFor === 0) s.combo = 0;
	stepNight(s);
	return s;
}
