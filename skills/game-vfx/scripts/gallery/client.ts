/**
 * The page of the gallery: cards, stage, timeline and controls. gallery.ts
 * bundles it and serves the data. Names from files reach the page as text nodes
 * and DOM properties only, never as markup: keep it that way.
 */

import { flipSocket, frameAt, isMirror, resolveClip, type SocketName, tickStarts, type Clip } from '../../boilerplate/anim-types';
import type { CheckReply, SpriteFile } from '../gallery';
import { BACKGROUNDS as MAPS, fit, hex, toHex } from '../vfx/color';
import { createEffect, type Effect, type EffectModule } from '../vfx/effect';
import type { Frame } from '../vfx/painter';
import { shakeOffset, socketAt, withHitStop } from '../vfx/timeline';

interface Data {
	version: string;
	code: string;
	folder: string;
	effects: Array<{ name: string; error?: string }>;
	sprites: SpriteFile[];
}
interface Item {
	name: string;
	module?: EffectModule;
	error?: string;
	card: HTMLButtonElement;
	canvas: HTMLCanvasElement;
	effect?: Effect;
	reach?: { left: number; top: number; right: number; bottom: number };
	/** Ticks on this card's own clock. */
	clock: number;
	visible: boolean;
	dirty: boolean;
}
type Ramps = Record<string, string[]>;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: Array<Node | string>) => {
	const node = Object.assign(document.createElement(tag), props);
	node.append(...children);
	return node;
};

const still = matchMedia('(prefers-reduced-motion: reduce)');
const BACKGROUNDS: Record<string, string> = { ...MAPS, mid: '#6b6872', checker: '#3a3943' };
/** Ready ramps, dark to bright; resampled to the length each ramp needs. */
const PRESETS: Record<string, string[]> = {
	ember: ['#2c0b18', '#6f1322', '#b7261d', '#ec5514', '#fd931a', '#ffcd3f', '#fff09c', '#fffdf0'],
	frost: ['#101a3c', '#1c3a78', '#2568b8', '#38a3dc', '#7ad6ee', '#c4f1f8', '#f6feff'],
	venom: ['#0d2117', '#17452a', '#2a7a2c', '#57ad2c', '#9fd93a', '#dcf26c', '#fbffd8'],
	arcane: ['#1c0b33', '#3a1466', '#6a1fa0', '#a333c9', '#d966e0', '#f6aef0', '#fff2ff'],
	gold: ['#2e1a08', '#65360c', '#a26012', '#d99a1e', '#f6cc45', '#ffec9a', '#fffbe6'],
	ash: ['#17161d', '#33313d', '#55525f', '#7d7a86', '#a9a6b0', '#d3d1d8', '#f7f6f9'],
};

let data: Data | undefined;
let items: Item[] = [];
let chosen: Item | undefined;
let previews = !still.matches;
let playing = !still.matches;
let speed = 1;
/** Ticks on the stage's clock: the game's time, hit stop included. */
let time = 0;
let seed = 1;
let ramps: Ramps = {};
let params: Record<string, number> = {};
let effect: Effect | undefined;
let background = 'dark';
let layers = 'both';
const show = { mirror: false, hitStop: true, shake: true, calm: still.matches };
const actor: { file: number; clip: string; event: string; socket?: string } = { file: -1, clip: '', event: '' };
const images = new Map<string, HTMLImageElement>();
let dirty = true;

// drawing

const scratch = document.createElement('canvas');
/** Put one buffer of a frame at (x, y), k screen pixels per art pixel. */
function blit(g: CanvasRenderingContext2D, frame: Frame, buffer: Uint32Array, x: number, y: number, k: number) {
	if (scratch.width !== frame.w || scratch.height !== frame.h) {
		scratch.width = frame.w;
		scratch.height = frame.h;
	}
	const s = scratch.getContext('2d')!;
	const pixels = s.createImageData(frame.w, frame.h);
	new Uint32Array(pixels.data.buffer).set(buffer);
	s.putImageData(pixels, 0, 0);
	g.drawImage(scratch, x, y, frame.w * k, frame.h * k);
}

