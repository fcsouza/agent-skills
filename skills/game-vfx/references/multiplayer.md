# Effects with an authoritative server

The server says what happened. The client decides how it looks. Prediction and reconciliation belong to `game-state-sync`; which feedback to play belongs to `game-feel`; the server loop to `game-backend-architecture`.

## Pick

| Symptom | Section |
|---|---|
| What goes on the wire | The event |
| Late joiners, lag spikes, effects from the past | Age |
| My own attack feels late, or plays twice | Prediction |
| A refused attack pops out of existence | Prediction |
| A burning enemy does not burn for a new player | Loops |
| A hundred explosions after switching back to the tab | Age |
| Crowded fights drop frames | Budget |

## The event

- What: `{ id, kind, tick, seed, pos, dir, sourceId, targetId?, scale?, sequence? }` (`EffectEvent` in `boilerplate/effect-events.ts`). Never particles, colours or quality.
- How: send it as `{ type: 'game_event', event: 'effect', data, tick }` from inside the room tick, so it leaves before that tick's `state_update`. Read it with `parseEffectEvent`. Send it only to players who can see it (area of interest, `game-state-sync`).
- Gameplay rolls stay on the server. The seed only shapes pixels.
- Check: change the quality tier. The message does not change.

## Age

- What: `age = (renderTick - event.tick) / tickRate`, with `renderTick` from `ClockSync`. Remote effects then sit on the same delayed timeline as the bodies they touch.
- How: `timeline.frame(renderTick, nowMs)` each frame. It queues the future, starts late ones at their age, returns expired ones in `missed` (leave only the decal or corpse) and ignores resends by `id`. Sync your renderer to `live`: create, `seek(age)`, set opacity, destroy the rest.
- Playing an effect of `scripts/fx/`: `durationSeconds` is `timeline.durationTicks / 60`, and each frame `effect.seek(live.ageSeconds)`. Its ticks are 1/60 s, not your room's ticks.
- Its blow lands at `timeline.impactTick`, not at 0. To land it on the hit, the server sends `tick = hitTick - impactTick * tickRate / 60`. The tick may be a fraction. Send it that far ahead, when the cast starts: sent at the hit, it is already in the past, so the wind-up is skipped and a long one loses its flash and sound. For an instant hit choose an effect whose impact is at 0 to 5 ticks.
- `started[].stinger` is false past 0.2 s: show the picture, skip flash, shake and sound.
- A hidden tab needs nothing extra: the first frame back drops the backlog.
- Best on: every one shot. Skip when: see Loops.
- Check: delay one client by 500 ms and compare captures at the same server tick.

## Prediction

- What: play your own cast, swing or muzzle flash at once.
- How: give the event the action's `sequence` and the seed `effectSeed(sourceId, sequence, kind)`; the server computes the same seed. Call `timeline.predict(event, performance.now())`. When the server's event with the same `sourceId`, `sequence` and `kind` arrives, the instance is adopted and keeps its clock.
- Refusal: call `timeline.reject` on `action_result` with `success: false`, and `timeline.acknowledge(myId, lastProcessedSequence, now)` on each `state_update`. The effect fades over 0.1 s.
- `acknowledge` assumes the event leaves in the tick that processes the action. An effect the server sends later (a charged shot) must not be predicted this way.
- One effect per `kind` per action. Never predict damage numbers, hit confirmation or kill effects.
- Check: with 200 ms of added latency the swing starts on the key press and plays once. Make the server refuse it and watch it fade.

## Loops

- What: burning, shields, auras.
- How: keep them in the game state as `{ entityId, kind, sinceTick }` and call `loopEffects(states, renderTick, tickRate)`. No start or stop events.
- Seed a loop from `hashSeed(entityId, kind, sinceTick)`.
- Check: join mid fight and every loop is there.

## Budget

- What: `EffectBudget` caps effects and particles per quality tier.
- How: `admit(request, nowSeconds)` for each entry of `started`; apply `layers`, `trimmed` and `evicted`; `release` when it leaves `live`. Over the cap it drops secondary layers first, then the oldest cosmetic effect of the lowest priority, then primary layers. It never drops an `'always'` layer. Repeats with one `mergeKey` within 0.1 s share an effect. Offscreen effects draw only `'always'` layers.
- Caps in `QUALITY_TIERS` are starting values. Measure with `game-performance`, which also owns pooling and overdraw.
- Check: spawn fifty at once on the low tier. Every telegraph is visible.
