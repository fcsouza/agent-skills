# Interface principles

Each term: what it is, how to apply it in a game, where it pays, how to check it. Full citations are in `sources.md`. "This skill's rule" marks a choice no source states. A number marked "starting value" has no source: tune it by playtest.

## Pick a term

| Symptom or need | Term |
|---|---|
| New players freeze in front of a full screen | Progressive disclosure |
| Players open the wrong tab or branch to find something | Information scent |
| The important number gets lost | Visual hierarchy, Gestalt principles |
| Mis-taps, slow targeting | Fitts's law |
| A decision under time pressure takes too long | Hick's law |
| "What did that rune do?" | Recognition over recall |
| Same button, different result on another screen | Consistency / standards |
| Players predict the wrong outcome | Mental model |
| Players lose their place in menus or on the map | Wayfinding, Minimap / compass, Waypoints / markers |
| A key hint shows the wrong button | Contextual prompts |
| Menus do not work with a pad or keyboard | Focus states / controller navigation |
| Text is unreadable on a handheld or TV | Legibility at distance, Safe area / overscan |
| Some players cannot see, hear or press | Accessibility |
| The layout breaks in another language | Localization |

## Structure and attention

### Progressive disclosure
What: show the few options most players need first; open the rest on request.
Apply: in a shop, show item, price and the one stat that differs. "Details" opens the full stat block. In a skill tree, show owned nodes, their neighbours and silhouettes beyond. Unlock a system's tab when the player first gets its resource, with a "new" badge. Keep one extra level: deeper stacks get lost (NN/g warns that more than two levels tends to hurt).
Best on: RPGs, strategy, crafting, settings screens. Skip it for stats compared mid-fight, and never hide the price or a drop rate behind a second tap.
Check: a new player buys an item without opening details; a veteran reaches any hidden option in one step.

### Information scent
What: how well a label, icon or preview tells the player what is behind it before they open it.
Apply: name tabs by content ("Potions", "Sell junk"), not by lore ("The Vault"). Put a count or preview on the entry: "Quests (2 ready)", a dot on the skill tree when a point is unspent, the reward icon on a map node. On a locked door or branch, show what it needs.
Best on: deep menus, hub screens, world maps, mail and event lists. Skip hints where mystery is the point, such as a secret area.
Check: ask a tester "where would you change your helmet's colour?" and count wrong first picks.

### Visual hierarchy
What: the eye reads elements in the order of their importance, set by contrast, size and grouping.
Apply: give each screen one primary element: health in combat, the buy button and price in a shop. Raise it with value contrast and size, and lower everything else (dim, smaller, at the edge). Limit yourself to about three levels of size (starting value). Keep the brightest colour for danger or action, and do not reuse it as decoration.
Best on: HUDs over busy 3D scenes, where an outline or backing plate keeps the level readable. Costs art freedom: ornate frames compete with content.
Check: the squint test. Blur a screenshot; the primary element must still stand out (NN/g).

### Gestalt principles
What: people group what is close, alike, enclosed or moving together.
Apply: proximity: keep health, shield and buffs in one cluster; put more space between clusters than inside them. Similarity: one shape per item class (consumables round, gear square). Common region: a panel around "your offer" and another around "their offer" in a trade. Common fate: party frames that shake together when the party takes a shared effect.
Best on: inventories, trade windows, action bars, crafting. Proximity beats colour as a grouping cue (NN/g), so spacing first, tint second.
Check: a stranger circles the groups on a screenshot; their circles match yours.

## Speed and memory

### Fitts's law
What: time to reach a target grows with distance and shrinks with target width: `MT = a + b log2(D/W + 1)`.
Apply: make frequent targets big and near where the pointer or thumb already is. Put touch action buttons in the lower corners. Open a radial or context menu at the cursor. With a mouse, screen edges and corners are easy to hit; on touch they are not (NN/g). The hit area may be larger than the icon.
Best on: touch controls, inventory drag and drop, RTS command cards. It does not describe D-pad or focus navigation, where cost is the number of presses.
Check: log mis-taps next to "Sell" or "Delete"; move or enlarge the target that gets them.

