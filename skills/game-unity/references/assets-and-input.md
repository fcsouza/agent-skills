# Assets and input

Checked against the Unity package lists: 6000.3 and 6000.6 on 2026-11-14, 6000.7 on 2026-12-28.

| Package | 6.3 and 6.6 | 6.7 |
|---|---|---|
| Input System | 1.20 | 6.7, a core package that ships with the Editor |
| Addressables | 4.2 | 5.0 |
| Localization | 1.5 | built into the Editor; package 2.0 is optional |

## Input: the Input System package

The legacy Input Manager is deprecated and will be removed. Use the Input System package (`com.unity.inputsystem`). Its manual names three workflows:

- **Actions**, the recommended workflow: define actions (Move, Fire) and bind them to devices, so code reads an action, not a key.
- **Actions with the `PlayerInput` component**: adds callbacks and multiplayer features.
- **Reading device state directly** from a script: for fast prototypes or single-platform apps.

Rules for this pack (this skill's):

- Sample actions into the input struct that `game-state-sync` sends each tick. The server validates it (`game-anti-cheat`); never send positions or results.
- Read input in `Update`, not `FixedUpdate`: a press that lands between two fixed steps can be missed or counted twice, and the network tick runs from `Update` (networking.md).
- Read the docs of the version your Editor uses: `com.unity.inputsystem@6.7` on 6.7, `@1.20` before it.

## Content loading: Addressables

Addressables is the content-loading package: 5.0 on 6.7, 4.2 on 6.3 and 6.6.

- In CI, build content with `AddressableAssetSettings.BuildPlayerContent`. Clear old results first: call `ClearCachedData` on the data builder and `BuildCache.PurgeCache(false)` (the `false` skips a confirmation dialog). Stale cache files cause inconsistent builds.
- When CI builds several platforms, restart Unity for each one, so scripts compile for each target.
- A Player build includes Addressables content only when the **Build Addressables on Player Build** setting is on. Otherwise build content as its own step before the Player.
- Use `Resources` only for small, always-needed assets: everything in it ships in the build and loads by name (this skill's rule).

## Assets from Blender

`game-blender` covers modelling, rigging and export. On the Unity side:

- Put imported files under `Assets/` and let Unity create their `.meta` files. Commit file and `.meta` together. Moving them later outside Unity means moving the `.meta` too.
- Change import settings in the Editor or through an editor script, never by editing the `.meta` text (this skill's rule; the `.meta` holds the import settings and the GUID references depend on).
- Unity's world is left-handed with `Vector3.forward` at (0, 0, 1). Check orientation and scale of every model after the first import.

## Localization

On 6.7 localization is built into the Editor and on by default: table collections per locale (Resource Tables window), and Smart Strings for placeholders and plurals. Install `com.unity.localization` 2.0 only to load tables through Addressables or to import and export CSV and XLIFF. On 6.3 and 6.6 the package (1.5) does all of it, with pseudo-localization, XLIFF, CSV and Google Sheets. Unity says a project's move from 1.x tables is one-way, so commit first. String IDs, plural rules and the translation process are in `game-localization`. Use the `localize-unity-project` skill if it is installed, otherwise https://docs.unity.com/en-us/engine/6000.7/manual/localization.md (6.7) or https://docs.unity3d.com/Packages/com.unity.localization@1.5/manual/index.html (6.3).
