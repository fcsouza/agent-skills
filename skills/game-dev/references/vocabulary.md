# Game development vocabulary

An agent builds what the request names. Each row gives a term, what it means, and the file that says how to apply it, where it works best, when to skip it and how to check it.

## How to use it

- Search this file for the word the user said, or for the symptom. Then open the file in the last column and read that one entry.
- Turn a vague wish into a request with four parts: the term, a value, a place, a check. "Make the jump feel better" becomes "add coyote time, 100 ms, in the shared movement step, with a test that a jump on the last allowed tick works and one tick later does not".
- A term is a tool, not a goal. Most games need a few dozen of these. Each entry says where the term does not pay.
- Paths start at the skill's name. If the skill is not installed, run `bunx skills add fcsouza/agent-skills --skill <name>`.

## Game feel

| Term | Meaning | Where |
|---|---|---|
| Coyote time | Jump still works briefly after walking off a ledge | `game-feel/references/movement.md` |
| Jump buffering | Jump pressed just before landing fires on landing | `game-feel/references/movement.md` |
| Input buffering | Early action press is kept and run when legal | `game-feel/references/movement.md` |
| Hitstop | Attacker and target freeze a few frames on contact | `game-feel/references/impact-and-camera.md` |
| Impact frame | One to three exaggerated frames at the instant of contact | `game-feel/references/impact-and-camera.md` |
| Screen shake / trauma | Noise-driven camera jitter scaled by a decaying trauma value | `game-feel/references/impact-and-camera.md` |
| Camera lead / look-ahead | Camera looks ahead towards where the player needs to see | `game-feel/references/impact-and-camera.md` |
| Camera damping / smoothing | Camera closes on its target over time, independent of frame rate | `game-feel/references/impact-and-camera.md` |
| Acceleration curves | How speed builds from standstill to maximum | `game-feel/references/movement.md` |
| Deceleration / friction curves | How speed drops when input stops or reverses | `game-feel/references/movement.md` |
| Air control | How much the player can steer while airborne | `game-feel/references/movement.md` |
| Variable jump height | Tap for a hop, hold for a full jump | `game-feel/references/movement.md` |
| Apex hang / gravity modulation | Gravity changes by jump phase: weaker at top, stronger falling | `game-feel/references/movement.md` |
| Fast fall | Holding down while airborne drops faster | `game-feel/references/movement.md` |
| Corner correction | A jump clipping a corner is nudged past it | `game-feel/references/movement.md` |
| Ledge forgiveness | A near miss at an edge still lands or grabs | `game-feel/references/movement.md` |
| Step-up / step offset | Walking climbs small ledges without jumping | `game-feel/references/movement.md` |
| Slope handling | Ramps act as floor up to an angle, walls beyond | `game-feel/references/movement.md` |
| Animation cancelling | Another action can interrupt an animation in set windows | `game-feel/references/animation.md` |
| Animation principles | Anticipation, follow-through and overshoot make motion read as alive | `game-feel/references/animation.md` |
| Squash and stretch | Shape deforms along motion while keeping its volume | `game-feel/references/animation.md` |
| Easing curves | Functions that start or end motion gently | `game-feel/references/animation.md` |
| Root motion | Movement comes from the animation root bone, not code | `game-feel/references/animation.md` |
| Motion matching | Search mocap for the frame matching pose and desired path | `game-feel/references/animation.md` |
| Inverse kinematics / foot planting | Solve joints so hands or feet reach and hold targets | `game-feel/references/animation.md` |
| Procedural animation | Poses computed by code from game state | `game-feel/references/animation.md` |
| Ragdoll / active ragdoll | Physics-driven skeleton, optionally pushing towards an animated pose | `game-feel/references/animation.md` |
| Juice | Many small responses to one action so it feels alive | `game-feel/references/impact-and-camera.md` |
| Feedback layering | One event answered by agreeing visual, sound, camera and haptic cues | `game-feel/references/impact-and-camera.md` |
| Haptics / rumble | Controller or phone vibration as feedback | `game-feel/references/input-and-haptics.md` |
| Adaptive triggers | Controller triggers that resist or vibrate under program control | `game-feel/references/input-and-haptics.md` |
| Aim assist / magnetism | Game helps aim by slowing, pulling or bending shots | `game-feel/references/input-and-haptics.md` |
| Input dead zones / response curves | Ignore stick noise and remap deflection to output | `game-feel/references/input-and-haptics.md` |
| Turn rate / sensitivity curves | How fast view or character turns for a given input | `game-feel/references/input-and-haptics.md` |
| Readability / telegraphing | Players can see what happens and what is coming | `game-feel/references/impact-and-camera.md` |
| Weight / heft | Sense of mass built from timing, sound and camera | `game-feel/references/impact-and-camera.md` |
| Momentum preservation | Speed gained from boosts is not discarded next tick | `game-feel/references/movement.md` |

## Fun and motivation

