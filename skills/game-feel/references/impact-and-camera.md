# Impact and camera

Read when hits feel weak, the screen feels busy or the camera fights the player. Pure camera functions are in `boilerplate/camera-feel.ts`. Everything here is presentation except where a term says otherwise.

| Complaint | Term |
|---|---|
| Hits pass through like air | Hitstop, Feedback layering |
| The moment of contact is invisible | Impact frame |
| Explosions have no force | Screen shake / trauma |
| Cannot see what is ahead | Camera lead / look-ahead |
| Camera jerks or lags | Camera damping / smoothing |
| Feels dry, though it works | Juice |
| Heavy things move like light ones | Weight / heft |
| "I did not see it coming" | Readability / telegraphing |

## Limits for flashes and motion

- WCAG 2.3.1: nothing flashes more than three times in any one second, unless the flash is under the general and red flash thresholds. Treat saturated red with extra care. This covers impact frames, muzzle flashes and damage vignettes added together.
- WCAG 2.3.3 (level AAA): motion triggered by interaction can be turned off unless essential.
- Give a shake slider from 0 to 100% and a flash toggle. In a browser, start with shake at 0 and flashes off when `matchMedia('(prefers-reduced-motion: reduce)').matches`. Settings screen and the rest of accessibility: `ui-ux-game`.

## Impact

