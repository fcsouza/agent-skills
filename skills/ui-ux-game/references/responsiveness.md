# Perceived responsiveness

What the player sees between an input and its result. Full citations are in `sources.md`. "This skill's rule" marks a choice no source states. A number marked "starting value" has no source: tune it by playtest.

## Pick by the wait

| Player waits for | How long it takes | Show |
|---|---|---|
| A button to react | Must be under 100 ms | Pressed state and sound in the same frame |
| Equip, move item, chat send | One round trip | The result at once, marked unconfirmed (optimistic) |
| Purchase, trade, craft roll, loot | One round trip or more | Button locked, "working" state, result only from the server |
| Shop, inventory, leaderboard data | Under 1 s | Keep the old view; no spinner |
| Same | 1 to 10 s | Skeleton of the final layout, or a spinner for one panel |
| Level, patch, large asset set | Over 10 s | Percent bar, what is loading, a way to cancel |
| Level load you can predict | Any | Start early (prefetch) and cover the rest (masking) |
| A silent server | Past a few missed updates | Reconnecting banner, inputs blocked or queued |

The 1 s and 10 s bounds are NN/g's, from general interface research.

## Feeling fast

### Perceived latency
What: the delay the player feels, which can differ from the delay you measure.
Apply: measure both: real (round trip, input-to-paint) and felt (input to first visible or audible answer). Targets: 0.1 s reads as instantaneous, 1 s keeps the flow of thought, 10 s holds attention (NN/g). RAIL asks for a visible response within 100 ms, so process input within 50 ms. On the web, a good Interaction to Next Paint is 200 ms or less at the 75th percentile; that is a floor for pages, not a target for games. Cut real delay first (`game-performance`, `game-state-sync`), then hide the rest with the terms below.
Best on: any networked or mobile game. Masking cannot save twitch aiming.
Check: record the screen with the input visible and count frames to the first change.

### Instant feedback
What: an answer to the input in the same frame, before the outcome is known.
Apply: on `pointerdown` or the pad press, change the button's state, play a click and start the animation. Send the request after. For a shot, show muzzle flash and sound now; the server still decides the hit. Motion, hitstop and rumble belong to `game-feel`; audio unlock to `game-client`.
Best on: every input. Do not play the reward (coin burst, "Sold!") before the server agrees.
Check: throttle the network to 2 s round trip; every press must still react.

## Server-authoritative waits

### Optimistic UI
What: draw the expected result before the server confirms it, and undo it if the server refuses.

| May be optimistic | Never optimistic |
|---|---|
| Equip, unequip, loadout swap | Currency spent or earned |
| Move, sort or split in your own inventory | Trade between players |
| Chat message (shown as "sending") | Loot, drops, gacha and craft results |
| Toggling a setting or a map pin | Purchases, ranked results, anything with a random roll |

The split is this skill's rule: predict only what the client can compute and the player can lose without harm.
Apply: keep the last server state and a queue of pending actions; draw the state with the queue replayed on top. Each action has a sequence number; the server's state says the last one it processed. On refusal or timeout, drop it and roll back visibly: move the item back with a short shake and say why ("Slot locked"). A timeout means unknown, so ask for the state again. `boilerplate/optimistic-action.ts` does this; test it with a refusal and a lost reply. Movement and world state belong to `game-state-sync`; real-money purchases to `stripe-game-payments`.
Best on: inventory-heavy online games on mobile networks. Skip it under about 100 ms round trip if a pressed state is enough.
Check: force the server to refuse every third action; nothing stays wrong on screen.

### Graceful degradation
What: when a part fails, the game keeps what still works and says what it lost.

| Failure | Fallback |
|---|---|
| Server slow | Keep rendering, show a lag icon, lock risky buttons |
| WebSocket closed | "Reconnecting" banner, retry with growing delay and jitter, then fetch a fresh state |
| Low-end GPU | Lower resolution and effects (`game-performance`) |
| No gamepad, or unplugged | Keyboard or touch prompts; pause in single player |
| Flag store or analytics down | Last known or default values; never block play (`ci-cd-game`) |

