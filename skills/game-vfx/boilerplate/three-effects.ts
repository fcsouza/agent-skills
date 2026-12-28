// Verified against: three 0.188.0 (2026-12-28)
/**
 * HD effects for three.js on `WebGLRenderer`: a burst of GPU sprites, a slash
 * arc and a ground shockwave ring. Checked on three 0.188.0.
 *
 * Each effect is a function of its age: `setAge(seconds)` sets one uniform, so
 * a late join, a replay or a slow frame costs nothing and draws the same
 * picture. Blending is premultiplied (ONE, ONE_MINUS_SRC_ALPHA): `additive` 1
 * only adds light, 0 covers, and one material does both. Additive light vanishes
 * over snow, so keep some cover on what a player must see.
 *
 * Pass the module: `createBurst(THREE, ...)`. Copy `seeded-rng.ts` with this
 * file; it imports nothing from three. `ShaderMaterial` does not run on
 * `WebGPURenderer`; rewrite in TSL there (`references/engines.md`).
 *
 * Units: seconds and world units, y up.
 */

import { rngStream } from './seeded-rng';

interface GeometryLike {
	setAttribute(name: string, attribute: never): unknown;
	setIndex(index: number[]): unknown;
	dispose(): void;
}

interface MaterialLike {
	uniforms: Record<string, { value: unknown }>;
	dispose(): void;
}

export interface ThreeLike<M extends { frustumCulled: boolean }> {
	BufferGeometry: new () => GeometryLike;
	InstancedBufferGeometry: new () => GeometryLike & { instanceCount: number };
	BufferAttribute: new (array: never, itemSize: number) => object;
	InstancedBufferAttribute: new (array: never, itemSize: number) => object;
	ShaderMaterial: new (parameters: never) => MaterialLike;
	Mesh: new (geometry: never, material: never) => M;
	Color: new (hex: number) => object;
	CustomBlending: number;
	OneFactor: number;
	OneMinusSrcAlphaFactor: number;
	DoubleSide: number;
}

export interface Effect<M> {
	/** Add it to the scene; position and rotate it as any mesh. */
	object: M;
	duration: number;
	setAge(seconds: number): void;
	setOpacity(opacity: number): void;
	dispose(): void;
}

/** Value noise, then the two outputs every effect ends with. */
const COMMON = /* glsl */ `
	uniform float uOpacity;
	uniform float uAdditive;
	uniform float uSeed;
	float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed) * 43758.5453); }
	float noise(vec2 p) {
		vec2 i = floor(p);
		vec2 f = fract(p);
		f = f * f * (3.0 - 2.0 * f);
		return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
			mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
	}
	// Eats the shape away as t goes from 0 to 1, instead of only fading it.
	float erode(float n, float t) { return smoothstep(t, t + 0.12, n * 0.88 + 0.12 * (1.0 - t)); }
`;

// Convert to the output colour space before premultiplying, never after.
const OUTPUT = /* glsl */ `
	gl_FragColor = vec4(color, 1.0);
	#include <colorspace_fragment>
	float a = alpha * uOpacity;
	gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - uAdditive));
`;

function build<M extends { frustumCulled: boolean }>(
	THREE: ThreeLike<M>,
	geometry: GeometryLike,
	options: {
		duration: number;
		seed: number;
		additive: number;
		uniforms: Record<string, { value: unknown }>;
		vertex: string;
		fragment: string;
	},
): Effect<M> {
	const uniforms = {
		uAge: { value: 0 },
		uOpacity: { value: 1 },
		uAdditive: { value: options.additive },
		uSeed: { value: rngStream(options.seed, 'noise').next() * 100 },
		...options.uniforms,
	};
	const material = new THREE.ShaderMaterial({
		uniforms,
		vertexShader: options.vertex,
		fragmentShader: options.fragment,
		transparent: true,
		depthWrite: false,
		side: THREE.DoubleSide,
		forceSinglePass: true,
		blending: THREE.CustomBlending,
		blendSrc: THREE.OneFactor,
		blendDst: THREE.OneMinusSrcAlphaFactor,
	} as never);
	const mesh = new THREE.Mesh(geometry as never, material as never);
	// The shader moves the vertices, so the CPU bounds mean nothing.
	mesh.frustumCulled = false;
	const age = uniforms.uAge;
	const opacity = uniforms.uOpacity;
	return {
		object: mesh,
		duration: options.duration,
		setAge: (seconds) => {
			age.value = seconds;
		},
		setOpacity: (value) => {
			opacity.value = value;
		},
		dispose: () => {
			geometry.dispose();
			material.dispose();
		},
	};
}

export interface BurstOptions {
	seed: number;
	count?: number;
	life?: [number, number];
	speed?: [number, number];
	/** Downward acceleration. */
	gravity?: number;
	drag?: number;
	size?: number;
	hot?: number;
	cool?: number;
	additive?: number;
}

