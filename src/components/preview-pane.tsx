"use client"

import { ExternalLink, Loader2, RotateCw } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { Run } from "@/lib/types"

export function PreviewPane({ run }: { run: Run }) {
  const [path, setPath] = useState("/")
  const [draft, setDraft] = useState("/")
  const [nonce, setNonce] = useState(0)
  const [desktopView, setDesktopView] = useState<"app" | "screen">("app")
  const base = run.preview_url?.replace(/\/$/, "")
  const kind = run.kind ?? "web"

  // Wait for the dev server before loading the page: an early load gets a
  // connection reset and the iframe doesn't retry on its own.
  if (!base && (run.status === "failed" || run.status === "stopped")) {
    return (
      <div className="text-muted-foreground flex h-full items-center justify-center text-sm">
        {run.status === "failed" ? "The VM didn't start. The timeline has the error." : "This project's VM is stopped."}
      </div>
    )
  }
  if (!base || run.status === "provisioning") {
    return (
      <div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-2 text-sm">
        <Loader2 className="size-5 animate-spin" />
        {base ? "Starting the dev server…" : "Starting the VM…"}
      </div>
    )
  }

  const src = `${base}${path.startsWith("/") ? path : `/${path}`}`
  const showScreen = kind === "desktop" && desktopView === "screen"
  const frame = <iframe key={`${src}#${nonce}`} src={src} title="App preview" className="size-full bg-white" />

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1.5 border-b px-3 py-1.5">
        <Button variant="ghost" size="icon-sm" onClick={() => setNonce((n) => n + 1)} aria-label="Reload">
          <RotateCw />
        </Button>
        {kind === "desktop" ? (
          <Tabs value={desktopView} onValueChange={(v) => setDesktopView(v as "app" | "screen")}>
            <TabsList className="h-7">
              <TabsTrigger value="app" className="text-xs">
                Interactive
              </TabsTrigger>
              <TabsTrigger value="screen" className="text-xs">
                VM screen
              </TabsTrigger>
            </TabsList>
          </Tabs>
        ) : null}
        <form
          className="flex-1"
          onSubmit={(e) => {
            e.preventDefault()
            setPath(draft || "/")
            setNonce((n) => n + 1)
          }}
        >
          {showScreen ? (
            <p className="text-muted-foreground px-1 text-xs">The Electron window on the VM&apos;s desktop, refreshed every second.</p>
          ) : (
            <label className="border-input focus-within:border-ring focus-within:ring-ring/50 dark:bg-input/30 flex h-7 items-center rounded-md border pl-2.5 font-mono text-xs focus-within:ring-3">
              <span className="text-muted-foreground shrink-0">{base.replace(/^https?:\/\//, "")}</span>
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                aria-label="Path"
                className="h-full min-w-0 flex-1 bg-transparent pr-2.5 outline-none"
              />
            </label>
          )}
        </form>
        <Button
          variant="ghost"
          size="icon-sm"
          render={<a href={src} target="_blank" rel="noreferrer" />}
          nativeButton={false}
          aria-label="Open in a new tab"
        >
          <ExternalLink />
        </Button>
      </div>

      {kind === "mobile" ? (
        <div className="bg-muted/20 flex min-h-0 flex-1 items-center justify-center p-6">
          {/* A phone-sized frame: the Expo web build at a phone's width. */}
          <div className="aspect-[390/844] h-full max-h-[844px] overflow-hidden rounded-[2.25rem] border-[10px] border-neutral-800 shadow-2xl">
            {frame}
          </div>
        </div>
      ) : kind === "desktop" ? (
        <div className="bg-muted/20 flex min-h-0 flex-1 items-center justify-center p-6">
          {showScreen ? (
            <VmScreen runId={run.id} nonce={nonce} />
          ) : (
            <div className="flex aspect-[1200/790] max-h-full w-full max-w-[1200px] flex-col overflow-hidden rounded-lg border shadow-2xl">
              <div className="bg-muted flex h-7 shrink-0 items-center gap-1.5 border-b px-3">
                <span className="size-2.5 rounded-full bg-red-500/80" />
                <span className="size-2.5 rounded-full bg-amber-500/80" />
                <span className="size-2.5 rounded-full bg-emerald-500/80" />
                <span className="text-muted-foreground flex-1 truncate text-center text-xs">{run.title}</span>
                <span className="w-10" />
              </div>
              <div className="min-h-0 flex-1">{frame}</div>
            </div>
          )}
        </div>
      ) : (
        <iframe key={`${src}#${nonce}`} src={src} title="App preview" className="min-h-0 flex-1 bg-white" />
      )}
    </div>
  )
}

/** Live screenshots of the VM's desktop, fetched one after another. */
function VmScreen({ runId, nonce }: { runId: string; nonce: number }) {
  const [frame, setFrame] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const url = useRef<string | null>(null)

  useEffect(() => {
    let stopped = false
    async function loop() {
      while (!stopped) {
        if (document.visibilityState === "visible") {
          try {
            const res = await fetch(`/api/runs/${runId}/screen`, { cache: "no-store" })
            if (!res.ok) throw new Error(String(res.status))
            const next = URL.createObjectURL(await res.blob())
            if (stopped) {
              URL.revokeObjectURL(next)
              break
            }
            if (url.current) URL.revokeObjectURL(url.current)
            url.current = next
            setFrame(next)
            setError(false)
          } catch {
            setError(true)
          }
        }
        await new Promise((r) => setTimeout(r, 1000))
      }
    }
    void loop()
    return () => {
      stopped = true
      if (url.current) URL.revokeObjectURL(url.current)
      url.current = null
    }
  }, [runId, nonce])

  if (!frame) {
    return (
      <div className="text-muted-foreground flex flex-col items-center gap-2 text-sm">
        <Loader2 className="size-5 animate-spin" />
        {error ? "Waiting for the VM's screen…" : "Connecting to the VM's screen…"}
      </div>
    )
  }
  // eslint-disable-next-line @next/next/no-img-element -- a blob URL, refreshed every second
  return <img src={frame} alt="The VM's desktop" className="max-h-full max-w-full rounded-lg border shadow-2xl" />
}
