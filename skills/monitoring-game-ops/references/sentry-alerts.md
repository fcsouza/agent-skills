# Sentry alert rules with the Sentry CLI

Checked with `sentry` 0.47 on 2026-12-03, for a Godot game that reports crashes through sentry-godot (`game-godot/references/sentry.md`).

- Issue alert rules use the workflow format.
- `--environment` fails until that environment has received at least one event. Until then, filter with a `tagged_event` condition on `environment` instead.
- Frequency conditions such as `event_frequency_count` are not triggers. Do not use one as the only trigger of a rule.
- Metric alerts also need an existing environment.
- Godot's `{auto}` environment resolves to `editor_dev`, `editor_dev_run`, `export_debug`, `export_release` or `dedicated_server`. Alert on `export_release` only, so editor and debug runs do not page anyone.
