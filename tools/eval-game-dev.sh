#!/usr/bin/env bash
# Run the game-dev eval suite. See tools/eval-suite.sh.
# Usage: tools/eval-game-dev.sh [claude plugin eval options...]
#   e.g. tools/eval-game-dev.sh --case 'trigger-*' --concurrency 4
set -euo pipefail
exec "$(dirname "$0")/eval-suite.sh" game-dev "$@"
