/**
 * Web Audio SFX layer: buffer cache, buses with ducking, a capped voice pool,
 * pitch and gain variation, positional panning, occlusion and a shared reverb.
 *
 * Contract:
 * - The caller owns the AudioContext and resumes it on the first user gesture
 *   (`game-client/boilerplate/audio-unlock.ts`). dispose() does not close it.
 * - load() the sounds first. play() never waits: it returns null when no
 *   buffer is ready, or when the cooldown, distance cull or voice cap drops it.
 * - Call setListener() when the camera moves and update() once per frame.
 * - Coordinates are right-handed, +y up, the same as three.js. In a y-down 2D
 *   game pass { x, y: 0, z: y } and look along -z.
 * - A higher priority number is more important. At the voice cap a loop can lose
 *   its voice like any other sound: check isPlaying() and play it again.
 * - The game decides what is heard. Play sounds from predicted or confirmed
 *   events; never let audio drive game state.
 */

export type BusName = 'music' | 'sfx' | 'voice' | 'ambience' | 'ui';

export interface Vec3 {
	x: number;
	y: number;
	z: number;
}

export interface SoundDef {
	/** Variations of one sound. At least one. */
	urls: readonly string[];
	bus?: BusName;
	priority?: number;
	gain?: number;
	/** Random gain of plus or minus this many dB. */
	gainJitterDb?: number;
	/** Random pitch of plus or minus this many semitones. Also changes length. */
	pitchJitterSemitones?: number;
	cooldownMs?: number;
	/** Distance in world units at which volume starts to fall. */
	refDistance?: number;
	/** Silent at this distance; one-shots beyond it are not started. */
	maxDistance?: number;
	/** 0 to 1, level sent to the shared reverb. */
	reverbSend?: number;
	loop?: boolean;
}

export interface PlayOptions {
	position?: Vec3;
	/** 0 clear, 1 fully blocked. */
	occlusion?: number;
}

export interface VoiceHandle {
	setPosition(position: Vec3): void;
	/** Target value. update() moves toward it. */
	setOcclusion(amount: number): void;
	stop(): void;
	/** False once the sound ended, was stopped or lost its voice to another. */
	isPlaying(): boolean;
}

export interface SfxLayerOptions {
	maxVoices?: number;
	/** HRTF needs headphones. Voices beyond hrtfDistance use equalpower. */
	hrtf?: boolean;
	hrtfDistance?: number;
	occlusionSeconds?: number;
	random?: () => number;
	fetch?: (url: string) => Promise<ArrayBuffer>;
}

// Pure decisions

/** A variation index that differs from the previous one when count > 1. */
export function pickVariation(count: number, previous: number | null, random: () => number): number {
	if (count <= 1) return 0;
	if (previous === null || previous < 0 || previous >= count) return Math.floor(random() * count);
	const index = Math.floor(random() * (count - 1));
	return index >= previous ? index + 1 : index;
}

/** Uniform value in [-range, range]. */
export function jitter(range: number, random: () => number): number {
	return (random() * 2 - 1) * range;
}

export const semitonesToRate = (semitones: number): number => 2 ** (semitones / 12);
export const dbToGain = (db: number): number => 10 ** (db / 20);

/** Clamped to 0..1. NaN and infinities give 0, because an AudioParam throws on them. */
const unit = (value: number): number => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

export interface VoiceRank {
	priority: number;
	distance: number;
	startedAt: number;
}

export type Admission = { play: false } | { play: true; steal: number | null };

/**
 * Under the cap, play. At the cap, the weakest voice is the lowest priority,
 * then the farthest, then the oldest. The new sound takes its place when it has
 * a higher priority, or the same priority and is no farther.
 */
export function admitVoice(
	active: readonly VoiceRank[],
	incoming: Pick<VoiceRank, 'priority' | 'distance'>,
	maxVoices: number,
): Admission {
	if (maxVoices <= 0) return { play: false };
	if (active.length < maxVoices) return { play: true, steal: null };
	let weakest = 0;
	for (let i = 1; i < active.length; i++) {
		const a = active[i];
		const b = active[weakest];
		const order = a.priority - b.priority || b.distance - a.distance || a.startedAt - b.startedAt;
		if (order < 0) weakest = i;
	}
	const victim = active[weakest];
	const wins =
		incoming.priority > victim.priority ||
		(incoming.priority === victim.priority && incoming.distance <= victim.distance);
	return wins ? { play: true, steal: weakest } : { play: false };
}

