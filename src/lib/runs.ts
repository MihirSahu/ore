import "server-only"
import { admin } from "@/lib/supabase/admin"
import type { TimelineEvent } from "@/lib/agent-events"

import type { GateKey, Run } from "@/lib/types"
export type { GateKey, Run, RunStatus } from "@/lib/types"

export const GATE_CHECKS: Array<{ key: GateKey; label: string }> = [
  { key: "build", label: "Production build" },
  { key: "signup", label: "Sign-up works" },
  { key: "cross_user", label: "Cross-user attack" },
  { key: "advisor", label: "Supabase Security Advisor" },
]

export async function getRun(id: string): Promise<Run> {
  const { data, error } = await admin().from("runs").select("*").eq("id", id).single()
  if (error) throw error
  return data as Run
}

export async function updateRun(id: string, patch: Partial<Run>) {
  const { error } = await admin().from("runs").update(patch).eq("id", id)
  if (error) throw error
}

/** Appends a timeline event and returns its id. */
// Timelines are public, so hide secrets the agent might print: database URLs
// with passwords, and Supabase and Anthropic keys. The app's anon key is public
// by design and stays.
const SECRETS: Array<[RegExp, string]> = [
  [/(postgres(?:ql)?:\/\/[^:\s/@]+:)[^@\s]+@/gi, "$1[hidden]@"],
  [/\bsbp_[A-Za-z0-9]{20,}/g, "sbp_[hidden]"],
  [/\bsk-ant-[A-Za-z0-9_-]{10,}/g, "sk-ant-[hidden]"],
  [/\bsb_secret_[A-Za-z0-9_-]{10,}/g, "sb_secret_[hidden]"],
]

function redact<T>(value: T): T {
  if (value == null) return value
  let s = JSON.stringify(value)
  if (!SECRETS.some(([re]) => (re.lastIndex = 0, re.test(s)))) return value
  for (const [re, to] of SECRETS) s = s.replace(re, to)
  return JSON.parse(s) as T
}

export async function addEvent(run: Pick<Run, "id" | "user_id">, ev: TimelineEvent): Promise<number> {
  const { data, error } = await admin()
    .from("run_events")
    .insert({ run_id: run.id, user_id: run.user_id, ...redact(ev) })
    .select("id")
    .single()
  if (error) {
    console.error("[ore] addEvent", error)
    return -1
  }
  return (data as { id: number }).id
}

export async function updateEvent(id: number, patch: Partial<TimelineEvent>) {
  if (id < 0) return
  const { error } = await admin().from("run_events").update(redact(patch)).eq("id", id)
  if (error) console.error("[ore] updateEvent", error)
}

export async function resetGate(run: Pick<Run, "id" | "user_id">) {
  const rows = GATE_CHECKS.map((c, i) => ({
    run_id: run.id,
    user_id: run.user_id,
    key: c.key,
    position: i,
    label: c.label,
    status: "pending",
    summary: null,
    detail: null,
  }))
  const { error } = await admin().from("gate_checks").upsert(rows)
  if (error) throw error
}

export async function setGate(
  runId: string,
  key: GateKey,
  status: "pending" | "running" | "passed" | "failed" | "skipped",
  summary?: string | null,
  detail?: unknown,
) {
  const { error } = await admin()
    .from("gate_checks")
    .update({ status, summary: summary ?? null, detail: detail ?? null })
    .eq("run_id", runId)
    .eq("key", key)
  if (error) console.error("[ore] setGate", error)
}

export function titleFromPrompt(prompt: string) {
  const first = prompt.trim().split(/[.\n!?]/)[0] ?? prompt
  const words = first.replace(/^(build|make|create)\s+(me\s+)?(an?\s+)?/i, "").split(/\s+/).slice(0, 7).join(" ")
  const t = words.length > 56 ? `${words.slice(0, 55)}…` : words
  return t.charAt(0).toUpperCase() + t.slice(1)
}

export function slugify(title: string) {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28)
    .replace(/-+$/g, "")
  const rand = Math.random().toString(36).slice(2, 6)
  return `${base || "app"}-${rand}`
}