function paintFrame(g: CanvasRenderingContext2D, frame: Frame, x: number, y: number, k: number, which: string) {
	g.imageSmoothingEnabled = false;
	if (which !== 'emission') blit(g, frame, frame.color, x, y, k);
	if (which !== 'colour') {
		g.globalCompositeOperation = 'lighter';
		blit(g, frame, frame.emission, x, y, k);
		g.globalCompositeOperation = 'source-over';
	}
}

/** Match the backing store to the element, in device pixels, so zoom stays whole. */
function surface(canvas: HTMLCanvasElement) {
	const ratio = devicePixelRatio || 1;
	const w = Math.max(1, Math.round(canvas.clientWidth * ratio));
	const h = Math.max(1, Math.round(canvas.clientHeight * ratio));
	if (canvas.width !== w || canvas.height !== h) {
		canvas.width = w;
		canvas.height = h;
	}
	return { g: canvas.getContext('2d')!, w, h, ratio };
}

function fill(g: CanvasRenderingContext2D, w: number, h: number, ratio: number, which: string) {
	g.fillStyle = which === 'emission' ? '#000000' : BACKGROUNDS[background]!;
	g.fillRect(0, 0, w, h);
	if (background !== 'checker' || which === 'emission') return;
	const size = Math.round(12 * ratio);
	g.fillStyle = '#2b2a33';
	for (let y = 0; y < h; y += size) for (let x = (y / size) % 2 === 0 ? 0 : size; x < w; x += size * 2) g.fillRect(x, y, size, size);
}

// cards

const seconds = (ticks: number) => `${(ticks / 60).toFixed(2)} s`;
/** Start to start of a one-shot: its cooldown, and never less than a short rest after it ends. */
const periodOf = (module: EffectModule) => Math.max(module.cooldownTicks, module.timeline.durationTicks + 18);

function make(module: EffectModule, custom: { seed: number; ramps?: Ramps; params?: Record<string, number> }) {
	// The painter mirrors around the contact point, so an off-centre one needs room on the other side.
	const pad = show.mirror ? Math.ceil(Math.abs(module.size.w - module.origin.x * 2)) : 0;
	return createEffect(module, { ...custom, pad, flip: show.mirror, reduceFlashes: show.calm });
}

/** The module's canvas around the contact point, mirrored when asked. */
function canvasBox({ size, origin }: EffectModule) {
	const left = show.mirror ? origin.x - size.w : -origin.x;
	return { left, right: left + size.w, top: -origin.y, bottom: size.h - origin.y };
}

function broke(item: Item, error: unknown) {
	item.error = error instanceof Error ? error.message : String(error);
	item.effect = undefined;
	item.card.classList.add('broken');
	item.card.querySelector('.meta')!.textContent = 'does not run';
	let note = item.card.querySelector('pre');
	if (!note) {
		note = el('pre');
		item.card.querySelector('.screen')!.replaceChildren(note);
	}
	note.textContent = item.error;
	item.card.title = item.error;
	if (chosen === item) choose(item);
}

/** The box the effect really draws in, around the contact point, over its whole life. */
function reach(module: EffectModule) {
	const probe = make(module, { seed: 1 });
	const box = { left: 1e9, top: 1e9, right: -1e9, bottom: -1e9 };
	for (let tick = 0; tick < module.timeline.durationTicks; tick += 3) {
		probe.seekTicks(tick);
		const { w, color, emission } = probe.render();
		for (let i = 0; i < color.length; i++) {
			// faint glow does not decide the zoom
			if (color[i]! >>> 24 === 0 && (emission[i]! & 0x00e0e0e0) === 0) continue;
			const x = (i % w) - probe.origin.x;
			const y = Math.floor(i / w) - probe.origin.y;
			box.left = Math.min(box.left, x);
			box.top = Math.min(box.top, y);
			box.right = Math.max(box.right, x + 1);
			box.bottom = Math.max(box.bottom, y + 1);
		}
	}
	return box.right > box.left ? box : canvasBox(module);
}

