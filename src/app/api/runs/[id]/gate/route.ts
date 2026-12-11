import { handle, HttpError, requireRun } from "@/lib/auth"
import { runGate } from "@/lib/gate"
import { isAgentBusy } from "@/lib/runner"

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await params
    const run = await requireRun(id)
    if (isAgentBusy(id) || ["provisioning", "building", "gating", "deploying"].includes(run.status))
      throw new HttpError(409, "Wait for the current step to finish")
    void runGate(id)
  })
}
