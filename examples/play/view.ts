/**
 * Draws a State. It never changes one: several views can follow the same game.
 * Effects come from events with a start tick and a seed (EffectTimeline of
 * game-vfx), loops such as fire from the state itself.
 */

import { addTrauma, damp, decayTrauma, lookAhead, shakeOffset } from '../../skills/game-feel/boilerplate/camera-feel';
import { type AnimFile, sampleAt } from '../../skills/game-sprites/boilerplate/anim-types';
import { type EffectEvent, EffectTimeline } from '../../skills/game-vfx/boilerplate/effect-events';
import burning from '../../skills/game-vfx/scripts/fx/burning';
import critHit from '../../skills/game-vfx/scripts/fx/crit-hit';
import deathPoof from '../../skills/game-vfx/scripts/fx/death-poof';
import explosion from '../../skills/game-vfx/scripts/fx/explosion';
import frostNova from '../../skills/game-vfx/scripts/fx/frost-nova';
import groundSlam from '../../skills/game-vfx/scripts/fx/ground-slam';
import heal from '../../skills/game-vfx/scripts/fx/heal';
import hitSpark from '../../skills/game-vfx/scripts/fx/hit-spark';
import lightning from '../../skills/game-vfx/scripts/fx/lightning';
import muzzleFlash from '../../skills/game-vfx/scripts/fx/muzzle-flash';
import parry from '../../skills/game-vfx/scripts/fx/parry';
import projectile from '../../skills/game-vfx/scripts/fx/projectile';
import slash from '../../skills/game-vfx/scripts/fx/slash';
import spawnBeam from '../../skills/game-vfx/scripts/fx/spawn-beam';
import { createEffect, type Effect, type EffectModule, type EffectOptions } from '../../skills/game-vfx/scripts/vfx/effect';
import animJson from '../hero/lia.anim.json';
import atlasJson from '../hero/lia.json';
import atlasUrl from '../hero/lia.png';
import { DOLLS } from './dolls';
import type { Foe, State } from './rules';
import { TUNING } from './rules';
import { type Backdrop, createBackdrop } from './scene';

const anim = animJson as unknown as AnimFile;
const cells = atlasJson.frames as Record<string, { frame: { x: number; y: number; w: number; h: number } }>;
const atlas = new Image();
atlas.src = atlasUrl;
await atlas.decode();

const sheet = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const heroWhite = sheet(atlas.width, atlas.height);
{
	const pen = heroWhite.getContext('2d')!;
	pen.drawImage(atlas, 0, 0);
	pen.globalCompositeOperation = 'source-in';
	pen.fillStyle = '#fff6e0';
	pen.fillRect(0, 0, atlas.width, atlas.height);
}

/** Event kind to effect. `trauma` shakes the camera, `under` goes below the bodies. */
interface Look { module: EffectModule; options?: EffectOptions; trauma?: number; under?: boolean; turn?: boolean }
const LOOKS: Record<string, Look[]> = {
	slash: [{ module: slash, turn: true }],
	hit: [{ module: hitSpark, turn: true, trauma: 0.16 }],
	crit: [{ module: critHit, turn: true, trauma: 0.4 }],
	parry: [{ module: parry, turn: true, trauma: 0.3 }],
	hurt: [{ module: hitSpark, turn: true, trauma: 0.45 }],
	fire: [{ module: muzzleFlash, turn: true, options: { params: { casing: 0 } } }],
	throw: [{ module: muzzleFlash, turn: true, options: { params: { casing: 0 }, ramps: muzzleFlash.looks!.toxic } }],
	boom: [{ module: explosion, trauma: 0.5 }],
	bolt: [{ module: lightning, trauma: 0.5 }],
	quake: [{ module: groundSlam, trauma: 0.55 }],
	slam: [{ module: groundSlam, trauma: 0.7, options: { ramps: groundSlam.looks!.magma } }],
	ice: [{ module: frostNova, under: true, trauma: 0.25, options: { params: { layer: -1 } } }, { module: frostNova, options: { params: { layer: 1 } } }],
	heal: [{ module: heal }],
	// Behind the fighters: smoke must not hide who still stands.
	poof: [{ module: deathPoof, under: true }],
	rise: [{ module: spawnBeam }],
};