function drawCard(item: Item) {
	const { module, effect: live } = item;
	if (!module || !live || item.error) return;
	item.dirty = false;
	const { durationTicks, impactTick } = module.timeline;
	const period = periodOf(module);
	// Paused cards rest on the picture just after the impact, not on an empty one.
	const tick = previews ? (module.loop ? item.clock : item.clock % period) : Math.min(impactTick + 4, durationTicks - 1);
	try {
		item.reach ??= reach(module);
		live.seekTicks(tick);
		const frame = live.render();
		const { g, w, h, ratio } = surface(item.canvas);
		fill(g, w, h, ratio, 'both');
		// The largest whole zoom that shows everything, up to 2 CSS pixels per art pixel.
		const box = item.reach;
		const fits = Math.min((w * 0.94) / (box.right - box.left), (h * 0.94) / (box.bottom - box.top));
		const k = Math.max(1, Math.min(Math.round(ratio * 2), Math.floor(fits)));
		const x = Math.round(w / 2 - ((box.left + box.right) / 2 + live.origin.x) * k);
		const y = Math.round(h / 2 - ((box.top + box.bottom) / 2 + live.origin.y) * k);
		paintFrame(g, frame, x, y, k, 'both');
	} catch (error) {
		broke(item, error);
	}
}

const watcher = new IntersectionObserver((entries) => {
	for (const entry of entries) {
		const item = items.find((i) => i.card === entry.target);
		if (item) {
			item.visible = entry.isIntersecting;
			item.dirty = true;
		}
	}
});

function rebuildCards() {
	for (const item of items) {
		item.dirty = true;
		item.reach = undefined;
		if (!item.module) continue;
		try {
			item.effect = make(item.module, { seed: 1 });
		} catch (error) {
			broke(item, error);
		}
	}
}

// stage

const clipOf = () => {
	const sprite = data?.sprites[actor.file];
	if (!sprite?.file || !sprite.file.clips[actor.clip]) return undefined;
	return { sprite, file: sprite.file, ...resolveClip(sprite.file, actor.clip) };
};

const eventTick = (clip: Clip) => {
	const event = clip.events?.find((e) => e.name === actor.event);
	return event ? tickStarts(clip)[event.frame]! : 0;
};

/** Where the effect, its impact and the body sit on the stage's clock. */
function schedule() {
	const t = chosen!.module!.timeline;
	const body = clipOf();
	// A loop is a state the character is in, so it runs from the first tick.
	const start = body && !chosen!.module!.loop ? eventTick(body.clip) - t.impactTick : 0;
	const impact = start + t.impactTick;
	const stop = show.hitStop ? t.hitStopTicks : 0;
	const clipTotal = body ? tickStarts(body.clip).at(-1)! : 0;
	const from = Math.min(0, start, impact - t.windupTicks);
	const to = Math.max(start + t.durationTicks, clipTotal) + stop;
	/** Ticks the game has played: the hit stop holds them at the impact. */
	const played = (at: number) => withHitStop(at, { impactTick: impact, hitStopTicks: stop });
	return { t, body, start, impact, stop, from, to, played, clipTotal };
}

function restart() {
	if (!chosen?.module) return;
	try {
		effect = make(chosen.module, { seed, ramps, params });
	} catch (error) {
		effect = undefined;
		$('stageError').textContent = error instanceof Error ? error.message : String(error);
	}
	dirty = true;
}

function image(src: string) {
	let found = images.get(src);
	if (!found) {
		found = new Image();
		found.onload = () => {
			dirty = true;
		};
		found.src = src;
		images.set(src, found);
	}
	return found;
}

