"use client"

import {
  AlertCircle,
  BookOpen,
  Bot,
  Check,
  ChevronRight,
  Circle,
  CircleDot,
  Database,
  FilePen,
  FilePlus,
  Globe,
  Loader2,
  Rocket,
  Search,
  ShieldCheck,
  Sparkles,
  SquareTerminal,
  Wrench,
  X,
} from "lucide-react"
import { useEffect, useRef } from "react"
import ReactMarkdown from "react-markdown"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { usd } from "@/lib/format"
import type { Run, RunEvent } from "@/lib/types"
import { cn } from "@/lib/utils"

function toolIconType(e: RunEvent) {
  if (e.title.startsWith("Applied database migration")) return Database
  switch (e.tool_name) {
    case "Write":
      return FilePlus
    case "Edit":
    case "MultiEdit":
    case "NotebookEdit":
      return FilePen
    case "Read":
      return BookOpen
    case "Bash":
      return SquareTerminal
    case "Glob":
    case "Grep":
      return Search
    case "WebFetch":
    case "WebSearch":
      return Globe
    case "Skill":
      return Sparkles
    case "Task":
    case "Agent":
      return Bot
    default:
      return Wrench
  }
}

function ToolIcon({ e }: { e: RunEvent }) {
  const cls = "text-muted-foreground size-3.5 shrink-0"
  const Icon = toolIconType(e)
  switch (Icon) {
    case Database: return <Database className={cls} />
    case FilePlus: return <FilePlus className={cls} />
    case FilePen: return <FilePen className={cls} />
    case BookOpen: return <BookOpen className={cls} />
    case SquareTerminal: return <SquareTerminal className={cls} />
    case Search: return <Search className={cls} />
    case Globe: return <Globe className={cls} />
    case Sparkles: return <Sparkles className={cls} />
    case Bot: return <Bot className={cls} />
    default: return <Wrench className={cls} />
  }
}

function StateIcon({ state }: { state: RunEvent["state"] }) {
  if (state === "running") return <Loader2 className="text-muted-foreground size-3.5 animate-spin" />
  if (state === "error") return <X className="text-destructive size-3.5" />
  if (state === "ok") return <Check className="text-muted-foreground size-3.5" />
  return null
}

function Markdown({ children }: { children: string }) {
  return (
    <div className="prose-sm [&_a]:text-primary [&_code]:bg-muted space-y-2 text-sm leading-relaxed [&_a]:underline [&_code]:rounded [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[0.8em] [&_li]:ml-4 [&_ol]:list-decimal [&_ul]:list-disc">
      <ReactMarkdown>{children}</ReactMarkdown>
    </div>
  )
}