### Hick's law
What: choosing among equally likely options takes longer as they grow, about with the logarithm of the count.
Apply: in timed choices, offer few: three level-up cards, one radial wheel of 8 or fewer (starting value). Group a long list into categories and highlight the recommended pick. Keep positions fixed so practice replaces choosing.
Best on: combat quick menus, roguelite picks, dialogue on a timer. It does not predict scanning an unsorted list, which grows linearly, so a 200-item inventory needs sort and search, not a formula.
Check: measure time from menu open to selection before and after the change.

### Recognition over recall
What: let players pick from what they see instead of remembering it.
Apply: show the recipe's ingredients with owned counts, not a recipe name. Compare the hovered sword with the equipped one, side by side. Keep the quest objective one button away. Show the icon with its name until the player has learned it. Rebinding screens list actions, and prompts show the current binding.
Best on: crafting, spell loadouts, long games resumed after weeks ("previously on" recap). Skip it where memory is the game: puzzle and deduction titles, or a hardcore mode without markers.
Check: a player returning after a week resumes without a wiki.

## Shared expectations

### Consistency / standards
What: the same thing looks and behaves the same everywhere, and follows what players already know from the platform and genre.
Apply: fix one map per action: confirm, back, tab left and right, compare, sell. Keep rarity colours and currency icons identical in HUD, shop and mail. Follow conventions: `Esc` and the pad's east button go back, WASD moves. Put these in one input-action table and one theme file.
Best on: every screen; it matters most where a mistake costs items. Break a convention only when the game's core idea needs it, and teach it.
Check: walk every screen with a pad and note each place "back" does something else.

### Mental model
What: what the player believes about how the system works. They act on the belief, not on your code.
Apply: find the belief before designing: ask testers to predict ("what happens to the old ring?"). Then match the screen to it, or show the difference. If the stash is shared across characters, say "Account stash" and draw it apart from the backpack. If damage is rounded or capped, show the final number in the tooltip.
Best on: economy, crafting, stacking buffs, save slots, anything server-side that the player cannot see. Do not explain internals players never act on.
Check: predictions match results in at least four of five testers (starting value).

## Finding the way

### Wayfinding
What: knowing where you are, where you can go and how to get there. This entry covers the interface; landmarks and paths in the world belong to `level-design`.
Apply: in menus, show the screen title, the highlighted tab and a back path. On a map, show "you are here", the region name and the tracked goal. Name doors and roads on signposts the same way the map names them. Reopen a menu where the player left it.
Best on: open worlds, MMOs, nested crafting and settings. Skip guidance on screen in games about getting lost.
Check: ask mid-task "where are you and how do you get back?".

