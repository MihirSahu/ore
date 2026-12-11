import { APP_KINDS, isAppKind, type AppKind } from "@/lib/kinds"

// Server-side configuration. Values come from .env.local (see .env.example).
function required(name: string): string {
  const v = process.env[name]
  if (!v) throw new Error(`Missing ${name} in .env.local (see .env.example)`)
  return v
}

export const env = {
  get supabaseUrl() {
    return required("NEXT_PUBLIC_SUPABASE_URL")
  },
  get supabaseAnonKey() {
    return required("NEXT_PUBLIC_SUPABASE_ANON_KEY")
  },
  get supabaseServiceRoleKey() {
    return required("SUPABASE_SERVICE_ROLE_KEY")
  },
  /** Personal access token for the Management API (creates one project per app). */
  get supabaseAccessToken() {
    return required("SUPABASE_ACCESS_TOKEN")
  },
  get supabaseOrgSlug() {
    return required("SUPABASE_ORG_SLUG")
  },
  get supabaseRegion() {
    return process.env.SUPABASE_REGION || "us-east-1"
  },
  /**
   * How the agent in the VM signs in to Claude: a subscription token from
   * `claude setup-token` (AGENT_CLAUDE_OAUTH_TOKEN), or an API key with a low
   * spending limit (AGENT_ANTHROPIC_API_KEY). The subscription token wins.
   */
  get agentAuthEnv(): Record<string, string> {
    const oauth = process.env.AGENT_CLAUDE_OAUTH_TOKEN
    if (oauth) return { CLAUDE_CODE_OAUTH_TOKEN: oauth }
    const key = process.env.AGENT_ANTHROPIC_API_KEY
    if (key) return { ANTHROPIC_API_KEY: key }
    throw new Error("Set AGENT_CLAUDE_OAUTH_TOKEN or AGENT_ANTHROPIC_API_KEY in .env.local (see .env.example)")
  },
  get agentModel() {
    return process.env.AGENT_MODEL || "claude-opus-5-5"
  },
  get vercelToken() {
    return required("VERCEL_TOKEN")
  },
  get vercelScope() {
    return process.env.VERCEL_SCOPE || undefined
  },
  /**
   * Emails allowed to start, change and deploy builds (comma-separated).
   * Empty means every signed-in user can. Everyone can view projects.
   */
  get builders(): string[] {
    return (process.env.ORE_BUILDERS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean)
  },
  /** At most this many builds in progress at once (0 = no limit). */
  get maxActiveRuns() {
    return Number(process.env.ORE_MAX_ACTIVE_RUNS || 0)
  },
  /** The kinds of app this Ore offers (ORE_KINDS, comma-separated; default all). */
  get kinds(): AppKind[] {
    const list = (process.env.ORE_KINDS ?? "").split(",").map((k) => k.trim()).filter(isAppKind)
    return list.length ? list : [...APP_KINDS]
  },
  /**
   * On a server: previews are served at https://p<port>.<this domain> through
   * Caddy instead of http://localhost:<port>. Unset on a laptop.
   */
  get previewDomain() {
    return process.env.ORE_PREVIEW_DOMAIN || undefined
  },
}