function drawStage() {
	dirty = false;
	if (!chosen?.module || !effect) return;
	const s = schedule();
	const { module } = chosen;
	const canvas = $<HTMLCanvasElement>('stage');
	const { g, w, h, ratio } = surface(canvas);
	fill(g, w, h, ratio, layers);
	const age = s.played(time) - s.start;
	let frame: Frame | undefined;
	try {
		effect.seekTicks(Math.max(0, age));
		if (age >= 0 && (module.loop || age < s.t.durationTicks)) frame = effect.render();
	} catch (error) {
		broke(chosen, error);
		return;
	}

	// The scene in art pixels: the effect canvas, and the body when there is one.
	const box = canvasBox(module);
	const anchor = { x: 0, y: 0 };
	let body: { frame: string; x: number; y: number; flip: boolean } | undefined;
	if (s.body) {
		const { file, clip, sprite } = s.body;
		const flip = s.body.flip !== show.mirror;
		const at = eventTick(clip);
		const socket = actor.socket ? socketAt(clip, actor.socket as SocketName, at) : null;
		if (socket) {
			const p = flip ? flipSocket(socket) : socket;
			anchor.x = p.x;
			anchor.y = p.y;
		}
		const rest = s.clipTotal && !clip.loop ? Math.min(s.played(time), s.clipTotal - 1) : s.played(time);
		const left = flip ? file.frame.w - file.pivot.x : file.pivot.x;
		body = { frame: `${sprite.base}${clip.frames[frameAt(clip, Math.max(0, rest))]}`, x: left, y: file.pivot.y, flip };
		box.left = Math.min(box.left + anchor.x, -left);
		box.right = Math.max(box.right + anchor.x, file.frame.w - left);
		box.top = Math.min(box.top + anchor.y, -file.pivot.y);
		box.bottom = Math.max(box.bottom + anchor.y, file.frame.h - file.pivot.y);
	}
	const k = Math.max(1, Math.floor(Math.min(w / (box.right - box.left), h / (box.bottom - box.top))));
	const shake = show.shake ? shakeOffset(s.t.shake, Math.floor(time - s.impact), seed) : { x: 0, y: 0 };
	// The pivot (or the contact point) of the scene, in screen pixels.
	const zeroX = Math.round((w - (box.right - box.left) * k) / 2 - box.left * k) + shake.x * k;
	const zeroY = Math.round((h - (box.bottom - box.top) * k) / 2 - box.top * k) + shake.y * k;

	g.fillStyle = background === 'light' && layers !== 'emission' ? 'rgba(20,18,28,0.22)' : 'rgba(255,255,255,0.16)';
	if (body) g.fillRect(0, zeroY, w, Math.max(1, Math.round(ratio)));
	if (body && layers !== 'emission') {
		const png = image(`${body.frame}.png`);
		g.imageSmoothingEnabled = false;
		g.save();
		g.translate(zeroX, zeroY);
		g.scale(body.flip ? -k : k, k);
		if (png.complete && png.naturalWidth) g.drawImage(png, body.flip ? -(s.body!.file.frame.w - body.x) : -body.x, -body.y);
		g.restore();
	}
	const x = zeroX + Math.round(anchor.x * k) - Math.round(effect.origin.x * k);
	const y = zeroY + Math.round(anchor.y * k) - Math.round(effect.origin.y * k);
	if (frame) paintFrame(g, frame, x, y, k, layers);

	$('zoom').textContent = `${k}x`;
	const shown = Math.min(Math.floor(time + 1e-6), s.to - 1);
	const scrub = $<HTMLInputElement>('scrub');
	scrub.value = String(shown);
	const where = age < 0 ? 'windup' : s.stop && time > s.impact && time <= s.impact + s.stop ? 'hit stop' : frame ? `effect tick ${Math.floor(age + 1e-6)}` : 'over';
	$('readout').textContent = `tick ${shown}, ${where}`;
	scrub.setAttribute('aria-valuetext', $('readout').textContent!);
	$('playhead').style.left = `${(Math.min(time - s.from, s.to - s.from) / (s.to - s.from)) * 100}%`;
}

