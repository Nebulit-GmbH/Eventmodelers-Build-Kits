# Sourced first by build.sh / test.sh / verify.sh. Where the Rattle compiler does not run (macOS, Windows, ARM) and Docker
# is there, it runs the calling script again inside the compiler image and exits with its result. On x86-64 Linux, or inside
# the image, it does nothing. Force with RATTLE_DOCKER=1 / 0. Image: RATTLE_IMAGE (default em-rattle-compiler),
# built from docker/Dockerfile.
if [ -z "${RATTLE_IN_DOCKER:-}" ]; then
  want="${RATTLE_DOCKER:-}"
  if [ -z "$want" ]; then
    if [ "$(uname -s)-$(uname -m)" = "Linux-x86_64" ] || ! command -v docker >/dev/null 2>&1; then want=0; else want=1; fi
  fi
  if [ "$want" = 1 ]; then
    image="${RATTLE_IMAGE:-em-rattle-compiler}"
    docker image inspect "$image" >/dev/null 2>&1 || { echo "No Docker image '$image'. Build it once: see docker/Dockerfile" >&2
      echo "TOOLCHAIN UNAVAILABLE - environment limit, not a slice defect. Do not retry: follow step 6a of build-kit/CLAUDE.md (commit, set Done, mark 'unverified (toolchain unavailable)')." >&2; exit 1; }
    exec docker run --rm --platform linux/amd64 -u "$(id -u):$(id -g)" \
      -v "$PWD:/workspace" -v em-rattle-home:/home/rattle -w /workspace "$image" "scripts/$(basename "$0")" "$@"
  fi
fi
