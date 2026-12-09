#!/usr/bin/env bash
# Run the nano-banana-3 trigger evals. The repo root is a marketplace, not a
# plugin, so `claude plugin eval .` finds no skills. This builds a throwaway
# plugin that holds the one skill, then runs evals/nano-banana-3 against it.
# Usage: tools/eval-nano-banana-3.sh [claude plugin eval options...]
#   e.g. tools/eval-nano-banana-3.sh --concurrency 4
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

mkdir -p "$work/.claude-plugin" "$work/skills" "$work/evals"
printf '{"name":"nano-banana-3","version":"0.0.0","description":"nano-banana-3 eval copy"}\n' \
  >"$work/.claude-plugin/plugin.json"
cp -R "$root/skills/nano-banana-3" "$work/skills/"
cp -R "$root/evals/nano-banana-3" "$work/evals/"

status=0
claude plugin eval "$work" --trust-plugin "$@" || status=$?
# Keep the reports: the temp plugin is deleted on exit.
if [[ -d "$work/evals/results" ]]; then
  mkdir -p "$root/evals/results"
  cp -R "$work/evals/results/." "$root/evals/results/"
  echo "Reports copied to evals/results/ (git-ignored)."
fi
exit "$status"
