import { notFound } from "next/navigation"
import { RunView } from "@/components/run-view"
import { canBuild } from "@/lib/auth"
import { createClient } from "@/lib/supabase/server"
import type { GateCheck, Run, RunEvent } from "@/lib/types"

export default async function RunPage({ params }: PageProps<"/runs/[id]">) {
  const { id } = await params
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  const [run, events, gate] = await Promise.all([
    supabase.from("runs").select("*").eq("id", id).maybeSingle(),
    supabase.from("run_events").select("*").eq("run_id", id).order("id"),
    supabase.from("gate_checks").select("*").eq("run_id", id).order("position"),
  ])
  if (!run.data) notFound()
  // Everyone can watch; only the builder who started it can change it.
  const canEdit = Boolean(auth.user && auth.user.id === run.data.user_id && canBuild(auth.user))
  return (
    <RunView
      initialRun={run.data as Run}
      initialEvents={(events.data ?? []) as RunEvent[]}
      initialGate={(gate.data ?? []) as GateCheck[]}
      canEdit={canEdit}
    />
  )
}
