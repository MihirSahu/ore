import "server-only"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { env } from "@/lib/env"

const g = globalThis as unknown as { __oreAdmin?: SupabaseClient }

/** Service-role client for Ore's own database. Server only. */
export function admin(): SupabaseClient {
  g.__oreAdmin ??= createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return g.__oreAdmin
}