| Term | Meaning | Where |
|---|---|---|
| Core loop | Repeated action, feedback and next decision every few seconds | `game-design-fundamentals/references/motivation.md` |
| Meta loop | Slower loop of unlocks and goals wrapped around the core loop | `game-design-fundamentals/references/motivation.md` |
| Flow | Absorbed play when challenge and skill stay in balance | `game-design-fundamentals/references/motivation.md` |
| Emergence | Unscripted results from simple rules acting on each other | `game-design-fundamentals/references/motivation.md` |
| Systemic design | Objects share tags and states that systems react to | `game-design-fundamentals/references/motivation.md` |
| Affordance | An action possible between player and object, seen or not | `game-design-fundamentals/references/motivation.md` |
| Signifiers | Perceivable cues that show what the player can do | `game-design-fundamentals/references/motivation.md` |
| Discoverability / secrets | Hidden content with fair clues that rewards attention | `level-design/references/world-guidance.md` |
| Variable reward | Reward with uncertain timing or size, with ethical limits | `game-design-fundamentals/references/motivation.md` |
| Intrinsic vs extrinsic motivation | Playing for the activity itself versus for outside payoffs | `game-design-fundamentals/references/motivation.md` |
| Mastery curve | How player skill grows with practice and keeps having room | `game-design-fundamentals/references/motivation.md` |
| Difficulty curve / pacing | Challenge over time: rises, rests and peaks | `game-design-fundamentals/references/motivation.md` |
| Rubber-banding (difficulty) | Helping trailing opponents or slowing leaders to keep contests close | `game-design-fundamentals/references/motivation.md` |
| Risk vs reward | Safe small payout against dangerous large one, similar expected value | `game-design-fundamentals/references/motivation.md` |
| Meaningful choice | Decision with several live options, known and visibly consequential | `game-design-fundamentals/references/motivation.md` |
| Player agency | Feeling that your chosen actions change the world | `game-design-fundamentals/references/motivation.md` |
| Player expression | Ways to show who you are through style and builds | `game-design-fundamentals/references/motivation.md` |
| Sandbox / toybox | Toys and systems that are fun before any goal | `game-design-fundamentals/references/motivation.md` |
| Environmental storytelling | Space itself implies what happened and who lives there | `level-design/references/world-guidance.md` |
| Ambient life | Creatures and motion that act without the player | `level-design/references/world-guidance.md` |
| Points of interest density | How many places worth visiting sit per area | `level-design/references/world-guidance.md` |
| Weenies / landmarks | Tall distinct objects that pull players and orient them | `level-design/references/world-guidance.md` |
| Golden path | The intended main route from start to finish | `level-design/references/world-guidance.md` |
| Breadcrumbing | Chain of small cues leading the eye step by step | `level-design/references/world-guidance.md` |
| Onboarding / FTUE | First-time experience from launch to first fun and goal | `game-design-fundamentals/references/motivation.md` |
| Teach by doing | Learn a mechanic by using it safely, not reading | `level-design/references/world-guidance.md` |
| Diegetic UI | Information shown inside the game world and fiction | `level-design/references/world-guidance.md` |
| Social presence | Sense that real others are here and notice you | `game-design-fundamentals/references/motivation.md` |
| Collections / completionism | Sets with visible gaps the player wants to fill | `game-design-fundamentals/references/motivation.md` |
| Daily rhythm / day-night routines | World and habits repeating on a clock with NPC schedules | `game-design-fundamentals/references/motivation.md` |
| Photo mode | Free camera and filters to save pictures of the game | `game-design-fundamentals/references/motivation.md` |
| Replayability | Reasons to play again that change the decisions | `game-design-fundamentals/references/motivation.md` |

## Responsiveness

| Term | Meaning | Where |
|---|---|---|
| Perceived latency | Delay the player feels, not only the measured one | `ui-ux-game/references/responsiveness.md` |
| Optimistic UI | Show the result before the server confirms, roll back if refused | `ui-ux-game/references/responsiveness.md` |
| Graceful degradation | Keep what works when a part fails | `ui-ux-game/references/responsiveness.md` |
| Progressive enhancement | Baseline for all, extras where the device supports them | `ui-ux-game/references/responsiveness.md` |
| Skeleton screens / placeholders | Final layout or stand-in shown until content arrives | `ui-ux-game/references/responsiveness.md` |
| Instant feedback | Answer the input in the same frame | `ui-ux-game/references/responsiveness.md` |
| Debounce / throttle | Act after input stops, or at most once per interval | `ui-ux-game/references/responsiveness.md` |
| Prefetching | Load likely next content before it is asked for | `ui-ux-game/references/responsiveness.md` |
| Loading masking | Hide a load inside a corridor, elevator or fade | `ui-ux-game/references/responsiveness.md` |

## Interface

