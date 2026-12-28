---
name: game-feel
description: >-
  Covers how a game responds under the player's hands: jump and movement curves, forgiveness windows (coyote time, input buffering), hitstop, screen shake, camera follow, animation cancelling and IK, dead zones, aim assist and haptics, with tick-counted TypeScript boilerplate and notes for three.js, Phaser, Godot 4 and Unity 6. Use when controls feel laggy, floaty, stiff, slippery, weak or unfair, jumps fail at ledges, hits have no impact, the camera makes players sick, feet slide, a stick drifts, or a multiplayer game needs these effects without desync.
---

# Game feel

Feel is what happens between an input and what the player perceives. Fix it in this order, because each layer hides or amplifies the one below (this skill's rule):

1. **Response.** Something visible or audible starts within about 100 ms of input, the same way every time (`references/feel-tests.md`). Network delay on your own character is solved by prediction (`game-state-sync`), not by effects.
2. **Movement curves.** Acceleration, stopping, turning, jump arc. Test with the level removed.
3. **Forgiveness.** Accept inputs that were nearly right.
4. **Impact.** Contact reads: hitstop, camera, sound.
5. **Polish.** Squash, particles, layers, haptics.

Change one number at a time and playtest. The numbers in this skill are starting values unless a source is named in the reference file.

## Symptom to term

| Symptom | Term | Read |
|---|---|---|
| Laggy, inconsistent response | Response targets; prediction | `references/feel-tests.md`, `game-state-sync` |
| "I pressed jump!" at a ledge or on landing | Coyote time, jump buffering | `references/movement.md` |
| Attack or dodge presses get lost | Input buffering, animation cancelling | `references/movement.md`, `references/animation.md` |
| Floaty | Apex hang / gravity modulation, fast fall, acceleration curves | `references/movement.md` |
| Stiff or robotic | Acceleration and deceleration curves, easing, animation principles | `references/movement.md`, `references/animation.md` |
| Slippery | Deceleration / friction curves, air control | `references/movement.md` |
| Unfair at edges, ceilings, steps | Corner correction, ledge forgiveness, step offset, slopes | `references/movement.md` |
| Speed from a dash vanishes | Momentum preservation | `references/movement.md` |
| Hits feel weak | Hitstop, impact frame, feedback layering | `references/impact-and-camera.md` |
| Heavy things feel light | Weight / heft | `references/impact-and-camera.md` |
| Camera jerky, sickening or blind ahead | Damping, shake / trauma, look-ahead | `references/impact-and-camera.md` |
| Attacks come from nowhere | Readability / telegraphing | `references/impact-and-camera.md` |
| Feet slide, poses snap | Root motion, IK / foot planting, motion matching | `references/animation.md` |
| Stick drifts or aim is coarse | Dead zones, response and sensitivity curves | `references/input-and-haptics.md` |
| Gamepad players miss everything | Aim assist / magnetism | `references/input-and-haptics.md` |
| No physical feedback | Haptics / rumble, adaptive triggers | `references/input-and-haptics.md` |

## Feel with an authoritative server

The server owns the state. Sort each technique into one of two piles before you write it.

**Simulation** (in the shared step that the server runs and the client predicts): acceleration, jump arc, coyote time, jump and input buffers, corner correction, step and slope rules, momentum, cancel windows, any hitstop that changes what can happen.

- Count windows in ticks, inside the entity state, so prediction replays them. A window timed with `performance.now()` on the client gives jumps the server rejects, which shows as rubber-banding.
- Send inputs (stick, pressed edge, held flag) with their tick. Never send "I was in coyote time".
- Apply each input on the tick it is stamped for. A server that applies inputs on arrival judges the window on a different tick. Accept a stamp only inside a small window around the server's tick. Apply a later one on the current tick or drop it, and never rewind for a jump: a client could backdate the press (`game-anti-cheat`).
- Keep the step free of clock and randomness, as `boilerplate/platformer-motion.ts` does.

**Presentation** (client only): shake, squash, particles, sound, haptics, camera, cosmetic hitstop, IK.

- It must never pause or change the simulation or the netcode clock. Cosmetic hitstop holds the drawn pose while ticks continue, then eases back.
- Do not use `Time.timeScale`, `Engine.time_scale` or a stopped loop for hitstop in multiplayer.
- Trigger once per event. Reconciliation replays ticks, so fire effects from new events, not from inside the step.

Smoothing mispredictions and remote players is `game-state-sync`.

## Procedure

1. Record the complaint and film it at 60 fps (screen and hands). Count frames from input to first change.
2. Find the row in the table and read that file only.
3. Expose the numbers in one config object, in human units: jump height, time to apex, window seconds. Derive gravity and ticks from them.
4. Add a debug overlay: state, `grounded`, window counters, probes, stick vector.
5. Playtest with a fresh player. Judge what they perceive, not the graph.
6. Add an accessibility setting for shake, flashes and vibration (`ui-ux-game`).

## Pitfalls

- Polish before response: effects on a late input make it feel later.
- Per-frame constants (`v *= 0.9`, `lerp(a, b, 0.1)`): behaviour changes with refresh rate.
- Forgiveness on the client only: the server corrects it and the player sees a snap.
- Level gaps measured before coyote time and speed were final.
- A global pause for hitstop in a networked game.
- Shake, flashes and hitstop stacking without a cap during busy fights.
- Copying another game's numbers without its tile size, camera and tick rate.

## Files

- `references/feel-tests.md`: read when you judge whether a real-time mechanic responds well, with response-time targets and tuning checks.
- `references/movement.md`: read for jumps, run curves, forgiveness windows, steps and slopes, with the jump equations.
- `references/impact-and-camera.md`: read for hitstop, shake, camera follow, juice, weight and telegraphs, with flash and motion limits.
- `references/animation.md`: read for cancelling, easing, root motion, IK, procedural animation and ragdolls per stack.
- `references/input-and-haptics.md`: read for dead zones, sensitivity, aim assist, rumble and adaptive triggers.
- `references/sources.md`: read when you need the page behind a claim.
- `boilerplate/platformer-motion.ts`: copy when you need a deterministic 2D character step shared by server and client.
- `boilerplate/camera-feel.ts`: copy when you need trauma shake, damping, look-ahead or a camera window in any renderer.
- `boilerplate/input-curves.ts`: copy when you need stick dead zones, response curves or a turn-rate cap.

## Related skills

- `game-state-sync`: prediction, reconciliation, interpolation and lag compensation.
- `game-client`: reading input and running the frame loop in the browser.
- `game-backend-architecture`: the server tick the movement step runs in.
- `ui-ux-game`: accessibility settings and interface feedback.
- `game-anti-cheat`: validating movement and aim on the server.
- `elevenlabs-sound-music`: the sounds in each feedback layer.
- `game-godot` and `game-unity`: engine setup.
- `game-sprites` and `game-vfx`: the drawings and the effects that a hit, a jump or a landing plays.
