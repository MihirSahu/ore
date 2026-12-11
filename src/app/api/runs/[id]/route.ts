import { handle, requireRun } from "@/lib/auth"
import { destroyRun } from "@/lib/runner"
import { admin } from "@/lib/supabase/admin"

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await params
    await requireRun(id)
    const errors = await destroyRun(id)
    await admin().from("runs").delete().eq("id", id)
    return { ok: true, errors }
  })
}
