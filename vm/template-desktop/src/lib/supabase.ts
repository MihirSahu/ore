// The app's Supabase client (renderer process). Sessions persist in
// localStorage, which Electron keeps between launches.
import { createClient } from "@supabase/supabase-js"

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** False until Ore has written the project's URL and key (the first minute of a build). */
export const supabaseReady = Boolean(url && key)

export const supabase = createClient(url || "http://localhost:54321", key || "not-ready", {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
})
