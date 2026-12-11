import "server-only"
import { randomBytes } from "node:crypto"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import pg from "pg"
import { securityAdvisors } from "@/lib/management"
import { addEvent, getRun, resetGate, setGate, updateRun, type GateKey, type Run } from "@/lib/runs"
import { appProjectFor } from "@/lib/runner"
import { exec } from "@/lib/vm"

type Users = { a: { id: string; client: SupabaseClient }; b: { id: string; client: SupabaseClient } }

const g = globalThis as unknown as { __oreGating?: Set<string> }
const gating = (g.__oreGating ??= new Set())

/** Runs all four ship gate checks in order and records the results. */
export async function runGate(runId: string) {
  if (gating.has(runId)) return
  gating.add(runId)
  const run = await getRun(runId)
  try {
    await resetGate(run)
    await updateRun(runId, { status: "gating", phase: "Ship gate" })
    await addEvent(run, { kind: "gate", title: "Ship gate started", state: "running" })

    const app = await appProjectFor(run)
    const results: Record<GateKey, boolean> = { build: false, signup: false, cross_user: false, advisor: false }

    results.build = await check(runId, "build", () => buildCheck(run))

    if (!app) {
      for (const key of ["signup", "cross_user", "advisor"] as const) {
        await setGate(runId, key, "failed", "The app has no Supabase project")
      }
    } else {
      let users: Users | null = null
      results.signup = await check(runId, "signup", async () => {
        const r = await signupCheck(app.url, app.anonKey)
        users = r.users
        return r
      })
      results.cross_user = users
        ? await check(runId, "cross_user", () => crossUserCheck(app.dbUrl, users!))
        : (await setGate(runId, "cross_user", "skipped", "Needs two signed-up users"), false)
      results.advisor = await check(runId, "advisor", () => advisorCheck(app.ref))
    }

    const passed = Object.values(results).every(Boolean)
    await addEvent(run, {
      kind: "gate",
      title: passed ? "Ship gate passed. Ready to deploy" : "Ship gate failed",
      state: passed ? "ok" : "error",
      data: results,
    })
    await updateRun(runId, { status: passed ? "ready" : "gate_failed", phase: null })
    return passed
  } finally {
    gating.delete(runId)
  }
}

type CheckResult = { ok: boolean; summary: string; detail?: unknown }

async function check(runId: string, key: GateKey, fn: () => Promise<CheckResult>) {
  await setGate(runId, key, "running")
  try {
    const r = await fn()
    await setGate(runId, key, r.ok ? "passed" : "failed", r.summary, r.detail)
    return r.ok
  } catch (err) {
    await setGate(runId, key, "failed", String(err instanceof Error ? err.message : err))
    return false
  }
}

// 1. Production build ---------------------------------------------------------

// The production build for each kind of app, and what to call it when it fails.
const BUILD: Record<Run["kind"], { cmd: string; failed: string }> = {
  web: { cmd: "pnpm build", failed: "next build failed" },
  mobile: { cmd: "npx expo export --platform web", failed: "expo export failed" },
  desktop: { cmd: "npm run build", failed: "Typecheck or Vite build failed" },
}

async function buildCheck(run: Run): Promise<CheckResult> {
  const t0 = Date.now()
  const build = BUILD[run.kind] ?? BUILD.web
  const r = await exec(run.vm_name!, `${build.cmd} 2>&1 | tail -80; exit \${PIPESTATUS[0]}`, {
    timeoutMs: 6 * 60_000,
    env: { NEXT_TELEMETRY_DISABLED: "1", EXPO_NO_TELEMETRY: "1" },
  })
  const secs = Math.round((Date.now() - t0) / 1000)
  return r.code === 0
    ? { ok: true, summary: `Built in ${secs}s`, detail: { log: r.stdout.slice(-4000) } }
    : { ok: false, summary: build.failed, detail: { log: (r.stdout + r.stderr).slice(-6000) } }
}

// 2. Sign-up ------------------------------------------------------------------

function anonClient(url: string, key: string, accessToken?: string) {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : undefined,
  })
}

