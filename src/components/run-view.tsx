"use client"

import { ChevronLeft, Coins, Trash2 } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { ChatBox } from "@/components/chat-box"
import { DatabaseView } from "@/components/database-view"
import { DiffView } from "@/components/diff-view"
import { KindIcon } from "@/components/kind-icon"
import { PreviewPane } from "@/components/preview-pane"
import { ShipGate } from "@/components/ship-gate"
import { StatusBadge } from "@/components/status-badge"
import { Timeline } from "@/components/timeline"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { tokens, usd } from "@/lib/format"
import type { GateCheck, Run, RunEvent } from "@/lib/types"
import { useRealtime } from "@/lib/use-realtime"

export function RunView({
  initialRun,
  initialEvents,
  initialGate,
  canEdit,
}: {
  initialRun: Run
  initialEvents: RunEvent[]
  initialGate: GateCheck[]
  canEdit: boolean
}) {
  const router = useRouter()
  const [run, setRun] = useState(initialRun)
  const [events, setEvents] = useState(initialEvents)
  const [gate, setGate] = useState(initialGate)
  const [tab, setTab] = useState("preview")
  const [deleting, setDeleting] = useState(false)

  useRealtime(`run-${run.id}`, [
    {
      table: "runs",
      filter: `id=eq.${run.id}`,
      onChange: (p) => {
        if (p.eventType !== "DELETE") setRun(p.new as unknown as Run)
      },
    },
    {
      table: "run_events",
      filter: `run_id=eq.${run.id}`,
      onChange: (p) => {
        if (p.eventType === "DELETE") return
        const row = p.new as unknown as RunEvent
        setEvents((es) => {
          const i = es.findIndex((e) => e.id === row.id)
          if (i === -1) return [...es, row].sort((a, b) => a.id - b.id)
          const next = es.slice()
          next[i] = row
          return next
        })
      },
    },
    {
      table: "gate_checks",
      filter: `run_id=eq.${run.id}`,
      onChange: (p) => {
        if (p.eventType === "DELETE") return
        const row = p.new as unknown as GateCheck
        setGate((gs) => {
          const rest = gs.filter((g) => g.key !== row.key)
          return [...rest, row].sort((a, b) => a.position - b.position)
        })
      },
    },
  ])

  async function destroy() {
    setDeleting(true)
    const res = await fetch(`/api/runs/${run.id}`, { method: "DELETE" })
    const body = await res.json()
    if (!res.ok) {
      setDeleting(false)
      toast.error(body.error ?? "Couldn't delete")
      return
    }
    if (body.errors?.length) toast.warning(body.errors.join("\n"))
    router.replace("/")
  }

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center gap-3 border-b px-4 py-2.5">
        <Button
          variant="ghost"
          size="icon-sm"
          render={<Link href="/" />}
          nativeButton={false}
          aria-label="All projects"
        >
          <ChevronLeft />
        </Button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <KindIcon kind={run.kind} className="text-muted-foreground size-4 shrink-0" />
            <h1 className="truncate font-medium">{run.title}</h1>
            <StatusBadge status={run.status} kind={run.kind} />
            {run.phase ? <span className="text-muted-foreground truncate text-xs">{run.phase}</span> : null}
          </div>
        </div>
        <Tooltip>
          <TooltipTrigger
            render={<span className="text-muted-foreground flex items-center gap-1.5 text-xs tabular-nums" />}
          >
            <Coins className="size-3.5" />
            {usd(run.cost_usd)}
          </TooltipTrigger>
          <TooltipContent>
            {tokens(run.input_tokens)} input · {tokens(run.output_tokens)} output tokens
          </TooltipContent>
        </Tooltip>
        {canEdit ? (
          <Dialog>
            <DialogTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Delete project" />}>
              <Trash2 />
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete {run.title}?</DialogTitle>
                <DialogDescription>
                  This deletes the VM and the app&apos;s Supabase project, which frees a project slot. A Vercel
                  deployment stays up.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
                <Button variant="destructive" onClick={destroy} disabled={deleting}>
                  {deleting ? "Deleting…" : "Delete"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : null}
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[380px] shrink-0 flex-col border-r">
          <Timeline events={events} run={run} />
          {canEdit ? (
            <ChatBox run={run} />
          ) : (
            <p className="text-muted-foreground border-t px-4 py-3 text-xs">
              You&apos;re viewing this project. Only the person who started it can send changes.
            </p>
          )}
        </aside>

        <main className="flex min-w-0 flex-1 flex-col">
          <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="flex min-h-0 flex-1 flex-col gap-0">
            <div className="border-b px-3 py-2">
              <TabsList>
                <TabsTrigger value="preview">Preview</TabsTrigger>
                <TabsTrigger value="diff">Diff</TabsTrigger>
                <TabsTrigger value="database">Database</TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="preview" keepMounted className="min-h-0 flex-1 data-[hidden]:hidden">
              <PreviewPane run={run} />
            </TabsContent>
            <TabsContent value="diff" className="min-h-0 flex-1 overflow-auto">
              <DiffView runId={run.id} refreshKey={events.length} />
            </TabsContent>
            <TabsContent value="database" className="min-h-0 flex-1 overflow-auto">
              <DatabaseView runId={run.id} refreshKey={events.length} />
            </TabsContent>
          </Tabs>
        </main>

        <aside className="flex w-[340px] shrink-0 flex-col border-l">
          <ShipGate run={run} checks={gate} canEdit={canEdit} />
        </aside>
      </div>
    </div>
  )
}
