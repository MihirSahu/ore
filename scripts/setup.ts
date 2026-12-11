// One-time setup for Ore's own Supabase project.
//
//   SUPABASE_ACCESS_TOKEN=... pnpm setup [--org <slug>] [--ref <existing-project-ref>]
//
// Creates (or reuses) a project called "ore", applies supabase/migrations,
// turns off email confirmation for local sign-in, and writes the keys into
// .env.local next to the other settings from .env.example.
import { randomBytes } from "node:crypto"
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"

const root = resolve(import.meta.dirname, "..")
const API = "https://api.supabase.com"

function loadEnvFile(path: string) {
  if (!existsSync(path)) return {} as Record<string, string>
  const out: Record<string, string> = {}
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, "")
  }
  return out
}

const envPath = join(root, ".env.local")
const fileEnv = loadEnvFile(envPath)
const token = process.env.SUPABASE_ACCESS_TOKEN ?? fileEnv.SUPABASE_ACCESS_TOKEN
if (!token) {
  console.error("Set SUPABASE_ACCESS_TOKEN (https://supabase.com/dashboard/account/tokens)")
  process.exit(1)
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text.slice(0, 400)}`)
  return (text ? JSON.parse(text) : undefined) as T
}

async function main() {
  const { values } = parseArgs({ options: { org: { type: "string" }, ref: { type: "string" }, region: { type: "string" } } })
  const orgs = await call<Array<{ id: string; slug?: string; name: string }>>("GET", "/v1/organizations")
  const org = values.org ?? fileEnv.SUPABASE_ORG_SLUG ?? (orgs.length === 1 ? (orgs[0].slug ?? orgs[0].id) : undefined)
  if (!org) {
    console.error("Pick an organization with --org:", orgs.map((o) => `${o.slug ?? o.id} (${o.name})`).join(", "))
    process.exit(1)
  }
  const region = values.region ?? fileEnv.SUPABASE_REGION ?? "us-east-1"

  const projects = await call<Array<{ ref?: string; id: string; name: string; status: string }>>("GET", "/v1/projects")
  let ref = values.ref ?? projects.find((p) => p.name === "ore")?.ref ?? projects.find((p) => p.name === "ore")?.id
  if (ref) {
    console.log(`Using project ${ref}`)
  } else {
    console.log(`Creating project "ore" in ${org} (${region})…`)
    const p = await call<{ ref?: string; id: string }>("POST", "/v1/projects", {
      name: "ore",
      organization_slug: org,
      region,
      db_pass: randomBytes(18).toString("base64url"),
    })
    ref = p.ref ?? p.id
  }

  process.stdout.write("Waiting for the project to be healthy")
  for (;;) {
    const p = await call<{ status: string }>("GET", `/v1/projects/${ref}`)
    if (p.status === "ACTIVE_HEALTHY") break
    if (p.status === "INIT_FAILED") throw new Error("Project failed to initialize")
    process.stdout.write(".")
    await new Promise((r) => setTimeout(r, 4000))
  }
  console.log(" ok")

  // Apply migrations that haven't been applied (tracked in a tiny table).
  await call("POST", `/v1/projects/${ref}/database/query`, {
    query: "create schema if not exists ore_meta; create table if not exists ore_meta.migrations (name text primary key, applied_at timestamptz default now());",
  })
  const applied = new Set(
    (await call<Array<{ name: string }>>("POST", `/v1/projects/${ref}/database/query`, {
      query: "select name from ore_meta.migrations",
    })).map((r) => r.name),
  )
  const dir = join(root, "supabase/migrations")
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (applied.has(file)) continue
    console.log(`Applying ${file}`)
    const sql = readFileSync(join(dir, file), "utf8")
    await call("POST", `/v1/projects/${ref}/database/query`, {
      query: `${sql}\ninsert into ore_meta.migrations (name) values ('${file.replaceAll("'", "''")}');`,
    })
  }

  await call("PATCH", `/v1/projects/${ref}/config/auth`, {
    site_url: "http://localhost:4000",
    uri_allow_list: "http://localhost:4000/**",
    mailer_autoconfirm: true,
  })

  const keys = await call<Array<{ name: string; api_key: string }>>("GET", `/v1/projects/${ref}/api-keys?reveal=true`)
  const anon = keys.find((k) => k.name === "anon")?.api_key
  const service = keys.find((k) => k.name === "service_role")?.api_key
  if (!anon || !service) throw new Error("Couldn't read the project's anon and service_role keys")

  const example = loadEnvFile(join(root, ".env.example"))
  const merged: Record<string, string> = {
    ...example,
    ...fileEnv,
    NEXT_PUBLIC_SUPABASE_URL: `https://${ref}.supabase.co`,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: anon,
    SUPABASE_SERVICE_ROLE_KEY: service,
    SUPABASE_ACCESS_TOKEN: token!,
    SUPABASE_ORG_SLUG: org,
    SUPABASE_REGION: region,
  }
  writeFileSync(
    envPath,
    `${Object.entries(merged)
      .map(([k, v]) => `${k}=${v}`)
      .join("\n")}\n`,
    { mode: 0o600 },
  )
  console.log(`Wrote ${envPath}. Ore's project: https://supabase.com/dashboard/project/${ref}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
