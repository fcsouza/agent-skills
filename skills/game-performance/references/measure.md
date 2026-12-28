# Measure and find the bound

Full citations are in `sources.md`. "This skill's rule" marks a choice no source states.

## Pick

| Need or symptom | Term |
|---|---|
| Decide how much time a frame may take | Frame budget |
| Motion looks uneven although fps is high | Frame pacing |
| Compare two builds | Percentile frame times |
| Short freezes | Hitches / stutter |
| Unsure where to work | CPU-bound vs GPU-bound |
| GPU-bound at high resolution | Bandwidth-bound / fill-rate-bound |
| Need numbers per pass or function | Profiling / GPU timers |
| Fast at first, slow after minutes | Thermal throttling |

### Frame budget
What: the time one frame may take: 1000 divided by the target rate. 16.7 ms at 60 Hz, 8.3 ms at 120 Hz.
Apply: split it between CPU and GPU, which run in parallel, so each gets its own limit under the budget. In a browser leave room for the browser's work: web.dev advises about 10 ms of page work at 60 Hz. Give each system a share (logic, animation, render submit) and fail a capture that exceeds it (the shares are this skill's rule, tune per game).
Best on: every game; decide it before content is made. Targeting 30 on a weak phone beats a 60 that is missed half the time. Do not set 120 for a game whose input and art gain nothing from it.
Check: `frameStats` over the target scene shows p95 under the budget on the weakest device.

### Frame pacing
What: how evenly frames reach the screen. Frames of 16, 33, 16, 33 ms look worse than a steady 33.
Apply: hold one rate the device can always keep, and move things by elapsed time. On the web, `requestAnimationFrame` follows the display, so drive the simulation with the fixed step in `game-client` and interpolate. To cap at 30, skip every other callback by timestamp, not with `setTimeout`. On Android, Google's Frame Pacing library (Swappy) schedules presentation; Unity has it behind Optimized Frame Pacing in Android Player settings. Godot: set `Engine.max_fps` to the rate you can hold.
Best on: mobile and fixed refresh screens. It does not make a slow frame faster.
Check: plot every frame time. A flat line passes; a sawtooth fails even when the mean is good.

