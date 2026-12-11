import { handle, HttpError, requireRun } from "@/lib/auth"
import { deployRun } from "@/lib/deploy"
import { admin } from "@/lib/supabase/admin"

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await params
    const run = await requireRun(id)
    if (run.status !== "ready" && run.status !== "live") throw new HttpError(409, "Run the ship gate first")
    const { data } = await admin().from("gate_checks").select("status").eq("run_id", id)
    if (!data?.length || data.some((c) => c.status !== "passed"))
      throw new HttpError(409, "Every ship gate check has to pass before deploying")
    void deployRun(id).catch((err) => console.error("[ore] deploy", err))
  })
}
