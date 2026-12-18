#!/usr/bin/env bash
# THE gate: builds the whole crate and checks every proof. Exit 0 = verified.
set -euo pipefail
bazel build //:app
