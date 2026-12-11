import pg from "pg"
import { handle, viewRun } from "@/lib/auth"
import { appProjectFor } from "@/lib/runner"

export type DbTable = {
  name: string
  rls: boolean
  rows: number
  columns: Array<{ name: string; type: string; nullable: boolean; default: string | null }>
  policies: Array<{ name: string; command: string; roles: string[]; using: string | null; check: string | null }>
}
export type DbResponse = { ready: boolean; ref?: string; url?: string; tables: DbTable[]; migrations: string[] }

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async (): Promise<DbResponse> => {
    const { id } = await params
    const run = await viewRun(id)
    const app = await appProjectFor(run)
    if (!app) return { ready: false, tables: [], migrations: [] }
    const db = new pg.Client({ connectionString: app.dbUrl, ssl: { rejectUnauthorized: false } })
    await db.connect()
    try {
      const [tables, columns, policies, migrations] = await Promise.all([
        db.query<{ name: string; rls: boolean; rows: string }>(
          `select c.relname as name, c.relrowsecurity as rls, greatest(c.reltuples, 0)::bigint as rows
             from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind in ('r','p') order by c.relname`,
        ),
        db.query<{ table_name: string; column_name: string; data_type: string; is_nullable: string; column_default: string | null }>(
          `select table_name, column_name, data_type, is_nullable, column_default
             from information_schema.columns where table_schema = 'public' order by table_name, ordinal_position`,
        ),
        db.query<{ tablename: string; policyname: string; cmd: string; roles: string[]; qual: string | null; with_check: string | null }>(
          `select tablename, policyname, cmd, roles, qual, with_check from pg_policies where schemaname = 'public' order by tablename, policyname`,
        ),
        db
          .query<{ version: string; name: string | null }>(
            `select version, name from supabase_migrations.schema_migrations order by version`,
          )
          .catch(() => ({ rows: [] as Array<{ version: string; name: string | null }> })),
      ])
      return {
        ready: true,
        ref: app.ref,
        url: `https://supabase.com/dashboard/project/${app.ref}`,
        tables: tables.rows.map((t) => ({
          name: t.name,
          rls: t.rls,
          rows: Number(t.rows),
          columns: columns.rows
            .filter((c) => c.table_name === t.name)
            .map((c) => ({ name: c.column_name, type: c.data_type, nullable: c.is_nullable === "YES", default: c.column_default })),
          policies: policies.rows
            .filter((p) => p.tablename === t.name)
            .map((p) => ({ name: p.policyname, command: p.cmd, roles: parseRoles(p.roles), using: p.qual, check: p.with_check })),
        })),
        migrations: migrations.rows.map((m) => `${m.version}${m.name ? `_${m.name}` : ""}`),
      }
    } finally {
      await db.end().catch(() => {})
    }
  })
}

function parseRoles(roles: string[] | string): string[] {
  if (Array.isArray(roles)) return roles
  return String(roles).replace(/[{}]/g, "").split(",").filter(Boolean)
}
