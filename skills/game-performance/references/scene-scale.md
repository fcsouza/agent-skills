# Big scenes: detail, culling, streaming, compression

Full citations are in `sources.md`. "This skill's rule" marks a choice no source states. Making LOD meshes and compressing assets at export belongs to `game-blender`.

## Pick

| Symptom or need | Term |
|---|---|
| Vertex bound, distant objects too detailed | LOD |
| Many small distant objects cost many draws | HLOD |
| Forests, crowds, skylines far away | Impostors |
| Work spent on things nobody sees | Culling, Hierarchical Z-buffer |
| World does not fit in memory, or long loads | Streaming |
| Large downloads, texture memory | Asset compression |

### LOD
What: cheaper versions of a mesh used as it gets smaller on screen.
Apply:
- three.js: `lod.addLevel(mesh, distance, hysteresis)`; the hysteresis stops flicker at the boundary.
- Godot: imported scenes get automatic mesh LOD (meshoptimizer). For authored levels use visibility ranges with a margin.
- Unity 6: Mesh LOD (generated at import, light) or LOD Group (more control, more overhead). Do not mix them on one object. Mesh LOD stays at LOD0 under GPU instancing and static batching. GPU Resident Drawer skips objects whose LOD Group uses animated cross-fade; Mesh LOD cross-fade needs GPU Resident Drawer.
- Start with three levels, each about half the triangles of the one before (starting value, tune by screenshot).
Best on: vertex bound open scenes. Little use in a fixed-camera 2D or small-room game, and it costs memory.
Check: force LOD0 everywhere and compare frame time; watch for popping.

### HLOD
What: hierarchical LOD: one combined cheap mesh replaces a whole group of objects far away.
Apply: group by area (a block of houses). Godot: visibility ranges: the group mesh has `visibility_range_begin` where the children have `visibility_range_end`, with a small margin. three.js: an `LOD` whose far level is a merged mesh of the group. Unity has no official HLOD page verified for Unity 6 GameObjects; build the merged mesh yourself or use a package you have checked.
Best on: cities and large terrain where draw calls, not only triangles, hurt at distance. Costs memory for duplicate geometry and a build step; skip for small levels.
Check: draw calls at a distant viewpoint, and no gap or double draw at the switch.

### Impostors
What: a flat quad with pre-rendered images of a model, picked by view direction, in place of the far mesh.
Apply: render the model from a set of angles into an atlas (color, and normals if lit), draw instanced quads facing the camera, pick the frame from the view angle. Octahedral impostors store views over a sphere in one atlas. Godot: a `Sprite3D` as the far visibility range. three.js and Unity: build or use a tool you have checked.
Best on: far trees, rocks, crowds, mostly seen from a narrow range of heights. Bad up close, under a moving sun without normals, or for large silhouettes that show parallax. Adds texture memory and alpha overdraw.
Check: fly past the switch distance and look for the jump.

### Culling
What: not processing what cannot affect the picture. Four kinds: frustum, backface, occlusion, distance.
Apply:
- Frustum (outside the view): automatic in three.js (`frustumCulled`, default true), Godot and Unity. Keep bounds correct for skinned or shader-moved meshes.
- Backface (triangles facing away): the GPU does it. Keep materials single-sided (`FrontSide` is the three.js default).
- Occlusion (behind something): Godot bakes `OccluderInstance3D` shapes and rasterizes them on the CPU with Embree. Unity: GPU Occlusion with GPU Resident Drawer, or baked occlusion. three.js has none built in.
- Distance (too far or too small): far plane, fog, Godot `visibility_range_end`, per-object distance checks.
- PixiJS culling is off by default (`game-client`).
Best on: occlusion pays indoors with many rooms; in an open field it only adds cost. The server still decides what a player may know (`game-anti-cheat`).
Check: draw calls and triangles change as you look around; nothing disappears at screen edges.

### Hierarchical Z-buffer
What: a mip chain of the depth buffer where each texel keeps the farthest depth below it, so one lookup can test a whole object's screen box.
Apply: build the pyramid from the last frame's depth in compute; for each object pick the level where its bounds cover a few texels and compare. Test against the current frame too to avoid late appearance. Unity's GPU occlusion culling does this with bounding spheres and two frames of depth. WebGPU can build it; WebGL2 has no compute, so skip it there.
Best on: GPU-driven scenes with large occluders. Thin or long objects are culled badly by sphere bounds. Not worth writing by hand when the engine has it.
Check: a debug view of culled objects; walk quickly around corners and look for popping.

### Streaming
What: loading parts of the world, textures or audio while the game runs, and freeing what is far.
Apply: split the world into cells; load a ring around the player ahead of need, free with a wider ring so the edge does not thrash. Load off the main thread: web `fetch` plus `createImageBitmap` and the workers inside the three.js loaders; Godot `ResourceLoader.load_threaded_request`, then `load_threaded_get`; Unity async loading and mipmap streaming with a memory budget. Upload a few textures per frame with `boilerplate/time-slicer.ts`. Always have a coarse stand-in.
Best on: open worlds and long levels. A small arena should load everything up front instead; streaming adds hitches and bugs.
Check: travel at top speed on the slowest network and disk; no hole, no hitch over budget.

### Asset compression
What: smaller files to download, and textures that stay compressed in GPU memory.
Apply:
- Textures: KTX2 with Basis Universal transcodes to the GPU's own block format. ETC1S is small, for color; UASTC is higher quality, for normals and roughness-metal (KHR_texture_basisu). PNG and WebP are small to download but unpack to full size in memory.
- Geometry: Draco or meshopt. Meshopt keeps vertex order and decodes fast, and gzip or zstd shrinks it further; Draco aims at the smallest size.
- three.js: `ktx2.setTranscoderPath(path).detectSupport(renderer)`, then `gltf.setKTX2Loader`, `setDRACOLoader`, `setMeshoptDecoder`.
- Command: `bunx @gltf-transform/cli optimize in.glb out.glb --compress meshopt --texture-compress ktx2` (KTX2 needs KTX-Software installed). Export settings: `game-blender`.
Best on: download time and texture memory, so bandwidth bounds too. It does nothing for draw calls or CPU frame time, and decoding costs load time.
Check: transferred bytes, `renderer.info.memory`, and a close look at normal maps.
