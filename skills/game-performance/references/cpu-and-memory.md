# CPU time and memory

Full citations are in `sources.md`. "This skill's rule" marks a choice no source states.

## Pick

| Symptom | Term |
|---|---|
| Some frames do a lot of optional work at once | Time slicing / amortization |
| Heavy work that does not need the main thread | Job system / multithreading |
| A loop over thousands of entities is slow | Data-oriented design / cache locality |
| Sawtooth memory, hitches on collection | Memory pools / allocation-free frames |

### Time slicing / amortization
What: doing a large job a piece per frame, or giving each entity its turn every N frames, so no single frame pays for all.
Apply: queue the work and run it under a millisecond budget (`boilerplate/time-slicer.ts`). Stagger AI, pathfinding and far animation: entity `i` updates when `(frame + i) % n === 0`. In the browser, a long one-off task yields with `await scheduler.yield()` where it exists, with a `setTimeout` fallback. Never slice work the current frame needs, and never slice the authoritative simulation unevenly (`game-backend-architecture`).
Best on: chunk building, uploads, pathfinding, procedural generation. No help for steady GPU load; results arrive frames late.
Check: p99 falls while total work stays the same.

### Job system / multithreading
What: running work on other cores.
Apply:
- Web: a Web Worker with transferable `ArrayBuffer`s; `OffscreenCanvas` moves rendering to the worker. `SharedArrayBuffer` shares memory without copies, needs `Atomics` to synchronize, and needs a secure, cross-origin isolated page: send `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`. Every cross-origin resource must then use CORS or CORP. Test `crossOriginIsolated`.
- Godot: `WorkerThreadPool.add_group_task`, and always wait for the task. Web export threads need the same headers; the single-thread export is the default choice for portals.
- Unity: C# Job System with Burst. On the Web platform, managed threads are not supported; Burst jobs run on threads (Burst 1.8.26+) when native multithreading is enabled and the headers are set; Unity 6.0 has no C# multithreading there.
Best on: CPU-bound physics, meshing, pathfinding, decoding. Not for tiny tasks, where messaging costs more, and nothing for a GPU bound.
Check: main thread time falls; no frame waits on the worker.

### Data-oriented design / cache locality
What: arranging data the way loops read it, so the processor finds the next item already in cache.
Apply: for hot loops over many items, use a struct of arrays in typed arrays: `x`, `y`, `vx`, `vy` as `Float32Array`, with the index as the id; swap the last item into a removed slot. Keep cold data (names, config) elsewhere. These arrays also transfer to a worker or upload to the GPU without conversion. Godot: packed arrays, or servers for very large counts. Unity: `NativeArray` in Burst jobs.
Best on: particles, bullets, crowds, voxel data: thousands of like items. Not for UI or a few dozen objects, where plain objects read better. Server ECS design is a separate choice.
Check: the loop's time in the profiler at 10x the entity count.

### Memory pools / allocation-free frames
What: reusing objects and buffers so the frame loop creates no garbage.
Apply: preallocate vectors and arrays outside the loop; in JavaScript avoid per-frame `map`, `filter`, spread, closures and string building in hot paths. Pool things that spawn often (`boilerplate/object-pool.ts`) and reset them fully on acquire. Browsers' collectors make short-lived objects cheap but not free, and survivors cost most. Unity's incremental GC spreads collection over frames, but not on the Web platform. Godot's reference counting has no collector pause, but instancing nodes still costs, so pool them too.
Best on: bullets, particles, damage numbers, network message buffers. Do not pool everything: pools hold memory and cause stale-state bugs.
Check: a Performance or Profiler capture shows flat memory and no collection on slow frames.