| Term | Meaning | Where |
|---|---|---|
| Progressive disclosure | Show few options first, the rest on request | `ui-ux-game/references/interface-principles.md` |
| Information scent | How well a label predicts what is behind it | `ui-ux-game/references/interface-principles.md` |
| Visual hierarchy | Eye reads elements in order of importance | `ui-ux-game/references/interface-principles.md` |
| Gestalt principles | People group what is close, alike or enclosed | `ui-ux-game/references/interface-principles.md` |
| Fitts's law | Farther or smaller targets take longer to reach | `ui-ux-game/references/interface-principles.md` |
| Hick's law | More equal choices take longer to pick from | `ui-ux-game/references/interface-principles.md` |
| Recognition over recall | Let players see options instead of remembering them | `ui-ux-game/references/interface-principles.md` |
| Consistency / standards | Same action looks and behaves the same everywhere | `ui-ux-game/references/interface-principles.md` |
| Mental model | What the player believes about how the system works | `ui-ux-game/references/interface-principles.md` |
| Wayfinding | Knowing where you are and how to get there | `ui-ux-game/references/interface-principles.md` |
| Minimap / compass | Small map or bearing strip for places out of view | `ui-ux-game/references/interface-principles.md` |
| Waypoints / markers | Pins showing a target on screen or map | `ui-ux-game/references/interface-principles.md` |
| Contextual prompts | Action hints, with the glyph of the active device | `ui-ux-game/references/interface-principles.md` |
| Focus states / controller navigation | Visible selection moved by D-pad, stick or keys | `ui-ux-game/references/interface-principles.md` |
| Legibility at distance | Text readable on handheld and TV screens | `ui-ux-game/references/interface-principles.md` |
| Safe area / overscan | Screen region free of notches and cropped edges | `ui-ux-game/references/interface-principles.md` |
| Accessibility | Options so players with different abilities can play | `ui-ux-game/references/interface-principles.md` |
| Localization | Interface works in every shipped language | `ui-ux-game/references/interface-principles.md` |

## Multiplayer and netcode

| Term | Meaning | Where |
|---|---|---|
| Client-side prediction | Client applies its own input before the server answers | `game-state-sync/references/netcode-terms.md` |
| Server reconciliation | Restart from server state and replay unacknowledged inputs | `game-state-sync/references/netcode-terms.md` |
| Rubber-banding (network) | Player is pulled back to the server position | `game-state-sync/references/netcode-terms.md` |
| Entity interpolation | Draw remote entities in the past between two snapshots | `game-state-sync/references/netcode-terms.md` |
| Extrapolation / dead reckoning | Guess position forward from last velocity until the next update | `game-state-sync/references/netcode-terms.md` |
| Lag compensation / rewind | Server tests hits against the world the shooter saw | `game-state-sync/references/netcode-terms.md` |
| Rollback netcode | Predict peers' inputs, then reload and re-simulate when wrong | `game-state-sync/references/netcode-terms.md` |
| Authoritative server | Only the server changes game state; clients send inputs | `game-state-sync/references/netcode-terms.md` |
| Tick rate | Simulation steps or snapshots per second | `game-state-sync/references/netcode-terms.md` |
| Snapshot compression / delta encoding | Send only changes, quantized and bit packed | `game-state-sync/references/netcode-terms.md` |
| Interest management / relevancy | Each client receives only what it can perceive or needs | `game-state-sync/references/netcode-terms.md` |
| Jitter buffer | Short queue that turns uneven packet arrival into even playback | `game-state-sync/references/netcode-terms.md` |
| Clock synchronization | Client estimate of the server tick from ping samples | `game-state-sync/references/netcode-terms.md` |
| Input-to-photon latency | Time from a press to the first changed pixel | `game-state-sync/references/netcode-terms.md` |
| Bandwidth budget | Byte ceiling per client and the server egress it implies | `game-state-sync/references/netcode-terms.md` |
| Cheat resistance | How little a modified client can gain | `game-state-sync/references/netcode-terms.md` |

## Systems correctness

