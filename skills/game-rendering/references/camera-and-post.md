# Camera and post-processing

Checked against three.js r188, pmndrs `postprocessing` 6.39.6, Godot 4.8 and Unity 6.3 (6000.3). Sources are in `sources.md`. Anti-aliasing is in `anti-aliasing.md`.

## Pick

| Symptom or need | Term |
|---|---|
| Highlights clip to flat white, colours look harsh | Tone mapping |
| Too dark indoors, blown out outdoors | Exposure |
| The mood is wrong | Colour grading |
| Lamps tint the whole scene orange | White balance |
| Lights must carry real values | Physical camera |
| Direct the eye | Depth of field |
| Speed does not read | Motion blur |
| Bright things do not feel bright | Bloom |
| A filmic or "seen through a lens" look | Lens flare, chromatic aberration, vignetting, grain, distortion, halation |

## Order of the chain

The order of this skill. Engines with built-in post (Godot, URP, HDRP) fix most of it for you.

1. Scene render into a floating-point linear HDR target (lighting, fog, volumetrics, transparents).
2. Passes that need linear HDR and depth: ambient occlusion, reflections, then temporal AA or upscaling, motion blur, depth of field.
3. Bloom, glare, flare (they need values above 1).
4. Exposure, then tone mapping. White balance and most grading happen here, before or inside the curve.
5. Output conversion: linear to the display colour space (sRGB).
6. Passes that need display values: FXAA, a LUT authored on sRGB images, film grain, dithering.
7. HUD and text, drawn last so no lens effect touches them.

Lens vignette and chromatic aberration sit between 3 and 6; keep them out from under the HUD.

### The three.js traps

- WebGL applies `renderer.toneMapping` in materials only when they draw to the screen. With `EffectComposer` the scene goes to a render target, so add `OutputPass` near the end; it reads the renderer's tone mapping, exposure and output colour space. No `OutputPass` means a dark, linear image.
- Double sRGB (pale, washed out): `OutputPass` twice, or `OutputPass` plus your own `pow(c, 1/2.2)`. Older code pairs it with `GammaCorrectionShader`, which r188 removed.
- `FXAAPass` needs sRGB input: put it after `OutputPass`. The official SMAA example puts `SMAAPass` before it.
- pmndrs: keep `renderer.toneMapping = NoToneMapping`, set `frameBufferType: HalfFloatType` on its composer, and use `ToneMappingEffect` at the end. Its default 8-bit buffers clamp HDR and band. `postprocessing` 6.39.6 declares `three` below 0.188.0 (`game-client/references/three.md`).
- WebGPU: `RenderPipeline.outputColorTransform` (default `true`) converts after your `outputNode`. If you call `renderOutput()` yourself, set it to `false`, or you tone map twice (flat, grey highlights).
- WebGL `setEffects()` (needs a half-float `outputBufferType`) applies tone mapping and colour space itself; do not add `OutputPass`.
- A raw `ShaderMaterial` drawn straight to the screen needs `#include <tonemapping_fragment>` and `#include <colorspace_fragment>` to match other materials.

## Support

| Effect | three WebGLRenderer | three WebGPURenderer | Godot 4 (F+ / Mobile / Compat) | Unity 6 URP | Unity 6 HDRP |
|---|---|---|---|---|---|
| Tone mapping | built in `AgXToneMapping`, `ACESFilmicToneMapping`, `NeutralToneMapping`; `ToneMappingEffect` | same constants | built in Linear, Reinhard, Filmic, ACES, AgX | Tonemapping: Neutral, ACES | Tonemapping: Neutral, ACES, Custom, External |
| Exposure | `toneMappingExposure`; auto: pmndrs adaptive mode | `toneMappingExposure`; auto: write it | `tonemap_exposure`; auto in F+ only | Color Adjustments Post Exposure; auto: write it | Exposure override, incl. automatic |
| Grading / LUT | add-on `LUTPass`, `LUT3DEffect` | add-on `lut3D` | `adjustment_color_correction`, all three | Color Lookup, Color Adjustments, Curves | Color Adjustments, Curves; LUT via Tonemapping External |
| White balance | write it | write it | write it | White Balance | White Balance |
| Physical camera | focal length only | focal length only | `CameraAttributesPhysical` | camera physical properties, Bokeh DOF aperture | Physical Camera |
| Depth of field | add-on `BokehPass`, `DepthOfFieldEffect` | add-on `dof()` | `CameraAttributes*`, F+ and Mobile | Depth Of Field (Gaussian, Bokeh) | Depth Of Field |
| Motion blur | write it | add-on `motionBlur()` | write it (`CompositorEffect`, F+ and Mobile) | Motion Blur (camera, or camera and objects) | Motion Blur |
| Bloom | add-on `UnrealBloomPass`, `BloomEffect` | add-on `bloom()` | `glow_enabled`, all three | Bloom | Bloom |
| Lens flare | add-on `Lensflare` | add-on `lensflare()`, `LensflareMesh` | write it | Screen Space Lens Flare, Lens Flare (SRP) | same two |
| Chromatic aberration | add-on `ChromaticAberrationEffect` | add-on `chromaticAberration()` | write it | Chromatic Aberration | Chromatic Aberration |
| Vignette | add-on `VignetteShader`, `VignetteEffect` | add-on `vignette()` (`CRT.js`) | write it | Vignette | Vignette |
| Film grain | add-on `FilmPass`, `NoiseEffect` | add-on `film()` | write it | Film Grain | Film Grain |
| Lens distortion | add-on `LensDistortionEffect` | add-on `barrelUV` (`CRT.js`) | write it | Lens Distortion | Lens Distortion |
| Halation | write it | write it | write it | write it | write it |

