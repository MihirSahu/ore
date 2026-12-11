// Row shapes shared by the server and the browser.
import type { AppKind } from "@/lib/kinds"

export type RunStatus =
  | "queued"
  | "provisioning"
  | "building"
  | "ready"
  | "gating"
  | "gate_failed"
  | "deploying"
  | "live"
  | "failed"
  | "stopped"

export type Run = {
  id: string
  user_id: string
  prompt: string
  kind: AppKind
  title: string
  slug: string
  status: RunStatus
  phase: string | null
  vm_name: string | null
  preview_url: string | null
  agent_session_id: string | null
  app_project_ref: string | null
  app_supabase_url: string | null
  deploy_url: string | null
  cost_usd: number
  input_tokens: number
  output_tokens: number
  error: string | null
  created_at: string
  updated_at: string
}

export type RunEvent = {
  id: number
  run_id: string
  kind: "status" | "user" | "text" | "tool" | "plan" | "result" | "error" | "gate" | "deploy"
  title: string
  detail: string | null
  state: "running" | "ok" | "error" | null
  tool_name: string | null
  tool_use_id: string | null
  data: Record<string, unknown> | null
  created_at: string
  updated_at: string
}

export type GateKey = "build" | "signup" | "cross_user" | "advisor"

export type GateCheck = {
  run_id: string
  key: GateKey
  position: number
  label: string
  status: "pending" | "running" | "passed" | "failed" | "skipped"
  summary: string | null
  detail: Record<string, unknown> | null
  updated_at: string
}
