# Shadows and ambient occlusion

Checked against three r188, Godot 4.8 docs, Unity 6.7 LTS manual and HDRP 17 docs. Sources are in `sources.md`.

## Support

"F+", "M" and "C" are Godot's Forward+, Mobile and Compatibility renderers. **Godot web exports use Compatibility only.** HDRP does not list Web as a platform.

| Technique | three WebGLRenderer | three WebGPURenderer | Godot 4 | Unity 6 URP | Unity 6 HDRP |
|---|---|---|---|---|---|
| Shadow maps | built in `shadowMap.enabled` | built in | built in | built in | built in |
| Cascaded shadow maps | add-on `CSM` or `SunLight` | add-on `CSMShadowNode` or `SunLight` | built in `DirectionalLight3D` (2 or 4 splits) | built in, 1 to 4 | built in, 1 to 4 |
| Virtual shadow maps | no | no | no | no | no |
| Ray-traced shadows | no | no | no | no | built in (DXR) |
| PCF | built in `PCFShadowMap` | built in `PCFShadowMap` | built in soft filtering | built in | built in |
| PCSS | write it, or drei `<SoftShadows>` | write it | F+ all lights; M omni and spot; C no | no | built in at High quality |
| Contact shadows (screen space) | write it | add-on `sss()` (`SSSNode`) | F+ only, directional | no | built in |
| Ambient occlusion (screen space) | n8ao, see below (r188 removed `GTAOPass`, `SAOPass`, `SSAOPass`) | add-on `ao()` (`GTAONode`), `ssao()` | F+ and C built in SSAO; M no | built in SSAO, GTAO (6.7+) | built in GTAO, ray-traced AO |
| Specular occlusion | built in from `aoMap` | built in from `aoMap` and `ao()` | built in | no | built in |
| Bent normals | write it | write it | built in `StandardMaterial3D` bent normal map | write it | built in |
| Capsule shadows | write it | write it | write it | write it | write it |

Unreal ships virtual shadow maps and capsule shadows; that is where both names come from.

## Pick by symptom

| Symptom or need | Term |
|---|---|
| Stripes or moiré on lit surfaces | Shadow bias / acne / peter-panning |
| Shadow floats away from the feet | Shadow bias (too much), contact shadows |
| Blocky shadows near the camera, none far away | Cascaded shadow maps |
| Hard, jagged edges | PCF / PCSS |
| Objects look pasted on the floor | Contact shadows, ambient occlusion |
| Glossy crevices glow | Specular occlusion, bent normals |
| Soft character shadow indoors | Capsule shadows |

## Shadow maps and how to shape them

### Shadow maps
What: render depth from the light, then compare each pixel against it.
Apply: three: `renderer.shadowMap.enabled = true`, `light.castShadow`, `mesh.castShadow` and `receiveShadow`; default `mapSize` is 512, use 1024 or 2048 on the sun and shrink the light's shadow camera to the play area. Static scene: `light.shadow.autoUpdate = false`, then set `needsUpdate` when something moves.
Best on: the default on every target. Every shadow light redraws the scene (a point light several times), so limit casters; on low mobile use a blob decal.
Check: `CameraHelper(light.shadow.camera)` shows wasted area.