interface Playing { effect: Effect; canvas: HTMLCanvasElement }

export interface ViewOptions {
	/** No shake, no white flashes, dimmer light. */
	calm: () => boolean;
	/** Art pixels per screen pixel is chosen from this height. */
	tall?: number;
	wide?: number;
	/** Pixels kept free under the path, for the controls. */
	below: () => number;
	/** Every effect starts from zero when its event arrives: the common mistake, for the online demo. */
	naive?: () => boolean;
}

export function createView(stage: HTMLCanvasElement, options: ViewOptions) {
	const host = stage.parentElement!;
	const g = stage.getContext('2d')!;
	const timeline = new EffectTimeline({ tickRate: 60, durationSeconds: (event) => Math.max(...(LOOKS[event.kind] ?? []).map((look) => look.module.timeline.durationTicks), 0) / 60 });
	const playing = new Map<string, Playing>();
	let view = { w: 1, h: 1, ground: 1 };
	let backdrop: Backdrop = () => {};
	let camera = Number.NaN;
	let trauma = 0;
	let clock = 0;

	function resize() {
		const ratio = Math.min(3, devicePixelRatio || 1);
		const [w, h] = [host.clientWidth * ratio, host.clientHeight * ratio];
		if (!w || !h) return;
		// Whole-number scale only, or the pixels turn uneven.
		const scale = Math.max(1, Math.floor(Math.min(h / (options.tall ?? 226), w / (options.wide ?? 262))));
		view = { w: Math.ceil(w / scale), h: Math.ceil(h / scale), ground: 0 };
		view.ground = view.h - Math.round(Math.max(30, (options.below() * ratio) / scale + 22));
		stage.width = view.w;
		stage.height = view.h;
		stage.style.width = `${(view.w * scale) / ratio}px`;
		stage.style.height = `${(view.h * scale) / ratio}px`;
		g.imageSmoothingEnabled = false;
		backdrop = createBackdrop(view.w, view.h, view.ground);
	}
	resize();
	new ResizeObserver(resize).observe(host);

	function paint(key: string, module: EffectModule, given: EffectOptions, tick: number, x: number, y: number) {
		let item = playing.get(key);
		if (!item) {
			const effect = createEffect(module, { pad: 48, reduceFlashes: options.calm(), ...given });
			const { w, h } = effect.render();
			item = { effect, canvas: sheet(w, h) };
			playing.set(key, item);
		}
		const { effect, canvas } = item;
		const left = Math.round(x) - effect.origin.x;
		if (left > view.w || left + canvas.width < 0) return;
		effect.seekTicks(Math.max(0, tick));
		const frame = effect.render();
		const pen = canvas.getContext('2d')!;
		for (const [pixels, mode] of [[frame.color, 'source-over'], [frame.emission, 'lighter']] as const) {
			pen.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer as ArrayBuffer, pixels.byteOffset, pixels.byteLength), frame.w, frame.h), 0, 0);
			g.globalCompositeOperation = mode;
			g.drawImage(canvas, left, Math.round(y) - effect.origin.y);
		}
		g.globalCompositeOperation = 'source-over';
	}

	function drawFoe(foe: Foe, eye: number, tick: number) {
		if (foe.mode === 'rise' && foe.t < 22) return;
		const doll = DOLLS[foe.kind];
		const x = Math.round(foe.x) - eye;
		const moving = foe.mode === 'walk' && foe.frozen <= 0;
		const jump = moving && foe.hop < 22 ? Math.sin((foe.hop / 22) * Math.PI) : 0;
		const up = jump * (foe.kind === 'boss' ? 9 : 13);
		// Squash on landing and before a jump, stretch in the air: the weight of straw.
		const landed = moving && foe.hop >= 22 ? Math.sin(((foe.hop - 22) / 12) * Math.PI) : 0;
		const rules = TUNING[foe.kind];
		const wind = foe.mode === 'wind' ? Math.min(1, foe.t / rules.wind) : 0;
		const swipe = foe.mode === 'rest' && foe.t < 12 ? 1 - foe.t / 12 : 0;
		const tall = 1 + jump * 0.06 - landed * 0.1 + (foe.kind === 'boss' ? wind * 0.12 : 0);
		const lean = (foe.mode === 'stun' ? Math.sin(foe.t * 0.7) * 7 * Math.max(0, 1 - foe.t / 46) : -wind * 13 + swipe * 17) * foe.face + foe.push * 1.6;
		const image = foe.flash > 0 && !options.calm() ? doll.white : foe.frozen > 0 ? doll.ice : doll.canvas;
		g.fillStyle = '#3b2140';
		const wide = (doll.w * 0.52 * (1 - jump * 0.35)) | 0;
		g.fillRect(x - (wide >> 1), view.ground, wide, 2);
		const height = Math.round(doll.h * tall);
		for (let row = 0; row < height; row++) {
			const from = Math.min(doll.h - 1, Math.floor((row / height) * doll.h));
			const bend = Math.round(lean * (1 - row / height) ** 1.4);
			g.drawImage(image, 0, from, doll.w, 1, x - (doll.w >> 1) + bend, view.ground + 1 - height - Math.round(up) + row, doll.w, 1);
		}
		const top = view.ground - height - Math.round(up);
		if (foe.mode === 'wind') {
			// The warning has a shape, a place and a size, not only a colour.
			const mark = Math.round(top - 13 - Math.abs(Math.sin(foe.t * 0.25)) * 3);
			const mx = x + Math.round(lean) - 2;
			g.fillStyle = '#2a1828';
			g.fillRect(mx - 1, mark - 1, 6, 14);
			g.fillStyle = '#ffd778';
			g.fillRect(mx, mark, 4, 7);
			g.fillRect(mx, mark + 9, 4, 3);
			if (foe.kind === 'boss') {
				const reach = rules.reach;
				g.fillStyle = tick % 8 < 4 ? '#ffd778' : '#e8432e';
				for (let i = -reach; i <= reach; i += 6) g.fillRect(x + i, view.ground + 2 + Math.round(Math.sqrt(Math.max(0, 1 - (i / reach) ** 2)) * 7), 3, 1);
				g.fillRect(x - Math.round(reach * wind), view.ground, Math.round(reach * wind) * 2, 2);
			}
		}
		if (foe.hp < foe.max && foe.kind !== 'boss') {
			for (let i = 0; i < foe.max; i++) {
				g.fillStyle = '#2a1828';
				g.fillRect(x - foe.max * 3 + i * 6, top - 5, 6, 4);
				g.fillStyle = i < foe.hp ? '#ffd778' : '#6b3a4a';
				g.fillRect(x - foe.max * 3 + i * 6 + 1, top - 4, 4, 2);
			}
		}
	}

	function drawHero(s: State, eye: number) {
		const { hero } = s;
		if (hero.mode === 'down') return;
		// Poses the hero has no drawing for borrow the closest one.
		const held = hero.mode === 'parry' ? 'lia/attack/04' : hero.mode === 'cast' ? 'lia/attack/02' : '';
		const frame = held || sampleAt(anim, hero.mode, hero.mode === 'attack' ? hero.t : hero.t).frame;
		// Safe for a moment after a blow: she fades in and out, and never leaves the screen.
		const faint = hero.safe > 0 && hero.safe < TUNING.safe - 6 && Math.floor(hero.safe / 5) % 2 && !options.calm();
		const cell = cells[frame]!.frame;
		const x = Math.round(hero.x) - eye;
		g.fillStyle = '#3b2140';
		g.fillRect(x - 18, view.ground, 36, 2);
		g.save();
		g.translate(x, view.ground + 1);
		g.scale(hero.face, 1);
		if (faint) g.globalAlpha = 0.5;
		g.drawImage(hero.safe > TUNING.safe - 6 && !options.calm() ? heroWhite : atlas, cell.x, cell.y, cell.w, cell.h, -anim.pivot.x, -anim.pivot.y, cell.w, cell.h);
		g.restore();
	}

	return {
		get size() {
			return view;
		},
		receive(events: readonly EffectEvent[], at?: number) {
			for (const event of events) if (LOOKS[event.kind]) timeline.receive(at === undefined ? event : { ...event, tick: Math.max(at, event.tick) });
		},
		/** `now` is the tick to show, fractions allowed. `dt` in seconds. */
		draw(s: State, now: number, dt: number) {
			clock += dt;
			const { hero } = s;
			const ahead = lookAhead({ x: hero.x, y: 0 }, { x: hero.face * 150, y: 0 }, 0.3, view.w * 0.14).x;
			const goal = ahead - view.w / 2;
			camera = Number.isNaN(camera) || Math.abs(camera - goal) > view.w * 2 ? goal : damp(camera, goal, 0.16, dt);

			const { live, started } = timeline.frame(now, 0);
			for (const { event, stinger } of started) {
				const strength = Math.max(0, ...LOOKS[event.kind]!.map((look) => look.trauma ?? 0));
				if (stinger && Math.abs(event.pos.x - hero.x) < view.w) trauma = addTrauma(trauma, strength);
			}
			trauma = decayTrauma(trauma, 1.9, dt);
			const jolt = shakeOffset(trauma, clock, { maxOffset: 9, maxRoll: 0, frequency: 24, exponent: 2 }, options.calm() ? 0 : 1);
			const eye = Math.round(camera);

			g.setTransform(1, 0, 0, 1, 0, 0);
			backdrop(g, eye);
			g.setTransform(1, 0, 0, 1, Math.round(jolt.x), Math.round(jolt.y));
			const seen = new Set<string>();
			const effects = (under: boolean) => {
				for (const { key, event, ageSeconds } of live) {
					for (const [i, look] of LOOKS[event.kind]!.entries()) {
						if (Boolean(look.under) !== under) continue;
						const id = `${key}:${i}`;
						seen.add(id);
						// The heal stays with her; the rest stays where it happened.
						const x = event.kind === 'heal' ? hero.x : event.pos.x;
						paint(id, look.module, { seed: event.seed, flip: look.turn && event.dir.x < 0, ...look.options }, ageSeconds * 60, x - eye, view.ground - event.pos.y);
						if (event.kind === 'poof' && event.scale === 2) paint(`${id}b`, look.module, { seed: event.seed + 1 }, ageSeconds * 60, x - eye + 30, view.ground - 34);
						if (event.scale === 2) seen.add(`${id}b`);
					}
				}
			};
			effects(true);
			for (const foe of s.foes) if (foe.kind === 'boss') drawFoe(foe, eye, now);
			for (const foe of s.foes) if (foe.kind !== 'boss') drawFoe(foe, eye, now);
			drawHero(s, eye);
			for (const foe of s.foes) {
				if (foe.burn <= 0) continue;
				seen.add(`burn${foe.id}`);
				paint(`burn${foe.id}`, burning, { seed: foe.id }, now - foe.burnSince, foe.x - eye, view.ground);
			}
			for (const shot of s.shots) {
				seen.add(`shot${shot.id}${shot.dir}`);
				paint(`shot${shot.id}${shot.dir}`, projectile, { seed: shot.id, angle: shot.dir > 0 ? 0 : Math.PI, ramps: shot.fire ? projectile.looks!.fire : projectile.looks!.nature }, now - shot.since, shot.x - eye, view.ground - 56);
			}
			for (const { x, up, t } of s.drops) {
				if (t < 0) continue;
				const [sx, sy] = [Math.round(x) - eye, view.ground - Math.round(up)];
				const spin = Math.abs(Math.sin(t * 0.18));
				g.fillStyle = '#b5662a';
				g.fillRect(sx - 1 - Math.round(spin * 3), sy - 1, 3 + Math.round(spin * 3) * 2, 3);
				g.fillRect(sx - 1, sy - 4, 3, 9);
				g.fillStyle = '#ffe59a';
				g.fillRect(sx - Math.round(spin * 3), sy, 1 + Math.round(spin * 3) * 2, 1);
				g.fillRect(sx, sy - 3, 1, 7);
			}
			effects(false);
			for (const key of playing.keys()) if (!seen.has(key)) playing.delete(key);
			g.setTransform(1, 0, 0, 1, 0, 0);
		},
		/** Jump instead of glide, for a new game. */
		cut() {
			camera = Number.NaN;
			trauma = 0;
		},
	};
}
export type View = ReturnType<typeof createView>;
