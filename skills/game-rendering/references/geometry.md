# Geometry and transparency

Checked against `three` 0.187.0 (r187), Godot 4.8 and Unity 6.3 LTS packages. Sources are in `sources.md`.

## Pick

| Need or symptom | Term |
|---|---|
| Millions of static triangles | Virtualized geometry, mesh shaders (not on the web) |
| Leaves or fences shimmer and jag at the edges | Alpha to coverage, alpha test or blend |
| Glass, smoke or water draws in the wrong order | Alpha blending, order-independent transparency |
| Characters' hair, animal fur | Hair and fur strands |
| Capes and flags | Cloth simulation |
| Characters and faces that move | Skinning / blend shapes |
| Low-poly outlines show in the profile | Silhouette detail |
| Edges look razor sharp and fake | Bevelled edges / edge wear |

Level of detail, culling and instancing budgets live in `game-performance`.

## Where it works

| Technique | three WebGLRenderer | three WebGPURenderer (TSL) | Godot 4 (F+ / Mobile / Compatibility) | Unity 6 URP | Unity 6 HDRP |
|---|---|---|---|---|---|
| Virtualized geometry / meshlets | no | no | no (automatic mesh LOD instead) | no (Mesh LOD instead) | no (Mesh LOD instead) |
| Mesh shaders | no | no | no | no high-level API found, not verified in official docs | same |
| Alpha to coverage | `alphaToCoverage` with `antialias: true` | `alphaToCoverage`, samples > 1 | `alpha_antialiasing_mode`; not in Compatibility | Lit Alpha Clipping with MSAA | automatic with MSAA |
| Alpha test | `alphaTest`, `alphaHash` | same | Alpha Scissor, Alpha Hash | Alpha Clipping | Alpha Clipping |
| Alpha blend | `transparent` | same | `transparency` Alpha | Surface Type Transparent | Surface Type Transparent |
| Order-independent transparency | write it | add-on `oitPass` (weighted blended) | no | write it | HQ Line Rendering for hair lines only |
| Hair strands | write it | write it | write it (alpha hash cards) | write it | Hair shader, HQ Line Rendering |
| Cloth | write it | write it | `SoftBody3D` | `Cloth` component | `Cloth` component |
| Skinning and morphs | `SkinnedMesh`, `morphTargetInfluences` | same | `Skeleton3D`, blend shapes | `SkinnedMeshRenderer` | `SkinnedMeshRenderer` |
| Bevel | add-on `RoundedBoxGeometry` for boxes | same | model it | model it | model it |

## Dense geometry

### Virtualized geometry / meshlets
What: the mesh is cut into small clusters that are culled and level-of-detail swapped on the GPU. Unreal calls its version Nanite.
Apply: no engine here ships it. Use LODs, occlusion culling, instancing and `BatchedMesh` (three) instead. To experiment, `meshoptimizer` builds meshlets (`meshopt_buildMeshlets`; it suggests 64 vertices and 96 to 126 triangles) and has a `clusterlod.h` demo library; you then cull with compute and draw with indirect draws on WebGPU.
Best on: scan-heavy static scenes on desktop. Skip for browser games; authored LODs cost far less work.
Check: triangle count on screen stays roughly flat as you move away.

