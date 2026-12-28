# Materials

Checked against `three` 0.188.0 (r188), Godot 4.8 and the Unity 6.3 LTS packages (`Unity-Technologies/Graphics`, branch `6000.3/staging`). Sources are in `sources.md`.

## Pick

| Need or symptom | Term |
|---|---|
| Surfaces look like plastic or look different under each light | BRDF, GGX, roughness and metalness |
| Rough metals look dark | Multi-scatter |
| Car paint, varnish, wet lacquer | Clear coat |
| Velvet, felt, cotton | Sheen |
| Brushed metal, hair highlight | Anisotropy |
| Skin, wax, leaves, glass, soap bubble | Subsurface scattering, transmission, thin-film |
| Flat surface, needs relief | Normal, parallax occlusion, displacement, detail maps |
| Cliffs and rocks with stretched texture | Triplanar |
| Visible tiling on ground or walls | Anti-tiling, decals, material layering |
| World looks brand new | Weathering, wetness, snow and dust |
| Blurry up close, or memory is full | Texel density, virtual texturing |
| Real-world look | Scanned materials |

## Where it works

"Write it" means a custom shader or Shader Graph. Godot renderers: F+ = Forward+, M = Mobile, C = Compatibility.

| Technique | three WebGLRenderer | three WebGPURenderer (TSL) | Godot 4 | Unity 6 URP | Unity 6 HDRP |
|---|---|---|---|---|---|
| GGX metal-rough PBR | `MeshStandardMaterial` | `MeshStandardNodeMaterial` | `StandardMaterial3D` | Lit | Lit |
| Multi-scatter compensation | built in | built in | F+ only | not in the BRDF source read | built in |
| Clear coat | `MeshPhysicalMaterial.clearcoat` | `MeshPhysicalNodeMaterial.clearcoat` | `clearcoat_enabled` | Complex Lit, Clear Coat | Lit `_CoatMask` |
| Sheen | `.sheen`, `.sheenColor` | same | write it | write it | Fabric shader |
| Anisotropy | `.anisotropy` | same | `anisotropy_enabled` | write it | Lit `_Anisotropy` |
| Subsurface scattering | write it (r188 removed `SubsurfaceScatteringShader`) | `MeshSSSNodeMaterial` (experimental) | `subsurf_scatter_enabled`, F+ only | write it | Lit SSS with a Diffusion Profile |
| Transmission | `.transmission`, `.thickness` | same | `backlight_enabled`, `refraction_enabled` (approximations) | write it | Lit Translucent, refraction |
| Thin film | `.iridescence` | same | write it | write it | Lit Iridescence |
| Normal map | `normalMap` | `normalNode` / `normalMap` | `normal_enabled` | Normal Map | Normal Map |
| Parallax occlusion | write it | write it (`parallaxUV` is one step) | `heightmap_deep_parallax` | POM node | Lit Pixel displacement |
| Displacement | `displacementMap` (vertex) | `positionNode` | write it | Shader Graph vertex | Lit Tessellation |
| Tessellation | no | no | no | not in Lit | Lit and Layered Lit Tessellation |
| Detail maps | write it | write it | `detail_enabled` | Lit Detail Inputs | `_DetailMap` |
| Triplanar | write it | `triplanarTexture` | `uv1_triplanar` | Triplanar node | Lit UV mapping Triplanar |
| Anti-tiling | write it | write it | write it | write it | write it |
| Decals | add-on `DecalGeometry` | add-on `DecalGeometry` | `Decal` node (F+ no surface limit, M 8 per surface, C 8 per surface and 64 per view) | Decal Renderer Feature | Decal Projector |
| Wetness, snow, dust | write it | write it | write it | Production Ready samples (rain, moss deposition) or write it | decals or samples |
| Virtual texturing | no | no | no | no | Streaming Virtual Texturing (experimental) |
| Height or layer blend | write it | write it | write it | write it | Layered Lit |

## What survives a glTF export

