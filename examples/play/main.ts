/**
 * Lia and the straw men: a small game made with the game-dev skills.
 *
 *   bun examples/play/index.html
 *
 * This file joins the parts: rules.ts decides, view.ts draws, sound.ts plays,
 * robot.ts plays while nobody does. Here are the keys, the clock and the panel.
 */

import { create, type Input, NOTHING, POWERS, type State, step, TUNING } from './rules';
import { createRobot, SKILLS } from './robot';
import { createSound } from './sound';
import { createView } from './view';

const stage = document.querySelector<HTMLCanvasElement>('#stage')!;
/** The game fills this element, a whole page or a part of one. */
const host = stage.parentElement!;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const saved = {
	read(key: string) {
		try {
			return localStorage.getItem(`lia.${key}`);
		} catch {
			return null;
		}
	},
	write(key: string, value: string) {
		try {
			localStorage.setItem(`lia.${key}`, value);
		} catch {
			// A private window: the game works without it.
		}
	},
};

// ---- the panel, built here so that every page with a #stage gets the same one

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: Array<Node | string>) => {
	const node = Object.assign(document.createElement(tag), props);
	node.append(...children);
	return node;
};
const pixels = (rows: string[], colours: Record<string, string>) => {
	const ns = 'http://www.w3.org/2000/svg';
	const svg = document.createElementNS(ns, 'svg');
	svg.setAttribute('viewBox', `0 0 ${rows[0]!.length} ${rows.length}`);
	svg.setAttribute('aria-hidden', 'true');
	for (const [y, row] of rows.entries()) for (const [x, mark] of [...row].entries()) {
		if (!colours[mark]) continue;
		const cell = document.createElementNS(ns, 'rect');
		for (const [name, value] of Object.entries({ x, y, width: 1.02, height: 1.02, fill: colours[mark] })) cell.setAttribute(name, String(value));
		svg.append(cell);
	}
	return svg;
};
const HEART = ['.##.##.', '#oo#oo#', '#oooow#', '#ooooo#', '.#ooo#.', '..#o#..', '...#...'];
const EMBER = ['...#...', '..#o#..', '.#owo#.', '#owwwo#', '.#owo#.', '..#o#..', '...#...'];

const hearts = make('div', { className: 'row' });
const embers = make('div', { className: 'row small' });
for (let i = 0; i < TUNING.hearts; i++) hearts.append(make('i', {}, pixels(HEART, { '#': '#2a1828', o: 'var(--fill)', w: '#fff1c9' })));
for (let i = 0; i < TUNING.embers; i++) embers.append(make('i', {}, pixels(EMBER, { '#': '#2a1828', o: 'var(--fill)', w: 'var(--core)' })));
const score = make('b', { textContent: '0' });
const night = make('span');
const combo = make('div', { className: 'combo' });
const status = make('div', { className: 'status' }, make('div', {}, hearts, embers), make('div', { className: 'tally' }, score, night));
const banner = make('p', { className: 'banner', ariaLive: 'polite' });
const hint = make('p', { className: 'hint', ariaLive: 'polite' });
const boss = make('div', { className: 'boss', hidden: true }, make('span', { textContent: 'The big one' }), make('div', {}, make('i')));
const over = make('div', { className: 'over', hidden: true });
const nav = make('nav', { ariaLabel: 'Controls' });
const start = make('button', { type: 'button', className: 'start', textContent: 'Play' });
const tools = make('div', { className: 'tools' });
host.append(status, combo, boss, banner, hint, over, start, tools, nav);

// ---- settings

let calm = saved.read('calm') ? saved.read('calm') === 'yes' : still.matches;
const sound = createSound();
sound.set(saved.read('sound') !== 'off');
const tool = (label: () => string, press: () => void) => {
	const node = make('button', { type: 'button', textContent: label() });
	node.addEventListener('click', (event) => {
		press();
		node.textContent = label();
		// After a click the keys go back to the game. A press by keyboard keeps the focus here.
		if (event.detail > 0) node.blur();
	});
	tools.append(node);
};
tool(() => (sound.on ? 'Sound on' : 'Sound off'), () => {
	sound.set(!sound.on);
	sound.unlock();
	saved.write('sound', sound.on ? 'on' : 'off');
});
tool(() => (calm ? 'Shake and flashes off' : 'Shake and flashes on'), () => {
	calm = !calm;
	saved.write('calm', calm ? 'yes' : 'no');
});