In Godot, "write it" is a `canvas_item` shader on the screen texture, or a `CompositorEffect` (not Compatibility).

## Settings the player controls

This skill's rule: every effect below is a setting. Motion blur, chromatic aberration, film grain and camera shake each get an off switch or a 0 to 100% slider; they affect motion comfort and readability (Xbox Accessibility Guideline 117 asks for this for shake, bob and blur). Menu design is in `ui-ux-game`; shake itself is in `game-feel`.

## Image and colour

### Tone mapping
What: the curve that squeezes unlimited linear light into the 0 to 1 the screen can show.
Apply: render in HDR, apply one curve once. three.js: `renderer.toneMapping = AgXToneMapping`. In practice: ACES gives strong contrast and shifts hue and saturation in bright colours (orange fire drifts to yellow). AgX keeps hues steadier and fades bright colours toward white; it looks flatter, so add contrast in grading (Godot: AgX contrast setting). Khronos PBR Neutral (`NeutralToneMapping`) keeps authored base colours, for product and UI-like art. Choose before lighting the game: changing the curve later means relighting. three.js ACES and Godot Filmic/ACES also rescale exposure, so compare curves at matched brightness.
Best on: lit 3D, with pixel sprites in it too. Skip for flat 2D and flat pixel art: it changes your palette.
Check: a bright saturated emissive ramp. No flat clipped disc, no surprise hue jump.

### Exposure / eye adaptation
What: the brightness scale applied before the curve; adaptation changes it over time like an eye.
Apply: start manual: one value per area, blended in trigger volumes. three.js: `toneMappingExposure`. Auto: average the log luminance of a downsampled frame, ease toward the target, clamp the range, and adapt faster to bright than to dark. Start with 1 to 2 s each way (starting value, tune by playtest). Godot: `auto_exposure_enabled` (Forward+ only). HDRP: Exposure override.
Best on: games that walk between caves and daylight. Lock it in competitive games: adaptation hides players in doorways.
Check: stare at a lamp, turn away: recovery takes seconds, not minutes, and never pumps.

### Colour grading / LUT
What: a final colour change for mood. A LUT (lookup table) stores it as a 3D colour cube.
Apply: screenshot the game with a neutral LUT strip, grade the image in an editor, export the strip or a `.cube`. Apply it at the same stage it was authored: a LUT made from sRGB screenshots goes after output conversion (the three.js LUT example runs `LUTPass` after `OutputPass`). Godot: `adjustment_color_correction` with a `Texture3D` (SDR values only). Blend between LUTs for areas or damage states.
Best on: all platforms; one texture lookup. Do not use it to fix bad lighting.
Check: team colours, loot rarity and warning red still differ, including for colour-blind players (`ui-ux-game`).

### White balance
What: shifting temperature and tint so that white objects look white under coloured light.
Apply: URP and HDRP: White Balance override, Temperature and Tint. Elsewhere: scale the linear colour per channel (or in a cone space such as LMS) before tone mapping, or fold it into the LUT. Change it per area with the same volumes as exposure.
Best on: scenes where artists want warm interiors without retinting every lamp. Skip if your lights are already hand-picked: it is one more knob that fights them.
Check: a white test cube in each area looks intended, not accidentally blue.

### Physical camera
What: aperture, shutter and ISO settings that set exposure, depth of field and blur together, as on a real camera.
Apply: lower f-number means brighter and shallower focus; longer shutter means brighter and more blur; ISO scales brightness. Use it only with physical light units (lux, lumens). Godot: enable physical light units, then `CameraAttributesPhysical`. HDRP: Physical Camera. three.js: `setFocalLength()` sets field of view; there is no aperture-driven exposure.
Best on: cinematics, photo modes, teams with realistic lighting data. Skip for stylised games: arbitrary units are simpler.
Check: a sunny exterior at about f/16, 1/100 s, ISO 100 looks correctly exposed.

