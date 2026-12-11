# Ore

Describe an app. Ore builds it in its own Linux VM with its own Supabase backend while you watch, attacks it with two users, and ships it only when the attack fails.

Ore builds three kinds of app (web is the default):

| Kind | Stack | Preview | Ships as |
| --- | --- | --- | --- |
| Web | Next.js, shadcn/ui, `@supabase/ssr` | the dev server in a frame | Vercel production deploy |
| Mobile | Expo (React Native), Supabase JS | the Expo web build in a phone frame | its web build on Vercel |
| Desktop | Electron, Vite, React, shadcn/ui | the app's interface in a window frame, or live screenshots of the Electron window on the VM's desktop | a zipped macOS app (Apple silicon, signed ad hoc, not notarized) to download from Ore |

- **Left:** the agent's live timeline (steps, plan, files, commands) and a chat box for changes.
- **Center:** the app running in the VM (Preview), what changed (Diff), and its tables, RLS and policies (Database).
- **Right:** the ship gate. Deploy unlocks when all four checks pass:
  1. **Production build** in the VM: `next build` (web), `expo export --platform web` (mobile) or typecheck + `vite build` (desktop).
  2. **Sign-up**: two new users sign up through Supabase Auth.
  3. **Cross-user attack**: user A gets a row in every table; user B then tries to read, update, delete and forge A's rows through the Data API, and a signed-out visitor tries to read them.
  4. **Security Advisor**: Supabase's security lints show no errors.

## How it runs

Everything runs on this Mac except Supabase, Claude and Vercel.

