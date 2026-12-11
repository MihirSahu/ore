import { admin } from "@/lib/supabase/admin"

// Caddy asks this before it gets a certificate for a preview host (on-demand
// TLS, ?domain=) and before every preview request (forward_auth,
// X-Forwarded-Host). Only p<port>.<ORE_PREVIEW_DOMAIN> hosts that belong to a
// project pass, so the proxy can't reach other ports on the server (Ore, the
// VMs' control ports, SSH).
const cache = new Map<string, { ok: boolean; at: number }>()
const TTL_MS = 10_000

async function allowed(host: string): Promise<boolean> {
  const domain = process.env.ORE_PREVIEW_DOMAIN
  if (!domain) return false
  const name = host.toLowerCase().replace(/:\d+$/, "")
  const m = name.match(/^p(\d{2,5})\.(.+)$/)
  if (!m || m[2] !== domain) return false
  const hit = cache.get(name)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.ok
  const { count } = await admin()
    .from("runs")
    .select("id", { count: "exact", head: true })
    .eq("preview_url", `https://${name}`)
    .neq("status", "stopped")
  const ok = (count ?? 0) > 0
  cache.set(name, { ok, at: Date.now() })
  return ok
}

export async function GET(req: Request) {
  const host = new URL(req.url).searchParams.get("domain") ?? req.headers.get("x-forwarded-host") ?? ""
  return new Response(null, { status: (await allowed(host)) ? 200 : 403 })
}