### Hitstop
What: attacker and target freeze for a few frames on contact.
Apply: decide which kind you need. Cosmetic: hold the two drawn poses (pause their animation and interpolation), keep the simulation and the netcode running, then ease back. Gameplay: a `hitstopTicks` field on each fighter, decremented in the shared step, as fighting games do. Never pause the world with `Time.timeScale`, `Engine.time_scale` or a stopped loop in multiplayer. Start at 2 to 4 ticks light, 8 to 12 heavy (starting values). Smash Ultimate scales it with damage: about `floor(d * 0.65 + 6)` frames before multipliers.
Several attackers: taking the longest instead of adding is not enough, because each new hit starts another stop and the victim never moves. Cap the stop per victim over a window (this skill's rule): at 60 ticks a second, for example, at most 10 frozen ticks in any 60. Three attackers hit one boar at ticks 0, 5 and 10, each asking for 6:

| Hit at tick | Asked end | Ticks added | Boar frozen until |
|---|---|---|---|
| 0 | 6 | 6 | 6 |
| 5 | 11 | 4 of 5 (cap reached) | 10 |
| 10 | 16 | 0 | 10 |

The boar stands still for 10 ticks instead of 16. The third hit still does damage, flashes and sounds. Keep the added ticks and their times in the victim's state, so the server and a replay agree.
Best on: melee and fighting games. Skip on rapid fire and in crowds, where stops read as lag.
Check: input still registers during the freeze; 30 hits a second do not stall the screen; a victim of four attackers still moves.

### Impact frame
What: one to three drawn frames that exaggerate the instant of contact: flash, silhouette, smear or a distorted pose.
Apply: on the hit event, swap the target to a white or inverted material, or draw a burst sprite, for 1 to 3 frames, then hitstop on that frame. Phaser and PixiJS: tint or filter. three.js and Godot: emissive or shader parameter. Unity: material property block.
Best on: stylised action and anime-influenced art. Skip for realistic tone, and keep within the flash limits above: no full-screen white strobes on combos.
Check: record at 60 fps and step through; the contact frame must be unmistakable as a still.

### Screen shake / trauma
What: camera jitter driven by a `trauma` value from 0 to 1.
Apply: each event adds trauma (Eiserloh suggests 0.2 or 0.5); it falls linearly; shake is `trauma²` or `trauma³`; offsets come from smooth noise, not a new random number per frame. 2D: translate and roll. 3D: rotate only, as translation reads weakly and can push the camera into walls. `addTrauma`, `decayTrauma` and `shakeOffset` implement this. Phaser's built-in `camera.shake(duration, intensity)` uses `Math.random` per frame. Unity: Cinemachine Impulse Source and Listener, or Basic Multi Channel Perlin.
Best on: explosions, landings, heavy hits. Skip in VR (tread carefully), in precision aiming, and for events that happen every second.
Check: slider at 0 gives a still screen; aim and hit tests are unaffected.

## Camera

Itay Keren's "Scroll Back" names the 2D techniques: camera window, platform snapping, forward focus, projected focus, edge snapping and more.

### Camera lead / look-ahead
What: the camera looks ahead of the character, where the player needs to see.
Apply: pick the signal: facing direction (flip the focus point on turn), velocity (`position + velocity * 0.3 s`, capped), or aim direction. Always damp the offset, and add a camera window so small steps do not move the view. Snap vertically on landing, not during each jump. Unity: Position Composer `Lookahead Time`. Godot `Camera2D`: drag margins plus `offset`.
Best on: fast side-scrollers, runners, top-down shooters. Skip on single-screen levels. Competitive games: everyone must see the same distance.
Check: run, turn repeatedly: the view must not swing each time.

### Camera damping / smoothing
What: the camera closes on its target over time instead of being glued to it.
Apply: `lerp(a, b, 0.1)` per frame runs faster at higher frame rates. Use `b + (a - b) * exp(-lambda * dt)`, or with a half-life `h`, `2^(-dt/h)` (`damp`). three.js: `MathUtils.damp(x, y, lambda, dt)`. Godot: `position_smoothing_enabled`, `position_smoothing_speed`. Unity: Cinemachine damping or `Mathf.SmoothDamp`. Phaser 4.3 and later scale the follow `lerp` by the frame delta (the value is the share moved per frame at 60 fps), so pass it as is; up to 4.2.1 it was a fixed fraction per rendered frame, so set it from delta yourself or follow with `damp`. Damp after interpolation, never on top of raw server snapshots.
Best on: third-person and side-scroll follow. Skip on first-person aim: any lag on look input feels broken.
Check: same path at 30 and 144 fps lands on the same frames.

## Feel of the whole

### Juice
What: many small responses to one action (particles, tween, sound, squash, shake) so it feels alive (Jonasson and Purho, "Juice it or lose it").
Apply: tune movement and rules first. Then list events by importance and give each a budget: common actions get small, short effects; rare ones get big ones. Pool particles and sounds.
Best on: arcade, casual, idle, card and merge games. Restraint in tactical and horror games. It costs frame time and can hide the information the player needs.
Check: play with effects off: the game must still be readable and good to control.

### Feedback layering
What: one event answered through several senses that agree: animation, visual effect, sound, camera, haptic.
Apply: a table per event with a column per channel. Fire them from one client event on the same frame. Predicted actions play at once; wait for the server before the confirm sound of a kill or reward, so you never retract it. Every channel needs a second carrier for players who mute or disable it.
Best on: hits, pickups, landings, UI confirms. Fewer layers for high-frequency events. Mixing and voice limits: `elevenlabs-sound-music`.
Check: film at 60 fps; the channels land within a frame or two of each other.

### Weight / heft
What: the sense of mass, built from timing, not from a mass value.
Apply: longer anticipation and recovery, slower acceleration and turn, lower and longer sound, camera dip and dust on landing, longer hitstop. Keep the first response immediate even when the action is slow: start the wind-up on the input tick.
Best on: large characters, heavy weapons, vehicles. Too much turns into lag; keep a fast option such as a cancel.
Check: with sound off, can a playtester rank two weapons by weight?

### Readability / telegraphing
What: players can tell what is happening and what is about to happen.
Apply: give threats a wind-up pose, a ground marker or a sound, long enough for reaction plus the dodge: start above 300 ms and add your network delay budget (starting value, tune by playtest). The server sends the attack's start tick and duration, so each client draws the same timeline and a late one can jump into it. Keep silhouettes and danger colours distinct from effects.
Best on: action, boss fights, multiplayer. Hidden-information moments (ambush) are the exception, used sparingly.
Check: ask a playtester who was hit what hit them.