// ---- keys, touch and gamepad

const held = new Set<'left' | 'right'>();
const pressed = { strike: false, parry: false, power: 0 };
const CODES: Record<string, 'left' | 'right' | 'strike' | 'parry'> = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'strike', KeyJ: 'strike', ArrowDown: 'parry', KeyS: 'parry', KeyK: 'parry' };
let seen = true;

document.addEventListener('keydown', (event) => {
	if (!seen || event.metaKey || event.ctrlKey || event.altKey) return;
	// A key pressed on a link or a field of the page around stays theirs, and Enter presses the button in focus.
	const on = event.target;
	if (on instanceof Element && nav.contains(on) && event.code === 'Enter') return;
	if (on instanceof Element && on !== document.body && !nav.contains(on) && !(on === start && event.code !== 'Space' && event.code !== 'Enter')) return;
	const does = CODES[event.code];
	const power = /^Digit[1-5]$/.test(event.code) ? Number(event.code.at(-1)) : 0;
	if (!does && !power && event.code !== 'Enter') return;
	event.preventDefault();
	if (event.repeat) return;
	if (mode !== 'play') {
		if (does === 'strike' || event.code === 'Enter' || mode === 'show') begin();
		return;
	}
	if (does === 'left' || does === 'right') held.add(does);
	else if (does) pressed[does] = true;
	else if (power) pressed.power = power;
});
document.addEventListener('keyup', (event) => {
	const does = CODES[event.code];
	if (does === 'left' || does === 'right') held.delete(does);
});
const letGo = () => held.clear();
addEventListener('blur', letGo);

const press = (name: string, key: string, className: string, down: () => void, up?: () => void) => {
	const node = make('button', { type: 'button', className }, make('kbd', { textContent: key }), make('span', { textContent: name }));
	node.addEventListener('pointerdown', (event) => {
		event.preventDefault();
		node.setPointerCapture(event.pointerId);
		if (mode === 'play') down();
	});
	for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) node.addEventListener(end, () => up?.());
	node.addEventListener('click', (event) => {
		if (mode !== 'play') begin();
		// A click without a pointer comes from the keyboard or a screen reader. It has no release, so it ends by itself.
		else if (event.detail === 0) {
			down();
			if (up) setTimeout(up, 300);
		}
	});
	nav.append(node);
	return node;
};
press('Left', '←', 'touch', () => held.add('left'), () => held.delete('left'));
press('Right', '→', 'touch', () => held.add('right'), () => held.delete('right'));
press('Parry', '↓', 'main', () => (pressed.parry = true));
press('Strike', 'Space', 'main', () => (pressed.strike = true));
const powers = POWERS.map((power, i) => {
	const node = press(power.name, String(i + 1), 'power', () => (pressed.power = i + 1));
	node.title = `${power.says}. Costs ${power.cost}`;
	node.append(make('em', { textContent: '◆'.repeat(power.cost), ariaLabel: `costs ${power.cost}` }));
	return node;
});

const pad = { strike: false, parry: false, power: 0, go: false };
const PAD_NAMES = { xbox: ['X', 'B', 'Y', 'RB', 'LT', 'RT', '↑'], sony: ['□', '○', '△', 'R1', 'L2', 'R2', '↑'] };
let padNames: string[] | undefined;
function readPad(input: Input) {
	let device: Gamepad | null | undefined;
	try {
		device = navigator.getGamepads?.().find((item) => item?.connected);
	} catch {
		// A page inside a frame may be refused the gamepad. Keys and touch still work.
	}
	if (!device) return;
	const down = (i: number) => Boolean(device.buttons[i]?.pressed);
	const x = device.axes[0] ?? 0;
	const left = x < -0.35 || down(14);
	const right = x > 0.35 || down(15);
	const now = { strike: down(2) || down(0), parry: down(1) || down(4), power: [3, 5, 6, 7, 12].findIndex(down) + 1, go: down(0) || down(9) };
	if (!padNames && (left || right || now.strike || now.parry || now.power || now.go)) showPad(/sony|054c|playstation|dual/i.test(device.id) ? PAD_NAMES.sony : PAD_NAMES.xbox);
	if (mode !== 'play') {
		if (now.go && !pad.go) begin();
	} else {
		input.left ||= left;
		input.right ||= right;
		input.strike ||= now.strike && !pad.strike;
		input.parry ||= now.parry && !pad.parry;
		if (now.power && !pad.power) input.power = now.power;
	}
	Object.assign(pad, now);
}
/** The panel names the buttons of the pad in hand. */
function showPad(names: string[]) {
	padNames = names;
	host.classList.add('pad');
	[...nav.querySelectorAll('button:not(.touch) kbd')].forEach((node, i) => (node.textContent = names[i === 0 ? 1 : i === 1 ? 0 : i]!));
}
// A pad press does not count as a gesture for sound, so any touch or key later turns it on.
for (const kind of ['pointerdown', 'keydown']) document.addEventListener(kind, () => mode === 'play' && sound.unlock());

