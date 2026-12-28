/**
 * Sound made by Web Audio, with no files: a baião (triangle, zabumba, a rabeca
 * line) whose layers come in with the danger, and one small synth per event.
 *
 * Rules taken from elevenlabs-sound-music: separate music and effect buses, a
 * cap on voices with a rest per sound, a little variation, layers in step with
 * one clock, and nothing before the first press.
 */

const STEP = 60 / 104 / 4;
/** Sixteen steps of a bar. */
const TRIANGLE = [1, 1, 3, 1, 1, 1, 3, 1, 1, 1, 3, 1, 1, 1, 3, 1];
const DRUM = [3, 0, 0, 2, 0, 0, 3, 0, 3, 0, 0, 2, 0, 0, 1, 0];
const STICK = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1];
/** The scale of the backlands: a raised fourth and a flat seventh, on A. */
const SCALE = [0, 2, 4, 6, 7, 9, 10, 12, 14, 16];
const TUNE = [
	[4, -1, 4, 5, 6, -1, 5, 4, 3, -1, 2, -1, 4, -1, -1, -1],
	[4, -1, 4, 5, 6, -1, 7, 6, 5, -1, 4, -1, 2, -1, -1, -1],
	[7, -1, 7, 8, 7, -1, 6, 5, 4, -1, 3, -1, 4, -1, 2, -1],
	[2, -1, 3, 2, 1, -1, 2, -1, 0, -1, -1, -1, 0, -1, -1, -1],
];
const note = (degree: number) => 220 * 2 ** (SCALE[degree]! / 12);

