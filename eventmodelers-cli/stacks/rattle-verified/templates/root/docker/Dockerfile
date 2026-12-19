# The Rattle compiler in a container, for hosts it does not build on (macOS, Windows, ARM). Only the compiler runs here:
# the build kit, the agent and your editor stay on your machine, scripts/*.sh run the compiler through this image.
#
# If your team already has a Rattle compiler image, skip this file: `export RATTLE_IMAGE=<that image>` (it needs the
# project's contract: the compiler at /rattle-src/rattle with build/rattle and bazel-bin/library/*.rti built, plus bazel).
#
#   docker build --platform linux/amd64 -t em-rattle-compiler docker/
#
# Needs x86-64 with AVX2 (emulated on Apple Silicon; check that your Docker's emulation exposes AVX2), about 32 GiB of
# RAM and 4-6 hours, once. The steps are Rattle's own ("Building from source" and "Building without proofs" in
# rattle/README.md); RATTLE_REF pins the version.
FROM node:22-slim

ARG RATTLE_REPO=https://github.com/anthropics/rattle
ARG RATTLE_REF=main
ARG BAZELISK_VERSION=v1.25.0

RUN apt-get update \
 && apt-get install -y --no-install-recommends git curl ca-certificates build-essential python3 bash coreutils xz-utils \
 && rm -rf /var/lib/apt/lists/* \
 && curl -fsSL -o /usr/local/bin/bazel https://github.com/bazelbuild/bazelisk/releases/download/${BAZELISK_VERSION}/bazelisk-linux-amd64 \
 && chmod +x /usr/local/bin/bazel

# /rattle-src is where the project expects the clone: MODULE.bazel says ../rattle-src/rattle, and the project is mounted at /workspace.
RUN git clone "$RATTLE_REPO" /rattle-src && git -C /rattle-src checkout "$RATTLE_REF"
ENV RUSTUP_HOME=/opt/rustup CARGO_HOME=/opt/cargo PATH=/opt/cargo/bin:$PATH
RUN curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal
WORKDIR /rattle-src/rattle
# Bootstrap the compiler (build/rattle), then the library interfaces (bazel-bin/library/*.rti) that scripts/build.sh reads.
RUN (cd ../antt && rustup target add x86_64-unknown-linux-musl) && ./bootstrap.sh \
 && bazel build --output_groups=code //library/core //library/os //library/access //library/heap //library/global //library/alloc //library/std \
 && test -x build/rattle && ls bazel-bin/library/std/std.rti

# The scripts run as your user (so build/ is yours); Bazel needs a writable home, kept in a volume between runs.
RUN mkdir -p /home/rattle && chmod 777 /home/rattle && chmod -R a+rX /rattle-src
ENV RATTLE_HOME=/rattle-src/rattle RATTLE_IN_DOCKER=1 HOME=/home/rattle
WORKDIR /workspace
