#!/usr/bin/env bash
# Builds distributable versions of createIt.
#
#   ./build.sh docker            Docker image "createit" (nginx serving the web app, port 80)
#   ./build.sh linux             Electron: AppImage and .deb (x64)
#   ./build.sh win               Electron: installer (NSIS) and zip (x64)
#   ./build.sh mac               Electron: .zip (arm64, x64); on a Mac also .dmg
#   ./build.sh electron          Electron for Linux, Windows and macOS
#   ./build.sh all               docker + electron
#
# Several targets may be given at once (./build.sh linux win). Results land in release/.
# On Linux the Electron builds run in the electronuserland/builder:wine container, so only
# Docker is needed (Wine provides the Windows tools). macOS apps built on Linux are .zip only
# (a .dmg needs macOS tools) and signed ad hoc with rcodesign, downloaded once to
# ~/.cache/createit-tools. On a Mac the build runs natively with Node.js; in Git Bash on
# Windows it builds the Windows apps natively.
#
# Environment: IMAGE (default createit), TAG (default: version from package.json).
set -euo pipefail
cd "$(dirname "$0")"
ROOT=$(pwd)
VERSION=$(node -p "require('./package.json').version" 2>/dev/null || sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' package.json | head -1)
IMAGE=${IMAGE:-createit}
TAG=${TAG:-$VERSION}
BUILDER_IMAGE=electronuserland/builder:wine
RCODESIGN_VERSION=0.29.0
RCODESIGN_SHA256=dbe85cedd8ee4217b64e9a0e4c2aef92ab8bcaaa41f20bde99781ff02e600002
TOOLS=$HOME/.cache/createit-tools
OS=$(uname -s)

usage() { sed -n '2,17p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }
need() { command -v "$1" >/dev/null 2>&1 || { echo "$1 is required for this target." >&2; exit 1; }; }

build_docker() {
  need docker
  echo "==> Docker image $IMAGE:$TAG"
  docker build -t "$IMAGE:$TAG" -t "$IMAGE:latest" .
  echo "    run: docker run -d -p 8080:80 $IMAGE:$TAG   ->  http://localhost:8080"
}

# Production web build, copied into the Electron app folder.
WEB_READY=0
prepare_web() {
  [ "$WEB_READY" = 1 ] && return
  need node
  if [ ! -d node_modules ] || [ package.json -nt node_modules ] || [ package-lock.json -nt node_modules ]; then
    npm install
    touch node_modules
  fi
  echo "==> Web build"
  npm run build
  rm -rf electron/web electron/resources
  cp -r dist electron/web
  # The service worker only makes sense on the web; the app loads its files locally.
  rm -f electron/web/sw.js
  mkdir -p electron/resources
  cp public/icon-512.png electron/resources/icon.png
  WEB_READY=1
}

# rcodesign (apple-codesign, Apache-2.0/MIT) signs macOS bundles on Linux.
fetch_rcodesign() {
  local dir=$TOOLS/rcodesign-$RCODESIGN_VERSION
  if [ ! -x "$dir/rcodesign" ]; then
    need curl
    local name=apple-codesign-$RCODESIGN_VERSION-x86_64-unknown-linux-musl
    local archive=$TOOLS/$name.tar.gz
    mkdir -p "$TOOLS" "$dir"
    echo "==> Downloading rcodesign $RCODESIGN_VERSION"
    curl -fsSL -o "$archive" "https://github.com/indygreg/apple-platform-rs/releases/download/apple-codesign%2F$RCODESIGN_VERSION/$name.tar.gz"
    echo "$RCODESIGN_SHA256  $archive" | sha256sum -c --quiet - || { rm -f "$archive"; echo "rcodesign checksum mismatch" >&2; exit 1; }
    tar -xzf "$archive" -C "$dir" --strip-components=1 "$name/rcodesign"
    rm -f "$archive"
  fi
  RCODESIGN_DIR=$dir
}

# electron-builder inside the builder container (Linux host) for the given platform flags.
build_in_container() {
  need docker
  mkdir -p "$HOME/.cache/electron" "$HOME/.cache/electron-builder" release
  echo "==> Electron $* (container $BUILDER_IMAGE)"
  docker run --rm \
    -v "$ROOT":/project -w /project/electron \
    -v "$HOME/.cache/electron":/root/.cache/electron \
    -v "$HOME/.cache/electron-builder":/root/.cache/electron-builder \
    -e ELECTRON_CACHE=/root/.cache/electron -e ELECTRON_BUILDER_CACHE=/root/.cache/electron-builder \
    "${EXTRA[@]}" \
    "$BUILDER_IMAGE" \
    bash -c "npm ci --no-audit --no-fund && npx electron-builder $* -c.extraMetadata.version=$VERSION --publish never; code=\$?; chown -R $(id -u):$(id -g) /project/electron /project/release; exit \$code"
}

build_native() {
  echo "==> Electron $* (native)"
  (cd electron && npm ci --no-audit --no-fund && npx electron-builder "$@" -c.extraMetadata.version="$VERSION" --publish never)
}

build_electron() {
  local flags=("$@")
  prepare_web
  if [ "$OS" = Darwin ]; then
    build_native "${flags[@]}"
  elif [[ "$OS" == MINGW* || "$OS" == MSYS* || "$OS" == CYGWIN* ]]; then
    # Git Bash on Windows: only the Windows apps, built natively (no Wine needed).
    build_native --win
  else
    EXTRA=()
    local args=()
    for flag in "${flags[@]}"; do
      if [ "$flag" = --mac ]; then
        fetch_rcodesign
        EXTRA=(-v "$RCODESIGN_DIR":/opt/rcodesign:ro -e RCODESIGN=/opt/rcodesign/rcodesign)
        args+=(--mac zip:arm64 zip:x64)
      else
        args+=("$flag")
      fi
    done
    build_in_container "${args[@]}"
  fi
}

[ $# -eq 0 ] && usage
DOCKER=0; FLAGS=()
for target in "$@"; do
  case "$target" in
    docker) DOCKER=1 ;;
    linux) FLAGS+=(--linux) ;;
    win | windows) FLAGS+=(--win) ;;
    mac | macos) FLAGS+=(--mac) ;;
    electron) FLAGS+=(--linux --win --mac) ;;
    all) DOCKER=1; FLAGS+=(--linux --win --mac) ;;
    -h | --help) usage ;;
    *) echo "Unknown target: $target" >&2; usage ;;
  esac
done

[ "$DOCKER" = 1 ] && build_docker
if [ ${#FLAGS[@]} -gt 0 ]; then
  # Drop duplicates while keeping the order.
  mapfile -t FLAGS < <(printf '%s\n' "${FLAGS[@]}" | awk '!seen[$0]++')
  build_electron "${FLAGS[@]}"
  echo "==> Done:"
  ls -1 release | grep -E '\.(AppImage|deb|exe|zip|dmg)$' | sed 's/^/    release\//'
fi
