import { handle, HttpError, requireRun } from "@/lib/auth"
import { isAgentBusy, sendMessage } from "@/lib/runner"

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await params
    const run = await requireRun(id)
    const { text } = (await req.json()) as { text?: string }
    if (!text?.trim()) throw new HttpError(400, "Write a message first")
    if (!run.vm_name) throw new HttpError(409, "The VM isn't running")
    if (isAgentBusy(id) || ["provisioning", "gating", "deploying"].includes(run.status))
      throw new HttpError(409, "Wait for the current step to finish")
    await sendMessage(id, text.trim())
  })
}
