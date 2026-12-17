#!/usr/bin/env bash
# Run one eval suite from evals/<suite>/. The repo root is a marketplace, not a
# plugin, so `claude plugin eval .` finds no skills. This builds a throwaway
# plugin, then runs the suite against it. The plugin holds the skills the
# marketplace lists under a plugin named <suite>, or the one skill in
# skills/<suite> when the marketplace has no plugin of that name.
# Usage: tools/eval-suite.sh <suite> [claude plugin eval options...]
#   e.g. tools/eval-suite.sh game-dev --case 'trigger-*' --concurrency 4
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
suite="${1:-}"
suite="${suite%/}"
if [[ -z "$suite" || "$suite" == results || ! -d "$root/evals/$suite" ]]; then
  echo "usage: tools/eval-suite.sh <suite> [claude plugin eval options...]" >&2
  echo "suites: $(cd "$root/evals" && ls -d */ | tr -d / | grep -v '^results$' | tr '\n' ' ')" >&2
  exit 2
fi
shift

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

mkdir -p "$work/.claude-plugin" "$work/skills" "$work/evals"
printf '{"name":"%s","version":"0.0.0","description":"%s eval copy"}\n' "$suite" "$suite" \
  >"$work/.claude-plugin/plugin.json"

skills="$(bun -e '
const m = await Bun.file(process.argv[1]).json();
const p = m.plugins.find((x) => x.name === process.argv[2]);
// Skill paths are relative to the plugin source; print them from the repo root.
const base = (p?.source ?? "./").replace(/^\.\//, "").replace(/\/$/, "");
for (const s of p?.skills ?? []) {
  const rel = s.replace(/^\.\//, "");
  console.log(base ? `${base}/${rel}` : rel);
}
' "$root/.claude-plugin/marketplace.json" "$suite")"
if [[ -z "$skills" ]]; then
  skills="skills/$suite"
fi
while IFS= read -r skill; do
  cp -R "$root/${skill#./}" "$work/skills/"
done <<<"$skills"

cp -R "$root/evals/$suite" "$work/evals/"
status=0
claude plugin eval "$work" --trust-plugin "$@" || status=$?
# Keep the reports: the temp plugin is deleted on exit.
if [[ -d "$work/evals/results" ]]; then
  mkdir -p "$root/evals/results"
  cp -R "$work/evals/results/." "$root/evals/results/"
  echo "Reports copied to evals/results/ (git-ignored)."
fi
exit "$status"
