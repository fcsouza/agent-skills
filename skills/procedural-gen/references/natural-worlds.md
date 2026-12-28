# Natural worlds

Read this when you place vegetation and props, decide what grows where, grow trees or shape terrain so it looks worn by water. This file decides where things go. Drawing them belongs to `game-rendering/references/foliage.md`, and instancing and LOD to `game-performance`.

## Pick by need

| Need or symptom | Term |
|---|---|
| Trees and rocks clump and leave bald patches, or stand in rows | Procedural scattering |
| Regions look the same, or change along a hard line | Biome / ecotope rules |
| One tree model repeated everywhere | Tree growth models |
| Trees look pasted on clean ground | Leaf litter |
| Noise terrain looks like lumps, with no valleys or rivers | Erosion / hydrology |

Order of the pipeline: heights, erosion, water, moisture, biome, scatter, ground detail. Each step reads only the ones before it.

## Terms

### Procedural scattering
What: Placing many objects by rule and seed instead of by hand.
Apply: Use Poisson-disc sampling (Bridson's algorithm, about 30 candidates per point) so no two objects are closer than a radius. `boilerplate/scatter.ts` does it per chunk, seeded, with the same border result in any load order. Scatter large things first (trees, boulders), then small ones that avoid them. Pass a density function that multiplies a density map by filters: slope (no trees above about 35 degrees, a starting value), height (tree line, water level) and moisture. For clumps, multiply density by low-frequency noise, or scatter cluster centres with a large radius and members around each. Uniform spacing suits orchards and arenas; clumps read as nature. Use `roll` for variant, scale and rotation.
Best on: open worlds, survival, anything streamed in chunks. Skip for authored arenas and tactical cover, where each position matters. Objects that block movement or give loot belong to the server: run the same function there, or send the list.
Check: load chunks in two different orders and compare. Walk a border: no seam, gap or double tree. Set density to 0 and get nothing.

### Biome / ecotope rules
What: A biome is a large region set mainly by temperature and water. An ecotope is a small patch inside it with its own mix, such as a river bank or a rocky slope.
Apply: Make two slow noise fields, temperature (lower it with height) and moisture (raise it near water). Look the pair up in a table: cold and dry is tundra, cold and wet is boreal forest, mild and dry is grassland, mild and wet is temperate forest, hot and dry is desert, hot and wet is rainforest. Then apply local rules in order (slope over a limit is rock, within a few metres of water is reeds). Blend instead of switching: weigh neighbouring biomes over a band and use the weight as scatter density and texture mix, or jitter the lookup with fine noise. Keep the rules as data (`{ biome, tempRange, moistureRange, species: [{ id, density, minDistance }] }`) so designers edit them without code.
Best on: exploration, survival, strategy maps. Skip for a handful of hand-made levels.
Check: render a debug map of biome ids over the world. No single-cell speckle and no desert touching snow.

### Tree growth models
What: Algorithms that grow tree shapes. Space colonization grows branches toward points scattered in a crown volume, so branches compete for space. L-systems rewrite a string of symbols in parallel and draw it, which repeats a shape at every scale.
Apply: Space colonization: fill a crown shape with attraction points; each step every branch tip grows toward the points near it; remove points a branch reaches; stop when none attract. Then thicken branches from tips to trunk and add leaf cards. L-systems: pick rules and depth (4 to 6 is a starting range), with a seeded choice between rules for variation. Bake 3 to 8 variants per species to meshes and LODs at build time (a script, or `game-blender`), then vary scale and rotation at runtime.
Best on: space colonization for broadleaf trees and shrubs whose crown you want to control; L-systems for ferns, conifers, weeds and coral. Skip both if a few bought or hand-made models cover the game. Do not grow trees on the player's device.
Check: place 20 instances side by side. No obvious twin, no floating leaves, triangle count within budget.

### Leaf litter
What: Fallen leaves, needles and twigs under vegetation, which tie trees to the ground.
Apply: For each tree, place litter with probability falling from the trunk to the edge of the crown, for example `1 - (d / crownRadius)^2`, plus a little downwind. Use a ground texture blend or decals for the carpet and a few instanced leaf meshes on top near the camera. Choose litter by the species of the nearest tree and fade it on steep slopes and water. Derive it from tree positions on the client, so nothing is stored or sent.
Best on: first and third person forests. Skip on top-down or far cameras (a tint in the terrain splat map is enough) and watch overdraw on phones.
Check: look under a lone tree. The ground changes with the canopy and no leaf floats or sinks on a slope.

### Erosion / hydrology
What: Simulating how water and gravity move material, and where water collects.
Apply: Three passes over the heightmap. Droplet hydraulic erosion: drop tens of thousands of particles, move each downhill, pick up sediment while it speeds up and deposit it while it slows. Thermal erosion: where the slope between neighbours passes a talus angle, move some material down. Flow accumulation: send each cell's water to its steepest of 8 neighbours (D8), sum from high to low, and mark cells above a threshold as river; fill pits first or rivers stop in them. Feed accumulation and water distance back into moisture. Run it at build time, or once on the server at world creation, and ship or store the result.
Best on: finite maps and large landmasses. On endless chunked worlds it is hard, because water crosses chunks: erode a large region at once with a margin, or use noise shaped to look eroded.
Determinism: tens of thousands of float steps diverge if any step differs. `Math.sin`, `Math.pow` and `Math.exp` are approximations that JavaScript engines may compute differently, and GPU erosion varies by hardware. Do not have client and server each recompute it; send the heights or a checksum.
Check: view the flow map. Rivers join downstream, never run uphill and reach the sea or a lake.