function drawTimeline() {
	if (!chosen?.module) return;
	const s = schedule();
	const pct = (tick: number) => ((tick - s.from) / (s.to - s.from)) * 100;
	const span = (name: string, from: number, to: number) => {
		const node = el('i', { className: name });
		node.style.left = `${pct(from)}%`;
		node.style.width = `${pct(to) - pct(from)}%`;
		return node;
	};
	const parts = [span('run', s.start, s.start + s.t.durationTicks + s.stop)];
	if (s.t.windupTicks) parts.push(span('windup', s.impact - s.t.windupTicks, s.impact));
	if (s.stop) parts.push(span('stop', s.impact, s.impact + s.stop));
	const hit = el('i', { className: 'impact' });
	hit.style.left = `${pct(s.impact)}%`;
	parts.push(hit);
	$('track').replaceChildren(...parts, $('playhead'), $('scrub'));

	const marks = new Map<number, string[]>();
	const mark = (tick: number, name: string) => marks.set(tick, [...(marks.get(tick) ?? []), name]);
	for (const cue of s.t.cues) mark(s.start + cue.tick + (cue.tick > s.t.impactTick ? s.stop : 0), cue.name);
	for (const e of s.body?.clip.events ?? []) {
		const tick = tickStarts(s.body!.clip)[e.frame]!;
		mark(tick + (tick > s.impact ? s.stop : 0), `body ${e.name}`);
	}
	let lane = 0;
	let last = -100;
	$('cues').replaceChildren(
		...[...marks]
			.sort((a, b) => a[0] - b[0])
			.map(([tick, names]) => {
				const at = pct(tick);
				lane = at - last < 18 ? lane + 1 : 0;
				last = at;
				const node = el('span', {}, `${names.join(', ')} ${tick}`);
				node.style.left = `${at}%`;
				node.style.top = `${lane * 16}px`;
				if (at > 75) node.className = 'end';
				return node;
			}),
	);
	$('cues').style.height = `${Math.max(1, ...[...$('cues').children].map((c) => parseInt((c as HTMLElement).style.top, 10) / 16 + 1)) * 16}px`;
	const scrub = $<HTMLInputElement>('scrub');
	scrub.min = String(s.from);
	scrub.max = String(s.to - 1);
	time = Math.min(Math.max(time, s.from), s.to - 1);
	const { shake, windupTicks, hitStopTicks, impactTick } = s.t;
	$('legend').replaceChildren(
		...[
			windupTicks ? ['windup', `windup ${windupTicks}`] : undefined,
			['impact', `impact at ${impactTick}`],
			hitStopTicks ? ['stop', `hit stop ${hitStopTicks}${show.hitStop ? '' : ', off'}`] : undefined,
			shake ? ['', `shake ${shake.px} px for ${shake.ticks}${show.shake ? '' : ', off'}`] : undefined,
		]
			.filter((entry) => entry !== undefined)
			.map(([key, text]) => el('span', {}, ...(key ? [el('i', { className: key })] : []), text!)),
	);
	dirty = true;
}

/** A ramp as createEffect resamples it. */
const sample = (ramp: readonly string[], n: number) => fit(ramp.map(hex), n).map(toHex);

function drawRamps() {
	const module = chosen!.module!;
	$('ramps').replaceChildren(
		...Object.entries(module.ramps).map(([name, standard]) => {
			const current = () => sample(ramps[name] ?? standard, standard.length);
			const looks = Object.entries(module.looks ?? {}).flatMap(([look, own]) => (own[name] ? [[look, [...own[name]]] as [string, string[]]] : []));
			// The effect's own looks first, then the general ones.
			const choices: Record<string, string[]> = { ...Object.fromEntries(looks), ...PRESETS };
			const select = el(
				'select',
				{ ariaLabel: `Ramp ${name}` },
				el('option', { value: '' }, 'Original'),
				...Object.keys(choices).map((p) => el('option', { value: p }, p[0]!.toUpperCase() + p.slice(1))),
				el('option', { value: 'custom', hidden: true }, 'Edited'),
			);
			const used = ramps[name]?.join();
			select.value = used ? (Object.keys(choices).find((p) => choices[p]!.join() === used) ?? 'custom') : '';
			const swatches = current().map((colour, i) => {
				const input = el('input', { type: 'color', value: colour, ariaLabel: `${name} colour ${i + 1}` });
				input.oninput = () => {
					const next = current();
					next[i] = input.value;
					ramps[name] = next;
					select.value = 'custom';
					restart();
				};
				return input;
			});
			select.onchange = () => {
				const preset = choices[select.value];
				if (preset) ramps[name] = preset;
				else delete ramps[name];
				current().forEach((colour, i) => {
					swatches[i]!.value = colour;
				});
				restart();
			};
			return el('div', { className: 'ramp' }, el('div', { className: 'ramphead' }, el('span', {}, name), select), el('div', { className: 'swatches' }, ...swatches));
		}),
	);
	$('params').replaceChildren(
		...Object.entries(module.params ?? {}).map(([name, value]) => {
			const input = el('input', { type: 'number', step: 'any', value: String(params[name] ?? value) });
			input.onchange = () => {
				params[name] = Number(input.value);
				restart();
			};
			return el('label', { className: 'row' }, el('span', {}, name), input);
		}),
	);
}