### Cascaded shadow maps
What: several maps at rising distances, so near shadows stay sharp and far ones still exist.
Apply: three: `SunLight` (two cascades, 1024 each, set `shadow.camera.far` to the shadow distance), or `CSM` (WebGL) / `CSMShadowNode` (WebGPU) for up to your chosen count; `CSM` defaults to 3 cascades, 2048 px and `maxFar` 100000, so set `maxFar`. Godot defaults to 4 splits and 100 units max distance. Unity: cascade count and distances in the URP asset or HDRP volume. Start with 2 on mobile and desktop web, 4 on desktop native (this skill's rule).
Best on: outdoor views. Small rooms gain nothing. Each cascade adds draw calls.
Check: tint cascades; watch seams and shimmering while the camera moves.

### Virtual shadow maps
What: one very large shadow map, paged so only the visible parts are rendered and cached.
Apply: no pack client has it; it is Unreal's system. Get close with cascades fitted to a short distance, baked or shadowmask shadows far away, and cached maps (HDRP shadow caching, three `autoUpdate = false`).
Best on: Unreal with dense geometry. Do not build it for a web game.
Check: compare shadow detail on a small object near and far.

### Ray-traced shadows
What: trace a ray from each pixel toward the light; contact-hard near, soft far, no bias tuning of a map.
Apply: HDRP: enable ray tracing in the asset, then set the light's ray-traced shadow option. Needs DirectX 12 and ray tracing hardware on Windows, and a denoiser for soft lights.
Best on: high-end PC. On the web use shadow maps with PCF plus contact shadows, and bake soft shadows for static parts.
Check: thin objects and moving casters for noise and trails.

### PCF / PCSS
What: PCF averages several depth tests to soften edges. PCSS also widens the blur with distance from the caster.
Apply: three: `shadowMap.type = PCFShadowMap` and `shadow.radius` above 1; do not use `PCFSoftShadowMap`: r182 deprecated it on WebGL, r186 removed it from WebGPU, and WebGL falls back to PCF. PCSS on WebGL patches the shadow shader and needs `BasicShadowMap` to read depth; drei `<SoftShadows>` does both. r188 dropped the official example because it patched `ShaderChunk` with string replacements. On WebGPU set `light.shadow.filterNode` instead. Godot PCSS: `light_angular_distance` above 0 on the sun, `light_size` on omni and spot. HDRP: shadow filtering quality High.
Best on: PCF everywhere. PCSS on desktop hero shadows only; it costs many samples and can be noisy.
Check: a tall pole's shadow should soften toward its tip with PCSS.

### Contact shadows
What: short ray marches in the depth buffer that fill the tiny gap shadow maps miss.
Apply: three WebGPU: `sss(depth, camera, sunLight)`, one directional light, keep the ray under 1 m, blur if jagged. Godot F+: enable the project setting **Contact Shadow > Enabled**. HDRP: volume override and light toggle. Cheap web stand-in: drei `<ContactShadows>` or `webgl_shadow_contact`, a blurred top-down render onto a flat ground (`frames={1}` if static).
Best on: grass, debris, feet. Off-screen casters are lost; the flat-plane version fails on stairs and slopes.
Check: toggle it while looking at where feet meet the floor.

## Bias

### Shadow bias / acne / peter-panning
What: bias offsets the depth test. Too little gives acne (self-shadow stripes); too much detaches the shadow (peter-panning) or leaks light.
Apply: order: fit the light's near and far tightly, then raise normal bias, then depth bias. three defaults are 0 and 0; try `normalBias` 0.02 (metre units, tune by playtest) and `bias` near -0.0001. Godot defaults: directional `shadow_bias` 0.1, `shadow_normal_bias` 2.0; spot 0.03 and 1.0; omni 0.1 and 1.0. Unity 6.7 URP slope-scale mode: start depth bias at 0.1; tune Normal for other acne.
Best on: tune per light and per world scale. One value will not fit a 1 m prop and a 500 m terrain.
Check: low sun on a flat floor and a thin fence show both failures.

**Shimmering cascades:** edges crawl when the camera moves because the light projection shifts by part of a texel. Snap the cascade bounds to whole texels (Microsoft). three's `CSM` and `SunLight` already snap.

## Occlusion of ambient light

### Ambient occlusion
What: darkens creases and contacts where indirect light struggles to reach.
Apply: baked first: an AO map (glTF red channel; three `aoMap`, `aoMapIntensity` in 0..1) or lightmap bake. Add screen-space for moving objects. Godot SSAO affects ambient only unless **Light Affect** is raised. three WebGPU: `ao()` from a pre-pass, applied with `builtinAOContext()` so it dims indirect light only. three WebGL: n8ao 2.1.2. It requires `postprocessing`, whose newest release does not declare support for r188; its pass rendered there without a shader error, but read the pin rule in `game-client/references/three.md` before you ship it. Since r188 `MeshStandardMaterial` AO is multi-bounce, which looks weaker on bright and metallic surfaces: raise the strength of the effect (`scale` on `GTAONode`, `intensity` on `SSAONode`) or darken the baked map, never `aoMapIntensity` above 1.
Best on: interiors, dense props. On mobile web bake it and skip the pass.
Check: view the AO buffer alone; halos around characters mean radius too large.

### Specular occlusion
What: also dims reflections where the sky could not reach, so crevices stop glowing.
Apply: three applies it from `aoMap` on standard and physical materials; up to r187 WebGL did so only with an environment map. Godot: on by default (`StandardMaterial3D` can disable it). HDRP: from the AO map, or AO plus bent normal. URP has none: put occlusion into probes or darken roughness and F0 in the texture.
Best on: glossy assets with deep detail. Invisible on rough matte art.
Check: a chrome object with grooves, under a bright sky.

### Bent normals
What: a texture or buffer holding the average open direction, used instead of the normal to pick ambient and specular occlusion.
Apply: bake with a tool that outputs bent normal maps (tangent space). Godot: assign it in the bent normal slot; X+, Y+, Z+ convention. HDRP Lit: Bent Normal Map slot. three: custom shader that samples irradiance along it.
Best on: hero assets with cavities under strong IBL. Skip on flat or low-detail props; it is an extra texture.
Check: inside folds should take less of the sky colour.

### Capsule shadows
What: approximate a character as a few capsules and compute their soft shadow and occlusion mathematically.
Apply: no pack client ships it. Write it: pass bone capsules as uniforms and darken the floor with a soft capsule occlusion term. Cheaper: a blob decal per foot, or drei `<ContactShadows>`.
Best on: characters lit mostly by indirect light, where shadow maps show nothing. Skip under one hard sun; the normal shadow already grounds them.
Check: the shadow follows the pose and fades with height.

## Common failures

- **Acne and peter-panning:** bias, above.
- **Leaking under walls:** bias too high, or single-sided walls. Give walls thickness.
- **Shadows popping at distance:** fade the shadow distance, or use shadowmask (Unity, Godot `LightmapGI`).
- **AO halo or grey rim:** screen-space radius or intensity too high, or AO applied over direct light.
