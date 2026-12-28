# Animation feel

Read when a character looks stiff or sliding, or animation delays control. In a server game the server decides movement and hit timing; animation follows the state.

| Need | Term |
|---|---|
| Act again without waiting | Animation cancelling |
| Motion looks mechanical | Animation principles, Easing curves |
| Objects feel rigid | Squash and stretch |
| Feet slide | Root motion, Motion matching, Inverse kinematics / foot planting |
| Terrain or targets vary | Inverse kinematics / foot planting, Procedural animation |
| Deaths and knockdowns | Ragdoll / active ragdoll |

## Stacks

| Need | three.js 0.188 / R3F | Godot 4 | Unity 6 |
|---|---|---|---|
| Play and blend | `AnimationMixer`, `AnimationAction.crossFadeTo` | `AnimationTree` | `Animator` |
| Additive layers | `AnimationUtils.makeClipAdditive` | blend tree nodes | layers and Avatar Masks |
| IK | `CCDIKSolver` addon | `TwoBoneIK3D` and other `IKModifier3D` nodes (4.6+) | Animation Rigging package, or `Animator.SetIKPosition` on humanoids |
| Ragdoll | none built in; joints in your physics engine | `PhysicalBoneSimulator3D` | Ragdoll Wizard |
| Root motion | none built in; read the root track yourself | `root_motion_track` | `applyRootMotion` |
| Motion matching | none | none built in | none in `Animator` |

2D: Phaser and PixiJS play frame sequences and tweens; skeletal 2D needs a runtime such as Spine. three.js detail: the `threejs-animation` skill if installed. Exporting clips: `game-blender`.

## Timing

### Animation cancelling
What: an action's animation can be interrupted by another action.
Apply: split each action into startup, active and recovery ticks, and list what may cancel each part (dodge cancels recovery from tick X). Store this as data the server reads; the clip only displays it. Blend out over 0.05 to 0.1 s (starting value). Three: `crossFadeTo`. Unity: `CrossFadeInFixedTime`. Godot: travel in the state machine with a short crossfade.
Best on: action and fighting games. Restrict it where commitment is the design (heavy souls-like attacks). Free cancels let players skip costs: apply cooldown and resource on start.
Check: try to cancel on the tick before and after each window.

### Animation principles
What: Disney's twelve principles; games lean most on anticipation, follow-through and overshoot.
Apply: anticipation is a wind-up before the act; follow-through lets parts keep moving after the body stops; overshoot passes the target and settles. On player actions keep anticipation to 1 to 3 frames (starting value) and spend the drama on follow-through, which costs no response time. Enemies get long anticipation, as a telegraph.
Best on: all animated characters and UI. Realistic styles use them quietly.
Check: scrub frame by frame: is there a readable pose before and after the action?

### Squash and stretch
What: a shape deforms along its motion and keeps roughly the same volume.
Apply: scale the visual only, not the collider: stretch `(1/s, s)` on take-off, squash `(s, 1/s)` on landing, `s` about 1.15 to 1.3, back in 100 to 150 ms (starting values). Pivot at the feet. Phaser and PixiJS: tween `scaleX`, `scaleY`. 3D: scale a child node or bones, not the physics body.
Best on: cartoon and abstract art. Skip rigid or realistic objects and pixel art, where non-integer scale shimmers.
Check: collision debug draw stays unchanged while the sprite deforms.

### Easing curves
What: a function mapping time 0..1 to progress, so motion starts or ends gently.
Apply: ease-out for things answering input (fast start), ease-in for exits, back or spring for overshoot; avoid ease-in on anything the player is waiting for. Phaser: tween `ease`. Godot: `Tween` `TransitionType` and `EaseType`. Unity: `AnimationCurve`. Plain TypeScript: `1 - (1 - t) ** 3` is ease-out cubic; shapes at easings.net.
Best on: UI, pickups, camera moves, telegraphs. Not for following a moving target: use damping (`impact-and-camera.md`).
Check: graph it; progress ends at exactly 1.

## Bodies

### Root motion
What: the displacement comes from the animation's root bone, not from code.
Apply: Unity: `Animator.applyRootMotion`. Godot: set `root_motion_track`, then feed `get_root_motion_position()` into velocity. For a server game, do not let clips move authoritative bodies: bake each clip's root curve into a table (offset per tick) that server and client both read, or keep clips in place and match playback speed to velocity.
Best on: heavy melee, vaults, takedowns, where feet must not slide. Poor for responsive locomotion, which needs code-driven speed.
Check: server position and drawn feet agree at the end of the clip.

### Motion matching
What: each moment, search a large mocap database for the frame that best fits the current pose and the desired trajectory (Clavet, GDC 2016).
Apply: it needs hours of clean mocap, a feature database and a search every few frames. None of this pack's engines ships it: Unity's Kinematica stayed a preview (0.8.0-preview, 2020), and Unreal offers it as Pose Search. In this stack, use blend spaces by speed and direction, plus start, stop and turn clips and foot IK.
Best on: realistic third-person humans with a mocap budget. Skip for browser games, stylised art and small teams.
Check: (for the fallback) no foot slide across the speed range.

### Inverse kinematics / foot planting
What: solve joint angles so a hand or foot reaches a target; planting locks a foot on the ground during stance.
Apply: after the clip is applied, raycast under each foot, move the IK target to the hit, lower the hips by the larger gap, align the foot to the normal. Mark stance phases in the clip and blend IK weight in and out. Godot 4.6+: `TwoBoneIK3D` with a pole target; `SkeletonIK3D` is deprecated. three.js: `new CCDIKSolver(skinnedMesh, iks)` then `update()` after the mixer. Unity: Two Bone IK constraint with target and hint. Run it on the client only; hit tests use simple server capsules.
Best on: uneven 3D ground, reaching for props, aiming. Skip for far or crowded characters: it costs per character.
Check: stand on stairs; no floating or clipped feet, no knee popping.

### Procedural animation
What: poses computed by code from state, not played from clips.
Apply: lean from acceleration, head look-at, recoil as a spring, tails and antennae as damped chains, spider legs stepping when a foot target drifts too far. Layer on top of clips. Godot: `SkeletonModifier3D`, `LookAtModifier3D`, `SpringBoneSimulator3D`. Unity: Animation Rigging constraints. three.js: rotate bones after `mixer.update()`.
Best on: many body shapes, creatures, variation without new clips. Skip where an exact authored pose matters, such as attack tells.
Check: stop abruptly and turn fast; chains settle without jitter at low frame rate.

### Ragdoll / active ragdoll
What: a skeleton driven by physics bodies and joints; an active ragdoll also drives joints towards an animated pose.
Apply: switch on death or knockdown, copy bone velocities, then let physics run. Godot: `PhysicalBoneSimulator3D.physical_bones_start_simulation()`. Unity: Ragdoll Wizard; active: `ConfigurableJoint.slerpDrive` with a target rotation. three.js: build bodies and joints in Rapier or similar and copy transforms to bones. Active ragdoll has no ready node in Godot or three.js: apply corrective torques per step. Ragdolls are not deterministic across machines: keep them cosmetic, or let the server own one root body.
Best on: deaths, comedy, physics games. Skip for controllable characters unless wobble is the game.
Check: drop on stairs; no jitter, stretching or bodies flying off. Cap live ragdolls.
