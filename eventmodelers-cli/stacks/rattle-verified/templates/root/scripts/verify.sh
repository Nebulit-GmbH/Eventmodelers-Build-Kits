#!/usr/bin/env bash
# Fast proof loop for one function or prefix: ./scripts/verify.sh decide_register_customer
# Prints each open goal, the facts it may use and the text to paste. Gives no verdict.
set -euo pipefail
. "$(dirname "$0")/docker-env.sh"  # compiler in Docker where it does not run natively
bazel run //:app.dev -- --only "${1:?function name or prefix}"