/** Frame-rate independent move from current toward target. */
export function smoothToward(current: number, target: number, dtSeconds: number, tauSeconds: number): number {
	if (tauSeconds <= 0) return target;
	const dt = Number.isFinite(dtSeconds) ? Math.max(0, dtSeconds) : 0;
	return target + (current - target) * Math.exp(-dt / tauSeconds);
}

/**
 * Low-pass cutoff and gain for an occlusion amount. Cutoff moves on a log scale
 * from 20 kHz to 800 Hz, gain from 1 to 0.5. Starting values, tune by ear.
 */
export function occlusionFilter(amount: number): { cutoffHz: number; gain: number } {
	const t = unit(amount);
	return { cutoffHz: 20000 * (800 / 20000) ** t, gain: 1 - 0.5 * t };
}

const distanceBetween = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// Audio graph

interface Voice extends VoiceRank {
	source: AudioBufferSourceNode;
	gain: GainNode;
	filter: BiquadFilterNode;
	panner: PannerNode | null;
	send: GainNode | null;
	position: Vec3 | null;
	baseGain: number;
	occlusion: number;
	occlusionTarget: number;
	stopped: boolean;
}

interface Bus {
	/** Set by the player's volume slider. */
	level: GainNode;
	/** Set by duck(). Kept apart so ducking never overwrites the slider. */
	duck: GainNode;
	/** The same two gains for the reverb send, so a muted bus has no echo. */
	wetLevel: GainNode;
	wetDuck: GainNode;
}

interface ReverbSlot {
	convolver: ConvolverNode;
	out: GainNode;
}

const STOP_FADE_SECONDS = 0.01;

export class SfxLayer {
	private readonly context: AudioContext;
	private readonly maxVoices: number;
	private readonly hrtf: boolean;
	private readonly hrtfDistance: number;
	private readonly occlusionSeconds: number;
	private readonly random: () => number;
	private readonly fetchBytes: (url: string) => Promise<ArrayBuffer>;
	private readonly master: GainNode;
	private readonly limiter: DynamicsCompressorNode;
	private readonly buses: Record<BusName, Bus>;
	private readonly reverbIn: GainNode;
	private readonly reverbSlots: [ReverbSlot, ReverbSlot];
	private activeReverb = 0;
	private reverbCall = 0;
	private readonly loading = new Map<string, Promise<void>>();
	private readonly buffers = new Map<string, AudioBuffer>();
	private readonly lastVariation = new Map<SoundDef, number>();
	private readonly lastStart = new Map<SoundDef, number>();
	private voices: Voice[] = [];
	private listener: Vec3 = { x: 0, y: 0, z: 0 };
	private disposed = false;

	constructor(context: AudioContext, options: SfxLayerOptions = {}) {
		this.context = context;
		this.maxVoices = options.maxVoices ?? 24;
		this.hrtf = options.hrtf ?? false;
		this.hrtfDistance = options.hrtfDistance ?? 15;
		this.occlusionSeconds = options.occlusionSeconds ?? 0.1;
		this.random = options.random ?? Math.random;
		this.fetchBytes =
			options.fetch ??
			(async (url) => {
				const response = await fetch(url);
				if (!response.ok) throw new Error(`${response.status} ${url}`);
				return response.arrayBuffer();
			});

		this.limiter = context.createDynamicsCompressor();
		this.limiter.threshold.value = -3;
		this.limiter.knee.value = 0;
		this.limiter.ratio.value = 20;
		this.limiter.attack.value = 0.003;
		this.limiter.release.value = 0.25;
		this.limiter.connect(context.destination);
		this.master = context.createGain();
		this.master.connect(this.limiter);

		this.reverbIn = context.createGain();
		const makeBus = (): Bus => {
			const level = context.createGain();
			const duck = context.createGain();
			level.connect(duck);
			duck.connect(this.master);
			const wetLevel = context.createGain();
			const wetDuck = context.createGain();
			wetLevel.connect(wetDuck);
			wetDuck.connect(this.reverbIn);
			return { level, duck, wetLevel, wetDuck };
		};
		this.buses = {
			music: makeBus(),
			sfx: makeBus(),
			voice: makeBus(),
			ambience: makeBus(),
			ui: makeBus(),
		};

		// The reverb returns into master. Each bus scales its own send.
		const makeSlot = (): ReverbSlot => {
			const convolver = context.createConvolver();
			const out = context.createGain();
			out.gain.value = 0;
			this.reverbIn.connect(convolver);
			convolver.connect(out);
			out.connect(this.master);
			return { convolver, out };
		};
		this.reverbSlots = [makeSlot(), makeSlot()];
	}

