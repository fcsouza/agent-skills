# Sky, air and water

Checked against three.js r187, pmndrs `postprocessing` 6.39.6, Godot 4.8 and Unity 6.3 (6000.3). Sources are in `sources.md`. Ship the cheap version first, measure, then move up one step.

## Pick

| Need | Start with (cheap) | Move up to (cost) |
|---|---|---|
| A sky behind the level | Gradient dome or cubemap | Atmospheric scattering (lookup tables, sun-driven) |
| Far things must read as far | Fog toward the sky colour | Aerial perspective (a 3D lookup) |
| Fog that sits in valleys | Exponential height fog | Volumetric fog (froxels) |
| Sun shafts | A few additive quads | Radial screen blur, then shadowed volumetrics |
| Clouds | Scrolling noise layer on the dome | Ray-marched volumetric clouds |
| Sea or lake | Scrolling normal maps, then Gerstner waves | FFT ocean |
| Water that meets land | Depth fade and a foam texture | Simulated foam, wet sand |

## Support

`built in` needs only a setting or class. `add-on` ships beside the engine. `write it` means your own shader.

| Technique | three WebGLRenderer | three WebGPURenderer | Godot 4 (F+ / Mobile / Compat) | Unity 6 URP | Unity 6 HDRP |
|---|---|---|---|---|---|
| Atmospheric sky | add-on `Sky` | add-on `SkyMesh` | built in `PhysicalSkyMaterial` | built in `Skybox/Procedural` | built in Physically Based Sky |
| Aerial perspective | write it | write it | `fog_aerial_perspective` (per renderer not verified) | write it | built in, PBS Atmospheric Scattering |
| Height fog | write it (`Fog`, `FogExp2` are distance only) | built in `exponentialHeightFogFactor` | built in, all three | write it (built-in fog is distance only) | built in Fog override |
| Volumetric fog | write it | built in `VolumeNodeMaterial`, you write density | built in, F+ only | write it | built in |
| God rays | add-on `GodRaysEffect` | add-on `GodraysNode` | volumetric fog (F+), else write it | write it | built in via volumetric fog |
| Volumetric clouds | write it (`Sky` has a flat layer) | write it (`SkyMesh` has a flat layer) | write it (sky shader) | write it | built in Volumetric Clouds |
| Rain | write it | write it | write it (`GPUParticles3D`) | write it (particles) | write it (particles) |
| Ocean | add-on `Water` is flat; write waves | add-on `WaterMesh` is flat; write waves | write it | write it | built in Water System |
| Foam | write it | write it | write it | write it | built in (Water System) |
| Shoreline wetness | write it | write it | write it | write it | water decals help; wetness write it |
| Underwater | write it | write it | write it (fog plus screen shader) | write it | built in underwater view |
| Refraction | built in `transmission`; add-on `Refractor`, `Water2` (both gone in r188) | built in `transmission`; add-on `Water2Mesh` | built in `refraction_enabled` | write it (Opaque Texture) | built in refraction models |

## Sky and air

### Atmospheric scattering
What: the sky colour that comes from air scattering sunlight: blue overhead, pale at the horizon, orange at dusk.
Apply: start with a gradient dome, sampled by view direction. For a day cycle use an analytic sky: three.js `Sky` / `SkyMesh` (Preetham model; `scale.setScalar(10000)`), Godot `PhysicalSkyMaterial`, HDRP PBS. The full version is Hillaire's method: small lookup tables (transmittance 256x64, sky view 200x100) rebuilt as the sun moves. His paper reports 0.31 ms at 720p on a GTX 1080, and Fortnite's sky at about 1 ms on an iPhone 6s. Feed the same sky into the environment light so objects match it.
Best on: outdoor games with time of day. Skip for a fixed time (bake an HDR cubemap) and for stylised 2D.
Check: move the sun to the horizon. Sky, fog and ambient light must all warm together.

