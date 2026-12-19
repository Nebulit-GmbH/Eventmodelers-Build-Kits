#!/usr/bin/env bash
# THE gate: builds the whole crate and checks every proof. Exit 0 = verified.
set -euo pipefail
. "$(dirname "$0")/docker-env.sh"  # compiler in Docker where it does not run natively
bazel build //:app
