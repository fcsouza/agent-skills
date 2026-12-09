#!/usr/bin/env bash
# Run the nano-banana-3 trigger evals. See tools/eval-suite.sh.
# Usage: tools/eval-nano-banana-3.sh [claude plugin eval options...]
#   e.g. tools/eval-nano-banana-3.sh --concurrency 4
set -euo pipefail
exec "$(dirname "$0")/eval-suite.sh" nano-banana-3 "$@"
