"use client"

import { ChevronRight, GitCommitHorizontal, Loader2 } from "lucide-react"
import { useEffect, useState } from "react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import type { DiffResponse } from "@/app/api/runs/[id]/diff/route"
import { cn } from "@/lib/utils"

export function DiffView({ runId, refreshKey }: { runId: string; refreshKey: number }) {
  const [data, setData] = useState<DiffResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const t = setTimeout(async () => {
      const res = await fetch(`/api/runs/${runId}/diff`)
      const body = await res.json()
      if (cancelled) return
      if (!res.ok) setError(body.error ?? "Couldn't load the diff")
      else {
        setError(null)
        setData(body)
      }
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [runId, refreshKey])

  if (error) return <p className="text-muted-foreground p-6 text-sm">{error}</p>
  if (!data)
    return (
      <div className="text-muted-foreground flex items-center gap-2 p-6 text-sm">
        <Loader2 className="size-4 animate-spin" /> Loading changes…
      </div>
    )
  if (data.files.length === 0) return <p className="text-muted-foreground p-6 text-sm">No changes yet.</p>

  const adds = data.files.reduce((n, f) => n + f.additions, 0)
  const dels = data.files.reduce((n, f) => n + f.deletions, 0)

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-center gap-3 text-sm">
        <span className="font-medium">
          {data.files.length} file{data.files.length === 1 ? "" : "s"} changed
        </span>
        <span className="text-emerald-500 tabular-nums">+{adds}</span>
        <span className="text-red-500 tabular-nums">−{dels}</span>
      </div>
      {data.commits.length > 0 ? (
        <ul className="text-muted-foreground flex flex-col gap-1 text-xs">
          {data.commits.map((c) => (
            <li key={c.sha} className="flex items-center gap-2">
              <GitCommitHorizontal className="size-3.5" />
              <span className="font-mono">{c.sha}</span>
              <span className="text-foreground truncate">{c.subject}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-col gap-2">
        {data.files.map((f) => (
          <Collapsible key={f.path} defaultOpen={data.files.length <= 6} className="rounded-lg border">
            <CollapsibleTrigger className="group hover:bg-muted/50 flex w-full items-center gap-2 px-3 py-2 text-left text-sm">
              <ChevronRight className="text-muted-foreground size-3.5 transition-transform group-data-[panel-open]:rotate-90" />
              <span className="min-w-0 flex-1 truncate font-mono text-xs">{f.path}</span>
              <span className="text-xs text-emerald-500 tabular-nums">+{f.additions}</span>
              <span className="text-xs text-red-500 tabular-nums">−{f.deletions}</span>
            </CollapsibleTrigger>
            <CollapsibleContent>
              {f.binary ? (
                <p className="text-muted-foreground border-t px-3 py-2 text-xs">Binary file</p>
              ) : (
                <pre className="overflow-x-auto border-t font-mono text-xs leading-5">
                  {f.patch.split("\n").map((line, i) => (
                    <div
                      key={i}
                      className={cn(
                        "px-3 whitespace-pre",
                        line.startsWith("+") && "bg-emerald-500/10 text-emerald-300",
                        line.startsWith("-") && "bg-red-500/10 text-red-300",
                        line.startsWith("@@") && "text-muted-foreground bg-muted/40",
                      )}
                    >
                      {line || " "}
                    </div>
                  ))}
                </pre>
              )}
            </CollapsibleContent>
          </Collapsible>
        ))}
      </div>
      {data.truncated ? <p className="text-muted-foreground text-xs">The diff is too large to show in full.</p> : null}
    </div>
  )
}