Apply: decide the fallback per dependency before launch. `navigator.onLine` is unreliable: use it as a hint only (MDN), and judge the link by your own heartbeat.
Best on: mobile and browser games. In competitive matches, pause or forfeit rules beat silent fallbacks.
Check: stop each dependency in staging and play through.

### Progressive enhancement
What: start from a version that works on the weakest target, then add extras where the device supports them.
Apply: define the baseline (your lowest renderer, keyboard or touch, no haptics). Detect features, not browser names: `'gpu' in navigator`, `'vibrate' in navigator`, `matchMedia('(pointer: coarse)')`. Add WebGPU effects, rumble and fullscreen on top. Keep menus and account pages usable before the game bundle loads.
Best on: web games with a wide device range. A console build with one hardware target does not need it.
Check: run with each feature disabled.

## Covering waits

### Skeleton screens / placeholders
What: the final layout in grey boxes, or a cheap stand-in asset, until the real content arrives.
Apply: for inventory, shop and leaderboard, draw slots at their final size so nothing shifts, then fill them. Use for waits of about 1 to 10 s; under 1 s it only flickers, over 10 s use a progress bar (NN/g). In 3D, show a low-poly or low-resolution stand-in and swap it in; never let a missing texture look like an item.
Best on: data-driven screens. Skip it for a single button action.
Check: throttle the network: no jump when content lands, and an error state replaces the skeleton on failure.

### Prefetching
What: load what the player will likely need before they ask.
Apply: at a quiet moment, load the next level and the next music track. Start on intent: pointer resting on "Play" (150 ms, starting value), approaching a door, entering a lobby.
- Web: `<link rel="prefetch">` for same-site files.
- Phaser: queue with `this.load`, then `this.load.start()` outside `preload`.
- PixiJS: `Assets.backgroundLoad(urls)`.
- three.js: loaders under a `LoadingManager`.
- Godot: `ResourceLoader.load_threaded_request`, poll `load_threaded_get_status`, then `load_threaded_get`.
- Unity: `SceneManager.LoadSceneAsync` with `allowSceneActivation = false`; progress holds at 0.9 until you allow it.

Best on: linear levels and predictable menus. It spends mobile data and memory on guesses; cap it and free what was not used (`game-performance`).
Check: the second screen opens with no network request.

### Loading masking
What: hide a load inside something the player can watch or do: a corridor, an elevator, a door, a fade.
Apply: start the load, then play the mask; end it when both the load is done and a minimum time has passed (about 0.5 s for a fade, starting value), so it never flashes. Give it a maximum: past 10 s, show a real percent bar and cancel. Never fake a progress bar. Count bytes or finished files, and clamp the value so it never goes back (Phaser's progress drops when files are added to the queue).
Best on: seamless 3D worlds (corridor, elevator) and scene-based 2D (fade, tip card). Skip long unskippable masks on fast devices and on retry after death: they become the slowest part.
Check: load on a fast and on a throttled device; both transitions look intentional.

## Rate of events

### Debounce / throttle
What: debounce waits until input stops, then acts once. Throttle acts at most once per interval while input continues.
Apply:

| Input | Use | Starting value |
|---|---|---|
| Auction house or friend search box | Debounce | 250 ms |
| Window or canvas resize | Debounce | 150 ms |
| Dragging an item others see, map pings | Throttle, send the last position too | 10 per second |
| Volume slider save | Debounce | 500 ms |
| Buy, claim, join buttons | Neither: lock while the request is in flight | - |

Never debounce the first press: act on the leading edge, or the game feels dead. Movement input is sampled per tick, not debounced (`game-state-sync`). The server still rate limits every action (`redis-game-patterns`): client limits save bandwidth, they do not protect anything.
Best on: text search, drag, scroll, resize. Skip it on combat input.
Check: hammer the button and count server messages.
