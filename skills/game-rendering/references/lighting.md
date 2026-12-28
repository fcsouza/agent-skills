# Lighting

Checked against three r188, Godot 4.8 docs, Unity 6.7 LTS manual and HDRP 17 docs. Sources are in `sources.md`.

## Support

"Built in" ships with the engine. "Add-on" names a class outside the core. "Write it" means your own shader or pass. "F+", "M" and "C" are Godot's Forward+, Mobile and Compatibility renderers. **Godot web exports use Compatibility only.** HDRP does not list Web as a platform and does not run on OpenGL ES.

| Technique | three WebGLRenderer | three WebGPURenderer | Godot 4 | Unity 6 URP | Unity 6 HDRP |
|---|---|---|---|---|---|
| PBR materials | built in `MeshStandardMaterial` | built in (node versions) | built in `StandardMaterial3D` | built in Lit | built in Lit |
| HDR target | built in `outputBufferType: HalfFloatType` | built in (half float default) | F+ built in, M medium range, C low range | built in (asset HDR) | built in |
| Baked lightmaps | built in `lightMap` (bake elsewhere) | add-on `LightMapper` | `LightmapGI`; C renders but the bake needs a RenderingDevice GPU | built in | built in |
| Probe grid GI | add-on `LightProbeGridWebGL` | add-on `LightProbeGrid` | `LightmapProbe` with `LightmapGI` | built in Adaptive Probe Volumes | built in Adaptive Probe Volumes |
| Real-time GI | no | add-on `vxgi()`, `ssgi()` | F+: `VoxelGI`, SDFGI, SSIL | Surface Cache GI (6.7+, needs compute) | built in SSGI, ray-traced GI |
| Path tracing | add-on three-gpu-pathtracer 0.0.27 or older | add-on three-gpu-pathtracer (unstable) | no (lightmap bake only) | no | built in (DXR) |
| IBL | built in `scene.environment` | built in `scene.environment` | built in sky in `Environment` | built in | built in |
| Area lights, real time | built in `RectAreaLight` (no shadows) | built in `RectAreaLight` (no shadows) | `AreaLight3D` (4.7+); C has no area shadows | no (baked only) | built in |
| IES profiles | no | built in `IESSpotLight` + add-on `IESLoader` | no | no | built in |
| Many-light culling | no (every light in every shader) | add-on `ClusteredLighting` | F+ clustered; M and C 8 omni + 8 spot per mesh | Forward+ / Deferred+ | built in tile and cluster |
| Physical units | point and spot in candela, area in nits | same | built in, off by default | no | built in |
| Caustics | write it (drei `<Caustics>`) | write it (`webgpu_caustics` example) | write it | write it | built in (Water System) |

Changed in r188: `LightProbe`, `LightProbeGenerator` and `LightProbeHelper` are deprecated and light nothing. Use `scene.environment`, or a probe grid; a `1x1x1` grid matches the old `LightProbe` but lights only surfaces inside its bounds. `AmbientLight` and `HemisphereLight` now add specular to standard and physical materials, so metal no longer renders black without an environment map. A scene that uses one as fill on top of an environment map reflects twice: lower its `intensity`.

## Pick by target

| Target | Use | Skip |
|---|---|---|
| Static scene (diorama, arena, menu) | Baked lightmaps + one environment map + a probe grid for movers | Real-time GI |
| Day-night cycle | One sun with shadows, sky IBL blended between a few captures, probe grid rebaked in slices (three) or SDFGI / Surface Cache GI / SSGI | Fully baked lightmaps |
| Many small lights | Clustered or Forward+; few of them cast shadows | three WebGL with dozens of lights |
| Mobile web | Baked light, IBL, one directional light, emissive for the rest | SSGI, area lights, many point lights |
| High-end PC | HDRP or Godot F+ with real-time GI; path trace only for stills and reference | Hand-baked everything |

Baked lightmaps against dynamic GI: baked is the cheapest to draw and the most stable, but lights and walls cannot move, it needs a second UV set and bake time, and light leaks at seams. Dynamic GI follows the game, costs GPU every frame, and takes some frames to settle. Choose baked unless gameplay moves the light or the geometry.

## Foundations

### PBR
What: materials described by base colour, roughness, metalness and normal, with energy conservation, so one asset looks right under any light.
Apply: use the engine's lit material. Keep metalness near 0 or 1. Author in glTF metallic-roughness. Material detail: see the materials reference of this skill. Export: `game-blender`.
Best on: any lit 3D game. Skip for flat or toon art, where an unlit or ramp shader is cheaper and truer to the style.
Check: put the asset under a bright sky and a dim interior. It should read as the same material in both.