	/** Input node of a bus, to route other audio into the same mix. */
	busInput(name: BusName): AudioNode {
		return this.buses[name].level;
	}

	setBusGain(name: BusName | 'master', value: number): void {
		const nodes = name === 'master' ? [this.master] : [this.buses[name].level, this.buses[name].wetLevel];
		for (const node of nodes) node.gain.setTargetAtTime(unit(value), this.context.currentTime, 0.02);
	}

	/** depth 0.6 lowers the bus to 40%. depth 0 restores it. */
	duck(name: BusName, depth: number, seconds = 0.2): void {
		const target = 1 - unit(depth);
		for (const node of [this.buses[name].duck, this.buses[name].wetDuck]) {
			node.gain.setTargetAtTime(target, this.context.currentTime, seconds / 3);
		}
	}

	/**
	 * Crossfades to another impulse response (a reverb zone). null is dry. The
	 * last call wins, even when an earlier one finishes loading after it.
	 */
	async setReverb(url: string | null, fadeSeconds = 1): Promise<void> {
		const call = ++this.reverbCall;
		if (url !== null) await this.loadUrl(url);
		if (this.disposed || call !== this.reverbCall) return;
		const next = 1 - this.activeReverb;
		const now = this.context.currentTime;
		const tau = fadeSeconds / 3;
		const incoming = this.reverbSlots[next];
		const outgoing = this.reverbSlots[this.activeReverb];
		incoming.convolver.buffer = url === null ? null : (this.buffers.get(url) ?? null);
		incoming.out.gain.setTargetAtTime(url === null ? 0 : 1, now, tau);
		outgoing.out.gain.setTargetAtTime(0, now, tau);
		this.activeReverb = next;
	}

	load(sound: SoundDef): Promise<void[]> {
		return Promise.all(sound.urls.map((url) => this.loadUrl(url)));
	}

	get voiceCount(): number {
		return this.voices.length;
	}

	setListener(position: Vec3, forward: Vec3, up: Vec3 = { x: 0, y: 1, z: 0 }): void {
		this.listener = { ...position };
		const listener = this.context.listener;
		// Firefox has no AudioParam properties on AudioListener (MDN compat data).
		if (listener.positionX) {
			listener.positionX.value = position.x;
			listener.positionY.value = position.y;
			listener.positionZ.value = position.z;
			listener.forwardX.value = forward.x;
			listener.forwardY.value = forward.y;
			listener.forwardZ.value = forward.z;
			listener.upX.value = up.x;
			listener.upY.value = up.y;
			listener.upZ.value = up.z;
		} else {
			listener.setPosition(position.x, position.y, position.z);
			listener.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
		}
	}

