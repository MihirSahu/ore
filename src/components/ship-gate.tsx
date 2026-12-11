"use client"

import {
  Check,
  ChevronRight,
  Circle,
  Download,
  ExternalLink,
  Loader2,
  Minus,
  Package,
  Rocket,
  ShieldCheck,
  X,
} from "lucide-react"
import { useState } from "react"
import QRCode from "react-qr-code"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { KIND_INFO } from "@/lib/kinds"
import type { GateCheck, Run } from "@/lib/types"
import { cn } from "@/lib/utils"

const DESCRIPTIONS: Record<string, string> = {
  build: "next build succeeds inside the VM",
  signup: "Two fresh users can sign up and get sessions",
  cross_user:
    "User B tries to read, change, delete and forge user A's rows in every table. So does a signed-out visitor.",
  advisor: "Supabase's security lints report no errors",
}

function Status({ status }: { status: GateCheck["status"] }) {
  switch (status) {
    case "running":
      return <Loader2 className="size-4 animate-spin text-amber-400" />
    case "passed":
      return (
        <span className="flex size-4 items-center justify-center rounded-full bg-emerald-500/15">
          <Check className="size-3 text-emerald-400" />
        </span>
      )
    case "failed":
      return (
        <span className="bg-destructive/15 flex size-4 items-center justify-center rounded-full">
          <X className="text-destructive size-3" />
        </span>
      )
    case "skipped":
      return <Minus className="text-muted-foreground size-4" />
    default:
      return <Circle className="text-muted-foreground/50 size-4" />
  }
}

type AttackRow = {
  table: string
  rls: boolean
  owner: boolean
  read: string
  update: string
  delete: string
  forge: string
  anon: string
  note?: string
}