### Aerial perspective
What: distance washes objects toward the colour of the air between them and the camera.
Apply: cheap: fog whose colour is the sky colour in that view direction, not one grey. Godot: raise `fog_aerial_perspective` with `background_mode` Sky. HDRP: enable Atmospheric Scattering on the PBS. Full: a small 3D lookup over the view frustum (Hillaire uses 32x32x32 over 32 km) sampled by pixel depth. Start with 30% blend at the far plane (starting value, tune by playtest).
Best on: landscapes, flight and strategy zoom-outs. Skip in interiors. In competitive play, check that distant enemies still stand out.
Check: a far mountain against the sky has no hard cut-out edge.

### Height fog
What: fog whose density falls off with altitude, so it pools in low ground.
Apply: cheapest real atmosphere you can ship. WebGPU: `scene.fogNode = fog(color(...), exponentialHeightFogFactor(density, height))`. Godot: `fog_enabled`, `fog_height`, `fog_height_density`. HDRP: Fog override, Base Height and Maximum Height. WebGL and URP: integrate `density * exp(-falloff * y)` along the view ray in the material or in a depth-based pass. Apply it before tone mapping, to the sky too or not by choice.
Best on: web, mobile, any outdoor level: it costs a few instructions per pixel. Skip it where the player must see far down (sniper maps, platformer pits).
Check: fly the camera above and below the fog top. No visible plane, no popping.

### Volumetric fog / froxels
What: fog that is lit and shadowed in 3D. A froxel is a cell of a 3D grid fitted to the camera frustum.
Apply: inject density per froxel, light each cell (with shadow maps), accumulate front to back, then apply by pixel depth. Wronski's version used 160x90x64 or x128 and cost about 1.1 ms on console hardware of its time. Godot: `Environment.volumetric_fog_enabled` plus `FogVolume` nodes for local patches; Forward+ only. HDRP: Fog override, Volumetric Fog; set its distance and denoising mode. three.js WebGPU: a box with `VolumeNodeMaterial`; the official example uses 12 steps and a dithered offset to hide banding.
Best on: desktop and console, night scenes, interiors with windows. Skip on Mobile, Compatibility and low-end web: use height fog and shaft quads.
Check: move a light fast. A trail means temporal reprojection is too strong.

### God rays / light shafts
What: visible beams where something blocks part of a bright light in hazy air.
Apply: three tiers. 1: additive cone or quad meshes with scrolling noise, faded near the camera. 2: screen-space radial blur toward the light's screen position, from a buffer where occluders are black (GPU Gems 3, ch. 13); render it at half resolution. 3: ray march against shadow maps (`GodraysNode`, which needs shadows on and a point or directional light) or volumetric fog.
Best on: forests, temples, windows, dusk. Tier 2 fails when the light leaves the screen: fade it out with the angle. Never put shafts over targets or text.
Check: pan the sun off screen. No sudden vanish, no streaks on foreground objects.

### Volumetric clouds
What: clouds with thickness that you march a ray through, lit from the sun, so you can fly under or into them.
Apply: cheap: one or two noise layers on the sky dome, scrolled at different speeds (`Sky` / `SkyMesh` expose `cloudCoverage`, `cloudDensity`, `cloudSpeed`). Full: 3D noise textures shaped by a weather map, ray march with a few light samples per step, at quarter resolution with temporal reprojection. Guerrilla's Nubis set a 2 ms GPU budget on console. HDRP: Volumetric Clouds override.
Best on: flight and open-world games on desktop and console. Skip on web mobile: a painted sky looks better for near zero cost.
Check: orbit fast and look at mountain silhouettes against clouds for halos and smearing.

### Participating media
What: any volume that absorbs, scatters or emits light on the way through: air, fog, smoke, water.
Apply: use one vocabulary for all of them. Absorption removes light, out-scattering redirects it, in-scattering adds it, and the phase function says in which direction (forward for haze). Transmittance over distance `d` in a uniform medium is `exp(-extinction * d)` (Beer-Lambert). Godot exposes density, albedo, emission and anisotropy; HDRP exposes fog albedo and anisotropy.
Best on: the model behind fog, clouds, smoke and underwater. Pick coefficients once per medium instead of tuning each effect by eye. A smoke sprite needs none of this.
Check: double the distance through the medium: what remains should be the square of the old fraction.