### Linear colour space
What: lighting math runs on linear values; colour textures and the screen are sRGB.
Apply: three: keep `ColorManagement.enabled`, set `texture.colorSpace = SRGBColorSpace` on colour and emissive maps only (never normal, roughness, AO), leave `outputColorSpace` at its sRGB default. `GLTFLoader` sets this for you. Unity: Project Settings > Player > Other Settings > Color Space = Linear. Godot: keep the import defaults and mark data textures correctly.
Best on: everything lit. Old art tuned in gamma space will need new light values after the switch.
Check: washed-out colours mean a double sRGB encode; harsh dark falloff means a missing decode.

### HDR rendering
What: the frame is kept in values above 1 until tone mapping, so bright lights, bloom and exposure behave.
Apply: three WebGL: `new WebGLRenderer({ outputBufferType: THREE.HalfFloatType })` then `renderer.setEffects([...])`, or `EffectComposer`, whose default targets are half float; set `toneMapping`. WebGPU defaults to half float. Godot: use F+ (RGBA16F) for full range. Tone mapping and exposure belong to the camera reference of this skill.
Best on: emissive-heavy and day-night scenes. Costs bandwidth on mobile.
Check: a light of intensity 10 and one of 2 must look different after bloom, not both flat white.

### Physically based sun and sky intensity
What: lights set in real units, so the ratio of sun to sky to lamp is right.
Apply: HDRP reference values (lux): bright sun 110,000 to 120,000; blue sky at midday 20,000; overcast 1,000 to 2,000; office 300 to 500; bedroom 150 to 300; moon under 1. Bulbs: ceiling lamp 400 to 1,200 lumen. Godot: enable **Use Physical Light Units**, set the sun in lux, the sky in nits, and set camera exposure. three: `PointLight.power` takes lumen; the sun has no stated unit, so keep the sun to sky ratio near 5:1 and use `toneMappingExposure`.
Best on: realism, and assets or lighting moved between tools. Skip for stylised games; it adds exposure work.
Check: with exposure fixed, moving from outdoors to indoors should look dark until exposure adapts.

## Indirect light

### Global illumination
What: light that bounces: colour bleeding, soft fill, rooms lit through a window.
Apply: cheapest first: hemisphere or ambient light; environment IBL; baked lightmaps and probes; screen-space GI; voxel, SDF or ray-traced GI. Take the first that passes your reference image.
Best on: interiors and architecture. Open sunny exteriors often need only sun plus sky.
Check: shade under an overhang must pick up colour from the floor and not go black or flat grey.

### Multi-bounce GI
What: indirect light that bounces more than once, so corners and interiors are not too dark.
Apply: Godot `LightmapGI.bounces` (default 3); SDFGI **Bounce Feedback** above 0; `VoxelGI` **Use Two Bounces**. three: `LightProbeGridWebGL.bake(renderer, scene, { bounces: 1 })`, or bake in Blender. Unity lightmapper and Surface Cache GI bounce on their own.
Best on: interiors with light-coloured walls. Little gain outdoors; each bounce costs bake time, and high feedback can blow up the brightness.
Check: compare one bounce with two in the darkest room.

### Image-based lighting
What: an HDR picture of the surroundings lights the scene and gives reflections.
Apply: three: load with `HDRLoader`, set `texture.mapping = EquirectangularReflectionMapping`, assign `scene.environment`; `RoomEnvironment` works with no file. R3F: drei `<Environment files=...>`; its `preset` loads from a CDN and is not for production. Godot: sky in `WorldEnvironment`. Unity: skybox in the Lighting window (URP) or Visual Environment volume (HDRP).
Best on: the first thing to add on every target, mobile included. It cannot occlude itself: indoors it leaks sky light, so use probes there.
Check: a metal sphere must reflect the sky, never render black.

### Radiance / irradiance cache
What: store incoming light (radiance) or its cosine-weighted total (irradiance) at points, and reuse it instead of tracing per pixel.
Apply: you meet it as probe grids, lightmaps, APV and Surface Cache GI. In three use `LightProbeGridWebGL` or `LightProbeGrid` (spherical harmonics) over the playable volume, then `bake(renderer, scene)`.
Best on: diffuse light that changes slowly. Too coarse for sharp reflections.
Check: walk a white sphere through a doorway. Popping or wrong tint means probes are too sparse.

