# CI for a Godot client

Rules from a Godot 4.7.2 Android game (checked 2026-12-03). Commands and flags are in `game-godot/references/project-and-cli.md` and `android.md`.

1. **Import first.** Run `godot --headless --path . --import` before tests, so new `class_name` scripts resolve.
2. **Read the GUT log, not only its exit code.** With GUT 9.7.1, a test script that fails to compile is skipped and GUT still exits 0; a failed assert exits 1. Use `set -o pipefail` when piping through `tee`, fail the job on "SCRIPT ERROR" or "Parse Error" in the log with an `if grep ...; then exit 1; fi` (a `! grep` line does not stop a `bash -e` step), and fail when no "Passing Tests N" line with N above 0 appears. The snippet is in `game-godot/references/project-and-cli.md`. Do not run GUT with `-d`: it opens the debugger and waits.
3. **Tests need a clean `user://`.** A test that reads a default path passes on a developer machine and fails on a fresh runner. Run the suite on a runner with no saved game files to catch it.
4. **Android build.** The Gradle build, the `/android/` ignore rule, the JDK limit and APK size are in `game-godot/references/android.md`; which add-on binaries to commit is in `game-godot/references/sentry.md`.
