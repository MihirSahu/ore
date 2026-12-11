"use client"

import { ExternalLink, Loader2, Lock, LockOpen } from "lucide-react"
import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { DbResponse } from "@/app/api/runs/[id]/database/route"

export function DatabaseView({ runId, refreshKey }: { runId: string; refreshKey: number }) {
  const [data, setData] = useState<DbResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const t = setTimeout(async () => {
      const res = await fetch(`/api/runs/${runId}/database`)
      const body = await res.json()
      if (cancelled) return
      if (!res.ok) setError(body.error ?? "Couldn't load the database")
      else {
        setError(null)
        setData(body)
      }
    }, 600)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [runId, refreshKey])

  if (error) return <p className="text-muted-foreground p-6 text-sm">{error}</p>
  if (!data)
    return (
      <div className="text-muted-foreground flex items-center gap-2 p-6 text-sm">
        <Loader2 className="size-4 animate-spin" /> Loading schema…
      </div>
    )
  if (!data.ready)
    return <p className="text-muted-foreground p-6 text-sm">The app&apos;s Supabase project is still coming up.</p>

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-center justify-between">
        <div className="text-sm">
          <span className="font-medium">Supabase project</span>{" "}
          <span className="text-muted-foreground font-mono text-xs">{data.ref}</span>
        </div>
        {data.url ? (
          <Button
            variant="outline"
            size="sm"
            render={<a href={data.url} target="_blank" rel="noreferrer" />}
            nativeButton={false}
          >
            Open dashboard
            <ExternalLink data-icon="inline-end" />
          </Button>
        ) : null}
      </div>

      {data.migrations.length > 0 ? (
        <div className="text-muted-foreground flex flex-wrap gap-1.5 text-xs">
          {data.migrations.map((m) => (
            <Badge key={m} variant="secondary" className="font-mono font-normal">
              {m}
            </Badge>
          ))}
        </div>
      ) : null}

      {data.tables.length === 0 ? (
        <p className="text-muted-foreground text-sm">No tables yet.</p>
      ) : (
        data.tables.map((t) => (
          <Card key={t.name} size="sm">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="font-mono text-sm">public.{t.name}</CardTitle>
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground text-xs tabular-nums">~{t.rows} rows</span>
                  {t.rls ? (
                    <Badge variant="secondary" className="gap-1">
                      <Lock className="size-3" /> RLS on
                    </Badge>
                  ) : (
                    <Badge variant="destructive" className="gap-1">
                      <LockOpen className="size-3" /> RLS off
                    </Badge>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="grid grid-cols-[auto_1fr_auto] gap-x-4 gap-y-1 font-mono text-xs">
                {t.columns.map((c) => (
                  <div key={c.name} className="contents">
                    <span>{c.name}</span>
                    <span className="text-muted-foreground truncate">{c.default ? `default ${c.default}` : ""}</span>
                    <span className="text-muted-foreground">
                      {c.type}
                      {c.nullable ? "?" : ""}
                    </span>
                  </div>
                ))}
              </div>
              {t.policies.length > 0 ? (
                <div className="flex flex-col gap-1 border-t pt-2">
                  {t.policies.map((p) => (
                    <div key={p.name} className="flex items-baseline gap-2 text-xs">
                      <Badge variant="outline" className="font-mono font-normal">
                        {p.command}
                      </Badge>
                      <span className="font-medium">{p.name}</span>
                      <span className="text-muted-foreground truncate font-mono">{p.using ?? p.check}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground border-t pt-2 text-xs">No policies.</p>
              )}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  )
}
