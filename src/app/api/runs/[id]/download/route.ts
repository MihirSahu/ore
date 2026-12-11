import { createReadStream, statSync } from "node:fs"
import { basename } from "node:path"
import { Readable } from "node:stream"
import { NextResponse } from "next/server"
import { HttpError, viewRun } from "@/lib/auth"
import { desktopArtifact } from "@/lib/deploy"

/** Downloads a desktop run's packaged Mac app. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    await viewRun(id)
    const file = desktopArtifact(id)
    if (!file) throw new HttpError(404, "This app hasn't been packaged yet")
    const stream = Readable.toWeb(createReadStream(file)) as ReadableStream
    return new NextResponse(stream, {
      headers: {
        "content-type": "application/zip",
        "content-length": String(statSync(file).size),
        "content-disposition": `attachment; filename="${basename(file)}"`,
      },
    })
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500
    return NextResponse.json({ error: String(err instanceof Error ? err.message : err) }, { status })
  }
}
