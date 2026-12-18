#!/usr/bin/env bash
# Runs the crate's #[test] functions. Slice-scoped: ./scripts/test.sh <context>::<slicename>
# (bazel runs them through rattle_test; the filter is passed through to the test runner).
set -euo pipefail
if [ $# -gt 0 ]; then
  bazel test //:app_test --test_arg="$1" --test_output=errors
else
  bazel test //:app_test --test_output=errors
fi
