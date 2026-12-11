// Turns Claude Code's `--output-format stream-json` lines into timeline
// operations. The line shapes are the Agent SDK's SDKMessage union, so the
// SDK's types are imported for checking only (no runtime dependency).
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk"

export type TimelineEvent = {
  kind: "status" | "user" | "text" | "tool" | "plan" | "result" | "error" | "gate" | "deploy"
  title: string
  detail?: string | null
  state?: "running" | "ok" | "error" | null
  tool_name?: string | null
  tool_use_id?: string | null
  data?: Record<string, unknown> | null
}

export type AgentOp =
  | { op: "insert"; event: TimelineEvent }
  | { op: "tool_result"; toolUseId: string; isError: boolean; output: string }
  | { op: "session"; sessionId: string; model?: string }
  | {
      op: "result"
      isError: boolean
      costUsd: number
      inputTokens: number
      outputTokens: number
      text: string
      turns: number
      durationMs: number
    }

type Block = { type: string; [k: string]: unknown }

const MAX_DETAIL = 4000

function clip(s: string, n = MAX_DETAIL) {
  return s.length > n ? `${s.slice(0, n)}\n… (${s.length - n} more characters)` : s
}

function rel(path: unknown): string {
  const p = typeof path === "string" ? path : ""
  return p.replace(/^\/home\/cua\/app\//, "")
}

/** Short, human labels for Claude Code's built-in tools. */
export function describeTool(name: string, input: Record<string, unknown>): { title: string; detail?: string } {
  switch (name) {
    case "Write":
      return { title: `Created ${rel(input.file_path)}`, detail: clip(String(input.content ?? ""), 1500) }
    case "Edit":
      return {
        title: `Edited ${rel(input.file_path)}`,
        detail: clip(`- ${String(input.old_string ?? "")}\n+ ${String(input.new_string ?? "")}`, 1500),
      }
    case "MultiEdit":
      return { title: `Edited ${rel(input.file_path)}` }
    case "NotebookEdit":
      return { title: `Edited ${rel(input.notebook_path)}` }
    case "Read":
      return { title: `Read ${rel(input.file_path)}` }
    case "Bash": {
      const cmd = String(input.command ?? "")
      const desc = typeof input.description === "string" ? input.description : ""
      if (/supabase\s+db\s+push|db-push\.sh/.test(cmd)) return { title: "Applied database migration", detail: cmd }
      if (/git\s+commit/.test(cmd)) return { title: desc || "Committed changes", detail: cmd }
      return { title: desc || `Ran ${cmd.split("\n")[0].slice(0, 80)}`, detail: cmd }
    }
    case "Glob":
      return { title: `Found files matching ${String(input.pattern ?? "")}` }
    case "Grep":
      return { title: `Searched for ${String(input.pattern ?? "")}` }
    case "WebFetch":
      return { title: `Read ${String(input.url ?? "a web page")}` }
    case "WebSearch":
      return { title: `Searched the web for ${String(input.query ?? "")}` }
    case "Skill":
      return { title: `Loaded skill ${String(input.skill ?? input.name ?? "")}` }
    case "Task":
    case "Agent":
      return { title: `Started a subagent: ${String(input.description ?? "")}`, detail: String(input.prompt ?? "") }
    case "TodoWrite":
      return { title: "Updated the plan" }
    default:
      return { title: name.startsWith("mcp__") ? name.split("__").slice(1).join(" → ") : name }
  }
}

function toolResultText(content: unknown): string {
  if (typeof content === "string") return content
  if (Array.isArray(content)) {
    return content
      .map((c: Block) => (c.type === "text" ? String(c.text ?? "") : c.type === "image" ? "[image]" : ""))
      .join("\n")
  }
  return ""
}

/** Parses one stdout line. Returns no ops for lines that aren't JSON. */
export function parseAgentLine(line: string): AgentOp[] {
  const trimmed = line.trim()
  if (!trimmed.startsWith("{")) return []
  let msg: SDKMessage
  try {
    msg = JSON.parse(trimmed) as SDKMessage
  } catch {
    return []
  }
  const ops: AgentOp[] = []

  switch (msg.type) {
    case "system": {
      if (msg.subtype === "init") {
        ops.push({ op: "session", sessionId: msg.session_id, model: msg.model })
      }
      break
    }
    case "assistant": {
      for (const block of (msg.message.content ?? []) as unknown as Block[]) {
        if (block.type === "text") {
          const text = String(block.text ?? "").trim()
          if (text) ops.push({ op: "insert", event: { kind: "text", title: text } })
        } else if (block.type === "tool_use") {
          const name = String(block.name)
          const input = (block.input ?? {}) as Record<string, unknown>
          if (name === "TodoWrite" && Array.isArray(input.todos)) {
            ops.push({
              op: "insert",
              event: {
                kind: "plan",
                title: "Plan",
                tool_name: name,
                tool_use_id: String(block.id),
                state: "running",
                data: { todos: input.todos },
              },
            })
            continue
          }
          const { title, detail } = describeTool(name, input)
          ops.push({
            op: "insert",
            event: {
              kind: "tool",
              title,
              detail: detail ?? null,
              state: "running",
              tool_name: name,
              tool_use_id: String(block.id),
              data: { input: trimInput(input) },
            },
          })
        }
      }
      break
    }
    case "user": {
      const content = msg.message.content
      if (!Array.isArray(content)) break
      for (const block of content as unknown as Block[]) {
        if (block.type === "tool_result") {
          ops.push({
            op: "tool_result",
            toolUseId: String(block.tool_use_id),
            isError: Boolean(block.is_error),
            output: clip(toolResultText(block.content)),
          })
        }
      }
      break
    }
    case "result": {
      const usage = ((msg as unknown as { usage?: Record<string, number> }).usage ?? {}) as Record<string, number>
      ops.push({
        op: "result",
        isError: msg.is_error,
        costUsd: msg.total_cost_usd ?? 0,
        inputTokens:
          (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0),
        outputTokens: usage.output_tokens ?? 0,
        text: "result" in msg && typeof msg.result === "string" ? msg.result : "",
        turns: msg.num_turns ?? 0,
        durationMs: msg.duration_ms ?? 0,
      })
      break
    }
  }
  return ops
}

function trimInput(input: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(input)) {
    out[k] = typeof v === "string" ? clip(v, 2000) : v
  }
  return out
}
