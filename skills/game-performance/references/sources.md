# Sources

## Measure
- web.dev, "Rendering performance" - https://web.dev/articles/rendering-performance - supports: 16.66 ms at 60 Hz, about 10 ms for page work - checked 2026-12-28
- Android, "Frame Pacing library" - https://developer.android.com/games/sdk/frame-pacing - supports: uneven frame times, Swappy, Unity Optimized Frame Pacing - checked 2026-12-28
- CapFrameX, "Explanation of different performance metrics" - https://www.capframex.com/blog/post/Explanation%20of%20different%20performance%20metrics - supports: percentile versus x% low average - checked 2026-12-28
- Chrome, "Long Animation Frames API" - https://developer.chrome.com/docs/web-platform/long-animation-frames - supports: 50 ms frames, script attribution, Chromium only - checked 2026-12-28
- Android, "Slow sessions" (Android vitals) - https://developer.android.com/google/play/vitals/slow-session.md - supports: 25% of frames over 50 ms - checked 2026-12-28
- Chrome DevTools, "Performance panel reference" - https://developer.chrome.com/docs/devtools/performance/reference - supports: frames track, GPU track, CPU throttling - checked 2026-12-28
- Khronos, "EXT_disjoint_timer_query_webgl2" - https://registry.khronos.org/webgl/extensions/EXT_disjoint_timer_query_webgl2/ - supports: query calls, delayed results, disjoint flag - checked 2026-12-28
- Chrome, "What's new in WebGPU (Chrome 121)" - https://developer.chrome.com/blog/new-in-webgpu-121 - supports: timestamp-query, timestampWrites, 100 microsecond rounding - checked 2026-12-28
- three.js r188, GPUTimer.js - https://github.com/mrdoob/three.js/blob/r188/src/renderers/common/GPUTimer.js - supports: `begin()`, `end()`, `delta` in ms, `null` without support; Backend.js says `trackTimestamp` was removed; ran on the WebGPU backend - checked 2026-12-28
- three.js r188, WebGLRenderer docs - https://github.com/mrdoob/three.js/blob/r188/docs/pages/WebGLRenderer.html.md - supports: info.render, info.memory, info.programs, autoReset, compileAsync - checked 2026-12-28
- BabylonJS, Spector.js readme - https://github.com/BabylonJS/Spector.js - supports: WebGL frame capture - checked 2026-12-28
- Godot docs, "Debugger panel" - https://docs.godotengine.org/en/stable/tutorials/scripting/debug/debugger_panel.html - supports: Visual Profiler, Monitors, Video RAM - checked 2026-12-28
- Godot docs, "The Profiler" - https://docs.godotengine.org/en/stable/tutorials/scripting/debug/the_profiler.html - supports: script profiler, no C# - checked 2026-12-28
- Godot docs, RenderingServer - https://docs.godotengine.org/en/stable/classes/class_renderingserver.html - supports: measured CPU and GPU render time - checked 2026-12-28
- Unity, "Profiler window" - https://docs.unity.com/en-us/engine/6000.6/manual/analysis/profiler/window - supports: modules, Highlights, GPU Usage off by default, device capture - checked 2026-12-28
- Unity, "Frame Debugger" - https://docs.unity3d.com/6/Documentation/Manual/FrameDebugger.html - supports: stepping through rendering events - checked 2026-12-28
- Unity, "Memory Profiler package" - https://docs.unity3d.com/Packages/com.unity.memoryprofiler@1.1/manual/index.html - supports: memory snapshots - checked 2026-12-28
- Android, "ADPF Thermal API" - https://developer.android.com/games/optimize/adpf/thermal - supports: throttling, getThermalHeadroom limit of once per 10 s, Unity Adaptive Performance - checked 2026-12-28
- Apple, "ProcessInfo.ThermalState" - https://developer.apple.com/documentation/foundation/processinfo/thermalstate-swift.enum - supports: thermal state values - checked 2026-12-28
- MDN, "Compute Pressure API" - https://github.com/mdn/content/blob/main/files/en-us/web/api/compute_pressure_api/index.md - supports: experimental, thermals and cpu sources - checked 2026-12-28

