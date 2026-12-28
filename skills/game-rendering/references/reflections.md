# Reflections

Checked against three r188, Godot 4.8 docs, Unity 6.7 LTS manual and HDRP 17 docs. Sources are in `sources.md`.

## Support

"F+", "M" and "C" are Godot's Forward+, Mobile and Compatibility renderers. **Godot web exports use Compatibility only.** HDRP does not list Web as a platform.

| Technique | three WebGLRenderer | three WebGPURenderer | Godot 4 | Unity 6 URP | Unity 6 HDRP |
|---|---|---|---|---|---|
| SSR | write it (r188 removed `SSRPass`) | add-on `ssr()` (`SSRNode`) | F+ built in; M and C no | built in from 6.7; not on WebGL | built in |
| Ray-traced reflections | no | no | no | no | built in (DXR) |
| Planar reflections | add-on `Reflector`, drei `<MeshReflectorMaterial>` | built in TSL `reflector()` | write it (mirrored camera into a `SubViewport`) | write it | built in Planar Reflection Probe |
| Reflection probes | built in `CubeCamera` + `PMREMGenerator` | same | built in `ReflectionProbe` | built in | built in |
| Box projection | write it | built in TSL `getParallaxCorrectNormal` | built in `box_projection` | built in | built in, also oriented box and sphere |
| Glossy (rough) reflections | built in from env map by `roughness` | built in | built in | built in | built in |
| Hybrid chain | write it | `ssr()` over the environment | F+ built in (SSR over probes) | built in from 6.7 (SSR over probes) | built in |

## Pick by need

| Need | Term |
|---|---|
| Cheap shine everywhere | Reflection probes, glossy reflections |
| Room reflections that line up with walls | Box projection |
| One flat mirror, pool or showroom floor | Planar reflections |
| Wet ground reflecting what is on screen | SSR |
| Correct off-screen mirrors on high-end PC | Ray-traced reflections |
| All of the above without holes | Hybrid reflections |

## Techniques

### SSR
What: march the reflected ray through the depth buffer and reuse the colour already on screen.
Apply: Godot F+: enable SSR in `Environment` (half resolution by default). URP 6.7+: add the Screen Space Reflection renderer feature, then the volume override. HDRP: volume override. three WebGPU: `ssr()`, wired as below. three WebGL: r188 removed `SSRPass`; use `WebGPURenderer` or a planar mirror.
Best on: wet or glossy floors on desktop. It cannot show what is off screen or hidden, so the sky or a probe must sit underneath. Skip on mobile and Web.
Check: look down at a puddle, then tilt up; reflections must fade to the probe, not cut off.

r188 changed the wiring. `ssr()` now traces last frame's beauty between a pre-pass and the beauty pass, and returns radiance with coverage in alpha. The materials apply it through `builtinIndirectSpecularContext()` and fill the rest from `scene.environment`. Code that adds or mixes `ssr()` over the finished image is r187 or older. This snippet ran on r188 with the WebGPU backend:

```js
import * as THREE from 'three/webgpu';
import { builtinIndirectSpecularContext, metalness, mrt, normalView, packNormalToOctahedral, pass, roughness, sample, screenUV, unpackOctahedralToNormal, vec2, vec3, velocity, velocityViewZ } from 'three/tsl';
import { reprojectedBeauty } from 'three/addons/tsl/display/ReprojectedBeautyNode.js';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';

const prePass = pass(scene, camera);
prePass.transparent = false;
prePass.setMRT(mrt({
	output: packNormalToOctahedral(normalView),
	metalrough: vec2(metalness, roughness),
	velocity: vec3(velocity, velocityViewZ),
}));
// Octahedral normals cannot be filtered across their folds.
const normalTexture = prePass.getTexture('output');
normalTexture.minFilter = normalTexture.magFilter = THREE.NearestFilter;
const normal = sample((uv) => unpackOctahedralToNormal(prePass.getTextureNode().sample(uv).rg));

const beautyPass = pass(scene, camera);
const reflection = ssr(reprojectedBeauty(beautyPass, prePass), prePass.getTextureNode('depth'), normal, {
	camera,
	metalnessNode: prePass.getTextureNode('metalrough').r,
});
reflection.maxDistance.value = 5; // metres, the default is 1
beautyPass.contextNode = builtinIndirectSpecularContext(
	reflection.getBlurredTextureNode(roughness).sample(screenUV),
);
const renderPipeline = new THREE.RenderPipeline(renderer, beautyPass);
```

