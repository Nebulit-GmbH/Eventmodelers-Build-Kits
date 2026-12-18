#!/usr/bin/env bash
# #[test]s, all or one slice: ./scripts/test.sh <context>::<slice>
set -euo pipefail
if [ $# -gt 0 ]; then bazel test //:app_test --test_arg="$1" --test_output=errors
else bazel test //:app_test --test_output=errors; fi
