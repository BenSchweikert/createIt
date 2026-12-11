#!/usr/bin/env bash
# Starts createIt.
#   ./start.sh          development server with live reload (http://localhost:5173)
#   ./start.sh prod     production build, served by vite preview (http://localhost:4173)
#   ./start.sh --lan    like the default, but reachable from other devices in the network
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed (version 20.19 or newer required)." >&2
  exit 1
fi

if [ ! -d node_modules ] || [ package.json -nt node_modules ] || [ package-lock.json -nt node_modules ]; then
  echo "Installing dependencies ..."
  npm install
  touch node_modules
fi

case "${1:-}" in
  prod)
    npm run build
    exec npx vite preview --port 4173 --open
    ;;
  --lan)
    exec npx vite --host --open
    ;;
  "")
    exec npx vite --open
    ;;
  *)
    echo "Usage: $0 [prod|--lan]" >&2
    exit 2
    ;;
esac
