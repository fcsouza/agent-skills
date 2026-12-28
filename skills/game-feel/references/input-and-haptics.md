# Input shaping and haptics

Read when sticks, mouse look, touch or controller rumble are involved. Pure functions are in `boilerplate/input-curves.ts`. Raw input reading and the frame loop: `game-client`.

| Complaint | Term |
|---|---|
| Character drifts with hands off the stick | Input dead zones / response curves |
| Cannot make small adjustments | Input dead zones / response curves, Turn rate / sensitivity curves |
| Turning is too slow or twitchy | Turn rate / sensitivity curves |
| Gamepad players cannot hit anything | Aim assist / magnetism |
| No physical feedback | Haptics / rumble, Adaptive triggers |

## Sticks and aim

### Input dead zones / response curves
What: a dead zone ignores small stick noise; a response curve remaps how far maps to how much.
Apply: use a radial dead zone on the vector length and rescale from the edge to 1, so there is no jump. A per-axis (axial) zone snaps diagonals to the axes; use it only for menus or 4-way movement. Then apply a power curve to the length (1 linear, 1.5 to 2.5 for aim). Start inner 0.1 to 0.2 and outer 0.95 (starting values); offer a setting. Web `Gamepad.axes` needs your own code. Godot: `Input.get_vector` has a circular, rescaled dead zone. Unity Input System: `StickDeadzone` processor (radial) or `AxisDeadzone`.
Best on: every analog stick and virtual joystick. Not mouse movement, which needs neither.
Check: resting stick gives exactly zero; a slow sweep has no step at the inner edge; diagonals reach length 1.

### Turn rate / sensitivity curves
What: how fast the view or character turns for a given input, including limits.
Apply: stick: `degrees per second = curve(stick) * maxRate`, separate yaw and pitch, optionally ramping up after the stick is held at full. Mouse: radians per count, never multiplied by frame delta; `canvas.requestPointerLock({ unadjustedMovement: true })` turns off OS acceleration where supported. Characters and turrets: clamp with `turnTowards`. A turn cap that affects aim or hits must run on the server.
Best on: shooters, driving, third-person cameras. Expose sensitivity and invert-Y settings.
Check: a full-stick 360° takes the configured time at 30 and 144 fps.

### Aim assist / magnetism
What: the game helps the aim: slowing the reticle over a target (friction), pulling it along (adhesion), or bending shots towards a target (bullet magnetism).
Apply: gamepad and touch only by default. Start with friction: scale look speed by 0.5 to 0.7 inside a cone around a visible target (starting value). Magnetism widens the hit cone instead of moving the view. A CHI 2014 study found bullet magnetism and area cursor held up best in game-like tests. Multiplayer: the server applies or verifies it from its own state, never trusts a client "hit"; publish who gets it, and consider matching by input device. Assist code on the client is what aimbots imitate: see `game-anti-cheat`.
Best on: console and mobile shooters, single-player. Skip for mouse players in competitive modes.
Check: with no target, input is unchanged; no assist through walls.

## Haptics

Always give a haptics toggle or strength slider, and never carry information by vibration alone.

### Haptics / rumble
What: vibration in the controller or phone as feedback.
Apply: web gamepad: `pad.vibrationActuator?.playEffect('dual-rumble', { duration: 120, strongMagnitude: 0.6, weakMagnitude: 0.3 })`. It is not in Firefox; check for it. Web phone: `navigator.vibrate?.(30)` needs a prior user gesture, is absent in Safari including iOS, and Firefox removed it in 129. Godot: `Input.start_joy_vibration(device, weak, strong, seconds)` and `Input.vibrate_handheld(ms)` (Android needs the `VIBRATE` permission). Unity: `Gamepad.current?.SetMotorSpeeds(low, high)`, then set back to zero yourself. Short pulses for hits, low rumble for engines (starting values).
Best on: gamepad action and driving, mobile confirms. Constant rumble numbs and drains battery.
Check: test on real hardware; pause, focus loss and disconnect must stop motors.

### Adaptive triggers
What: the DualSense's triggers can resist or vibrate under program control. Xbox impulse triggers only vibrate.
Apply: browsers expose no resistance. Chromium-based browsers may support `playEffect('trigger-rumble', { leftTrigger, rightTrigger, duration })`; check `vibrationActuator.effects`. Godot 4.8's `Input` has no trigger method. Unity's `DualSenseGamepadHID` (Input System 1.20) lists motors and light bar, no trigger effect. On Steam, `ISteamInput::SetDualSenseTriggerEffect` provides it to native builds; consoles use the platform SDK. Do not ship WebHID hacks as a feature.
Best on: native PC or PS5 builds with weapons or vehicles. Skip for browser games.
Check: the game plays the same with triggers absent.
