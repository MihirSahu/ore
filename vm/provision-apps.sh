#!/usr/bin/env bash
# Mobile and desktop starters, next to the web starter at /home/cua/app.
# provision.sh runs this after the web starter and its skills are ready.
# When a run picks one of these kinds, Ore moves its starter to /home/cua/app.
#
# Expects /tmp/ore-vm to hold vm/ from the repo (uploaded by build-base.ts).
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
export npm_config_yes=true
export EXPO_NO_TELEMETRY=1
export PATH="$(npm prefix -g)/bin:$PATH"

VM_SRC=/tmp/ore-vm
WEB=/home/cua/app
MOBILE=/home/cua/app-mobile
DESKTOP=/home/cua/app-desktop

step() { printf '\n==> %s\n' "$*"; }

# Published skills from the web starter, plus this kind's own Ore files.
add_skills() {
  mkdir -p "$1/.claude/skills"
  for s in "$WEB"/.claude/skills/*; do
    [ "$(basename "$s")" = ore-app-contract ] || cp -R "$s" "$1/.claude/skills/"
  done
}

git_baseline() {
  cd "$1"
  printf '\n.env*.local\n.vercel\ndist/\n' >> .gitignore
  rm -rf .git
  git init -q -b main
  git config user.email "agent@ore.local"
  git config user.name "Ore agent"
  git add -A
  git commit -qm "Starter app"
}

step "System packages for packaging"
sudo apt-get install -y -qq zip >/dev/null

step "Mobile starter: Expo (React Native + web) + Supabase"
rm -rf "$MOBILE"
cd /home/cua
npx create-expo-app@latest app-mobile --template blank-typescript --yes >/dev/null
cd "$MOBILE"
npx expo install react-dom react-native-web @expo/metro-runtime \
  @supabase/supabase-js @react-native-async-storage/async-storage react-native-url-polyfill >/dev/null
cp -R "$VM_SRC/template-mobile/." "$MOBILE"/
cp -R "$VM_SRC/template/ore" "$MOBILE"/
chmod +x "$MOBILE"/ore/*.sh
add_skills "$MOBILE"
mkdir -p supabase/migrations
npx expo export --platform web >/dev/null 2>&1 || echo "mobile warm export failed (fine before Supabase env exists)"
rm -rf dist
git_baseline "$MOBILE"

step "Desktop starter: Electron + Vite + React + Supabase"
rm -rf "$DESKTOP"
cp -R "$VM_SRC/starters/desktop" "$DESKTOP"
cd "$DESKTOP"
npm install --silent react react-dom @supabase/supabase-js lucide-react
npm install --silent -D electron vite @vitejs/plugin-react typescript @types/react @types/react-dom @types/node \
  tailwindcss @tailwindcss/vite @electron/packager
if npx shadcn@latest init -d >/dev/null 2>&1; then
  npx shadcn@latest add -y button card input label textarea badge separator \
    dialog dropdown-menu table tabs checkbox select sonner skeleton >/dev/null
else
  echo "shadcn init failed; desktop starter keeps plain Tailwind"
fi
cp -R "$VM_SRC/template-desktop/." "$DESKTOP"/
cp -R "$VM_SRC/template/ore/db-push.sh" "$DESKTOP"/ore/
chmod +x "$DESKTOP"/ore/*.sh
add_skills "$DESKTOP"
mkdir -p supabase/migrations
printf 'node_modules\ndist\n' > .gitignore
npm run build >/dev/null 2>&1 || echo "desktop warm build failed (fine before Supabase env exists)"
# Download macOS Electron once, so packaging during a demo doesn't wait for it.
./ore/package-mac.sh "Warmup" >/dev/null 2>&1 || echo "desktop warm package failed"
rm -rf /tmp/ore-pkg dist
git_baseline "$DESKTOP"

step "Mobile and desktop starters ready"
du -sh "$MOBILE" "$DESKTOP" | cat
