# Foliage and ground

Four terms: leaf light, wind, grass and ground blending. Placement, biomes, tree growth, leaf litter and erosion are in `procedural-gen/references/natural-worlds.md`.

Checked against `three` 0.187.0 (r187), Godot 4.8 and Unity 6.3 LTS packages. Sources are in `sources.md`.

## Pick

| Need or symptom | Term |
|---|---|
| Leaves look black or flat against the sun | Foliage translucency |
| The forest is frozen | Wind animation |
| Bare ground, or grass kills the frame rate | Grass blades |
| Rocks and trunks look pasted on the ground | Terrain blending |

## Where it works

| Technique | three WebGLRenderer | three WebGPURenderer (TSL) | Godot 4 | Unity 6 URP | Unity 6 HDRP |
|---|---|---|---|---|---|
| Leaf back light | write it | `MeshSSSNodeMaterial` or write it | `backlight_enabled` | write it | Lit Translucent |
| Wind | write it (`onBeforeCompile`) | `positionNode` | vertex shader | SpeedTree and terrain grass shaders, or write it | SpeedTree shader graphs, or write it |
| Instanced grass | `InstancedMesh` | `InstancedMesh`, compute | `MultiMeshInstance3D`, `visibility_range_end` | terrain details (instanced mesh), `Graphics.RenderMeshInstanced` | terrain details (not verified in HDRP docs), `Graphics.RenderMeshInstanced` |
| Terrain blending | write it | write it | write it | write it | write it (decals, Layered Lit for the ground itself) |

## Foliage translucency
What: sunlight passing through a leaf, seen from the shaded side.
Apply: draw leaves double-sided and add a back-light term: `saturate(dot(-n, l))`, plus a view term `pow(saturate(dot(v, -l)), 4.0)`, times a warm green and a thickness map (GPU Gems 3, chapter 16, describes the Crysis version). Multiply by the shadow term, or leaves inside the crown glow. Godot: `backlight` color. Flip the normal on back faces so both sides light.
Best on: forests with a low sun. One extra low-resolution sample. Skip for dense distant canopies; bake the tint.
Check: look into the sun through a tree; outer leaves glow, inner ones stay dark.

## Wind animation
What: vertex shader motion layered in three scales: the whole trunk, then branches, then leaves.
Apply: paint a weight per scale in vertex colors (R trunk, G branch, B leaf), 0 at the roots. Take the phase from the instance's world position so neighbours differ. For gusts, sample one scrolling noise texture (the wind field) by world XZ, so grass, trees and particles move together. Keep amplitude small and bend, do not stretch. The shadow pass needs the same patch.
Best on: every outdoor scene; near zero CPU. Skip leaf flutter on far LODs, where it turns into shimmer.
Check: shadows move with leaves; trunks stay rooted; no two trees swing in step.

GLSL for `onBeforeCompile`. Put the vertex colors in an attribute named `aWind`, or they tint the material:

```js
geometry.setAttribute('aWind', geometry.getAttribute('color'));
geometry.deleteAttribute('color');

const wind = { uTime: { value: 0 }, uWindTex: { value: noiseTexture }, uWindDir: { value: new THREE.Vector2(1, 0) } };
function addWind(material) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, wind);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec3 aWind;
uniform float uTime;
uniform sampler2D uWindTex;     // tiling grey noise, RepeatWrapping
uniform vec2 uWindDir;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
mat4 wm = modelMatrix;
#ifdef USE_INSTANCING
  wm = modelMatrix * instanceMatrix;
#endif
vec3 root = wm[3].xyz;
vec3 wp = (wm * vec4(transformed, 1.0)).xyz;
float gust = texture2D(uWindTex, root.xz * 0.02 - uWindDir * uTime * 0.05).r;
float phase = dot(root.xz, vec2(0.7, 1.3));
float trunk  = aWind.r * (0.15 * gust + 0.05 * sin(uTime * 1.2 + phase));
float branch = aWind.g * 0.08 * sin(uTime * 2.7 + phase + wp.y * 1.5) * (0.5 + gust);
float leaf   = aWind.b * 0.03 * sin(uTime * 9.0 + phase + dot(wp, vec3(4.0, 3.0, 5.0)));
vec3 offset = vec3(uWindDir.x * (trunk + branch), leaf, uWindDir.y * (trunk + branch));
transformed += inverse(mat3(wm)) * offset;`);
  };
}
addWind(leafMaterial);
const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTexture, alphaTest: 0.5 });
addWind(depth);
mesh.customDepthMaterial = depth;            // wind.uTime.value = elapsed seconds, each frame
```

Amplitudes are in metres and are starting values; tune by eye. Grow the bounding sphere by the sway, or plants at the screen edge vanish. Shadows from point lights use `customDistanceMaterial`: patch a `MeshDistanceMaterial` the same way.

## Grass blades
What: thousands of small blade meshes or clump cards, drawn with instancing.
Apply: one blade or clump geometry, one `InstancedMesh` per ground chunk (for example 16 m), so culling works per chunk. Shuffle instance order once, then lower `count` with distance: a random prefix stays evenly spread. Widen blades as density drops to keep coverage, and fade to a ground texture at the far edge. Color blades from the ground below. No shadows from blades; darken the base instead. Real blade geometry avoids alpha test.

```ts
// near: full count. Past `near`, fall off to zero at `far`. Starting values: near 15 m, far 45 m.
for (const chunk of chunks) {
	const d = camera.position.distanceTo(chunk.center);
	const k = THREE.MathUtils.clamp((far - d) / (far - near), 0, 1);
	chunk.mesh.count = Math.floor(chunk.total * k * k);
	chunk.mesh.visible = chunk.mesh.count > 0;
}
```

Best on: meadows seen at low angle on desktop. On phones, overdraw is the limit: alpha cards stacked many deep shade each pixel many times. Cut density first, use short blades, avoid blending, and check on a real device. Skip blades in top-down views; a texture does.
Check: fill rate test: halve the canvas size; if frame time falls sharply, you are pixel bound (`game-performance`). Walk forward and watch for popping rings.

## Terrain blending
What: hides the hard line where an object meets the ground.
Apply: give objects a shared terrain color map (world XZ), and near the ground height mix the object's color and normal toward it: `k = 1.0 - smoothstep(0.0, 0.4, worldY - groundY)`, with `groundY` from the same height map (0.4 m is a starting value). Add noise to the edge. Alternatives: a ring of pebbles and grass at the base, or a decal. Sinking the mesh a little helps everything.
Best on: rocks, roots, ruins on height-map terrain. One or two extra samples per object. Skip for man-made things with a real edge (walls on paving) and moving objects.
Check: walk around a boulder at dusk; no straight intersection line.