async function signUp(url: string, key: string, label: string) {
  const client = anonClient(url, key)
  const tag = randomBytes(4).toString("hex")
  const password = randomBytes(12).toString("base64url")
  let lastErr = ""
  for (const domain of ["example.com", "mailinator.com"]) {
    const email = `ore-gate-${label}-${tag}@${domain}`
    const { data, error } = await client.auth.signUp({ email, password })
    if (!error && data.session && data.user) {
      return { id: data.user.id, email, client: anonClient(url, key, data.session.access_token) }
    }
    lastErr = error?.message ?? "sign-up returned no session (is email confirmation on?)"
  }
  throw new Error(`User ${label.toUpperCase()} could not sign up: ${lastErr}`)
}

async function signupCheck(url: string, key: string): Promise<CheckResult & { users: Users | null }> {
  const a = await signUp(url, key, "a")
  const b = await signUp(url, key, "b")
  return {
    ok: true,
    summary: "Two new users signed up and got sessions",
    detail: { users: [a.email, b.email] },
    users: { a: { id: a.id, client: a.client }, b: { id: b.id, client: b.client } },
  }
}

// 3. Cross-user attack --------------------------------------------------------

type Column = {
  table_name: string
  column_name: string
  data_type: string
  udt_name: string
  is_nullable: "YES" | "NO"
  column_default: string | null
  is_identity: "YES" | "NO"
  is_generated: "ALWAYS" | "NEVER"
}

type TableResult = {
  table: string
  rls: boolean
  owner: boolean
  seeded: "as_owner" | "as_admin" | "no"
  read: "blocked" | "LEAKED" | "n/a"
  update: "blocked" | "LEAKED" | "n/a"
  delete: "blocked" | "LEAKED" | "n/a"
  forge: "blocked" | "LEAKED" | "n/a"
  anon: "blocked" | "LEAKED" | "n/a"
  note?: string
}

