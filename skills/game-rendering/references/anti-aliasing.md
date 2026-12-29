# Anti-aliasing and image stability

Checked against three.js r188, pmndrs `postprocessing` 6.39.6, Godot 4.8 and Unity 6.3 (6000.3). Sources are in `sources.md`.

## Pick by renderer and target

This skill's rule.

| Target | Use | What breaks it |
|---|---|---|
| Web and mobile, forward renderer | MSAA 4x, mipmaps, anisotropy | Shader and specular shimmer (MSAA smooths geometry edges only); alpha-tested foliage (use alpha to coverage); a post chain rendered without multisampled targets |
| Weak GPU, or MSAA not affordable | SMAA, else FXAA | Blur, crawling thin lines: no history, no sub-pixel data |
| Deferred, or heavy specular and foliage on desktop | TAA with motion vectors | Missing or wrong vectors, transparents, particles, scrolling textures: ghosts and blur |
| GPU-bound at native resolution | Temporal upscaler (TAAU, FSR2, STP, DLSS, MetalFX) | Same as TAA, plus soft image at low input scale |
| Flat pixel art | None. Nearest filtering, integer scale | Any AA blurs the grid |
| Pixel sprites in a lit 3D scene | MSAA, nearest filtering on the sprites | FXAA, SMAA and TAA blur the texels |

Do not stack TAA on MSAA: three.js TRAA and TAAU require MSAA off, and URP and HDRP do not allow the pair.

## Symptom to cause

| Symptom | Likely cause | Fix |
|---|---|---|
| Shimmer on distant textures | No mipmaps, or negative mip bias | Mip mapping |
| Floor textures blur at a slant | Isotropic filtering | Anisotropic filtering |
| Stair-stepped or crawling edges | No AA, or post-only AA | MSAA or TAA |
| Sparkling highlights | Sharp highlights on fine normals | Specular aliasing |
| Trails behind movers | Bad motion vectors or history never rejected | Ghosting, motion vectors |
| Noisy edges just behind a mover | No history there yet | Disocclusion |
| Banding in skies and fog | Too few bits | Dithering, half-float buffers |
| Flicker between two surfaces | Depth fighting | Temporal stability |

## Support

| Technique | three WebGLRenderer | three WebGPURenderer | Godot 4 (F+ / Mobile / Compat) | Unity 6 URP | Unity 6 HDRP |
|---|---|---|---|---|---|
| MSAA | `antialias: true`; render target `samples` | `antialias: true` or `samples` | `msaa_3d`, all three | URP Asset | built in |
| FXAA / SMAA | add-on `FXAAPass`, `SMAAPass`, `FXAAEffect`, `SMAAEffect` | add-on `fxaa()`, `smaa()` | `screen_space_aa`, F+ and Mobile | camera setting | camera setting |
| TAA | write it (r188 removed `TAARenderPass`; for a still image use `SSAARenderPass`) | add-on `traa()` | `use_taa`, F+ | camera setting | camera setting |
| Temporal upscaling | write it | add-on `taau()` (spatial: `fsr1()`) | FSR2, MetalFX temporal (F+) | STP (spatial: FSR 1); 6.7+ also DLSS and MetalFX | STP, DLSS |
| Motion vectors | write it | built in `velocity` node | built in | built in | built in |
| Denoising | write it (r188 removed `PoissonDenoiseShader`) | add-on `denoise()`, `RecurrentDenoiseNode` | volumetric fog filter; others write it | write it | built-in denoisers for ray tracing |
| Specular AA | built in on standard and physical materials | built in on node standard and physical | screen-space roughness limiter | write it | Geometric Specular AA |
| Anisotropic filtering | `texture.anisotropy` | `texture.anisotropy` | project setting plus material filter | `anisoLevel` | `anisoLevel` |
| Dithering | `material.dithering` | built in `renderer.dithering` (r188) | `use_debanding`, F+ and Mobile | camera Dithering | camera Dithering |

## Terms

### Image stability
What: the picture holds still when nothing should change: no shimmer, crawl or boil.
Apply: treat it as a test, not a filter. Record a slow camera pan and a still shot on each quality preset. Fix in this order: mipmaps and anisotropy, specular, geometry edges (thicker thin wires, LODs from `game-performance`), then the AA method.
Best on: every 3D game; worst on distant foliage, fences and wet metal. A crisp unstable image looks worse than a slightly soft stable one.
Check: step through the recording frame by frame; pixels of static objects should barely change. Automate with `game-testing`.

