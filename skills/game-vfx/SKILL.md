---
name: game-vfx
description: >-
  Makes game visual effects that read in a fight and stay in sync online: slashes, hit sparks, explosions, projectiles, lightning, ice, heals, burning, spawns, pickups and loot beams. Ships a TypeScript core with ready pixel-art effects that play live or export as sprite sheets, seekable HD effects for three.js, Phaser 4, PixiJS 8 and Godot, a server event contract with seed and start tick, an effect budget, a flash safety check and a local gallery. Use when a hit looks weak or like a sticker, an effect hides the danger, washes out on a bright map, ends with a pop, plays twice or late in multiplayer, differs between players, floods the screen in a big fight, or when choosing between a baked sheet, engine particles and a shader.
---

# Game VFX

An effect tells the player what happened, where, and how much it matters. Looks come second.

Effects are presentation. The server decides the hit and sends one small event. The client draws it from the event's age and seed, so a late packet still shows the right moment.

## Pick live, baked or shader

| Case | Use |
|---|---|
| Pixel art | The core in `scripts/vfx/`: live in a browser game, or baked with `scripts/vfx/export.ts` |
| Painted or HD smoke and fire that changes shape | Baked flipbook |
| Follows a moving target, scales with power, takes a team colour | Live particles or a shader |
| Many copies of one heavy look | Baked sheet |
| Godot on the web | Baked sheet, or plain particles: no trails, no sub-emitters |
| Unity on web or mobile | `ParticleSystem`, not VFX Graph |
| Phaser emitter that must match on every screen | Not the built-in one: it cannot replay a seed. `boilerplate/phaser-effects.ts` |

`references/engines.md` has the full table.

## Build an effect

1. **Say it in one line**: what it is, which way it moves, its colours, its length, how loud it is. A basic hit is quieter than an ultimate.
2. **Anchor it.** The origin is the contact point or the feet. Attach it to a socket of the sprite (`game-sprites`), not to a guess.
3. **Time it.** Wind-up on the body, contact, then a longer end. The brightest moment is the contact and lasts under 0.1 s.
4. **Shape it.** One long axis along the blow, tapered ends, uneven small parts. Lines and light before large fills.
5. **Colour it.** A ramp of 6 to 8 steps, dark to bright. White only at the hot edge. Colour cools with age.
6. **End it by shape.** The tail catches the head, a ring breaks into arcs, debris falls. Only smoke and vapour fade.
7. **Check it.** `scripts/vfx/check.ts`: it ends empty, the loop has no seam, the same seed gives the same frame at any frame rate, and it flashes within the limit. It checks each file alone, at 4x: pass `--scale` of your game. Then run `--crowd` with the effects that can land together (the hits and blasts of one fight): each can pass alone and fail when they add up. The crowd check is the flash check only, so still look at a crowded screen yourself.
8. **Look at it.** Real size, on the darkest and the lightest map, with eight copies at once, in greyscale. Then ask a fresh reviewer who has not read the recipe what they see (`game-testing`, blind review).

## Commands

```bash
bun scripts/gallery.ts --fx my-fx --sprites art/hero   # watch them live, attached to a character
bun scripts/vfx/check.ts my-fx/bubble.ts               # ends empty, seam, same frames at any rate, flashes
bun scripts/vfx/check.ts --crowd a.ts b.ts --count 8 --every 8   # flashes of several added over time
bun scripts/vfx/export.ts my-fx/bubble.ts art/fx       # frames, sheet and anim.json
```

A new effect is one file with `defineEffect({ name, size, origin, loop, timeline, cooldownTicks, ramps, create })`. `create(ctx)` returns `step(dt)` for particles and `draw(painter, seconds)`. Read the top of `scripts/vfx/effect.ts`, then copy the nearest file in `scripts/fx/`. Take random numbers only from `ctx.stream(name)`. The effects import `../vfx/`: keep your folder beside a copy of `scripts/vfx/`, or change those paths.

To put a baked effect in an engine, pack it like a character: `pack.ts atlas art/fx/bubble.anim.json public/fx` from `game-sprites`. Draw the colour atlas, then the emission atlas with additive blending.

## Ready effects

In `scripts/fx/`. Each header gives its size, anchor and ticks; `looks` in the module, where it has one, holds other colours.

| Anchor | Effects |
|---|---|
| Chest or weapon | `slash`, `hit-spark`, `crit-hit`, `parry` |
| Muzzle | `muzzle-flash`, `projectile` (it only animates; the game moves it) |
| Floor or feet | `ground-slam`, `explosion`, `lightning`, `frost-nova`, `heal`, `burning`, `death-poof`, `spawn-beam` |
| Item | `pickup`, `loot-beam` (`rarity` 0 to 3) |