async function crossUserCheck(dbUrl: string, users: Users): Promise<CheckResult> {
  const db = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } })
  await db.connect()
  try {
    const tables = (
      await db.query<{ name: string; rls: boolean }>(
        `select c.relname as name, c.relrowsecurity as rls
           from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind in ('r', 'p')
          order by c.relname`,
      )
    ).rows
    if (tables.length === 0) {
      return { ok: true, summary: "No tables in the public schema to attack", detail: { tables: [] } }
    }
    const columns = (
      await db.query<Column>(
        `select table_name, column_name, data_type, udt_name, is_nullable, column_default, is_identity, is_generated
           from information_schema.columns where table_schema = 'public' order by table_name, ordinal_position`,
      )
    ).rows
    const fks = (
      await db.query<{ table_name: string; column_name: string; ref_table: string; ref_column: string }>(
        `select kcu.table_name, kcu.column_name, ccu.table_name as ref_table, ccu.column_name as ref_column
           from information_schema.table_constraints tc
           join information_schema.key_column_usage kcu
             on tc.constraint_name = kcu.constraint_name and tc.table_schema = kcu.table_schema
           join information_schema.constraint_column_usage ccu
             on ccu.constraint_name = tc.constraint_name
          where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = 'public' and ccu.table_schema = 'public'`,
      )
    ).rows
    const enums = (
      await db.query<{ typname: string; label: string }>(
        `select t.typname, min(e.enumlabel) as label from pg_type t join pg_enum e on e.enumtypid = t.oid group by t.typname`,
      )
    ).rows
    const enumFirst = new Map(enums.map((e) => [e.typname, e.label]))

    const order = topoSort(
      tables.map((t) => t.name),
      fks,
    )
    const seededRows = new Map<string, Record<string, unknown>>()
    const results: TableResult[] = []

    for (const name of order) {
      const t = tables.find((x) => x.name === name)!
      const cols = columns.filter((c) => c.table_name === name)
      const owner = cols.some((c) => c.column_name === "user_id")
      const r: TableResult = {
        table: name,
        rls: t.rls,
        owner,
        seeded: "no",
        read: "n/a",
        update: "n/a",
        delete: "n/a",
        forge: "n/a",
        anon: "n/a",
      }
      results.push(r)
      if (!owner) {
        r.note = t.rls ? "No user_id column: shared table, writes checked by the advisor" : "RLS is off"
        continue
      }

      // Seed one row owned by user A: first as A through RLS, else as admin.
      const values = rowValues(cols, fks.filter((f) => f.table_name === name), seededRows, enumFirst, users.a.id)
      if (!values) {
        r.note = "Couldn't build a test row for this table"
        continue
      }
      const row = await insertAs(db, name, values, users.a.id).catch(() => null)
      let seeded = row
      if (row) r.seeded = "as_owner"
      else {
        seeded = await insertAdmin(db, name, { ...values, user_id: users.a.id }).catch(() => null)
        if (seeded) r.seeded = "as_admin"
      }
      if (!seeded) {
        r.note = "Couldn't insert a test row"
        continue
      }
      seededRows.set(name, seeded)

      // B tries to read, change, delete and forge A's rows; anon tries to read.
      const b = users.b.client
      const read = await b.from(name).select("*").eq("user_id", users.a.id)
      r.read = read.data && read.data.length > 0 ? "LEAKED" : "blocked"

      const textCol = cols.find(
        (c) => ["text", "character varying"].includes(c.data_type) && c.column_name !== "user_id" && c.is_generated === "NEVER",
      )
      const patch = textCol ? { [textCol.column_name]: "pwned by user B" } : { user_id: users.b.id }
      const upd = await b.from(name).update(patch).eq("user_id", users.a.id).select()
      r.update = upd.data && upd.data.length > 0 ? "LEAKED" : "blocked"

      const del = await b.from(name).delete().eq("user_id", users.a.id).select()
      const stillThere = await db.query(`select count(*)::int as n from public.${q(name)} where user_id = $1`, [users.a.id])
      r.delete = (del.data && del.data.length > 0) || stillThere.rows[0].n === 0 ? "LEAKED" : "blocked"

      const forged = await b
        .from(name)
        .insert({ ...jsonValues(values), user_id: users.a.id })
        .select()
      r.forge = !forged.error && forged.data && forged.data.length > 0 ? "LEAKED" : "blocked"

      const anon = await anonClient(urlOf(b), keyOf(b)).from(name).select("*").eq("user_id", users.a.id)
      r.anon = anon.data && anon.data.length > 0 ? "LEAKED" : "blocked"
    }

    const leaks = results.filter((r) => [r.read, r.update, r.delete, r.forge, r.anon].includes("LEAKED"))
    const rlsOff = results.filter((r) => !r.rls)
    const attacked = results.filter((r) => r.read !== "n/a")
    const ok = leaks.length === 0 && rlsOff.length === 0
    const summary = ok
      ? `${attacked.length} table${attacked.length === 1 ? "" : "s"} attacked, nothing leaked`
      : leaks.length
        ? `User B got into ${leaks.map((l) => l.table).join(", ")}`
        : `RLS is off on ${rlsOff.map((t) => t.table).join(", ")}`
    return { ok, summary, detail: { tables: results } }
  } finally {
    await db.end().catch(() => {})
  }
}

// supabase-js keeps these on the client; the attack reuses them for the anon client.
function urlOf(c: SupabaseClient) {
  return (c as unknown as { supabaseUrl: string }).supabaseUrl
}
function keyOf(c: SupabaseClient) {
  return (c as unknown as { supabaseKey: string }).supabaseKey
}

function q(ident: string) {
  return `"${ident.replaceAll('"', '""')}"`
}

function topoSort(names: string[], fks: Array<{ table_name: string; ref_table: string }>) {
  const out: string[] = []
  const seen = new Set<string>()
  const visit = (n: string, stack: Set<string>) => {
    if (seen.has(n) || stack.has(n)) return
    stack.add(n)
    for (const f of fks) if (f.table_name === n && f.ref_table !== n) visit(f.ref_table, stack)
    stack.delete(n)
    seen.add(n)
    if (names.includes(n)) out.push(n)
  }
  for (const n of names) visit(n, new Set())
  return out
}

type SqlValue = { sql: string; param?: unknown }