function AttackTable({ rows }: { rows: AttackRow[] }) {
  const cols = ["read", "update", "delete", "forge", "anon"] as const
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-muted-foreground">
            <th className="py-1 pr-2 text-left font-normal">table</th>
            {cols.map((c) => (
              <th key={c} className="px-1 py-1 font-normal">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.table} className="border-t" title={r.note}>
              <td className="max-w-24 truncate py-1 pr-2 font-mono">{r.table}</td>
              {cols.map((c) => (
                <td key={c} className="px-1 py-1 text-center">
                  {r[c] === "blocked" ? (
                    <Check className="mx-auto size-3 text-emerald-400" />
                  ) : r[c] === "LEAKED" ? (
                    <span className="text-destructive font-semibold">leak</span>
                  ) : (
                    <span className="text-muted-foreground">·</span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.some((r) => r.note) ? (
        <ul className="text-muted-foreground mt-2 flex flex-col gap-0.5 text-[11px]">
          {rows
            .filter((r) => r.note)
            .map((r) => (
              <li key={r.table}>
                <span className="font-mono">{r.table}</span>: {r.note}
              </li>
            ))}
        </ul>
      ) : null}
    </div>
  )
}

type Lint = { level: string; title: string; detail: string; remediation?: string }

function Detail({ check }: { check: GateCheck }) {
  const d = check.detail ?? {}
  if (check.key === "cross_user" && Array.isArray(d.tables)) return <AttackTable rows={d.tables as AttackRow[]} />
  if (check.key === "advisor" && Array.isArray(d.lints)) {
    const lints = d.lints as Lint[]
    if (lints.length === 0) return <p className="text-muted-foreground text-xs">No findings.</p>
    return (
      <ul className="flex flex-col gap-1.5 text-xs">
        {lints.map((l, i) => (
          <li key={i}>
            <span className={cn("font-medium", l.level === "ERROR" ? "text-destructive" : "text-amber-400")}>
              {l.level}
            </span>{" "}
            {l.title}
            <div className="text-muted-foreground">{l.detail}</div>
          </li>
        ))}
      </ul>
    )
  }
  if (check.key === "signup" && Array.isArray(d.users))
    return (
      <ul className="text-muted-foreground font-mono text-xs">
        {(d.users as string[]).map((u) => (
          <li key={u}>{u}</li>
        ))}
      </ul>
    )
  if (typeof d.log === "string")
    return (
      <pre className="text-muted-foreground max-h-56 overflow-auto font-mono text-[11px] whitespace-pre-wrap">
        {d.log}
      </pre>
    )
  return null
}

export function ShipGate({ run, checks, canEdit }: { run: Run; checks: GateCheck[]; canEdit: boolean }) {
  const [pending, setPending] = useState<"gate" | "deploy" | null>(null)
  const allPassed = checks.length === 4 && checks.every((c) => c.status === "passed")
  const running = checks.some((c) => c.status === "running") || run.status === "gating"
  const busy = ["queued", "provisioning", "building", "gating", "deploying"].includes(run.status)
  const kind = run.kind ?? "web"
  const info = KIND_INFO[kind]
  const desktop = kind === "desktop"

  async function post(kind: "gate" | "deploy") {
    setPending(kind)
    const res = await fetch(`/api/runs/${run.id}/${kind}`, { method: "POST" })
    setPending(null)
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      toast.error(body.error ?? "Something went wrong")
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b px-4 py-3">
        <div className="flex items-center gap-2 font-medium">
          <ShieldCheck className="size-4" />
          Ship gate
        </div>
        <p className="text-muted-foreground mt-0.5 text-xs">
          {desktop ? "Packaging" : "Deploy"} unlocks when every check passes.
        </p>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2">
        {(checks.length ? checks : placeholders(run.id)).map((c) => {
          const hasDetail = Boolean(c.detail && Object.keys(c.detail).length)
          return (
            <Collapsible key={c.key} className="rounded-lg">
              <CollapsibleTrigger
                disabled={!hasDetail}
                className="group hover:bg-muted/50 flex w-full items-start gap-3 rounded-lg p-2 text-left disabled:hover:bg-transparent"
              >
                <span className="mt-0.5">
                  <Status status={c.status} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{c.label}</span>
                  <span
                    className={cn(
                      "block text-xs",
                      c.status === "failed" ? "text-destructive" : "text-muted-foreground",
                    )}
                  >
                    {c.summary ?? (c.key === "build" ? info.buildDetail : DESCRIPTIONS[c.key])}
                  </span>
                </span>
                {hasDetail ? (
                  <ChevronRight className="text-muted-foreground mt-1 size-3.5 transition-transform group-data-[panel-open]:rotate-90" />
                ) : null}
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className="bg-muted/30 mx-2 mb-2 rounded-md p-2.5">
                  <Detail check={c} />
                </div>
              </CollapsibleContent>
            </Collapsible>
          )
        })}
      </div>

      <div className="flex flex-col gap-3 border-t p-4">
        {run.deploy_url && desktop ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border p-4 text-center">
            <Button className="w-full" nativeButton={false} render={<a href={run.deploy_url} download />}>
              <Download data-icon="inline-start" />
              Download Mac app
            </Button>
            <p className="text-muted-foreground text-xs">
              Apple silicon. It isn&apos;t notarized, so open it the first time with right-click → Open.
            </p>
          </div>
        ) : run.deploy_url ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border p-4">
            <div className="rounded-md bg-white p-2">
              <QRCode value={run.deploy_url} size={132} />
            </div>
            <a
              href={run.deploy_url}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 text-sm font-medium hover:underline"
            >
              {run.deploy_url.replace("https://", "")}
              <ExternalLink className="size-3.5" />
            </a>
          </div>
        ) : null}
        {canEdit ? (
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="flex-1"
              disabled={busy || running || pending !== null || !run.vm_name}
              onClick={() => post("gate")}
            >
              {running ? "Attacking…" : "Run gate"}
            </Button>
            <Button className="flex-1" disabled={!allPassed || busy || pending !== null} onClick={() => post("deploy")}>
              {desktop ? <Package data-icon="inline-start" /> : <Rocket data-icon="inline-start" />}
              {run.status === "deploying"
                ? desktop
                  ? "Packaging…"
                  : "Deploying…"
                : run.deploy_url
                  ? desktop
                    ? "Package again"
                    : "Redeploy"
                  : info.shipLabel}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  )
}

function placeholders(runId: string): GateCheck[] {
  const labels: Array<[GateCheck["key"], string]> = [
    ["build", "Production build"],
    ["signup", "Sign-up works"],
    ["cross_user", "Cross-user attack"],
    ["advisor", "Supabase Security Advisor"],
  ]
  return labels.map(([key, label], i) => ({
    run_id: runId,
    key,
    label,
    position: i,
    status: "pending",
    summary: null,
    detail: null,
    updated_at: "",
  }))
}