export function createSound() {
	let audio: AudioContext | undefined;
	let music: GainNode;
	let effects: GainNode;
	let noise: AudioBuffer;
	let layers: { drum: GainNode; tune: GainNode };
	let next = 0;
	let beat = 0;
	let voices = 0;
	let on = true;
	let timer: ReturnType<typeof setInterval> | undefined;
	const rested = new Map<string, number>();
	const level = () => (on ? { music: 0.55, effects: 0.6 } : { music: 0, effects: 0 });
	const startBars = () => {
		next = audio!.currentTime + 0.08;
		timer = setInterval(bar, 40);
	};

	const envelope = (out: AudioNode, at: number, peak: number, attack: number, fall: number) => {
		const gain = audio!.createGain();
		gain.gain.setValueAtTime(0.0001, at);
		gain.gain.exponentialRampToValueAtTime(peak, at + attack);
		gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + fall);
		gain.connect(out);
		return gain;
	};
	const tone = (out: AudioNode, at: number, type: OscillatorType, from: number, to: number, length: number, peak: number, attack = 0.004) => {
		const osc = audio!.createOscillator();
		osc.type = type;
		osc.frequency.setValueAtTime(from, at);
		osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + length);
		osc.connect(envelope(out, at, peak, attack, length));
		osc.start(at);
		osc.stop(at + attack + length + 0.02);
		return osc;
	};
	const hiss = (out: AudioNode, at: number, filter: BiquadFilterType, from: number, to: number, length: number, peak: number, attack = 0.004, q = 0.8) => {
		const source = audio!.createBufferSource();
		source.buffer = noise;
		source.loop = true;
		const shape = audio!.createBiquadFilter();
		shape.type = filter;
		shape.Q.value = q;
		shape.frequency.setValueAtTime(from, at);
		shape.frequency.exponentialRampToValueAtTime(to, at + length);
		source.connect(shape).connect(envelope(out, at, peak, attack, length));
		source.start(at, Math.random());
		source.stop(at + attack + length + 0.02);
	};

	function bar() {
		if (!audio) return;
		while (next < audio.currentTime + 0.14) {
			const i = beat % 16;
			const at = next + (i % 2 ? STEP * 0.14 : 0);
			// Triangle: damped, damped, open, damped.
			const ring = TRIANGLE[i]!;
			tone(music, at, 'triangle', 4180, 4170, ring === 3 ? 0.22 : 0.035, ring === 3 ? 0.035 : 0.02, 0.001);
			tone(music, at, 'sine', 6720, 6700, ring === 3 ? 0.18 : 0.025, 0.012, 0.001);
			const hit = DRUM[i]!;
			if (hit) tone(layers.drum, at, 'sine', hit === 3 ? 118 : 96, hit === 3 ? 52 : 62, hit === 3 ? 0.26 : 0.14, hit === 1 ? 0.2 : 0.42);
			if (STICK[i]) hiss(layers.drum, at, 'bandpass', 2300, 1500, 0.05, 0.16, 0.001, 1.6);
			const degree = TUNE[Math.floor(beat / 16) % 4]![i]!;
			if (degree >= 0) for (const [spread, level] of [[1, 0.05], [1.004, 0.04]] as const) {
				const osc = tone(layers.tune, at, 'sawtooth', note(degree) * 2 * spread, note(degree) * 2 * spread, STEP * 1.7, level, 0.02);
				const bow = audio.createOscillator();
				const depth = audio.createGain();
				bow.frequency.value = 6;
				depth.gain.value = 5;
				bow.connect(depth).connect(osc.frequency);
				bow.start(at);
				bow.stop(at + STEP * 2);
			}
			next += STEP;
			beat += 1;
		}
	}

	const SOUNDS: Record<string, (at: number, out: AudioNode, vary: number) => void> = {
		slash: (at, out, v) => hiss(out, at, 'bandpass', 900 * v, 4200 * v, 0.13, 0.32, 0.03, 1.2),
		hit: (at, out, v) => { tone(out, at, 'triangle', 210 * v, 70, 0.12, 0.6); hiss(out, at, 'lowpass', 3800, 500, 0.09, 0.45); },
		crit: (at, out, v) => { tone(out, at, 'triangle', 170 * v, 45, 0.26, 0.85); hiss(out, at, 'lowpass', 6000, 300, 0.22, 0.6); tone(out, at, 'square', 1240 * v, 620, 0.1, 0.09); },
		parry: (at, out, v) => { for (const f of [1760, 2637, 3951]) tone(out, at, 'sine', f * v, f * v * 0.995, 0.5, 0.16, 0.001); hiss(out, at, 'highpass', 5000, 7000, 0.05, 0.3); },
		hurt: (at, out) => { tone(out, at, 'sawtooth', 320, 90, 0.24, 0.3); hiss(out, at, 'lowpass', 1500, 200, 0.18, 0.5); },
		fire: (at, out, v) => hiss(out, at, 'bandpass', 500 * v, 1900, 0.32, 0.5, 0.02, 0.7),
		throw: (at, out, v) => tone(out, at, 'square', 260 * v, 620, 0.12, 0.09),
		boom: (at, out) => { tone(out, at, 'sine', 120, 34, 0.55, 0.95); hiss(out, at, 'lowpass', 2600, 120, 0.6, 0.75); },
		bolt: (at, out) => { hiss(out, at + 0.07, 'highpass', 6500, 900, 0.36, 0.75, 0.001); tone(out, at + 0.07, 'sawtooth', 900, 50, 0.24, 0.3, 0.001); },
		quake: (at, out) => { tone(out, at + 0.06, 'sine', 88, 28, 0.7, 1); hiss(out, at + 0.06, 'lowpass', 900, 80, 0.6, 0.8); },
		slam: (at, out) => { tone(out, at, 'sine', 80, 24, 0.85, 1); hiss(out, at, 'lowpass', 1300, 70, 0.75, 0.9); },
		ice: (at, out) => { for (let i = 0; i < 7; i++) tone(out, at + 0.28 + i * 0.03, 'sine', 1900 + i * 420, 2500 + i * 420, 0.24, 0.08, 0.002); hiss(out, at, 'highpass', 1500, 7000, 0.36, 0.2, 0.2); },
		heal: (at, out) => [4, 6, 7, 9].forEach((degree, i) => tone(out, at + i * 0.075, 'triangle', note(degree) * 2, note(degree) * 2, 0.34, 0.2)),
		ember: (at, out, v) => { tone(out, at, 'square', 1320 * v, 1320 * v, 0.05, 0.07); tone(out, at + 0.05, 'square', 1980 * v, 1980 * v, 0.12, 0.07); },
		warn: (at, out) => { tone(out, at, 'square', 740, 740, 0.06, 0.09); tone(out, at + 0.09, 'square', 880, 880, 0.07, 0.09); },
		swipe: (at, out, v) => hiss(out, at, 'bandpass', 500 * v, 1500, 0.14, 0.28, 0.02),
		poof: (at, out, v) => { hiss(out, at, 'lowpass', 1800 * v, 250, 0.35, 0.5, 0.01); tone(out, at + 0.05, 'triangle', 520 * v, 180, 0.2, 0.18); },
		rise: (at, out) => { tone(out, at, 'sine', 180, 720, 0.4, 0.13, 0.1); },
		night: (at, out) => [0, 4, 7].forEach((degree, i) => tone(out, at + i * 0.12, 'triangle', note(degree), note(degree), 0.5, 0.22)),
		dawn: (at, out) => [4, 5, 7, 9].forEach((degree, i) => tone(out, at + i * 0.1, 'triangle', note(degree), note(degree), 0.42, 0.2)),
	};

	return {
		get on() {
			return on;
		},
		/** From a press only: browsers keep a page silent until then. */
		unlock() {
			if (!audio) {
				audio = new AudioContext();
				const squeeze = audio.createDynamicsCompressor();
				squeeze.connect(audio.destination);
				music = audio.createGain();
				effects = audio.createGain();
				music.gain.value = level().music;
				effects.gain.value = level().effects;
				music.connect(squeeze);
				effects.connect(squeeze);
				layers = { drum: audio.createGain(), tune: audio.createGain() };
				layers.drum.gain.value = 0.0001;
				layers.tune.gain.value = 0.0001;
				layers.drum.connect(music);
				layers.tune.connect(music);
				noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
				const data = noise.getChannelData(0);
				for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
				startBars();
			}
			void audio.resume();
		},
		/** 0 at rest, 1 in a crowd: the drum comes first, then the rabeca. */
		danger(level: number) {
			if (!audio) return;
			layers.drum.gain.setTargetAtTime(level > 0.05 ? 0.95 : 0.0001, audio.currentTime, 0.4);
			layers.tune.gain.setTargetAtTime(level > 0.45 ? 0.85 : 0.0001, audio.currentTime, 0.7);
		},
		play(kind: string, late = 0) {
			const make = SOUNDS[kind];
			if (!audio || !on || !make || audio.state !== 'running') return;
			const at = audio.currentTime + late;
			if ((rested.get(kind) ?? 0) > at || voices > 20) return;
			rested.set(kind, at + 0.06);
			voices += 1;
			setTimeout(() => (voices -= 1), 500);
			make(at, effects, 0.94 + Math.random() * 0.12);
		},
		set(value: boolean) {
			on = value;
			if (!audio) return;
			music.gain.setTargetAtTime(level().music, audio.currentTime, 0.05);
			effects.gain.setTargetAtTime(level().effects, audio.currentTime, 0.05);
		},
		/** Hidden tab or off screen. */
		pause(still: boolean) {
			if (!audio) return;
			if (still) {
				clearInterval(timer);
				timer = undefined;
				void audio.suspend();
			} else if (!timer) {
				void audio.resume();
				startBars();
			}
		},
	};
}
