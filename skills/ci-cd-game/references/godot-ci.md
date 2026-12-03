# CI for a Godot client

Rules from a Godot 4.7.2 Android game (checked 2026-12-03). Commands and flags are in `game-godot/references/project-and-cli.md` and `android.md`.

1. **Import first.** Run `godot --headless --path . --import` before tests, so new `class_name` scripts resolve.
2. **Read the GUT log, not only its exit code.** GUT skips a test script that fails to compile and still exits 0. Fail the job on "SCRIPT ERROR" or "Parse Error" in the log, and when no "Passing Tests N" line with N above 0 appears. GUT exits 1 on a failed assert. Do not run GUT with `-d`.
3. **Tests need a clean `user://`.** A test that reads a default path passes on a developer machine and fails on a fresh runner. Run the suite on a runner with no saved game files to catch it.
4. **Android build.** Use `--install-android-build-template --export-debug "Android" out.apk`. Keep the JDK within what the template's Gradle supports: Godot 4.7.2 uses Gradle 8.11.1, which runs on JDK up to 23. Godot asks for JDK 17; JDK 21 works.
5. **Ignore `/android/` with the slash.** `android/` alone also ignores `addons/*/bin/android`, and the add-on's native files vanish from the commit.
6. **Commit only the add-on platforms you test.** For sentry-godot, that is Android arm64, macOS and Linux x86_64 for CI, not the 127 MB all-platform zip.
7. **Measure the release AAB.** A Gradle debug APK was 134 MB against 80 MB without Gradle.