/** Sparks or embers in all directions from the origin. */
export function createBurst<M extends { frustumCulled: boolean }>(
	THREE: ThreeLike<M>,
	options: BurstOptions,
): Effect<M> {
	const count = options.count ?? 60;
	const life = options.life ?? [0.25, 0.7];
	const speed = options.speed ?? [2, 7];
	const random = rngStream(options.seed, 'burst');
	const velocity = new Float32Array(count * 3);
	const timing = new Float32Array(count * 2);
	for (let i = 0; i < count; i++) {
		// Uniform on the sphere.
		const y = random.range(-1, 1);
		const turn = random.range(0, Math.PI * 2);
		const flat = Math.sqrt(1 - y * y);
		const s = random.range(speed[0], speed[1]);
		velocity.set([Math.cos(turn) * flat * s, y * s, Math.sin(turn) * flat * s], i * 3);
		timing.set([random.range(life[0], life[1]), random.range(0.6, 1.4)], i * 2);
	}
	const geometry = new THREE.InstancedBufferGeometry();
	geometry.setAttribute(
		'position',
		new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]) as never, 3) as never,
	);
	geometry.setIndex([0, 1, 2, 0, 2, 3]);
	geometry.setAttribute('aVelocity', new THREE.InstancedBufferAttribute(velocity as never, 3) as never);
	geometry.setAttribute('aTiming', new THREE.InstancedBufferAttribute(timing as never, 2) as never);
	geometry.instanceCount = count;

	return build(THREE, geometry, {
		duration: life[1],
		seed: options.seed,
		additive: options.additive ?? 0.8,
		uniforms: {
			uGravity: { value: options.gravity ?? 6 },
			uDrag: { value: options.drag ?? 3 },
			uSize: { value: options.size ?? 0.12 },
			uHot: { value: new THREE.Color(options.hot ?? 0xfff2b0) },
			uCool: { value: new THREE.Color(options.cool ?? 0xe8481c) },
		},
		vertex: /* glsl */ `
			uniform float uAge, uGravity, uDrag, uSize;
			attribute vec3 aVelocity;
			attribute vec2 aTiming;
			varying vec2 vUv;
			varying float vLife;
			varying float vId;
			void main() {
				vLife = uAge / aTiming.x;
				vUv = position.xy;
				vId = aTiming.x * 91.7 + aTiming.y * 13.1;
				if (uAge < 0.0 || vLife >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
				float f = uDrag > 0.0 ? (1.0 - exp(-uDrag * uAge)) / uDrag : uAge;
				vec3 p = aVelocity * f;
				p.y -= uDrag > 0.0 ? uGravity / uDrag * (uAge - f) : 0.5 * uGravity * uAge * uAge;
				vec4 view = modelViewMatrix * vec4(p, 1.0);
				view.xy += position.xy * uSize * aTiming.y * (1.0 - 0.6 * vLife);
				gl_Position = projectionMatrix * view;
			}`,
		fragment: /* glsl */ `
			uniform vec3 uHot, uCool;
			varying vec2 vUv;
			varying float vLife;
			varying float vId;
			${COMMON}
			void main() {
				float d = length(vUv);
				float alpha = smoothstep(1.0, 0.45, d) * erode(noise(vUv * 1.6 + vId), max(0.0, vLife * 1.3 - 0.3));
				vec3 color = mix(uHot, uCool, smoothstep(0.05, 0.6, vLife + d * 0.3));
				${OUTPUT}
			}`,
	});
}

/** A grid of `segments` quads with uv (along, across); the shaders shape it. */
function strip<M extends { frustumCulled: boolean }>(THREE: ThreeLike<M>, segments: number): GeometryLike {
	const position = new Float32Array((segments + 1) * 6);
	const index: number[] = [];
	for (let i = 0; i <= segments; i++) {
		position.set([i / segments, 0, 0, i / segments, 1, 0], i * 6);
		if (i < segments) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.BufferAttribute(position as never, 3) as never);
	geometry.setIndex(index);
	return geometry;
}

export interface SlashOptions {
	seed: number;
	radius?: number;
	width?: number;
	/** Radians swept, centred on +x, in the XY plane. */
	arc?: number;
	color?: number;
	rim?: number;
	/** Sweep, hold and tail, in seconds. Contact is the end of the sweep. */
	sweep?: number;
	hold?: number;
	tail?: number;
	additive?: number;
}

