import "server-only"
import type { User } from "@supabase/supabase-js"
import { NextResponse } from "next/server"
import { env } from "@/lib/env"
import { currentUser } from "@/lib/supabase/server"
import { getRun, type Run } from "@/lib/runs"

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function requireUser() {
  const user = await currentUser()
  if (!user) throw new HttpError(401, "Sign in first")
  return user
}

/** Whether this user may start builds (ORE_BUILDERS, or anyone signed in when it's empty). */
export function canBuild(user: Pick<User, "email"> | null | undefined) {
  if (!user) return false
  const builders = env.builders
  return builders.length === 0 || builders.includes((user.email ?? "").toLowerCase())
}

export async function requireBuilder() {
  const user = await requireUser()
  if (!canBuild(user)) throw new HttpError(403, "This account can view projects but not build them")
  return user
}

/** A run its owner can change (chat, gate, deploy, delete). */
export async function requireRun(id: string): Promise<Run> {
  const user = await requireBuilder()
  const run = await getRun(id).catch(() => null)
  if (!run || run.user_id !== user.id) throw new HttpError(404, "Run not found")
  return run
}

/** A run anyone can look at (diff, database, VM screen, download). */
export async function viewRun(id: string): Promise<Run> {
  const run = await getRun(id).catch(() => null)
  if (!run) throw new HttpError(404, "Run not found")
  return run
}

export function handle(fn: () => Promise<unknown>) {
  return fn().then(
    (body) => NextResponse.json(body ?? { ok: true }),
    (err) => {
      const status = err instanceof HttpError ? err.status : 500
      if (status === 500) console.error("[ore] api", err)
      return NextResponse.json({ error: String(err instanceof Error ? err.message : err) }, { status })
    },
  )
}