### Minimap / compass
What: a small overhead map, or a strip of bearings, for places outside the view.
Apply: pick one by need. Minimap for tactics (enemies, allies, walls); compass for exploration (direction to the goal, eyes stay on the world). Draw only what the server told this client: hidden enemies must not be in the data (`game-anti-cheat`). Offer north-up or heading-up, size and zoom. Use shape as well as colour for ally and enemy. In three.js, draw it on a 2D canvas overlay rather than a second 3D pass (this skill's rule; cost in `game-performance`). The type is `MinimapState` in `boilerplate/hud-components.ts`.
Best on: shooters, RTS, MOBA, ARPG. It can pull eyes off the world; let players hide it.
Check: a tester reaches a goal behind them without stopping.

### Waypoints / markers
What: a mark that pins a place or target on screen or map.
Apply: track one quest by default. Clamp the marker to the screen edge with an arrow when the target is off screen; flip the direction when it is behind the camera (a behind-camera projection mirrors it). Fade it near the target so it does not cover it. Show distance in the player's units. Let players place their own, and relay party pings through the server with a rate limit (`redis-game-patterns`).
Best on: large 3D worlds, co-op, extraction games. Skip it where searching is the content, or offer an off switch.
Check: turn 360 degrees: the arrow always points the shorter way.

## Input devices

### Contextual prompts
What: a hint shown only when an action is possible, with the button of the device in use.
Apply: show "[button] Open" when in range and hide it when not. Store prompts by action name, never by key. Track the last device that produced input and swap glyphs at once; ignore stick noise inside the dead zone so it does not flicker. Web: pointer and key events versus polled gamepad buttons; `Gamepad.id` hints at the brand, but its format is not specified, so keep a generic glyph set. Steam: `GetGlyphPNGForActionOrigin` from Steam Input; Steam Deck Verified requires glyphs to match the active input. Unity: `PlayerInput.onControlsChanged`. Godot: check the class of the event in `_input`, and `Input.joy_connection_changed` for unplugging.
Best on: every multi-device game. Retire a teaching prompt after the player has done the action a few times.
Check: press a key, then a pad button, mid-prompt: the glyph follows.

### Focus states / controller navigation
What: one visible "selected" element that keys, D-pad and stick move, so every screen works without a pointer.
Apply:
- Initial focus: every screen and dialog sets one on open, on the safest choice ("Cancel" for delete).
- Spatial navigation: up, down, left, right go to the neighbour in that direction. Define edges: wrap or stop.
- Trap and restore: a modal keeps focus inside; closing it returns focus to the opener.
- Back: east button (`buttons[1]` in the standard mapping), `Esc`, Android back, browser back. One function closes the top layer.
- Visible state: scale or outline plus colour, clear at TV distance. Keep it after a mouse hover moves away.

HTML overlay: use real `<button>`s. `dialog.showModal()` makes the rest inert, takes focus (mark the target `autofocus`), closes on `Esc` and returns focus. The Gamepad API only gives state to poll, so your loop must move focus with `element.focus({ focusVisible: true })`; without the option the browser may hide the ring after a mouse click. Canvas UI (Phaser, PixiJS): you own a focus graph, and screen readers see nothing unless you mirror it in DOM.
Godot 4: `focus_neighbor_left` (and the other sides), `grab_focus.call_deferred()` in `_ready`, `NOTIFICATION_WM_GO_BACK_REQUEST` on Android.
Unity 6: UI Toolkit `element.Focus()`, `NavigationMoveEvent`, `NavigationCancelEvent`; uGUI `EventSystem.current.SetSelectedGameObject` and `Selectable` navigation set to Explicit where Automatic picks wrong.
Best on: console, Steam Deck, TV. Touch-only games still need the back action.
Check: unplug the mouse and finish every flow, including error dialogs and reconnect banners.

## Seeing the screen

### Legibility at distance
What: text and icons readable on the smallest and farthest screen you ship to.

| Target | Minimum text height | Source |
|---|---|---|
| Steam Deck, at 1280x800 | 9 px required for Verified, 12 px recommended | Steamworks |
| Console on TV | 26 px at 1080p, 52 px at 4K | Xbox guideline 101 |
| PC and VR | 18 px at 1080p | Xbox guideline 101 |
| Mobile and streaming | 18 px at 100 DPI, scaled with DPI | Xbox guideline 101 |

Apply: size in units of screen height, offer text scale up to 200 percent, put a backing plate behind text over the 3D scene. Sony's size requirements are not public; not verified.
Best on: ports from PC to TV and handheld. It costs density: a PC inventory often needs another layout, not smaller text.
Check: read a screenshot on the real device at play distance.

### Safe area / overscan
What: the part of the screen free of notches, rounded corners, system bars and a TV's cropped edges.
Apply: draw backgrounds to the edges; keep text and controls inside. Web: add `viewport-fit=cover` to the viewport meta, then pad the HUD root with `padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)`. Canvas games read those values from a CSS variable and offset the HUD. TV: keep essentials 5 percent in from each edge (Microsoft gives 48 by 27 units on a 960x540 canvas), or offer a margin slider. Godot: `DisplayServer.get_display_safe_area()`, see `game-godot`. Unity: `Screen.safeArea`, origin at the bottom left.
Best on: phones, TV. Desktop windows need none.
Check: notched device in both orientations; a TV with overscan on.

## Every player

### Accessibility
What: options and design that let players with different sight, hearing, movement and attention play.
Apply: work through `templates/accessibility-checklist.md`: remapping, subtitles, colour-blind support, text size, camera shake and motion blur switches. On the web, read `prefers-reduced-motion` as the default for the motion settings and let the game's own setting override it.
Best on: every game; cheapest at design time. Some assists change competition: in ranked play, decide per option and say so.
Check: play one session muted, one in greyscale, one with one hand.

### Localization
What: the interface works in each language and region you ship.
Apply: see `game-localization` for string IDs, plurals, fonts and right-to-left layout. For the layout: let buttons grow with the text, never bake words into art, and test with a pseudo locale.
Best on: any game sold outside one language; retrofitting canvas text is the costly case.
Check: the pseudo locale clips nothing.