| Term | Meaning | Where |
|---|---|---|
| Systems correctness | The game follows its rules in every state players can reach | `game-testing/references/simulation-tests.md` |
| Liveness | Something good eventually happens; no permanently stuck state | `game-backend-architecture/references/correctness.md` |
| Deadlock freedom | No set of operations waits on each other forever | `game-backend-architecture/references/correctness.md` |
| Livelock | Everyone keeps acting and nobody advances | `game-backend-architecture/references/correctness.md` |
| Starvation | The system advances but one participant never gets a turn | `game-backend-architecture/references/correctness.md` |
| Race conditions | Result depends on which concurrent operation runs first | `game-backend-architecture/references/correctness.md` |
| Linearizability | Each operation appears instant and later readers see it | `game-backend-architecture/references/correctness.md` |
| Serializability | Concurrent transactions end as if run one at a time | `game-backend-architecture/references/correctness.md` |
| Eventual consistency | Copies differ for a while and agree once writes stop | `game-backend-architecture/references/correctness.md` |
| Idempotency | Doing it twice has the effect of doing it once | `game-backend-architecture/references/correctness.md` |
| Atomicity | All parts of a change happen, or none | `game-backend-architecture/references/correctness.md` |
| Determinism | Same state and inputs in order give the same result | `game-state-sync/references/netcode-terms.md` |
| Fixed timestep | Simulation advances in equal steps regardless of frame rate | `game-state-sync/references/netcode-terms.md` |
| Floating-point determinism | Whether float math is bit-identical across machines | `game-state-sync/references/netcode-terms.md` |
| Large-world coordinates / origin rebasing | Keep coordinates near zero so far objects do not shake | `game-state-sync/references/netcode-terms.md` |
| Invariants | Statements that must hold after every step, whatever the input | `game-testing/references/simulation-tests.md` |
| Vacuously true | A check that passes because it never ran on a real case | `game-testing/references/simulation-tests.md` |
| Fuzzing | Random or broken input thrown at a system to find failures | `game-testing/references/simulation-tests.md` |
| Property-based testing | State a rule, generate many inputs, shrink any failure to a small one | `game-testing/references/simulation-tests.md` |
| Golden / snapshot tests | Compare a known run with its stored output to spot changed behaviour | `game-testing/references/simulation-tests.md` |
| Regression gates | CI checks that block a merge when a measured thing gets worse | `game-testing/references/simulation-tests.md` |

## Performance

| Term | Meaning | Where |
|---|---|---|
| Frame budget | Milliseconds one frame may take: 1000 divided by the target rate | `game-performance/references/measure.md` |
| Frame pacing | How evenly frames reach the screen | `game-performance/references/measure.md` |
| Percentile frame times | Frame time that p95 or p99 of frames stay under, and 1% low | `game-performance/references/measure.md` |
| Hitches / stutter | Single frames or short bursts far slower than their neighbours | `game-performance/references/measure.md` |
| CPU-bound vs GPU-bound | Which processor finishes last and sets the frame time | `game-performance/references/measure.md` |
| Bandwidth-bound / fill-rate-bound | GPU limited by pixel writes or by texture and target traffic | `game-performance/references/measure.md` |
| Draw calls | Separate draw commands the CPU sends to the GPU each frame | `game-performance/references/gpu.md` |
| State changes | Switching shader, texture, blend or target between draws | `game-performance/references/gpu.md` |
| Instancing / batching | Drawing many copies or merged meshes in fewer calls | `game-performance/references/gpu.md` |
| GPU-driven rendering | GPU culls and writes its own draw arguments in compute | `game-performance/references/gpu.md` |
| Indirect draws | Draws whose counts come from a GPU buffer | `game-performance/references/gpu.md` |
| LOD | Cheaper mesh versions used as objects get smaller on screen | `game-performance/references/scene-scale.md` |
| HLOD | One cheap combined mesh replaces a distant group of objects | `game-performance/references/scene-scale.md` |
| Impostors | Flat quads with pre-rendered views standing in for far models | `game-performance/references/scene-scale.md` |
| Culling | Skipping what cannot show: frustum, backface, occlusion, distance | `game-performance/references/scene-scale.md` |
| Hierarchical Z-buffer | Depth mip chain that tests an object for occlusion cheaply | `game-performance/references/scene-scale.md` |
| Streaming | Loading and freeing world parts while the game runs | `game-performance/references/scene-scale.md` |
| Asset compression | Smaller downloads and textures that stay compressed on the GPU | `game-performance/references/scene-scale.md` |
| Shader precompilation / pipeline cache | Compiling shaders and pipelines before first draw to avoid stalls | `game-performance/references/gpu.md` |
| Shader permutations | Compiled versions of a shader, one per feature combination | `game-performance/references/gpu.md` |
| Register pressure / occupancy | Registers per shader limit how many threads hide memory waits | `game-performance/references/gpu.md` |
| Async compute | Compute on a second GPU queue overlapping graphics work | `game-performance/references/gpu.md` |
| Time slicing / amortization | Spreading a large job over many frames under a budget | `game-performance/references/cpu-and-memory.md` |
| Job system / multithreading | Running work on other cores through workers or jobs | `game-performance/references/cpu-and-memory.md` |
| Data-oriented design / cache locality | Laying data out the way hot loops read it | `game-performance/references/cpu-and-memory.md` |
| Memory pools / allocation-free frames | Reusing objects so frames create no garbage | `game-performance/references/cpu-and-memory.md` |
| Dynamic resolution / upscaling | Rendering smaller as load rises, then scaling up to the screen | `game-performance/references/gpu.md` |
| Variable rate shading | One shading result for a block of pixels, edges kept sharp | `game-performance/references/gpu.md` |
| Profiling / GPU timers | Tools that show where CPU and GPU time goes | `game-performance/references/measure.md` |
| Overdraw | The same pixel shaded several times | `game-performance/references/gpu.md` |
| Thermal throttling | Device lowers clocks to shed heat, so frames slow later | `game-performance/references/measure.md` |

## Light

