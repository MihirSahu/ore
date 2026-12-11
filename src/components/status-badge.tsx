import { Loader2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import type { AppKind } from "@/lib/kinds"
import type { RunStatus } from "@/lib/types"
import { cn } from "@/lib/utils"

const LABELS: Record<RunStatus, { label: string; dot: string; spin?: boolean }> = {
  queued: { label: "Building", dot: "bg-sky-400", spin: true },
  provisioning: { label: "Building", dot: "bg-sky-400", spin: true },
  building: { label: "Building", dot: "bg-sky-400", spin: true },
  ready: { label: "Ready to ship", dot: "bg-emerald-400" },
  gating: { label: "Under attack", dot: "bg-amber-400", spin: true },
  gate_failed: { label: "Gate failed", dot: "bg-red-500" },
  deploying: { label: "Deploying", dot: "bg-violet-400", spin: true },
  live: { label: "Live", dot: "bg-emerald-400" },
  failed: { label: "Failed", dot: "bg-red-500" },
  stopped: { label: "Stopped", dot: "bg-muted-foreground" },
}

export function StatusBadge({ status, kind, className }: { status: RunStatus; kind?: AppKind; className?: string }) {
  const base = LABELS[status] ?? LABELS.queued
  // A desktop app isn't "live" anywhere: it's packaged for download.
  const s =
    kind === "desktop" && status === "live"
      ? { ...base, label: "Packaged" }
      : kind === "desktop" && status === "deploying"
        ? { ...base, label: "Packaging" }
        : base
  return (
    <Badge variant="outline" className={cn("gap-1.5 font-normal", className)}>
      {s.spin ? <Loader2 className="size-3 animate-spin" /> : <span className={cn("size-1.5 rounded-full", s.dot)} />}
      {s.label}
    </Badge>
  )
}
