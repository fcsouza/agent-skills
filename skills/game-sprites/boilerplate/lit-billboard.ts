// Verified against: three 0.188.0 (2026-12-28)
/**
 * A flat sprite that takes light and casts a shadow in a three.js scene: an
 * alpha-tested plane that turns about the vertical axis only, a normal map,
 * atlas frames, mirroring, and a soft contact blob under the feet.
 *
 * `THREE.Sprite` cannot cast shadows, so this is a `Mesh`. Pass your own
 * namespace (`import * as THREE from 'three'`); this file imports nothing.
 * Tested with `WebGLRenderer`. `WebGPURenderer` was not run.
 *
 * Contract
 * - `root.position` is the foot contact point on the ground. World up is +y.
 * - `pivot` and frame rectangles are in atlas pixels, origin top left, y down,
 *   as in `anim-types.ts`. Every frame has the same size.
 * - Call `face(camera)` each frame before rendering. `root` must not be rotated.
 * - The scene needs `renderer.shadowMap.enabled`, a light with `castShadow`,
 *   and a ground with `receiveShadow`. A key light near the camera's side
 *   gives the widest shadow: a light from the side sees the plane edge on.
 */

interface Disposable {
	dispose(): void;
}
interface Object3DLike {
	position: { set(x: number, y: number, z: number): unknown };
	rotation: { x: number; y: number };
	scale: { x: number; y: number };
	add(...objects: never[]): unknown;
	castShadow: boolean;
	receiveShadow: boolean;
}
interface TextureLike extends Disposable {
	clone(): TextureLike;
	offset: { set(x: number, y: number): unknown };
	repeat: { set(x: number, y: number): unknown };
	colorSpace: string;
	magFilter: number;
	minFilter: number;
	generateMipmaps: boolean;
	needsUpdate: boolean;
}
export interface ThreeLike {
	Group: new () => Object3DLike;
	Mesh: new (geometry: never, material: never) => Object3DLike;
	PlaneGeometry: new (width: number, height: number) => Disposable & { translate(x: number, y: number, z: number): unknown };
	MeshLambertMaterial: new (parameters: never) => Disposable;
	MeshBasicMaterial: new (parameters: never) => Disposable;
	DataTexture: new (data: Uint8Array<ArrayBuffer>, width: number, height: number) => Disposable & { needsUpdate: boolean };
	DoubleSide: number;
	NearestFilter: number;
	LinearFilter: number;
	LinearMipmapLinearFilter: number;
	SRGBColorSpace: string;
	NoColorSpace: string;
}

export interface Rect {
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface LitBillboardOptions<T> {
	/** The colour atlas, loaded. It is cloned, so actors can share it. */
	map: T;
	/** The matching normal atlas (normals.ts), same layout. */
	normalMap?: T;
	/** Light the drawing gives off by itself (anim `emission` frames), same layout. */
	emissiveMap?: T;
	atlas: { w: number; h: number };
	frame: { w: number; h: number };
	pivot: { x: number; y: number };
	/** World units per sprite pixel. One value for the whole scene. */
	unitsPerPixel: number;
	pixelArt?: boolean;
	/** Share of its own colour the figure keeps in shadow, so a face never turns black. Starting value 0.1. */
	selfLight?: number;
	/** Downward camera angle in radians. The plane is stretched by 1/cos so the art keeps its height on screen. */
	cameraPitch?: number;
	/** Body width in sprite pixels, for the contact blob. 0 turns it off. Starting value: 0.5 of the frame. */
	blobWidth?: number;
}

/** A round, soft dark spot, drawn into a texture so no file is needed. */
function blobPixels(size: number): Uint8Array<ArrayBuffer> {
	const data = new Uint8Array(size * size * 4);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const d = Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2;
			data[(y * size + x) * 4 + 3] = Math.round(Math.max(0, 1 - d * d) * 255);
		}
	}
	return data;
}