With this mirror path only metals reflect; pass `reflectNonMetals: true` for wet stone or polished wood. For rough surfaces pass `stochastic: true` and a `roughnessNode`, then `temporalReproject()` and `recurrentDenoise()` (example `webgpu_postprocessing_ssr_stochastic`).

### Ray-traced reflections
What: reflection rays traced against the real scene, including off-screen objects.
Apply: HDRP with ray tracing enabled: Screen Space Reflection override set to ray tracing; needs DirectX 12 and ray tracing hardware on Windows. No other pack client has it.
Best on: high-end PC, mirrors and car paint. On the web use a planar mirror for flat surfaces and box-projected probes elsewhere; static scenes can be captured once.
Check: a mirror showing the area behind the camera; noise on rough surfaces.

### Planar reflections
What: render the scene again from a camera mirrored across a plane.
Apply: three WebGL: `new Reflector(geometry, { textureWidth, textureHeight, clipBias: 0.003 })`. WebGPU: set a material's `colorNode` from `reflector()` and add `.target` to the plane. R3F: `<MeshReflectorMaterial resolution={256}>` with `blur` and `mixBlur`. Render at half size and hide layers that do not matter.
Best on: one large flat mirror: water, lobby floor. Each plane redraws the scene; never many, never curved.
Check: draw calls roughly double; no gap at the contact line.

### Reflection probes / box projection
What: a cubemap captured at one point. Box projection corrects it as if the walls were a box, so reflections stay in place as the viewer moves.
Apply: one probe per room, box matched to the walls, capture once. Godot: `box_projection` on. three WebGPU: `material.envNode = pmremTexture(rt.texture, getParallaxCorrectNormal(reflectVector, size, center))`. WebGL: patch the env lookup with the same ray-box math.
Best on: rectangular interiors, every platform. Wrong outdoors and in irregular rooms; turn projection off there.
Check: **probe parallax** fails as reflections sliding or bending at corners.

### Glossy reflections
What: blurred reflections from rough surfaces.
Apply: let `roughness` pick a prefiltered mip of the environment (three, Godot and Unity do this for probes and sky). Planar: blur the render target (`MeshReflectorMaterial` `blur`, TSL example `webgpu_reflection_blurred`). SSR: temporal or spatial denoise.
Best on: brushed metal, varnished wood, wet asphalt. Real blur grows with distance to the object; a mip blur does not, so very rough planar floors look uniform.
Check: a roughness sweep from 0 to 1 must change smoothly without banding.

### Hybrid reflections
What: a chain where each pixel takes the best source available: screen space, then traced rays, then probe, then sky.
Apply: URP 6.7+ and Godot F+ already fall back from SSR to probes. HDRP orders SSR, ray tracing, probes and sky for you. three: keep `scene.environment` or room probes under `ssr()`, and reserve a planar mirror for the one surface that needs it.
Best on: any scene using SSR. On mobile and web stop at probes plus sky.
Check: move the camera slowly and look for seams where the source changes.

## Common failures

- **Probe parallax:** reflections drift with the camera. Turn on box projection and size the box to the room.
- **Sky inside a cave:** missing or badly placed probe, so the sky fallback shows.
- **SSR holes and smears at screen edges:** raise edge fade and give it a fallback.
- **Flickering probes:** Godot M shows 8 per mesh and C shows 2; split large meshes.