## GPU
- MDN, "WebGL best practices" - https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices - supports: batching, parallel compile, blocking calls, lower resolution back buffer - checked 2026-12-28
- W3C, WebGPU specification - https://gpuweb.github.io/gpuweb/ - supports: feature list (no VRS, no multi-draw indirect), indirect-first-instance - checked 2026-12-28
- W3C, WebGPU specification source - https://github.com/gpuweb/gpuweb/blob/main/spec/index.bs - supports: one `queue` per GPUDevice - checked 2026-12-28
- MDN, "WebGPU API" - https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API - supports: compute pipelines in WebGPU, WebGL built around drawing - checked 2026-12-28
- MDN, "GPURenderPassEncoder.drawIndirect" - https://github.com/mdn/content/blob/main/files/en-us/web/api/gpurenderpassencoder/drawindirect/index.md - supports: indirect buffer layout - checked 2026-12-28
- Khronos, WebGL extension registry listing - https://github.com/KhronosGroup/WebGL/tree/main/extensions - supports: WEBGL_multi_draw exists; no shading rate or indirect extension - checked 2026-12-28
- MDN, "KHR_parallel_shader_compile" - https://github.com/mdn/content/blob/main/files/en-us/web/api/khr_parallel_shader_compile/index.md - supports: non-blocking compile status - checked 2026-12-28
- R3F docs, "Scaling performance" - https://github.com/pmndrs/react-three-fiber/blob/v9.8.2/docs/advanced/scaling-performance.mdx - supports: draw call counts - checked 2026-12-28
- three.js r188, BatchedMesh docs - https://github.com/mrdoob/three.js/blob/r188/docs/pages/BatchedMesh.html.md - supports: shared material, per-object culling and sorting - checked 2026-12-28
- three.js r188, InstancedMesh docs - https://github.com/mrdoob/three.js/blob/r188/docs/pages/InstancedMesh.html.md - supports: needsUpdate, bounding sphere used for culling - checked 2026-12-28
- three.js r188, WebGLRenderer.js - https://github.com/mrdoob/three.js/blob/r188/src/renderers/WebGLRenderer.js - supports: BatchedMesh loop without WEBGL_multi_draw - checked 2026-12-28
- three.js r188, WebGPUBackend.js - https://github.com/mrdoob/three.js/blob/r188/src/renderers/webgpu/WebGPUBackend.js - supports: BatchedMesh merges consecutive items of one geometry into an instanced draw; indirect draws - checked 2026-12-28
- three.js r188, IndirectStorageBufferAttribute.js - https://github.com/mrdoob/three.js/blob/r188/src/renderers/common/IndirectStorageBufferAttribute.js - supports: WebGPU backend only - checked 2026-12-28
- three.js r188, WebGLPrograms.js - https://github.com/mrdoob/three.js/blob/r188/src/renderers/webgl/WebGLPrograms.js - supports: light counts are part of the program key - checked 2026-12-28
- three.js r188, TAAUNode.js (FSR1Node.js sits beside it) - https://github.com/mrdoob/three.js/blob/r188/examples/jsm/tsl/display/TAAUNode.js - supports: temporal upscaling, needs velocity - checked 2026-12-28
- Godot docs, "Optimization using MultiMeshes" - https://docs.godotengine.org/en/stable/tutorials/performance/using_multimesh.html - supports: no per-instance culling, visible_instance_count - checked 2026-12-28
- Godot docs, Viewport - https://docs.godotengine.org/en/stable/classes/class_viewport.html - supports: DEBUG_DRAW_OVERDRAW - checked 2026-12-28
- Godot docs, "Pipeline compilations" - https://docs.godotengine.org/en/stable/tutorials/performance/pipeline_compilations.html - supports: ubershaders since 4.4, Compatibility exception, monitors - checked 2026-12-28
- Godot docs, "Resolution scaling" - https://docs.godotengine.org/en/stable/tutorials/3d/resolution_scaling.html - supports: scaling_3d_scale, FSR in Forward+, 3D only - checked 2026-12-28
- Godot docs, "Variable rate shading" - https://docs.godotengine.org/en/stable/tutorials/3d/variable_rate_shading.html - supports: Forward+ and Mobile, hardware list - checked 2026-12-28
- Unity, "GPU Resident Drawer (URP)" - https://docs.unity.com/en-us/engine/current/manual/analysis/graphics-performance-profiling/in-urp/reduce-draw-calls-urp/reduce-rendering-work-on-cpu/gpu-resident-drawer - supports: requirements, exclusions - checked 2026-12-28
- Unity, "SRP Batcher" - https://docs.unity.com/en-us/engine/current/manual/analysis/graphics-performance-profiling/in-urp/reduce-draw-calls-urp/srpbatcher/srpbatcher - supports: fewer state changes, not fewer draws - checked 2026-12-28
- Unity, "PSO tracing" - https://docs.unity.com/en-us/engine/current/manual/materials-and-shaders/shaders/shader-troubleshooting/shader-reduce-stalling/shader-prevent-stutter/shader-pso-trace-warming/shader-pso-trace - supports: GraphicsStateCollection, development builds only - checked 2026-12-28
- Unity, "Shader variants" - https://docs.unity.com/en-us/engine/current/manual/materials-and-shaders/shaders/shader-troubleshooting/shader-reducing/shader-variants/shader-variants - supports: variants multiply, build and memory cost - checked 2026-12-28
- AMD GPUOpen, "Occupancy explained" - https://gpuopen.com/learn/occupancy-explained/ - supports: registers limit waves, worst branch, RGA and RGP - checked 2026-12-28
- Unity, "SystemInfo.supportsAsyncCompute" - https://docs.unity.com/en-us/engine/current/script-reference/unityengine/systeminfo/supportsasynccompute - supports: DirectX 12 only, false on Vulkan, Metal, WebGPU - checked 2026-12-28
- Unity, "Changing resolution scale" - https://docs.unity.com/en-us/engine/6000.6/manual/cameras/resolution-scale/introduction - supports: dynamic resolution limits, STP - checked 2026-12-28
- Unity, "Variable rate shading in URP" - https://docs.unity.com/en-us/engine/6000.6/manual/analysis/graphics-performance-profiling/in-urp/variable-rate-shading/implementation - supports: API names - checked 2026-12-28
- Unity, "Variable rate shading introduction" - https://docs.unity.com/en-us/engine/current/manual/analysis/graphics-performance-profiling/in-urp/variable-rate-shading/introduction - supports: platforms - checked 2026-12-28