Export itself belongs to `game-blender`. three r188 `GLTFLoader` reads clearcoat, sheen, anisotropy, iridescence, transmission, volume, specular, ior, dispersion, emissive_strength (`KHR_materials_*`) and unlit. The Blender exporter has code for the same set.

| Extension | three | Godot 4.8 import | Unity glTFast (URP / HDRP) |
|---|---|---|---|
| clearcoat | yes | dropped | partial (mask and smoothness) / yes |
| transmission | yes | dropped | approximation |
| sheen, ior, specular, volume | yes | dropped | not supported per its table |
| anisotropy, iridescence | yes | dropped | no support marked |
| emissive_strength | yes | yes | no support marked |

Godot and Unity: after import, set the missing features on the engine material. Check: load the exported `.glb` in the target and compare a render with Blender.

## Shading model

### BRDF
What: the function that says how much light from one direction leaves the surface toward the eye.
Apply: do not write one. Use the engine's PBR material, which is a diffuse term plus a specular microfacet term. Feed it base color, roughness, metalness and normal. Write a custom BRDF only for a chosen style (toon, cloth), and keep it in one shared chunk so every object lights the same way.
Best on: every 3D renderer here. Skip PBR for flat 2D or unlit stylized art; unlit is cheaper.
Check: render a row of spheres from rough 0 to 1, metal and non-metal, under two environments. No sphere should be brighter than its surroundings in a uniform white environment.

### GGX / microfacet
What: a model that treats a surface as tiny mirrors. GGX is the common spread of their directions; it has a long soft tail around the highlight.
Apply: three, Godot (`SPECULAR_SCHLICK_GGX`) and HDRP already use it. In authoring, roughness is squared to get the GGX alpha, so mid roughness looks smoother than the number suggests. Clamp roughness above about 0.05 in custom shaders (Filament uses 0.089 on 16-bit floats).
Best on: all PBR. Very low roughness with small bright lights causes shimmer; the fix is specular anti-aliasing, not less roughness.
Check: highlights keep a soft halo and do not vanish into one flickering pixel while the camera moves.

### Multi-scatter / energy compensation
What: a single-bounce model loses light that would bounce between microfacets, so rough surfaces darken. Compensation adds it back.
Apply: three does it for you. Godot does it on Forward+ only; Mobile and Compatibility stay darker on rough metal (Godot docs). HDRP does it. In a custom shader, scale specular by `1 + F0 * (1/E - 1)` with E from the BRDF lookup table (Filament).
Best on: rough metals. Skip on mobile when no rough metal appears.
Check: white metal spheres in a white environment stay white at roughness 1.

### Roughness / metalness workflow
What: two values describe most surfaces. Metalness picks metal or non-metal; roughness sets how sharp reflections are.
Apply: metalness 0 or 1, in between only for dirt over metal. Non-metals reflect about 4% head-on; metals take their base color as reflectance. Pack occlusion in R, roughness in G, metalness in B (glTF layout): one sample for three maps. Keep these maps linear, base color sRGB.
Best on: every engine here and glTF. Unity Lit stores smoothness (1 minus roughness), so convert packed maps.
Check: grey metalness values are a red flag; view the metalness channel alone.

### Fresnel
What: surfaces reflect more at grazing angles. Water seen from above is clear; seen far away it mirrors the sky.
Apply: PBR materials include it. Add a custom rim only as a style: `pow(1.0 - saturate(dot(n, v)), 5.0)` times a color. Nodes: Unity Fresnel Effect; Godot `rim_enabled` or the `FRESNEL` shader work; three write it in `onBeforeCompile` or TSL.
Best on: water, glass, silhouettes of characters. Skip extra rim on PBR ground; it looks like fog on every edge.
Check: look along a flat floor; reflections should strengthen toward the horizon.

## Extra lobes

### Clear coat
What: a second glossy layer over the base material.
Apply: three `clearcoat: 1, clearcoatRoughness: 0.1` on `MeshPhysicalMaterial`, with `clearcoatNormalMap` for orange peel. Unity needs Complex Lit; turn the checkbox off when unused, since mask 0 does not disable it.
Best on: car paint, lacquered wood, helmets. It lights the surface twice, so skip it on large areas and weak phones.
Check: two highlights, a sharp one over a blurred one.

