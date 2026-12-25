---
name: ui-ux-game
description: >-
  Covers in-game interface design: HUD, menus, tutorials and onboarding, input feedback, and accessibility options. Use when building or reviewing a game's HUD, menu, tutorial, settings screen or accessibility options. Not for web or app UI outside games.
---

# Game UI and UX

## Principles

1. Show only what the player needs now. Ask, for each element: what must the player know, what do they want to know, and what feedback gets that across. Cut the element if nothing answers. (Schell, ch. 13)
2. Answer every input at once. Keep input-to-first-feedback under about 100 ms; 50 ms reads as instant. Give some visible, audible or tactile result in the same frame, even if the full effect comes later. (Swink, ch. 2)
3. Keep one meaning per control and per color. The same button does the same thing on every screen.
4. Keep key state visible: health, progress, currency, status. Players should not have to guess what is happening.
5. Show every mode change in more than one way, such as color plus icon plus sound. Keep overlapping modes on different input channels. (Schell, ch. 13)
6. Design accessibility in from the first screen. Do not add it after launch.
7. Size touch targets at 44 by 44 CSS pixels where you can. WCAG 2.2 sets 24 by 24 as the minimum (level AA) and 44 by 44 as the enhanced size (level AAA).

Minimal interfaces work. ICO has no health bars, no score and no map; the player holds Yorda's hand with a button. Super Mario Bros World 1-1 teaches with the placement of blocks, goombas and pipes. Both are secondary accounts, so treat them as examples, not rules. See `references/sources.md`.

## Pick a pattern

| Need | Pattern |
|---|---|
| Always-visible state | HUD overlay, fixed position, small footprint |
| Quick action choice | Radial menu on hold or right-click |
| Many systems | Tabs with badges for new content |
| Confirm or important info | Modal dialog; it blocks play, so use it sparingly |
| Non-critical update | Toast that dismisses itself and stacks |
| Detail on demand | Tooltip on hover or long-press |
| Advancement | Progress bar, linear or radial, with milestones |
| Item management | Grid with drag-drop, sort, filter and search |

Copy `boilerplate/hud-components.ts` when you need typed HUD element shapes (health bar, resource display, notification queue, minimap, tooltip, crosshair, action bar). It has no dependencies.

## Phone screens

- Tall phones (19.5:9 and 20:9) are taller than a 9:16 base. Letterboxing wastes the screen; instead let the view expand, anchor UI to the edges, and draw backgrounds larger than the base size so the extra area is not empty.
- Keep controls out of notches and cutouts: read the platform's safe area and inset the HUD by it.
- Replace the engine's default splash screen with the game's own.
- Make the app icon work when cropped to a circle: keep the art inside the middle two thirds.

Godot settings for each point are in `game-godot/references/android.md`.

## Onboarding

Apply these rules from Hodent's GDC 2016 talk. Each is a rule of thumb from one author, not a measured law.

- Teach at most three things at the same time.
- Give the reason for a rule before the detail.
- Do not punish the player while they are still learning something.
- Show tutorial text when the player can act on it. Text on a loading screen is rarely remembered.
- Do not offer false affordances: an item that looks useful but is not misleads the player and makes the right lesson harder.

## Usability review

Check each screen against Hodent's seven pillars (adapted from Nielsen's heuristics): signs and feedback, clarity, form follows function, consistency, minimum workload, error prevention and recovery, flexibility and accessibility.

## Check screens at many widths

Do this before you show a screen. A phone and a desktop width are not enough: screens checked at those two still shipped with stretched item pictures at 774 px, the width of a side pane.

1. Use at least nine widths, with short heights among them: 360, 390, 620, 774, 900, 1024, 1280, 1440 and 1920.
2. Let a script look for defects. `boilerplate/visual-check.mjs` reports, among others: a picture whose rendered ratio differs from its natural one, a box cut at the side by the window or a scrolling parent, text over text, a label touching its value, text squeezed into five lines, a button under 44 px, and the main button off screen (mark it with `data-main-button`, or pass `mainButton`). The 44 px line is the stricter target (WCAG AAA); the minimum is 24 px (AA). The screenshot and the checks for cut boxes and overlaps cover only what is inside the window: on a page that scrolls, scroll and take another shot.
3. Prove each new check on a broken version first. A check that has never failed proves nothing.
4. Do not read a clean result as a pass. A DOM check cannot see inside a canvas: it reported no defect while a panel covered every hero and the boss at one width. Expose the positions of what the canvas draws and check them too.
5. Look at every screenshot yourself.

Two causes to look for first:

- A 1408x768 picture resized to a square is squeezed. Crop or pad it to a square first.
- An `<img>` with `width` and `height` attributes keeps the attribute height unless CSS sets `height: auto`, even with `aspect-ratio`.

## Accessibility

Read `templates/accessibility-checklist.md` when you design or test a settings or accessibility screen. Every item in it traces to the Game Accessibility Guidelines or to WCAG 2.2.

## Pitfalls

- UI soup: so many elements that the player cannot focus.
- Tutorial wall: text before the player has done anything.
- Hidden state: critical information not on screen.
- Inconsistent controls: one button, different actions on different screens.
- Slow feedback: nothing visible within about 100 ms of input.
- A wait over about 10 seconds with no progress display. This limit comes from Nielsen's general interface research, not from games.
- Accessibility bolted on at the end.

## Files

- `boilerplate/visual-check.mjs`: copy when you need to check screens at many widths. It serves a folder, takes a screenshot at each width and lists the defects. Needs Bun and `playwright`.
- `references/sources.md`: read when you need the page behind a claim above.

## Related skills

- `game-design-fundamentals` (feedback loops and rewards)
- `level-design` (tutorial levels)
- `elevenlabs-sound-music` (audio feedback)
- `game-godot` (stretch, safe area, splash and icon settings)
- `game-localization` (text expansion, right-to-left layout, string IDs for HUD text)
