import { NextResponse } from "next/server"
import { HttpError, viewRun } from "@/lib/auth"
import { screenshot } from "@/lib/vm"

/** A JPEG of the VM's screen, polled by the desktop preview. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const run = await viewRun(id)
    if (!run.vm_name) throw new HttpError(409, "The VM isn't running yet")
    const jpeg = await screenshot(run.vm_name)
    return new NextResponse(new Uint8Array(jpeg), {
      headers: { "content-type": "image/jpeg", "cache-control": "no-store" },
    })
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 503
    return NextResponse.json({ error: String(err instanceof Error ? err.message : err) }, { status })
  }
}
