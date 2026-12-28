# Concurrency correctness

A game server has many writers: two players, a retried job, a second instance. One JavaScript thread does not remove the races. The loop finishes one job before the next, but every `await` ends the job, and other messages run before your code resumes. Recipes owned elsewhere: `postgres-game-schema`, `redis-game-patterns`, `bullmq-game-queues`, `stripe-game-payments`, `matchmaking-system`, `game-anti-cheat`. Sources are in `references/sources.md`.

## Pick by bug

| Bug | Term | Fix |
|---|---|---|
| Item exists twice after a trade | Atomicity | One transaction, locked rows |
| Reward paid twice | Idempotency | Key recorded with the change |
| Two requests both spend the same gold | Race conditions | Guarded update |
| Guild bank goes below its floor | Serializability | Lock a common row, or Serializable |
| Two servers run one room | Linearizability | Lease plus fencing token |
| Leaderboard shows the old score | Eventual consistency | Read your own write from the source |
| Matchmaker or trade hangs, then aborts | Deadlock freedom | One lock order |
| Room stuck in countdown | Liveness | Server-owned deadline |
| Everyone retries, nobody finishes | Livelock | Backoff with jitter |
| One player waits forever | Starvation | Priority that rises with age |

## Which guarantee each feature needs

This skill's rule.

| Feature | Needs | Built from |
|---|---|---|
| Trade | Atomic, serialized on both players, idempotent | Postgres transaction, `players` rows locked in id order, request key |
| Purchase (real money) | Atomic, exactly one grant | `processed_events` in the grant transaction (`stripe-game-payments`) |
| Guild bank | Invariant across rows | Lock the guild row, or Serializable with retry |
| Leaderboard | Eventual is fine; the source is not lost | Postgres score, Redis sorted set as a rebuildable view |
| Presence | Approximate, expires by itself | Redis key with TTL |
| Chat | Order per channel, loss tolerated or logged | The socket; Pub/Sub across instances (at most once) |
| Matchmaking | A ticket is claimed once | One Lua script (`matchmaking-system`) |
| Room ownership | One writer, even after a pause or failover | Lease with an epoch checked on every write |

## State changes

### Race conditions
What: the result depends on which of two operations runs first.
Apply: never read, `await`, then write what you computed.

```typescript
// Broken: two buys both read 100.
const gold = await readGold(playerId);
if (gold >= price) await writeGold(playerId, gold - price);
```

Use one guarded statement (`spendCurrency` in `postgres-game-schema`). In room memory, change the status before the first `await` (`room.status = 'starting'`) and undo it on failure. Keep game mutations in the tick's action queue, which runs them one at a time. In Redis, use a single command or a Lua script (`redis-game-patterns`); `WATCH` on a shared client does not protect you.
Best on: every handler with money, items or room status.
Check: with gold for one purchase, fire the same request 50 times with `Promise.all`; one must win.

### Atomicity
What: all parts of a change happen, or none.
Apply: the trade dupe is "give to B" committed and "take from A" lost. Put both in one `db.transaction`. Lock both `players` rows with `.for('update')`, ordered by id, then move items and currency. Redis `MULTI` runs commands together but does not roll back a failed one.
Best on: trade, craft, market, mail attachments. A transaction cannot cover Stripe or a socket send: commit first, then deliver from an idempotent job.
Check: throw between the two writes in a test; neither side may change.

### Idempotency
What: doing it twice has the effect of doing it once.
Apply: retries are normal. BullMQ moves a stalled job back to waiting and runs it again, and payment webhooks repeat. Record a key in the same transaction as the effect:

```typescript
await db.transaction(async (tx) => {
	const first = await tx
		.insert(processedEvents)
		.values({ id: `match-reward-${matchId}-${playerId}`, kind: 'reward' })
		.onConflictDoNothing()
		.returning();
	if (first.length === 0) return;
	await addCurrency(tx, playerId, 'gold', amount);
});
```

A BullMQ custom `jobId` also drops a second add while the first job is kept, but not after `removeOnComplete` removes it, so it does not replace the table. Ids must not contain `:`.
Best on: rewards, purchases, trade requests. The client may send a request id, but never use it as the key by itself: a player could send another player's reward key and block that reward. Prefix it, `trade-${playerId}-${requestId}`. Not needed for "set position".
Check: run the processor twice with the same data.

## Isolation and ordering