	play(sound: SoundDef, options: PlayOptions = {}): VoiceHandle | null {
		if (this.disposed || sound.urls.length === 0) return null;
		const now = this.context.currentTime;
		const last = this.lastStart.get(sound);
		if (last !== undefined && (now - last) * 1000 < (sound.cooldownMs ?? 0)) return null;

		const position = options.position ? { ...options.position } : null;
		const distance = position ? distanceBetween(position, this.listener) : 0;
		const maxDistance = sound.maxDistance ?? 50;
		if (!sound.loop && distance > maxDistance) return null;

		const index = pickVariation(sound.urls.length, this.lastVariation.get(sound) ?? null, this.random);
		const url = sound.urls[index];
		const buffer = this.buffers.get(url);
		if (!buffer) {
			this.loadUrl(url).catch((error: unknown) => console.warn('sfx load failed', url, error));
			return null;
		}

		const priority = sound.priority ?? 0;
		// Positions moved since the voices started, so rank them on current distance.
		for (const voice of this.voices) {
			voice.distance = voice.position ? distanceBetween(voice.position, this.listener) : 0;
		}
		const admission = admitVoice(this.voices, { priority, distance }, this.maxVoices);
		if (!admission.play) return null;
		if (admission.steal !== null) this.stopVoice(this.voices[admission.steal]);

		const source = this.context.createBufferSource();
		source.buffer = buffer;
		source.loop = sound.loop ?? false;
		source.playbackRate.value = semitonesToRate(jitter(sound.pitchJitterSemitones ?? 0, this.random));
		const gain = this.context.createGain();
		const baseGain = (sound.gain ?? 1) * dbToGain(jitter(sound.gainJitterDb ?? 0, this.random));
		const occlusion = unit(options.occlusion ?? 0);
		const filtered = occlusionFilter(occlusion);
		gain.gain.value = baseGain * filtered.gain;
		const filter = this.context.createBiquadFilter();
		filter.type = 'lowpass';
		filter.frequency.value = filtered.cutoffHz;
		source.connect(gain);
		gain.connect(filter);

		let tail: AudioNode = filter;
		let panner: PannerNode | null = null;
		if (position) {
			panner = this.context.createPanner();
			panner.panningModel = this.hrtf && distance <= this.hrtfDistance ? 'HRTF' : 'equalpower';
			panner.distanceModel = 'linear';
			panner.refDistance = sound.refDistance ?? 1;
			panner.maxDistance = maxDistance;
			filter.connect(panner);
			tail = panner;
		}
		const bus = this.buses[sound.bus ?? 'sfx'];
		tail.connect(bus.level);
		let send: GainNode | null = null;
		if (sound.reverbSend) {
			send = this.context.createGain();
			send.gain.value = sound.reverbSend;
			tail.connect(send);
			send.connect(bus.wetLevel);
		}

		const voice: Voice = {
			priority,
			distance,
			startedAt: now,
			source,
			gain,
			filter,
			panner,
			send,
			position,
			baseGain,
			occlusion,
			occlusionTarget: occlusion,
			stopped: false,
		};
		if (position) this.movePanner(voice, position);
		source.onended = () => this.release(voice);
		source.start();
		this.voices.push(voice);
		this.lastStart.set(sound, now);
		this.lastVariation.set(sound, index);

		return {
			setPosition: (next) => this.movePanner(voice, next),
			setOcclusion: (amount) => {
				voice.occlusionTarget = unit(amount);
			},
			stop: () => this.stopVoice(voice),
			isPlaying: () => !voice.stopped,
		};
	}

	update(dtSeconds: number): void {
		for (const voice of this.voices) {
			if (voice.occlusion === voice.occlusionTarget) continue;
			let next = smoothToward(voice.occlusion, voice.occlusionTarget, dtSeconds, this.occlusionSeconds);
			if (Math.abs(next - voice.occlusionTarget) < 0.001) next = voice.occlusionTarget;
			voice.occlusion = next;
			const filtered = occlusionFilter(next);
			voice.filter.frequency.value = filtered.cutoffHz;
			voice.gain.gain.value = voice.baseGain * filtered.gain;
		}
	}

	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		for (const voice of [...this.voices]) {
			voice.source.onended = null;
			voice.source.stop();
			this.release(voice);
		}
		for (const bus of Object.values(this.buses)) {
			for (const node of Object.values(bus)) node.disconnect();
		}
		for (const slot of this.reverbSlots) {
			slot.convolver.disconnect();
			slot.out.disconnect();
		}
		this.reverbIn.disconnect();
		this.master.disconnect();
		this.limiter.disconnect();
		this.buffers.clear();
		this.loading.clear();
	}

	private loadUrl(url: string): Promise<void> {
		let pending = this.loading.get(url);
		if (!pending) {
			pending = this.fetchBytes(url)
				.then((bytes) => this.context.decodeAudioData(bytes))
				.then((buffer) => {
					if (!this.disposed) this.buffers.set(url, buffer);
				})
				.catch((error: unknown) => {
					this.loading.delete(url);
					throw error;
				});
			this.loading.set(url, pending);
		}
		return pending;
	}

	private movePanner(voice: Voice, position: Vec3): void {
		if (!voice.panner) return;
		voice.position = { ...position };
		voice.panner.positionX.value = position.x;
		voice.panner.positionY.value = position.y;
		voice.panner.positionZ.value = position.z;
	}

	/** Short fade, so a stolen or stopped voice does not click. */
	private stopVoice(voice: Voice): void {
		if (voice.stopped) return;
		voice.stopped = true;
		this.voices = this.voices.filter((other) => other !== voice);
		const now = this.context.currentTime;
		voice.gain.gain.setTargetAtTime(0, now, STOP_FADE_SECONDS);
		voice.source.stop(now + STOP_FADE_SECONDS * 5);
	}

	private release(voice: Voice): void {
		voice.stopped = true;
		this.voices = this.voices.filter((other) => other !== voice);
		voice.source.disconnect();
		voice.gain.disconnect();
		voice.filter.disconnect();
		voice.panner?.disconnect();
		voice.send?.disconnect();
	}
}