| Term | Meaning | Where |
|---|---|---|
| PBR | Materials from base colour, roughness, metalness that hold under any light | `game-rendering/references/lighting.md` |
| Linear colour space | Light math on linear values; colour textures and screen in sRGB | `game-rendering/references/lighting.md` |
| HDR rendering | Frame keeps values above 1 until tone mapping | `game-rendering/references/lighting.md` |
| Global illumination | Bounced light filling shadows and bleeding colour | `game-rendering/references/lighting.md` |
| Multi-bounce GI | Indirect light bouncing more than once, brightening interiors | `game-rendering/references/lighting.md` |
| Path tracing | Averaging many random light paths per pixel; the lighting reference | `game-rendering/references/lighting.md` |
| Ray tracing | Casting rays against the scene for visibility, reflections, bounces | `game-rendering/references/lighting.md` |
| BVH / BLAS / TLAS | Box trees that let rays skip most triangles and instances | `game-rendering/references/lighting.md` |
| Radiance / irradiance cache | Incoming light stored at points and reused instead of traced | `game-rendering/references/lighting.md` |
| DDGI | Per-frame ray-traced probe grid with depth to limit leaks | `game-rendering/references/lighting.md` |
| Surfels | Surface discs that cache indirect light and follow the camera | `game-rendering/references/lighting.md` |
| Voxel GI | Cone tracing a voxelised scene to gather bounce light | `game-rendering/references/lighting.md` |
| SSGI | Bounce light estimated from what is already on screen | `game-rendering/references/lighting.md` |
| ReSTIR | Reusing good light samples across pixels and frames | `game-rendering/references/lighting.md` |
| Importance sampling | Sending more random rays where they matter, weighted by probability | `game-rendering/references/lighting.md` |
| Next-event estimation | Sampling a light directly at each path vertex | `game-rendering/references/lighting.md` |
| Russian roulette | Ending weak paths at random while boosting survivors | `game-rendering/references/lighting.md` |
| Light probes / reflection probes | Stored light at points: diffuse for movers, cubemaps for specular | `game-rendering/references/lighting.md` |
| Image-based lighting | An HDR surroundings image lights the scene and reflections | `game-rendering/references/lighting.md` |
| Area lights | Light from a surface, with shaped soft highlights | `game-rendering/references/lighting.md` |
| Photometric lights / IES | Lamps in real units with a fixture beam profile | `game-rendering/references/lighting.md` |
| Light clustering / tiled | Each screen cell shades only the lights reaching it | `game-rendering/references/lighting.md` |
| Emissive surfaces | Glowing materials that light nothing unless baked or paired | `game-rendering/references/lighting.md` |
| Caustics | Bright patterns where water or glass focuses light | `game-rendering/references/lighting.md` |
| Physically based sun and sky intensity | Sun, sky and lamps set in real lux and lumen ratios | `game-rendering/references/lighting.md` |

## Shadows and occlusion

| Term | Meaning | Where |
|---|---|---|
| Shadow maps | Depth rendered from the light, compared per pixel | `game-rendering/references/shadows-and-ao.md` |
| Cascaded shadow maps | Several shadow maps by distance, sharp near and present far | `game-rendering/references/shadows-and-ao.md` |
| Virtual shadow maps | One huge paged shadow map, cached; Unreal only | `game-rendering/references/shadows-and-ao.md` |
| Ray-traced shadows | Rays toward the light give contact-hardening shadows | `game-rendering/references/shadows-and-ao.md` |
| PCF / PCSS | Averaged depth tests soften edges; PCSS widens with distance | `game-rendering/references/shadows-and-ao.md` |
| Contact shadows | Short screen-space marches filling the gap under objects | `game-rendering/references/shadows-and-ao.md` |
| Shadow bias / acne / peter-panning | Depth offset: too little stripes, too much floating shadows | `game-rendering/references/shadows-and-ao.md` |
| Ambient occlusion | Darkening creases where indirect light barely reaches | `game-rendering/references/shadows-and-ao.md` |
| Specular occlusion | Dimming reflections where the sky cannot reach | `game-rendering/references/shadows-and-ao.md` |
| Bent normals | Average open direction, used to pick ambient and reflection | `game-rendering/references/shadows-and-ao.md` |
| Capsule shadows | Soft character shadow computed from a few capsules | `game-rendering/references/shadows-and-ao.md` |

## Materials and surfaces

