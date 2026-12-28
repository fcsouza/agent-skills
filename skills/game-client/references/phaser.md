# Phaser 4 client

Checked against `phaser` 4.3.0. Phaser's own agent skills cover the API; this file keeps only what a networked game client needs on top. Each rule names its source; full citations are in `sources.md`. "This skill's rule" marks a choice no source states.

## Vendor skills first

Phaser ships 33 agent skills in its npm package, each checked against the release it ships with (Phaser README). If it is installed, start with `node_modules/phaser/skills/phaser4-core/SKILL.md`: it holds the rules for all v4 code and says which skill to load for each task. Otherwise use https://phaser.io/oss/docs (docs.phaser.io redirects there).

## Setup under Bun

- `bun create @phaserjs/game@latest` scaffolds a project from the official templates; the docs call it the easiest way to start (Phaser docs, Installing).
- The official `template-bun` runs Vite under Bun: its scripts call `bunx --bun vite`, so Bun is the package manager and runtime, not the bundler. It pins `phaser` 4.0.0 (template-bun `package.json`). Bump it to 4.3.0.
- Its default `dev` and `build` scripts first run `log.js`, which sends an HTTPS GET to an outside host; `dev-nolog` and `build-nolog` skip it (template-bun `package.json`, `log.js`). Use the `-nolog` scripts or delete `log.js`.
- This skill's rule: keep the Vite template. No Phaser source covers Bun's own bundler, and the template's static `public/` folder has no documented Bun equivalent.

## Loop and timing

- The `delta` Phaser passes to `update(time, delta)` is "a clamped and smoothed average value", in milliseconds. Smoothing is on by default (`fps.smoothStep`) (`src/core/TimeStep.js`). Never measure wall-clock time or align with the server from `delta`; use `time` or `performance.now()`. This last point is this skill's rule.
- There is no fixed step in the core loop. Arcade Physics has one: `fixedStep` defaults to true, and `World.update` runs extra steps in a `while` loop to catch up (`src/physics/arcade/World.js`).
- Hidden tab: `Game` calls `loop.pause()`, and on return resets the delta and emits `RESUME` with the pause duration (`src/core/Game.js`). `loop.pause()` only records the time; frames stop because the browser stops `requestAnimationFrame` (`src/core/TimeStep.js`). With `fps.forceSetTimeOut` they keep coming, throttled by the browser. Phaser does not resync with the server: use `watchVisibility` from `boilerplate/visibility-resync.ts` with `gate = engineDrivenLoop(loop)`. Frames run again as soon as the tab shows, before the resync ends, so the scene's `update` must skip `step()` while `gate.paused`.
- `fps.forceSetTimeOut` swaps rAF for `setTimeout` and can only be set in the game config (`src/core/TimeStep.js`).

## Scenes and cleanup

- Scene operations are queued to the next SceneManager update, not run at once (scenes skill, "Moving between Scenes").
- `pause()` stops update but still renders; `sleep()` stops both (scenes skill, "Moving between Scenes").
- Later scenes draw on top. The top scene updates first and gets input first (scenes skill, "Running Scenes together").
- Listeners on `this.events`, and on anything global (`this.game.events`, `this.scale`, `this.registry`, another scene), survive a restart. Remove each one in `this.events.once(Phaser.Scenes.Events.SHUTDOWN, ...)`, or every restart adds a duplicate (scenes skill, "Cleaning up"). Remove only your own function: `this.events.removeAllListeners()` breaks the scene (events-system skill).
- Loaded assets live in global caches shared by every scene. A second load with a key that exists is silently ignored; remove the old asset first with `this.textures.remove(key)`. Loads queued outside `preload()` wait for `this.load.start()` (loading-assets skill).
- This skill's rule: own the WebSocket and the `ClientGameLoop` outside any scene, and let scenes subscribe on `create` and unsubscribe on `shutdown`.

## Input

- Poll keys with `isDown` and `JustDown` (input skill). This polling fits a fixed tick: build the command inside `captureInput` from the key state. Phaser's `Keyboard` replaces the DOM half of `boilerplate/input-manager.ts`; keep only the parts Phaser lacks.
- `this.input.gamepad` exists only with `input: { gamepad: true }` in the config. The browser shows a pad only after a button press, and may need HTTPS (input skill, "Gamepads").

