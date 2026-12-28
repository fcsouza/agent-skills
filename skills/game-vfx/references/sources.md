# Sources

Each page was opened on the date shown. Code we ported is credited in `../NOTICE.md`.

## Craft, engines and multiplayer

- Klemen Lozar, frame blending with motion vectors, https://www.klemenlozar.com/frame-blending-with-motion-vectors/ (opened 2026-12-28).
- Riot Games, League of Legends VFX Style Guide (mirror) - https://raw.githubusercontent.com/ricocc/lol-vfx-style-guide/main/en.html - supports: primary and secondary, loudness by importance, value, saturation, hue, shape, timing, real hit area - checked 2026-12-28
- W3C, Understanding SC 2.3.1 Three Flashes or Below Threshold - https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html - supports: flash and red flash thresholds, area limit - checked 2026-12-28
- Microsoft, Xbox Accessibility Guideline 118 - https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/118 - supports: three flashes a second, 20% of screen, red, stripes - checked 2026-12-28
- Game Accessibility Guidelines, No essential information by colour alone - https://gameaccessibilityguidelines.com/ensure-no-essential-information-is-conveyed-by-a-fixed-colour-alone/ - supports: shape or pattern with colour, custom colours - checked 2026-12-28
- Drew Skillman, GDC 2013 VFX roundtable notes - https://www.drewskillman.com/gdc2013_vfxroundtable.pdf - supports: premultiplied alpha with a mask for additive and covering parts (Julian Love, Diablo) - checked 2026-12-28
- NVIDIA, GPU Gems 3 chapter 23 - https://developer.nvidia.com/gpugems/gpugems3/part-iv-image-effects/chapter-23-high-speed-screen-particles - supports: soft particle formula, low resolution particle frame rates - checked 2026-12-28
- Phaser, EmitterOp.js v4.3.0 - https://raw.githubusercontent.com/phaserjs/phaser/v4.3.0/src/gameobjects/particles/EmitterOp.js - supports: random ranges use FloatBetween and Between - checked 2026-12-28
- Phaser, FloatBetween.js v4.3.0 - https://raw.githubusercontent.com/phaserjs/phaser/v4.3.0/src/math/FloatBetween.js - supports: Math.random - checked 2026-12-28
- Phaser, ParticleEmitter.js v4.3.0 - https://raw.githubusercontent.com/phaserjs/phaser/v4.3.0/src/gameobjects/particles/ParticleEmitter.js - supports: fastForward, advance - checked 2026-12-28
- Phaser, v4 migration guide - https://raw.githubusercontent.com/phaserjs/phaser/v4.3.0/changelog/v4/4.0/MIGRATION-GUIDE.md - supports: TintModes.FILL, filters, Mesh and Plane removed, four blend modes - checked 2026-12-28
- Phaser, Displacement.js v4.3.0 - https://raw.githubusercontent.com/phaserjs/phaser/v4.3.0/src/filters/Displacement.js - supports: camera displacement filter - checked 2026-12-28
- PixiJS, ParticleContainer guide - https://pixijs.com/8.x/guides/components/scene-objects/particle-container - supports: limits, dynamicProperties, experimental - checked 2026-12-28
- npm registry, @pixi/particle-emitter - https://registry.npmjs.org/@pixi/particle-emitter/latest - supports: 5.0.10, peers below 8 - checked 2026-12-28
- PixiJS, defaultProgramTemplate.ts v8.24.0 - https://raw.githubusercontent.com/pixijs/pixijs/v8.24.0/src/rendering/high-shader/defaultProgramTemplate.ts - supports: tint multiplies - checked 2026-12-28
- PixiJS, MeshRope.ts v8.24.0 - https://raw.githubusercontent.com/pixijs/pixijs/v8.24.0/src/scene/mesh-simple/MeshRope.ts - supports: trail mesh - checked 2026-12-28
- PixiJS filters README - https://raw.githubusercontent.com/pixijs/filters/main/README.md - supports: v6 for PixiJS 8, shockwave - checked 2026-12-28
- three.js, PointsNodeMaterial.js r188 - https://raw.githubusercontent.com/mrdoob/three.js/r188/src/materials/nodes/PointsNodeMaterial.js - supports: 1 px points on WebGPU, Sprite instancing - checked 2026-12-28
- three.js, webgpu_particles example r188 - https://raw.githubusercontent.com/mrdoob/three.js/r188/examples/webgpu_particles.html - supports: stateless particles from time and range() - checked 2026-12-28
- three.js, ViewportDepthNode.js r188 - https://raw.githubusercontent.com/mrdoob/three.js/r188/src/nodes/display/ViewportDepthNode.js - supports: viewportLinearDepth - checked 2026-12-28
- three.js, WebGLRenderer docs - https://threejs.org/docs/pages/WebGLRenderer.html - supports: compileAsync - checked 2026-12-28
- three.quarks README - https://raw.githubusercontent.com/Alchemist0823/three.quarks/master/README.md - supports: features, WebGPU build, quarks.r3f, Shuriken import - checked 2026-12-28
- Godot, GPUParticles3D class - https://docs.godotengine.org/en/stable/classes/class_gpuparticles3d.html - supports: seed, request_particles_process, emit_particle not in Compatibility - checked 2026-12-28
- Godot, CPUParticles2D class - https://docs.godotengine.org/en/stable/classes/class_cpuparticles2d.html - supports: convert_from_particles, seed, request_particles_process - checked 2026-12-28
- Godot, Exporting for the Web - https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html - supports: Compatibility only - checked 2026-12-28
- Godot, Renderers - https://docs.godotengine.org/en/stable/tutorials/rendering/renderers.html - supports: no trails or SDF collision in Compatibility - checked 2026-12-28
- Godot, gpu_particles_3d.cpp 4.8 - https://raw.githubusercontent.com/godotengine/godot/4.8-stable/scene/3d/gpu_particles_3d.cpp - supports: sub-emitter and trail warnings - checked 2026-12-28
- Godot, GLES3 particles.glsl 4.8 - https://raw.githubusercontent.com/godotengine/godot/4.8-stable/drivers/gles3/shaders/particles.glsl - supports: attractors and collision in Compatibility - checked 2026-12-28
- Godot, GLES3 particles_storage.cpp 4.8 - https://raw.githubusercontent.com/godotengine/godot/4.8-stable/drivers/gles3/storage/particles_storage.cpp - supports: how a process request steps - checked 2026-12-28
- Godot, CanvasItem shaders - https://docs.godotengine.org/en/stable/tutorials/shaders/shader_reference/canvas_item_shader.html - supports: INSTANCE_CUSTOM, blend_premul_alpha - checked 2026-12-28
- Godot, BaseMaterial3D class - https://docs.godotengine.org/en/stable/classes/class_basematerial3d.html - supports: proximity fade, particle billboard flipbook - checked 2026-12-28
- Unity 6.7, ParticleSystem.useAutoRandomSeed - https://docs.unity.com/en-us/engine/6000.7/script-reference/unityengine/particlesystem/useautorandomseed.md - supports: constant seed for replay - checked 2026-12-28
- Unity 6.7, ParticleSystem.randomSeed - https://docs.unity.com/en-us/engine/6000.7/script-reference/unityengine/particlesystem/randomseed.md - supports: seed override - checked 2026-12-28
- Unity 6.7, ParticleSystem.Simulate - https://docs.unity.com/en-us/engine/6000.7/script-reference/unityengine/particlesystem/simulate.md - supports: late start - checked 2026-12-28
- Unity 6.7, ParticleSystem.Stop - https://docs.unity.com/en-us/engine/6000.7/script-reference/unityengine/particlesystem/stop.md - supports: StopEmittingAndClear - checked 2026-12-28
- Unity 6.7, Choosing your particle system - https://docs.unity.com/en-us/engine/6000.7/manual/visual-effects/particle-systems/choosing-your-particle-system.md - supports: Particle System against VFX Graph, Built-In RP deprecated - checked 2026-12-28
- Unity 6.7, Compare WebGPU and WebGL2 - https://docs.unity.com/en-us/engine/6000.7/manual/platform-specific/webgl/develop/graphics/web-graphics-apis-intro.md - supports: no compute on WebGL2, limited WebGPU support - checked 2026-12-28
- Unity 6.7, URP Particles Unlit - https://docs.unity.com/en-us/engine/6000.7/manual/materials-and-shaders/built-in/shaders-in-universalrp/reference/particles-unlit-shader.md - supports: blend modes, soft particles, flip-book blending, distortion - checked 2026-12-28

## Pixel effect core

- W3C, Understanding SC 2.3.1 Three Flashes or Below Threshold (WCAG 2.2) - https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html - supports: general and red flash definitions, 0.006 sr area as 25% of 341x256 at 1024x768, relative luminance, red R/(R+G+B) >= 0.8 and 0.2 u'v' difference - checked 2026-12-28
- patch-gg, pixelfx (MIT) - https://github.com/patch-gg/pixelfx - supports: painter, ramps, particle and effect recipes ported into scripts/vfx and scripts/fx - checked 2026-12-28