| Term | Meaning | Where |
|---|---|---|
| BRDF | Function for how much light a surface sends toward the eye | `game-rendering/references/materials.md` |
| GGX / microfacet | Surface as tiny mirrors; GGX shapes highlights with a long tail | `game-rendering/references/materials.md` |
| Multi-scatter / energy compensation | Adds back light lost between microfacets so rough metals stay bright | `game-rendering/references/materials.md` |
| Clear coat | Second glossy layer over a base material, like car paint | `game-rendering/references/materials.md` |
| Sheen | Soft grazing-angle glow of cloth fibres | `game-rendering/references/materials.md` |
| Anisotropy | Highlights stretched along grooves or strands | `game-rendering/references/materials.md` |
| Subsurface scattering | Light entering a surface and leaving nearby, softening skin and wax | `game-rendering/references/materials.md` |
| Translucency / transmission | Light passing through a surface, blurred or clear | `game-rendering/references/materials.md` |
| Thin-film interference | View-dependent color from a very thin layer | `game-rendering/references/materials.md` |
| Fresnel | Reflections grow stronger at grazing angles | `game-rendering/references/materials.md` |
| Roughness / metalness workflow | Two maps for reflection sharpness and metal or non-metal | `game-rendering/references/materials.md` |
| Normal mapping | Texture that bends normals so flat polygons light like detail | `game-rendering/references/materials.md` |
| Parallax occlusion mapping | Ray march through a height map so bumps shift and occlude | `game-rendering/references/materials.md` |
| Displacement / tessellation | Moving real vertices by height, with extra vertices made on GPU | `game-rendering/references/materials.md` |
| Detail maps | Small repeating maps layered for close-up grain | `game-rendering/references/materials.md` |
| Triplanar mapping | Textures projected on three axes, blended by normal, without UVs | `game-rendering/references/materials.md` |
| Texture bombing / anti-tiling | Random offsets or rotations that hide texture repetition | `game-rendering/references/materials.md` |
| Decals | Textures projected onto existing surfaces | `game-rendering/references/materials.md` |
| Weathering / wear masks | Masks placing chips, dirt and rust where they would form | `game-rendering/references/materials.md` |
| Wetness / puddles | Darker, shinier surfaces with flat water in low spots | `game-rendering/references/materials.md` |
| Snow / dust accumulation | Layer that settles on up-facing surfaces | `game-rendering/references/materials.md` |
| Texel density | Texture pixels per metre of surface | `game-rendering/references/materials.md` |
| Virtual texturing | Stream only the visible tiles of huge textures | `game-rendering/references/materials.md` |
| Scanned / photogrammetry | Materials and models rebuilt from photos of real objects | `game-rendering/references/materials.md` |
| Material layering / blending | Mix whole materials by mask or height | `game-rendering/references/materials.md` |

## Reflections

| Term | Meaning | Where |
|---|---|---|
| SSR | Reflections marched through the depth buffer, on-screen only | `game-rendering/references/reflections.md` |
| Ray-traced reflections | Reflection rays against the real scene, including off-screen | `game-rendering/references/reflections.md` |
| Planar reflections | Rendering the scene again from a mirrored camera | `game-rendering/references/reflections.md` |
| Reflection probes / box projection | Captured cubemap, corrected so reflections match room walls | `game-rendering/references/reflections.md` |
| Glossy reflections | Blurred reflections from rough surfaces | `game-rendering/references/reflections.md` |
| Hybrid reflections | Per-pixel fallback from screen space to probe to sky | `game-rendering/references/reflections.md` |

## Sky, air and water

| Term | Meaning | Where |
|---|---|---|
| Atmospheric scattering | Air scattering sunlight gives the sky its colours | `game-rendering/references/sky-air-water.md` |
| Aerial perspective | Distance washes objects toward the colour of the air | `game-rendering/references/sky-air-water.md` |
| Volumetric fog / froxels | Lit 3D fog computed in camera-fitted grid cells | `game-rendering/references/sky-air-water.md` |
| God rays / light shafts | Visible beams where objects partly block light in haze | `game-rendering/references/sky-air-water.md` |
| Volumetric clouds | Clouds with thickness, ray marched and lit by the sun | `game-rendering/references/sky-air-water.md` |
| Participating media | Volumes that absorb, scatter or emit light passing through | `game-rendering/references/sky-air-water.md` |
| Height fog | Fog whose density falls with altitude | `game-rendering/references/sky-air-water.md` |
| Rain | Falling streaks, splashes, ripples and wet surfaces | `game-rendering/references/sky-air-water.md` |
| FFT ocean | Ocean surface built from a wave spectrum by inverse Fourier transform | `game-rendering/references/sky-air-water.md` |
| Foam / whitecaps | White water at breaking crests, wakes and obstacles | `game-rendering/references/sky-air-water.md` |
| Shoreline wetness | Darker shinier band where water just touched land | `game-rendering/references/sky-air-water.md` |
| Underwater scattering / absorption | Water removes red first and hazes distance blue-green | `game-rendering/references/sky-air-water.md` |
| Refraction | Light bends through water or glass, shifting what is behind | `game-rendering/references/sky-air-water.md` |

## Camera and image