## Assets

- Queue loads in `preload()`; a loading bar listens to `this.load.on('progress', ...)` (loading-assets skill).
- Caches are global (see Scenes and cleanup). Remove what a level loaded when it ends.
- Since 4.3.0 a network failure is retried 5 times with a growing delay, so `loaderror` arrives after about 3 s, not at once; an HTTP error such as 404 still fails at once. Set `loader: { maxRetries }` in the game config to change it (loading-assets skill, "Retries, timeouts and aborting").

## Performance

- Keep draw calls to a few hundred at most. Filters and RenderTextures each cost draw calls (Phaser 4 Rendering Concepts, cheat sheet).
- `Text` uploads a new texture on every change; use `BitmapText` for numbers that change each frame, such as ping or HP (Rendering Concepts).
- The minified full build is 401 KB with gzip. `World3D` is 29 KB of that; a build from `src/phaser-no-3d.js` leaves it out (Phaser README).

## Where server-state interpolation hooks in

Phaser owns the frame through its own rAF loop. This skill's rule: never call `ClientGameLoop.start()`. In the game scene's `update(time, delta)`, call `loop.step(time)` unless `gate.paused`, read `loop.getRenderState()`, and write `x`, `y`, `rotation` on each sprite once. Remote entities read the snapshot bracket from `game-state-sync`. Pick render time from `time`, never from summed `delta`.

## Version traps (Phaser 3 code from training data)

Use the `v3-to-v4-migration` skill (`node_modules/phaser/skills/v3-to-v4-migration/SKILL.md`) if it is installed, otherwise the v4 migration guide (https://github.com/phaserjs/phaser/blob/v4.3.0/changelog/v4/4.0/MIGRATION-GUIDE.md). The traps that matter most for a networked client, from that guide:
- `roundPixels` now defaults to `false`, and only rounds axis-aligned, unscaled objects; interpolated positions render at sub-pixel values, so v3 pixel art may look soft.
- `Math.TAU` changed from PI/2 to 2*PI, and `Math.PI2` is removed: angle code shared with the server silently changes meaning.
- `Mesh` and `Plane` are removed. `World3D` (4.3.0, `this.add.world3D`, WebGL only) draws a small retro 3D scene from shapes, with no model loader, skeletal animation or physics (world3d skill). For any other 3D use the Three.js option.
- Compressed textures must be re-exported with Y flipped, because v4 uses GL orientation.

## Changed in 4.3.0 (Phaser 4.0 to 4.2 code)

From the v4.3.0 change log (https://github.com/phaserjs/phaser/blob/v4.3.0/changelog/v4/4.3/CHANGELOG-v4.3.0.md). Read its "Breaking Changes" before you upgrade a shipped game.
- Camera follow `lerp` is now the share moved per frame at 60 fps, scaled by the frame delta. Delete any delta correction you wrote around `setLerp`, or the camera is corrected twice. A value tuned on a 120 Hz screen now follows more slowly.
- `Phaser.AUTO` falls back to Canvas when the WebGL context cannot be created; it used to throw. Filters, lighting and `World3D` do nothing there: check `this.renderer.type === Phaser.WEBGL` first, or set `type: Phaser.WEBGL` to keep the error.
- With `fps.limit` set, game time ran faster than real time before 4.3.0. Arcade speeds and timers tuned under a limit may now feel slower.
- Arcade may separate several simultaneous collisions in another order, so a replay recorded on 4.2 can differ (the replay is this skill's inference).
- Matter's resting thresholds are lower, so bodies with `restitution` bounce for longer.
- `Phaser.Core.VisibilityHandler` is gone. Phaser no longer replaces `window.onblur` and `window.onfocus`, so your own handlers now survive.
- `TweenChain.remove(tween)` is now `removeTween(tween)`; `remove()` takes the chain itself out of the manager. A `Timeline` emits `COMPLETE` only after the tweens it started have finished.
- WebGL draws `Graphics` and shapes with signed distance fields, so edges, gradients and line joins look different. `render: { sdfShapes: false }` in the game config restores triangles.
