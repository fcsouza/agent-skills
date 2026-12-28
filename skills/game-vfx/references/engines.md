# What each engine gives you

Versions: three 0.188.0, Phaser 4.3.0, PixiJS 8.24.0, Godot 4.8, Unity 6.7 LTS. Checked 2026-12-28. Code for Unity was not compiled or run.

## Pick

| Need | Section |
|---|---|
| Live particles, a baked sheet, or a shader? | Live, baked or shader |
| three.js or React Three Fiber | three.js |
| Phaser 4 | Phaser 4 |
| PixiJS 8 | PixiJS 8 |
| Godot, above all on the web | Godot 4 |
| Unity, above all on web and mobile | Unity |

## Live, baked or shader

| Use | When | Skip when | Cost |
|---|---|---|---|
| Baked sheet | Painted or pixel art, shapes that morph (fire, smoke, liquid), the target lacks a feature | It must follow aim or power, long loops, texture memory is tight | One quad. Memory is frames x width x height x 4 bytes: 64 frames of 256 px are 16 MiB before mipmaps |
| Live particles | Sparks, debris, dust, team colour, scale with power | A specific hand-drawn shape | CPU or GPU per particle, overdraw |
| Shader on a mesh | Arcs, rings, beams, shields, dissolves | 2D pixel art | One draw, fill cost |

Pixel art stays at whole number scale. A baked sheet is not rotated; the live core redraws at any angle. How to check: draw calls, fill time and texture memory on the slowest target (`game-performance`).

## three.js

- `boilerplate/three-effects.ts`: GPU sprite burst, slash arc and ground ring on `WebGLRenderer`. Each is a function of its age. Run `renderer.compileAsync` for the pool at load time.
- Do not use `Points` for sized particles. `WebGPURenderer` draws points at 1 px; use instanced `Sprite`s. On WebGL the hardware caps the point size.
- `WebGPURenderer` does not run `ShaderMaterial`. There, write TSL: stateless first (position from `time` and `range()`, as in the `webgpu_particles` example), compute (`instancedArray`, `Fn().compute()`) only when particles need memory, such as collision.
- Soft particles: none built in. Compare your fragment depth with `viewportLinearDepth` in TSL, or with a depth texture in GLSL.
- `InstancedMesh` for debris. Transparent instances are not sorted one by one, so prefer order independent blending (additive) there.
- Libraries: `three.quarks` (MIT) has an editor, JSON effects, Unity Shuriken import, a WebGPU build and `quarks.r3f`. It runs its own simulation, so check that it can seek before you tie it to server age.
- R3F: create effects once, set `uAge` through refs in `useFrame`. Never put age in React state.

## Phaser 4

- `boilerplate/phaser-effects.ts`: a seeded burst on pooled images and a sheet player with an emission layer.
- `this.add.particles()` is fine for decoration. Its random ranges call `Math.random()` (`EmitterOp`, `FloatBetween`), so a server seed cannot repeat them. `Phaser.Math.RND` does not change that. `fastForward(ms)` and the `advance` option start an emitter late, with different random draws.
- Hit flash: `sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL)`. `setTintFill` is gone.
- FX and masks are now filters. `Mesh` and `Plane` were removed. `Rope` remains, for trails.
- WebGL has four native blend modes: NORMAL, ADD, MULTIPLY, SCREEN.
- Screen distortion: `this.cameras.main.filters.internal.addDisplacement(textureKey, x, y)`.
- `SpriteGPULayer` (WebGL only, one texture, costly to edit) suits rain and dust, not hit effects.

## PixiJS 8

- There is no emitter in the engine, and `@pixi/particle-emitter` 5.0.10 declares peers below 8. Use `boilerplate/pixi-effects.ts`.
- `ParticleContainer` with `Particle`: no children, filters or events per particle, one blend mode per container, API still marked experimental. Mark what changes in `dynamicProperties`, or call `update()`.
- `tint` multiplies (`outColor * vColor` in the shader), so it cannot turn a sprite white. For a hit flash use a white silhouette texture, an added copy, or a filter.
- `add` blending adds nothing for black, so RGB-on-black emission sheets work as they are.
- Trails: `MeshRope` with a list of points.
- Shockwave: `pixi-filters` 6 (the v8 line), `pixi-filters/shockwave`. Displacement is built in. Share filter instances and set `filterArea`.

## Godot 4

- `boilerplate/godot_effects.gd` with `erosion.gdshader`: a seeded burst. `use_fixed_seed`, `seed`, `speed_scale = 0`, then `restart(true)` and `request_particles_process(age)`. The method exists on GPU and CPU particle nodes, 2D and 3D.
- Seeking twice gives the same pixels. A GPU burst that played to t matched seek(t) within one 1/60 s step in our run; `CPUParticles2D` matched exactly. The CPU copy of a burst draws different random numbers from the GPU one.
- The cost of a seek grows with the age. Do not seek a long loop: start it with `preprocess`, or let it run.
- Web exports use only the Compatibility renderer. Missing there: particle trails, sub-emitters (the editor warns), `emit_particle()`, SDF particle collision (3D). The 4.8 GLES3 particle shader does apply sphere and box attractors and sphere, box and height field collision; vector field attractors do nothing. We read the source and did not test these.
- Without trails on the web: stretched sparks (`particle_flag_align_y` with a tall texture), a `Line2D` fed with past positions, or a baked sheet.
- Flipbook: `CanvasItemMaterial` with particle animation (H and V frames) in 2D, `StandardMaterial3D` with `BILLBOARD_PARTICLES` in 3D, where `anim_speed_min` must be above zero.
- Particle age in a shader: `INSTANCE_CUSTOM.y` in the vertex function.
- Soft particles: `proximity_fade_enabled` on the 3D material. Decals work in all renderers.
- Changing `amount` restarts the system. Vary `amount_ratio` instead.

## Unity

- `boilerplate/UnityEffects.cs`: seed the root and its children, `Simulate(age, true, true, true)`, `Play()`. Not compiled or run.
- Seeded replay needs `useAutoRandomSeed = false` and a `randomSeed` per system.
- Built-in Particle System (thousands, every pipeline) or VFX Graph (millions, URP and HDRP, needs compute shaders). Web on WebGL2 has no compute, so use the Particle System there. WebGPU has compute but Unity lists its browser support as limited. Our rule: web and mobile use the Particle System.
- URP Particles Unlit has Alpha, Premultiply, Additive and Multiply blending, Soft Particles (needs Depth Texture), Flip-Book Blending and Distortion (needs Depth Texture).
- The Built-In Render Pipeline is deprecated in 6.7. Start new effects in URP.
- Versions, project files and what an agent may edit: `game-unity`.
