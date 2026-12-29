---
name: game-rendering
description: >-
  Covers how a game looks: lighting and global illumination, shadows and ambient occlusion, PBR materials and surface detail, reflections, sky, fog, rain and water, tone mapping, colour and lens effects, anti-aliasing, transparency, hair, cloth and foliage. Each technique says what three.js (WebGL and WebGPU), Godot 4 and Unity 6 support and where it is worth its cost. Use when a scene looks flat, washed out, plastic or fake, shadows show stripes or float, edges shimmer or ghost, metal renders black, water or grass looks wrong, or when picking a renderer, a lighting setup or a post-processing chain.
---

# Game rendering

This skill owns the picture. `game-performance` owns what it costs per frame, `game-blender` owns the asset before it reaches the engine, and `game-client` owns the canvas and the loop. Everything here is presentation: the client draws it, and no game rule may depend on it.

## Decide the renderer first

The renderer decides which half of the vocabulary you can use. Asking for a technique that the target lacks costs days.

| Target | What you get | What you do not get |
|---|---|---|
| three.js `WebGLRenderer` | Runs everywhere on the web. PBR, IBL, shadow maps, MSAA, add-on post passes | Compute, clustered lights, built-in motion vectors, so no ready TAA. Since r188, no bundled SSR or ambient occlusion pass |
| three.js `WebGPURenderer` | TSL nodes, compute, clustered lights, SSR, SSGI, TRAA, temporal upscaling | `ShaderMaterial` and `onBeforeCompile`. Three.js still calls it experimental |
| Godot 4 Forward+ | SDFGI, voxel GI, SSR, SSAO, volumetric fog, TAA, FSR2 | The web |
| Godot 4 Mobile | Desktop and phone, MSAA, few lights per mesh | Real-time GI, SSR, SSAO, volumetric fog, TAA, auto exposure |
| Godot 4 Compatibility | The only Godot renderer on the web. It has SSAO | The rest of that list, plus depth of field and debanding |
| Unity 6 URP | Web, phone and desktop. Baked GI, probes, Forward+, TAA | Real-time area lights; SSR and real-time GI before 6.7 |
| Unity 6 HDRP | Nearly everything here, with physical units and ray tracing | Web and phones |

Each reference opens with a full support table: built in, add-on, write it, or no. The tables were checked against three r188, Godot 4.8 and Unity 6.3 or 6.7. `game-unity` targets 6.7 LTS; features that a project still on 6.3 LTS lacks say "6.7+".

## Order of work