export function createLitBillboard<N extends ThreeLike, T extends TextureLike>(three: N, options: LitBillboardOptions<T>) {
	const { atlas, frame, pivot, unitsPerPixel, pixelArt = false, selfLight = 0.1, cameraPitch = 0 } = options;
	const blobWidth = options.blobWidth ?? frame.w * 0.5;

	const textures: TextureLike[] = [];
	const own = (source: T | undefined, colorSpace: string) => {
		if (!source) return undefined;
		const texture = source.clone();
		texture.colorSpace = colorSpace;
		texture.magFilter = pixelArt ? three.NearestFilter : three.LinearFilter;
		// Mipmaps blend neighbouring frames and thin the cut-out far away.
		texture.minFilter = pixelArt ? three.NearestFilter : three.LinearMipmapLinearFilter;
		texture.generateMipmaps = !pixelArt;
		texture.needsUpdate = true;
		textures.push(texture);
		return texture;
	};
	const map = own(options.map, three.SRGBColorSpace);
	const normalMap = own(options.normalMap, three.NoColorSpace);
	const emissive = own(options.emissiveMap, three.SRGBColorSpace);

	const width = frame.w * unitsPerPixel;
	const height = frame.h * unitsPerPixel;
	const geometry = new three.PlaneGeometry(width, height);
	// Put the pivot at the origin.
	geometry.translate(width / 2 - pivot.x * unitsPerPixel, pivot.y * unitsPerPixel - height / 2, 0);
	const material = new three.MeshLambertMaterial({
		map,
		...(normalMap ? { normalMap } : {}),
		emissiveMap: emissive ?? map,
		emissive: 0xffffff,
		emissiveIntensity: emissive ? 1 : selfLight,
		alphaTest: 0.5,
		// The shadow pass draws back faces of a one-sided material, and a plane
		// that faces the light has none to give.
		shadowSide: three.DoubleSide,
	} as never);
	const sprite = new three.Mesh(geometry as never, material as never);
	sprite.castShadow = true;
	sprite.receiveShadow = true;
	sprite.scale.y = 1 / Math.cos(cameraPitch);

	const root = new three.Group();
	root.add(sprite as never);

	const disposables: Disposable[] = [geometry, material];
	if (blobWidth > 0) {
		const size = 32;
		const spot = new three.DataTexture(blobPixels(size), size, size);
		spot.needsUpdate = true;
		const flat = new three.PlaneGeometry(blobWidth * unitsPerPixel, blobWidth * unitsPerPixel * 0.58);
		const dark = new three.MeshBasicMaterial({
			map: spot,
			color: 0x000000,
			transparent: true,
			opacity: 0.5,
			depthWrite: false,
			polygonOffset: true,
			polygonOffsetFactor: -1,
			polygonOffsetUnits: -1,
		} as never);
		const blob = new three.Mesh(flat as never, dark as never);
		blob.rotation.x = -Math.PI / 2;
		blob.position.set(0, 0.002, 0);
		root.add(blob as never);
		disposables.push(spot, flat, dark);
	}

	// A mirrored frame with an off-centre pivot moves the mesh along its own x.
	let offset = 0;
	const place = () => {
		const yaw = sprite.rotation.y;
		sprite.position.set(offset * Math.cos(yaw), 0, -offset * Math.sin(yaw));
	};
	const setFrame = (rect: Rect, mirrored = false) => {
		const u = rect.x / atlas.w;
		const v = 1 - (rect.y + rect.h) / atlas.h;
		const du = rect.w / atlas.w;
		for (const texture of textures) {
			// Mirroring flips the sample, and three.js derives the tangents from the
			// UVs, so the normals follow.
			texture.offset.set(mirrored ? u + du : u, v);
			texture.repeat.set(mirrored ? -du : du, rect.h / atlas.h);
		}
		offset = mirrored ? (2 * pivot.x - frame.w) * unitsPerPixel : 0;
		place();
	};
	setFrame({ x: 0, y: 0, w: frame.w, h: frame.h });

	return {
		root: root as InstanceType<N['Group']>,
		mesh: sprite as InstanceType<N['Mesh']>,
		setFrame,
		/** Turns the plane parallel to the camera's view, about the vertical axis. */
		face(camera: { matrixWorld: { elements: ArrayLike<number> } }) {
			const e = camera.matrixWorld.elements;
			sprite.rotation.y = Math.atan2(e[8] ?? 0, e[10] ?? 1);
			place();
		},
		dispose() {
			for (const item of [...disposables, ...textures]) item.dispose();
		},
	};
}