## Scene scale
- Haar and Aaltonen, "GPU-Driven Rendering Pipelines" (SIGGRAPH 2015 course listing) - https://advances.realtimerendering.com/s2015/ - supports: the technique's primary talk - checked 2026-12-28
- three.js r188, LOD docs - https://github.com/mrdoob/three.js/blob/r188/docs/pages/LOD.html.md - supports: addLevel with hysteresis - checked 2026-12-28
- Godot docs, "Mesh LOD" - https://docs.godotengine.org/en/stable/tutorials/3d/mesh_lod.html - supports: automatic LOD with meshoptimizer - checked 2026-12-28
- Godot docs, "Visibility ranges (HLOD)" - https://docs.godotengine.org/en/stable/tutorials/3d/visibility_ranges.html - supports: HLOD, margins, Sprite3D impostor - checked 2026-12-28
- Godot docs, "Occlusion culling" - https://docs.godotengine.org/en/stable/tutorials/3d/occlusion_culling.html - supports: Embree on the CPU, baking, indoor gains, depth prepass - checked 2026-12-28
- Unity, "Mesh LOD" - https://docs.unity.com/en-us/engine/6000.6/manual/analysis/graphics-performance-profiling/lod/mesh-lod - supports: Mesh LOD versus LOD Group - checked 2026-12-28
- Unity, "Mesh LOD introduction" - https://docs.unity3d.com/6000.2/Documentation/Manual/lod/mesh-lod-introduction.html - supports: limits, do not combine with LOD Group - checked 2026-12-28
- Unity, "GPU occlusion culling (URP)" - https://docs.unity.com/en-us/engine/current/manual/analysis/graphics-performance-profiling/in-urp/gpu-culling - supports: depth pyramid, spheres, two frames, when it hurts - checked 2026-12-28
- NVIDIA GPU Gems 3, "True Impostors" - https://developer.nvidia.com/gpugems/gpugems3/part-iv-image-effects/chapter-21-true-impostors - supports: impostor quads and their view dependence - checked 2026-12-28
- arycama, "Imposters" - https://arycama.github.io/2024/10/05/Imposters.html - supports: octahedral view layouts in an atlas, even coverage, mip bleeding between frames - checked 2026-12-28
- three.js r188, Object3D and Material docs - https://github.com/mrdoob/three.js/blob/r188/docs/pages/Object3D.html.md - supports: frustumCulled default - checked 2026-12-28
- Godot docs, "Background loading" - https://docs.godotengine.org/en/stable/tutorials/io/background_loading.html - supports: load_threaded_request and load_threaded_get - checked 2026-12-28
- Unity, "Mipmap streaming" - https://docs.unity.com/en-us/engine/current/manual/materials-and-shaders/textures/texture-loading/texture-streaming - supports: memory budget for textures - checked 2026-12-28
- Khronos, KHR_texture_basisu - https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_texture_basisu/README.md - supports: ETC1S and UASTC, which data each suits - checked 2026-12-28
- zeux, meshoptimizer readme - https://github.com/zeux/meshoptimizer - supports: meshopt versus Draco, general compressors on top - checked 2026-12-28
- three.js r188, KTX2Loader docs - https://github.com/mrdoob/three.js/blob/r188/docs/pages/KTX2Loader.html.md - supports: setTranscoderPath, detectSupport - checked 2026-12-28
- three.js r188, GLTFLoader docs - https://github.com/mrdoob/three.js/blob/r188/docs/pages/GLTFLoader.html.md - supports: decoder setters - checked 2026-12-28
- glTF Transform, CLI source - https://github.com/donmccurdy/glTF-Transform/blob/main/packages/cli/src/cli.ts - supports: optimize flags, KTX-Software requirement - checked 2026-12-28

