#!/bin/sh
# Checks and tests the Blood code, compiles it to WebAssembly and puts the page in dist/.
set -eu
cd "$(dirname "$0")"
PATH="$HOME/.blood/bin:$PATH"
mkdir -p dist
if [ "${1:-}" != "--fast" ]; then (cd sim && blood check && blood test && blood lint); fi
(cd sim && blood build gridiron --target wasm32-unknown-unknown --emit cdylib -o ../dist/sim.wasm)
printf 'export const WASM = "%s";\n' "$(base64 < dist/sim.wasm | tr -d '\n')" > dist/sim.wasm.js
cp web/*.html web/*.css web/*.js dist/
echo "Built dist/. Serve it with: python3 -m http.server -d dist 8000"
