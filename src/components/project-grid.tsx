import { ExternalLink } from "lucide-react"
import Link from "next/link"
import { KindIcon } from "@/components/kind-icon"
import { StatusBadge } from "@/components/status-badge"
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { timeAgo } from "@/lib/format"
import type { Run } from "@/lib/types"

/** Project cards, each linking to its run page. */
export function ProjectGrid({ runs }: { runs: Run[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {runs.map((r) => (
        <Link key={r.id} href={`/runs/${r.id}`} className="group">
          <Card className="group-hover:ring-foreground/25 h-full transition-shadow">
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <CardTitle className="flex min-w-0 items-center gap-2">
                  <KindIcon kind={r.kind} className="text-muted-foreground size-4 shrink-0" />
                  <span className="truncate">{r.title}</span>
                </CardTitle>
                <StatusBadge status={r.status} kind={r.kind} className="shrink-0" />
              </div>
              <CardDescription className="line-clamp-2">{r.prompt}</CardDescription>
            </CardHeader>
            <CardFooter className="text-muted-foreground mt-auto justify-between gap-3 text-xs">
              <span>{timeAgo(r.created_at)}</span>
              {r.deploy_url && r.kind !== "desktop" ? (
                <span className="flex min-w-0 items-center gap-1">
                  <span className="truncate">{r.deploy_url.replace("https://", "")}</span>
                  <ExternalLink className="size-3 shrink-0" />
                </span>
              ) : r.phase ? (
                <span className="truncate">{r.phase}</span>
              ) : null}
            </CardFooter>
          </Card>
        </Link>
      ))}
    </div>
  )
}
