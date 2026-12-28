# Kill switches and feature flags

A deploy ships code. A flag decides who runs it. In a live game the two must be separate, because a bad feature has to stop in seconds, without a build, a store review or a restart that drops matches.

### Kill switches / feature flags

What: a value read at run time that turns a code path on or off. A feature flag releases something gradually. A kill switch turns something off when it misbehaves.
Apply: the rules below.
Best on: risky or new paths in a live game: a trade system, a new matchmaker, a paid offer, an outside service. Skip for bug fixes and small changes: each flag doubles the paths that exist and must be removed later.
Check: in staging, flip the switch during a running match. The feature stops, the match goes on, and the log names the flag.

## Rules

1. **The server evaluates.** The client gets the result, never the rule, and the server checks the flag again on every request the feature accepts. Hiding a button is not switching off.
2. **Send flags at session start and on change.** On change, publish to all instances (Redis pub/sub, as in `game-backend-architecture`) and push to connected clients.
3. **Never read the store inside the tick.** Keep a copy in memory. Read it once per message or per match start.
4. **Default safe when the store is down.** Keep the last value you read. With none, a new or risky feature is off. Write the default next to the flag, in code. The OpenFeature specification takes the same line: an evaluation returns the given default instead of throwing.
5. **One flag per risky feature.** A shared flag switches off more than you meant.
6. **Decide what running matches do.** Either a match keeps the rules it started with, or the switch applies at once. Choose per flag. An exploit needs "at once"; a balance change does not.
7. **Test the kill switch before launch.** A switch that was never flipped is a guess.
8. **Roll out by a stable hash of the player id.** The same player keeps the same answer, and raising 5% to 20% only adds players.
9. **Give every flag an owner and an expiry date.** Fail CI on an expired flag, then delete the flag and the dead branch. Kill switches may stay; say so in their entry.
10. **Log changes**: who, when, old value, new value. Put the flag state on error reports and analytics events, so a regression lines up with a change.

## Shape

```ts
import { createHash } from 'node:crypto';

type Flag = {
	key: string;
	enabled: boolean;
	percent: number; // 0 to 100
	safeDefault: boolean;
	expires: string | null; // null only for a permanent kill switch
};

// 10 000 buckets. The flag key is hashed in, so flags do not share the same early players.
export function bucket(flagKey: string, playerId: string): number {
	const digest = createHash('sha256').update(`${flagKey}:${playerId}`).digest();
	return digest.readUInt32BE(0) % 10_000;
}

export function isOn(flags: ReadonlyMap<string, Flag>, def: Flag, playerId: string): boolean {
	const flag = flags.get(def.key);
	if (!flag) return def.safeDefault;
	return flag.enabled && bucket(flag.key, playerId) < flag.percent * 100;
}
```

`flags` is the in-memory copy, filled from a Postgres table at boot and refreshed on the change message and on a timer, so a lost message heals. A failed refresh keeps the old map.

Hosted flag services do the same job. Choose one when people who do not deploy must flip flags, or you need audit and targeting you would otherwise build.
