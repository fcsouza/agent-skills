# Events from a mobile client: queue and intake

For a game client (such as Godot) that sends events to a Bun, Elysia and Drizzle server, instead of a Redis buffer on the server. Rules from a shipped kids' game, checked 2026-12-03.

## Client queue

- Persist the queue on the device, capped, and keep the newest events when it is full.
- Send in batches with the sync the client already runs.
- Send after the save call, so a dead events route never delays the save.
- A 4xx answer other than 401, 408 and 429 means the batch itself is bad (400, 413, 422): drop it, or it blocks the queue for ever.
- On any other answer (no network, 5xx, 401, 408, 429) keep every event for the next sync.
- In a children's game, record and send nothing until a parent's switch allows it, and empty the queue when it is turned off.

## Server intake

- An allowlist of event names. An unknown name is rejected.
- A strict zod schema per event: short ids match `^[a-z0-9_.-]{1,32}$`, numbers are small integers, no extra keys.
- A cap on batch size.
- A clock window: reject events more than 30 days old or more than 1 hour ahead.
- A per-player rate limit.
- A retention job that deletes old rows.

## An in-memory limiter at capacity

A per-key limiter held in memory must stop growing, and both obvious ways to stop are wrong:

- Evicting the oldest entry lets an attacker rotate accounts: each new key pushes out an old one and resets its count.
- Refusing every new key at capacity lets a flood of new keys shut everyone else out.

Give keys that are not tracked a shared small budget per window instead. Tracked keys keep their own count; the rest draw from the shared budget until the window ends.