Fix the picture from the bottom up. A later layer cannot repair an earlier one (this skill's rule).

1. **Colour space.** Linear lighting, sRGB on colour textures only, one output conversion.
2. **Tone mapping and exposure.** Choose the curve before you light. A later change means relighting.
3. **Key light and sky.** One sun or main lamp, plus an environment map. Most flat scenes lack the second.
4. **Shadows.** Fit the light's range, then bias, then softness.
5. **Materials.** Metalness near 0 or 1, roughness with variation. Test on a neutral scene (`game-testing`, look development).
6. **Indirect light and occlusion.** Bake when gameplay does not move the light.
7. **Reflections.** Probes first. A planar mirror or SSR for the one surface that needs it.
8. **Air.** Fog in the sky's colour gives depth for almost nothing.
9. **Anti-aliasing.** MSAA for forward and web, temporal when you have motion vectors.
10. **Lens effects.** Last, small, and each one a setting the player can turn off.

Take a capture before and after each step, from the same camera, and compare them blind (`game-testing`).

## Symptom to term

| Symptom | Look at | Read |
|---|---|---|
| Washed out, pale | Double sRGB conversion, tone mapping | `references/camera-and-post.md` |
| Flat, no depth | Environment light, ambient occlusion, aerial perspective | `references/lighting.md`, `references/sky-air-water.md` |
| Metal renders black | Missing environment map or probe | `references/lighting.md` |
| Looks like plastic | Roughness variation, Fresnel, detail maps, specular occlusion | `references/materials.md` |
| Stripes on lit surfaces, shadows that float | Shadow bias, acne, peter-panning | `references/shadows-and-ao.md` |
| Objects look pasted on the ground | Contact shadows, ambient occlusion, terrain blending | `references/shadows-and-ao.md`, `references/foliage.md` |
| Interiors too dark, no colour bleed | Global illumination, bounces, probes | `references/lighting.md` |
| Light leaks through walls | Probe placement, wall thickness, bias | `references/lighting.md` |
| Reflections slide or end at the screen edge | Box projection, SSR fallback | `references/reflections.md` |
| Texture visibly repeats | Anti-tiling, triplanar, decals, layering | `references/materials.md` |
| Shimmer, sparkle, crawling edges | Mip mapping, specular aliasing, MSAA or TAA | `references/anti-aliasing.md` |
| Trails behind moving things | Ghosting, motion vectors, disocclusion | `references/anti-aliasing.md` |
| Bands in sky or fog | Dithering, half-float buffers | `references/anti-aliasing.md` |
| Glass or leaves sort wrongly | Alpha test against blend, alpha to coverage | `references/geometry.md` |
| Grass looks like cardboard, trees stand still | Foliage translucency, wind | `references/foliage.md` |
| Water looks like blue plastic | Refraction, absorption, foam, waves | `references/sky-air-water.md` |
| Bright things do not feel bright | HDR target, emissive above 1, bloom | `references/camera-and-post.md` |

## Pick a budget tier

This skill's rule. Start in the tier of your weakest target and move one row up only after measuring (`game-performance`).

| Tier | Light and shadow | Surface | Air and post |
|---|---|---|---|
| Phone web | Baked light, one environment map, blob or one shadow map | Base colour, normal, packed ORM | Fog, MSAA, tone mapping |
| Desktop web | Sun with 2 cascades, probe grid, AO pass | Detail maps, decals, clear coat on hero assets | Height fog, soft bloom, SMAA or MSAA |
| Desktop native | 4 cascades, real-time GI or probes, contact shadows, SSR over probes | Layering, wetness, subsurface on faces | Volumetric fog, TAA or upscaling, light grading |
| High-end PC | Ray-traced reflections and shadows, physical units | Everything the art direction needs | Volumetric clouds, full post chain |

Ray and path tracing, ReSTIR, surfels, virtual shadow maps and mesh shaders do not run in this pack's web clients. The references say what each one is, and what gives a similar look there.

## Stylised and 2D games

Realism is one choice. For pixel art and flat 2D, skip tone mapping, any anti-aliasing, lens distortion and chromatic aberration: they break the palette and the pixel grid. A lit 2.5D scene (pixel sprites in a 3D world with real lights) is not flat 2D: keep the tone map, since lights add up past 1, and keep MSAA, which smooths the edges of the 3D geometry and leaves the texels inside a sprite alone. The tone curve shifts palette colours, so choose it before painting and check the sprites under it. For toon art, use an unlit or ramp shader, keep one clear key light, and spend the budget on silhouette and colour.

## Pitfalls

- Naming a technique without naming the renderer. Check the support table first.
- Tone mapping or converting to sRGB twice.
- Lighting a scene before choosing the tone mapping curve.
- Post effects used to hide bad lighting.
- An sRGB flag on a normal, roughness or AO map.
- Screen-space effects with no fallback: the picture changes when an object leaves the screen.
- TAA with vertex animation that writes no motion vectors.
- The HUD drawn before bloom, depth of field or lens effects.
- Fog, bloom or motion blur that hides an enemy. Readability wins.
- three.js code written for r187 or older. r188, the version this pack pins, removed `SSRPass`, `GTAOPass`, `SSAOPass`, `SAOPass`, `TAARenderPass`, `Refractor`, `Water2`, `SubsurfaceScatteringShader`, `PoissonDenoiseShader`, `GammaCorrectionShader`, `SavePass` and `ProgressiveLightMap`, and changed how `ssr()` is wired (`references/reflections.md`). The import fails at build time. The support tables name what to use for each effect; `OutputPass` replaces `GammaCorrectionShader`, `ProgressiveLightMapGPU` (WebGPU) replaces `ProgressiveLightMap`, and `SavePass` has no replacement.
- Mixing r188 recipes into a project pinned to r187, for example for `postprocessing` (`game-client/references/three.md`). There `ssr()` and GPU timing work differently, and the removed passes still exist: read that version's own examples.
- A look tuned on r187 and carried to r188 unchecked. `AmbientLight` and `HemisphereLight` now add specular, `LightProbe` lights nothing, and ambient occlusion is weaker on bright and metallic surfaces. Compare captures before and after.

## Files

- `references/lighting.md`: read when you light a scene, choose baked or real-time GI, place probes, set physical units, or meet a ray tracing term.
- `references/shadows-and-ao.md`: read when shadows show stripes, float, shimmer or look hard, or contacts look weak.
- `references/reflections.md`: read when you pick between probes, planar mirrors, SSR and ray tracing.
- `references/materials.md`: read when a surface looks fake, tiles, or needs coat, cloth, skin, wetness, snow, decals or wear.
- `references/geometry.md`: read for transparency, hair, cloth, skinning, silhouettes, meshlets and mesh shaders.
- `references/foliage.md`: read when you draw grass, leaves and wind, or blend objects into terrain.
- `references/sky-air-water.md`: read for sky, fog, light shafts, clouds, rain, ocean, foam, underwater and refraction.
- `references/camera-and-post.md`: read when you build the post chain, choose tone mapping or exposure, or add a lens effect.
- `references/anti-aliasing.md`: read when the image shimmers, ghosts, crawls or bands, or you write motion vectors.
- `references/sources.md`: read when you need the page behind a claim or a support cell.

## Related skills

- `game-performance`: draw calls, LOD, culling, overdraw, shader compile stalls, dynamic resolution.
- `game-client`: canvas, frame loop, context loss, and three.js setup and version traps.
- `game-blender`: baking, packed textures, LOD meshes and export.
- `game-feel`: screen shake, hitstop, impact frames and camera follow.
- `game-testing`: A/B captures, blind review, reference matching and visual regression.
- `procedural-gen`: where plants, rocks and biomes go.
- `ui-ux-game`: settings for motion comfort, and text over a 3D scene.
- `game-godot` and `game-unity`: engine setup and version limits.
- `game-sprites`: lit 2D sprites with normal maps in a 2.5D scene.
- `game-vfx`: particles, slashes, explosions and their blending.