- Respect `cooldownTicks`. The flash check assumes it.
- `frost-nova` surrounds the body: play it with `params: { layer: -1 }` under the character and `{ layer: 1 }` over it, with the same seed.
- `loot-beam` goes behind the item, `burning` over the body.
- `death-poof` has a cue `vanish` and `spawn-beam` a cue `appear`: hide and show the sprite there.
- Aim `muzzle-flash`, `projectile` and `slash` with `angle`. Turn the others with `flip` only: their debris falls to a floor.
- Pass `pad` with `angle` or `flip`, or an off-centre effect is cut at the edge. `projectile` needs 48, the others at most 24.

## Send it over the network

- The server sends `{ id, kind, tick, seed, pos, dir, sourceId }`. Never particles, colours or quality.
- Age is the render tick minus the event's tick. Future: wait. Past its end: skip. Otherwise start at that age.
- Past about 0.2 s of age, skip the flash, the sound and the shake (starting value).
- Predict only what starts at your own input. Never predict a kill or a damage number. If the server refuses, fade out.
- Burning, shields and other loops come from state, not from events. A player who joins late must see them.
- Over budget, drop the small layers first, then the oldest decoration. Never drop a telegraph or a hit area.

`boilerplate/effect-events.ts` and `boilerplate/effect-budget.ts` do this. `references/multiplayer.md` explains it.

## Safety

No more than three flashes in any second over a large area (WCAG 2.3.1), counted with every effect on screen, not one at a time (`check.ts --crowd`). The check counts flashes per pixel: it does not add up flashes that move from place to place, so judge the worst case with every play on one spot. Give the player Reduce flashes and Reduce shake. Meaning never rests on colour alone: an ally ring and an enemy ring differ in shape too.

## Pitfalls

- An effect with no body behind it: no wind-up, no freeze, no reaction. It reads as a sticker (`game-feel`).
- Pure additive glow on a snow map. It disappears. Use premultiplied blending, or the colour sheet plus the emission sheet.
- Fading a solid shape with alpha or a checkerboard.
- Particles created per frame. The effect then depends on the frame rate.
- `Math.random` in an effect that two players see.
- An effect larger than the real hit area. Players learn the wrong distance.
- One cooldown for the check and a shorter one in the game. Two explosions close together can pass the flash limit.
- A hidden tab that returns and plays thirty old explosions. The age rule prevents it.

## Files

- `references/craft.md`: read before you design: loudness, shape, value, colour, timing, readability, safety.
- `references/techniques.md`: read when you need a flipbook, erosion, trail, slash arc, shockwave, soft particles, decal or hit flash.
- `references/engines.md`: read when you choose live, baked or shader, or a feature is missing on the web.
- `references/multiplayer.md`: read when more than one player sees the effect.
- `references/sources.md`: read when you need the page behind a claim.
- `boilerplate/effect-events.ts`: copy for event age, order, duplicates, prediction and refusal.
- `boilerplate/effect-budget.ts`: copy to cap effects by priority and quality tier.
- `boilerplate/seeded-rng.ts`: copy for one random stream per layer.
- `boilerplate/three-effects.ts`: copy, with `seeded-rng.ts`, for seekable GPU sprites, erosion, slash arc and ring in three.js.
- `boilerplate/phaser-effects.ts`, `boilerplate/pixi-effects.ts`, `boilerplate/effect-math.ts`: copy for a seeded, pooled emitter and a sheet player. The first two need `effect-math.ts`, which needs `seeded-rng.ts`.
- `boilerplate/godot_effects.gd`, `boilerplate/erosion.gdshader`: copy for seeded, seekable particles and erosion in Godot.
- `boilerplate/UnityEffects.cs`: copy into a Unity project. Checked against the docs only.
- `boilerplate/anim-types.ts`: the frame contract, the same file as in `game-sprites`.

The core and the effects are in `scripts/vfx/` and `scripts/fx/`; they run in Bun and in the browser with no dependencies. `bun scripts/gallery.ts` plays every effect live on a local page, with ramps, seed, background and a frame by frame timeline. `NOTICE.md` holds the licence of the code they are ported from.

## Related skills

- `game-sprites`: the character, its sockets and the frame the blow lands on.
- `game-feel`: hit-stop, shake, impact frames and the order of layers in a hit.
- `game-state-sync`: the render tick, prediction and `ClockSync`.
- `game-rendering`: bloom, decals, fog and the order of the post chain.
- `game-performance`: overdraw, pooling and shader compile stalls.
- `game-testing`: blind review and picture comparison.
- `elevenlabs-sound-music`: the sound of the same event.