/** A crescent that sweeps to the contact, holds, then the tail eats it. */
export function createSlashArc<M extends { frustumCulled: boolean }>(
	THREE: ThreeLike<M>,
	options: SlashOptions,
): Effect<M> {
	const sweep = options.sweep ?? 0.06;
	const hold = options.hold ?? 0.06;
	const tail = options.tail ?? 0.18;
	return build(THREE, strip(THREE, 48), {
		duration: sweep + hold + tail,
		seed: options.seed,
		additive: options.additive ?? 0.15,
		uniforms: {
			uRadius: { value: options.radius ?? 1.4 },
			uWidth: { value: options.width ?? 0.5 },
			uArc: { value: options.arc ?? 2.6 },
			uSweep: { value: sweep },
			uHold: { value: sweep + hold },
			uTail: { value: tail },
			uColor: { value: new THREE.Color(options.color ?? 0x1466d8) },
			uRim: { value: new THREE.Color(options.rim ?? 0xc8ecff) },
		},
		vertex: /* glsl */ `
			uniform float uRadius, uWidth, uArc;
			varying vec2 vUv;
			void main() {
				vUv = position.xy;
				// From +arc/2 down to -arc/2: a downward cut when it faces the camera.
				float angle = (0.5 - position.x) * uArc;
				float r = uRadius - uWidth * (1.0 - position.y);
				gl_Position = projectionMatrix * modelViewMatrix * vec4(cos(angle) * r, sin(angle) * r, 0.0, 1.0);
			}`,
		fragment: /* glsl */ `
			uniform float uAge, uSweep, uHold, uTail;
			uniform vec3 uColor, uRim;
			varying vec2 vUv;
			${COMMON}
			void main() {
				float head = 1.0 - pow(1.0 - clamp(uAge / uSweep, 0.0, 1.0), 4.0);
				float gone = clamp((uAge - uHold) / uTail, 0.0, 1.0);
				float back = gone * gone;
				float along = (vUv.x - back) / max(head - back, 1e-4);
				if (uAge < 0.0 || gone >= 1.0 || along < 0.0 || along > 1.0) discard;
				// Thin at the tail, full just behind the blade.
				float thickness = pow(along, 0.7) * (1.0 - pow(along, 8.0)) * (1.0 - 0.55 * gone);
				float inner = 1.0 - thickness;
				float alpha = smoothstep(inner, inner + 0.04, vUv.y) * smoothstep(1.0, 0.96, vUv.y);
				alpha *= erode(noise(vUv * vec2(26.0, 4.0)), gone * (1.2 - along * 0.5));
				float depth = (vUv.y - inner) / max(thickness, 1e-4);
				alpha *= mix(0.35, 1.0, depth);
				vec3 color = mix(uColor, uRim, smoothstep(0.55, 0.85, depth) * (1.0 - gone));
				if (alpha <= 0.0) discard;
				${OUTPUT}
			}`,
	});
}

export interface RingOptions {
	seed: number;
	radius?: number;
	width?: number;
	seconds?: number;
	color?: number;
	additive?: number;
}

/** A ring on the ground (XZ plane) that grows to `radius`, thins and breaks up. */
export function createRing<M extends { frustumCulled: boolean }>(
	THREE: ThreeLike<M>,
	options: RingOptions,
): Effect<M> {
	const seconds = options.seconds ?? 0.45;
	return build(THREE, strip(THREE, 96), {
		duration: seconds,
		seed: options.seed,
		additive: options.additive ?? 0.05,
		uniforms: {
			uRadius: { value: options.radius ?? 2 },
			uWidth: { value: options.width ?? 0.35 },
			uSeconds: { value: seconds },
			uColor: { value: new THREE.Color(options.color ?? 0xe8720c) },
		},
		vertex: /* glsl */ `
			uniform float uAge, uRadius, uWidth, uSeconds;
			varying vec2 vUv;
			varying vec2 vDir;
			void main() {
				float t = clamp(uAge / uSeconds, 0.0, 1.0);
				float angle = position.x * 6.2831853;
				vUv = position.xy;
				vDir = vec2(cos(angle), sin(angle));
				float grow = 1.0 - pow(1.0 - t, 3.0);
				float r = max(0.0, uRadius * grow - uWidth * (1.0 - t * 0.7) * (1.0 - position.y));
				gl_Position = projectionMatrix * modelViewMatrix * vec4(vDir.x * r, 0.0, vDir.y * r, 1.0);
			}`,
		fragment: /* glsl */ `
			uniform float uAge, uSeconds;
			uniform vec3 uColor;
			varying vec2 vUv;
			varying vec2 vDir;
			${COMMON}
			void main() {
				float t = uAge / uSeconds;
				if (t < 0.0 || t >= 1.0) discard;
				// Noise on the direction, so the circle has no seam.
				float alpha = erode(noise(vDir * 7.0 + vUv.y), max(0.0, t * 1.4 - 0.4));
				alpha *= smoothstep(0.0, 0.5, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
				vec3 color = mix(uColor, vec3(1.0, 0.85, 0.45), smoothstep(0.6, 0.95, vUv.y) * (1.0 - t));
				${OUTPUT}
			}`,
	});
}
