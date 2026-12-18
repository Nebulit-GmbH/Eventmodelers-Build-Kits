#!/usr/bin/env bash
# Fast, unproved build of the whole app. Needs a built Rattle checkout: RATTLE_HOME=<repo>/rattle
# (with build/rattle and the bazel-bin/library/*.rti files, see rattle/README.md "Building without proofs").
set -euo pipefail
: "${RATTLE_HOME:?set RATTLE_HOME to the rattle/ folder of your anthropics/rattle checkout}"
libs=core,os,access,heap,global,alloc,std
args=()
for c in ${libs//,/ }; do args+=("$c=$RATTLE_HOME/bazel-bin/library/$c/$c.rti"); done
mkdir -p build
"$RATTLE_HOME/build/rattle" build --unproved --crate-name app --output build/app \
  --library-crates "$libs" "${args[@]}" app=src/main.rt,core,std
echo "built build/app"
