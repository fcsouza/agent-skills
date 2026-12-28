# World guidance

How players find their way and what they find on the way. Sources are in `references/sources.md`.

## Pick by symptom

| Symptom | Term |
|---|---|
| Players get lost | Weenies / landmarks, Golden path, Breadcrumbing |
| Nobody explores | Discoverability / secrets, Points of interest density, Weenies / landmarks |
| Long stretches feel empty | Points of interest density, Ambient life |
| World feels dead | Ambient life, Environmental storytelling |
| Players skip the tutorial text and fail | Teach by doing |
| The HUD breaks the mood | Diegetic UI |

## Spacing: derive it from speed

```
distance = seconds of travel x avatar speed
```

Pick the seconds by feel, then convert per movement mode (walk, sprint, mount, vehicle). A character that runs 5 m/s with something to notice every 40 s needs one every 200 m; on a 15 m/s mount, 600 m. All the seconds below are starting values (this skill's rule), not measured facts. Retune when movement speed changes.

| What | Seconds of travel | At 5 m/s |
|---|---|---|
| Small thing to notice (animal, prop, view) | 15 to 40 | 75 to 200 m |
| Point of interest worth a detour | 60 to 120 | 300 to 600 m |
| Breadcrumb to breadcrumb | 2 to 5 | 10 to 25 m |
| Rest or safe spot on a long route | 180 to 300 | 900 to 1500 m |

## Finding the way

### Weenies / landmarks
What: tall, distinct objects seen from far that pull the player and fix their sense of place. "Weenie" is Disney's word for the visual magnet at the end of a street.
Apply: place one large landmark visible from the hub and most open ground, then smaller ones per district with different silhouettes, colors and sounds. Nintendo's field design for Breath of the Wild mixed triangle-shaped forms of three sizes: big ones as landmarks, middle ones to block views, small ones for pace. Keep at least one in the camera frame at each path fork.
Best on: 3D open areas and hubs. In top-down 2D use a unique tile cluster or minimap icon; in corridors use lit doorways.
Check: from any spot, ask a tester to point toward the goal or home. Also check landmarks survive fog, night and low draw distance.

### Golden path
What: the route the designer intends most players to take from start to finish, also called the critical path.
Apply: draw it on the map first, with no precision jumps or secrets on it. Light, width, motion and contrast lead along it; side paths are dimmer or narrower. Allow leaving it and make return easy. Run the navmesh or a bot along it in CI (`game-testing`).
Best on: action adventure, story games, first areas of anything. In sandbox games use several paths or none; a single one wastes the world.
Check: new players follow it with markers off. Deaths and idle time cluster where it is unclear (`gameplay-analytics`).

### Breadcrumbing
What: a chain of small rewards or cues that leads the eye step by step: coins, lamps, footprints, birds, NPCs walking.
Apply: put the next crumb visible from the current one, at the spacing above. Lead toward a landmark or point of interest, then stop. Use it for the golden path and to hint at secrets. Server spawns collectible crumbs.
Best on: platformers, exploration, tutorials. Trails everywhere become noise and players stop looking around.
Check: remove the trail and compare how many players reach the place.

### Testing wayfinding
Run a new player with the minimap, compass and quest markers off. Ask them to reach a named place and then return. Note where they stop, turn around, or guess. Fix the layout, lighting or landmarks, then add UI only for what remains. Re-test with markers on, to see that the markers do not hide a broken layout. Log position samples and draw a heatmap (`gameplay-analytics`).

## Why go off the path

### Points of interest density
What: how many things worth a visit sit per area of the map.
Apply: compute spacing from the formula, then place by sightline: a player at one point of interest should see one or two others. Vary type (fight, puzzle, view, story, resource). Cap repeats of one type. Nintendo found that towers spread evenly with events between them made a route that felt too linear; varied visibility gave players more than one pull.
Best on: open worlds and large hubs. Linear levels need beats, not density. Too dense turns a world into a checklist.
Check: heatmap of visited places. Cold regions with no point of interest, or clusters everyone takes in one order, need change.

### Discoverability / secrets
What: hidden content that rewards attention, and how a player can learn it exists.
Apply: give each secret a fair tell (a crack, a breeze, an odd sound, a gap on the minimap). Reward with something that fits the effort: lore, cosmetic, shortcut. Never hide required progress. Server validates the pickup so clients cannot claim it (`game-anti-cheat`).
Best on: exploration, metroidvania, immersive sims. Not on competitive maps.
Check: some but not most players find it unaided. If nobody does, add a tell.

## Making the world read as lived in

### Environmental storytelling
What: the space itself tells what happened or who lives here, and the player infers it.
Apply: build small scenes with cause and effect: an overturned table, two cups, boot prints leading out. Use props, lighting, damage and placement; let systems leave traces too (burnt ground stays burnt). Keep it off the critical path and consistent with `worldbuilding`. Smith and Worch's GDC 2010 talk covers this.
Best on: 3D exploration, horror, immersive sims. In fast arenas nobody reads it.
Check: ask a tester what happened in the room, with no text. Their story should be close to yours.

### Ambient life
What: creatures, people and motion that act without the player.
Apply: birds that scatter, NPCs with schedules, wind in grass, distant sounds (`elevenlabs-sound-music`). Draw cosmetic life on the client only, seeded from the server's time, and cull by distance. Anything that can be hunted, blocks a path or gives loot belongs to the server. Starting value: one moving thing in view every few seconds in a populated area; zero in places meant to feel dead.
Best on: towns, nature, open worlds. Skip in puzzle rooms where motion distracts.
Check: stand still for one minute. Something should change. Watch the frame budget (`game-performance`).

## Teaching and interface in the space

### Teach by doing
What: the player learns a mechanic by using it in a safe place, not by reading.
Apply: introduce one mechanic alone where failure is cheap, require it once to move on, then test it, then twist it (the three beats in `SKILL.md`). Gate with the level, such as a gap only the new jump clears. Text rules are in `ui-ux-game`.
Best on: every genre. Complex strategy games still need a short reference screen.
Check: the player performs the action within seconds of first meeting it, without a prompt.

### Diegetic UI
What: information shown inside the game world and fiction, such as a health bar on the character's suit. Fagerholt and Lorentzon (2009) sort UI by two questions: is it part of the fiction, and is it placed in the 3D space.
Apply: put the readout on an object the player already looks at, keep a fallback HUD option, and never make critical values unreadable at distance, on small screens or for color-blind players. Layout, scaling and accessibility belong to `ui-ux-game`.
Best on: immersive single-player, horror, VR. Skip in competitive and mobile games where fast reading wins.
Check: a new player states their health and ammo at a glance during a fight.
