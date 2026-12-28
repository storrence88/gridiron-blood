#!/bin/sh
# Checks and tests the Blood code, compiles it to WebAssembly and puts the page in dist/.
set -eu
cd "$(dirname "$0")"
PATH="$HOME/.blood/bin:$PATH"
mkdir -p dist
if [ "${1:-}" != "--fast" ]; then (cd sim && blood check && blood test && blood lint); fi
(cd sim && blood build gridiron --target wasm32-unknown-unknown --emit cdylib -o ../dist/sim.wasm)
printf 'export const WASM = "%s";\n' "$(base64 < dist/sim.wasm | tr -d '\n')" > dist/sim.wasm.js
cp -r web/* dist/
# The Blender models, made by art/build.sh, travel inside a script so the page never has to fetch them.
{ echo "export const MODELS = {"; for f in art/out/*.glb; do printf '%s: "%s",\n' "$(basename "$f" .glb)" "$(base64 < "$f" | tr -d '\n')"; done; echo "};"
  echo "export const PICTURES = {"; for f in art/out/*.jpg; do printf '%s: "%s",\n' "$(basename "$f" .jpg)" "$(base64 < "$f" | tr -d '\n')"; done; echo "};"; } > dist/models.js
# So do the sounds, made by art/sound.py.
{ echo "export const SOUNDS = {"; for f in art/out/sound/*.mp3; do printf '%s: "%s",\n' "$(basename "$f" .mp3)" "$(base64 < "$f" | tr -d '\n')"; done; echo "};"; } > dist/sounds.js
echo "Built dist/. Serve it with: python3 -m http.server -d dist 8000"