### Sheen
What: a soft glow at grazing angles from fibres standing out of cloth.
Apply: three `sheen: 1, sheenColor, sheenRoughness: 0.3 to 0.6` (starting value, tune by eye). HDRP: Fabric shader. Godot and URP: write it (rim is a rough stand-in, not the same lobe).
Best on: velvet, felt, plush, close-up clothing. Skip on distant characters; the extra lobe is invisible.
Check: rotate the camera around a cloth ball; the edge brightens in the sheen color.

### Anisotropy
What: highlights stretched along one direction, from grooves or strands.
Apply: the mesh needs tangents. three `anisotropy: 0 to 1`, `anisotropyRotation`, `anisotropyMap`. Godot `anisotropy_enabled` with a flowmap. HDRP Lit `_Anisotropy` from -1 to 1. This is not texture anisotropic filtering (`Texture.anisotropy`), which is a sampling setting.
Best on: brushed metal, vinyl discs, hair cards. Skip where UV seams break tangents.
Check: the highlight forms a line across the grooves and stays put across seams.

## Light through the surface

### Subsurface scattering
What: light enters, spreads under the surface and leaves nearby. It softens skin and wax.
Apply: HDRP: Lit material type Subsurface Scattering with a Diffusion Profile. Godot: `subsurf_scatter_enabled`, Forward+ only. three: `MeshSSSNodeMaterial` adds a cheap back-light term from a thickness color; it does nothing until you set `thicknessColorNode`. URP and WebGL: wrap the diffuse, `saturate((dot(n, l) + 0.5) / 1.5)`, tinted by a thickness map.
Best on: faces and creatures seen close. Screen-space blur costs a pass; skip on mobile and on small characters.
Check: put a light behind an ear; thin parts should glow warm.

### Translucency / transmission
What: light passing through. Translucency blurs it (leaf, paper); transmission shows what is behind (glass, ice).
Apply: three `transmission: 1, thickness, ior: 1.5, attenuationColor`; keep `opacity` 1. three renders the opaque scene again into a render target for it (`transmissionResolutionScale` lowers the cost). HDRP: Translucent type or refraction. Godot and URP: alpha blend plus screen refraction, or a back-light term for leaves.
Best on: a few hero glass or ice objects. Skip for windows seen far away; a blended material with an environment map is far cheaper.
Check: objects behind the glass bend and tint; other transparent objects may be missing from the view through it.

### Thin-film interference
What: color that shifts with view angle, from a very thin layer (oil, soap, heat-tinted metal).
Apply: three `iridescence: 1, iridescenceIOR: 1.3, iridescenceThicknessMinimum: 100, iridescenceThicknessMaximum: 400` in nanometres (`iridescenceThicknessRange` is deprecated since r187). HDRP Lit Iridescence. Elsewhere, sample a color ramp by `dot(n, v)` and add it to specular.
Best on: beetle shells, bubbles, sci-fi trim. Skip on anything that must keep a fixed team color.
Check: hue changes as you orbit, not as the light moves alone.

## Relief

### Normal mapping
What: a texture that bends the surface normal so flat polygons catch light like detail.
Apply: tangent space, +Y up for glTF, three and Godot (Godot reads only R and G). Store linear, with mipmaps. A map from a DirectX-style tool needs green flipped. Bake from high-poly: see `game-blender`.
Best on: almost everything; one texture sample. It cannot change the silhouette or occlude itself.
Check: light from the left; bumps must be lit on the left side, or green is inverted.

### Parallax occlusion mapping
What: marches a ray through a height map in the fragment shader so bumps shift and hide each other.
Apply: Godot `heightmap_enabled` plus `heightmap_deep_parallax` with min and max layers; it is ignored when triplanar is on. Unity: POM node, or HDRP Pixel displacement with min and max samples (5 and 15 by default). three: write it; start with 8 to 32 steps, more at grazing angles (starting values, tune).
Best on: brick, cobble and tiles seen close on desktop. Cost is one height sample per step per pixel. Skip on mobile, on curved edges and far away.
Check: at a grazing angle, look for stair steps and swimming.

