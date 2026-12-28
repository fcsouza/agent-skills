# Telemetry and heatmaps

Where on the map things happen. Uses `analytics_events` and `AnalyticsClient` from this skill's boilerplate, with no new table.

### Telemetry / heatmaps

What: telemetry is the events the game sends about itself. A heatmap counts the events that carry a position, per map cell.
Apply: add position to the events below, send them from the server, bin in SQL, draw over the map image.
Best on: levels with space to get lost or die in: platformers, shooters, open maps. Little use for menu and card games; use funnels there.
Check: walk one known route in a test session. The map must show that route, not a mirror or a shifted copy.

## Which events carry position

Positions come from the authoritative server, which already has them. They are in `templates/event-catalog.md`:

| Event | When | Properties |
|---|---|---|
| `level_failed` | existing event | add `mapId`, `x`, `y`, `failReason` |
| `player_died` | each death | `mapId`, `x`, `y`, `cause` |
| `player_stuck` | no progress for a set time (starting value 30 s, tune by playtest) | `mapId`, `x`, `y` |
| `position_sampled` | on an interval | `mapId`, `x`, `y` |

Quit maps need no new event: take the last position event of each session that has a `session_ended`.

## Sampling

- Deaths and stuck events are rare: keep all of them.
- Positions: one point every 5 s (starting value, tune it), never per tick. The Redis buffer already batches the inserts.
- To cut volume, sample whole players by hashed id and record the rate. A random share of points breaks paths.
- A 64 by 64 map has 4096 cells. With few events per cell the picture is noise: use bigger cells or a longer window.

## Binning in Postgres

`floor(value / size)` gives the cell. It also works for negative coordinates. Filter on `version`: a changed level makes old points wrong.

```sql
WITH points AS (
  SELECT user_id,
         floor((properties->>'x')::numeric / 64)::int AS cx,
         floor((properties->>'y')::numeric / 64)::int AS cy
  FROM analytics_events
  WHERE event_name = 'player_died'
    AND properties->>'mapId' = 'forest_1'
    AND version = '1.4.0'
    AND created_at >= (now() AT TIME ZONE 'UTC') - interval '14 days'
)
SELECT cx, cy, count(*) AS deaths, count(DISTINCT user_id) AS players
FROM points
GROUP BY cx, cy
HAVING count(DISTINCT user_id) >= 3
ORDER BY deaths DESC;
```

64 is the cell size in world units: start near the size of the player's body or one tile. `width_bucket` is the alternative when you want a fixed number of cells between two bounds.

Quit map: where each ended session was last seen.

```sql
WITH last_seen AS (
  SELECT DISTINCT ON (e.session_id)
         e.session_id,
         e.user_id,
         floor((e.properties->>'x')::numeric / 64)::int AS cx,
         floor((e.properties->>'y')::numeric / 64)::int AS cy
  FROM analytics_events e
  JOIN analytics_sessions s ON s.id = e.session_id AND s.ended_at IS NOT NULL
  WHERE e.event_name = 'position_sampled'
    AND e.properties->>'mapId' = 'forest_1'
    AND e.version = '1.4.0'
    AND e.created_at >= (now() AT TIME ZONE 'UTC') - interval '14 days'
  ORDER BY e.session_id, e.created_at DESC
)
SELECT cx, cy, count(*) AS quits
FROM last_seen
GROUP BY cx, cy
HAVING count(DISTINCT user_id) >= 3
ORDER BY quits DESC;
```

Both queries read one point per event.

## Reading one

- A death count shows traffic as much as danger. Divide deaths by the players who visited the cell.
- Draw it over the map of the same version, with one colour scale when comparing two versions.
- A hot spot says where, not why. Watch a replay or a playtest before changing the level (`level-design` owns the fix).
- An empty area may be unreachable, unnoticed or unwanted. Check which.
- Veterans and new players die in different places. Split them.

## Privacy

Use the opaque player id, and no names, IPs or chat in properties. Show cells with a few distinct players only as blank (the `HAVING` above), because one player's path can identify them. Set a retention period and delete raw positions after it; keep the counts. In a game for children, send nothing before consent (`references/client-queue-and-intake.md`).