| Term | Meaning | Where |
|---|---|---|
| Tone mapping | Curve squeezing linear HDR light into screen range | `game-rendering/references/camera-and-post.md` |
| Exposure / eye adaptation | Brightness scale before tone mapping, adapting over time | `game-rendering/references/camera-and-post.md` |
| Colour grading / LUT | Mood colour change, stored as a lookup cube | `game-rendering/references/camera-and-post.md` |
| White balance | Temperature and tint shift so whites look white | `game-rendering/references/camera-and-post.md` |
| Physical camera | Real camera settings drive exposure, focus depth and blur | `game-rendering/references/camera-and-post.md` |
| Depth of field / bokeh | Only one distance band is sharp; bokeh is blur shape | `game-rendering/references/camera-and-post.md` |
| Motion blur | Smearing along motion, like an open shutter | `game-rendering/references/camera-and-post.md` |
| Bloom / glare | Light bleeding around very bright pixels | `game-rendering/references/camera-and-post.md` |
| Lens flare | Ghosts and streaks from light bouncing inside a lens | `game-rendering/references/camera-and-post.md` |
| Chromatic aberration | Colour fringes near frame edges | `game-rendering/references/camera-and-post.md` |
| Vignetting | Darker frame corners | `game-rendering/references/camera-and-post.md` |
| Film grain / sensor noise | Animated fine noise like film or high ISO | `game-rendering/references/camera-and-post.md` |
| Lens distortion | Straight lines bend outward or inward | `game-rendering/references/camera-and-post.md` |
| Halation | Red-orange film glow around strong highlights | `game-rendering/references/camera-and-post.md` |
| Image stability | Picture holds still when nothing should change | `game-rendering/references/anti-aliasing.md` |
| TAA | Jittered frames blended with reprojected history | `game-rendering/references/anti-aliasing.md` |
| TAAU / temporal upscaling | Temporal AA that rebuilds full resolution from lower | `game-rendering/references/anti-aliasing.md` |
| MSAA / FXAA / SMAA | Hardware edge sampling, or blur filters on finished image | `game-rendering/references/anti-aliasing.md` |
| Ghosting | Trails left by stale history behind moving things | `game-rendering/references/anti-aliasing.md` |
| Disocclusion | Newly visible pixels with no usable history | `game-rendering/references/anti-aliasing.md` |
| Motion vectors | Per-pixel offset to where a surface was last frame | `game-rendering/references/anti-aliasing.md` |
| Denoising | Cleaning noisy samples with edge-aware spatial and temporal filters | `game-rendering/references/anti-aliasing.md` |
| Specular aliasing | Sparkling highlights where a pixel covers many normals | `game-rendering/references/anti-aliasing.md` |
| Mip mapping | Pre-shrunk texture copies picked by screen size | `game-rendering/references/anti-aliasing.md` |
| Anisotropic filtering | Extra samples keep slanted surfaces sharp | `game-rendering/references/anti-aliasing.md` |
| Temporal stability / flicker | Changes between frames with no real cause | `game-rendering/references/anti-aliasing.md` |
| Blue noise / dithering | Tiny clump-free noise hides banding steps | `game-rendering/references/anti-aliasing.md` |

## Geometry and detail

| Term | Meaning | Where |
|---|---|---|
| Virtualized geometry / meshlets | Mesh cut into small clusters, culled and LOD-swapped on the GPU | `game-rendering/references/geometry.md` |
| Mesh shaders | GPU stage where your code emits triangle batches | `game-rendering/references/geometry.md` |
| Alpha to coverage | Alpha becomes MSAA sample coverage to smooth cut-out edges | `game-rendering/references/geometry.md` |
| Alpha testing vs alpha blending | Discard pixels by threshold, or mix them with the background | `game-rendering/references/geometry.md` |
| Order-independent transparency | Blend transparent surfaces without sorting them | `game-rendering/references/geometry.md` |
| Hair and fur strands | Thin curves for hair, against cards or shells | `game-rendering/references/geometry.md` |
| Cloth simulation | Capes and flags that move with gravity, wind and collision | `game-rendering/references/geometry.md` |
| Skinning / blend shapes | Bones bend meshes; morph targets move vertices to stored poses | `game-rendering/references/geometry.md` |
| Silhouette detail | Geometry spent on the outline, which normal maps cannot change | `game-rendering/references/geometry.md` |
| Bevelled edges / edge wear | Small chamfers that catch light, often painted worn | `game-rendering/references/geometry.md` |

## Nature

| Term | Meaning | Where |
|---|---|---|
| Foliage translucency | Sunlight glowing through leaves from behind | `game-rendering/references/foliage.md` |
| Wind animation | Vertex motion of trunk, branch and leaf in three scales | `game-rendering/references/foliage.md` |
| Grass blades | Many instanced blades or clumps, thinned with distance | `game-rendering/references/foliage.md` |
| Procedural scattering | Placing many objects by seeded rules with spacing and density filters | `procedural-gen/references/natural-worlds.md` |
| Biome / ecotope rules | Data rules that decide what grows where, from climate and terrain | `procedural-gen/references/natural-worlds.md` |
| Tree growth models | Space colonization or L-systems that generate tree shapes | `procedural-gen/references/natural-worlds.md` |
| Leaf litter | Fallen leaves and twigs under canopies that ground the trees | `procedural-gen/references/natural-worlds.md` |
| Terrain blending | Hide the seam where objects meet the ground | `game-rendering/references/foliage.md` |
| Erosion / hydrology | Simulating water and gravity to carve valleys and place rivers | `procedural-gen/references/natural-worlds.md` |