## Water and weather

### Rain
What: falling streaks, splashes, ripples and wet surfaces. The wet world sells it more than the drops.
Apply: particles in a box that follows the camera, stretched along velocity; splash sprites on impact; a height map from above so nothing falls indoors (Godot: `GPUParticlesCollisionHeightField3D`; three.js WebGPU has a compute particle rain example). Wet surfaces: darken base colour, raise smoothness, animate ripple normals in puddles (Lagarde's write-up). Start with 5 to 20 thousand drops on desktop, far fewer on mobile (starting values, profile). Cheap version: two scrolling streak layers in screen space.
Best on: mood and weather gameplay. Offer a density setting: rain hides targets and adds motion noise.
Check: stand under a roof; look straight up and down.

### FFT ocean
What: an ocean surface built by inverse Fourier transform of a wave spectrum (Tessendorf), giving thousands of waves at once.
Apply: go in steps. 1: two scrolling normal maps on a flat plane. 2: 4 or so Gerstner waves in the vertex shader; keep summed steepness at or below 1 or crests loop over (GPU Gems, ch. 1). Compute the normal analytically. 3: FFT in compute, a few cascades (for example 256x256 each, starting value) producing height, horizontal offset and normals. Boats need the same height function on the CPU or a read-back. HDRP: Water System.
Best on: sailing and naval games on desktop. Gerstner is enough on web and mobile. FFT needs compute, so WebGL2 means fragment-pass tricks: avoid.
Check: look from high up for tiling; check a floating object stays on the surface.

### Foam / whitecaps
What: white water at breaking crests, wakes and obstacles.
Apply: cheap: a foam texture masked by wave height and by depth difference between water and scene (`sceneDepth - waterDepth` below a threshold). Wakes: trail decals. Full: in an FFT ocean, mark where the horizontal displacement folds the surface (Jacobian near or below zero), write it to a texture and fade it over time. HDRP: foam from simulation and water decals.
Best on: any stylised or real water; the depth-edge version is nearly free where a depth texture already exists. Skip on still ponds.
Check: foam follows the shore as waves move, and fades instead of blinking.

### Shoreline wetness
What: the darker, shinier band where water has just touched sand or rock.
Apply: in the terrain material, compare world height with water level plus current wave run-up. Below it: multiply base colour by about 0.6 and drop roughness to about 0.1 (starting values). Keep a slowly drying value in a mask so the band lags behind the retreating wave.
Best on: beaches and riverbanks seen up close. Invisible from a strategy camera: skip.
Check: the band moves up fast and dries slowly. No hard line.

### Underwater scattering / absorption
What: water eats red first, then green, and scatters light into a blue-green haze that grows with distance.
Apply: when the camera is below the surface: per channel, `colour = scene * exp(-k * distance) + waterColour * (1 - exp(-k * distance))`, with `k` highest for red. Fade by depth below the surface too. Add caustics and drifting particles. Draw the surface from below with total internal reflection outside the bright circle overhead. Muffled audio belongs to `elevenlabs-sound-music`.
Best on: diving and swimming sections. A uniform fog colour swap is enough for a two-second dip. Keep enemies and pickups readable: raise their contrast.
Check: a red object turns dark within a few metres. The waterline does not flash when the camera crosses it.

### Refraction
What: light bends at water or glass, so what is behind looks shifted.
Apply: cheap: sample the opaque scene colour with a UV offset from the surface normal; reject samples whose depth is in front of the surface. three.js: `MeshPhysicalMaterial` `transmission`, `ior`, `thickness`, or `viewportSharedTexture` in TSL. Godot: `refraction_enabled` and `refraction_scale`. URP: enable Opaque Texture and offset it (Unity ignores MSAA on some mobile devices when it is on). HDRP: choose a sphere or planar refraction model.
Best on: water, ice, glass. It costs a scene colour copy, and transparent objects behind are missing from it. Skip on low-end mobile.
Check: a character standing in front of the water must not smear into it.