### Displacement / tessellation
What: displacement moves real vertices by a height map. Tessellation makes more vertices on the GPU.
Apply: three `displacementMap` and `displacementScale` on a subdivided mesh; WebGL and WebGPU have no tessellation stage, so subdivide in the asset. Godot: vertex shader on a dense mesh. HDRP: Tessellation shaders. The collision mesh does not move by itself.
Best on: terrain, snow trails, waves. Skip for fine detail; normals cost far less than vertices.
Check: the silhouette changes, and shadows follow (three: the depth material needs the same displacement).

### Detail maps
What: a small repeating normal or albedo map layered on the main one to add close-up grain.
Apply: tile it 4 to 16 times over the base (starting value), fade it with distance. Blend normals with Reoriented Normal Mapping, below; adding and normalising flattens detail. Godot `detail_enabled`, URP Detail Inputs, HDRP `_DetailMap`; three write it.
Best on: large surfaces seen close (walls, rocks, skin). One or two extra samples. Skip when the camera never gets near.
Check: move close; grain appears with no seam and no shimmer far away.

GLSL for `onBeforeCompile` (needs a `normalMap` on the material; RNM formula from Barré-Brisebois and Hill):

```js
const uniforms = { uDetail: { value: detailNormalTexture }, uDetailScale: { value: 8 } };
material.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, uniforms);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
uniform sampler2D uDetail;
uniform float uDetailScale;`)
    .replace('#include <normal_fragment_maps>', `
vec3 t = texture2D(normalMap, vNormalMapUv).xyz * vec3(2.0, 2.0, 2.0) + vec3(-1.0, -1.0, 0.0);
vec3 u = texture2D(uDetail, vNormalMapUv * uDetailScale).xyz * vec3(-2.0, -2.0, 2.0) + vec3(1.0, 1.0, -1.0);
vec3 mapN = normalize(t * dot(t, u) - u * t.z);
mapN.xy *= normalScale;
normal = normalize(tbn * mapN);`);
};
```

A material has one `onBeforeCompile`. To combine the patches in this file, call them from one function; a second assignment replaces the first. Set `customProgramCacheKey` when the same patch function builds different shader text: three keys the program on the function's source.

## Hiding the texture

### Triplanar mapping
What: projects a texture along three world axes and blends by the normal, so no UVs are needed.
Apply: three WebGPU: `material.colorNode = triplanarTexture(texture(map), null, null, float(0.5), positionWorld, normalWorld)`; the defaults are local space. Godot `uv1_triplanar` with `uv1_world_triplanar`. Unity Triplanar node (fragment stage only). GLSL below.
Best on: cliffs, caves, procedural terrain. Three samples per map, so 9 for color, normal and ORM. Skip on moving objects in world space (the texture slides).
Check: rotate a sphere; no stretching, and seams blend softly.

```js
material.onBeforeCompile = (shader) => {
  shader.uniforms.uTri = { value: rockTexture };       // colorSpace = SRGBColorSpace, RepeatWrapping
  shader.uniforms.uTriScale = { value: 0.5 };          // repeats per metre
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
varying vec3 vWPos;
varying vec3 vWNormal;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
vec4 wp = vec4(transformed, 1.0);
vec3 wn = objectNormal;
#ifdef USE_INSTANCING
  wp = instanceMatrix * wp;
  wn = mat3(instanceMatrix) * wn;
#endif
vWPos = (modelMatrix * wp).xyz;
vWNormal = mat3(modelMatrix) * wn;`);              // assumes uniform scale
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
uniform sampler2D uTri;
uniform float uTriScale;
varying vec3 vWPos;
varying vec3 vWNormal;`)
    .replace('#include <map_fragment>', `
vec3 bw = pow(abs(normalize(vWNormal)), vec3(4.0));
bw /= bw.x + bw.y + bw.z;
diffuseColor *= texture2D(uTri, vWPos.zy * uTriScale) * bw.x
  + texture2D(uTri, vWPos.xz * uTriScale) * bw.y
  + texture2D(uTri, vWPos.xy * uTriScale) * bw.z;`);
};
```

A tangent-space normal map needs extra swizzling per axis; Unity's Triplanar node has a Normal type.

### Texture bombing / anti-tiling
What: sample the texture with random offsets or rotations per region so the repeat grid disappears.
Apply: cheapest first: a second large-scale tint noise; then two offset samples chosen by noise (below); then hex tiling (3 samples per map, Mikkelsen; MIT demo). Use explicit derivatives, or mip selection breaks at the jumps (Quilez).
Best on: grass, sand, concrete, gravel over large areas. Skip on bricks or planks with a real structure; offsets break the joints.
Check: fly high above the surface; no grid. No thin lines at region borders.

```glsl
// GLSL ES 3.0: call instead of texture2D(map, uv) inside an onBeforeCompile patch.
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
vec4 noTile(sampler2D tex, vec2 uv) {
  float k = vnoise(uv * 0.35) * 8.0;
  float i = floor(k);
  vec2 a = sin(vec2(3.0, 7.0) * i);
  vec2 b = sin(vec2(3.0, 7.0) * (i + 1.0));
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  return mix(textureGrad(tex, uv + a, dx, dy), textureGrad(tex, uv + b, dx, dy), smoothstep(0.2, 0.8, fract(k)));
}
```

Apply the same offsets to the normal and ORM maps, or they stop matching.

### Material layering / blending
What: mix two or more materials by a mask, with each keeping its own color, normal and roughness.
Apply: mask from vertex color, a texture or slope. Blend by height so sand fills the gaps between stones instead of fading across them (below; this skill's formula). HDRP Layered Lit does it with up to four layers.
Best on: terrain paths, moss on rock, worn floors. Each layer adds its full set of samples; bake to one texture for mobile.
Check: the border follows the stones' shapes, not a soft gradient.

```glsl
// a, b: rgb color, a = height 0..1. m: mask 0..1, more b as it rises. depth: border softness, 0.1 to 0.3.
vec3 heightBlend(vec4 a, vec4 b, float m, float depth) {
  // The extra depth keeps the ends pure: m = 0 is only a, m = 1 is only b.
  float ha = a.a + (1.0 - m) * (1.0 + depth), hb = b.a + m * (1.0 + depth);
  float cut = max(ha, hb) - depth;
  float wa = max(ha - cut, 0.0), wb = max(hb - cut, 0.0);
  return (a.rgb * wa + b.rgb * wb) / (wa + wb);
}
```

### Decals
What: a texture projected onto existing surfaces: posters, bullet holes, stains.
Apply: three `new DecalGeometry(mesh, position, orientation, size)`, then a material with `transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4` against z-fighting; merge or pool decals, each is a draw call. Godot `Decal` node. URP: add the Decal Renderer Feature, then Decal Projector. The server owns which decals exist only if they affect play.
Best on: breaking repetition and combat marks. Skip as permanent world coverage; overlapping decals are overdraw.
Check: no flicker at distance and no bleeding onto the back of thin walls.

## A lived-in world

### Weathering / wear masks
What: masks that say where paint chips, dirt collects and rust starts.
Apply: bake curvature and ambient occlusion per asset (see `game-blender`) or paint vertex colors. Edges (high curvature) get exposed metal and lower roughness; cavities (low occlusion) get dirt and higher roughness. Break both with a tiling grunge noise. Blend with the layer code above.
Best on: props and buildings that reuse one base material. Skip for clean stylized art.
Check: toggle the mask; wear sits on edges and in corners, never evenly.

### Wetness / puddles
What: water darkens porous surfaces, makes them shinier and fills low spots with flat mirrors.
Apply: drive one `wet` value from weather. Darken albedo toward 0.2 of dry at full porosity, lerp roughness down, and flatten the normal to the geometry normal in puddles (Lagarde). Metals do not darken. Mask puddles by height or noise on up-facing surfaces only. Reflections come from the environment map or SSR (see `references/reflections.md`).
Best on: rain levels and night streets. Cheap without real reflections.
Check: walls darken but get no puddles; metal keeps its color.

GLSL for `onBeforeCompile`; it uses the `vWPos` and `vWNormal` varyings from the triplanar patch (keep its vertex part) and `vnoise` from the anti-tiling block:

```js
shader.fragmentShader = shader.fragmentShader
  .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
