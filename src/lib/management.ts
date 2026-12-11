// Supabase Management API: one Supabase project per generated app.
// Spec: https://api.supabase.com/api/v1-json
import { randomBytes } from "node:crypto"
import { env } from "@/lib/env"

const API = "https://api.supabase.com"

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${env.supabaseAccessToken}`,
      "content-type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`Supabase ${method} ${path} → ${res.status}: ${text.slice(0, 500)}`)
  return (text ? JSON.parse(text) : undefined) as T
}

export type Project = {
  id: string
  ref: string
  name: string
  region: string
  status: string
  organization_slug?: string
}

export type AppProject = {
  ref: string
  url: string
  anonKey: string
  dbPassword: string
  /** Session-mode pooler URL (IPv4), with the password filled in. */
  dbUrl: string
}

export async function listOrganizations() {
  return call<Array<{ id: string; slug?: string; name: string }>>("GET", "/v1/organizations")
}

export async function listProjects() {
  return call<Project[]>("GET", "/v1/projects")
}

export async function createProject(name: string, dbPassword = randomBytes(18).toString("base64url")) {
  const project = await call<Project>("POST", "/v1/projects", {
    name,
    organization_slug: env.supabaseOrgSlug,
    db_pass: dbPassword,
    region: env.supabaseRegion,
  })
  return { project, dbPassword }
}

export async function getProject(ref: string) {
  return call<Project>("GET", `/v1/projects/${ref}`)
}

export async function deleteProject(ref: string) {
  return call<unknown>("DELETE", `/v1/projects/${ref}`)
}

/** Polls until the database, auth and REST services are healthy. */
export async function waitForHealthy(ref: string, onTick?: (status: string) => void, timeoutMs = 6 * 60_000) {
  const deadline = Date.now() + timeoutMs
  let last = ""
  while (Date.now() < deadline) {
    try {
      const p = await getProject(ref)
      if (p.status !== last) onTick?.((last = p.status))
      if (p.status === "ACTIVE_HEALTHY") {
        const health = await call<Array<{ name: string; healthy: boolean }>>(
          "GET",
          `/v1/projects/${ref}/health?services=auth&services=rest&services=db&services=pooler`,
        ).catch(() => [])
        if (health.length && health.every((s) => s.healthy)) return
      }
      if (p.status === "INIT_FAILED") throw new Error("Supabase project failed to initialize")
    } catch (err) {
      if (String(err).includes("INIT_FAILED")) throw err
    }
    await new Promise((r) => setTimeout(r, 4000))
  }
  throw new Error("Timed out waiting for the Supabase project to come up")
}

export async function anonKey(ref: string): Promise<string> {
  const keys = await call<Array<{ name: string; type: string | null; api_key: string }>>(
    "GET",
    `/v1/projects/${ref}/api-keys?reveal=true`,
  )
  const legacy = keys.find((k) => k.name === "anon")
  const publishable = keys.find((k) => k.type === "publishable")
  const key = legacy?.api_key ?? publishable?.api_key
  if (!key) throw new Error("No anon or publishable key on the project")
  return key
}

export async function poolerUrl(ref: string, dbPassword: string): Promise<string> {
  const configs = await call<
    Array<{ database_type: string; db_user: string; db_host: string; db_port: number; db_name: string; pool_mode: string }>
  >("GET", `/v1/projects/${ref}/config/database/pooler`)
  const c = configs.find((x) => x.database_type === "PRIMARY") ?? configs[0]
  if (!c) throw new Error("No pooler config for the project")
  // Session mode (5432) supports prepared statements and migrations.
  return `postgresql://${c.db_user}:${encodeURIComponent(dbPassword)}@${c.db_host}:5432/${c.db_name}`
}

export async function configureAuth(ref: string, siteUrl: string, extraRedirects: string[] = []) {
  await call("PATCH", `/v1/projects/${ref}/config/auth`, {
    site_url: siteUrl,
    uri_allow_list: [siteUrl, ...extraRedirects].join(","),
    mailer_autoconfirm: true,
    external_email_enabled: true,
    disable_signup: false,
    password_min_length: 6,
  })
}

export type Lint = {
  name: string
  title: string
  level: "ERROR" | "WARN" | "INFO"
  description: string
  detail: string
  remediation: string
  metadata?: Record<string, unknown>
}

export async function securityAdvisors(ref: string): Promise<Lint[]> {
  const r = await call<{ lints: Lint[] }>("GET", `/v1/projects/${ref}/advisors/security`)
  return r.lints ?? []
}

export async function query<T = Record<string, unknown>>(ref: string, sql: string, readOnly = false): Promise<T[]> {
  return call<T[]>("POST", `/v1/projects/${ref}/database/query`, { query: sql, read_only: readOnly })
}

/** Everything a fresh app needs: a healthy project with keys and auth set up. */
export async function provisionAppProject(
  name: string,
  previewOrigin: string,
  onStatus?: (s: string) => void,
): Promise<AppProject> {
  const { project, dbPassword } = await createProject(name)
  const ref = project.ref ?? project.id
  onStatus?.("created")
  await waitForHealthy(ref, onStatus)
  const [key, dbUrl] = await Promise.all([anonKey(ref), poolerUrl(ref, dbPassword)])
  await configureAuth(ref, previewOrigin)
  return { ref, url: `https://${ref}.supabase.co`, anonKey: key, dbPassword, dbUrl }
}