### Percentile frame times
What: p99 is the time that 99% of frames stay under. The 1% low is the fps of the slowest 1% of frames.
Apply: report p50 (normal cost), p95, p99 and 1% low. Tools differ on "1% low": one takes the value at the percentile, another averages the slowest 1%, and the second is never better. `boilerplate/frame-stats.ts` averages the slowest 1% and shows it in fps. Compare only numbers computed the same way.
Best on: all capture reports and field telemetry. Useless on a few hundred frames, where p99 is two or three samples; capture thousands (this skill's rule).
Check: a build with a new half-second freeze keeps its p50 and changes its 1% low.

### Hitches / stutter
What: single frames, or short bursts, far slower than their neighbours.
Apply: count frames over twice the budget (this skill's rule), and log the time, scene and last event. Match each to a cause: shader compile (`gpu.md`), GC (`cpu-and-memory.md`), asset load or texture upload (`scene-scale.md`). Chrome's Long Animation Frames API reports frames over 50 ms with the scripts involved (Chromium only). Android vitals counts a game session as slow when over 25% of frames miss 50 ms.
Best on: the metric players notice most in action games. Averages and most throughput fixes do nothing for it.
Check: hitch count per minute on a fresh install with empty caches, then on a second run.

### CPU-bound vs GPU-bound
What: which processor finishes last and so sets the frame time.
Apply: first halve the render scale. Much faster: GPU fill-bound. No change: look at CPU time or vertex load. Then read both times: Unity Profiler has a Highlights module that says which; Godot's `RenderingServer.viewport_get_measured_render_time_cpu()` and `_gpu()` report both after `viewport_set_measure_render_time(rid, true)`; in Chrome compare the main thread and GPU tracks. Split CPU into game code and render submit: stop drawing, then stop logic.
Best on: before any optimization. A vsync cap or a thermal state can blur the test; run uncapped where the platform allows.
Check: the fix for the named bound lowers frame time. If not, the diagnosis was wrong.

### Bandwidth-bound / fill-rate-bound
What: the GPU spends its time writing pixels (fill) or moving texture and render target data (bandwidth).
Apply: both get faster at lower resolution. Tell them apart: at the same resolution, shorten the fragment shader (fill and shading) versus remove a full-screen pass or use smaller or compressed textures (bandwidth). Cuts: fewer post passes, half-resolution effects, compressed textures with mipmaps, smaller formats, no depth or stencil buffer you do not use.
Best on: phones, integrated GPUs, high-DPI screens. Cap the device pixel ratio first (`game-client`). Does nothing for a CPU or vertex bound.
Check: frame time scales with pixel count.

### Profiling / GPU timers
What: tools that say where the time goes. GPU work runs later than the CPU call, so `performance.now()` around a draw measures nothing.
Apply, per stack:
- Chrome Performance panel: frames track (dropped and partial frames), main thread flame chart, GPU track, CPU throttling to approach a phone. Profile the real phone over remote debugging as well.
- WebGL2: `EXT_disjoint_timer_query_webgl2`. `getExtension` can return null. Wrap a pass in `beginQuery(ext.TIME_ELAPSED_EXT, q)` / `endQuery`, read a few frames later, and drop results when `GPU_DISJOINT_EXT` is true.
- WebGPU: request the `timestamp-query` feature and pass `timestampWrites` to a pass. Chrome rounds to 100 microseconds unless the developer features flag is on.
- three.js `WebGPURenderer` (r188): `const timer = new GPUTimer(renderer)` from `three/webgpu`, after `await renderer.init()`. Call `timer.begin()`, render, then `const result = await timer.end()`; `result.delta` is milliseconds, and `result` is `null` without timestamp support. `end()` resolves on a later frame, so do not block the loop on it. It replaces `trackTimestamp` and `resolveTimestampsAsync()`, which still work on r187 and only warn on r188.
- three.js counters: `renderer.info.render.calls` and `triangles`, `renderer.info.memory`. With several passes set `renderer.info.autoReset = false` and call `reset()` once per frame.
- Spector.js: capture one WebGL frame and read the command list and states.
- Godot: Profiler (scripts, GDScript only), Visual Profiler (CPU and GPU per render step, all renderers), Monitors, Video RAM tab. In code, `Performance.get_monitor()` and `add_custom_monitor()`.
- Unity: Profiler (attach to a development build on the device; GPU Usage module is off by default), Frame Debugger (steps through draw events), Memory Profiler package (snapshots).
Best on: after the quick tests. Do not leave timers or deep profiling on in shipped builds; they cost time.
Check: the parts add up to roughly the frame time. A timer that returns a number can still be wrong on some drivers, so compare it with the frame interval before you act on it (this skill's rule): GPU time longer than the interval of a steady run, or a figure that barely moves when you halve the render scale of a fill-heavy scene, means the timer is not to be trusted there.

### Thermal throttling
What: the device lowers clock speeds to shed heat, so the same work takes longer after some minutes.
Apply: soak test: run the heaviest normal scene 15 to 30 minutes (this skill's rule) on the device, not plugged in and plugged in. Design for the slow state: cap the frame rate, lower render scale, fewer effects. Signals: Android thermal headroom (`getThermalHeadroom`, at most once per 10 s); iOS `ProcessInfo.thermalState`; Unity Adaptive Performance; in Chromium the Compute Pressure API (experimental). `boilerplate/dynamic-resolution.ts` reacts to the frame time itself when no signal exists.
Best on: phones, handhelds, fanless laptops. A short benchmark never shows it.
Check: p95 at minute 20 is within the budget, not only at minute 1.