### Mesh shaders
What: a GPU stage where your code emits small batches of triangles, replacing the fixed vertex input stage.
Apply: on the web you cannot. The WebGPU spec has no mesh shaders; the request is an open issue (gpuweb #3015, milestone 4). WebGL2 has none either. Do the same culling in a WebGPU compute pass that writes indirect draw arguments, or on the CPU per instance.
Best on: native Vulkan, D3D12 or Metal renderers. Do not plan a feature that depends on them.
Check: `adapter.features` lists what you can use; nothing there gives mesh shaders.

## Edges and transparency

### Alpha testing vs alpha blending
What: testing keeps or discards each pixel by a threshold; blending mixes it with what is behind.
Apply: cut-outs (leaves, fences, grates) use testing: it writes depth, needs no sorting and casts shadows. `alphaTest: 0.5` (three), Alpha Scissor (Godot), Alpha Clipping (Unity). Soft things (glass, smoke) use blending with `depthWrite: false`; engines sort by object, so large or crossing meshes sort wrong. Fix by splitting meshes, fixing `renderOrder`, or premultiplied alpha. three draws transparent double-sided meshes twice; set `forceSinglePass: true` on flat foliage.
Best on: testing for foliage. On tile-based mobile GPUs `discard` hurts early depth, and blending costs overdraw; measure both.
Check: orbit the object; blended parts that pop or vanish are sorting errors.

Cut-outs thin out with distance because mipmaps average alpha. Preserve coverage per mip (Castaño): Unity `mipMapsPreserveCoverage` and `alphaTestReferenceValue` on the texture importer; for web, generate mips offline.

### Alpha to coverage
What: turns a pixel's alpha into how many MSAA samples it covers, so cut-out edges are smoothed without sorting.
Apply: it needs MSAA. three: `new WebGLRenderer({ antialias: true })` or WebGPU with samples 4, then:

```js
const leaf = new THREE.MeshStandardMaterial({
  map: leafTexture, side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: true,
});
```

With both set, three WebGL sharpens alpha by `fwidth` around the threshold. Godot: Alpha Scissor or Hash plus Alpha to Coverage mode, Forward+ and Mobile only.
Best on: grass, hair cards, fences in forward renderers, and VR. Useless without MSAA (deferred, or TAA only); then use alpha hash plus TAA.
Check: edges are smooth and stable with the camera still and moving.

### Order-independent transparency
What: methods that blend correctly without sorting. Weighted blended OIT writes a weighted color sum and a coverage value, then resolves (McGuire and Bavoil).
Apply: three WebGPU: `oitPass(scene, camera)` from `three/addons/tsl/display/OITPassNode.js`. WebGL: two float targets and a composite pass, written by hand. It is approximate, needs tuned weights and does not do refraction.
Best on: many overlapping particles, foliage-like glass, debris. Skip for a few windows; sorting is cheaper and exact.
Check: two crossing transparent planes look the same from both sides.

## Characters

### Hair and fur strands
What: hair drawn as thousands of thin curves, against cards (textured strips) or shells (stacked layers for short fur).
Apply: games mostly use cards: a few hundred to a few thousand triangles, alpha hash or alpha to coverage, anisotropic highlight. Fur: 8 to 32 offset shells with a noise alpha test (starting values). Strands need line rendering with its own anti-aliasing: HDRP Hair plus High Quality Line Rendering.
Best on: strands for one hero in HDRP on strong desktops. Cards everywhere else. Shells multiply overdraw, so skip on mobile.
Check: hair from behind with a backlight; look for sorting holes and shimmering.

### Cloth simulation
What: flags and capes that bend under gravity, wind and body collision.
Apply: cheapest first: vertex shader waves weighted by vertex color (pinned verts 0); then bone chains on the cape; then real simulation. Unity `Cloth` sits on a `SkinnedMeshRenderer`, collides only with sphere and capsule colliders you list, and is one-way; paint Max Distance. Godot `SoftBody3D` (Jolt recommended). three: a particle grid with distance constraints, on CPU or WebGPU compute. Visual cloth is client only; anything that affects play belongs to the server.
Best on: one or two visible capes, flags. Skip for crowds; use the vertex wave.
Check: run into a wall and turn fast; cloth must not pass through the body or explode.

### Skinning / blend shapes
What: skinning bends a mesh with bones; blend shapes (morph targets, shape keys) move vertices toward stored poses, for faces and correctives.
Apply: keep 4 influences per vertex: three uses `skinIndex` and `skinWeight` with four slots, loaded from `JOINTS_0` and `WEIGHTS_0`. Godot takes 4 or 8; Unity 1, 2, 4 or unlimited per quality setting. three uploads bones as a float texture, and morphs as a texture array, so every extra target adds memory per vertex. Share one skeleton between outfit meshes; instanced crowds need baked vertex animation textures.
Best on: characters and faces. Skip morphs on distant LODs.
Check: bend elbows and shoulders to the extreme; collapsing joints need better weights or a corrective shape.

## Shape and edges

### Silhouette detail
What: the outline is where the eye judges polygon count; normal maps cannot change it.
Apply: spend triangles on curved outlines (heads, wheels, arches, rock tops), not on flat faces. Add alpha-tested cards for ragged edges (moss, fur trim, broken stone). Give LODs a budget that keeps the outline; check Unity Mesh LOD on skinned meshes, since its generator ignores skin weights.
Best on: hero props and anything seen against the sky. Skip on floors and on things seen only head-on.
Check: view a flat black version of the model at game distance; the shape should still read.

### Bevelled edges / edge wear
What: a small chamfer on an edge catches a highlight; real objects have no perfectly sharp edge.
Apply: bevel in the modeller with one or two segments and weighted or custom normals (`game-blender`), or bake a bevelled high-poly normal map onto the low-poly. Boxes in three: `RoundedBoxGeometry`. Wear: paint the bevel lighter and smoother through a curvature mask (`references/materials.md`, Weathering).
Best on: hard-surface props, architecture in realistic styles. Skip on tiny or far objects; a bevel below one pixel only adds triangles and shimmer.
Check: rotate a light around a crate; edges flash a thin highlight.