## CPU and memory
- web.dev, "Optimize long tasks" - https://web.dev/articles/optimize-long-tasks - supports: scheduler.yield, deadline yielding - checked 2026-12-28
- MDN, "SharedArrayBuffer" - https://github.com/mdn/content/blob/main/files/en-us/web/javascript/reference/global_objects/sharedarraybuffer/index.md - supports: secure context, isolation, Atomics - checked 2026-12-28
- MDN, "OffscreenCanvas" - https://github.com/mdn/content/blob/main/files/en-us/web/api/offscreencanvas/index.md - supports: rendering in a worker - checked 2026-12-28
- web.dev, "COOP and COEP" - https://web.dev/articles/coop-coep - supports: header values, CORS or CORP for subresources - checked 2026-12-28
- Godot docs, "Using multiple threads" and WorkerThreadPool - https://docs.godotengine.org/en/stable/classes/class_workerthreadpool.html - supports: add_group_task, must wait - checked 2026-12-28
- Godot docs, "Exporting for the Web" - https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html - supports: thread support needs isolation, single-thread export - checked 2026-12-28
- Unity, "Job system overview" - https://docs.unity.com/en-us/engine/current/manual/scripting/programming-distribute-work-threads/job-system/overview - supports: jobs, Burst, native containers - checked 2026-12-28
- Unity, "Web multithreading" - https://docs.unity.com/en-us/engine/current/manual/platform-specific/webgl/develop/web-multithreading/intro - supports: no managed threads, Burst jobs, headers - checked 2026-12-28
- Unity, "Multithreading with Burst in Unity Web" - https://docs.unity.com/en-us/engine/current/manual/platform-specific/webgl/develop/web-multithreading/burst - supports: Burst 1.8.26 or newer - checked 2026-12-28
- Unity, "Incremental garbage collection" - https://docs.unity.com/en-us/engine/current/manual/analysis/performance-memory/managed-memory/incremental-garbage-collection - supports: time-sliced GC, not on Web - checked 2026-12-28
- V8, "Trash talk" - https://v8.dev/blog/trash-talk - supports: young generation costs, survivors cost most - checked 2026-12-28
- Robert Nystrom, Game Programming Patterns, "Object Pool" - https://gameprogrammingpatterns.com/object-pool.html - supports: reuse from a fixed pool, its trade-offs - checked 2026-12-28
- Robert Nystrom, Game Programming Patterns, "Data Locality" - https://gameprogrammingpatterns.com/data-locality.html - supports: cache-friendly data layout - checked 2026-12-28
