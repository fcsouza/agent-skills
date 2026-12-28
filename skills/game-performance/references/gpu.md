# GPU and draw submission

Full citations are in `sources.md`. "This skill's rule" marks a choice no source states.

## Pick

| Symptom or need | Term |
|---|---|
| CPU render time high, many objects | Draw calls, State changes, Instancing / batching |
| Too many objects for the CPU to cull and submit | GPU-driven rendering, Indirect draws |
| Slow with large or stacked transparent things | Overdraw |
| Freeze the first time something appears | Shader precompilation / pipeline cache |
| Long builds, many shaders | Shader permutations |
| One heavy shader slower than it looks | Register pressure / occupancy |
| Free GPU time beside graphics | Async compute |
| GPU fill bound | Dynamic resolution / upscaling, Variable rate shading |

## What exists on the web

| Feature | WebGL2 | WebGPU |
|---|---|---|
| Instancing | yes | yes |
| Multi-draw | `WEBGL_multi_draw` extension, where present | not in the spec |
| Compute shaders | no | yes |
| Indirect draws | no | yes (`drawIndirect`), one draw per call |
| Variable rate shading | no extension in the registry | no feature in the spec |
| Separate async compute queue | no | no: a device has one `queue` |
| Timer queries | extension, often absent | optional `timestamp-query` |