float up = normalize(vWNormal).y;
float puddle = uWet * smoothstep(0.45, 0.65, vnoise(vWPos.xz * 0.4)) * smoothstep(0.9, 0.98, up);
float film = max(uWet * 0.7, puddle);
float porosity = clamp(roughnessFactor * 1.5 - 0.25, 0.0, 1.0);    // rough = porous, this skill's rule
diffuseColor.rgb *= mix(1.0, mix(1.0, 0.2, porosity * (1.0 - metalnessFactor)), film);
roughnessFactor = mix(mix(roughnessFactor, roughnessFactor * 0.5, film), 0.04, puddle);
normal = normalize(mix(normal, nonPerturbedNormal, puddle));`);
```

Add `shader.uniforms.uWet` and declare `uniform float uWet;`. TSL, same idea: `material.colorNode = materialColor.mul(mix(1, 0.4, wet.mul(materialMetalness.oneMinus())))`, `material.roughnessNode = mix(materialRoughness, float(0.05), wet)`.

### Snow / dust accumulation
What: a layer that settles on surfaces facing up.
Apply: mask by the world normal, add noise to break the edge, then blend color, roughness, metalness and normal. The same code with brown color and high roughness is dust. Thick snow also needs vertex displacement along up. Trails come from a render-target footprint map.
Best on: season changes without new assets. Skip under roofs, which the normal test cannot know; paint a mask or use a top-down depth map.
Check: tilt an object; snow stays on top.

