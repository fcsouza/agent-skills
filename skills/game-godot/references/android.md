# Android export, screens and icons

Facts from a portrait Android game on Godot 4.7.2, checked 2026-12-03. Names of export options come from `platform/android/export/export_plugin.cpp` at 4.7.2-stable.

## Screen size on tall phones

`display/window/stretch/aspect = "keep"` letterboxes on 19.5:9 and 20:9 phones. Use the portrait recipe from Godot's multiple-resolutions page:

- Base size 720x1280, stretch mode `canvas_items`, aspect `expand`.
- Place UI with anchors, not fixed positions.
- The extra area on tall screens is drawn. Backgrounds need bleed art larger than the base size, or the edge shows.
- For notches and cutouts, read `DisplayServer.get_display_safe_area()` and set the Android export option `screen/edge_to_edge`.

## Boot splash

The Godot logo shows at startup. Remove it with a project boot splash (`application/boot_splash/image`) or the Android export option `splash_screen/disable_godot_boot_splash`.

## Launcher icon

Launchers crop the icon to a circle or squircle, so only the middle 66% shows. Set the adaptive layers in the export preset:

| Option | Content |
|---|---|
| `launcher_icons/main_192x192` | The plain icon |
| `launcher_icons/adaptive_foreground_432x432` | Art inside the middle 276 px, transparent around it |
| `launcher_icons/adaptive_background_432x432` | Full-bleed background |
| `launcher_icons/adaptive_monochrome_432x432` | Single-colour layer for themed icons |

## Gradle build

- `godot --headless --path . --install-android-build-template --export-debug "Android" out.apk` installs the template at export time.
- Ignore `/android/` in `.gitignore`, with the leading slash. An unanchored `android/` also ignores add-on folders such as `addons/sentry/bin/android`.
- The 4.7.2 template uses Gradle 8.11.1. Gradle's compatibility matrix says that version runs on JDK up to 23; JDK 24 needs Gradle 8.14 and JDK 25 needs Gradle 9.1. Godot asks for JDK 17, and JDK 21 works. Do not move the JDK past what the template's Gradle supports.
- Size: a Gradle debug APK came out at 134 MB, against 80 MB without Gradle, for 10 MB more content. Measure the release AAB, not the debug APK, before judging size.
- Add the export permission `permissions/access_network_state` when an add-on (Sentry logs it missing) reads network state. `INTERNET` stays required for any networking.

## Installing on a device

Xiaomi and Redmi phones fail `adb install` with `INSTALL_FAILED_USER_RESTRICTED` until "Install via USB" is on in developer options and the prompt on the device is accepted.
