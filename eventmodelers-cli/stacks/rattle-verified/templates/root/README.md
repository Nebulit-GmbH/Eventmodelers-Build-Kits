# Rattle event-sourced app, with proofs

Slices generated from an Eventmodelers board. For every **state-change** slice the decision function
(command + history of facts -> events or rejection) is plain Rattle with a contract, proved against a
specification written in AnTT. The rest (event enum, in-memory store, handlers, read models, automations,
tests) is Rust dialect: memory-safe, but its behaviour is checked by `#[test]`s only.

> **Research preview.** Rattle is unmaintained, not security audited, x86-64 Linux only; the compiler build
> takes 4-6 hours (32 GiB RAM). A proof ties the code to `specs/Lib.antt`, not to what the business wants,
> and the front end (source -> MIR) is trusted. See `rattle/docs/THREAT_MODEL.md`.

## Setup

1. Clone `github.com/anthropics/rattle` as `../rattle-src` and build it (`rattle/README.md`).
   Adjust `path` in `MODULE.bazel` if it lives elsewhere. Its `skills/rattle` and `skills/antt` are required reading for the agent.
2. Bazelisk installed as `bazel`.

### On macOS, Windows or ARM: the compiler in Docker

Rattle builds only on x86-64 Linux. Elsewhere, build `docker/Dockerfile` once instead of steps 1 and 2
(`docker build --platform linux/amd64 -t em-rattle-compiler docker/`, the
build commands are in Rattle's README; 4-6 hours, 32 GiB RAM). Nothing else changes: the agent, the kit and your
editor stay on your machine, and `scripts/build.sh`, `test.sh` and `verify.sh` run the compiler and Bazel through
the image by themselves (`RATTLE_IMAGE` for another image name, `RATTLE_DOCKER=0` to force a local one).

## Commands

| | |
|---|---|
| `./scripts/verify.sh <fn-or-prefix>` | proof loop: prints open goals (no verdict) |
| `./scripts/build.sh` | **the gate**: whole crate, every proof must check |
| `./scripts/test.sh [<context>::<slice>]` | `#[test]`s |

## Layout

```
src/lib.rt                              crate root
src/events.rs, src/eventstore.rs        Event enum, in-memory store           (Rust dialect)
src/slices/<context>/<slice>.rt         decision function + contract          (proved)
src/slices/<context>/<slice>_flow.rs    projection, handler, tests            (Rust dialect)
specs/Lib.antt                          what the contracts mean, per slice
proofs/Lib.antt, proofs/Invariants.antt default tactic, lemmas, loop invariants
```
