# Rattle event-sourced app

Slices generated from an Eventmodelers board, written in the Rust dialect of
[Rattle](https://github.com/anthropics/rattle) (`#![dialect(Rust)]`, no contracts) on a small in-memory
event store. Decide/evolve functions are pure; every slice carries its GWT scenarios as `#[test]`s.

> **Research preview.** Rattle is unmaintained, not security audited, x86-64 Linux only, and building
> the compiler takes 4-6 hours (32 GiB RAM). Builds here use `proved = False` / `--unproved`: no
> verification guarantees. No HTTP, no persistence: the event store lives in process memory.

## Setup

1. Clone `github.com/anthropics/rattle` next to this project as `../rattle-src` and build it
   (`rattle/README.md`, "Building from source"). Adjust `path` in `MODULE.bazel` if it lives elsewhere.
2. `export RATTLE_HOME=<clone>/rattle` for `scripts/build.sh`.

## Commands

| | |
|---|---|
| `./scripts/build.sh` | unproved build of the whole app |
| `./scripts/test.sh` | all tests (`bazel test //:app_test`) |
| `./scripts/test.sh <context>::<slice>` | tests of one slice |

## Layout

```
src/main.rt                          crate root, dialect(Rust)
src/events.rs                        one Event enum for the whole model
src/eventstore.rs                    in-memory EventStore
src/slices/<context>/<slicename>.rs  one file per slice (command / read model / automation + tests)
src/slices/<context>/mod.rs          registers the slices of a context
```