// ---- the game's clock: a fixed step. ClientGameLoop of game-state-sync does this and predicts
// against a server; there is no server here.

const view = createView(stage, { calm: () => calm, below: () => nav.offsetHeight, tall: 226, wide: 262 });
let mode: 'show' | 'play' | 'over' = 'show';
let state: State = create(11);
let robot = createRobot(SKILLS.average, Math.random);
let best = Number(saved.read('best')) || 0;
let learned = { strike: false, parry: false, power: false };

function begin() {
	mode = 'play';
	state = create(Math.floor(Math.random() * 2 ** 31));
	view.cut();
	letGo();
	Object.assign(pressed, { strike: false, parry: false, power: 0 });
	sound.unlock();
	learned = { strike: false, parry: false, power: false };
	host.classList.add('playing');
	host.classList.remove('ended');
	over.hidden = true;
	start.hidden = true;
	say('');
	if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}
start.addEventListener('click', begin);

function end() {
	mode = 'over';
	const record = state.score > best;
	if (record) {
		best = state.score;
		saved.write('best', String(best));
	}
	const again = make('button', { type: 'button', className: 'start', textContent: 'Play again' });
	again.addEventListener('click', begin);
	over.replaceChildren(
		make('h2', { textContent: `You held out until night ${state.night}` }),
		make('p', { textContent: `${state.score.toLocaleString('en')} points, ${state.kills} straw men, ${state.parries} parries. ${record ? 'Your best so far.' : `Your best is ${best.toLocaleString('en')}.`}` }),
		again,
	);
	over.hidden = false;
	host.classList.add('ended');
	again.focus({ preventScroll: true });
}

let bannerTimer: ReturnType<typeof setTimeout> | undefined;
function say(text: string) {
	banner.textContent = text;
	banner.classList.toggle('on', Boolean(text));
	clearTimeout(bannerTimer);
	if (text) bannerTimer = setTimeout(() => banner.classList.remove('on'), 1700);
}

/** One thing at a time, when it can be done (ui-ux-game, onboarding). */
function teach() {
	const touch = !padNames && matchMedia('(pointer: coarse)').matches;
	const [strike, parry] = padNames ?? ['Space', '↓'];
	const near = state.foes.some((foe) => foe.mode !== 'rise' && Math.abs(foe.x - state.hero.x) < 80);
	const winding = state.foes.some((foe) => foe.mode === 'wind' && foe.kind === 'straw');
	let text = '';
	if (!learned.strike && state.foes.length) text = near ? (touch ? 'Press Strike' : `${strike} strikes`) : touch ? 'Hold Right to walk to it' : padNames ? 'The left stick walks' : 'The arrows walk';
	else if (!learned.parry && learned.strike && winding) text = touch ? 'It leans back: press Parry' : `It leans back: press ${parry} to parry`;
	else if (!learned.power && state.hero.embers >= 2 && state.night >= 2 && state.foes.length) text = touch || padNames ? 'Stars pay for the powers' : 'Stars pay for the powers, 1 to 5';
	if (hint.textContent !== text) hint.textContent = text;
}

