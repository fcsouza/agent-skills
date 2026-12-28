---
name: game-performance
description: >-
  Finds and fixes client frame time problems in games on the web (Canvas, Phaser, PixiJS, three.js, React Three Fiber), Godot 4 and Unity 6: frame budgets, percentile frame times, hitches and frame pacing, CPU-bound versus GPU-bound tests, profilers and GPU timers, draw calls and instancing, overdraw, shader stutter, LOD, culling, streaming, asset compression, workers and jobs, allocation-free frames, dynamic resolution and thermal throttling. Use when a game runs below its frame rate, stutters or freezes for a moment, heats a phone and slows down after some minutes, loads slowly or pops assets in, when the GPU or memory budget is exceeded, or before optimizing anything, to find out what the limit is.
---

# Game Performance

Measure, find the bound, change one thing, measure again. A "bound" is the one resource that sets the frame time now. Work on anything else does nothing.

This skill owns client frame time. Server tick time belongs to `monitoring-game-ops` and `game-backend-architecture`.

## Procedure

Follow the steps in order. Do not skip to a fix.

### 1. Set the budget and the weakest device

- Name the weakest device the game must run on. Profile there, in a release build (or a development build where the engine needs one to profile).
- Pick the target rate. The budget is 1000 / rate: 16.7 ms at 60 Hz, 33.3 ms at 30 Hz, 8.3 ms at 120 Hz.
- Keep headroom. In a browser, plan for less than the whole frame: web.dev advises about 10 ms of your own work at 60 Hz.
- Write it down: device, rate, budget, scene.

### 2. Capture frame times

- Pick one repeatable scene: the same seed, camera path, entity count and length (this skill's rule: at least 60 s).
- Record every frame time. Read p50, p95, p99, the 1% low and the hitch count. Do not judge by average fps.
- `boilerplate/frame-stats.ts` does the numbers in a web client. `references/measure.md` names the tool per engine.

### 3. Find the bound

Run the quick test before you open a flame chart. Each test changes one input and watches the frame time.

| Bound | Quick test | If true | Terms | File |
|---|---|---|---|---|
| GPU fragment / fill | Halve the render resolution | Frame time drops a lot | Overdraw, dynamic resolution, variable rate shading, register pressure | `references/gpu.md` |
| Bandwidth | Shrink textures or drop a full-screen pass, keep resolution | Frame time drops | Bandwidth and fill rate, asset compression | `references/measure.md`, `references/scene-scale.md` |
| GPU vertex | Force the lowest LOD everywhere | Frame time drops, resolution test did little | LOD, HLOD, impostors, culling, Hierarchical Z-buffer | `references/scene-scale.md` |
| CPU render submit | Hide half the objects but keep the same screen coverage | CPU render time drops | Draw calls, state changes, instancing, GPU-driven rendering | `references/gpu.md` |
| CPU main thread (game code) | Stop rendering, or pause game logic, one at a time | Time follows the logic | Time slicing, job system, data-oriented design | `references/cpu-and-memory.md` |
| GC | Look for sawtooth memory and GC marks on the slow frames | Slow frames line up with collections | Memory pools, allocation-free frames | `references/cpu-and-memory.md` |
| Shader compile | A hitch only the first time something appears | Gone on the second run or visit | Shader precompilation, shader permutations | `references/gpu.md` |
| Loading / streaming | Hitches when entering new areas | Gone when you stand still | Streaming, asset compression | `references/scene-scale.md` |
| Thermal | Same scene at minute 1 and minute 15 | Slower later on the same work | Thermal throttling, dynamic resolution | `references/measure.md` |

If the frame time does not move under any test, check for a frame cap: vsync or a capped `requestAnimationFrame` hides the real cost. Read CPU and GPU times instead (`references/measure.md`).

### 4. Change one thing

Take the cheapest item in the row that fits the scene. One change per measurement. Check the "Best on" line first: it says on which bound the technique does nothing.

### 5. Measure again

Same scene, same device, same build type, same temperature. Keep both numbers, before and after, in the PR or the commit message. Keep the change only if p95 or p99 or the hitch count moved by more than the run-to-run noise (measure the noise by running the baseline twice). Then return to step 3: the bound has often moved.

## Pitfalls

- Optimizing without a capture, or from the editor or a desktop only.
- Reading average fps. It hides hitches.
- Cutting draw calls on a fill-bound scene, or cutting resolution on a CPU-bound one.
- Comparing a cold run with a warm one: shader caches and heat change the result.
- Profiling with vsync on and reading "16.7 ms" as the cost.
- Leaving profilers, `trackTimestamp`, debug overlays or `checkShaderErrors` on in the shipped build.
- Using a feature the target API lacks. WebGL2 has no compute and no indirect draws; neither WebGL2 nor WebGPU has variable rate shading or async compute.

## Files

- `references/measure.md`: read first, for budgets, percentiles, hitches, CPU or GPU bound tests, profilers per stack and thermal throttling.
- `references/gpu.md`: read when the bound is draw submission, fill, or shaders.
- `references/scene-scale.md`: read when the scene is too big: LOD, culling, streaming, compression.
- `references/cpu-and-memory.md`: read when the bound is game code or garbage collection.
- `references/sources.md`: read to check the page behind a claim.
- `boilerplate/frame-stats.ts`: copy to record frame times and get percentiles, 1% low and hitches.
- `boilerplate/dynamic-resolution.ts`: copy when GPU fill is the bound and the render scale may change at run time.
- `boilerplate/time-slicer.ts`: copy to spread queued work over frames under a millisecond budget.
- `boilerplate/object-pool.ts`: copy when short-lived objects cause GC hitches.

## Related skills

- `game-client`: the frame loop, canvas size and asset cleanup of a web client.
- `game-godot`, `game-unity`: engine setup, builds and exports.
- `game-blender`: making LOD meshes and compressing textures at export.
- `game-rendering`: what the light, shadow, post and anti-aliasing effects cost and how they look.
- `game-testing`: bisecting a performance regression and A/B captures.
- `monitoring-game-ops`: server tick p99 and alerts.
