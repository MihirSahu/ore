#!/usr/bin/env bash
# Builds Ore's base VM: runs once inside a fresh Cua Linux VM (as the `cua`
# user, which has passwordless sudo). The host then checkpoints the VM, and
# every project forks from that checkpoint, so nothing here runs during a demo.
#
# Expects /tmp/ore-overlay (uploaded by scripts/build-base.ts) to hold the
# files from vm/template that get copied over the generated starter app.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
export npm_config_yes=true
export NEXT_TELEMETRY_DISABLED=1
export PATH="$(npm prefix -g)/bin:$PATH"

APP=/home/cua/app
ARCH="$(dpkg --print-architecture)" # arm64 on Apple silicon

step() { printf '\n==> %s\n' "$*"; }

step "System packages"
sudo apt-get update -qq
sudo apt-get install -y -qq jq ripgrep postgresql-client ca-certificates >/dev/null

step "Global CLIs: pnpm, Claude Code, Vercel"
sudo npm install -g --silent pnpm@latest @anthropic-ai/claude-code@latest vercel@latest
pnpm --version
claude --version
vercel --version

step "Supabase CLI"
SB_VERSION="$(curl -fsSL https://api.github.com/repos/supabase/cli/releases/latest | jq -r .tag_name | sed 's/^v//')"
curl -fsSL -o /tmp/supabase.deb \
  "https://github.com/supabase/cli/releases/download/v${SB_VERSION}/supabase_${SB_VERSION}_linux_${ARCH}.deb"
sudo dpkg -i /tmp/supabase.deb >/dev/null
rm -f /tmp/supabase.deb
supabase --version

step "Starter app: Next.js + Tailwind + shadcn/ui + Supabase"
rm -rf "$APP"
cd /home/cua
pnpm create next-app@latest app --ts --tailwind --eslint --app --src-dir \
  --import-alias "@/*" --use-pnpm --yes --disable-git >/dev/null
cd "$APP"
printf 'allowBuilds:\n  esbuild: true\n  sharp: true\n  unrs-resolver: true\n' > pnpm-workspace.yaml
npx shadcn@latest init -d >/dev/null
# shadcn init writes `--font-sans: var(--font-sans)` (a loop, so pages fall back
# to a serif font). Point it at the Geist variable the starter layout defines.
sed -i 's/--font-sans: var(--font-sans);/--font-sans: var(--font-geist-sans);/' src/app/globals.css
grep -q -- '--font-sans: var(--font-geist-sans)' src/app/globals.css || { echo "font fix failed"; exit 1; }
npx shadcn@latest add -y button card input label textarea badge separator \
  dialog dropdown-menu table tabs checkbox select sonner avatar skeleton >/dev/null
pnpm add @supabase/supabase-js @supabase/ssr zod lucide-react next-themes >/dev/null
pnpm add -D @supabase/postgrest-js >/dev/null || true

step "Ore overlay: CLAUDE.md, skills, Supabase clients, gate scripts"
cp -R /tmp/ore-overlay/. "$APP"/
chmod +x "$APP"/ore/*.sh 2>/dev/null || true
pnpm install >/dev/null

step "Published skills"
SK=/tmp/skills-src
rm -rf "$SK" && mkdir -p "$SK" "$APP/.claude/skills"
git clone -q --depth 1 https://github.com/supabase/agent-skills "$SK/supabase"
git clone -q --depth 1 https://github.com/vercel-labs/agent-skills "$SK/vercel"
git clone -q --depth 1 https://github.com/anthropics/skills "$SK/anthropic"
cp -R "$SK/supabase/skills/supabase" "$APP/.claude/skills/"
cp -R "$SK/supabase/skills/supabase-postgres-best-practices" "$APP/.claude/skills/"
cp -R "$SK/vercel/skills/react-best-practices" "$APP/.claude/skills/vercel-react-best-practices"
cp -R "$SK/anthropic/skills/frontend-design" "$APP/.claude/skills/"
rm -rf "$SK"
ls "$APP/.claude/skills"

step "Supabase project folder"
mkdir -p "$APP/supabase/migrations"

step "Warm build caches (first dev compile is slow otherwise)"
pnpm build >/dev/null 2>&1 || echo "starter build failed (fine before Supabase env exists)"
rm -rf .next

step "Git baseline (the Diff tab compares against this commit)"
git init -q -b main
git config user.email "agent@ore.local"
git config user.name "Ore agent"
cat >> .gitignore <<'EOF'
.env*.local
.vercel
EOF
git add -A
git commit -qm "Starter app"

step "Done"
du -sh "$APP" | cat
df -h / | tail -1
