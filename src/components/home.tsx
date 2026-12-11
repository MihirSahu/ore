"use client"

import { ArrowUp, Loader2, LogOut } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { KindIcon } from "@/components/kind-icon"
import { OreMark } from "@/components/ore-mark"
import { ProjectGrid } from "@/components/project-grid"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { KIND_INFO, type AppKind } from "@/lib/kinds"
import { createClient } from "@/lib/supabase/client"
import type { Run } from "@/lib/types"
import { useRealtime } from "@/lib/use-realtime"

// Short chip labels; clicking one fills in the full prompt.
const EXAMPLES = [
  { label: "Grocery lists", prompt: "A grocery list app where everyone keeps their own private lists" },
  { label: "Habit tracker", prompt: "A habit tracker with daily check-ins and a streak counter" },
  { label: "Hackathon CRM", prompt: "A tiny CRM for people I met at a hackathon, with notes and follow-up dates" },
  { label: "Reading log", prompt: "A reading log where I track books, ratings and favorite quotes" },
  { label: "Expense splitter", prompt: "A personal expense tracker with categories and a monthly total" },
]

export function Home({
  initialRuns,
  email,
  canBuild,
  kinds,
}: {
  initialRuns: Run[]
  email: string
  canBuild: boolean
  /** The kinds of app this Ore offers; the picker shows only when there's more than one. */
  kinds: AppKind[]
}) {
  const router = useRouter()
  const [runs, setRuns] = useState(initialRuns)
  const [prompt, setPrompt] = useState("")
  const [busy, setBusy] = useState(false)
  const [kind, setKind] = useState<AppKind>(kinds[0] ?? "web")

  useRealtime("home-runs", [
    {
      table: "runs",
      onChange: (p) => {
        if (p.eventType === "DELETE") {
          const id = (p.old as { id?: string }).id
          setRuns((rs) => rs.filter((r) => r.id !== id))
          return
        }
        const row = p.new as unknown as Run
        setRuns((rs) => {
          const i = rs.findIndex((r) => r.id === row.id)
          if (i === -1) return [row, ...rs]
          const next = rs.slice()
          next[i] = row
          return next
        })
      },
    },
  ])

  async function build() {
    if (!prompt.trim() || busy) return
    setBusy(true)
    const res = await fetch("/api/runs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt, kind }),
    })
    const body = await res.json()
    if (!res.ok) {
      setBusy(false)
      toast.error(body.error ?? "Couldn't start the build")
      return
    }
    router.push(`/runs/${body.id}`)
  }

  async function signOut() {
    await createClient().auth.signOut()
    router.replace("/")
    router.refresh()
  }

  return (
    <div className="relative flex flex-1 flex-col">
      {/* A faint glow behind the prompt, in the theme's own colors. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[480px] bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,color-mix(in_oklab,var(--foreground)_8%,transparent),transparent)]"
      />

      <header className="relative flex items-center justify-between px-6 py-4">
        <OreMark />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="outline" size="icon" className="rounded-full" aria-label="Account" />}
          >
            <span className="text-xs font-medium uppercase">{email.slice(0, 1)}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="truncate">{email}</DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={signOut}>
              <LogOut />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <main className="relative flex flex-1 flex-col">
        <section className="flex min-h-[62vh] flex-col items-center justify-center px-4 pb-10">
          <h1 className="text-center text-4xl font-semibold tracking-tight sm:text-5xl">What should we build?</h1>
          <p className="text-muted-foreground mt-3 max-w-xl text-center text-balance">
            Ore builds your app in its own VM with its own Supabase backend, attacks it with two users, and ships it to
            Vercel only if the attack fails.
          </p>

          <form
            className="bg-card focus-within:border-ring focus-within:ring-ring/30 mt-8 w-full max-w-2xl rounded-2xl border shadow-lg transition-shadow focus-within:ring-4"
            onSubmit={(e) => {
              e.preventDefault()
              void build()
            }}
          >
            <fieldset disabled={!canBuild} className="contents">
              <Textarea
                autoFocus
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault()
                    void build()
                  }
                }}
                placeholder={KIND_INFO[kind].placeholder}
                aria-label="Describe the app"
                className="max-h-72 min-h-24 resize-none border-0 bg-transparent px-4 pt-4 text-base shadow-none focus-visible:ring-0 dark:bg-transparent"
              />
              <div className="flex items-center justify-between gap-3 px-3 pb-3">
                {kinds.length > 1 ? (
                  <Tabs value={kind} onValueChange={(v) => setKind(v as AppKind)}>
                    <TabsList aria-label="Kind of app">
                      {kinds.map((k) => (
                        <TabsTrigger key={k} value={k} className="gap-1.5 px-2.5">
                          <KindIcon kind={k} className="size-3.5" />
                          {KIND_INFO[k].label}
                        </TabsTrigger>
                      ))}
                    </TabsList>
                  </Tabs>
                ) : null}
                <span className="text-muted-foreground ml-auto hidden text-xs md:inline">
                  <kbd className="font-sans">Enter</kbd> to build · <kbd className="font-sans">Shift</kbd> +{" "}
                  <kbd className="font-sans">Enter</kbd> for a new line
                </span>
                <Button
                  type="submit"
                  size="icon"
                  className="rounded-full"
                  disabled={!prompt.trim() || busy}
                  aria-label="Build"
                >
                  {busy ? <Loader2 className="animate-spin" /> : <ArrowUp />}
                </Button>
              </div>
            </fieldset>
          </form>

          {!canBuild ? (
            <p className="text-muted-foreground mt-5 text-center text-sm">
              This account can view projects but not build them.
            </p>
          ) : (
            <div className="mt-5 flex max-w-2xl flex-wrap justify-center gap-2">
              {EXAMPLES.map((ex) => (
                <Button
                  key={ex.label}
                  variant="outline"
                  size="sm"
                  className="text-muted-foreground hover:text-foreground rounded-full"
                  onClick={() => setPrompt(ex.prompt)}
                >
                  {ex.label}
                </Button>
              ))}
            </div>
          )}
        </section>

        {runs.length > 0 && (
          <section className="mx-auto w-full max-w-5xl px-6 pb-16">
            <div className="mb-4 flex items-baseline justify-between">
              <h2 className="font-medium">Projects</h2>
              <span className="text-muted-foreground text-sm">{runs.length}</span>
            </div>
            <ProjectGrid runs={runs} />
          </section>
        )}
      </main>
    </div>
  )
}