### Depth of field / bokeh
What: only a band of distance is sharp; bokeh is the shape and look of the blurred highlights.
Apply: compute a blur radius per pixel from depth against a focus distance, blur at half resolution, keep near and far separate so sharp objects do not halo. `dof(colour, scenePass.getViewZNode(), focusDistance, focalLength, bokehScale)`; Godot `dof_blur_near_*` / `far_*`; URP Gaussian (fast, far only) or Bokeh. Ease the focus distance, never snap it.
Best on: cutscenes, menus, inventory inspect, photo mode. Skip during play, above all in shooters: it blurs what the player needs, and autofocus guesses wrong. Never over HUD. In pixel art it destroys the grid.
Check: silhouettes in front of blurred backgrounds show no sharp or glowing outline.

### Motion blur
What: smearing along motion, like an open shutter.
Apply: sample along the motion vector of each pixel (`motionBlur(colour, velocity, samples)` in TSL; see the velocity rules in `anti-aliasing.md`), or camera-only blur from depth. Cap the length and scale by frame time, so 30 and 120 fps smear alike. Cheap alternative: speed lines, field-of-view widening.
Best on: racing and fast third-person at 30 fps. Skip in competitive games, VR and pixel art. Always offer off.
Check: whip the camera: the HUD and the followed character stay sharp.

## Lens

### Bloom / glare
What: light bleeding around very bright pixels.
Apply: threshold the HDR image (or keep it soft with no hard threshold), downsample to a mip chain, upsample and add back before tone mapping. `bloom(node, strength, radius, threshold)`; start low, about 0.3 strength (starting value). Make things glow by giving emissive values above 1, not by lowering the threshold. Godot Compatibility uses a simpler glow with fewer options.
Best on: neon, magic, sci-fi; also 2D with an HDR buffer. Hurts when everything blooms: enemies lose their outline and text smears. Render UI after it.
Check: white paper in daylight must not glow; a thin bright wire must not flicker.

### Lens flare
What: ghosts, streaks and halos from light bouncing inside a lens.
Apply: sprite flares placed along the line from the light to screen centre, faded by an occlusion test; or screen-space flare built from the bloom texture (`lensflare()`, Unity Screen Space Lens Flare).
Best on: sun in flight or driving games, cinematics. First-person eyes do not flare: use with intent. It covers targets in competitive play, and it looks wrong in 2D and pixel art unless drawn as sprites.
Check: put a wall between camera and light: the flare fades, not pops.

### Chromatic aberration
What: colour fringes toward the frame edges, from a lens focusing wavelengths differently.
Apply: sample red, green and blue with slightly different scales from centre; zero at centre, about 1 to 2 pixels at the corners at most (starting value). Pulse it on damage or a warp instead of leaving it on.
Best on: brief hit and glitch feedback. Hurts small text, thin lines, pixel art and aiming; it reads as a broken display. Off by default is a sound choice.
Check: read the smallest in-world sign near a corner.

### Vignetting
What: darker corners.
Apply: multiply by a smooth falloff on distance from centre; 10 to 30% at the corners (starting value). Tie extra strength to low health or sprint.
Best on: focus and damage feedback, VR comfort vignettes during movement. Costs almost nothing. Hurts when the minimap or corner threats sit in the dark area: draw HUD after it.
Check: a dark enemy in a corner is still visible on a dim phone screen.

### Film grain / sensor noise
What: animated fine noise, like film or a high-ISO sensor.
Apply: add noise after tone mapping, strongest in mid tones, at output resolution, re-seeded each frame. `film()`, `NoiseEffect`, Unity Film Grain. Keep it subtle; it also hides banding.
Best on: horror and found-footage looks. Skip on web streaming, small screens, pixel art and 2D UI-heavy games: video capture and compression turn it to mush.
Check: watch a recorded clip, not only the live screen.

### Lens distortion
What: straight lines bending outward (barrel) or inward (pincushion).
Apply: remap UVs by the squared distance from centre; zoom a little to hide the empty border. Mouse picking and aim must use the same mapping or clicks miss. Pulse it for scopes, drunkenness or speed.
Best on: security cameras, CRT styles, scopes. Hurts aiming, text and pixel art (resampling breaks the grid). VR applies its own lens correction; do not add more.
Check: click a button under the effect at a corner.

### Halation
What: a red-orange glow around strong highlights in film, where light passes the emulsion, bounces off the backing and exposes the red layer again.
Apply: no engine listed here ships it. Threshold bright areas, blur them a few pixels, tint red-orange and add (screen blend) before grain. Tighter and redder than bloom; a second small bloom pass does it.
Best on: film-look narrative games and photo mode. Skip in action games: it costs a blur pass and muddies edges. Never on UI or pixel art.
Check: red fringe only around very bright edges, none on mid greys.
