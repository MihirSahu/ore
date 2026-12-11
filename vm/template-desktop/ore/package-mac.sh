#!/usr/bin/env bash
# Packages the app for macOS (Apple silicon) into /tmp/ore-pkg/app.zip.
# Ore runs this after the ship gate passes, then signs the .app ad hoc on the
# Mac (codesign doesn't exist in Linux) and offers the zip as a download.
#
#   ./ore/package-mac.sh "App Name"
set -euo pipefail
cd "$(dirname "$0")/.."
NAME="${1:?app name}"
OUT=/tmp/ore-pkg

npm run build
rm -rf "$OUT"
npx @electron/packager . "$NAME" \
  --platform=darwin --arch=arm64 --out="$OUT" --overwrite \
  --app-bundle-id="app.ore.$(echo "$NAME" | tr -cd 'a-zA-Z0-9' | tr 'A-Z' 'a-z')" \
  --ignore='^/(src|ore|supabase|node_modules|\.claude|\.git|public|index\.html|vite\.config\.ts|tsconfig\.json|CLAUDE\.md)($|/)'
cd "$OUT/$NAME-darwin-arm64"
zip -qry "$OUT/app.zip" "$NAME.app"
echo "PACKAGED $OUT/app.zip"
