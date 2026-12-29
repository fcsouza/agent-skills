# Netcode terms

Start from the symptom, then read the term. Sources are in `references/sources.md`.

## Pick by symptom

| Symptom | Likely cause | Term |
|---|---|---|
| I walk, then snap back | Server disagrees with the prediction | Rubber-banding (network), Server reconciliation |
| Others stutter or teleport | Snapshots arrive unevenly and the buffer runs dry, or there is no buffer | Jitter buffer, Entity interpolation |
| Others stop dead for a moment, then jump | One lost TCP segment holds back every later message | Transport and head-of-line blocking |
| My shot hit on screen, the server says miss | I aim at the past, the server tests the present | Lag compensation / rewind |
| My own input feels late | Waiting for the server, or for the next tick | Client-side prediction, Input-to-photon latency |
| Two clients disagree | Different code, order, time step or float result | Determinism, Floating-point determinism |
| Timers and remote motion drift over a session | Client guesses server time | Clock synchronization |
| Objects shake far from the map centre | 32-bit float spacing | Large-world coordinates / origin rebasing |
| Lag grows with player count | Every client gets everything | Interest management / relevancy, Bandwidth budget |

## Who decides

### Authoritative server
What: only the server changes game state; clients send inputs.
Apply: validate each input against server state, simulate, send results. The loop, rooms and upgrade auth are in `game-backend-architecture`.
Best on: every game with something to win, keep or trade. A solo or casual co-op game can trust the client and save the server.
Check: send a forged message ("I am at x=9999"). The state must not change.

### Cheat resistance
What: how little a modified client can gain.
Apply: never accept results, never send hidden state, rate-limit inputs, check elapsed time on the server clock. Owner: `game-anti-cheat`.
Best on: competitive and economy games. It does not stop aimbots, which send legal inputs.
Check: replay, speed up and reorder a captured session; each must be rejected or harmless.

## Feeling responsive

### Client-side prediction
What: the client applies its own input at once, before the server answers.
Apply: `SKILL.md` step 4 and `references/client-architecture.md`. Predict only what the local player controls. Hold kills and pickups for the server.
Best on: real-time avatars. Skip in turn-based games and where one input's result depends mostly on other players.
Check: add 200 ms of delay; your own movement must start on the next frame or tick.

### Server reconciliation
What: on each server state, the client restarts from it and replays inputs the server has not processed.
Apply: number inputs, have the server echo the last one processed, replay through the same movement function the server runs (`ClientGameLoop.handleServerUpdate`). Smooth only the drawn position.
Best on: always paired with prediction. Cost grows with round-trip ticks times the cost of one step.
Check: log the correction distance. Without collisions or packet trouble it should be zero or close to your quantization step.