const shown = { hp: -1, embers: -1, score: -1, night: -1, combo: -1, boss: -1 };
function panel() {
	const { hero } = state;
	if (shown.hp !== hero.hp) {
		shown.hp = hero.hp;
		[...hearts.children].forEach((node, i) => node.classList.toggle('empty', i >= hero.hp));
		hearts.ariaLabel = `${hero.hp} hearts`;
	}
	if (shown.embers !== hero.embers) {
		shown.embers = hero.embers;
		[...embers.children].forEach((node, i) => node.classList.toggle('empty', i >= hero.embers));
		embers.ariaLabel = `${hero.embers} stars`;
		powers.forEach((node, i) => node.classList.toggle('poor', hero.embers < POWERS[i]!.cost));
	}
	if (shown.score !== state.score) score.textContent = (shown.score = state.score).toLocaleString('en');
	if (shown.night !== state.night) {
		shown.night = state.night;
		night.textContent = state.night ? `Night ${state.night}` : 'Dusk';
	}
	if (shown.combo !== state.combo) {
		shown.combo = state.combo;
		combo.textContent = state.combo > 2 ? `${state.combo} in a row` : '';
	}
	const big = state.foes.find((foe) => foe.kind === 'boss');
	const share = big && big.mode !== 'rise' ? Math.max(0, big.hp / big.max) : -1;
	if (shown.boss !== share) {
		shown.boss = share;
		boss.hidden = share < 0;
		boss.querySelector('i')!.style.width = `${Math.max(0, share) * 100}%`;
	}
}

function tick() {
	const input: Input = { ...NOTHING };
	// Asked before the pad is read: the press that starts the game is not a strike too.
	const playing = mode === 'play';
	readPad(input);
	if (playing) {
		input.left ||= held.has('left');
		input.right ||= held.has('right');
		input.strike ||= pressed.strike;
		input.parry ||= pressed.parry;
		input.power ||= pressed.power;
		Object.assign(pressed, { strike: false, parry: false, power: 0 });
		learned.strike ||= state.kills > 0;
		learned.parry ||= state.parries > 0 || state.night > 3;
		learned.power ||= input.power > 0 && state.hero.embers > 0;
	} else if (mode === 'show') Object.assign(input, robot(state));
	state = step(state, input);
	view.receive(state.events);
	if (mode === 'show') {
		if (state.over > 150) {
			state = create(Math.floor(Math.random() * 2 ** 31));
			robot = createRobot(SKILLS.average, Math.random);
			view.cut();
		}
		return;
	}
	for (const event of state.events) {
		sound.play(event.kind, Math.max(0, (event.tick - state.tick) / 60));
		if (event.kind === 'night') say(state.night % 5 === 0 ? `Night ${state.night}. The big one is here` : `Night ${state.night}`);
		if (event.kind === 'dawn') say(state.night % 5 === 0 ? 'Morning. You beat the big one' : 'Morning. One heart back');
		if (!calm && (event.kind === 'hurt' || event.kind === 'slam')) navigator.vibrate?.(event.kind === 'slam' ? 60 : 35);
	}
	const crowd = state.foes.reduce((sum, foe) => sum + (foe.kind === 'boss' ? 4 : 1), 0);
	sound.danger(state.over ? 0 : Math.min(1, crowd / 5));
	if (mode === 'play' && state.over > 70) end();
}

let last = performance.now();
let owed = 0;
let running = true;
function frame(now: number) {
	requestAnimationFrame(frame);
	const dt = Math.min(0.1, (now - last) / 1000);
	last = now;
	if (!running) return;
	owed += dt * 60;
	while (owed >= 1) {
		tick();
		owed -= 1;
	}
	view.draw(state, state.tick + owed, dt);
	panel();
	if (mode === 'play') teach();
	else if (hint.textContent) hint.textContent = '';
}
/** Off screen or in a hidden tab everything stands still, sound too. */
const rest = () => {
	running = seen && !document.hidden;
	owed = 0;
	if (!running) letGo();
	sound.pause(!running);
};
document.addEventListener('visibilitychange', rest);
new IntersectionObserver(([entry]) => {
	const now = entry!.intersectionRatio > 0.35;
	if (now === seen) return;
	seen = now;
	rest();
}, { threshold: [0, 0.2, 0.35, 0.5] }).observe(host);

/** For the pictures in the README: a robot plays, frame by frame. */
if (new URLSearchParams(location.search).has('record')) {
	running = false;
	host.classList.add('playing', 'recording');
	state = create(5);
	robot = createRobot(SKILLS.expert, () => 0.31);
	Object.assign(window, {
		advance(ticks: number) {
			for (let i = 0; i < ticks; i++) {
				state = step(state, robot(state));
				view.receive(state.events);
			}
			view.draw(state, state.tick, ticks / 60);
			panel();
			return stage.toDataURL('image/png');
		},
	});
} else requestAnimationFrame(frame);