let checking = '';
async function verdict(name: string) {
	const key = `${name}:${data?.code}`;
	if (checking === key) return;
	checking = key;
	const box = $('check');
	box.className = '';
	box.replaceChildren(el('p', { className: 'muted' }, 'Running check.ts…'));
	let report: CheckReply;
	try {
		report = (await (await fetch(`/check/${encodeURIComponent(name)}`)).json()) as CheckReply;
	} catch {
		checking = '';
		box.replaceChildren(el('p', { className: 'muted' }, 'The check did not answer. Is the server still running?'));
		return;
	}
	if (checking !== key) return;
	const { stats } = report;
	box.className = report.ok ? 'ok' : 'bad';
	box.replaceChildren(
		el('p', { className: 'result' }, report.ok ? 'Passes every check' : 'Fails the check'),
		...report.errors.map((e) => el('p', { className: 'error' }, e)),
		...report.warnings.map((e) => el('p', { className: 'warn' }, e)),
		...(stats
			? [el('p', { className: 'muted' }, `${stats.avgMs} ms a frame, ${stats.peakPixels} pixels at most, ${stats.flashes.flashesPerSecond} flashes a second`)]
			: []),
	);
}

function choose(item: Item) {
	const changed = chosen?.name !== item.name;
	chosen = item;
	for (const other of items) other.card.setAttribute('aria-pressed', String(other === item));
	$('name').textContent = item.name;
	$('stageError').textContent = item.error ?? '';
	$('panel').classList.toggle('broken', !item.module || Boolean(item.error));
	// A saved file may have dropped a ramp or a param that was edited here.
	const known = <T>(edits: Record<string, T>, of: object | undefined) =>
		Object.fromEntries(Object.entries(edits).filter(([key]) => of && key in of));
	ramps = changed ? {} : known(ramps, item.module?.ramps);
	params = changed ? {} : known(params, item.module?.params);
	if (changed) {
		actor.socket = undefined;
	}
	if (!item.module || item.error) {
		effect = undefined;
		$('facts').textContent = 'This effect does not run. Fix the file and save: it reloads by itself.';
		verdict(item.name);
		return;
	}
	const t = item.module.timeline;
	const { w, h } = item.module.size;
	$('facts').textContent = `${t.durationTicks} ticks, ${seconds(t.durationTicks)}, ${item.module.loop ? 'loops' : `cooldown ${item.module.cooldownTicks}`}, ${w} by ${h} px`;
	restart();
	drawTimeline();
	if (changed) time = schedule().from;
	drawActor();
	drawRamps();
	verdict(item.name);
}

function options(select: HTMLSelectElement, list: Array<[string, string]>, value: string) {
	select.replaceChildren(...list.map(([v, text]) => el('option', { value: v }, text)));
	select.value = value;
}

function drawActor() {
	const files = data?.sprites ?? [];
	$('character').hidden = files.length === 0;
	const bad = files.filter((f) => f.error).map((f) => `${f.path}: ${f.error}`);
	$('spriteError').textContent = bad.join('\n');
	if (files.length === 0) return;
	options($<HTMLSelectElement>('who'), [['-1', 'None'], ...files.map((f, i): [string, string] => [String(i), f.file?.name ?? f.path])], String(actor.file));
	const file = files[actor.file]?.file;
	const names = file ? Object.keys(file.clips) : [];
	options($<HTMLSelectElement>('clip'), names.map((n) => [n, n]), actor.clip);
	const clip = clipOf()?.clip;
	const events = [...new Set((clip?.events ?? []).map((e) => e.name))];
	if (!events.includes(actor.event)) actor.event = events.includes('hit') ? 'hit' : (events[0] ?? '');
	options($<HTMLSelectElement>('event'), events.length ? events.map((n) => [n, n]) : [['', 'First frame']], actor.event);
	const sockets = Object.keys(clip?.sockets ?? {});
	if (actor.socket === undefined || (actor.socket && !sockets.includes(actor.socket))) {
		// A contact point low in the canvas is a ground effect: it starts at the feet.
		const module = chosen?.module;
		const high = module && module.origin.y < module.size.h * 0.7;
		actor.socket = (high ? ['chest', 'weaponTip', 'muzzle', 'hand'].find((n) => sockets.includes(n)) : undefined) ?? '';
	}
	options($<HTMLSelectElement>('socket'), [['', 'Feet (pivot)'], ...sockets.map((n): [string, string] => [n, n])], actor.socket);
	drawTimeline();
}

