# What makes an effect read well

Sources are named per rule. "Our rule" means this pack's judgment, with no outside source. Numbers marked "starting value" need a playtest.

## Pick

| Need | Section |
|---|---|
| The effect is noisy, or everything shouts | Hierarchy |
| It looks like a blob | Shape |
| It vanishes on snow or sand, or looks muddy | Value and colour |
| It feels weak or slow | Timing |
| Players miss hits or cannot see each other | Readability |
| Strobes, red flashes, colour-blind players | Safety |

## Hierarchy

- One primary element carries the game signal: where, how big, whose. Give it the highest value, contrast, opacity, a clear silhouette and the strongest motion. Everything else is secondary: smaller, softer, dimmer. (Riot VFX style guide)
- Loudness follows importance: idle, basic attack, defensive, damage, game changer, ultimate. Turn size, shape, timing, value, saturation and opacity up in that order. (Riot)
- How: list the layers and mark one primary. In `effect-budget.ts` it is `role: 'primary'`, a telegraph or hit area is `'always'`, the rest is `'secondary'`.
- Check: drop every secondary layer. The effect must still say what happened.

## Shape

- Use simple silhouettes. Point the long axis along the motion. Stretch or smear fast particles. (Riot)
- Taper: thick at the contact end, thin at the tail. A crescent beats a ring sector of even width. (Our rule, read from pixelfx's slash.)
- Die by shape, not only by fade: a tail catches the head, a ring breaks into arcs, sparks shrink. A long linear fade reads as haze. (Our rule; `erode()` in `boilerplate/three-effects.ts`.)
- Uneven beats symmetric: vary length, speed and life per particle. (Our rule)
- Check: fill the effect with one flat colour. You should still know what it is.

## Value and colour

- Avoid 0% and 100% value and saturation. Effects may use a wider range than characters, and the environment stays narrow. (Riot)
- Prefer neighbouring hues. With two complementary hues, make one clearly secondary. (Riot)
- Ramp by age: bright and pale when young, saturated, then dark. White only on the young leading edge. (Our rule)
- Additive light disappears on a light background. Use premultiplied alpha so one material can add in places and cover in others. (Julian Love's Diablo technique, as noted in a GDC 2013 roundtable.)
- Check, our rule: view it in greyscale, on your lightest and your darkest tile, and with eight copies at once.

## Timing

- Every effect has anticipation, contact and dissipation. Use curves, not straight lines. Keep the linger short. (Riot)
- Starting values, our rule: flash under 0.1 s; a slash sweeps in 0.06 s, holds 0.06 s, clears in 0.2 s; a hit spark is gone by 0.3 s.
- The contact frame lands on the game's hit tick. Start earlier by the length of the anticipation: the server's telegraph gives you that time (`game-feel`, telegraphing).
- Hitstop, shake and impact frames belong to `game-feel`.
- Check, our rule: capture frames at 0.02, 0.06, 0.12, 0.2, 0.3 and 0.45 s. The strongest frame is in the first quarter of the life.

## Readability

- The drawn area matches the real hit area, on the ground plane. (Riot)
- A telegraph is never dropped by quality settings, never hidden behind cosmetics, and never only a colour. (Our rule; `effect-budget.ts` keeps `'always'` layers.)
- Remote players' cosmetics rank below your own and below every threat. (Our rule: give them a lower `priority`.)
- Check: record a crowded fight and ask a player to point at what hit them.

## Safety

- WCAG 2.3.1: no more than three general flashes and no more than three red flashes in any second, unless the flash is small. A general flash is a pair of opposing changes in relative luminance of 0.1 or more with the darker state under 0.80. The area limit is 0.006 steradians, about 21,824 CSS pixels (a quarter of a 341 x 256 block).
- A saturated red has R/(R+G+B) of 0.8 or more.
- Xbox Accessibility Guideline 118: fail at more than about three flashes a second over about 20% of the screen, for luminance and for red. High contrast stripes over about 20% of the screen also fail.
- Count all sources together: muzzle flashes, impact frames, lightning, damage vignettes, and two plays of one effect in the same second.
- Offer a reduce flashes setting, and start with flashes off under `prefers-reduced-motion` (`game-feel`, limits for flashes and motion).
- Never carry meaning by colour alone: add shape or pattern (a solid ring for allies, a spiked one for enemies) and let players change team colours. (Game Accessibility Guidelines)
- A frame check of your captures is a screen, not a certification.

## How to check an effect

1. Capture a strip of frames at fixed ages on a light and a dark background. Every effect here seeks to an age, so the strip is exact.
2. Ask someone, or an agent, who has not read the recipe what it is, where it hits and how strong it is.
3. Fix one kind of problem per round: shape, then value, then timing.