### Light probes / reflection probes
What: a light probe stores diffuse light at a point for moving objects; a reflection probe stores a cubemap for specular.
Apply: place light probes densely where light changes (doors, shadow edges), one reflection probe per room. Godot `ReflectionProbe` update mode **Once**; C allows 2 per mesh, M 8. three: probe grid for diffuse, `CubeCamera` + `PMREMGenerator` for reflections. Box projection is in `reflections.md`.
Best on: baked or mostly static worlds with moving characters. Always-updating probes are expensive.
Check: light leaks show as probes inside or behind walls; debug-draw them.

### DDGI
What: a grid of probes updated every frame by ray tracing, with per-probe depth to reduce leaks (Majercik et al. 2019).
Apply: none of the five columns ships it under that name. Closest: Godot SDFGI (F+), HDRP ray-traced GI, three probe grid rebaked a slice per frame (`bake` accepts `start` and `count`).
Best on: dynamic lights in medium scenes on desktop GPUs. On the web use a baked probe grid; it gives the same soft fill when geometry is static.
Check: toggle a light and count frames until indirect light settles; look for leaks through thin walls.

### Surfels
What: small discs on surfaces that cache indirect light and follow the camera and moving objects (EA's GIBS).
Apply: no pack client offers surfel GI. Unity's Surface Cache GI (URP, 6.7+) caches light on surface patches and is the nearest built-in idea; it needs compute, Static Batching off, and treats alpha-clipped foliage as solid.
Best on: research renderers and custom engines. On the web, use a probe grid or lightmaps.
Check: newly visible areas take a few frames to converge; watch fast camera turns.

### Voxel GI
What: the scene is turned into a 3D voxel grid; cones traced through it gather bounce light (Crassin et al. 2011).
Apply: Godot F+: add `VoxelGI`, size it to the room, **Bake**. three WebGPU backend: `vxgi()` from `three/addons/lighting/vxgi/VXGINode.js`; re-voxelise (`needsUpdate = true`) only when geometry changes. Apply its output with `builtinIndirectDiffuseContext()`; r188 removed `builtinGIContext()`.
Best on: small and medium rooms with moving lights. Thin walls leak; not for large open worlds, mobile or web export.
Check: light a room from one side of a thin wall and look at the other side.

### SSGI
What: bounce light estimated from what is already on screen.
Apply: three WebGPU: `ssgi()` (`SSGINode`); its docs give medium as `sliceCount` 2, `stepCount` 8 with temporal filtering. Godot F+: enable SSIL, a subtler cousin. HDRP: Screen Space Global Illumination volume override.
Best on: desktop, as a detail layer over probes. Light from off-screen surfaces vanishes, so never make it the only GI. Skip on mobile.
Check: pan so a bright red wall leaves the screen; its bleed must not snap off visibly.

## Ray and path tracing

No pack web client has hardware ray tracing. Browser path tracers trace in shaders.

### Ray tracing
What: casting rays against the scene to find visibility, reflections or bounce light.
Apply: CPU ray queries: three `Raycaster`, faster with three-mesh-bvh. GPU effects: HDRP with DirectX 12 and ray tracing hardware, then per-effect volume overrides. Offline: Blender Cycles (`game-blender`).
Best on: high-end PC in HDRP. On the web, use screen-space effects, probes and baking for the same look.
Check: ship a non-RT path and test it on hardware without RT.

### Path tracing
What: many random light paths per pixel, averaged; the reference for correct lighting.
Apply: HDRP path tracing volume override for stills; Cycles for bakes; web previews with three-gpu-pathtracer (current releases are WebGPU only and marked unstable).
Best on: ground truth, baking, photo mode. Not for gameplay frames.
Check: compare your real-time shot with a path-traced one from the same camera.

### BVH / BLAS / TLAS
What: a tree of bounding boxes that lets a ray skip most triangles. BLAS is the tree for one mesh; TLAS is the tree of placed instances.
Apply: three: `geometry.computeBoundsTree()` with three-mesh-bvh and `acceleratedRaycast`; its `ObjectBVH` plays the TLAS role. HDRP builds both for you.
Best on: picking, bullets and baking on detailed meshes. Not worth it for a few boxes. Rebuild or refit deforming meshes.
Check: time 1,000 raycasts before and after.

### Importance sampling
What: aim random rays where the light or the reflection lobe is strongest, then weight by probability, to cut noise.
Apply: inside path tracers, IBL prefiltering and stochastic SSR (three `ssr` with `stochastic: true` samples the GGX lobe and needs a denoiser). You write it only in a custom tracer or baker: sample the BRDF and the lights, and combine with multiple importance sampling.
Best on: custom bakers and tracers. Not a setting in ordinary rasterised games.
Check: at equal sample count the noise drops and the average brightness does not change.

### Next-event estimation
What: at each path vertex, also send a ray straight to a light instead of waiting to hit one by chance.
Apply: built into Cycles and other production path tracers. In your own: pick a light, trace a shadow ray, add its weighted contribution, and do not count the same light twice.
Best on: small bright lights in offline or progressive renders. Raster games get the same effect from ordinary direct lights with shadow maps.
Check: a room lit by one small lamp converges far faster with it on.

### Russian roulette
What: end weak light paths at random and boost the survivors, so the average stays correct (pbrt).
Apply: after a few bounces, kill a path with probability tied to how little it can still add; divide survivors by the survival probability.
Best on: your own tracer or baker. Irrelevant to rasterised games; capping bounces is the blunt substitute.
Check: compare a long render with and without it; brightness must match.

### ReSTIR
What: path tracers reuse good light samples from neighbour pixels and past frames, handling very many lights with few rays (Bitterli et al. 2020).
Apply: not built into any pack client's docs; it is a custom-renderer technique that needs ray tracing and a denoiser.
Best on: high-end custom engines. For many lights on the web use clustered lighting with shadows on only the important ones.
Check: ghosting and blotches when lights or the camera move.

## Sources of light

### Area lights
What: light from a surface, giving soft highlights in the shape of a window or panel.
Apply: three: `RectAreaLightUniformsLib.init()` (WebGL) or `RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init())` (WebGPU), then `new RectAreaLight(color, intensity, width, height)`; PBR materials only, no shadows. Godot `AreaLight3D`. HDRP area light; URP bakes them.
Best on: product shots, interiors, screens. Costly; in Godot F+ one visible area light adds cost to every object. On mobile bake them or use an emissive quad.
Check: the highlight on a glossy floor is rectangular.

### Photometric lights / IES
What: lamps defined in lumen or candela, with IES files giving a real fixture's beam shape.
Apply: HDRP: assign an IES profile to the light. three WebGPU: load with `IESLoader`, set it on `IESSpotLight.iesMap`. Elsewhere fake the pattern with a light cookie (Godot `light_projector`, `SpotLight.map` in three).
Best on: architecture, showrooms, streetlamps. Skip when nobody can tell a real beam from a cone.
Check: the wall below the lamp shows the fixture's scallop.

### Light clustering / tiled
What: split the view into tiles or 3D cells and shade each pixel with only the lights that reach it.
Apply: Godot F+ and HDRP do it. URP: set the Renderer's rendering path to Forward+. three WebGPU: `renderer.lighting = new ClusteredLighting()`. three WebGL: cap lights, merge distant ones into emissive or lightmaps.
Best on: many small lights (projectiles, city night). Overhead is wasted with a handful of lights. Shadows are still the real cost.
Check: add lights until frame time jumps; view overdraw per cluster if the engine shows it.

### Emissive surfaces
What: materials that glow. By themselves they light nothing else.
Apply: set emissive colour and intensity above 1, add bloom. To light the room, bake them (lightmaps), or pair a cheap point or area light. Godot SDFGI does not support dynamic emissive surfaces.
Best on: screens, neon, lava; the cheapest "light" on mobile web.
Check: with bloom off the object still reads; with the paired light off nothing else should be lit unless baked.

### Caustics
What: bright patterns where water or glass focuses light.
Apply: web and Godot: scroll two copies of a caustic texture projected from the light and take the minimum, masked to surfaces under water (a starting recipe from this skill). three example `webgpu_caustics` shows a shadow-based version; drei has `<Caustics>`. HDRP Water System has them built in.
Best on: pools, sea floors, gem close-ups. Skip on distant or small water.
Check: no visible tiling or sliding on vertical walls, and none above the waterline.

## Common failures

- **Light leaking:** bright seams at wall bases or through walls. Give walls thickness, add lightmap padding, keep probes out of geometry, enable SDFGI **Use Occlusion**.
- **Blotchy lightmaps:** texel density too low or too few samples; raise resolution on near surfaces first.
- **Double light:** a baked light left on in real time. Set each light's bake mode once.
- **Black metals:** no environment map or probe.