### Serializability
What: concurrent transactions end as if they had run one at a time.
Apply: Postgres defaults to Read Committed, which does not give this. Write skew: the guild bank must keep 1,000 gold; two officers each sum the ledger, each see room for a withdrawal, each insert a row. No row conflicts, and Repeatable Read allows it too. Fix with one of:
- `SELECT ... FOR UPDATE` on the guild row before reading (simplest).
- A balance column and `UPDATE ... WHERE balance - $1 >= 1000`.
- `db.transaction(fn, { isolationLevel: 'serializable' })`, retrying the whole transaction on SQLSTATE `40001`.

Best on: rules over several rows (limits, caps, "only one leader"). Serializable costs retries under contention.
Check: run both withdrawals concurrently against a real Postgres, not a mock.

### Linearizability
What: each operation on one object seems to happen at one instant between call and reply, so later readers see it.
Apply: you need it for "who owns this room". A Redis lock with a TTL is not enough: a paused process can outlive it, and replication is asynchronous, so a failover can hand the lock to a second holder. `WAIT` narrows the window and does not close it. Give ownership a rising epoch and make the storage refuse old ones:

```sql
-- Claim: succeeds only when the lease has expired. Returns the new epoch.
INSERT INTO room_owner (room_id, owner, epoch, lease_until)
VALUES ($1, $2, 1, now() + interval '10 seconds')
ON CONFLICT (room_id) DO UPDATE
SET owner = excluded.owner, epoch = room_owner.epoch + 1, lease_until = excluded.lease_until
WHERE room_owner.lease_until < now()
RETURNING epoch;

-- Every durable write names its epoch. Zero rows: you lost the room, close it.
UPDATE room_state SET state = $3
WHERE room_id = $1
  AND EXISTS (SELECT 1 FROM room_owner WHERE room_id = $1 AND epoch = $2 FOR SHARE);
```

The owner renews before the lease ends. `FOR SHARE` holds off a new claim until the write commits.
Best on: room ownership, season close, any singleton worker. Skip for presence or caches. Read the primary; a replica or a cache does not give it.
Check: pause the owner longer than the lease (`SIGSTOP`), let another claim, resume; its write must change nothing.

### Eventual consistency
What: copies may differ for a while and agree once writes stop.
Apply: a stale leaderboard is normal if the Redis sorted set is updated after the Postgres commit. Show the player their own result from the write's reply, not from the cache. Make the view rebuildable, and rebuild or reconcile on a schedule, since an update can be lost between the two stores.
Best on: leaderboards, counters, friend status, analytics. Never for balances, inventory or ownership checks.
Check: drop one cache update in a test; the reconcile job must repair it.

## Progress

### Deadlock freedom
What: no set of operations waits on each other forever.
Apply: the matchmaker locks Ana then Bo while another worker locks Bo then Ana. Sort ids and lock in that order everywhere, or claim both at once (one statement or one Lua script). Postgres detects a cycle and aborts one side with `40P01`; retry a few times. Never `await` a network call while holding a lock.
Best on: any operation on two or more players or items.
Check: run A-to-B and B-to-A transfers in a loop together.

### Liveness
What: something good eventually happens. The pair to safety, "nothing bad happens": a server that rejects everything is safe and useless.
Apply: a room stuck in countdown waits for a ready message from a player who left. Give every waiting state a deadline the server owns (`countdownEndsAt`, checked in the tick) and a defined exit: start without them, or cancel and requeue. A `setTimeout` dies with its process; for waits across restarts use a delayed job (`bullmq-game-queues`) and a sweep for states past their deadline.
Best on: lobbies, ready checks, turn timers, trade windows, pending purchases.
Check: kill a client at each state; the room must leave the state within its deadline.

### Livelock
What: everyone keeps acting and nobody advances.
Apply: two workers abort each other and retry at the same moment, or a matchmaker pairs the two players who just declined each other. Retry with exponential backoff plus random jitter, cap attempts, and remember declined pairs for a while.

```typescript
const delayMs = Math.random() * Math.min(1000, 20 * 2 ** attempt);
```

(Starting values.)
Best on: optimistic retries (`40001`, compare-and-set), requeue flows.
Check: count retries per operation; a rising count with flat completions is livelock.

### Starvation
What: the system advances but one participant never gets a turn.
Apply: a top-rated player never fits a bracket (widen it with waiting time, `matchmaking-system`); low-priority jobs never run behind a steady high-priority stream (give them their own queue and worker); one heavy room delays every tick on the process (move it, or cap work per room).
Best on: queues, priorities, shared ticks and packet budgets (`game-state-sync`, step 8).
Check: watch the maximum and p99 wait, not the average.
