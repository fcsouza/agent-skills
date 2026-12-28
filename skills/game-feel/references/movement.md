# Movement: forgiveness, curves and collision

Read when a character moves or jumps under player control. `boilerplate/platformer-motion.ts` has the code for coyote time, jump buffer, jump cut, apex gravity, fast fall, run curves and speed above the cap. The other terms are yours to write.

| Complaint | Term |
|---|---|
| "I pressed jump and fell off the edge" | Coyote time |
| "I pressed jump as I landed and nothing happened" | Jump buffering |
| "My attack did not come out" | Input buffering |
| Slow to start, slides to a stop | Acceleration curves, Deceleration / friction curves |
| Jumps feel floaty | Apex hang / gravity modulation, Fast fall |
| One jump height for every gap | Variable jump height |
| Head clips a block and the jump dies | Corner correction |
| Misses a platform by a few pixels | Ledge forgiveness |
| Snags on small steps or slides on ramps | Step-up / step offset, Slope handling |

## Jump equations

Design with height `h` and time to apex `t`, not raw gravity. From Pittman's GDC 2016 talk:

```
g  = 2h / t^2        (rising gravity, downward)
v0 = 2h / t          (launch speed)
per tick: y += vy*dt - g*dt*dt/2;  vy -= g*dt
```

The last line is exact while gravity is constant, so height does not drift with tick rate. Prediction still has to run at the server's tick rate. To size the jump by distance: with `xh` the ground covered while rising at run speed `vx`, `t = xh / vx`.

## Forgiveness

### Coyote time
What: a jump still works for a moment after the character walks off a ledge.
Apply: while grounded set a counter to N ticks; each airborne tick subtract one; allow the jump while it is above zero; zero it on take-off. Celeste uses 0.1 s, 6 ticks at 60 Hz. Phaser: read `body.blocked.down` in your own step. Godot: `is_on_floor()`. The counter is game state, so the server runs it too.
Best on: platformers, action games, any jump pressed late under pressure. Skip in grid or turn-based movement, and where falling off is the puzzle. It makes gaps effectively wider, so size levels with it on.
Check: walk off and press on the last allowed tick (jumps) and one tick later (does not).

### Jump buffering
What: a jump pressed just before landing fires on the landing tick.
Apply: a press sets a counter; each tick subtracts one; if the character is grounded while it is above zero, jump and zero it. Start at 0.1 s (starting value, tune by playtest). Celeste requires the button still held; the boilerplate fires either way, so a released press gives a short hop.
Best on: any game with repeated jumps or bunny hops. Too long a window makes jumps the player no longer wanted.
Check: press N ticks before touchdown (jumps on landing) and N+1 ticks before (nothing).

### Input buffering
What: an action pressed while the character cannot act yet is kept and run at the first legal tick.
Apply: keep the last action press with its tick. When a state ends (recovery, landing, cooldown) or opens a cancel window, run it if it is younger than the window. Start at 100 to 150 ms (starting value, tune by playtest). One slot, newest press wins: a long queue plays stale commands. The server applies the same rule to the stamped inputs.
Best on: fighting, character action, ability rotations, dodges. Skip for costly or irreversible actions such as consuming an item.
Check: mash during a recovery; exactly one action follows, on the first free tick.

### Corner correction
What: a jump that clips a block corner by a few pixels slides past it.
Apply: when upward movement is blocked, test offsets of 1 to N pixels left and right at the next position; move to the first free one and keep vertical speed. Celeste uses N = 4 (`UpwardCornerCorrection`), and applies the same idea to dashes that clip a ledge.
Best on: tile platformers with tight ceilings. Physics engines with rounded capsules do part of this; box colliders do none. Skip where exact collision is the challenge.
Check: jump with the head overlapping a corner by N and by N+1 pixels.

### Ledge forgiveness
What: a near miss at a platform edge counts as a landing or a grab.
Apply: give the feet a slightly wider ground probe than the body; or, when the body hits a side face within a few pixels of the top while moving forward, lift it onto the ledge. For grabs, use a probe box larger than the hand and snap to the hang pose over 2 to 4 ticks (starting values, tune by playtest).
Best on: 3D platformers and climbing games, where depth is hard to judge. Skip in precision 2D where players learn exact edges.
Check: jumps that fall short by 1 to N pixels succeed; draw the probes to see them.

## Curves

### Acceleration curves
What: how speed builds from standstill to maximum.
Apply: move stored velocity towards the target by `accel * dt`. For starts that feel firm, pick `accel` so full speed arrives in 3 to 10 ticks (starting value). For a shaped curve, sample a table or easing function by time held. Never set velocity straight from the stick unless you want constant-speed motion. Celeste runs at 90 px/s with 1000 px/s² acceleration.
Best on: short linear attack for twitch games; long attack for vehicles, ice, heavy characters. A long ramp reads as floaty.
Check: log speed per tick; test diagonals stay under the cap.