## Sprites and visual effects

| Term | Meaning | Where |
|---|---|---|
| Master (sprite) | One approved picture that every later drawing copies | `game-sprites/references/master-and-prompts.md` |
| In-betweens | Drawings between two key poses, never across the blow | `game-sprites/references/painted-keys.md` |
| Contact and weight | Which foot stands and where the body leans | `game-sprites/references/painted-keys.md` |
| Loop seam | How visible the step from last frame to first is | `game-sprites/references/checks.md` |
| Foot slide | A planted foot moves over the ground while running | `game-sprites/references/checks.md` |
| Dual grid (autotile) | Tiles drawn on the corners between data cells; 16 cover every border | `game-sprites/references/tiles.md` |
| Scroll factors | Speed of each background layer against the camera | `game-sprites/references/parallax.md` |
| Air perspective (2D layers) | Far layers get paler and closer to the sky colour | `game-sprites/references/parallax.md` |
| Billboards | Flat quads that turn to face the camera | `game-sprites/references/hd2d.md` |
| Tilt-shift | Blur above and below a band, for a miniature look | `game-sprites/references/hd2d.md` |
| Flipbook with motion vectors | Animated texture whose frames blend along stored movement | `game-vfx/references/techniques.md` |
| Erosion (dissolve) | A noise threshold eats the shape away | `game-vfx/references/techniques.md` |
| Trail or ribbon | A strip drawn along the recent path of a point | `game-vfx/references/techniques.md` |
| Slash arc | A curved sheet that shows the path of a blade | `game-vfx/references/techniques.md` |
| Shockwave distortion | A ring that bends the picture behind it | `game-vfx/references/techniques.md` |
| Soft particles | Particles that fade where they meet a surface | `game-vfx/references/techniques.md` |
| Premultiplied blending | One blend mode that can both cover and glow | `game-vfx/references/techniques.md` |
| Hit flash | The struck body turns solid white for a moment | `game-vfx/references/techniques.md` |
| Budget (effects) | A cap on effects by priority when a fight gets crowded | `game-vfx/references/multiplayer.md` |

## Audio

| Term | Meaning | Where |
|---|---|---|
| Spatial audio / HRTF | Placing sound in 3D; HRTF imitates ears for headphone direction | `elevenlabs-sound-music/references/spatial-and-mix.md` |
| Occlusion / obstruction | Muffling sound when walls or objects block its path | `elevenlabs-sound-music/references/spatial-and-mix.md` |
| Reverb zones / convolution | Room echo chosen by area, often from recorded impulse responses | `elevenlabs-sound-music/references/spatial-and-mix.md` |
| Doppler effect | Pitch rises when approaching and falls when moving away | `elevenlabs-sound-music/references/spatial-and-mix.md` |
| Ambience beds | Quiet looping background for a place, with random one-shots | `elevenlabs-sound-music/references/spatial-and-mix.md` |
| Randomized variation | Varying take, pitch and volume so repeats do not sound copied | `elevenlabs-sound-music/references/spatial-and-mix.md` |
| Audio LOD | Cheaper audio processing for distant or unimportant sounds | `elevenlabs-sound-music/references/spatial-and-mix.md` |
| Adaptive / dynamic music | Music that changes with game state by sections or layered stems | `elevenlabs-sound-music/references/spatial-and-mix.md` |
| Sound priority / voice limiting | Capping simultaneous sounds and choosing which ones give way | `elevenlabs-sound-music/references/spatial-and-mix.md` |

## Production and quality

| Term | Meaning | Where |
|---|---|---|
| Kill switches / feature flags | Run-time values that turn a feature on, gradually or off, without deploying | `ci-cd-game/references/feature-flags.md` |
| A/B captures | Two captures of one moment that differ only by the change | `game-testing/references/visual-tests.md` |
| Blind review | Judging captures without knowing which one is new | `game-testing/references/visual-tests.md` |
| Reference matching | Working toward a chosen target picture and measuring the gap | `game-testing/references/visual-tests.md` |
| Look development | Tuning assets and materials in a fixed neutral lighting scene | `game-testing/references/visual-tests.md` |
| Telemetry / heatmaps | Events the game reports, counted per map cell to show hot spots | `gameplay-analytics/references/heatmaps.md` |
| Playtesting | Watching a person play to learn what they do and understand | `game-testing/references/visual-tests.md` |
| Crash reporting | Client sends unhandled failures with stack, build and recent context | `monitoring-game-ops/references/crash-reporting.md` |
| Bisecting regressions | Binary search through commits for the first one that broke something | `game-testing/references/visual-tests.md` |
| Visual regression testing | Automatic comparison of a new screenshot with an approved one | `game-testing/references/visual-tests.md` |