/** Start with a character whose clip has a `hit`, when there is one. */
function pickActor() {
	const files = data?.sprites ?? [];
	if (actor.file >= 0 && files[actor.file]?.file?.clips[actor.clip]) return;
	actor.file = -1;
	for (const [i, { file }] of files.entries()) {
		if (!file) continue;
		const names = Object.keys(file.clips);
		const hit = names.find((n) => resolveClip(file, n).clip.events?.some((e) => e.name === 'hit'));
		if (actor.file < 0 || hit) {
			actor.file = i;
			actor.clip = hit ?? names[0] ?? '';
		}
		if (hit) break;
	}
}

async function load() {
	const next = (await (await fetch('/data')).json()) as Data;
	const reuse = data?.code === next.code;
	data = next;
	images.clear();
	$('folder').textContent = next.folder;
	$('empty').hidden = next.effects.length > 0;
	$('panel').hidden = next.effects.length === 0;
	if (!reuse) {
		watcher.disconnect();
		const loaded = await Promise.all(
			next.effects.map(async ({ name, error }): Promise<Item> => {
				const canvas = el('canvas');
				const screen = el('span', { className: 'screen' }, canvas);
				const meta = el('span', { className: 'meta' });
				const card = el('button', { type: 'button', className: 'card' }, screen, el('span', { className: 'label' }, el('b', {}, name), meta));
				const item: Item = { name, card, canvas, clock: 0, visible: true, dirty: true };
				card.onclick = () => choose(item);
				if (error === undefined) {
					try {
						const found = (await import(`/fx/${encodeURIComponent(name)}.js?v=${next.code}`)) as { default?: EffectModule };
						if (!found.default?.create) throw new Error('no default export made with defineEffect()');
						item.module = found.default;
						item.effect = make(item.module, { seed: 1 });
						meta.textContent = `${seconds(item.module.timeline.durationTicks)}${item.module.loop ? ' loop' : ''}`;
					} catch (problem) {
						broke(item, problem);
					}
				} else broke(item, error);
				return item;
			}),
		);
		items = loaded;
		$('grid').replaceChildren(...items.map((i) => i.card));
		for (const item of items) watcher.observe(item.card);
	}
	pickActor();
	const want = items.find((i) => i.name === chosen?.name) ?? items.find((i) => i.module) ?? items[0];
	if (!want) return;
	const same = chosen?.name === want.name;
	choose(want);
	if (!same && !playing) time = schedule().t.impactTick + schedule().start + 2;
	if (want.module) drawTimeline();
}

// controls

function setPlaying(value: boolean) {
	playing = value;
	$('play').textContent = value ? 'Pause' : 'Play';
	dirty = true;
}

function step(by: number) {
	if (!chosen?.module || !effect) return;
	setPlaying(false);
	const { from, to } = schedule();
	const next = Math.floor(time + 1e-6) + by;
	time = next < from ? to - 1 : next >= to ? from : next;
	dirty = true;
}

function setPreviews(value: boolean) {
	previews = value;
	$('previews').textContent = value ? 'Pause previews' : 'Play previews';
	for (const item of items) item.dirty = true;
}

function segmented(id: string, set: (value: string) => void) {
	const group = $(id);
	group.onclick = (event) => {
		const button = (event.target as HTMLElement).closest('button');
		if (!button) return;
		for (const other of group.children) other.setAttribute('aria-pressed', String(other === button));
		set(button.value);
	};
}