### Rubber-banding (network)
What: your avatar (or another) is pulled back to where the server says it is. Not the difficulty catch-up of the same name (`game-design-fundamentals`).
Apply: find the cause in this order:
1. Client and server run different movement code, constants or `dt`. Share one module.
2. The replay differs from the live step: skipped physics on idle ticks, or acknowledged inputs replayed.
3. The server applies inputs in bursts or drops late ones. Queue them per player, consume one per tick, repeat the last if empty (this skill's rule; cap the queue so it cannot be used to speed up). `RoomManager` in `game-backend-architecture` queues, consumes and caps this way. It does not repeat the last input, because an action may be a purchase or a shot; repeat held movement in your own state update, and send a stop input on release.
4. The client clock runs ahead. See Clock synchronization.
5. The client collides with things only the server knows, or with players drawn in the past.
6. The client replays from a quantized state. Quantize on the server's state too, or ignore errors below one step.
Best on: debug it with a ghost drawing the last server position. Some snapping after a real stall is correct.
Check: correction rate and distance per player, next to RTT.

### Input-to-photon latency
What: time from a press to the first changed pixel.
Apply: cut the largest stage. Local path at 60 Hz:

| Stage | Cost |
|---|---|
| Device to event | Device polling: up to 8 ms at 125 Hz, 1 ms at 1000 Hz |
| Wait for the next frame | 0 to 16.7 ms |
| Wait for the client's fixed tick | 0 to one tick: 50 ms at 20 Hz |
| Drawing between previous and current tick state | about one more tick |
| CPU and GPU work, compositor, display queue | measure; often one or more frames |
| Scan-out and pixel response | depends on the display; measure |

`ClientGameLoop` applies input inside the tick, so a 20 Hz client tick costs far more than the network code suggests. Run the client at 60 Hz (send at any rate), or draw the local player from the newest input. Server-confirmed actions add uplink, up to one server tick, simulation, downlink and the interpolation delay.
Best on: action, shooters, rhythm, fighting. Not worth chasing in turn-based play; show instant feedback instead (`ui-ux-game`, `game-feel`).
Check: film button and screen with a 240 fps camera (4.2 ms per frame) and count frames. In the page, the Event Timing API reports input to next paint, rounded to 8 ms; it excludes the device and display.

### Lag compensation / rewind
What: the server tests a hit against the world as the shooter saw it.
Apply: keep about 1 s of hitbox positions per tick (`RollbackBuffer`). The shot carries the client's render tick. Clamp it to `[now - maxRewind, now]`, interpolate the two stored ticks, test, restore. Starting `maxRewind`: 200 to 250 ms, tune by playtest.
Best on: hitscan shooters. Skip for slow projectiles and melee where the target's view matters more. Cost: victims get hit after reaching cover, more so as the clamp grows.
Check: with 150 ms added, aim at a strafing target's drawn position; it must register.

## Drawing other players

### Entity interpolation
What: draw remote entities slightly in the past, between two received snapshots.
Apply: `SKILL.md` step 5. Take the render tick from `ClockSync.renderTick()` in `boilerplate/clock-sync.ts`.
Best on: anything that changes direction at will. Adds the buffer delay to everything you see.
Check: draw remote entities and their raw snapshots; motion must be continuous between the dots.

### Extrapolation / dead reckoning
What: guess forward from the last position and velocity.
Apply: code in `references/client-architecture.md`. Cap it (Source: 0.25 s), then freeze and mark stale.
Best on: vehicles, ships, projectiles. Bad for twitchy avatars, which overshoot and snap.
Check: cut the network for 1 s; entities must stop at the cap.

### Jitter buffer
What: a short queue that turns uneven arrivals into even playback.
Apply: client side, delay rendering by two snapshot intervals plus a few times the measured jitter; `ClockSync` grows it fast and shrinks it slowly. Server side, hold one or two inputs per player before consuming (this skill's rule).
Best on: any real-time network, mobile most of all. Every millisecond of depth is latency.
Check: count frames where the render tick passes the newest snapshot. Raise `jitterFactor` if it is not near zero.

### Clock synchronization
What: the client's estimate of the server's tick.
Apply: ping a few times a second at join, then about every 1 to 2 s (starting value). The reply carries the server tick. `boilerplate/clock-sync.ts` keeps the lowest-RTT samples, slews instead of jumping and never goes backwards. The offset is `server - (sent + received) / 2`; unequal up and down delay shifts it by half the difference.
Best on: interpolation, cooldown displays, countdowns, scheduled events. The server still decides every deadline. A turn-based game needs only remaining time.
Check: overlay estimated minus actual tick on one machine with added delay.

## Rollback

### Rollback netcode
What: GGPO style. Peers exchange only inputs, guess the missing ones (usually "same as last"), and when a guess was wrong, load the old state and re-simulate to the present.
Apply:
- Three functions: `save()`, `load(state)`, `advance(inputs)`. All state inside them, including RNG and timers.
- Delay local input a few frames (start at 1 to 3 at 60 Hz, tune by playtest). More delay means fewer rollbacks and heavier controls.
- Cap the rollback window; past it, stall the frame.
- Budget: `load + N x (advance + save)` plus drawing must fit one frame. With N = 8 and 8 ms left of 16.7, each re-simulated frame gets about 1 ms.
- Play sounds and effects once, keyed by frame and event id.

```typescript
const onRemoteInput = (frame: number, input: Input) => {
	const guessed = used.get(frame);
	store(frame, input);
	if (guessed === undefined || same(guessed, input)) return;
	load(saved.get(frame)); // state before `frame` ran
	for (let f = frame; f < current; f++) {
		saved.set(f, save());
		advance(inputsFor(f)); // real if known, else predicted
	}
};
```

Best on: fighting games and other 1v1 to 4-player games with small state where each frame of contact matters. It beats prediction plus reconciliation when you must see opponents in the present. Skip it for many players, large worlds, or any simulation you cannot make deterministic. In this stack, let the server relay inputs and run the same simulation as referee (this skill's rule). `StateSyncEngine.rollbackAndReplay` is a building block, not a GGPO implementation.
Check: a sync test as GGPO ships one: roll back one frame every frame and compare state hashes.

## Sending less

### Snapshot compression / delta encoding
What: send fewer bytes per snapshot.
Apply, in order of gain for effort:
1. Delta against what the client has (`SKILL.md` step 3, `boilerplate/delta-encoder.ts`).
2. Binary with `DataView` instead of JSON.
3. Quantize: round to the precision the eye needs.
4. Bit pack: a changed-field mask, then only those fields.
5. Quaternions as "smallest three": drop the largest component (2 bits say which), send the other three in ±0.7071. Fiedler uses 9 bits each, 29 in total.

```typescript
const quantize = (v: number, min: number, max: number, bits: number) =>
	Math.round(((Math.min(max, Math.max(min, v)) - min) / (max - min)) * (2 ** bits - 1));
const dequantize = (q: number, min: number, max: number, bits: number) =>
	min + (q / (2 ** bits - 1)) * (max - min);

const smallestThree = (q: [number, number, number, number]) => {
	let largest = 0;
	for (let i = 1; i < 4; i++) if (Math.abs(q[i]!) > Math.abs(q[largest]!)) largest = i;
	const sign = q[largest]! < 0 ? -1 : 1; // q and -q are the same rotation
	const rest = q.filter((_, i) => i !== largest).map((v) => quantize(v * sign, -Math.SQRT1_2, Math.SQRT1_2, 9));
	return { largest, rest };
};
```

Rebuild the dropped one as `sqrt(1 - a² - b² - c²)`.
Best on: many moving entities, mobile data. Skip for card and turn games; JSON is easier to debug.
Check: log bytes per message type before and after.

### Interest management / relevancy
What: each client receives only what it can perceive or needs. Unreal calls this relevancy.
Apply: grid and priority accumulator in `SKILL.md` step 8. Add: a leave radius larger than the enter radius so edge entities do not flap; an always-relevant list (team, objectives); filtering by team vision or line of sight, which also stops wallhacks; lower send rates for far entities.
Best on: large maps, battle royale, MMO, fog of war. A 4-player arena can send everything.
Check: log entities per client; inspect a packet for something that should be hidden.

### Bandwidth budget
What: a byte ceiling per client, and what it adds up to on the server.
Apply: worked example, 16 players, everyone visible, 20 snapshots per second:
- Entity: id 8 bits, position 16 + 12 + 16, rotation 29, velocity 3 x 10, flags 8 = 119 bits, so 15 bytes.
- Payload: 16 x 15 + 8 header = 248 bytes. Add about 80 for WebSocket, TLS, TCP and IPv4 headers: 328.
- Per client: 328 x 20 = 6.6 kB/s, about 52 kbit/s.
- Room egress: 16 x 6.6 = 105 kB/s. 100 full rooms: 10.5 MB/s, about 27 TB in 30 days.
- The same snapshot as JSON at about 150 bytes per entity is near 50 kB/s per client.

Start from `bandwidth` in `templates/sync-strategies.ts`. Upstream, send one small input per tick and repeat the last few inputs only on unreliable transports.
Best on: decide before the protocol. Hosting egress is often the bill that grows.
Check: compare bytes returned by `send()` and provider egress with the estimate.

### Tick rate
What: simulation steps per second. Snapshot and input rates can differ.
Apply: starting values, tune by playtest:

| Game | Simulate | Send |
|---|---|---|
| Turn-based, cards | on input | on change |
| MMO, strategy | 10 | 10 |
| Co-op action, .io | 20 to 30 | 20 |
| Shooter, fighting, vehicle | 60 | 20 to 60 |

One tick has `1000 / rate` ms for every room on the process (`game-backend-architecture`). Cost and bytes grow with the rate.
Best on: raise it for fast contact; lower it when rooms per process matter more.
Check: p99 tick duration under half the budget at peak (this skill's rule).

## Transport and head-of-line blocking

WebSocket runs on TCP: one ordered stream. A lost segment delays every message behind it until the retransmit arrives, so old positions block new ones. Browser and server status on 2026-12-28:

| Transport | Delivery | Browser | With Bun |
|---|---|---|---|
| WebSocket | Reliable, ordered | All | Built in |
| WebTransport datagrams and streams (HTTP/3) | Datagrams: unreliable, unordered. Streams: reliable, ordered per stream | Baseline since March 2026: Chrome 97, Firefox 114, Safari 26.4 | No server support; request open (oven-sh/bun#13656). `http3: true` in `Bun.serve` is HTTP only |
| WebRTC data channel | `ordered: false, maxRetransmits: 0` gives unreliable, unordered | All major | Needs a third-party WebRTC library, plus signalling and often TURN. None verified on Bun here |

- Stay on WebSocket until measurements on lossy networks show stalls that hurt. Keep messages small and the jitter buffer adaptive. When `send()` returns `-1` (backpressure), skip that client's snapshots until `drain`, then send a delta against the last one you did send, or a full state. When it returns `0` the message was dropped: send a full state once the socket drains, or close it so the client rejoins. `closeOnBackpressureLimit: true` makes Bun do the closing.
- If you move fast state to datagrams: keep events that must arrive (chat, deaths, rewards) on the reliable channel, delta against acknowledged baselines (`SKILL.md` step 3), and keep each packet near 1200 bytes.
- A separate Go or Rust WebTransport gateway in front of Bun is possible and is one more service to run.

### Compression on the socket (permessage-deflate)
- `Bun.serve`: `websocket: { perMessageDeflate: true }`, then `ws.send(data, true)`. `send` and `ws.publish` do not compress unless you pass `true`; `server.publish` compresses unless you pass `false`.
- Elysia 1.4: `new Elysia({ websocket: { perMessageDeflate: true } })` (off by default), then `ws.send(data, true)`.
- A shared compressor forgets each message after sending it, so short snapshots shrink little. `{ compress: '16KB' }` keeps history per socket, at 16 KB per connection.
- Safari and Bun before 1.4.4: with `perMessageDeflate: true`, the shared compressor ends some small messages in a form Safari cannot follow. Safari shows that message, then drops the connection on a later one, and the server logs close code 1002. Update Bun, or set `{ compress: 'dedicated' }` or a window such as `'32KB'`.
- Compress large JSON (join state, full snapshot). Leave small bit-packed deltas alone and measure CPU before enabling it for every tick.

## Same result everywhere

### Determinism
What: the same start state and the same inputs in the same order give the same state.
Apply: one seeded RNG stored in the state (`procedural-gen`); no `Math.random`, `Date.now` or `await` inside the step; iterate entities in a sorted or fixed order; inputs stamped with the tick that consumes them.
Best on: required for lockstep, rollback and input replays. Server snapshots need it only roughly, to keep corrections small.
Check: record inputs, replay, compare a state hash per tick (`game-testing`).

### Fixed timestep
What: simulation advances in equal steps, separate from the frame rate.
Apply: accumulator loop with a cap on catch-up time. Server: `GameLoop` in `game-backend-architecture`. Client: `boilerplate/game-loop-client.ts`.
Best on: all networked and physics games. Cost: interpolate when drawing, which adds up to one tick of delay.
Check: run at 30, 60 and 144 Hz displays; jump height and speed must match.

### Floating-point determinism
What: whether float math gives bit-identical results on different machines.
Apply: JavaScript leaves `Math.sin`, `cos`, `tan`, `atan2`, `pow`, `exp`, `log` and similar implementation-approximated, and the browser engine may differ from Bun's. In a deterministic step, use integers or fixed-point, your own tables or polynomials, or one WASM build shared by both sides (WebAssembly's nondeterminism is narrow, chiefly NaN bits). Rapier needs its `@dimforge/rapier2d-deterministic` or `rapier3d-deterministic` package for this: the README of the default build says it does not guarantee cross-platform determinism. Inputs you compute with `Math.sin` still break it.
Best on: only lockstep and rollback need it. With snapshots, the server overwrites the drift; do not pay for fixed-point there.
Check: compare hashes between a browser of each engine and the Bun server after thousands of ticks.

### Large-world coordinates / origin rebasing
What: 32-bit floats get coarser away from zero, so far objects shake. Rebasing moves the world so the camera stays near zero.
Apply: Godot's docs put the float step near 0.5 mm at 4 to 8 km and 4 mm at 32 to 65 km (1 unit = 1 m).
- Server: keep world positions as JavaScript numbers (64-bit), or chunk index plus local offset. Send chunk plus quantized local offset.
- Client: when the camera passes a threshold (start at 2 km), subtract an offset from every object, particle and physics body, and keep the offset to convert server positions.
- three.js builds `modelViewMatrix` from 64-bit numbers, so plain meshes hold up; instance matrices, world-space shaders and vertex data are 32-bit (this skill's inference).
- Godot: a `precision=double` engine build. Unity HDRP: camera-relative rendering, on by default; physics still needs rebasing.

Best on: open worlds, space and flight games. Skip for arenas and level-based games.
Check: teleport 50 km out and watch a standing character and a moving camera.