```js
// same setup as wetness: vWNormal, vWPos, vnoise, uniform float uSnow (0..1)
shader.fragmentShader = shader.fragmentShader
  .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
float facing = normalize(vWNormal).y + (vnoise(vWPos.xz * 3.0) - 0.5) * 0.3;
float snow = smoothstep(1.0 - uSnow, 1.2 - uSnow, facing) * step(0.001, uSnow);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.88, 0.92), snow);
roughnessFactor = mix(roughnessFactor, 0.8, snow);
metalnessFactor *= 1.0 - snow;
normal = normalize(mix(normal, nonPerturbedNormal, snow * 0.8));`);
```

## Texture budget

### Texel density
What: how many texture pixels cover one metre of surface.
Apply: compute what the camera needs: screen height / (2 * distance * tan(fov/2)). At 1080 px, 60 degrees and 2 m that is about 470 px per metre. Pick one target per project and view distance (for example 512 first person, 128 top-down; starting values), author every asset to it, and check with a checker texture. Use KTX2 or engine compression.
Best on: any 3D game with close and far assets. Higher density than the screen can show only wastes memory.
Check: a UV checker on all assets shows squares of one size.

### Virtual texturing
What: splits huge textures into tiles and keeps only the visible ones in GPU memory.
Apply: only HDRP has it here: Streaming Virtual Texturing, experimental, Shader Graph only, no ARM platforms (Unity docs). Elsewhere get the same goal with texture atlases, KTX2 compression, mipmap streaming and per-zone loading (`game-performance`). A hand-built virtual texture in WebGPU is a large system.
Best on: very large worlds with unique texturing on desktop. Skip on web and mobile.
Check: watch for blurry tiles popping in after camera cuts.

### Scanned / photogrammetry
What: materials and models rebuilt from photos of real objects.
Apply: capture with even, shadowless light; remove baked lighting from albedo (de-lighting); clean the mesh, retopologise and bake to a low-poly (`game-blender`); make tileable versions for ground and walls. Use a library (with a license you checked) before scanning yourself.
Best on: realistic rocks, ground, ruins. Poor on shiny, transparent or thin objects, and clashes with stylized art.
Check: relight from the opposite side; no leftover shadows in the albedo.