segmented('background', (value) => {
	background = value;
	dirty = true;
	for (const item of items) item.dirty = true;
});
segmented('layers', (value) => {
	layers = value;
	dirty = true;
});
segmented('speed', (value) => {
	speed = Number(value);
});
const toggle = (id: string, key: keyof typeof show, then: () => void) => {
	const input = $<HTMLInputElement>(id);
	input.checked = show[key];
	input.onchange = () => {
		show[key] = input.checked;
		then();
	};
};
const again = () => {
	restart();
	if (chosen?.module) drawTimeline();
};
toggle('mirror', 'mirror', () => {
	again();
	rebuildCards();
});
toggle('calm', 'calm', () => {
	again();
	rebuildCards();
});
toggle('hitStop', 'hitStop', again);
toggle('shake', 'shake', again);
$('play').onclick = () => setPlaying(!playing);
$('back').onclick = () => step(-1);
$('next').onclick = () => step(1);
$('previews').onclick = () => setPreviews(!previews);
$<HTMLInputElement>('scrub').oninput = () => {
	setPlaying(false);
	time = Number($<HTMLInputElement>('scrub').value);
};
const seedInput = $<HTMLInputElement>('seed');
seedInput.onchange = () => {
	seed = Math.max(0, Math.floor(Number(seedInput.value) || 0));
	seedInput.value = String(seed);
	restart();
};
$('reseed').onclick = () => {
	seedInput.value = String(seed + 1);
	seedInput.onchange!(new Event('change'));
};
for (const id of ['who', 'clip', 'event', 'socket'] as const) {
	$<HTMLSelectElement>(id).onchange = () => {
		const value = $<HTMLSelectElement>(id).value;
		if (id === 'who') {
			actor.file = Number(value);
			const file = data?.sprites[actor.file]?.file;
			actor.clip = file ? (Object.keys(file.clips)[0] ?? '') : '';
		} else actor[id] = value;
		drawActor();
		time = schedule().from;
	};
}
document.addEventListener('keydown', (event: KeyboardEvent) => {
	const target = event.target as HTMLElement;
	if (event.altKey || event.ctrlKey || event.metaKey || target.matches('input:not(#scrub), select')) return;
	if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
		event.preventDefault();
		step(event.key === 'ArrowLeft' ? -1 : 1);
	} else if (event.key === ' ' && !target.matches('button, input[type=checkbox]')) {
		event.preventDefault();
		setPlaying(!playing);
	}
});
addEventListener('resize', () => {
	dirty = true;
	for (const item of items) item.dirty = true;
});
still.addEventListener('change', () => {
	setPlaying(!still.matches);
	setPreviews(!still.matches);
});

let before = performance.now();
function frame(now: number) {
	// A background tab or a long stall must not fast-forward the clocks.
	const ticks = Math.min(0.1, (now - before) / 1000) * 60;
	before = now;
	if (previews) {
		for (const item of items) {
			if (!item.visible) continue;
			item.clock += ticks;
			drawCard(item);
		}
	} else for (const item of items) if (item.dirty && item.visible) drawCard(item);
	if (chosen?.module && effect && playing) {
		const { from, to, t } = schedule();
		time += ticks * speed;
		// A loop wraps at its length; a one-shot plays again after its cooldown.
		const end = chosen.module.loop ? from + t.durationTicks : from + Math.max(to - from + 18, periodOf(chosen.module));
		if (time >= end) time = from + ((time - end) % Math.max(1, end - from));
		dirty = true;
	}
	if (dirty) drawStage();
	requestAnimationFrame(frame);
}

setPlaying(playing);
setPreviews(previews);
load().then(() => requestAnimationFrame(frame));
let asking = false;
setInterval(async () => {
	if (asking || document.hidden || !data) return;
	asking = true;
	// No answer means the server is stopped: keep the page as it is.
	const next = (await fetch('/version').then((r) => r.json()).catch(() => undefined)) as { version: string } | undefined;
	try {
		if (next && next.version !== data.version) await load();
	} finally {
		asking = false;
	}
}, 1000);
