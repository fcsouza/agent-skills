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
5. Start it only in an exported build: skip the init when `OS.has_feature("editor")` is true. Editor runs and headless test runs otherwise fill the project with errors no player saw.
6. Add a `before_send` callback that returns `null` when the switch has turned off. Call `SentrySDK.close()` to stop the SDK.

## Android options

- `attach_log` fails with "Log file not found" unless file logging is on. Set `sentry/options/attach_log=false`, or enable file logging.
- Add the `permissions/access_network_state` export permission.
- The `{auto}` environment resolves to `editor_dev`, `editor_dev_run`, `export_debug`, `export_release` or `dedicated_server`. Filter alerts on `export_release`.

## Reports from a children's game

Send the error and its stack, not a trail of what the child did. In sentry-godot 2.5.1, set in the init callback:

- `send_default_pii=false`.
- `max_breadcrumbs=0`. The add-on turns `print()` lines and errors into breadcrumbs by default (`breadcrumb_mask` is 143).
- On `godot_logger`: keep `event_mask` on errors, script errors and shader errors (1, 4 and 8; the default is 13), and set `breadcrumb_mask` and `log_mask` to 0, so no log line leaves as a breadcrumb or a Sentry Log (`log_mask` is 0 by default).
- Turn on "Prevent Storing of IP Addresses" in the Sentry project's Security & Privacy settings. Sentry's docs name it as the way to stop the server storing IPs; `send_default_pii` only governs what the SDK sends.

## Robot errors

Google Play's pre-launch robot runs on SwiftShader (`android.md`) and its errors arrive under `export_release`. In the init callback, read `RenderingServer.get_video_adapter_name()`, and when it contains "SwiftShader" in any case set `options.environment` to `prelaunch`. By then the SDK has already turned `{auto}` into a real name, so other GPUs keep it. Alerts stay on `export_release`; check `prelaunch` after each pre-launch report.

## Reading an event through the API

Observed with sentry-godot 2.5.1 on 2026-12-04: errors from Godot's logger arrived with `stacktrace: null` on the event's `exception` entry. The GDScript frames, with file and line, were in the `threads` entry, on the thread marked `crashed`.