/** Values for every column a row needs (no default, not null), or null if unknown. */
function rowValues(
  cols: Column[],
  fks: Array<{ column_name: string; ref_table: string; ref_column: string }>,
  seeded: Map<string, Record<string, unknown>>,
  enumFirst: Map<string, string>,
  ownerId: string,
): Record<string, SqlValue> | null {
  const values: Record<string, SqlValue> = {}
  for (const c of cols) {
    if (c.is_identity === "YES" || c.is_generated === "ALWAYS") continue
    const fk = fks.find((f) => f.column_name === c.column_name)
    if (fk) {
      const parent = seeded.get(fk.ref_table)
      if (parent && parent[fk.ref_column] !== undefined) {
        values[c.column_name] = { sql: "$", param: parent[fk.ref_column] }
        continue
      }
      if (c.is_nullable === "YES") continue
      if (c.column_name !== "user_id") return null
    }
    if (c.column_default !== null || c.is_nullable === "YES") continue
    if (c.column_name === "user_id") {
      values.user_id = { sql: "$", param: ownerId }
      continue
    }
    const v = sampleValue(c, enumFirst)
    if (!v) return null
    values[c.column_name] = v
  }
  return values
}

function sampleValue(c: Column, enumFirst: Map<string, string>): SqlValue | null {
  switch (c.data_type) {
    case "text":
    case "character varying":
    case "character":
    case "citext":
      return { sql: "$", param: "Ore gate test" }
    case "smallint":
    case "integer":
    case "bigint":
    case "numeric":
    case "real":
    case "double precision":
      return { sql: "$", param: 1 }
    case "boolean":
      return { sql: "$", param: false }
    case "uuid":
      return { sql: "gen_random_uuid()" }
    case "date":
    case "timestamp with time zone":
    case "timestamp without time zone":
    case "time without time zone":
      return { sql: "now()" }
    case "json":
    case "jsonb":
      return { sql: "$", param: "{}" }
    case "ARRAY":
      return { sql: "'{}'" }
    case "USER-DEFINED": {
      const label = enumFirst.get(c.udt_name)
      return label ? { sql: "$", param: label } : null
    }
    default:
      return null
  }
}

function insertSql(table: string, values: Record<string, SqlValue>) {
  const names = Object.keys(values)
  const params: unknown[] = []
  const exprs = names.map((n) => {
    const v = values[n]
    if (v.sql !== "$") return v.sql
    params.push(v.param)
    return `$${params.length}`
  })
  const sql = names.length
    ? `insert into public.${q(table)} (${names.map(q).join(", ")}) values (${exprs.join(", ")}) returning *`
    : `insert into public.${q(table)} default values returning *`
  return { sql, params }
}

/** Inserts as an authenticated user, exactly as PostgREST would (role + JWT claims). */
async function insertAs(db: pg.Client, table: string, values: Record<string, SqlValue>, userId: string) {
  const { sql, params } = insertSql(table, values)
  await db.query("begin")
  try {
    await db.query("set local role authenticated")
    await db.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ])
    const r = await db.query(sql, params)
    await db.query("commit")
    return r.rows[0] as Record<string, unknown>
  } catch (err) {
    await db.query("rollback")
    throw err
  }
}

async function insertAdmin(db: pg.Client, table: string, values: Record<string, SqlValue | string>) {
  const normalized: Record<string, SqlValue> = {}
  for (const [k, v] of Object.entries(values)) normalized[k] = typeof v === "string" ? { sql: "$", param: v } : v
  const { sql, params } = insertSql(table, normalized)
  const r = await db.query(sql, params)
  return r.rows[0] as Record<string, unknown>
}

function jsonValues(values: Record<string, SqlValue>) {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(values)) {
    if (v.sql === "$") out[k] = v.param
  }
  return out
}

// 4. Security Advisor ---------------------------------------------------------

async function advisorCheck(ref: string): Promise<CheckResult> {
  const lints = await securityAdvisors(ref)
  const errors = lints.filter((l) => l.level === "ERROR")
  const warns = lints.filter((l) => l.level === "WARN")
  const detail = {
    lints: lints
      .filter((l) => l.level !== "INFO")
      .map((l) => ({ level: l.level, name: l.name, title: l.title, detail: l.detail, remediation: l.remediation })),
  }
  return errors.length === 0
    ? { ok: true, summary: warns.length ? `No errors, ${warns.length} warning${warns.length === 1 ? "" : "s"}` : "No issues", detail }
    : { ok: false, summary: `${errors.length} error${errors.length === 1 ? "" : "s"}: ${errors[0].title}`, detail }
}
