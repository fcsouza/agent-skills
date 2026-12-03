# Android export, screens and icons

Facts from a portrait Android game on Godot 4.7.2, checked 2026-12-03. Names of export options come from `platform/android/export/export_plugin.cpp` at 4.7.2-stable.

## Screen size on tall phones

`display/window/stretch/aspect = "keep"` letterboxes on 19.5:9 and 20:9 phones. Use the portrait recipe from Godot's multiple-resolutions page:

- Base size 720x1280, stretch mode `canvas_items`, aspect `expand`.
- Place UI with anchors, not fixed positions.
- The extra area on tall screens is drawn. Backgrounds need bleed art larger than the base size, or the edge shows.
- For notches and cutouts, read `DisplayServer.get_display_safe_area()` and set the Android export option `screen/edge_to_edge`.

A pattern that worked for a game already laid out with fixed positions on 720x1280, without rewriting every screen to anchors:

- **Stage.** The root keeps a 720x1280 `stage` Control centred in the viewport, and every screen and panel is added to it. Positions inside screens stay as they were.
- **Room.** On `size_changed`, the root works out the visible rect and the safe rect in stage coordinates. The safe rect is `get_display_safe_area()` times `viewport_size / window_size`, minus the stage's offset, and only on `OS.has_feature("mobile")`; on desktop it returns the screen's usable area. Refit again after the first frame (`call_deferred`) and on `NOTIFICATION_APPLICATION_RESUMED`, since Android may report the safe area late.
- **Edges.** Top bars and bottom buttons store their design y in a meta and move by the safe rect's top or bottom room. A node inside a Container cannot be pinned this way, because the Container resets its position.
- **Shades.** A panel's shade spans the visible rect, not the stage, so it covers and catches taps in the room around the stage. Taps there must still do the screen's job: forward the shade's `gui_input` to the panel's handler (tap to continue, tap to close), and give a full-screen tap game a transparent tap layer that spans the room.
- **Backgrounds with bleed.** Make each full-screen background 1080x1920 with the 720x1280 scene in the middle, pixel for pixel, and centre it on the stage at its own size, never scaled. Everything placed on the scene stays aligned, and 20:9, 21:9 and 3:4 all fill. An image model can paint the margin: pad the original onto a 1080x1920 canvas with a flat grey border, ask it to continue the scene into the border, then paste the original back on top with a feathered mask about 28 px wide. The seams did not show on eight backgrounds.
- **Coordinates.** Once the stage is offset, `get_global_rect()` no longer equals a screen's local coordinates. Code that hands rects between nodes, such as a tutorial pointer, should subtract the receiver's `global_position`.

Test other aspect ratios on desktop with a small window of the same shape, such as `--resolution 405x900` for 20:9 or `540x720` for 3:4. A window taller than the monitor gets clamped to another aspect, so `--resolution 720x1600` on a laptop tests nothing.

## Boot splash

The Godot logo shows at startup. Remove it with a project boot splash (`application/boot_splash/image`) or the Android export option `splash_screen/disable_godot_boot_splash`.

## Launcher icon

Launchers crop the icon to a circle or squircle. Android sizes each layer at 108x108 dp and never clips the middle 66x66 dp, so on a 432 px layer keep the key art inside the middle 264 px. Set the adaptive layers in the export preset:

| Option | Content |
|---|---|
| `launcher_icons/main_192x192` | The plain icon |
| `launcher_icons/adaptive_foreground_432x432` | Art inside the middle 264 px, transparent around it |
| `launcher_icons/adaptive_background_432x432` | Full-bleed background |
| `launcher_icons/adaptive_monochrome_432x432` | Single-colour layer for themed icons |

## Gradle build

- Turn the Gradle build on with the export option `gradle_build/use_gradle_build=true`. Then `godot --headless --path . --install-android-build-template --export-debug "Android" out.apk` installs the template at export time.
- Ignore `/android/` in `.gitignore`, with the leading slash. An unanchored `android/` also ignores add-on folders such as `addons/sentry/bin/android`.
- The 4.7.2 template uses Gradle 8.11.1. Gradle's compatibility matrix says that version runs on JDK up to 23; JDK 24 needs Gradle 8.14 and JDK 25 needs Gradle 9.1. Godot asks for JDK 17, and JDK 21 works. Do not move the JDK past what the template's Gradle supports.
- Size: a Gradle debug APK came out at 134 MB, against 80 MB without Gradle, for 10 MB more content. Measure the release AAB, not the debug APK, before judging size.
- Add the export permission `permissions/access_network_state` when an add-on (Sentry logs it missing) reads network state. `INTERNET` stays required for any networking.

## Installing on a device

Ask before taking `adb exec-out screencap` of a person's own phone: it captures whatever is on screen, such as the lock screen, notifications or an open email, and not only the game. Have them open the app and look, or capture only after they say the game is in front.

Xiaomi and Redmi phones fail `adb install` with `INSTALL_FAILED_USER_RESTRICTED` until "Install via USB" is on in developer options and the prompt on the device is accepted.