### TAA
What: temporal anti-aliasing. The camera moves by a sub-pixel amount each frame, and frames are blended into an accumulated history.
Apply: jitter the projection (Halton sequence), reproject history with motion vectors, clamp history to the colour range of the current neighbourhood, blend mostly history (about 90%). three.js WebGPU: MRT `velocity` on the scene pass, then `traa(colour, depth, velocity, camera)`. Unity and Godot: a setting. Add mild sharpening.
Best on: desktop and console 3D with foliage, specular and effects that are noisy by design. Skip on pixel art, UI, and where motion clarity rules (competitive shooters: offer it off).
Check: strafe past a railing against sky; read for trails and blur.

### TAAU / temporal upscaling
What: TAA that renders below display resolution and rebuilds the full image from jittered history.
Apply: render scene, depth and velocity at a lower scale, resolve at output size. three.js: `scenePass.setResolutionScale(0.67)` then `taau()`. Godot: `scaling_3d_mode` FSR2 with `scaling_3d_scale` (AMD presets: 0.77, 0.67, 0.59, 0.5). URP: Upscaling Filter STP (needs compute, not OpenGL ES; it turns TAA on). Apply a negative mip bias (Godot does it for you). Draw UI at native size.
Best on: fill-rate or shader bound games at 1440p and up. Skip when CPU bound (it saves nothing) or when the input would be near 540p.
Check: compare thin geometry and particles in motion against native.

### MSAA / FXAA / SMAA
What: MSAA samples geometry edges several times in hardware. FXAA and SMAA find edges in the finished image and blur along them.
Apply: MSAA 4x for forward; `alphaToCoverage` on cutout materials. FXAA is the cheapest, needs sRGB input, and softens text: keep UI out. SMAA is sharper and costs more. MSAA plus SMAA or FXAA is allowed (URP docs).
Best on: MSAA for web and tiled mobile GPUs; SMAA for flat, clean art; FXAA as the last resort. Unity notes MSAA is cheaper than post AA only on tiled GPUs with no other custom passes. None of the three fixes specular shimmer.
Check: zoom into a near-horizontal edge and a thin cable while moving.

### Ghosting
What: faint copies trailing behind moving things, left over from history.
Apply: find which pixels lack vectors (show the velocity buffer: a mover that stays black is the culprit). Write vectors for skinned, instanced and vertex-animated meshes; clamp or clip history; reject on depth mismatch; raise the current-frame weight for particles and animated textures, or draw them after TAA. Godot says its TAA is incomplete for particles and skinned meshes. HDRP: enable Transparent Object Motion where transparents must reproject.
Best on: the first bug to check after turning on any temporal method. If it cannot be fixed on a hero effect, switch to MSAA.
Check: a high-contrast object moving fast over a plain background.

### Disocclusion
What: pixels that were hidden last frame and are visible now, so they have no usable history.
Apply: compare reprojected depth (or object id) with the current depth; on mismatch drop history and use a spatial filter of the current neighbourhood. three.js TRAA does this with a depth threshold. Also reset history on camera cuts and teleports.
Best on: matters for TAA, upscalers, temporal ambient occlusion, clouds and fog. Without history effects, ignore it.
Check: run a character past a detailed wall: a short noisy rim is normal, a smear is not. Cut the camera: no crossfade of the old shot.

### Motion vectors
What: a per-pixel 2D offset saying where this surface was on screen last frame. TAA, upscalers and motion blur read it.
Apply: the engine handles rigid transforms; anything that moves vertices in a shader must report it. See "Custom vertex shaders" below.
Best on: needed only if a temporal effect or motion blur is on; it costs an extra output or pass, so leave it off otherwise. Transparents usually write none (URP: opaque and alpha-clipped only).
Check: view the buffer: static world is zero with a still camera; a waving flag is not.

### Denoising
What: turning a few noisy samples per pixel into a clean image. A-trous is a blur with widening gaps between taps, stopped at edges. SVGF adds temporal accumulation and uses variance to set the blur strength.
Apply: use the engine's denoiser (HDRP ray tracing, `denoise()` for AO in three.js). If writing one: guide weights by depth, normal and luminance; 3 to 5 a-trous passes with step 1, 2, 4 (starting values); denoise lighting without albedo, then multiply it back.
Best on: ray-traced or screen-space AO, GI, reflections, soft shadows. Skip when more samples or a baked result is cheaper, which on web and mobile it usually is.
Check: move the light: no smear or boiling blotches.

