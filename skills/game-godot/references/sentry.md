# Sentry in a Godot game

sentry-godot 2.5.1 supports Godot 4.5 and later. It was checked on 4.7.2 on 2026-12-03: the macOS editor and a Gradle Android build on Android 16. Alert rules are in `monitoring-game-ops/references/sentry-alerts.md`.

## What to ship

- The add-on needs Godot's Gradle Android build (`android.md`).
- The release zip is 127 MB for all platforms. Commit only the platforms you ship and test: Android arm64 `.so` and both `.aar`, macOS, and Linux x86_64 for CI.

## Start Sentry only when the player allows it

For a game with a parental or consent switch, the SDK must not start before the switch is on.

1. Set `sentry/options/auto_init=false`.
2. Set `application/run/main_loop_type` to a `SceneTree` subclass.
3. In its `_initialize()`, call `SentrySDK.init(func(options): ...)` only when the switch allows it.
4. Reach the SDK with `Engine.get_singleton("SentrySDK")`, so a build without the add-on still runs.
5. Add a `before_send` callback that returns `null` when the switch has turned off. Call `SentrySDK.close()` to stop the SDK.

## Android options

- `attach_log` fails with "Log file not found" unless file logging is on. Set `sentry/options/attach_log=false`, or enable file logging.
- Add the `permissions/access_network_state` export permission.
- The `{auto}` environment resolves to `editor_dev`, `editor_dev_run`, `export_debug`, `export_release` or `dedicated_server`. Filter alerts on `export_release`.