### Deceleration / friction curves
What: how speed drops when input stops or reverses.
Apply: a separate `decel`, usually higher than `accel` so stops are crisp. Treat reversal as deceleration until speed crosses zero, or add a higher turn rate. Surfaces change the number: ice low, mud high. Use a constant subtraction (`approach`) rather than `v *= 0.9` per frame, which depends on tick rate.
Best on: every controlled body. Very high values feel like a cursor; very low ones make ledges hard to stop on.
Check: stop distance from full speed, in tiles, and compare with the smallest platform.

### Air control
What: how much the player can steer while airborne.
Apply: separate air acceleration and drag. Celeste multiplies run acceleration by 0.65 in the air. 1.0 is full control; 0 is a committed arc.
Best on: high in platformers and arena shooters; low where commitment is the point (souls-like jumps, golf). High air control with momentum can let players cross gaps you did not plan.
Check: from a standing jump, measure the furthest horizontal reach and test it against level gaps.

### Variable jump height
What: tap for a hop, hold for a full jump.
Apply: two common ways. Cut: on release while rising, clamp `vy` to `sqrt(2 * g * hMin)` (the boilerplate). Sustain: keep launch speed while held, up to a limit; Celeste holds it for up to 0.2 s. Send both the press and the held flag in each input.
Best on: platformers. Skip on touch-only controls where hold time is unreliable, or when level design wants one predictable arc.
Check: tap and hold heights; a release after the apex must change nothing.

### Apex hang / gravity modulation
What: gravity changes by phase of the jump: weaker at the top, stronger on the way down.
Apply: while jump is held and `|vy|` is small, scale gravity (Celeste halves it when `|vy|` < 40 px/s). Scale falling gravity above 1 for a snappier drop. Lower launch speed to keep the designed height, as `createTuning` does: hang then adds air time, not height.
Best on: platformers that need aim time at the top. Skip in simulations and where physics objects share the arc.
Check: full-jump peak still matches the configured height within one tick of travel.

### Fast fall
What: holding down while airborne drops faster.
Apply: while down is held and `vy <= 0`, use a larger gravity and terminal speed. Celeste raises maximum fall from 160 to 240 px/s. Ease back to the normal limit on release.
Best on: platform fighters and fast platformers, where air time is dead time. Skip if down already means something else in the air.
Check: fall time over a fixed drop with and without it.

### Momentum preservation
What: speed gained from a dash, slope, platform or explosion is not thrown away on the next tick.
Apply: do not clamp velocity to run speed. Above the cap, while the stick still points that way, bleed off with a small `overSpeedDecel` (Celeste reduces at 400 against 1000 to accelerate). Keep a platform's velocity for a few ticks after leaving it. Keep wall-blocked speed briefly (Celeste: 0.06 s).
Best on: speedrun-friendly platformers, movement shooters, racing. Skip where positions must be predictable: it widens the reachable space and the server's speed check must allow it (`game-anti-cheat`).
Check: boost, then hold forward: speed decays smoothly to the cap.

## Collision

### Step-up / step offset
What: walking climbs small ledges without a jump.
Apply: Unity `CharacterController.stepOffset`, in metres. Rapier (three.js): `characterController.enableAutostep(maxHeight, minWidth, includeDynamicBodies)`. Godot `CharacterBody3D` has floor snapping but no step-up setting in 4.8: cast up, forward and down yourself. Phaser Arcade: raise the body yourself when the blocked tile is under N pixels. Smooth the camera and mesh over the pop.
Best on: 3D characters, stairs, rubble. Too high lets players mount cover and fences.
Check: walk at steps just under and just over the height, at walk and sprint.

### Slope handling
What: ramps feel like floor up to an angle, and walls beyond it.
Apply: project movement onto the ground normal and snap down when walking off a crest. Godot: `floor_max_angle` (default 45°), `floor_snap_length`, `floor_stop_on_slope`, `floor_constant_speed`. Unity: `CharacterController.slopeLimit`. Rapier: `setMaxSlopeClimbAngle`, `setMinSlopeSlideAngle`, `enableSnapToGround(distance)`. Phaser Arcade bodies are rectangles and circles that do not rotate: use Matter or your own height function.
Best on: 3D terrain and hilly 2D. Keep tile platformers flat if slopes add nothing.
Check: no bouncing downhill, no creeping while idle, no climbing past the limit.
