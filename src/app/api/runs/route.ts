import { handle, HttpError, requireBuilder } from "@/lib/auth"
import { env } from "@/lib/env"
import { isAppKind } from "@/lib/kinds"
import { admin } from "@/lib/supabase/admin"
import { slugify, titleFromPrompt } from "@/lib/runs"
import { startRun } from "@/lib/runner"

// Builds in progress (a finished app keeps its VM but doesn't count).
const ACTIVE = ["queued", "provisioning", "building", "gating", "deploying"]

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireBuilder()
    const { prompt, kind = "web" } = (await req.json()) as { prompt?: string; kind?: unknown }
    if (!prompt?.trim()) throw new HttpError(400, "Describe the app first")
    if (!isAppKind(kind) || !env.kinds.includes(kind)) throw new HttpError(400, "This kind of app isn't available here")
    if (env.maxActiveRuns > 0) {
      const { count } = await admin()
        .from("runs")
        .select("id", { count: "exact", head: true })
        .in("status", ACTIVE)
      if ((count ?? 0) >= env.maxActiveRuns) {
        throw new HttpError(429, "Another build is in progress. Try again when it finishes.")
      }
    }
    const title = titleFromPrompt(prompt)
    const { data, error } = await admin()
      .from("runs")
      .insert({
        user_id: user.id,
        prompt: prompt.trim(),
        title,
        slug: slugify(title),
        status: "queued",
        // Web is the column default; leaving it out keeps web builds working
        // even before the kind migration is applied.
        ...(kind === "web" ? {} : { kind }),
      })
      .select("id")
      .single()
    if (error) throw error
    void startRun(data.id)
    return { id: data.id }
  })
}
