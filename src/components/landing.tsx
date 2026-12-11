import { Check, Eye, MessageSquareText, Rocket, ShieldCheck } from "lucide-react"
import Link from "next/link"
import { OreMark } from "@/components/ore-mark"
import { ProjectGrid } from "@/components/project-grid"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { Run } from "@/lib/types"

const STEPS = [
  {
    icon: MessageSquareText,
    title: "Describe it",
    body: "Say what you want in a sentence or two. Ore plans the app and starts building right away.",
  },
  {
    icon: Eye,
    title: "Watch it build",
    body: "An agent writes the app in its own Linux VM, with its own Supabase project for tables, auth and Row Level Security. Every step, file and command shows up live, next to a running preview.",
  },
  {
    icon: ShieldCheck,
    title: "Attack it",
    body: "The ship gate builds the app for production, signs up two users, and has one try to read, change, delete and forge the other's data.",
  },
  {
    icon: Rocket,
    title: "Ship it",
    body: "Deploy unlocks only when every check passes. One click puts the app on Vercel.",
  },
]

const CHECKS = [
  { label: "Production build", detail: "The app compiles for production in its VM" },
  { label: "Sign-up works", detail: "Two new users sign up through Supabase Auth" },
  { label: "Cross-user attack", detail: "User B can't read, change, delete or forge user A's rows" },
  { label: "Supabase Security Advisor", detail: "No security errors in the database" },
]

/** What signed-out visitors see at /: what Ore does, sign-in, and recent projects. */
export function Landing({ runs }: { runs: Run[] }) {
  return (
    <div className="relative flex flex-1 flex-col">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,color-mix(in_oklab,var(--foreground)_8%,transparent),transparent)]"
      />

      <header className="relative flex items-center justify-between px-6 py-4">
        <OreMark />
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" render={<Link href="/login" />} nativeButton={false}>
            Sign in
          </Button>
          <Button size="sm" render={<Link href="/login?mode=signup" />} nativeButton={false}>
            Sign up
          </Button>
        </div>
      </header>

      <main className="relative flex flex-1 flex-col">
        <section className="flex flex-col items-center px-4 pt-20 pb-24 text-center sm:pt-28">
          <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
            Describe an app. Ore ships it only if it survives an attack.
          </h1>
          <p className="text-muted-foreground mt-5 max-w-2xl text-lg text-balance">
            Ore builds your app in its own VM with its own Supabase backend while you watch. Before anything goes live,
            it signs up two users and tries to break into one account from the other.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button size="lg" render={<Link href="/login?mode=signup" />} nativeButton={false}>
              Start building
            </Button>
            {runs.length > 0 ? (
              <Button size="lg" variant="outline" render={<a href="#projects" />} nativeButton={false}>
                See what it built
              </Button>
            ) : null}
          </div>
        </section>

        <section className="mx-auto w-full max-w-5xl px-6 pb-24">
          <h2 className="text-muted-foreground mb-6 text-sm font-medium tracking-wide uppercase">How it works</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <Card key={s.title} className="h-full">
                <CardHeader>
                  <div className="text-muted-foreground mb-2 flex items-center gap-2 text-xs">
                    <span className="bg-muted text-foreground flex size-7 items-center justify-center rounded-md">
                      <s.icon className="size-4" />
                    </span>
                    Step {i + 1}
                  </div>
                  <CardTitle>{s.title}</CardTitle>
                  <CardDescription className="leading-relaxed">{s.body}</CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </section>

        <section className="mx-auto grid w-full max-w-5xl items-center gap-10 px-6 pb-24 md:grid-cols-2">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">The ship gate</h2>
            <p className="text-muted-foreground mt-4 leading-relaxed">
              AI-built apps usually work in the demo and leak in production: a missing Row Level Security policy lets
              any signed-in user read everyone&apos;s data. Ore checks for exactly that before it lets an app ship, with
              real users against the real database.
            </p>
            <p className="text-muted-foreground mt-3 leading-relaxed">
              If a check fails, you see exactly what got through. Ask the agent to fix it in the chat, then run the
              gate again.
            </p>
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="size-4" />
                Ship gate
              </CardTitle>
              <CardDescription>Deploy unlocks when every check passes.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {CHECKS.map((c) => (
                <div key={c.label} className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
                    <Check className="size-3.5" />
                  </span>
                  <div>
                    <div className="text-sm font-medium">{c.label}</div>
                    <div className="text-muted-foreground text-xs">{c.detail}</div>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </section>

        {runs.length > 0 ? (
          <section id="projects" className="mx-auto w-full max-w-5xl scroll-mt-6 px-6 pb-24">
            <div className="mb-4 flex items-baseline justify-between gap-4">
              <h2 className="text-muted-foreground text-sm font-medium tracking-wide uppercase">Built with Ore</h2>
              <span className="text-muted-foreground text-sm">Open one to see its timeline, preview and gate</span>
            </div>
            <ProjectGrid runs={runs} />
          </section>
        ) : null}

        <section className="mx-auto w-full max-w-5xl px-6 pb-20">
          <Card className="items-center py-10 text-center">
            <CardHeader className="w-full">
              <CardTitle className="text-2xl">What should we build?</CardTitle>
              <CardDescription>Create an account and describe your first app.</CardDescription>
            </CardHeader>
            <CardContent className="flex gap-3">
              <Button render={<Link href="/login?mode=signup" />} nativeButton={false}>
                Sign up
              </Button>
              <Button variant="outline" render={<Link href="/login" />} nativeButton={false}>
                Sign in
              </Button>
            </CardContent>
          </Card>
        </section>
      </main>

      <footer className="text-muted-foreground border-t px-6 py-6 text-center text-xs">
        Built with Next.js, Supabase, Claude Code and Cua for Supabase Builder Day 2026.
      </footer>
    </div>
  )
}