### Specular aliasing
What: tiny bright highlights that sparkle because one pixel covers many different normals.
Apply: raise roughness where normals vary. three.js does this from geometry normals on standard materials; it does not cover detail in normal maps, so bake normal variance into the roughness mips (Toksvig-style) or soften the normal map. Godot: screen-space roughness limiter. HDRP: Geometric Specular AA (smoothness is reduced by curvature).
Best on: metal, wet ground, glossy low-roughness assets seen at distance. MSAA and FXAA do not help. A matte art style never has it.
Check: orbit a wet or metal prop under the sun with bloom on: no fireflies.

### Mip mapping
What: pre-shrunk copies of a texture, picked by how small it appears on screen.
Apply: on for every 3D texture; about 33% more memory for square ones. three.js generates them for images by default; compressed textures (KTX2) do not, so encode mips into the file. Godot: enable Mipmaps on import; 2D textures have it off by default. Pad atlases so neighbours do not bleed at low mips. For cutout foliage, preserve alpha coverage per mip.
Best on: all 3D and zoomable 2D. Skip for UI and fixed-scale sprites: it wastes memory and can blur.
Check: walk away from a checker floor: it fades to grey, it does not sparkle.

### Anisotropic filtering
What: extra texture samples along the slanted direction, so floors and roads stay sharp into the distance.
Apply: `texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())` (WebGPU: `renderer.getMaxAnisotropy()`); Godot: material filter "linear mipmap anisotropic" plus the project level; Unity: Aniso Level 4 to 8 (starting values). WebGL2 needs the `EXT_texture_filter_anisotropic` extension; three.js handles it.
Best on: ground, roads, walls seen at grazing angles; cheap on desktop. Skip for UI, skies and camera-facing sprites; lower it on weak mobile.
Check: look along a road marking from standing height.

### Temporal stability / flicker
What: brightness or surfaces that change between frames with no real cause.
Apply: sort by cause. Z-fighting: separate the surfaces, raise the near plane, use a logarithmic or reversed depth buffer where offered. Shadow swim: snap the shadow camera to texels. Single bright pixels feeding bloom: clamp before the downsample. LOD popping: cross-fade (`game-performance`). Noisy effects: fixed or blue-noise sampling plus accumulation. Never flash large areas: see the photosensitivity rules in `ui-ux-game`.
Best on: run this before any release on every preset; TAA hides some causes and MSAA hides none of them.
Check: two consecutive frames of a still camera, subtracted.

### Blue noise / dithering
What: adding tiny noise before values are rounded, so steps become grain. Blue noise has no large clumps, so the eye reads it as smooth.
Apply: after output conversion add noise of about one 8-bit step, `(n - 0.5) / 255`. Use a small tiling texture (64x64 is enough) instead of `random()`; offset it per frame only if something averages over time. Also use it to jitter ray-march start points. three.js WebGL: `material.dithering = true`; WebGPU: `renderer.dithering = true`; Godot: `use_debanding`.
Best on: skies, fog, vignettes, dark scenes; near free. Skip on pixel art with a fixed palette, unless ordered (Bayer) dither is the style.
Check: boost contrast on a screenshot of a dark gradient: no bands.

## Custom vertex shaders and motion vectors

A vector is `currentNDC - previousNDC`. Both positions need the same deformation, evaluated with that frame's data: previous time, previous parameters, previous transform and camera. Use projections without the TAA jitter. If the shader moves a vertex and the previous position does not, TAA believes it stood still and smears it.

- three.js WebGPU: `velocity` uses `positionPrevious` for the old position. r188 fills it for skinned, instanced, batched and morphed meshes (r187 skipped morph targets). A `positionNode` changes only the current position, so assign the previous one too. Run on r188: the velocity buffer reads zero when `time` stands still and not when it moves. `wave` is your deformation and `previousTime` a uniform holding last frame's `time`:

```js
material.positionNode = Fn(() => {
	positionPrevious.assign(wave(positionPrevious, previousTime));
	return wave(positionLocal, time);
})();
```

- three.js WebGL: nothing built in. Keep last frame's model, view, projection and time in uniforms, run the vertex function twice, and render velocity to its own target.
- Godot Forward+: the engine runs `vertex()` twice, the second time with the previous frame's `TIME` and transforms. Drive motion from those. A uniform you change each frame keeps its new value in both runs (inferred from the shader source): derive it from `TIME` in the shader.
- Unity Shader Graph (URP Lit and Unlit): set Additional Motion Vectors to Time-Based for `Time`-driven motion, or Custom to output the previous-frame offset. Hand-written shaders need a pass tagged `LightMode = MotionVectors` that shares the deformation function.