### Draw calls
What: each separate draw the CPU sends to the GPU. Every call costs CPU time in the engine, the browser and the driver.
Apply: count them first (`renderer.info.render.calls`, Godot's draw calls monitor, Unity Frame Debugger). Then merge static meshes, share materials, use atlases, instance repeats, cull. A few hundred is a safe web target; R3F's docs call 1000 the very maximum.
Best on: CPU submit bound, web and mobile above all. Does nothing for a fill or shader bound. Merging too much defeats culling: merge by area.
Check: calls and CPU render time fall together.

### State changes
What: switching shader, texture, blend mode or render target between draws. Often the expensive part of a draw.
Apply: order opaque draws by shader, then material, then texture; keep the number of shaders small; atlas textures; group 2D sprites by texture and blend mode (PixiJS batches break on blend mode changes). Unity's SRP Batcher cuts the state setup between draws that use one shader variant; it does not cut the draw count.
Best on: CPU submit bound with many materials. three.js sorts objects already; do not fight it without a capture. Transparent objects must stay back to front.
Check: a frame capture (Spector.js, Frame Debugger) shows fewer program and texture switches.

### Instancing / batching
What: instancing draws one mesh many times in one call. Batching joins different geometry that shares a material.
Apply:
- three.js `InstancedMesh`: one geometry, one material; `setMatrixAt`, then `instanceMatrix.needsUpdate = true`. It is frustum culled as one mesh by its bounding sphere; recompute it after moving instances.
- three.js `BatchedMesh`: different geometries, one material, culls each instance. On WebGL2 it uses `WEBGL_multi_draw`, with a loop of single draws without it. The WebGPU backend merges consecutive items that share a geometry into one instanced draw and issues one draw per run, so mixed or depth-sorted batches save state changes there more than draw calls.
- Godot: `MultiMeshInstance3D`. No per-instance culling, so split by area. `visible_instance_count` hides the tail.
- Unity 6: GPU Resident Drawer (URP, Forward+ or Deferred+, SRP Batcher on, compute shaders needed, not OpenGL ES). The manual lists excluded objects, such as those with MaterialPropertyBlocks or under an Animator.
Best on: foliage, rocks, debris, bullets, crowds with shader animation. Poor for a few unique objects. No help for fill.
Check: draw count drops; triangles stay the same.

### GPU-driven rendering
What: the GPU culls, picks LOD and writes the draw arguments itself in compute, so the CPU no longer walks every object.
Apply: keep instance data in GPU buffers; a compute pass tests each against the frustum (and a depth pyramid, `scene-scale.md`) and writes indirect arguments. In engines, prefer the built-in: Unity's GPU Resident Drawer with GPU Occlusion. In three.js use `WebGPURenderer` with TSL compute. Nanite is Unreal's version of the idea, taken down to triangle clusters.
Best on: tens of thousands of instances with heavy culling, on WebGPU, desktop or console. Not available on WebGL2. Below a few thousand objects the setup costs more than it saves (this skill's rule).
Check: CPU time stays flat as object count rises; GPU time does not grow more than the CPU saved.

### Indirect draws
What: a draw whose counts come from a GPU buffer, so compute can decide them without a readback.
Apply: WebGPU: a buffer with `INDIRECT` usage holding four 32-bit values (vertex count, instance count, first vertex, first instance), then `passEncoder.drawIndirect(buffer, 0)`. A non-zero first instance needs the `indirect-first-instance` feature. three.js: `IndirectStorageBufferAttribute` with `geometry.setIndirect()`, WebGPU backend only. WebGPU has no multi-draw indirect, so each mesh type is still one call. WebGL2 has none.
Best on: GPU culling, GPU particles, variable counts from compute. It does not reduce shading cost.
Check: read the buffer back in a debug build and compare with a CPU cull.

### Overdraw
What: the same pixel shaded several times: stacked particles, foliage, full-screen effects, UI layers.
Apply: see it first (Godot `Viewport.DEBUG_DRAW_OVERDRAW`; in three.js, override materials with a faint additive one). Draw opaque front to back; keep transparency small and tight: trim sprite quads, fewer and larger-alpha particles, render heavy particles at half resolution. Godot's Forward+ does a depth prepass; its Mobile renderer does not.
Best on: fill-bound frames, smoke and vegetation, phones. Does nothing for CPU submit. Alpha-tested foliage can still cost on mobile GPUs; measure.
Check: resolution test gain shrinks after the fix.

### Shader precompilation / pipeline cache
What: compiling shaders and pipeline states before they are first drawn, so play does not stall.
Apply:
- WebGL: compile and link all programs up front; poll with `KHR_parallel_shader_compile` instead of asking for status early.
- three.js: `await renderer.compileAsync(scene, camera)` behind the loading screen (it uses that extension). Include hidden variants: every light setup, fog, shadow state, skinned and instanced form.
- Godot 4.4+: Forward+ and Mobile precompile pipelines and use ubershaders. Enable features early, pre-instance spawned effects, and watch the pipeline monitors. Compatibility cannot: show each material and particle once during loading.
- Unity 6: trace with `GraphicsStateCollection` in a development build (tracing does not work in release builds), then `WarmUp` or `WarmUpProgressively` at load.
Best on: first-encounter hitches. Does nothing for steady frame time, and it lengthens loading.
Check: clear the driver or browser cache, play the path, count hitches.

### Shader permutations
What: the separate compiled versions of one shader, one per combination of features. They multiply: ten on/off switches give 1024.
Apply: list the features that really vary per platform; drop the rest. Unity: prefer `shader_feature` keywords over `multi_compile` where builds may strip, and check the variant count. three.js: each program is keyed by material features and light counts, so keep light counts fixed (set intensity to 0 instead of adding or removing lights) and watch `renderer.info.programs`.
Best on: build size, load time, memory and compile hitches. A runtime branch instead of a variant adds GPU cost; choose by measurement.
Check: program or variant count before and after; no new program appears during play.

### Register pressure / occupancy
What: a shader that needs many GPU registers leaves room for fewer threads at once, so memory waits are not hidden. Occupancy is the share of thread slots in use.
Apply: find the heavy shader with a GPU timer, then read its register use and occupancy in vendor tools (AMD RGA and RGP; other vendors have their own). Lower it: fewer live variables across texture samples, sample then use, smaller types where the platform has them, split a rare expensive branch into its own variant, because the worst branch sets the cost for all.
Best on: heavy fragment or compute shaders on desktop GPUs with native tools. Invisible from a browser. Higher occupancy does not help arithmetic-bound shaders. Skip it until the pass is proven hot.
Check: the same pass takes less GPU time.

### Async compute
What: running compute on a second GPU queue so it overlaps graphics work.
Apply: Unity: check `SystemInfo.supportsAsyncCompute`, then `Graphics.ExecuteCommandBufferAsync`; Unity 6 reports it on DirectX 12 (consoles: see their docs), not Vulkan, Metal or WebGPU. Godot: no public API verified. WebGPU and WebGL2: not available.
Best on: native console and DirectX 12 titles with long compute passes beside work that leaves arithmetic units idle, such as shadow rendering. It can slow both queues if they want the same units. It does not apply to web or mobile games of this pack.
Check: GPU frame time with the queue on and off.

### Dynamic resolution / upscaling
What: render the 3D scene at a fraction of the screen size, change the fraction as load changes, and scale up to the display.
Apply:
- Web: `boilerplate/dynamic-resolution.ts` picks the scale. Keep the UI at full resolution. three.js has `FSR1Node` and `TAAUNode` for `WebGPURenderer`.
- Godot: set `scaling_3d_scale` at run time. FSR 1 and FSR 2.2 need Forward+; others use bilinear. 2D has no 3D scaling.
- Unity 6: dynamic resolution works on some platforms in URP; HDRP has its own path. STP cannot be combined with dynamic resolution in URP.
- Cost falls roughly with the square of the scale: 0.7 shades about half the pixels.
Best on: fill and shading bounds on phones and high-DPI screens. Useless when CPU or vertex bound. Temporal upscalers need motion vectors and can ghost (`game-rendering`).
Check: GPU time drops; text stays sharp; the scale does not oscillate.

### Variable rate shading
What: shading one pixel result for a 2x2 or 4x4 block while edges keep full resolution.
Apply: Godot 4 (Forward+ and Mobile, supported GPUs only): Project Settings, Rendering > VRS, Mode `Texture` with a density map, or `XR` for foveation; on a custom viewport set it on the `Viewport`. Unity 6.1+ URP: the shading rate API on DirectX 12, Vulkan devices with fragment shading rate, and current consoles; `SetShadingRateFragmentSize` for a whole draw or a shading rate image from a custom render pass. Not available on WebGL2 or WebGPU.
Best on: VR with foveation, flat low-detail surfaces, motion-blurred areas. Little gain on vertex, CPU or bandwidth bounds, and fine text or dithered textures get visibly worse.
Check: GPU pass time, and a side-by-side capture.
