import { Home } from "@/components/home"
import { Landing } from "@/components/landing"
import { canBuild } from "@/lib/auth"
import { env } from "@/lib/env"
import { createClient } from "@/lib/supabase/server"
import type { Run } from "@/lib/types"

export default async function Page() {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  const { data } = await supabase
    .from("runs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(auth.user ? 60 : 6)
  const runs = (data ?? []) as Run[]
  if (!auth.user) return <Landing runs={runs} />
  return <Home initialRuns={runs} email={auth.user.email ?? ""} canBuild={canBuild(auth.user)} kinds={env.kinds} />
}