function ToolRow({ e }: { e: RunEvent }) {
  const output = typeof e.data?.output === "string" ? e.data.output : ""
  const hasBody = Boolean(e.detail || output)
  return (
    <Collapsible>
      <CollapsibleTrigger
        disabled={!hasBody}
        className="group hover:bg-muted/60 flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm disabled:hover:bg-transparent"
      >
        <ToolIcon e={e} />
        <span className={cn("min-w-0 flex-1 truncate", e.state === "error" && "text-destructive")}>{e.title}</span>
        <StateIcon state={e.state} />
        {hasBody ? (
          <ChevronRight className="text-muted-foreground size-3.5 shrink-0 transition-transform group-data-[panel-open]:rotate-90" />
        ) : null}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="ml-7 flex flex-col gap-1.5 pt-1 pb-2">
          {e.detail ? (
            <pre className="bg-muted/50 max-h-60 overflow-auto rounded-md p-2 font-mono text-xs whitespace-pre-wrap">
              {e.detail}
            </pre>
          ) : null}
          {output ? (
            <pre
              className={cn(
                "max-h-60 overflow-auto rounded-md border p-2 font-mono text-xs whitespace-pre-wrap",
                e.state === "error" ? "border-destructive/40 text-destructive" : "text-muted-foreground",
              )}
            >
              {output}
            </pre>
          ) : null}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

type Todo = { content: string; status: "pending" | "in_progress" | "completed"; activeForm?: string }

function PlanCard({ e }: { e: RunEvent }) {
  const todos = (e.data?.todos as Todo[] | undefined) ?? []
  const done = todos.filter((t) => t.status === "completed").length
  return (
    <div className="bg-card my-1 rounded-lg border p-3">
      <div className="text-muted-foreground mb-2 flex items-center justify-between text-xs font-medium">
        <span>Plan</span>
        <span className="tabular-nums">
          {done}/{todos.length}
        </span>
      </div>
      <ul className="flex flex-col gap-1">
        {todos.map((t, i) => (
          <li key={i} className="flex items-start gap-2 text-sm">
            {t.status === "completed" ? (
              <Check className="text-muted-foreground mt-0.5 size-3.5 shrink-0" />
            ) : t.status === "in_progress" ? (
              <CircleDot className="text-primary mt-0.5 size-3.5 shrink-0" />
            ) : (
              <Circle className="text-muted-foreground/60 mt-0.5 size-3.5 shrink-0" />
            )}
            <span className={cn(t.status === "completed" && "text-muted-foreground line-through")}>
              {t.status === "in_progress" && t.activeForm ? t.activeForm : t.content}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function EventRow({ e }: { e: RunEvent }) {
  switch (e.kind) {
    case "tool":
      return <ToolRow e={e} />
    case "plan":
      return <PlanCard e={e} />
    case "text":
      return (
        <div className="px-2 py-1.5">
          <Markdown>{e.title}</Markdown>
        </div>
      )
    case "user":
      return (
        <div className="flex justify-end px-2 py-1.5">
          <div className="bg-primary text-primary-foreground max-w-[85%] rounded-lg rounded-br-sm px-3 py-2 text-sm whitespace-pre-wrap">
            {e.title}
          </div>
        </div>
      )
    case "result":
      return (
        <div className="bg-card my-1 rounded-lg border p-3">
          <div className="mb-1.5 flex items-center justify-between text-xs font-medium">
            <span className="flex items-center gap-1.5">
              {e.state === "error" ? <X className="text-destructive size-3.5" /> : <Check className="size-3.5" />}
              {e.title}
            </span>
            <span className="text-muted-foreground tabular-nums">
              {typeof e.data?.costUsd === "number" ? usd(e.data.costUsd) : null}
              {typeof e.data?.durationMs === "number" ? ` · ${Math.round(e.data.durationMs / 60000)}m` : null}
            </span>
          </div>
          {e.detail ? <Markdown>{e.detail}</Markdown> : null}
        </div>
      )
    case "error":
      return (
        <div className="border-destructive/40 bg-destructive/5 my-1 rounded-lg border p-3 text-sm">
          <div className="text-destructive flex items-center gap-1.5 font-medium">
            <AlertCircle className="size-3.5" />
            {e.title}
          </div>
          {e.detail ? (
            <pre className="text-muted-foreground mt-1.5 max-h-48 overflow-auto font-mono text-xs whitespace-pre-wrap">
              {e.detail}
            </pre>
          ) : null}
        </div>
      )
    case "gate":
    case "deploy": {
      const Icon = e.kind === "gate" ? ShieldCheck : Rocket
      return (
        <div className="flex items-center gap-2 px-2 py-1.5 text-sm font-medium">
          <Icon className={cn("size-3.5", e.state === "error" ? "text-destructive" : "text-primary")} />
          <span className="flex-1">{e.title}</span>
          <StateIcon state={e.state} />
        </div>
      )
    }
    default:
      return (
        <div className="text-muted-foreground flex items-center gap-2 px-2 py-1 text-xs">
          <StateIcon state={e.state ?? "ok"} />
          <span className="min-w-0 flex-1 truncate" title={e.detail ?? undefined}>
            {e.title}
            {e.detail ? <span className="text-muted-foreground/70"> · {e.detail}</span> : null}
          </span>
        </div>
      )
  }
}

export function Timeline({ events, run }: { events: RunEvent[]; run: Run }) {
  const ref = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)

  useEffect(() => {
    const el = ref.current
    if (el && pinned.current) el.scrollTop = el.scrollHeight
  }, [events])

  return (
    <div
      ref={ref}
      onScroll={(e) => {
        const el = e.currentTarget
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
      }}
      className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-3"
    >
      <div className="bg-muted/40 mb-2 rounded-lg p-3 text-sm whitespace-pre-wrap">{run.prompt}</div>
      {events.map((e) => (
        <EventRow key={e.id} e={e} />
      ))}
      {["queued", "provisioning", "building"].includes(run.status) ? (
        <div className="text-muted-foreground flex items-center gap-2 px-2 py-2 text-xs">
          <Loader2 className="size-3.5 animate-spin" />
          {run.phase ?? "Working"}…
        </div>
      ) : null}
    </div>
  )
}
