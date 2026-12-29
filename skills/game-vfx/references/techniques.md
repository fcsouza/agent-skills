# Techniques

## Pick

| Symptom or need | Technique |
|---|---|
| A few frames of smoke or fire stutter | Flipbook with motion vectors |
| Fades look like haze | Erosion |
| A projectile or blade needs a streak | Trail or ribbon |
| A melee swing | Slash arc |
| A blast should bend the air | Shockwave distortion |
| Sprites cut a hard line into the ground | Soft particles |
| Glow dies on snow, or smoke looks additive | Premultiplied blending |
| Big smoke kills the frame rate | Low resolution particles |
| Scorches and cracks stay | Decals |
| Fire light looks dead | Light flicker |
| The target should blink on hit | Hit flash |
| Same effect on every client | Seeded streams |

Numbers below are starting values unless a source is named.

## Flipbook with motion vectors

- What: blend two frames while pushing pixels along a motion map.
- How: decode `mv = sample * 2 - 1`; `a = tex(uv - mv0 * f * s)`, `b = tex(uv1 + mv1 * (1 - f) * s)`; `mix(a, b, f)`. Import the vector map as linear and uncompressed. Tune `s` by eye. (Klemen Lozar)
- Code: not shipped. Unity URP has plain Flip-Book Blending; the motion vector version is a custom shader in every engine.
- Best on: large smoke and fire with few frames. Skip when: fast hit effects, pixel art. It costs four texture reads.
- Check: slow playback to 10% and look for ghosting.

## Erosion

- What: eat the shape away with noise as it ages, instead of only fading it.
- How: `alpha *= smoothstep(t, t + 0.12, noise)`, with `t` driven by age. A thin band above `t` can be the hot edge.
- Code: `erode()` in `boilerplate/three-effects.ts`, `boilerplate/erosion.gdshader`.
- Best on: smoke, slashes, rings, dissolves. Skip when: pixel art (bake it). Cost: one noise or texture read.
- Check: frames at 50% and 80% of life show holes, not a grey film.

## Trail or ribbon

- What: a strip built from past positions, texture scrolling along it.
- How: `u = age + time * speed`. Sample history at a fixed time step, or the length changes with the frame rate.
- Code: not shipped. Godot trail meshes (not on web) or a `Line2D`; Unity Trail Renderer; drei `Trail`; PixiJS `MeshRope`; Phaser `Rope`.
- Best on: projectiles, blades, dashes. Skip when: the path is one short arc (use the slash mesh). Cost: overdraw by width.
- Check: the same move at 60 and 144 Hz has the same trail length.

## Slash arc

- What: a ring sector with UV along the angle; a head sweeps, then a tail eats it.
- How: head with an ease-out over 0.06 s, hold 0.06 s, tail ease-in over 0.18 s; thickness tapers to the tail; bright rim on the outer edge. Contact is the end of the sweep.
- Code: `createSlashArc` in `boilerplate/three-effects.ts`. In 2D, bake it (`createSheet`).
- Check: the arc ends where the server's hit box is.

## Shockwave distortion

- What: offset the screen's UV along a ring.
- How: radial offset times a ring mask, radius grows with age.
- Code: not shipped. `pixi-filters/shockwave`; Phaser displacement filter; Godot screen texture; Unity particle Distortion; three.js needs a screen pass.
- Best on: one big blast. Skip when: weak phones, or many at once: it copies the screen. A drawn ring (`createRing`) is the cheap stand-in.
- Check: frame time with it on and off.

## Soft particles

- What: fade a sprite where it meets geometry.
- How: `alpha *= saturate((sceneDepth - particleDepth) * k)`. (GPU Gems 3, chapter 23)
- Code: not shipped. Built into Unity URP and Godot; write it in three.js. Flat 2D does not need it; a 2D sprite in a lit 3D scene does.
- Check: no straight line where smoke crosses the floor.

## Premultiplied blending

- What: one blend state (`ONE`, `ONE_MINUS_SRC_ALPHA`) that both adds and covers.
- How: output `rgb * a` and `a * (1 - additive)`. Alpha 0 with colour adds light; full alpha covers.
- Code: `three-effects.ts` (CustomBlending), `erosion.gdshader` (`blend_premul_alpha`). Phaser and PixiJS: a normal colour sheet plus an added emission sheet.
- Best on: almost every effect. Check: it reads on white and on black. Straight alpha textures sent through this state show bright fringes.
- Skip when: a 2.5D scene has depth of field and the effect must stay sharp. A blended pixel writes no depth, so the blur pass treats it as whatever is behind it, and an effect over a far wall blurs like the wall. Draw that effect as a cut-out (alpha test, depth write on), or draw it after the blur.

## Low resolution particles

- What: draw large soft particles into a smaller target and composite.
- How: GPU Gems 3 measured 25 to 61 frames a second with a 4 x 4 reduction, on 2007 hardware.
- Code: not shipped. Start with `game-performance`.
- Skip when: sharp shapes (halos and lost detail). Check: GPU time, and edges against geometry.

## Decals

- What: marks that stay: scorch, crack, blood substitute.
- How: a fixed ring buffer; the oldest fades out. In 2D, draw into one render texture.
- Code: not shipped. Godot `Decal`, three.js `DecalGeometry`, Unity Decal Projector (`game-rendering`).
- Check: after 500 hits the memory and draw count stay flat. Put them in the `missed` path too (`multiplayer.md`).

## Light flicker

- What: noise on a light's intensity.
- How: read smooth noise at `seed + time`, never a fresh random number per frame.
- Best on: fire loops. Skip when: it would cross the flash limits in `craft.md`. Do not add shadow casting lights per effect.
- Check: identical at 30 and 144 Hz.

## Hit flash

- What: the target turns solid for one to three frames. `game-feel` owns when.
- How: Phaser `setTintMode(Phaser.TintModes.FILL)`; PixiJS needs a silhouette texture or filter, because tint multiplies; three.js and Godot a shader uniform; Unity a material property block, so materials are not cloned.
- Check: count flashes per second in a full combo.

## Seeded streams

- What: every random choice comes from the event's seed, one stream per layer.
- How: `rngStream(seed, 'sparks')`. Draw all numbers for a particle before any branch on age.
- Code: `boilerplate/seeded-rng.ts`, `burstAt` in `boilerplate/effect-math.ts`.
- Check: seek to 0.2 s and play to 0.2 s; the captures must match.