| Piece | Where | What |
| --- | --- | --- |
| Ore (this app) | Mac, `localhost:4000` | Next.js 16, shadcn/ui (dark), Supabase Auth + Realtime for its own data |
| Project VMs | Mac, QEMU via [Cua](https://github.com/trycua/cua) | Ubuntu 24.04, forked from the `ore-base` checkpoint in about 2 s |
| Agent | in each VM | `claude -p --output-format stream-json` (Claude Opus 5.5) |
| App backend | Supabase cloud | One project per app, created via the Management API |
| Hosting | Vercel | Web: `vercel build` in the VM, then `vercel deploy --prebuilt --prod`. Mobile: the static Expo web export |
| Desktop packages | Mac, `.ore/artifacts/` | `@electron/packager` in the VM, then `codesign` (ad hoc) on the Mac |

Events flow VM → Ore server (parses stream-json) → `run_events` table → Supabase Realtime → browser.

## Setup (once)

Needs Node 22+, pnpm, Go and about 12 GB of free disk.

```sh
pnpm install
./scripts/install-cua.sh          # Cua CLI + its VM network gateway, into ~/.local/bin
pnpm vm:build-base                # builds the ore-base VM checkpoint (~2 min)
SUPABASE_ACCESS_TOKEN=sbp_… pnpm ore:setup   # creates Ore's own Supabase project and writes .env.local
```

Then fill in the rest of `.env.local` (see `.env.example`):

- How the agent inside VMs signs in to Claude, one of:
  - `AGENT_CLAUDE_OAUTH_TOKEN`: your Claude subscription. Run `claude setup-token` and paste the token it prints. Agent runs count toward your plan's usage limits.
  - `AGENT_ANTHROPIC_API_KEY`: a separate API key with a low spending limit, since the agent runs with every permission inside the VM.
- `VERCEL_TOKEN` (and `VERCEL_SCOPE` for a team).

```sh
pnpm dev   # http://localhost:4000
```

Rebuild the checkpoint after changing `vm/provision.sh`, `vm/provision-apps.sh` or `vm/starters/`. Changes to `vm/template`, `vm/template-mobile` and `vm/template-desktop` (CLAUDE.md, skills, Supabase helpers, scripts) are copied into each VM when a run starts, so they don't need a rebuild.

## Run Ore on a server

Ore runs the same way on a Linux server with KVM, for example an EC2 `m8i.2xlarge` (Intel, 32 GB) launched with nested virtualization (`--cpu-options NestedVirtualization=enabled`). Vercel can't host it: Ore starts VMs and keeps agent streams in memory, so it needs a machine that stays up.

On Ubuntu 24.04:

```sh
# Node 22, pnpm, Caddy, then the Cua CLI and QEMU
curl -fsSL https://cua.ai/install.sh | DO_NOT_TRACK=1 sh -s -- --cli-only --yes --no-onboarding --version 0.31.16
~/.local/bin/cua runtime setup qemu
sudo usermod -aG kvm "$USER"
# QEMU's network helper (pasta) needs user namespaces, which Ubuntu 24.04 restricts
echo kernel.apparmor_restrict_unprivileged_userns=0 | sudo tee /etc/sysctl.d/60-ore-userns.conf && sudo sysctl --system

# Copy the repo and .env.local, then:
pnpm install && pnpm vm:build-base && pnpm build
sudo cp deploy/ore.service /etc/systemd/system/ && sudo systemctl enable --now ore
echo ORE_DOMAIN=<ip-with-dashes>.sslip.io | sudo tee /etc/default/caddy   # e.g. 203-0-113-10.sslip.io
sudo mkdir -p /etc/systemd/system/caddy.service.d
printf '[Service]\nEnvironmentFile=/etc/default/caddy\n' | sudo tee /etc/systemd/system/caddy.service.d/ore.conf
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile && sudo systemctl daemon-reload && sudo systemctl restart caddy
```

Add the server settings to `.env.local` (see `.env.example`), then run `pnpm build` again, because Next.js bakes the `NEXT_PUBLIC_` keys into the build:

- `ORE_PREVIEW_DOMAIN`: the same `<ip-with-dashes>.sslip.io`. Ore is at `https://ore.<domain>`. Each app's preview is at `https://p<port>.<domain>`, with certificates issued on demand. Caddy asks Ore before serving any preview, so only ports that belong to a project are reachable.
- `ORE_BUILDERS`: the emails that can start builds. Everyone else, signed in or not, can open projects and watch them (timeline, preview, gate), but can't change them.
- `ORE_MAX_ACTIVE_RUNS=1`: one build at a time.
- `ORE_KINDS=web`: web apps only. Packaging Mac apps needs Ore on a Mac (it signs with `codesign`).

Signed-out visitors see a landing page that explains Ore, with sign-in and sign-up and the most recent projects.

## What the VM has

`vm/provision.sh` installs pnpm, Claude Code, the Vercel CLI and the Supabase CLI. It creates the starter app (Next.js, Tailwind, shadcn/ui, `@supabase/ssr`) at `/home/cua/app` with packages installed, and adds these skills to `.claude/skills`:

- `ore-app-contract` (Ore's rules: `user_id` on every table, RLS policies, migrations through `./ore/db-push.sh`)
- `supabase` and `supabase-postgres-best-practices` ([supabase/agent-skills](https://github.com/supabase/agent-skills))
- `vercel-react-best-practices` ([vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills))
- `frontend-design` ([anthropics/skills](https://github.com/anthropics/skills))

`vm/provision-apps.sh` adds the other two starters next to it, with the same skills and a mobile or desktop version of `ore-app-contract`:

- `/home/cua/app-mobile`: Expo (blank TypeScript template) with web support, Supabase JS and AsyncStorage.
- `/home/cua/app-desktop`: Electron + Vite + React + Tailwind + shadcn/ui from `vm/starters/desktop`, with macOS Electron already downloaded so packaging is quick.

When a run is mobile or desktop, Ore moves that starter to `/home/cua/app`, so the agent, Diff, Database tab and gate work the same way for every kind.

Inside the VM the agent gets only the app's database URL and public key. Ore's server keeps the Supabase access token, the Vercel token and Ore's own keys.

## Limits

- The Supabase free plan allows two active projects per organization. Ore's own project uses one, so a free org fits one app at a time. Delete a project from its page to free the slot, or use a Pro org.
- Run state that only lives in memory (the agent stream) doesn't survive restarting `pnpm dev` mid-run. Finished runs, the gate and deploy keep working.
- About 3 VMs at once fit in 18 GB of memory (each VM gets 4 GB). Cua won't start a VM unless about 6.7 GB is free, so quit Docker Desktop and other heavy apps before a demo.
- Don't delete the paused `ore-base-build` VM or clean out `~/.cua`: app VMs are forked from its disk. If forks fail, run `pnpm vm:build-base` again.
